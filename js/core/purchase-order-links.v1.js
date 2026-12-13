(function(root,factory){
 'use strict';
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.SVPurchaseOrderLinks=api;
})(typeof window==='object'?window:globalThis,function(){
 'use strict';
 const key=v=>typeof v==='string'&&v.length>0&&!/[.#$\[\]\/\x00-\x1f\x7f]/.test(v);
 function preview(current,field,id){
  if(!current)return undefined;
  const sale=field==='ordenesCompraIds';
  const raw=current[field];
  const invalid=()=>Error('Los vínculos de compra requieren revisión.');
  if((!sale&&field!=='ordenesIds')||!key(id))throw invalid();
  if(raw==null)return undefined;
  if(typeof raw!=='object')throw invalid();
  const ids=Object.values(raw);
  if(ids.some(v=>!key(v)))throw invalid();
  if(!ids.includes(id))return undefined;
  const remaining=Object.freeze(ids.filter(v=>v!==id));
  return Object.freeze({remaining,status:remaining.length?current[sale?'compraEstado':'estado']:'preparacion'});
 }
 // An old caller must never turn a request to remove links into a deletion.
 async function remove(){
  throw Object.assign(Error('Los vínculos se actualizan junto con la orden. Volvé a abrir Compras para revisar su estado.'),
   {code:'SV_OC_JOINT_REQUIRED'});
 }
 return Object.freeze({preview,remove});
});
