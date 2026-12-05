'use strict';

const {test}=require('node:test'),assert=require('node:assert/strict'),{setTimeout:delay}=require('node:timers/promises');
const H=require('./helpers/purchase-native-runtime.cjs'),Browser=require('./helpers/purchase-native-browser.cjs');
const runtime=H.prerequisites();
const reviewId='ambiguous',approvedId='list',reviewSale='sale_ambiguous',approvedSale='sale';
const reviewName='Cliente ficticio · vínculo incompleto',approvedName='Cliente ficticio · material excluido';
const domain='sisventas/',listPath=id=>domain+'listas_materiales/'+id;
const saleBusinessFields=({audit,_svPurchaseOperation,_svReadRevision,_svReadOperation,...sale})=>sale;

function originals(){
 const input=require('./helpers/purchase-preparation-native-data.cjs')(false);
 const list=input.listas_materiales[approvedId],sale=input.ventas[approvedSale];
 Object.assign(list,{cliente:approvedName,fecha:'2026-12-04'});
 Object.assign(list.items[0],{incluir:false,usarExistente:0});
 Object.assign(sale,{cliente:approvedName,costoTotal:20,margenPct:80,audit:[{accion:'Registro ficticio original'}]});
 sale.items[0].origenCompra='Paraguay';
 const ambiguousList={...structuredClone(list),numero:'LM-10002',cliente:reviewName,ventaFbKey:reviewSale,ventaId:'V-FIXTURE-REVIEW'};
 delete ambiguousList.items;
 input.listas_materiales[reviewId]=ambiguousList;
 input.ventas[reviewSale]={...structuredClone(sale),id:'V-FIXTURE-REVIEW',cliente:reviewName,listaMaterialesId:reviewId};
 input.inventario_operativo.product={general:3,reservado:0,enCompra:0,consumido:0};
 input.pagos={example_payment:{ventaFbKey:approvedSale,ventaId:sale.id,monto:25,fecha:'2026-12-04'}};
 input.proveedores.provider.pais='Argentina';
 return input;
}

test('papelera de tarjeta con cero productos distingue cancelar una preparación y revisar un vínculo incompleto',
 {timeout:240000,skip:runtime.missing.length?runtime.missing.join('; '):false},async t=>{
  const input=originals(),fixture=await H.create({originals:input});
  let ui;
  try{
   const {native,raw,backend}=fixture;
   const joint=raw.require('./purchase-relations-projector').create({
    guard:backend.guard,store:backend.store,stageProjection:({scope,plan})=>scope.projectPurchaseRelations(plan),
    actor:id=>({uid:'sv-labor-service',mode:'server',operation:'purchase-relations-project',opId:'purchase_projection_'+id,input:{operationId:id}})
   });
   const projector=raw.require('./purchase-change-dispatcher').create({store:backend.store,joint,commercial:fixture.projector,enabled:true});
   const paths=['ventas','pagos','inventario_operativo','ordenes','ordenes_trabajo','listas_materiales'];
   const snapshot=async()=>Object.fromEntries(await Promise.all(paths.map(async key=>[key,await native.get(domain+key)])));
   const before=await snapshot();
   assert.equal(before.listas_materiales[reviewId].items,undefined,'RTDB devuelve el vínculo incompleto sin items');
   assert.equal(before.listas_materiales[approvedId].items[0].incluir,false);
   assert.equal(before.ordenes,null);
   assert.equal(before.ordenes_trabajo,null);
   assert.equal(await native.get('sv_purchase_pending'),null);

   ui=await Browser.purchaseNativeBrowser({
    native,preview:true,holdProject:true,issuer:fixture.issuer,projector,width:1280,
    masters:{products:input.productos,providers:[{fbKey:'provider',...input.proveedores.provider}],
     sales:Object.entries(input.ventas).map(([fbKey,row])=>({fbKey,...row}))}
   });
   const page=ui.page,dialog=page.locator('.sv-system-dialog-overlay'),notice=page.locator('#notice');
   const cardFor=name=>page.locator('[data-bc-fold=active] article.bc-card').filter({hasText:name});
   const trashFor=card=>card.getByRole('button',{name:'Eliminar preparación',exact:true});
   const assertZeroProducts=async card=>{
    await card.waitFor({state:'visible'});
    assert.equal((await card.locator('.bc-meta-products').textContent()).trim(),'0 productos');
   };
   await page.waitForFunction(()=>SisVentasCompras.state.loaded.listas_materiales&&SisVentasCompras.state.purchaseCommercialPending===false);
   await page.locator('[data-preview-page=balancecompra]').click();

   await t.test('lista omitida y venta con filas muestra revisión sin efectos de negocio',async()=>{
    const card=cardFor(reviewName);
    await assertZeroProducts(card);
    await trashFor(card).click();
    await dialog.getByRole('button',{name:'Confirmar',exact:true}).click();
    await notice.filter({hasText:/requiere revisar sus materiales|Volvé a abrirla antes de guardar/}).waitFor({state:'visible'});
    assert.equal(await card.isVisible(),true);
    assert.deepEqual(await snapshot(),before);
    assert.deepEqual(ui.commits,[]);
    assert.equal(await native.get('sv_purchase_pending'),null);
    const requests=Object.values(await native.get('sv_purchase_requests')||{});
    assert.equal(requests.length,1);
    assert.equal(requests[0].kind,'cancel-preparation');
    assert.equal(requests[0].input.listKey,reviewId);
    assert.equal(await native.get('sv_purchase_approvals/'+requests[0].operationId+'/status'),'rejected');
   });

   await t.test('todos los materiales excluidos: cancelar diálogo es inocuo y confirmar espera al proyector',async()=>{
    const card=cardFor(approvedName),trash=trashFor(card);
    const requestsBefore=await native.get('sv_purchase_requests');
    await assertZeroProducts(card);
    await trash.click();
    await dialog.getByRole('button',{name:'Cancelar',exact:true}).click();
    await dialog.waitFor({state:'hidden'});
    await trash.click();
    await dialog.waitFor({state:'visible'});
    assert.deepEqual(await snapshot(),before);
    assert.deepEqual(ui.commits,[]);
    assert.deepEqual(await native.get('sv_purchase_requests'),requestsBefore);
    assert.equal(await native.get('sv_purchase_pending'),null);

    await dialog.getByRole('button',{name:'Confirmar',exact:true}).click();
    const id=await Promise.race([ui.nextCommit,delay(30000,null,{ref:false})]);
    assert.ok(id,'Debe existir una operación SDK para la cancelación');
    assert.deepEqual(ui.commits,[id]);
    const request=await native.get('sv_purchase_requests/'+id);
    assert.equal(request.kind,'cancel-preparation');
    assert.equal(request.input.listKey,approvedId);
    assert.equal(await native.get('sv_purchase_pending/'+id),true);
    assert.equal(await notice.filter({hasText:/Preparación eliminada/}).count(),0);
    assert.equal(await page.locator('#oc-order-modal:visible').count(),0);

    const result=await ui.project();
    assert.equal(result.projected,true);
    await notice.filter({hasText:/Preparación eliminada/}).waitFor({state:'visible'});
    await card.waitFor({state:'detached'});
    assert.equal(await native.get('sv_purchase_pending/'+id),null);
    const after=await snapshot(),saved=await native.get(listPath(approvedId));
    for(const key of ['pagos','inventario_operativo','ordenes','ordenes_trabajo'])assert.deepEqual(after[key],before[key],key);
    assert.deepEqual(after.ventas[reviewSale],before.ventas[reviewSale]);
    assert.deepEqual(after.listas_materiales[reviewId],before.listas_materiales[reviewId]);
    assert.deepEqual(saleBusinessFields(after.ventas[approvedSale]),saleBusinessFields(before.ventas[approvedSale]));
    assert.equal(after.ventas[approvedSale]._svPurchaseOperation,id);
    const oldSaleAudit=Object.values(before.ventas[approvedSale].audit),newSaleAudit=Object.values(after.ventas[approvedSale].audit);
    assert.deepEqual(newSaleAudit.slice(0,oldSaleAudit.length),oldSaleAudit);
    assert.equal(newSaleAudit.filter(event=>event.operacionCompra===id).length,1);
    assert.equal(saved.estado,'cancelada');
    assert.equal(saved.cancelacionExteriorAplicada,id);
    assert.ok(Number.isSafeInteger(saved.exteriorCanceladoEn));
    assert.ok(saved.preparacionExteriorEliminada?.fecha>0);
    assert.equal(Object.values(saved.audit||{}).filter(event=>event.operacionCompra===id).length,1);
    assert.deepEqual(ui.commits,[id]);
   });
   assert.deepEqual(ui.errors,[]);
   assert.deepEqual(ui.unexpectedHttp,[]);
   assert.equal(await page.evaluate(()=>httpWrites),0);
  }finally{
   try{await ui?.close();}finally{t.diagnostic(JSON.stringify(await fixture.close()));}
  }
 });
