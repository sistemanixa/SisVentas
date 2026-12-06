'use strict';
// Exhaustive source-list/material matrix, authenticated by protected index shape.
const N=require('./purchase-exterior-close-number-rules.cjs');
const c=(s,k)=>s+".child('"+k+"')",v=(s,k)=>c(s,k)+'.val()';
const and=xs=>'('+xs.map(x=>'('+x+')').join(' && ')+')',or=xs=>'('+xs.map(x=>'('+x+')').join(' || ')+')';
function listGroup({post,intent,receipt,list,record}){
 const source='root.child('+v(list,'path')+')',after=post+'.child('+v(list,'path')+')',shape="root.child('sv_purchase_exterior_source_shapes').child("+v(list,'graphKey')+')',graph="root.child('sv_sale_delete_relations/v1/records').child("+v(list,'graphKey')+')',materials=c(receipt,'proofs/materials')+'.child('+v(list,'slot')+" + '')";
 const main=v(list,'listKey')+' === '+v(intent,'listKey'),joint=v(source,'origen')+" === 'conjunta'",stock=v(source,'origen')+" === 'stock_paraguay'",parent=c(receipt,'lists')+'.child('+v(list,'parentListSlot')+" + '')",parentSource=c(parent,'sources')+'.child('+v(list,'parentSourceSlot')+" + '')";
 return and([N.integer(c(list,'slot'),0,63),v(record,'domain')+" === 'listas_materiales'",v(record,'slot')+' === '+v(list,'recordSlot'),v(record,'listSlot')+' === '+v(list,'slot'),v(record,'key')+' === '+v(list,'listKey'),v(record,'path')+' === '+v(list,'path'),v(record,'graphKey')+' === '+v(list,'graphKey'),v(record,'beforeSourceHash')+' === '+v(list,'sourceHash'),
  v(shape,'schema')+' === 1',v(shape,'domain')+" === 'listas_materiales'",v(shape,'path')+' === '+v(list,'path'),v(shape,'key')+' === '+v(list,'listKey'),v(shape,'sourceHash')+' === '+v(list,'sourceHash'),v(graph,'sourceHash')+' === '+v(list,'sourceHash'),v(shape,'sourceRevision')+' === '+v(record,'beforeRevision'),v(shape,'dense')+' === true',v(shape,'sourcesDense')+' === true',
  N.integer(c(list,'itemsCount'),0,1000),N.integer(c(list,'sourcesCount'),0,20),v(list,'itemsCount')+' === '+v(shape,'itemsCount'),v(list,'sourcesCount')+' === '+v(shape,'sourcesCount'),
  or([and([main,joint,v(list,'materialSource')+' === false',v(list,'sourcesCount')+' >= 1',v(list,'lastSourceSlot')+' === '+v(list,'sourcesCount')+' - 1',c(list,'sources/0')+'.exists()',c(list,'sources')+'.child('+v(list,'lastSourceSlot')+" + '').exists()"]),
   and([main,stock,v(list,'materialSource')+' === false',v(list,'itemsCount')+' === 0',v(list,'sourcesCount')+' === 0',v(list,'lastSourceSlot')+' === -1','!'+c(list,'sources')+'.exists()']),
   and(['!('+joint+')','!('+stock+')',v(list,'materialSource')+' === true',v(list,'itemsCount')+' > 0',v(list,'sourcesCount')+' === 0',v(list,'lastSourceSlot')+' === -1','!'+c(list,'sources')+'.exists()',c(source,'ventaFbKey')+'.isString()',
    or([and([main,'!'+c(list,'parentListSlot')+'.exists()','!'+c(list,'parentSourceSlot')+'.exists()']),and(['!('+main+')',v(parent,'listKey')+' === '+v(intent,'listKey'),v(parentSource,'listSlot')+' === '+v(list,'slot'),v(source,'compraConjuntaId')+' === '+v(intent,'listKey')])]),
    materials+".child('0').val() === 0",materials+'.child(('+v(list,'itemsCount')+" - 1) + '').val() === "+v(list,'itemsCount')+' - 1'])]),
  v(after,'estado')+" === 'cerrada'",v(after,'exteriorCloseOperationId')+' === '+v(intent,'operationId'),v(after,'cerradaEn')+' === '+v(receipt,'stamp'),v(after,'cerradaPor')+' === '+v(intent,'actorUid'),
  ...['compraConfirmacion','aplicacionExteriorId','aplicacionExteriorPendiente','cancelacionExteriorPendiente','cancelacionExteriorBloqueo','ordenesIds','splitBase','splitManifest','desagrupada','exteriorCloseOperationId','recepcionPendiente','cancelacionPendiente','simuladorParaguay/exteriorAppliedAt','simuladorParaguay/exteriorAppliedBy'].map(name=>'!'+c(source,name)+'.exists()'),
  ...['cerrada','ordenada','recibida','cancelada','anulada','eliminada'].map(state=>v(source,'estado')+' !== '+JSON.stringify(state)),
  or(['!'+c(source,'stockExistenteReservado')+'.exists()',v(source,'stockExistenteReservado')+' === false'])
 ]);
}
function material({receipt,list,proof,indexKey}){
 const index=proof+'.val()',source='root.child('+v(list,'path')+')',item=c(source,'items')+'.child('+index+" + '')",lookup=c(receipt,'priceByMaterial')+'.child('+v(list,'listKey')+').child('+index+" + '')",price=c(receipt,'closingPrices')+'.child('+v(lookup,'slot')+" + '')",proofs=c(receipt,'proofs/materials')+'.child('+v(list,'slot')+" + '')";
 return and([N.integer(proof,0,999),indexKey+' === '+index+" + ''",v(list,'materialSource')+' === true',index+' < '+v(list,'itemsCount'),item+'.exists()',or([index+' === 0',proofs+'.child(('+index+" - 1) + '').val() === "+index+' - 1']),
  or([v(item,'esManoDeObra')+' === true',and([price+'.exists()',v(price,'slot')+' === '+v(lookup,'slot'),v(price,'materialIndex')+' === '+index,v(price,'materialListSlot')+' === '+v(list,'slot'),v(price,'sourceListId')+' === '+v(list,'listKey')])])]);
}
function sourceLink({intent,receipt,list,entry,entryKey}){
 const slot=v(entry,'slot'),source='root.child('+v(list,'path')+')',original=c(source,'sources')+'.child('+v(entry,'sourceIndex')+" + '')",child=c(receipt,'lists')+'.child('+v(entry,'listSlot')+" + '')",sale=c(receipt,'sales')+'.child('+v(entry,'saleSlot')+" + '')";
 return and([N.integer(c(entry,'slot'),0,19),entryKey+' === '+slot+" + ''",v(entry,'sourceIndex')+' === '+slot,slot+' < '+v(list,'sourcesCount'),v(list,'materialSource')+' === false',v(list,'listKey')+' === '+v(intent,'listKey'),
  original+'.exists()',v(child,'listKey')+' === '+v(original,'listId'),v(child,'parentListSlot')+' === '+v(list,'slot'),v(child,'parentSourceSlot')+' === '+slot,v(child,'materialSource')+' === true',v(sale,'saleKey')+' === '+v(original,'ventaFbKey'),v(sale,'sourceListId')+' === '+v(child,'listKey'),
  or([slot+' === 0',c(list,'sources')+'.child(('+slot+" - 1) + '').exists()"])]);
}
module.exports=Object.freeze({listGroup,material,sourceLink});
