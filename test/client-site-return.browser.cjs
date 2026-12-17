'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{chromium}=require('playwright'),{start}=require('./fixtures/commercial-full-app.cjs'),{install}=require('./helpers/sale-payment-history-http-fixture.cjs');
for(const width of [390,1280])test('Domicilios homónimos en lista y detalle '+width,{timeout:45000},async()=>{
 const local=await start({twoOffices:true,count:2}),before=structuredClone(local.backend.state.sisventas);let browser;const calls=[];
 local.backend.state.sv_permisos={admin:{indiceVersion:2,indiceRevision:1,indiceModulos:{clientes:true,venta:true,detalle:true,cobranzas:true,presupuesto:true,ordentrabajo:true,equipos:true,soporte:true,cuentacorriente:true}}};
 const db={ref:reference=>({get:async()=>({val:()=>local.backend.get(reference)})})},access=require('../cotizador/client-history-access').createClientHistoryAccess({auth:{verifyIdToken:async(token,revoked)=>{assert.equal(token,'fixture-token');assert.equal(revoked,true);return {uid:'u'};}},db,readAsUser:async reference=>local.backend.get(reference)});
 const client=require('../cotizador/client-history-client').create({access,read:local.backend.store.read,readClientAsUser:access.readClient,queryClientMembers:async(group,limit)=>Object.fromEntries(Object.entries(local.backend.get('sv_client_accounts/v1/directory/index')||{}).filter(([,row])=>row.clienteKey===group).slice(0,limit))});
 const adapter=require('../cotizador/client-history-http-adapter').create({access,resolveClient:client.resolve,enabled:true,read:reference=>local.backend.store.read(reference),query:async(reference,{after,limit})=>Object.fromEntries(Object.entries(local.backend.get(reference)||{}).filter(([key])=>!after||key>after).sort(([left],[right])=>left.localeCompare(right)).slice(0,limit))});
 try{
  browser=await chromium.launch({headless:true,args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],executablePath:require('./helpers/chromium-executable.cjs').executablePath(chromium)});const page=await browser.newPage({viewport:{width,height:890},hasTouch:width===390,isMobile:width===390,serviceWorkers:"block"});page.setDefaultTimeout(8000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>route.request().url().startsWith(local.url)?route.continue():route.abort());
  await page.route('**/clientes/historial**',async route=>{try{const request=route.request(),body=request.postDataJSON();calls.push(body);const reply=await adapter.handle({method:request.method(),url:new URL(request.url()).pathname,headers:request.headers()},body);await route.fulfill({status:reply.statusCode,headers:reply.headers,body:JSON.stringify(reply.body)});}catch(error){await route.fulfill({status:error.statusCode||409,contentType:'application/json',body:JSON.stringify({ok:false,mensaje:error.message})});}});
  await install(page,local);
  try{
  await page.goto(local.url);await page.waitForFunction(()=>document.querySelectorAll('#ventas-tbody tr').length===2);
  const touch=width===390,shot=name=>page.screenshot({path:'site-'+width+'-'+name+'.png'});
  const activate=async button=>{if(touch)await button.tap();else{await button.focus();await page.keyboard.press('Enter');}};
  const street=before.clientes.b.dir;
  await page.evaluate(()=>{window.SV_CLIENT_HISTORY_ROLLOUT={schema:1,enabled:true};window.SISVENTAS_FUNCTIONS={...window.SISVENTAS_FUNCTIONS,cotizadorProveedor:location.origin};SVClientHistoryBootstrap.install();showPage('clientes',null);});
  const group=page.locator('.cli-grupo-row[data-ckey="c"]'),expand=group.locator('.cli-grupo-toggle');
  await activate(expand);
  const rows=page.locator('#cli-tbody .cli-sede-row'),second=rows.filter({hasText:street}),edit=second.locator('[title="Editar este domicilio"]');
  async function visible(el){
   await el.waitFor({state:'visible'});
   const m=await el.evaluate(n=>{const r=n.getBoundingClientRect();return [r.x,r.right,n.scrollWidth-n.clientWidth,n.scrollHeight-n.clientHeight,document.documentElement.scrollWidth-innerWidth]});
   assert.ok(m[0]>=-1&&m[1]<=width+1&&m.slice(2).every(x=>x<=1),JSON.stringify(m));
  }
  await second.scrollIntoViewIfNeeded();await shot('list');
  assert.equal(await rows.count(),2);await visible(second.getByText(street,{exact:true}));await visible(rows.getByText('Calle Norte 10',{exact:true}));
  assert.equal(await edit.getAttribute('data-cid'),'b');
  await activate(group.locator('[title="Historial unificado"]'));
  const seat=page.locator('#hc-sedes [data-sede-key="b"]');
  await seat.waitFor();
  if(touch)await seat.tap();
  else{
   await page.locator('#hc-sedes [data-sede-key="c"]').focus();
   await page.keyboard.press('Tab');
   assert.equal(await seat.evaluate(n=>n===document.activeElement),true);
   await page.keyboard.press('Enter');
  }
  await page.waitForFunction(s=>document.getElementById('hc-dir').textContent===s,street);
  await visible(page.locator('#hc-dir'));await visible(seat);await shot('detail');
  assert.equal(await seat.getAttribute('aria-pressed'),'true');
  assert.equal(await seat.evaluate(n=>n===document.activeElement),true);
  await activate(page.locator('#page-historialcliente').getByRole('button',{name:'Volver a clientes'}));
  await second.waitFor();assert.equal(await edit.getAttribute('data-cid'),'b');await second.scrollIntoViewIfNeeded();await shot('return');
  await visible(second.getByText(street,{exact:true}));
  await activate(group.locator('[title="Historial unificado"]'));
  await page.waitForFunction(s=>document.getElementById('hc-dir').textContent===s,street);
  assert.equal(await seat.getAttribute('aria-pressed'),'true');
  assert.deepEqual(errors,[]);assert.equal(local.backend.commits.length,0);assert.deepEqual(local.backend.state.sisventas,before);
  }catch(e){await page.screenshot({path:'site-'+width+'-error.png'});console.log({errors,calls:calls.length,active:await page.evaluate(()=>document.querySelector('.page.active')?.id)});throw e;}
 }finally{await browser?.close();local.server.closeAllConnections();local.server.close();}
});
