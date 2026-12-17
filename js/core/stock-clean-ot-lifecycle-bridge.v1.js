(function(root,factory){
 const api=factory(typeof module==='object'&&module.exports?require('./commercial-money.v1'):root.SVCommercialMoney);
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.SVStockCleanOTLifecycleBridge=api;
})(globalThis,function(Money){
 'use strict';
 const kinds={delivery:'delivery',custody:'custody',return:'returnReceived'};
 const counts=['instalada','devueltaPendiente','enTecnico','danada','faltante'];
 const key=value=>typeof value==='string'&&/^[-A-Za-z0-9_]{1,128}$/.test(value)&&!['__proto__','prototype','constructor'].includes(value);
 const review=()=>Object.assign(Error('Los materiales de la OT cambiaron. Volvé a abrirla.'),{code:'SV_STOCK_OT_REVIEW'});
 function create({adapter,readConfirmed}){
  if([adapter?.prepare,adapter?.save,readConfirmed].some(fn=>typeof fn!=='function'))throw TypeError('Falta el adaptador de OT.');
  const handles=new WeakMap();
  async function prepare(ot,{kind='custody'}={}){
   if(!key(ot?.fbKey)||!Object.hasOwn(kinds,kind)||!ot.materiales)throw review();
   const baseline=structuredClone(ot),handle=await adapter.prepare({otKey:baseline.fbKey,kind:kinds[kind],expectedRevision:baseline.stockFlowRevision??0});
   handles.set(handle,{baseline,kind});
   return handle;
  }
  function linesFor(baseline,draft,kind){
   const rows=baseline.materiales;
   if(kind==='delivery'){
    if(draft&&Object.hasOwn(draft,'undoDelivery')){
     if(!key(draft.undoDelivery)||Object.keys(draft).length!==1||baseline.remitosEntrega?.[draft.undoDelivery]?.id!==draft.undoDelivery)throw review();
     return [{undoDelivery:draft.undoDelivery}];
    }
    if(!Array.isArray(draft?.entregas))throw review();
    return draft.entregas.map(line=>{
     const {index}=line;
     // El selector y los adicionales usan cantidad. Los comandos previos usan qty.
     const qty=Object.hasOwn(line,'cantidad')?line.cantidad:line.qty;
     if(!Number.isFinite(qty)||qty<=0||Object.hasOwn(line,'qty')&&line.qty!==qty)throw review();
     if(!Number.isSafeInteger(index)||index<0||!rows[index])throw review();
     return {rowKey:String(index),productKey:rows[index].productoKey,quantity:qty};
    });
   }
   const incoming=draft?.materiales;
   if(!incoming||Object.keys(incoming).length!==Object.keys(rows).length)throw review();
   const result=[];
   for(const [rowKey,old] of Object.entries(rows)){
    const next=incoming[rowKey];
    if(!next||old.productoKey!==next.productoKey||old.entregada!==next.entregada)throw review();
    if(kind==='return'){
     if((old.devuelta??0)===(next.devuelta??0)&&(old.devueltaPendiente??0)===(next.devueltaPendiente??0))continue;
     const quantity=Money.quantitySum([next.devuelta??0,-(old.devuelta??0)]);
     if(quantity<=0||Money.quantitySum([old.devueltaPendiente??0,-quantity])!==(next.devueltaPendiente??0))throw review();
     result.push({rowKey,productKey:old.productoKey,quantity});
    }else{
     if((old.devuelta??0)!==(next.devuelta??0))throw review();
     const target=Object.fromEntries(counts.map(field=>[field,next[field]??0]));
     if(counts.some(field=>target[field]!==(old[field]??0)))result.push({rowKey,productKey:old.productoKey,target});
    }
   }
   return result;
  }
  async function save(ot,draft,{kind='custody',prepared}={}){
   const handle=prepared??await prepare(ot,{kind}),state=handles.get(handle);
   if(!state||state.kind!==kind||state.baseline.fbKey!==ot.fbKey||(state.baseline.stockFlowRevision??0)!==(ot.stockFlowRevision??0))throw review();
   const lines=linesFor(state.baseline,draft,kind);
   if(!lines.length)throw review();
   handles.delete(handle);
   const result=await adapter.save(handle,lines);
   if(result?.status!=='committed'||!key(result.operationId))throw review();
   let fresh;
   try{fresh=await readConfirmed(ot.fbKey,result.operationId);}
   catch(cause){throw Object.assign(Error('La operación se guardó. Volvé a abrir la OT.'),{cause,confirmed:true,operationId:result.operationId});}
   if(fresh?.stockTransition?.operationId!==result.operationId)throw Object.assign(Error('La operación se guardó. Volvé a abrir la OT.'),{confirmed:true,operationId:result.operationId});
   return {confirmed:true,ot:{...fresh,fbKey:ot.fbKey}};
  }
  async function resolve(ot){
   if(!key(ot?.fbKey)||typeof adapter.resolve!=='function')throw review();
   const result=await adapter.resolve({otKey:ot.fbKey},readConfirmed);
   if(result?.status!=='committed')return result;
   const fresh=result.ot??await readConfirmed(ot.fbKey,result.operationId);
   if(fresh?.stockTransition?.operationId!==result.operationId)return result;
   return {...result,confirmed:true,ot:{...fresh,fbKey:ot.fbKey}};
  }
  return Object.freeze({prepare,save,resolve});
 }
 return Object.freeze({create});
});
