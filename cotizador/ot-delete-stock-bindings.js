'use strict';
// Compact immutable writer evidence only. Not an authorization or manifest writer.
const {digest}=require('./labor-guard'),Money=require('./commercial-models/commercial-money.v1.js');
const add=(...v)=>Money.quantitySum(v),key=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v)&&!['constructor','prototype','__proto__'].includes(v);
const fail=()=>Object.assign(Error('Las referencias de stock de la OT requieren revisión.'),{code:'SV_OT_DELETE_STOCK_BINDINGS',statusCode:409});
const q=v=>{if(typeof v!=='number'||!Number.isFinite(v)||v<0||add(v)!==v)throw fail();return v;};
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
function build({plan,inventories,operationId}){
 const products=plan?.stockProof?.products;if(!key(operationId)||!key(plan.unlinkedSaleKey)||!Array.isArray(products)||products.length>64)throw fail();
 const out=Object.create(null);
 for(const p of products){if(!key(p.productKey)||Object.hasOwn(out,p.productKey))throw fail();const before=inventories[p.productKey],after=plan.patch['sisventas/inventario_operativo/'+p.productKey],cancel=after?.cancelacionesOT?.[operationId];
  if(!before||!after||!cancel||p.beforeHash!==digest(before)||p.afterHash!==digest(after)||digest(cancel)!==digest(p.reversal)||cancel.operationId!==operationId||cancel.productKey!==p.productKey||cancel.otKey!==plan.removedOTKey||!Array.isArray(cancel.rows)||!cancel.rows.length||cancel.rows.length>1000||['inputHash','beforeHash','afterHash'].some(k=>!hash(cancel[k])))throw fail();
  if(digest(before.enCompra??null)!==digest(after.enCompra??null)||digest(before.consumido??null)!==digest(after.consumido??null))throw fail();
  const used=new Set(),ix=Object.create(null);let held=0,refund=0;
  const rows=cancel.rows.map((row,index)=>{const receipt=before.rendicionesOT?.[row.receipt];if(!key(row.rowKey)||Object.hasOwn(ix,row.rowKey)||!hash(row.receipt)||used.has(row.receipt)||row.allocation!==plan.unlinkedSaleKey||!receipt||receipt.ot!==plan.removedOTKey||receipt.venta!==plan.unlinkedSaleKey||receipt.fila!==row.rowKey||receipt.revision!==row.revision||!Number.isSafeInteger(row.revision)||row.revision<1||row.held!==q(receipt.enReserva??0)||row.installed!==q(receipt.instalada)||row.received!==q(receipt.recibidas??0))throw fail();used.add(row.receipt);ix[row.rowKey]=index;
   if(q(row.regularized)>row.held||q(row.refund)!==add(row.held,-row.regularized))throw fail();held=add(held,row.held);refund=add(refund,row.refund);return{rk:row.rowKey,receipt:row.receipt,revision:row.revision,rg:row.regularized,rf:row.refund};});
  const g0=q(before.general),g1=q(after.general),r0=q(before.reservado),r1=q(after.reservado);if(q(cancel.held)!==held||q(cancel.refund)!==refund||g1!==add(g0,refund)||r1!==add(r0,-held))throw fail();
  const oldA=before.asignaciones?.[plan.unlinkedSaleKey],newA=after.asignaciones?.[plan.unlinkedSaleKey];if(!oldA||!newA||digest(oldA.consumido??null)!==digest(newA.consumido??null))throw fail();const ar0=q(oldA.reservado??0),ar1=q(newA.reservado??0),al0=q(oldA.liberado??0),al1=q(newA.liberado??0);if(ar1!==add(ar0,-held)||al1!==add(al0,held))throw fail();
  out[p.productKey]={g0,g1,r0,r1,ar0,ar1,al0,al1,h:held,f:refund,ih:cancel.inputHash,bh:cancel.beforeHash,ah:cancel.afterHash,n:rows.length,rows,ix};
 }
 return out;
}
function saleUnlink({before,after,operationId}){if(!before||!after||Array.isArray(before)||Array.isArray(after)||!key(operationId))throw fail();const copy=structuredClone(before),out={};for(const field of ['otKey','otFbKey','ordenTrabajoKey','ordenTrabajoFbKey','otId','otNumero','ordenTrabajoId','ot'])if(Object.hasOwn(before,field)&&!Object.hasOwn(after,field)){const value=before[field];if(!['string','number'].includes(typeof value)||typeof value==='number'&&!Number.isFinite(value)||typeof value==='string'&&value.length>768)throw fail();out[field]=value;delete copy[field];}if(!Object.keys(out).length||digest(copy)!==digest(after))throw fail();return out;}
module.exports=Object.freeze({build,saleUnlink});
