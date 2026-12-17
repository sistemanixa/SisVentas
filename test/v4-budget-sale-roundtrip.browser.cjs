'use strict';
// Explicit run only, on a free browser slot. All documents are invented.
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright'),{start}=require('./fixtures/commercial-full-app.cjs');
const {coordinate,isConversion}=require('./helpers/commercial-budget-port.cjs');
const {digest}=require('../cotizador/labor-guard');
const {normalizeRtdb}=require('../cotizador/payment-membership-index');
const Return=require('../cotizador/sale-return-to-budget');
const key='budget_round_demo',saleKey='ppto_'+key,bp='sisventas/presupuestos/'+key,sp='sisventas/ventas/'+saleKey;
const out=process.env.SV_OPERATOR_OUTPUT;
async function seed(b){
 coordinate(b);
 const commit=b.store.commit;
 b.store.commit=async(...args)=>{
  await commit(...args);
  for(const [domain,id] of [['presupuestos',key],['ventas',saleKey]]){
   const rows=b.state.sisventas[domain];
   if(Object.hasOwn(rows,id))rows[id]=normalizeRtdb(rows[id]);
  }
 };
 const actor=await b.gateway.authorize({method:'POST',url:'/laboral/escritura',headers:{authorization:'Bearer fixture-token'}});
 const fecha=new Date().toISOString().slice(0,10),usuario='Administrador ficticio';
 const item={cod:'P-0',codigo:'P-0',productoFbKey:'p0',productoKey:'p0',desc:'Producto 0',qty:3,punit:100,sub:300,
  costoUnitarioCompra:20,costoTotalCompra:60,costoUnitarioPresupuestado:20,costoTotalPresupuestado:60,costoVersion:1};
 const approved={id:'PP-SYN-914',estado:'aprobado_int',clienteFbKey:'c',cliente:'Cliente ficticio',fecha,subtotal:300,total:300,
  iva:0,conIva:false,descuento:0,creadaPor:usuario,creadaPorUid:'u',responsableUid:'u',aprobadoPor:usuario,aprobadoUid:'u',
  aprobadoEn:fecha,empleado:usuario,items:[item],audit:[{fecha,usuario,accion:'Aprobado internamente'}]};
 await b.gateway.write(actor,{id:'fixture-approval-round',kind:'atomic',path:'',value:{[bp]:approved},expectedHashes:{[bp]:digest(null)}});
 a.deepEqual(b.get(bp),approved);
 return {actor,approved};
}
async function run(width,t){
 const local=await start({count:2,budgetSDK:true,regionalPaymentHistory:false}),b=local.backend;
 let browser,page;
 const outside=[],errors=[],http=[],origin=new URL(local.url).origin;
 const ids=new Set(),accept='application/vnd.sisventas.sale-return.v1+json, application/json';
 let negotiated=0;
 const remember=id=>{
  a.match(id,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  a.equal(ids.has(id),false);ids.add(id);
 };
 a.equal(new URL(local.url).hostname,'127.0.0.1');
 t.after(async()=>{try{await browser?.close();}finally{local.server.closeAllConnections();await new Promise(done=>local.server.close(done));}});
 const {actor,approved}=await seed(b);
 const touch=width<600;
 browser=await chromium.launch({executablePath:process.env.SV_CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless:true,args:['--disable-background-networking','--disable-sync','--no-first-run']});
 page=await browser.newPage({viewport:{width,height:860},hasTouch:touch,isMobile:touch,serviceWorkers:'block'});
 page.setDefaultTimeout(6500);
 page.on('pageerror',e=>errors.push(e.message));
 page.on('response',r=>{if(r.status()>=400)http.push([new URL(r.url()).pathname,r.status()]);});
 await page.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url());
  if(url.origin!==origin){outside.push(url.origin);return route.abort();}
  if(!['/','/fixture-start.js','/fixture-bootstrap.js','/laboral/capacidades'].includes(url.pathname))return route.continue();
  const response=await route.fetch({maxRedirects:0});
  if(!response.ok())return route.fulfill({response});
  let body=await response.text();
  if(url.pathname==='/'){
   const tag=require('./helpers/active-app').readActiveApp().index.match(/<script [^>]*src="[^"]*\/guarded-writes\.js[^"]*"><\/script>/)?.[0];
   if(tag&&!body.includes(tag))body=body.replace('<script src="/fixture-start.js">',tag+'<script src="/fixture-start.js">');
  }else if(url.pathname==='/fixture-start.js'){
   body=body.replace('window.tienePermiso=()=>true;window.permisoModulo=()=>true;window.svPuedeLeerDominio=()=>true;','');
  }else if(url.pathname==='/fixture-bootstrap.js'){
   body=body.replace("__moduleAuditSourceControl.hold(['productos','empleados']);",'');
  }else{
   const payload=JSON.parse(body);
   if(req.headers().accept===accept&&payload.saleReturn?.enabled&&payload.saleReturn.coordinated){
    negotiated++;
    payload.saleReturn=Return.capability({enabled:true,coordinated:true,originalBudget:true,rulesDigest:payload.saleReturn.rules.digest});
   }
   body=JSON.stringify(payload);
  }
  return route.fulfill({response,body});
 });
 const press=button=>touch?button.tap():button.click();
 const button=(root,name)=>root.getByRole('button',{name,exact:true});
 const list=page.locator('#ppto-list-view'),detail=page.locator('#ppto-detalle-view'),sale=page.locator('#venta-detalle-view');
 const shot=async name=>{if(out){fs.mkdirSync(out,{recursive:true});await page.screenshot({path:path.join(out,width+'-'+name+'.png')});}};
 const open=async()=>{
  await list.waitFor();
  await press(list.locator('[data-ppto-ref]').filter({hasText:approved.id}).first());
  await detail.waitFor();
  await button(detail,'Convertir a venta').waitFor();
 };
 try{
  await page.goto(local.url);
  await page.locator('#ventas-tbody tr').nth(1).waitFor();
  a.equal(await page.evaluate(()=>typeof SVGuardedWrites.save),'function');
  if(touch){await press(button(page,'Menú'));await page.locator('.sidebar.open').waitFor();}
  else await page.locator('.sidebar').hover();
  await press(page.locator('.sidebar .nav-item[onclick]:visible').filter({hasText:/^\s*Presupuestos\s*$/}));
  if(touch)await page.locator('#mob-overlay').waitFor({state:'hidden'});else await page.mouse.move(900,130);
  await open();
  const back=button(sale,'A presupuesto');
  const convert=async count=>{
   await press(button(detail,'Convertir a venta'));
   await press(button(page,'Confirmar'));
   await sale.waitFor();await back.waitFor();
   a.equal(b.get(sp).total,300);a.equal(b.get(bp).estado,'convertido');
   remember(b.get(sp).conversionId);
   const events=Object.values(b.get(bp).audit).filter(e=>e.conversionId===b.get(sp).conversionId);
   a.equal(events.length,2);
   a.deepEqual(events.find(e=>e.tipo==='conversion_presupuesto_venta'),
    Object.values(b.get(sp).audit).find(e=>e.conversionId===b.get(sp).conversionId));
   a.ok(events.some(e=>e.accion==='Cliente considerado visto y aceptado al convertir a venta'));
   a.equal(b.commands.filter(isConversion).length,count);
   return b.get(sp).id;
  };
  const first=await convert(1);
  await shot('sale');
  const reopen=async count=>{
   const cid=b.get(sp).conversionId;
   await press(back);await press(button(page,'Confirmar'));
   await detail.waitFor();await button(detail,'Convertir a venta').waitFor();
   a.equal(await detail.locator('#ppto-det-numero').innerText(),approved.id);
   a.equal(b.get(sp),null);a.equal(b.get(bp).estado,'aprobado_int');
   a.deepEqual(b.get(bp).items,approved.items);
   const rid=b.get(bp).retornoId;
   remember(rid);
   a.equal(Object.values(b.get(bp).audit).filter(e=>e.conversionId===cid&&e.retornoId===rid).length,1);
   a.equal(b.commands.filter(q=>q.purpose==='sale-return-to-budget').length,count);
   await shot('return'+count);
   await press(button(detail,'Volver'));await open();
  };
  await reopen(1);
  const second=await convert(2);a.notEqual(second,first);
  await reopen(2);
  const third=await convert(3);a.notEqual(third,second);
  a.equal(ids.size,5);a.ok(negotiated>0);
  await press(back);await button(page,'Confirmar').waitFor();
  const db={ref:p=>({get:async()=>({val:()=>b.get(p)})})};
  const payments=require('../cotizador/payment-commands').createPaymentCommands({authorize:b.gateway.authorize,
   db,store:b.store,guard:b.guard,enabled:true});
  await payments.execute(actor,{id:'fixture-payment-one',kind:'registrar',opciones:{grupoPago:'group-one',
    solicitudes:[{ventaFbKey:saleKey,ventaId:third,presupuestoFbKey:key,conversionId:b.get(sp).conversionId,
     pagoKey:'payment-one',monto:100,pago:{fecha:approved.fecha,usuario:approved.creadaPor,ts:Date.now()}}],montoTotal:100}});
  const before=structuredClone(b.state.sisventas),count=b.commits.length,commands=b.commands.length;
  const conflict=page.waitForResponse(r=>new URL(r.url()).pathname==='/laboral/escritura'&&r.status()===409);
  await press(button(page,'Confirmar'));
  const rejection=await (await conflict).json();
  a.match(rejection.mensaje,/cobros/);
  const check=page.waitForResponse(r=>new URL(r.url()).pathname==='/laboral/operacion');
  await press(button(page,'Consultar operación'));
  a.equal((await (await check).json()).status,'rejected');
  await page.waitForFunction(()=>window.__moduleAudit.notes.some(s=>/cobros/.test(s)));
  a.equal(b.commands.length,commands+1);
  a.equal(b.commands.at(-1).purpose,'sale-return-to-budget');
  a.deepEqual(b.state.sisventas,before);a.equal(b.commits.length,count+1);
  const receipt='sv_labor_receipts/'+b.commands.at(-1).id,terminal=b.commits.at(-1);
  a.deepEqual(Object.keys(terminal).sort(),['sv_labor_guard',receipt]);
  a.equal(terminal.sv_labor_guard,null);
  a.equal(terminal[receipt].result.committed,false);
  a.equal(terminal[receipt].result.code,'SV_LABOR_CANCELLED');
  a.equal(b.get(sp).totalPagado,100);a.equal(b.get(bp).estado,'convertido');
  a.equal(b.get('sisventas/pagos/payment-one').monto,100);
  a.equal(await sale.isVisible(),true);
  await shot('paid');
  a.deepEqual(errors,[]);a.deepEqual(outside,[]);
 }catch(e){
  await shot('failed');
  t.diagnostic(JSON.stringify({outside,errors,http:http.slice(-8),notes:await page.evaluate(()=>window.__moduleAudit?.notes?.slice(-5)),
   visible:(await page.locator('body').innerText()).slice(-580),state:b.get(bp)?.estado,commands:b.commands.map(q=>[q.kind,q.path,q.purpose])}));
  throw e;
 }
}
for(const width of [1280,390])test('PP local activo ↔ venta · '+width,{timeout:60000},t=>run(width,t));
