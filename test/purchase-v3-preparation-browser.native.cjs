'use strict';
const test=require('node:test'),a=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),os=require('node:os'),{setTimeout:delay}=require('node:timers/promises');
const H=require('./helpers/purchase-native-runtime.cjs'),Browser=require('./helpers/purchase-native-browser.cjs'),runtime=H.prerequisites();
let emulator;
function sharedEmulator(){emulator??=H.openEmulator({runtime});return emulator;}
test.after(async()=>{const native=await emulator?.catch(()=>undefined);await native?.close();});
for(const exterior of [false,true])test('browser '+(exterior?'exterior 1280':'local 390')+' saves, cancels confirmation, confirms, receives and closes through Firebase',{concurrency:false,timeout:240000,skip:runtime.missing.length?runtime.missing.join('; '):false},async t=>{
 const input=require('./helpers/purchase-preparation-native-data.cjs')(exterior),provider=input.proveedores.provider;
 provider.pais=exterior?'Paraguay':'Argentina';input.productos.product.proveedores=[{proveedorKey:'provider',nombre:provider.nombre,precio:exterior?2000:12,disponibilidad:'disponible',...(exterior?{monedaOriginal:'USD',precioOriginal:2,dolarUsado:1000}:{})}];input.config={tipoCambio:{oficial:1000}};
 if(exterior)Object.assign(input.listas_materiales.list.simuladorParaguay.parameters,{usdMode:'manual',usdtExchange:'manual',remoteTotalARS:0});
 const f=await H.create({originals:input,runtime,native:await sharedEmulator()}),projected=[];let ui,closeProjection,stage="opening";
 try{
  const joint=f.raw.require('./purchase-relations-projector').create({guard:f.backend.guard,store:f.backend.store,stageProjection:({scope,plan})=>scope.projectPurchaseRelations(plan),actor:operationId=>({uid:'sv-labor-service',mode:'server',operation:'purchase-relations-project',opId:'purchase_projection_'+operationId,input:{operationId}})}),dispatcher=f.raw.require('./purchase-change-dispatcher').create({store:f.backend.store,joint,commercial:f.projector,enabled:true});
  ui=await Browser.purchaseNativeBrowser({native:f.native,width:exterior?1280:390,preview:true,holdProject:false,issuer:f.issuer,projector:{async process(id){if(closeProjection){closeProjection.arrived(id);await closeProjection.release;}const result=await dispatcher.process(id);projected.push(id);return result;}},masters:{products:input.productos,providers:[{fbKey:'provider',...provider}],sales:[{fbKey:'sale',...input.ventas.sale}],exchangeRates:input.config.tipoCambio}});
  const page=ui.page,planner=page.locator('#py-planner'),dialog=page.locator('.sv-system-dialog-overlay'),listPath='sisventas/listas_materiales/list';
  async function openList(finished=false){if(exterior){await page.getByRole('button',{name:'Balance de compra',exact:true}).click();if(finished){const summary=page.locator('#balance-compra-content details[data-bc-fold=finished] > summary');await summary.waitFor({state:'visible'});if(await page.locator('#balance-compra-content details[data-bc-fold=finished]:not([open])').count())await summary.click();}await page.locator('#balance-compra-content button[onclick="abrirBalanceCompra(\'list\')"]:visible').click();}else{await page.getByRole('button',{name:'Órdenes',exact:true}).click();await page.getByRole('button',{name:'Listas de materiales',exact:true}).click();await page.locator('#oc2-lists tr[onclick="ocAbrirListaMateriales(\'list\')"]:visible').click();}}
  async function effects(count){const until=Date.now()+30000;while(projected.length<count&&!ui.errors.length&&Date.now()<until)await delay(20);a.equal(projected.length,count,JSON.stringify(ui.errors.map(e=>e.message)));a.equal(ui.commits.length,count);for(const id of ui.commits)a.equal(await f.native.get('sv_purchase_pending/'+id),null);}
  await page.waitForFunction(()=>SisVentasCompras.state.loaded.listas_materiales&&SisVentasCompras.state.purchaseCommercialPending===false);
  stage="save";await openList();await planner.locator('[data-field="agreed"]').fill(exterior?'2':'11');
  await planner.locator('[data-save]').click();await effects(2);await page.waitForFunction(()=>SisVentasCompras.state.purchaseCommercialPending===false&&!SVPurchaseCommercial.hasPending());
  stage="confirm/cancel";const persisted=await f.native.get(listPath+'/simuladorParaguay');if(exterior)a.ok(persisted?.exteriorAppliedAt,"Guardar debe confirmar el sello de aplicación exterior");a.equal(await page.evaluate(()=>SisVentasCompras.state.activeList.simuladorParaguay.exteriorAppliedAt),persisted.exteriorAppliedAt,'The view must retain the confirmed server stamp');
  await planner.locator('[data-tab="summary"]').click();const beforeCancel=await f.native.get('sisventas');await planner.locator('[data-confirm]').click();await dialog.getByRole('button',{name:'Cancelar',exact:true}).click();await dialog.waitFor({state:'hidden'});a.equal(await planner.locator('[data-confirm]').isVisible(),true);t.diagnostic('Foco tras cancelar: '+await page.evaluate(()=>document.activeElement?.matches('#py-planner [data-confirm]')?'confirmar':document.activeElement?.tagName||'ninguno'));a.equal(ui.commits.length,2);a.deepEqual(await f.native.get('sisventas'),beforeCancel);
  await planner.locator('[data-confirm]').click();await dialog.getByRole('button',{name:'Confirmar',exact:true}).click();await planner.waitFor({state:'hidden',timeout:45000});await effects(5);
  const orderIds=await f.native.get(listPath+'/ordenesIds');a.equal(orderIds.length,1);a.equal(await f.native.get('sisventas/inventario_operativo/product/general'),2);a.equal(await f.native.get('sisventas/inventario_operativo/product/reservado'),1);a.equal(await f.native.get('sisventas/inventario_operativo/product/enCompra'),1);
  stage='receive';await page.getByRole('button',{name:'Órdenes',exact:true}).click();await page.getByRole('button',{name:'Órdenes por proveedor',exact:true}).click();await page.locator('[onclick="ocAbrirOrden(\''+orderIds[0]+'\')"]:visible').click();const order=page.locator('#oc-order-modal');await order.locator('.oc-receive-now').fill('1');await order.locator('.oc-real-cost').fill(exterior?'2200':'12');await order.locator('.oc-item-provider').selectOption('provider');await order.getByRole('button',{name:'Registrar recepción',exact:true}).click();await order.waitFor({state:'hidden',timeout:45000});await effects(6);
  stage='close before projection';
  await openList(true);
  const closeButton=planner.locator('[data-reconcile]');
  const success=planner.locator('[role="status"]').getByText('Compra cerrada:',{exact:false});
  let arrived,release;
  const projectionStarted=new Promise(resolve=>{arrived=resolve;});
  const releaseProjection=new Promise(resolve=>{release=resolve;});
  closeProjection={arrived,release:releaseProjection,unblock:release};
  await closeButton.click();
  const committed=await Promise.race([projectionStarted,delay(30000,null,{ref:false})]);
  a.ok(committed,'El cierre debe emitir un commit antes de la proyección');
  try{
   a.equal(await success.isVisible(),false,'No informar compra cerrada antes de la proyección');
   a.equal(await closeButton.isEnabled(),false,'Bloquear un segundo cierre durante la proyección');
   a.equal(projected.length,6);
  }finally{release();}
  stage='close after projection';
  await success.waitFor({timeout:45000});
  await effects(7);
  a.equal(await closeButton.count(),0);
  a.equal(await f.native.get(listPath+'/estado'),'cerrada');a.equal(await f.native.get('sisventas/ventas/sale/total'),121);a.equal(await f.native.get('sisventas/ventas/sale/responsableUid'),'fixture_admin');a.equal(await f.native.get('sisventas/ventas/sale/costoTotal'),exterior?2210:22);a.equal(await f.native.get('sisventas/inventario_operativo/product/general'),2);a.equal(await f.native.get('sisventas/inventario_operativo/product/reservado'),2);a.equal(await f.native.get('sisventas/inventario_operativo/product/enCompra'),0);a.deepEqual(ui.errors,[]);a.deepEqual(ui.unexpectedHttp,[]);a.equal(await page.evaluate(()=>httpWrites),0);
  const screenshot=path.join(fs.mkdtempSync(path.join(os.tmpdir(),'purchase-full-click-')),'closed.png');await page.screenshot({path:screenshot,fullPage:true});t.diagnostic(JSON.stringify({screenshot,commits:ui.commits}));
 }catch(error){
  if(ui){
   const browser=await ui.page.evaluate(()=>{
    const footer=document.querySelector('#py-planner .ep-foot > [role=status]'),save=document.querySelector('#py-planner [data-save]');
    return {notes,sdkFailures,sdkReads:sdkReadMetrics,footer:footer?.textContent?.trim()??null,
     save:save?{disabled:save.disabled,busy:save.getAttribute('aria-busy')}:null};
   }).catch(()=>null);
   const get=path=>f.native.get(path).catch(()=>undefined);
   const [requests,pending,active,head,firstIntent]=await Promise.all([
    get('sv_purchase_requests'),get('sv_purchase_pending'),get('sv_purchase_commercial_active'),get('sv_purchase_head'),
    ui.commits.length?get('sv_purchase_changes/'+ui.commits[0]):null
   ]);
   const ids=[...new Set([...Object.keys(requests||{}),...ui.commits])].slice(0,8);
   const attempts=await Promise.all(ids.map(async id=>{
    const [approval,receipt]=await Promise.all([get('sv_purchase_approvals/'+id),get('sv_purchase_receipts/'+id)]);
    return {id,kind:requests?.[id]?.kind??null,approval:approval?{status:approval.status??'approved',message:approval.message??null}:null,
     receipt:receipt?{committed:receipt.committed,rejected:receipt.rejected??false,message:receipt.message??null}:null};
   }));
   if(stage==='save'){
    try{
     const {captureAndDiagnose}=require('./helpers/purchase-native-save-replay.cjs');
     const replay=await captureAndDiagnose({native:f.native,raw:f.raw,sourceRoot:path.resolve(__dirname,'..'),
      rulesFile:runtime.rulesBase,stage,sdk:{browser,commits:ui.commits,projected,errors:ui.errors.map(e=>e.message)}});
     t.diagnostic(JSON.stringify({saveReplay:replay}));
    }catch(snapshotError){
     t.diagnostic(JSON.stringify({saveReplayCaptureFailed:snapshotError.code??snapshotError.name}));
    }
   }
   t.diagnostic(JSON.stringify({stage,commits:ui.commits,projected,errors:ui.errors.map(e=>e.message),
    firstIntentKind:firstIntent?.kind??null,attempts,pending,active,head,browser}));
  }
  throw error;
 }finally{
  closeProjection?.unblock();
  let reuse=false;
  try{if(ui){await ui.close();reuse=true;}}
  finally{t.diagnostic(JSON.stringify(await f.close({reuse})));}
 }
});
