'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright'),{fixture}=require('./helpers/client-state-operator-browser.fixture.cjs');
async function deletionFixture(client,actor){
 const {DatabaseSync}=require('node:sqlite'),{seed,publish,scope,snapshot}=require('./helpers/client-delete-sqlite.cjs');
 const db=new DatabaseSync(':memory:');
 try{
  await seed(db);
  db.exec('BEGIN IMMEDIATE; DELETE FROM originals');
  db.prepare('INSERT INTO originals VALUES(?,?)').run('sisventas/clientes/alone',JSON.stringify(client));
  await publish(db);db.exec('COMMIT');
  const before=snapshot(db),calls=[];
  const port=require('./helpers/client-delete-bridge.cjs').bridge({db,current:()=>({actor,databaseId:scope.databaseId,cutId:scope.cutId,epoch:1})});
  return {close:()=>db.close(),async request(method,input){
   calls.push(method);assert.equal(method,'prepare');assert.deepEqual(input,{clientKey:'alone'});
   return port.prepare(input);
  },verify(){
   assert.deepEqual(calls,['prepare']);assert.deepEqual(snapshot(db),before);
   for(const table of ['requests','receipts'])assert.equal(db.prepare('SELECT count(*) n FROM '+table).get().n,0);
  }};
 }catch(error){db.close();throw error;}
}
const actions=['eliminar','sin-puerto','baja-domicilio','reactivar','baja-interruptor','secundario','reactivar-secundario'];
for(const width of [390,1280])for(const action of actions)test('Clientes operador '+width+' '+action+' cancela sin mutación',{timeout:45000},async()=>{
 const local=await fixture(),linked=action==='reactivar-secundario';
 if(linked){
  const address=local.clients.secondary.dir;
  local.structures.group.sedes.extra.direccion=address;
  local.backend.state.sisventas.clientes_unificados.group.sedes.extra.direccion=address;
 }
 const baseline=structuredClone(local.backend.state.sisventas),out=path.resolve(process.env.SV_CLIENT_OPERATOR_OUTPUT||'tmp/client-state-operator-private'),external=[],errors=[],writes=[],steps=[];let browser,page,deletion;
 fs.mkdirSync(out,{recursive:true});
 try{
  browser=await chromium.launch({headless:true,executablePath:process.env.SV_CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
  page=await browser.newPage({viewport:{width,height:844},isMobile:width===390,hasTouch:width===390,serviceWorkers:'block'});page.setDefaultTimeout(8000);
  page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{const url=new URL(r.url());if(url.origin===new URL(local.url).origin&&r.method()!=='GET'&&(/^\/laboral\/escritura$|^\/cobranzas\/operacion$|^\/comerciales\/ventas\/eliminar$/.test(url.pathname)))writes.push({method:r.method(),path:url.pathname});});
  await page.route('**/*',route=>{if(new URL(route.request().url()).origin===new URL(local.url).origin)return route.continue();external.push(route.request().url());return route.abort();});
  await page.route('**/fixture-bootstrap.js',async route=>{const response=await route.fetch();await route.fulfill({response,body:local.bootstrap(await response.text())});});
  await page.goto(local.url);await page.locator('#ventas-tbody tr').nth(1).waitFor();
  if(width===390){await page.getByRole('button',{name:'Menú',exact:true}).tap();await page.locator('.sidebar.open').waitFor();}else await page.locator('.sidebar').hover();
  await page.locator('.sidebar .nav-item').getByText('Clientes',{exact:true}).click();await page.locator('#page-clientes.active').waitFor();if(width===1280)await page.mouse.move(900,130);
  if(width===390)await page.locator('#mob-overlay').waitFor({state:'hidden'});
  const row=page.locator('#cli-tbody .cli-grupo-row[data-cid="'+(action==='reactivar'?'inactive':action==='baja-domicilio'||action==='secundario'||linked?'unified':'alone')+'"]');await row.waitFor();
  if(action==='baja-domicilio'||action==='reactivar'||linked){
   // dev-module-audit omite este módulo de la página de ensayo.
   if(!await page.evaluate(()=>!!window.SVGuardedWrites)){
    if(action==='baja-domicilio')assert.equal(await row.getByRole('button',{name:'Dar de baja domicilio principal',exact:true}).isDisabled(),true);
    await page.addScriptTag({url:new URL('/js/core/guarded-writes.js',local.url).href});
    await page.evaluate(()=>renderTablaClientes());
   }
   if(action==='baja-domicilio')assert.equal(await row.getByRole('button',{name:'Dar de baja domicilio principal',exact:true}).isEnabled(),true);
   assert.equal(await page.evaluate(()=>typeof window.SVGuardedWrites?.equal==='function'&&typeof window.SVLaborWrites?.atomic==='function'&&typeof window.SVClientAccountHost?.prepareWrite==='function'),true);
  }
  if(action==='eliminar'){
   const actor=await page.evaluate(()=>({uid:window.fbAuth.currentUser.uid,role:currentRole,impersonating:!!window._impersonacionOriginal,
    canDeleteClient:tienePermiso('clientes.eliminar'),permissionRevision:PERMISOS_ROLES[currentRole].indiceRevision}));
   deletion=await deletionFixture(local.clients.alone,actor);
   await page.exposeFunction('fixtureDeleteRequest',deletion.request);
   await page.evaluate(()=>{window.SVLegacyClientDeleteV4=Object.fromEntries(['prepare','confirm','resolve'].map(k=>[k,x=>window.fixtureDeleteRequest(k,x)]));renderTablaClientes();});
  }
  const requestsBefore=writes.length;
  if(action==='sin-puerto'){
   assert.equal(await page.evaluate(()=>window.SVLegacyClientDeleteV4==null),true);
   const unavailable=row.getByRole('button',{name:'Eliminar cliente',exact:true});
   assert.equal(await unavailable.isDisabled(),true);
   // También proteger una invocación tardía que hubiera quedado encolada.
   await unavailable.evaluate(button=>window.eliminarCliente(button));
   const notice=page.locator('#notif.show');await notice.waitFor();
   assert.match(await notice.innerText(),/La eliminación definitiva no está disponible.*dar de baja.*conservar su historial/);
   assert.equal(await page.locator('.sv-system-dialog-overlay').count(),0);
   assert.equal(await row.isVisible(),true);
  }else if(linked){
   await row.getByRole('button',{name:'Ver direcciones',exact:true}).click();
   const button=page.locator('#cli-tbody .cli-sede-row button[data-cid="secondary"][data-grupo="group"][data-sede="extra"]');
   const secondary=button.locator('xpath=ancestor::tr[1]');
   const checkState=async()=>{
    await button.waitFor();
    assert.equal(await button.innerText(),'Reactivar domicilio');
    assert.match(await secondary.innerText(),/Inactivo/);
    assert.equal(await row.getByRole('checkbox',{name:'Dar de baja cliente',exact:true}).isChecked(),true);
    assert.deepEqual(await page.evaluate(()=>[
     clientesData.find(c=>c.fbKey==='unified').activo,clientesData.find(c=>c.fbKey==='secondary').activo,
     clientesUnificadosData.group.sedes.main.activo,clientesUnificadosData.group.sedes.extra.activo,
     clientesUnificadosIndice.secondary.clienteKey,clientesUnificadosIndice.secondary.sedeKey
    ]),[true,false,true,false,'group','extra']);
   };
   await checkState();
   if(width===390)await button.tap();else await button.click();
   const dialog=page.locator('.sv-system-dialog-overlay');await dialog.waitFor();
   const text=await dialog.innerText();assert.match(text,/Reactivar este cliente/);
   assert.equal(await dialog.getByRole('button',{name:'Reactivar',exact:true}).count(),1);
   steps.push({action,message:text});
   const cancel=dialog.getByRole('button',{name:'Cancelar',exact:true});
   if(width===390)await cancel.tap();else await cancel.click();
   await dialog.waitFor({state:'detached'});await checkState();
  }else if(action==='secundario'){
   await row.getByRole('button',{name:'Ver direcciones',exact:true}).click();
   const secondary=page.locator('#cli-tbody .cli-sede-row').filter({hasText:'Calle sintética 2'});await secondary.waitFor();assert.match(await secondary.innerText(),/Inactivo/);assert.equal(await secondary.getByRole('button',{name:/Reactivar/}).count(),0);
  }else{
   if(action==='eliminar'){
    const remove=row.getByRole('button',{name:'Eliminar cliente',exact:true});
    assert.match(await remove.getAttribute('title'),/^Eliminar cliente$/);
    await remove.click();
   }
   if(action==='baja-domicilio')await row.getByRole('button',{name:'Dar de baja domicilio principal',exact:true}).click();
   if(action==='reactivar')await row.getByRole('button',{name:'Reactivar cliente',exact:true}).click();
   if(action==='baja-interruptor')await row.locator('label.toggle-sw').click();
   const dialog=page.locator('.sv-system-dialog-overlay');await dialog.waitFor();const text=await dialog.innerText();
   if(action==='eliminar'){assert.match(text,/¿Eliminar definitivamente a Cliente eliminación ficticia/);for(const label of ['Ventas','Presupuestos','Órdenes de trabajo','Pagos'])assert.ok(text.includes(label+': 0'));assert.match(text,/no se puede deshacer/);assert.doesNotMatch(text,/¿Dar de baja/);}
   if(action==='baja-domicilio'){assert.match(text,/Dar de baja/);assert.match(text,/Se conservarán ventas, presupuestos, OT, cuenta corriente y credenciales/);assert.match(text,/nuevas operaciones/);}
   if(action==='reactivar')assert.match(text,/Reactivar este cliente/);
   if(action==='baja-interruptor')assert.match(text,/Se conservarán sus movimientos e historial/);
   steps.push({action,message:text});await dialog.getByRole('button',{name:'Cancelar',exact:true}).click();await dialog.waitFor({state:'detached'});
   if(action==='reactivar')await row.getByRole('button',{name:'Reactivar cliente',exact:true}).waitFor();
   if(action==='baja-interruptor')assert.equal(await row.getByRole('checkbox',{name:'Dar de baja cliente',exact:true}).isChecked(),true,'Cancelar debe restaurar estado visual activo');
  }
  deletion?.verify();assert.equal(writes.length,requestsBefore,'Cancelar no envía escritura');assert.equal(await page.evaluate(()=>__moduleAudit.writes.length),0,'Cancelar no ejecuta SDK writes');assert.equal(local.backend.commits.length,0);assert.equal(local.backend.commands.length,0);assert.deepEqual(local.backend.state.sisventas,baseline);assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
  await page.screenshot({path:path.join(out,action+'-'+width+'.private.png'),fullPage:false});
 }catch(error){if(page)await page.screenshot({path:path.join(out,action+'-'+width+'-failed.private.png'),fullPage:false}).catch(()=>{});throw error;}
 finally{deletion?.close();fs.writeFileSync(path.join(out,action+'-'+width+'.private.json'),JSON.stringify({width,action,steps,errors,external,writes,commits:local.backend.commits.length},null,2));await browser?.close();local.server.closeAllConnections();await new Promise(r=>local.server.close(r));}
});
