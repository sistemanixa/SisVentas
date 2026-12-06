(function(root,factory){const create=factory();if(typeof module==='object'&&module.exports)module.exports={create};else root.SVOTDuplicateDeletion=create(root);})(typeof window==='object'?window:null,function(){
 'use strict';
 const text=value=>value==null?'':String(value).trim();
 function primary(row){return row&&!/reclamo|postventa|revisita|garant[ií]a/i.test([row.origen,row.tipoVisita].map(text).join(' '))&&!['reclamoKey','reclamoFbKey','reclamoId'].some(k=>text(row[k]));}
 return function create(root){
  async function prepare(remove,check,read){
   if(!primary(remove)||!remove.ventaFbKey)return null;
   const candidates=(root.otData||[]).filter(row=>row?.fbKey&&row.fbKey!==remove.fbKey&&primary(row)&&row.ventaFbKey===remove.ventaFbKey);
   if(candidates.length>1)throw Error('Hay varias OT para esta venta. Indicá primero cuál se debe conservar.');
   if(!candidates.length)return null;
   const get=read||(reference=>root.fbGet(reference));const snapshot=await get(root.fbRef(root.fbDB,'sisventas/ordenes_trabajo/'+candidates[0].fbKey),'duplicate');if(!check())return null;
   const keep=snapshot.val();if(!keep||!primary(keep)||keep.ventaFbKey!==remove.ventaFbKey)throw Error('La otra OT cambió. Volvé a abrir las órdenes antes de eliminar.');
   return Object.freeze({keep:{...keep,fbKey:candidates[0].fbKey},remove});
  }
  async function preserve(plan){const result=await root.SVFinancialCommands.relinkDuplicateOT(plan.remove,plan.keep);if(!result)throw Error('No está disponible la corrección del vínculo; no se eliminó ninguna OT.');return result;}
  return Object.freeze({prepare,preserve});
 };
});
