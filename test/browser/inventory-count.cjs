'use strict';
const fs=require('fs'),assert=require('node:assert/strict'),{chromium}=require('playwright'),path=require('path');
const out=process.env.INVENTORY_COUNT_QA_OUTPUT||'C:/SisVentas/tmp/inventory-simple-qa';fs.mkdirSync(out,{recursive:true});
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN});try{for(const width of [390,768,1280]){
const page=await browser.newPage({viewport:{width,height:900}});const errors=[];page.on('pageerror',e=>errors.push(e.message));let network=0;await page.route('**/*',r=>{network++;r.abort();});
await page.setContent('<html class="dark-mode"><body><button onclick="ocAuditarInventario()">Auditar existencias</button></body></html>');await page.addStyleTag({content:fs.readFileSync('css/app.css','utf8')+'body{background:#080f1b;color:var(--text);padding:10px}'});
await page.addScriptTag({content:`Object.assign(window,{currentRole:'admin',currentUserUid:'fixture',currentUser:'Admin ficticio',fbAuth:{currentUser:{uid:'fixture'}},permisoModulo:()=>true,notify:()=>{},fbDB:{},fbRef:(_,p)=>p,prodData:{'FIC-A':{codigo:'FIC-A',nombre:'Equipo ficticio',unidad:'Unidad'},'FIC-B':{codigo:'FIC-B',nombre:'Cable ficticio',unidad:'Metro'},'FIC-C':{codigo:'FIC-C',nombre:'Sin existencia ficticio',unidad:'Unidad'}},__writes:0,__mode:'ok',__db:{'FIC-A':{general:2,stockFlowRevision:3,enCompra:4,operaciones:{anterior:1}},'FIC-B':{general:1.5,stockFlowRevision:0}}});window.fbApp={options:{databaseURL:'https://fixture.invalid'}};fbDB.app=fbAuth.app=fbApp;window.isAuthenticated=true;window.PERMISOS_ROLES={admin:{indiceRevision:1}};let counter=0;crypto.randomUUID=()=> 'ficticio-'+(++counter);window.SisVentasCompras={state:{started:true,loaded:{inventario_operativo:true},readContext:{db:fbDB,user:fbAuth.currentUser,valid:()=>true},inventory:JSON.parse(JSON.stringify(__db))},renderAll(){},productThumbnail:()=>'<span class="oc-product-thumb" style="width:48px;height:48px;background:#344761;display:grid;place-items:center" role="img" aria-label="Foto ficticia">▧</span>'};window.SVGuardedWrites={restTransaction:async(path,fn)=>{const key=path.split('/').pop();if(__mode==='fail'||(__mode==='partial'&&key==='FIC-A'))throw Error('Sin conexión');if(__mode==='conflict'){__db[key].general=10;__mode='ok';}if(__mode==='session'){currentUserUid='otra';}const value=fn(__db[key]||null);__db[key]=value;__writes++;return {committed:true,value};}};`});
await page.addScriptTag({content:require('../helpers/active-app').readActiveApp().source.match(/function svCapturarContextoOperacion\(\) \{[\s\S]*?\n\}/)[0]});
for(const f of ['js/core/commercial-money.v1.js','js/core/v4/session.js','js/core/operational-read-model.js','js/core/operational-writes.js','js/core/inventory-balance.v1.js','js/core/inventory-count-model.v1.js','js/modules/inventory-count.js'])await page.addScriptTag({content:fs.readFileSync(f,'utf8')});
await page.evaluate(()=>{
 const M=SVOperationalReadModel;
 const summaries={};
 for(const [id,row] of Object.entries(__db)){
  row._svReadRevision=1;
  summaries[id]=M.summary('inventario_operativo',row);
  SisVentasCompras.state.inventory[id]=structuredClone(summaries[id]);
 }
 SVOperationalWrites.install({sdk:{
  ref:(_,path)=>path||'',
  get:async path=>{
   const id=path.split('/').pop();
   if(__mode==='conflict'){
    __db[id].general=10;__db[id].stockFlowRevision++;__db[id]._svReadRevision++;
    summaries[id]=M.summary('inventario_operativo',__db[id]);__mode='ok';
   }
   if(__mode==='session')currentUserUid='otra';
   const data=structuredClone((path.includes('compras_resumen')?summaries:__db)[id]);
   return {val:()=>data};
  },
  update:async(_,patch)=>{
   if(__mode==='partial'&&Object.keys(patch).some(path=>path.includes('/FIC-A/')))throw Error('Sin conexión');
   if(Object.keys(patch).length!==10)throw Error('Cambios de recuento incompletos');
   for(const [path,value] of Object.entries(patch)){
    const parts=path.split('inventario_operativo/')[1].split('/');
    let node=path.includes('compras_resumen')?summaries:__db;
    for(const k of parts.slice(0,-1))node=node[k]??={};
    node[parts.at(-1)]=value;
   }
   __writes++;
  }
 }});
});
await page.getByRole('button',{name:'Auditar existencias',exact:true}).click();const d=page.locator('#sv-inventory-count');assert.deepEqual(errors,[]);assert.equal(await d.locator('[data-row]').count(),2);await d.getByRole('button',{name:'Sumar FIC-A',exact:true}).click();assert.equal(await page.evaluate(()=>__writes),0);assert.equal(await d.getByLabel('Stock contado FIC-A',{exact:true}).inputValue(),'3');
await d.getByLabel('Buscar producto',{exact:true}).fill('FIC-B');const field=d.getByLabel('Stock contado FIC-B',{exact:true});await field.fill('');await field.pressSequentially('2,759');assert.equal(await field.inputValue(),'2,75');assert.equal(await page.evaluate(()=>__writes),0);await d.getByLabel('Buscar producto',{exact:true}).fill('');assert.equal(await d.getByLabel('Stock contado FIC-A',{exact:true}).inputValue(),'3');assert.equal(await d.getByLabel('Stock contado FIC-B',{exact:true}).inputValue(),'2,75');assert.match(await d.locator('[data-summary]').innerText(),/2 productos/);
await d.getByRole('button',{name:'Guardar cambios (2)',exact:true}).click();assert.equal(await page.evaluate(()=>__writes),2);assert.deepEqual(await page.evaluate(()=>[__db['FIC-A'].general,__db['FIC-A'].stockFlowRevision,__db['FIC-A'].enCompra,__db['FIC-B'].general]),[3,4,4,2.75]);assert.equal(await page.evaluate(()=>Object.values(__db['FIC-A'].ajustesConteo)[0].motivo),'Recuento de oficina');
await d.getByRole('button',{name:'Sumar FIC-B',exact:true}).click();await d.getByRole('button',{name:'Sumar FIC-A',exact:true}).click();await page.evaluate(()=>__mode='partial');await d.getByRole('button',{name:'Guardar cambios (2)',exact:true}).click();assert.match(await d.locator('[data-status]').innerText(),/1 guardados/);assert.match(await d.locator('[data-summary]').innerText(),/1 producto por guardar/);assert.equal(await page.evaluate(()=>__writes),3);await page.evaluate(()=>__mode='ok');await d.getByRole('button',{name:'Guardar cambios (1)',exact:true}).click();assert.equal(await page.evaluate(()=>__writes),4);assert.equal(await page.evaluate(()=>Object.keys(__db['FIC-B'].ajustesConteo).length),2);await d.getByRole('button',{name:'Restar FIC-A',exact:true}).click();await page.evaluate(()=>__mode='conflict');await d.getByRole('button',{name:'Guardar cambios (1)',exact:true}).click();assert.match(await d.locator('[data-status]').innerText(),/stock cambió/);assert.equal(await d.getByLabel('Stock contado FIC-A',{exact:true}).inputValue(),'3');assert.equal(await page.evaluate(()=>__writes),4);
await d.getByRole('button',{name:'Cerrar auditoría',exact:true}).click();assert.match(await d.locator('[data-status]').innerText(),/sin guardar/);await d.getByRole('button',{name:'Descartar y cerrar',exact:true}).click();await d.waitFor({state:'detached'});
await page.getByRole('button',{name:'Auditar existencias',exact:true}).click();await d.getByLabel('Buscar producto',{exact:true}).fill('FIC-C');await d.getByRole('button',{name:'Sumar FIC-C',exact:true}).click();await page.evaluate(()=>__mode='fail');await d.getByRole('button',{name:'Guardar cambios (1)',exact:true}).click();assert.match(await d.locator('[data-status]').innerText(),/Sin conexión/);assert.equal(await d.getByLabel('Stock contado FIC-C',{exact:true}).inputValue(),'1');
await page.evaluate(()=>__mode='ok');await d.getByRole('button',{name:'Guardar cambios (1)',exact:true}).click();assert.equal(await page.evaluate(()=>__db['FIC-C'].general),1);await d.getByLabel('Buscar producto',{exact:true}).fill('');assert.equal(await d.evaluate(el=>el.scrollWidth<=el.clientWidth),true);assert.equal(await d.locator('.oc-product-thumb').count(),3);await page.screenshot({path:path.join(out,'stock-simple-'+width+'.png')});
await d.getByRole('button',{name:'Sumar FIC-A',exact:true}).click();await page.evaluate(()=>__mode='session');await d.getByRole('button',{name:'Guardar cambios (1)',exact:true}).click();assert.match(await d.locator('[data-status]').innerText(),/sesión/);assert.equal(await page.evaluate(()=>__writes),5);await page.evaluate(()=>document.dispatchEvent(new Event('sisventas:session-ended')));await d.waitFor({state:'detached'});
await page.evaluate(()=>{currentRole='administrativo';currentUserUid='fixture';});await page.getByRole('button',{name:'Auditar existencias',exact:true}).click();await d.waitFor({state:'detached'});assert.equal(network,0);await page.close();
}console.log('Lista stock390/768/1280PASS: fotos, +/−, metros, búsqueda conserva cambios, guardado auditado, cero escrituras antes de guardar, CAS, fallo/reintento, sesión, permisos;0redreal');}finally{await browser.close();}})().catch(e=>{console.error(e.stack);process.exitCode=1});
