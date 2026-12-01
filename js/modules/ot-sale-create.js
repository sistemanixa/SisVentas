(function(root,factory){const create=factory();if(typeof module==='object'&&module.exports)module.exports={create};else root.SVOTSaleCreate=create(root);})(typeof window==='object'?window:null,function(){
 'use strict';
 return function create(root){
  const pending=new Map();
  function capture(){
   const uid=root.currentUserUid,user=root.fbAuth?.currentUser,role=root.currentRole,revision=root.PERMISOS_ROLES?.[role]?.indiceRevision,epoch=root._svOperacionesSesionEpoch||0,check=root.svCapturarContextoOperacion?.();
   return ()=>root.currentUserUid===uid&&root.fbAuth?.currentUser===user&&root.currentRole===role&&root.PERMISOS_ROLES?.[role]?.indiceRevision===revision&&(root._svOperacionesSesionEpoch||0)===epoch&&!root._impersonacionOriginal&&(!check||check());
  }
  const retired=()=>Object.assign(Error('La sesión cambió. Revisá la venta antes de continuar.'),{code:'SV_LABOR_SESSION'});
  function ensure(sale){
   if(!sale?.fbKey||typeof root.SVFinancialCommands?.createOTFromSale!=='function')return Promise.reject(Error('Volvé a abrir la venta para crear su OT.'));
   const valid=capture();if(!valid())return Promise.reject(retired());
   const key=sale.fbKey;if(pending.has(key))return pending.get(key);
   const task=(async()=>{
    const result=await root.SVFinancialCommands.createOTFromSale(sale),record=result.record;
    if(!valid())throw retired();
    if(record.ventaFbKey!==key)throw Error('La OT confirmada no corresponde a esta venta.');
    // Sólo se incorpora el original confirmado. Nunca se reserva un número ni
    // se publica una OT provisional en la lista antes del acuse del servidor.
    if(Array.isArray(root.otData)){
     const index=root.otData.findIndex(ot=>ot?.fbKey===result.key);
     if(index<0)root.otData.unshift(record);
     else if((root.otData[index]._svListRevision||0)<=(record._svListRevision||0))root.otData[index]=record;
    }
    for(const row of [sale,...(root.ventasList||[]),root._ventaDetalleActual].filter(Boolean))if(row.fbKey===key)Object.assign(row,{otId:result.key,otNumero:record.id,otGenerada:true});
    return result;
   })();pending.set(key,task);task.finally(()=>{if(pending.get(key)===task)pending.delete(key);}).catch(()=>{});return task;
  }
  // Called only after a confirmed payment. This waits for the OT effect, but
  // never registers/retries a payment, polls, or promises work after tab closure.
  // The caller owns the final combined message and must check its live context.
  async function afterPayment(sale,totalPaid){
   const saleKey=sale?.fbKey||'',valid=capture();
   if(!valid())return {status:'cancelled',saleKey};
   if(!(Number(totalPaid)>0))return {status:'not_needed',saleKey};
   if(!saleKey)return {status:'pending',saleKey};
   try{
    const linked=root.ventaDetalleVinculoOT?.(sale);
    // A retained explicit link avoids another creation request. It is not a
    // fresh capability to deliver, edit or delete; those actions revalidate.
    if(linked?.status==='linked'&&linked.hasExplicit&&linked.ot?.ventaFbKey===saleKey)return {status:'linked',saleKey};
    const result=await ensure(sale);
    if(!valid())return {status:'cancelled',saleKey};
    return {status:result.created?'created':'linked',saleKey};
   }catch(_){return {status:valid()?'pending':'cancelled',saleKey};}
  }
  return Object.freeze({ensure,afterPayment});
 };
});
