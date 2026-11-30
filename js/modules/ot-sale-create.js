(function(root,factory){const create=factory();if(typeof module==='object'&&module.exports)module.exports={create};else root.SVOTSaleCreate=create(root);})(typeof window==='object'?window:null,function(){
 'use strict';
 return function create(root){
  const pending=new Map();
  function ensure(sale){
   if(!sale?.fbKey||typeof root.SVFinancialCommands?.createOTFromSale!=='function')return Promise.reject(Error('Volvé a abrir la venta para crear su OT.'));
   const key=sale.fbKey;if(pending.has(key))return pending.get(key);
   const task=(async()=>{
    const result=await root.SVFinancialCommands.createOTFromSale(sale),record=result.record;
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
  return Object.freeze({ensure});
 };
});
