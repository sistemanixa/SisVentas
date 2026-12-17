'use strict';
// Run explicitly, with the isolated Chrome slot. No remote credentials or data.
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright'),{start}=require('./fixtures/commercial-full-app.cjs');
const {coordinate,isConversion}=require('./helpers/commercial-budget-port.cjs');
const {createPaymentCommands}=require('../cotizador/payment-commands');
const {normalizeRtdb}=require('../cotizador/payment-membership-index');
const Return=require('../cotizador/sale-return-to-budget');
const out=process.env.SV_OPERATOR_OUTPUT;
const f8=process.env.SV_F8_LOCAL==='1'?require('./helpers/f8-operator.cjs'):null;
async function run(width,t,purchaseLabWithoutHistory=false){
 const local=await start({purchaseLabWithoutHistory,count:2,budgetSDK:true,regionalPaymentHistory:false});
 let browser,page,phase='arranque';
 t.after(async()=>{try{await browser?.close();}finally{local.server.closeAllConnections();await new Promise(done=>local.server.close(done));}});
 const b=local.backend,origin=new URL(local.url).origin,requests=[],errors=[],outside=[],http=[],selection=[];
 a.equal(new URL(local.url).hostname,'127.0.0.1');
 coordinate(b);
 let clientKey,operator;
 if(f8){f8.seed(b);a.equal(f8.needsCoordinator(b.get),!purchaseLabWithoutHistory);}
 const commit=b.store.commit;
 b.store.commit=async(...args)=>{
  await commit(...args);
  for(const bucket of ['presupuestos','ventas']){
   const rows=b.state.sisventas[bucket]||{};
   for(const k of Object.keys(rows))rows[k]=normalizeRtdb(rows[k]);
  }
 };
 const payments=createPaymentCommands({authorize:b.gateway.authorize,db:{ref:p=>({get:async()=>({val:()=>b.get(p)})})},store:b.store,guard:b.guard,enabled:true});
 const touch=width<600;
 browser=await chromium.launch({executablePath:process.env.SV_CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless:true,args:['--disable-background-networking','--disable-sync','--no-first-run']});
 page=await browser.newPage({viewport:{width,height:890},isMobile:touch,hasTouch:touch,serviceWorkers:'block'});
 page.setDefaultTimeout(7000);
 const drafts=f8&&require('./helpers/f8-draft-port.cjs').create(b);
 if(f8)await page.exposeFunction('f8DraftCompare',drafts.compare);
 page.on('pageerror',e=>errors.push(e.message));
 page.on('response',r=>{if(r.status()>=400)http.push([new URL(r.url()).pathname,r.status()]);});
 await page.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url());
  if(url.origin!==origin){outside.push(url.origin);return route.abort();}
  if(url.pathname==='/cobranzas/operacion'){
   try{
    a.equal(req.method(),'POST');
    const actor=await payments.authorize({method:req.method(),url:url.pathname,headers:req.headers()});
    const body=req.postDataJSON();requests.push(structuredClone(body));
    const reply=await payments.execute(actor,body);
    return route.fulfill({status:200,json:reply});
   }catch(e){
    errors.push(e.message);
    return route.fulfill({status:e.statusCode||500,json:{ok:false,mensaje:e.message,code:e.code}});
   }
  }
  if(url.pathname==='/fixture-read'){
   const {path:p}=JSON.parse(url.searchParams.get('spec'));
   if(p.startsWith('sv_commercial_pages/v1/'))selection.push(p);
  }
  if(!['/','/fixture-start.js','/fixture-bootstrap.js','/laboral/capacidades'].includes(url.pathname))return route.continue();
  const response=await route.fetch({maxRedirects:0});
  if(!response.ok())return route.fulfill({response});
  let body=await response.text();
  if(url.pathname==='/'){
   const tag=require('./helpers/active-app').readActiveApp().index.match(/<script [^>]*src="[^"]*\/guarded-writes\.js[^"]*"><\/script>/)?.[0];
   if(tag&&!body.includes(tag))body=body.replace('<script src="/fixture-start.js">',tag+'<script src="/fixture-start.js">');
  }else if(url.pathname==='/fixture-start.js'){
   if(f8)body=require('./helpers/f8-draft-port.cjs').install(body);
   if(f8)body=body.replace("ref.path+'/copy-fixture'","ref.path+(ref.path==='sisventas/clientes'?'/client-'+crypto.randomUUID():'/copy-fixture')");
   body=body.replace('window.tienePermiso=()=>true;window.permisoModulo=()=>true;window.svPuedeLeerDominio=()=>true;','');
  }else if(url.pathname==='/fixture-bootstrap.js'){
   body=body.replace("__moduleAuditSourceControl.hold(['productos','empleados']);",'');
  }else{
   const payload=JSON.parse(body);
   payload.payments={enabled:payments.capability(),version:1};
   payload.adminExpense={enabled:false,version:1};
   if(req.headers().accept==='application/vnd.sisventas.sale-return.v1+json, application/json'&&payload.saleReturn?.enabled&&payload.saleReturn.coordinated){
    payload.saleReturn=Return.capability({enabled:true,coordinated:true,originalBudget:true,rulesDigest:payload.saleReturn.rules.digest});
   }
   body=JSON.stringify(payload);
  }
  return route.fulfill({response,body});
 });
 const press=button=>touch?button.tap():button.click();
 const button=(root,name)=>root.getByRole('button',{name,exact:true});
 const list=page.locator('#ppto-list-view'),form=page.locator('#ppto-form-view'),detail=page.locator('#ppto-detalle-view'),sale=page.locator('#venta-detalle-view');
 const tag=f8?(purchaseLabWithoutHistory?'received-':'rejected-'):'';
 const shot=async name=>{if(out){fs.mkdirSync(out,{recursive:true});await page.screenshot({path:path.join(out,width+'-'+tag+name+'.png')});}};
 async function navigate(label,id){
  if(touch){await press(button(page,'Menú'));await page.locator('.sidebar.open').waitFor();}
  else await page.locator('.sidebar').hover();
  await press(page.locator('.sidebar .nav-item[onclick]:visible').filter({hasText:new RegExp('^\\s*'+label+'\\s*$')}));
  if(touch)await page.locator('#mob-overlay').waitFor({state:'hidden'});else await page.mouse.move(910,140);
  await page.locator('#page-'+id+'.active').waitFor();
 }
 try{
  await page.goto(local.url);
  await page.locator('#ventas-tbody tr').nth(1).waitFor();
  a.equal(await page.evaluate(()=>typeof SVGuardedWrites.save),'function');
  if(f8){phase='alta cliente';clientKey=await f8.client({navigate,button,page,press,b});}
  phase='alta';
  await navigate('Presupuestos','presupuesto');
  await press(button(list,'Nuevo presupuesto'));await form.waitFor();
  const name=f8?'F8LOCAL PRUEBA':'Cliente ficticio';
  await form.locator('#pp-cli').fill(name);
  const drop=page.locator('#busq-drop-global');
  if(f8){
   await drop.getByText(f8.secondAddress,{exact:true}).waitFor();
   a.equal(await drop.getByText(name,{exact:true}).count(),2);
   await press(drop.getByText(f8.secondAddress,{exact:true}));
   a.equal(await form.locator('#pp-cli-id').inputValue(),clientKey);
   a.ok((await form.locator('#pp-domicilio-seleccion').innerText()).includes(f8.secondAddress));
  }else await press(drop.getByText(name,{exact:true}).first());
  const row=form.locator('#pp-body tr').first();
  await press(row.locator('.prod-selector'));
  await page.locator('#prod-drop-inp').fill('P-0');
  await press(page.locator('#prod-drop-list .prod-drop-item[data-pid="p0"]'));
  await press(button(page,'Seguir cargando'));
  await row.locator('.qty').fill('2');await row.locator('.qty').press('Tab');
  await form.locator('#pp-obs').fill('Operador sintético · pago total');
  if(f8)await page.evaluate(()=>svDrafts.flush());
  await press(button(form,'Aprobar y guardar'));
  const confirm=button(page,'Confirmar');
  await list.filter({visible:true}).or(confirm).first().waitFor();
  if(await confirm.isVisible())await press(confirm);
  await list.waitFor();a.equal(local.budgetSDKWrites.length,0);
  const keys=Object.keys(b.get('sisventas/presupuestos'));a.equal(keys.length,1);
  const key=keys[0],saleKey='ppto_'+key,bp='sisventas/presupuestos/'+key,sp='sisventas/ventas/'+saleKey;
  a.equal(b.commands.filter(cmd=>cmd.kind==='set'&&cmd.path===bp).length,1);
  const approved=structuredClone(b.get(bp));a.equal(approved.estado,'aprobado_int');a.equal(approved.total,242);
  phase='conversión';
  await press(list.locator('[data-ppto-ref]:visible').filter({hasText:approved.id}).first());await detail.waitFor();
  await press(button(detail,'Convertir a venta'));await press(confirm);
  await sale.waitFor();await button(sale,'A presupuesto').waitFor();
  const converted=structuredClone(b.get(sp));
  a.equal(converted.total,242);a.ok(converted.conversionId);a.equal(converted.presupuestoFbKey,key);
  a.equal(b.commands.filter(isConversion).length,1);a.equal(b.get(bp).estado,'convertido');
  if(f8){
   a.equal(approved.clienteFbKey,clientKey);a.equal(converted.clienteFbKey,clientKey);
   const row=converted.items[0];a.equal(row.imagenUrl,b.get('sisventas/productos/p0/imagenUrl'));
   t.diagnostic(JSON.stringify({shape:Object.fromEntries(Object.entries(row).map(([k,v])=>[k,typeof v]))}));
  }
  await shot('converted');
  phase='recarga';
  await page.reload();
  await page.locator('#ventas-tbody tr').nth(1).waitFor();
  if(f8){
   const link=f8.verifySite(b,clientKey);
   await navigate('Clientes','clientes');
   await page.waitForFunction(k=>clientesUnificadosIndice[k]&&clientesUnificadosData[clientesUnificadosIndice[k].clienteKey],clientKey);
   a.deepEqual(await page.evaluate(k=>clientesUnificadosIndice[k],clientKey),link);
   await press(page.locator('#page-clientes .cli-grupo-row:visible').filter({hasText:name}).locator('.cli-grupo-toggle'));
   await page.locator('#page-clientes .cli-sede-row:visible').filter({hasText:f8.secondAddress}).waitFor();
   f8.checkClientCommit(b,clientKey,link.clienteKey);
   a.equal(b.get(bp).clienteFbKey,clientKey);a.equal(b.get(sp).clienteFbKey,clientKey);
   await shot('site');
  }
  await navigate('Cobranzas','cobranzas');
  phase='selector paginado';
  const picker=page.locator('#cob-venta');
  const startReads=selection.length;
  await picker.fill(converted.id);
  const option=page.locator('#cob-drop button').filter({hasText:converted.id});
  await option.waitFor();await shot('selector');await press(option);
  await page.waitForFunction(()=>window._svPagedCollectionSelected?._svPagedCollectionRecord===true);
  const actual=await page.evaluate(()=>window._svPagedCollectionSelected);
  for(const [k,v] of Object.entries({id:converted.id,fbKey:saleKey,presupuestoFbKey:key,conversionId:converted.conversionId,total:242,totalPagado:0}))a.equal(actual[k],v,k);
  a.ok(selection.slice(startReads).includes('sv_commercial_pages/v1/records/collection/'+saleKey));
  a.equal(await picker.inputValue(),converted.id);
  phase='pago';
  await press(button(page,'Saldo total'));await page.locator('#cob-medio').selectOption({label:'Efectivo'});
  const ack=page.waitForResponse(r=>new URL(r.url()).pathname==='/cobranzas/operacion');
  await press(button(page,'Registrar pago y emitir recibo'));
  a.equal((await ack).status(),200,errors.join(' '));
  await page.waitForFunction(()=>window.__moduleAudit.notes.some(s=>/Pago registrado correctamente/.test(s)));
  a.equal(requests.length,1);const [request]=requests;
  a.equal(request.kind,'registrar');a.equal(request.opciones.solicitudes.length,1);
  const [ref]=request.opciones.solicitudes;
  for(const [k,v] of Object.entries({ventaId:converted.id,ventaFbKey:saleKey,presupuestoFbKey:key,conversionId:converted.conversionId,monto:242}))a.equal(ref[k],v,k);
  a.equal(b.get(sp).totalPagado,242);a.equal(b.get(sp).estadoPago,'pago_total');
  const paymentKey=ref.pagoKey||ref.pago.fbKey;
  a.deepEqual(Object.keys(b.get('sisventas/pagos')),[paymentKey]);
  a.equal(b.get('sisventas/pagos/'+paymentKey).monto,242);
  a.equal(b.get('sisventas/pagos/'+paymentKey).ventaFbKey,saleKey);
  a.deepEqual(b.get(sp).items,converted.items);
  phase='reabrir con saldo';
  await page.reload();await page.locator('#ventas-tbody tr').nth(1).waitFor();
  const current=page.locator('#ventas-list-view').getByText(converted.id,{exact:true}).filter({visible:true}).first();
  await press(current);await sale.waitFor();
  const back=button(sale,'A presupuesto');await back.waitFor();
  const text=await sale.innerText();
  a.match(text,/pagado\s*\$\s*242,00/i);a.match(text,/saldo\s*\$\s*0,00/i);
  await shot('paid');
  if(f8){
   phase='preparar compra';operator=await f8.connect(b,page,t);
   await f8.purchase({operator,press,button,page,sale,navigate,shot,sp,saleKey,b,t,phase:s=>{phase=s;}});
   const remote=b.get('sv_borradores/u');
   a.ok(drafts.commits.some(x=>x.deleted),'El presupuesto confirmado debe retirar su borrador');
   a.ok(Object.values(remote).every(x=>x.deleted===true));
   const localState=await page.evaluate(()=>({
    warnings:__moduleAudit.notes.filter(m=>/borrador guardado|baja del borrador|sincronizar los borradores/i.test(m)),
    dirty:Object.keys(localStorage).filter(k=>k.startsWith('sv:draft-base:v2:')),
    deleted:Object.keys(localStorage).filter(k=>k.startsWith('sv:commercial-draft:v2:')).map(k=>JSON.parse(localStorage[k]))
   }));
   a.deepEqual(localState.warnings,[]);a.deepEqual(localState.dirty,[]);
   a.deepEqual(Object.fromEntries(localState.deleted.map(d=>[d.id,d])),remote);
   t.diagnostic(JSON.stringify({draftTransactions:drafts.commits.length,removedDrafts:Object.keys(remote).length,dirty:localState.dirty.length}));
   if(purchaseLabWithoutHistory){
    phase='continuidad por comandos de OT tras relectura en pantalla';
    await require('./helpers/f8-operator-ot.cjs').finishReceivedSale(b,saleKey);
    const linked=b.get(sp+'/otId');
    a.equal(b.get('sisventas/ordenes_trabajo/'+linked+'/clienteFbKey'),clientKey);
    a.equal(b.get(sp+'/presupuestoFbKey'),key);
    a.equal(b.get(bp+'/estado'),'convertido');
    t.diagnostic('Mismo árbol local tras la recarga. OT creada, entregada, instalada y cerrada por comandos, sin pulsaciones de OT en navegador.');
   }
   a.deepEqual(errors,[]);a.deepEqual(outside,[]);a.equal(requests.length,1);
   return;
  }
  phase='retorno impedido';
  const before=structuredClone(b.state.sisventas),n=b.commits.length;
  await press(back);await press(confirm);
  const verify=button(page,'Consultar operación');
  await verify.waitFor();await press(verify);
  await page.waitForFunction(()=>window.__moduleAudit.notes.some(s=>/cobros/.test(s)));
  a.equal(b.commands.filter(q=>q.purpose==='sale-return-to-budget').length,1);
  a.equal(b.commits.length,n+1);a.equal(b.commits.at(-1)['sv_labor_receipts/'+b.commands.at(-1).id].result.committed,false);
  a.deepEqual(b.state.sisventas,before);a.equal(requests.length,1);
  a.equal(await sale.isVisible(),true);await shot('blocked');
  a.deepEqual(errors,[]);a.deepEqual(outside,[]);
 }catch(e){
  await shot('failed');
  t.diagnostic(JSON.stringify({phase,info:operator?.info(),errors,outside,http:http.slice(-8),reads:selection.slice(-6),payments:requests.length,
   state:Object.values(b.get('sisventas/presupuestos')||{}).map(r=>r.estado),
   ui:await page.evaluate(()=>({notes:window.__moduleAudit.notes?.slice(-6),body:document.body.innerText.slice(-460),picker:document.getElementById('cob-drop')?.textContent?.slice(0,150)}))}));
  throw e;
 }
}
for(const width of [1280,390]){
 if(f8){
  test('F8 · historial activo · '+width,{timeout:80000},t=>run(width,t));
  test('F8 · sin índices de historial o dependencias · '+width,{timeout:80000},t=>run(width,t,true));
 }else test('Operador · presupuesto, venta, cobro paginado y saldo · '+width,{timeout:80000},t=>run(width,t));
}
