'use strict';
// Only called on the full, trusted changeset of Joint cancellation, before fingerprinting.
const Pages=require('./commercial-pages-projections');
const Accounts=require('./client-account-projections');
const Relations=require('./sale-delete-target-projections');
const G=require('./sale-delete-target-index');
const F=require('./sale-financial-dependencies-model');
const Shape=require('./purchase-exterior-source-shape');
const Payments=require('./payment-membership-index');
const Identity=require('./purchase-receipt-identity-v4');
const {isDeepStrictEqual:same}=require('node:util');
const check=ok=>{if(!ok)throw Object.assign(Error('Revisá la venta y su cobertura antes de anular.'),{code:'SV_PURCHASE_ANNUL_REVIEW',statusCode:409});};
async function augment(plan,readFresh){
 const {operationId,preconditions:old,patch}=plan;
 const paths=Object.keys(patch);
 const orders=paths.filter(p=>p.startsWith('sisventas/ordenes/'));
 const sales=paths.filter(p=>p.startsWith('sisventas/ventas/'));
 check(orders.length===1&&sales.length===1);
 const [orderPath]=orders,[salePath]=sales;
 const order=patch[orderPath],event=order.anulacionRecepcion;
 const before=old[salePath],after=patch[salePath];
 check(event?.kind==='incorrect-entry'&&event.operationId===operationId&&order.anulada===true);
 check(salePath==='sisventas/ventas/'+order.ventaFbKey&&before&&after&&after._svReadOperation===operationId);
 check(Number.isSafeInteger(after._svReadRevision)&&after._svReadRevision===(before._svReadRevision??0)+1);
 const linked={},origins={};
 for(const key of before.ordenesCompraIds)linked[key]=old['sisventas/ordenes/'+key];
 for(const id of Object.keys(before.recepcionesAplicadas))origins[id]=old[Identity.path(id)];
 const result=require('./purchase-receipt-cost-reversal-v4').plan({kind:event.kind,orderKey:orderPath.split('/')[2],
  saleKey:order.ventaFbKey,sale:before,orders:linked,origins,actor:event.actor,stamp:event.stamp});
 check(same(after,{...result.sale,_svReadRevision:after._svReadRevision,_svReadOperation:operationId}));
 const pending=new Map();
 async function raw(path){
  if(!Object.hasOwn(old,path)){
   check(/^(sv_sale_delete_relations\/|sv_commercial_pages\/v1\/|sv_client_accounts\/v1\/|sv_purchase_exterior_source_shapes\/|sv_labor_indexes\/paymentRefs_v1\/)/.test(path)||
    ['sv_commercial_pages_config','sv_client_accounts_config'].includes(path)||/^sisventas\/(pagos|presupuestos|clientes_unificados_indice|clientes|clientes_unificados)\/[-A-Za-z0-9_]{1,160}$/.test(path));
   if(!pending.has(path)){
    check(Object.keys(old).length+pending.size<64);
    pending.set(path,Promise.resolve(readFresh(path)));
   }
   const value=await pending.get(path);
   check(value!==undefined);
   old[path]=structuredClone(value);
   pending.delete(path);
  }
  return structuredClone(old[path]);
 }
 const shape=Shape.recordPath(salePath);
 check(same(await raw(shape),Shape.image(salePath,before)));
 const pages=await raw('sv_commercial_pages/v1/coverage');
 const accounts=await raw('sv_client_accounts/v1/coverage/all');
 const payments=Payments.validateCoverage(await raw(Payments.COVERAGE_PATH));
 check((await raw('sv_commercial_pages_config'))?.nativeCollectionsReady===true&&
  (await raw('sv_client_accounts_config'))?.ready===true&&pages?.ready===true&&accounts?.ready===true&&
  pages.payments===payments.paymentCount&&pages.payments===accounts.paymentRecords&&pages.sales===accounts.salesRecords);
 check(F.validateCoverage(await raw(G.financialPath(F.ROOT+'/coverage'))).unresolved===0);
 const staged={[orderPath]:order,[salePath]:after};
 const get=async p=>Object.hasOwn(staged,p)?structuredClone(staged[p]):raw(p);
 await Pages.augment({patch:staged,raw,get});
 await Accounts.augment({patch:staged,raw,get,receipt:true});
 const rel=await Relations.augment({patch:staged,raw,get});
 check(rel.maintained&&staged[G.ROOT+'/coverage']&&staged[G.recordPath(orderPath)]&&staged[G.recordPath(salePath)]);
 check(same(staged[shape],Shape.image(salePath,after)));
 delete staged[orderPath];delete staged[salePath];
 for(const [p,value] of Object.entries(staged)){
  check(!Object.hasOwn(patch,p)&&(/^sv_(sale_delete_relations|commercial_pages|client_accounts)\/v1\//.test(p)||Shape.isProjectionEntry(p,value)));
 }
 Object.assign(patch,staged);
}
module.exports=Object.freeze({augment});
