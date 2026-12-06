'use strict';
// Mandatory semantic callbacks for the closed S4 tree. Compiler arguments are
// trusted DataSnapshot expressions, never strings supplied by a receipt.
const N=require('./purchase-exterior-close-number-rules.cjs'),G=require('./purchase-exterior-close-group-rules.cjs'),B=require('./purchase-exterior-close-baseline-rules.cjs');
const E=require('./purchase-exterior-close-envelope-rules.cjs'),P=require('./purchase-exterior-close-price-rules.cjs'),M=require('./purchase-exterior-close-matrix-rules.cjs');
const Inventory=require('./purchase-exterior-close-inventory-port.cjs'),Order=require('./purchase-exterior-close-order-port.cjs'),Target=require('./purchase-exterior-close-target-policy.cjs');
const c=(s,k)=>s+".child('"+k+"')",v=(s,k)=>c(s,k)+'.val()',index=(s,n)=>s+'.child('+n+" + '')";
const and=xs=>'('+xs.map(x=>'('+x+')').join(' && ')+')',or=xs=>'('+xs.map(x=>'('+x+')').join(' || ')+')';
function create({identity,pointerPathsValidated=false}){
 // Only the installer that validates every targetsByPath physical path may
 // opt in. This is an offline compiler option, never a receipt field.
 const core=E.create({identity,pointerPathsValidated});
 function saleLinePort(ctx){const {receipt,record,target,relative}=ctx,price=index(c(receipt,'closingPrices'),v(target,'lineSlot'));return and([N.integer(c(target,'lineSlot'),0,4095),v(price,'slot')+' === '+v(target,'lineSlot'),v(price,'ventaKey')+' === '+v(record,'key'),v(price,'receivedDecimal/n')+' > 0',relative+".beginsWith('items/' + "+v(price,'lineIndex')+" + '/')"]);}
 function saleTotalPort({receipt,record}){const sale=index(c(receipt,'sales'),v(record,'saleSlot'));return and([v(sale,'recordSlot')+' === '+v(record,'slot'),v(sale,'slot')+' === '+v(record,'saleSlot'),v(sale,'costChanged')+' === true']);}
 function listLinks({post,intent,receipt,record,target,relative}){
  const value=v(target,'value'),sale=index(c(receipt,'sales'),v(record,'saleSlot')),orderRecord=index(c(receipt,'records'),v(c(receipt,'recordsByPath')+".child('sisventas/ordenes').child("+value+')','slot')),order=index(c(receipt,'orders'),v(orderRecord,'orderSlot')),liveOrder=post+".child('sisventas/ordenes').child("+v(order,'orderKey')+')';
  const orderLink=and([c(target,'value')+'.isString()',v(order,'orderKey')+' === '+value,v(order,'recordSlot')+' === '+v(orderRecord,'slot'),or([
   and([v(record,'domain')+" === 'ventas'",relative+" === 'ordenesCompraIds/' + "+v(order,'sourceListOrderIndex'),v(liveOrder,'ventaFbKey')+' === '+v(record,'key')]),
   and([v(record,'domain')+" === 'listas_materiales'",or([and([v(record,'key')+' === '+v(intent,'listKey'),relative+" === 'ordenesIds/' + "+v(order,'slot')]),and([v(record,'key')+' !== '+v(intent,'listKey'),v(liveOrder,'listaOrigenId')+' === '+v(record,'key'),relative+" === 'ordenesIds/' + "+v(order,'sourceListOrderIndex')])])])])]);
  return or([and([v(record,'domain')+" === 'ventas'",or([and([relative+" === 'compraEstado'",value+" === 'cerrada'"]),and([relative+" === 'listaMaterialesId'",value+' === '+v(sale,'sourceListId')]),and([relative+" === 'recepcionesAplicadas/' + "+v(intent,'operationId'),v(sale,'costChanged')+' === true',value+' === '+v(receipt,'stamp')])])]),
   and([v(record,'domain')+" === 'listas_materiales'",or([and([relative+" === 'estado'",value+" === 'cerrada'"]),and([relative+" === 'cerradaEn'",value+' === '+v(receipt,'stamp')]),and([relative+" === 'cerradaPor'",value+' === '+v(intent,'actorUid')]),and([relative+" === 'exteriorCloseOperationId'",value+' === '+v(intent,'operationId')])])]),orderLink]);
 }
 const ports={saleLine:saleLinePort,saleTotal:saleTotalPort,listLinks,inventory:Inventory.inventory,order:Order.leafReference};
 const targetPolicy=Target.create(ports).predicate;
 function summary({post,record}){
  const source=post+'.child('+v(record,'path')+')',mirror=post+".child('sisventas/compras_resumen').child("+v(record,'domain')+').child('+v(record,'key')+')';
  const eq=(left,right)=>and([left+'.exists() === '+right+'.exists()',left+'.val() === '+right+'.val()']);
  const branches=Object.entries(Target.summaryFields).map(([domain,fields])=>{
   const rules=[v(record,'domain')+' === '+JSON.stringify(domain)];
   for(const f of fields.concat(['_svReadRevision','_svReadOperation'])){
    if(['items','sources','simuladorParaguay','ordenesIds','compraConfirmacion','proveedoresFinales','costoReferenciaStock'].includes(f))continue;
    rules.push(['recepcionPendiente','aplicacionExteriorPendiente','cancelacionExteriorPendiente'].includes(f)?or([and([c(source,f)+'.exists()',v(source,f)+' !== false',v(mirror,f)+' === true']),and(['!'+c(source,f)+'.exists()','!'+c(mirror,f)+'.exists()'])]):or([c(source,f)+'.hasChildren()',eq(c(mirror,f),c(source,f))]));
   }
   if(domain==='inventario_operativo')for(const f of ['unit','order','number','stamp','receipt','basis'])rules.push(eq(c(mirror,'costoReferenciaStock/'+f),c(source,'costoReferenciaStock/'+f)));
   return and(rules);
  });
  return or([v(record,'domain')+" === 'ventas'",...branches]);
 }
 function record(ctx){const {receipt,record}=ctx;return and([core.recordProof(ctx),or([
  ...[['ventas','saleSlot','sales'],['listas_materiales','listSlot','lists'],['ordenes','orderSlot','orders'],['inventario_operativo','inventorySlot','inventory']].map(([domain,slot,name])=>{const row=index(c(receipt,name),v(record,slot));return and([v(record,'domain')+' === '+JSON.stringify(domain),N.integer(c(record,slot),0,63),v(row,'slot')+' === '+v(record,slot),v(row,'recordSlot')+' === '+v(record,'slot')]);})]),summary(ctx)]);}
 function price({post,intent,receipt,price}){
  const simulator=post+".child('sv_purchase_exterior_drafts').child("+v(intent,'listKey')+").child('simulator')",saleLine="root.child('sisventas/ventas').child("+v(price,'ventaKey')+").child('items').child("+v(price,'lineIndex')+" + '')",afterLine=post+".child('sisventas/ventas').child("+v(price,'ventaKey')+").child('items').child("+v(price,'lineIndex')+" + '')",sourceList="root.child('sisventas/listas_materiales').child("+v(price,'sourceListId')+')',material=index(c(sourceList,'items'),v(price,'materialIndex')),row=index(c(simulator,'rows'),v(price,'index')),extra=index(c(simulator,'extras'),v(price,'extraIndex')),materialList=index(c(receipt,'lists'),v(price,'materialListSlot'));
  const salePriceSlot=c(receipt,'priceByLine')+'.child('+v(price,'ventaKey')+').child('+v(price,'lineIndex')+" + '').child('slot').val()",materialPriceSlot=c(receipt,'priceByMaterial')+'.child('+v(price,'sourceListId')+').child('+v(price,'materialIndex')+" + '').child('slot').val()";
  const touchedSale=index(c(receipt,'sales'),v(price,'saleSlot')),touchedLine=index(c(touchedSale,'lines'),v(price,'saleTouchedSlot'));
  return and([v(price,'actorUid')+' === '+v(intent,'actorUid'),or([
   and([c(price,'ventaKey')+'.isString()',N.integer(c(price,'lineIndex'),0,999),v(price,'sourceIndex')+' === '+v(price,'lineIndex'),N.integer(c(price,'materialIndex'),0,999),v(sourceList,'ventaFbKey')+' === '+v(price,'ventaKey'),saleLine+'.exists()',material+'.exists()',v(material,'esManoDeObra')+' !== true',v(material,'productoKey')+' === '+v(price,'productKey'),v(materialList,'materialSource')+' === true',v(materialList,'listKey')+' === '+v(price,'sourceListId'),salePriceSlot+' === '+v(price,'slot'),materialPriceSlot+' === '+v(price,'slot'),
    or([P.excluded({price,material,row}),and([v(price,'excluded')+' !== true',N.integer(c(price,'index'),0,4095),P.quantities({price,sourceLine:saleLine,material,row}),Inventory.priceLinks({receipt,price}),
     or([and([v(price,'receivedDecimal/n')+' === 0',...['lotCents','stockCostCents','originalUnitDecimal','orderSlot','saleSlot','saleTouchedSlot'].map(name=>'!'+c(price,name)+'.exists()')]),and([v(price,'receivedDecimal/n')+' > 0',P.receivedSale({price,sourceLine:saleLine,afterLine,row}),v(touchedSale,'saleKey')+' === '+v(price,'ventaKey'),v(touchedLine,'priceSlot')+' === '+v(price,'slot'),v(touchedLine,'slot')+' === '+v(price,'saleTouchedSlot')])])])])]),
   and(['!'+c(price,'ventaKey')+'.exists()',v(price,'excluded')+' !== true',N.integer(c(price,'extraIndex'),0,4095),extra+'.exists()',v(extra,'purchaseExcluded')+' !== true',v(extra,'productKey')+' === '+v(price,'productKey'),N.fromSource(c(price,'receivedDecimal'),c(extra,'qty')),v(price,'receivedDecimal/n')+' > 0',v(price,'received')+' === '+v(price,'receivedDecimal/n')+' / '+v(price,'receivedDecimal/d'),N.declaredLot(c(price,'lotCents'),c(price,'receivedDecimal')),Inventory.priceLinks({receipt,price}),...['existingDecimal','neededDecimal','stockCostCents','originalUnitDecimal','saleSlot'].map(name=>'!'+c(price,name)+'.exists()')])
  ])]);
 }
 function sale({intent,receipt,group,record,sourceOld,sourceNew}){
  const graph="root.child('sv_sale_delete_relations/v1/records').child("+v(group,'graphKey')+')',shape="root.child('sv_purchase_exterior_source_shapes').child("+v(group,'graphKey')+')';
  return and([G.saleIdentity({group,record,sourceOld,sourceNew}),B.baseline({shape,graph,record,count:c(group,'itemsCount'),micro:c(group,'baselineMicro')}),or([
   and([v(group,'costChanged')+' === true',G.saleDelta({group,record,graph,shape,sourceNew}),G.baseMargin({group,sourceOld,sourceNew}),G.terminal({entries:c(group,'lines'),last:c(group,'lastLineSlot'),total:c(group,'oldTouchedMicro'),prefixName:'prefixOldMicro'}),G.terminal({entries:c(group,'lines'),last:c(group,'lastLineSlot'),total:c(group,'newTouchedCents'),prefixName:'prefixNewCents'}),v(sourceNew,'conciliacionCompraActualizadaEn')+' === '+v(receipt,'stamp'),v(sourceNew,'conciliacionCompraActualizadaPor')+' === '+v(intent,'actorUid')]),
   and([v(group,'costChanged')+' === false',v(group,'oldTouchedMicro')+' === 0',v(group,'newTouchedCents')+' === 0',v(group,'newMicro')+' === '+v(group,'baselineMicro'),v(group,'lastLineSlot')+' === -1','!'+c(group,'lines')+'.exists()',...['costoTotal','margenPct','conciliacionCompraActualizadaEn','conciliacionCompraActualizadaPor','recepcionesAplicadas'].flatMap(name=>[c(sourceNew,name)+'.exists() === '+c(sourceOld,name)+'.exists()',v(sourceNew,name)+' === '+v(sourceOld,name)])])])]);
 }
 function saleLine({receipt,group,line}){
  const price=index(c(receipt,'closingPrices'),v(line,'priceSlot')),item="root.child('sisventas/ventas').child("+v(group,'saleKey')+").child('items').child("+v(line,'lineIndex')+" + '')";
  return and([v(group,'costChanged')+' === true',v(line,'slot')+' <= '+v(group,'lastLineSlot'),v(price,'saleSlot')+' === '+v(group,'slot'),v(price,'saleTouchedSlot')+' === '+v(line,'slot'),v(price,'ventaKey')+' === '+v(group,'saleKey'),v(price,'lineIndex')+' === '+v(line,'lineIndex'),v(price,'receivedDecimal/n')+' > 0',
   or([and([c(item,'costoTotalCompra')+'.exists()',N.microFromSource(c(line,'oldContributionMicro'),c(item,'costoTotalCompra'))]),and(['!'+c(item,'costoTotalCompra')+'.exists()',N.historicalStockMicro(c(price,'neededDecimal'),c(price,'originalUnitDecimal'),c(line,'oldContributionMicro'))])]),
   v(line,'newContributionCents')+' === '+v(price,'stockCostCents')+' + '+v(price,'lotCents'),
   N.prefixSum({slot:c(line,'slot'),term:c(line,'oldContributionMicro'),prefix:c(line,'prefixOldMicro'),entries:c(group,'lines'),termName:'oldContributionMicro',prefixName:'prefixOldMicro'}),N.prefixSum({slot:c(line,'slot'),term:c(line,'newContributionCents'),prefix:c(line,'prefixNewCents'),entries:c(group,'lines'),termName:'newContributionCents',prefixName:'prefixNewCents'})]);
 }
 const recordFor=(receipt,group)=>index(c(receipt,'records'),v(group,'recordSlot'));
 const groupContext=(ctx,group)=>{const record=ctx.record||recordFor(ctx.receipt,group);return {...ctx,group,record,sourceOld:ctx.sourceOld||'root.child('+v(record,'path')+')',sourceNew:ctx.sourceNew||ctx.post+'.child('+v(record,'path')+')'};};
 function orderLine(ctx,priceExpression){
  const price=priceExpression,item=index(c(ctx.sourceNew,'items'),v(price,'orderItemIndex')),mirror=ctx.post+".child('sisventas/compras_resumen/ordenes').child("+v(ctx.record,'key')+").child('items').child("+v(price,'orderItemIndex')+" + '')";
  const fields=['productoKey','codigo','descripcion','unidad','cantidadOrdenada','cantidadRecibida','cantidadCostoReal','costoUnitario','costoUnitarioPresupuestado','costoRealAcumulado','costoUnitarioReal','ultimoCostoReal','proveedorFinal','proveedorFinalKey','subtotal','destino','sourceLine','sourceSaleQty','sourceOriginalUnit','proveedorUrl'];
  return and([Order.line(ctx,priceExpression),...fields.map(f=>and([c(mirror,f)+'.exists() === '+c(item,f)+'.exists()',v(mirror,f)+' === '+v(item,f)]))]);
 }
 function orderGroup(ctx){
  const group=ctx.groupExpression||index(c(ctx.receipt,'orders'),v(ctx.record,'orderSlot')),first=index(c(ctx.receipt,'closingPrices'),v(c(group,'lines/0'),'priceSlot')),key=v(group,'orderKey');
  const rootMirror=ctx.post+".child('sisventas/compras_resumen/listas_materiales').child("+v(ctx.intent,'listKey')+").child('ordenesIds').child("+v(group,'slot')+" + '')";
  const childMirror=ctx.post+".child('sisventas/compras_resumen/listas_materiales').child("+v(first,'sourceListId')+").child('ordenesIds').child("+v(group,'sourceListOrderIndex')+" + '')";
  return and([Order.group(ctx),rootMirror+'.val() === '+key,or(['!'+c(first,'ventaKey')+'.exists()',childMirror+'.val() === '+key])]);
 }
 return Object.freeze({...core,
  record:ctx=>record({...ctx,proof:ctx.proof||index(c(ctx.receipt,'proofs/records'),v(ctx.record,'slot')),proofKey:ctx.proofKey||ctx.recordSlot}),
  target:ctx=>core.targetProof({...ctx,proof:ctx.proof||index(index(c(ctx.receipt,'proofs/targets'),v(ctx.record,'slot')),v(ctx.target,'targetSlot')),recordKey:ctx.recordKey||ctx.recordSlot,targetKey:ctx.targetKey||ctx.targetSlot,policy:targetPolicy}),
  targetPolicy,price,
  sale:ctx=>sale(groupContext(ctx,ctx.group||ctx.sale)),
  saleLine:ctx=>saleLine({...ctx,group:ctx.group||ctx.sale,line:ctx.line||ctx.saleLine}),
  list:ctx=>M.listGroup({...ctx,record:ctx.record||recordFor(ctx.receipt,ctx.list)}),
  sourceLink:ctx=>M.sourceLink({...ctx,entry:ctx.entry||ctx.sourceLink,entryKey:ctx.entryKey||ctx.sourceSlot}),
  material:ctx=>M.material({...ctx,proof:ctx.proof||ctx.material,indexKey:ctx.indexKey||ctx.materialIndex}),
  sourceLeaf:ctx=>core.sourceLeaf(Array.isArray(ctx)?ctx:ctx.parts),sourceContainer:ctx=>core.sourceContainer(Array.isArray(ctx)?ctx:ctx.parts),
  projection:ctx=>core.projection({...ctx,depth:ctx.depth??ctx.path?.length}),ports,summary,inventory:Inventory,order:Object.freeze({...Order,group:orderGroup,line:orderLine})});
}
module.exports=Object.freeze({create});
