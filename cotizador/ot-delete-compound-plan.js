'use strict';
// Candidate server-only planner. No credentials, database IO or admission.
const req=require;
const Linked=req('./ot-delete-linked-plan'),Policy=req('./ot-delete-policy'),G=req('./labor-guard'),Stock=require('./ot-delete-stock-reversal-model');
const Coverage=require('./ot-delete-product-coverage');
const fail=m=>Object.assign(Error(m),{code:'SV_OT_DELETE_COMPOUND_REVIEW',statusCode:409});
const plain=v=>v&&typeof v==='object'&&!Array.isArray(v);
const nonzero=v=>v!==undefined&&v!==null&&v!==0;
function relations(otKey,original,sources){
 const fields=Linked.fields,origins=['ventaFbKey','ventaKey','ventaId'],present=v=>v!=null&&v!==''&&v!==false;
 const norm=v=>(typeof v==='string'?v.trim():typeof v==='number'&&Number.isFinite(v)?String(v):'').replace(/^#/,'');
 const identities=new Set([otKey,original.id,original.numero,original.otId].map(norm).filter(Boolean));
 const related=v=>v&&typeof v==='object'&&(fields.some(f=>present(v[f])&&identities.has(norm(v[f])))||Object.values(v).some(x=>x&&typeof x==='object'&&related(x)));
 if(['reclamoKey','reclamoFbKey','reclamoId','presupuestoFbKey'].some(f=>present(original[f])))throw fail('La OT tiene otro origen que requiere revisión.');
 const refs=origins.map(f=>original[f]).filter(present);let saleKey=null,sale=null;
 if(refs.length){const matches=refs.map(ref=>Object.entries(sources.ventas).filter(([k,v])=>v&&[k,v.fbKey,v.id,v.numero,v.ventaId].map(norm).includes(norm(ref))));if(matches.some(a=>a.length!==1)||new Set(matches.map(a=>a[0][0])).size!==1)throw fail('El origen de venta es ambiguo.');[saleKey,sale]=matches[0][0];if(!/^[A-Za-z0-9_-]{1,128}$/.test(saleKey)||['constructor','prototype','__proto__'].includes(saleKey)||sale._svListSummary||sale._svPagedSummary||original.clienteFbKey&&sale.clienteFbKey&&original.clienteFbKey!==sale.clienteFbKey)throw fail('La venta original requiere revisión.');}
 for(const domain of Policy.domains)for(const[k,v]of Object.entries(sources[domain]))if(!(domain==='ventas'&&k===saleKey)&&related(v))throw fail('Hay otro registro externo vinculado a la OT.');
 const patch={['sisventas/ordenes_trabajo/'+otKey]:null};let changed=false;
 if(sale){const next=structuredClone(sale);for(const f of fields)if(present(next[f])&&identities.has(norm(next[f]))){delete next[f];changed=true;}if(related(next))throw fail('La venta contiene vínculos históricos internos que requieren revisión.');if(changed)patch['sisventas/ventas/'+saleKey]=next;}
 return{patch,removedOTKey:otKey,unlinkedSaleKey:changed?saleKey:null};
}
function plan({otKey,original,sources,inventories,otherOrders,operationId,at,actor}){
 if(actor?.role!=='admin'||actor.allowed!==true||actor.active===false||actor.viewAs===true||!plain(otherOrders)||!plain(inventories)||!plain(original))throw fail('Falta autoridad o cobertura completa.');
 for(const domain of Policy.domains)if(!plain(sources?.[domain]))throw fail('Falta cobertura de relaciones.');
 if(original.items!=null)throw fail('Los materiales históricos paralelos requieren revisión.');
 if(original.materiales!=null&&(!Array.isArray(original.materiales)||Object.keys(original.materiales).length!==original.materiales.length))throw fail('Los renglones requieren revisión.');
 const materials=original.materiales??[],saleKey=original.ventaFbKey||original.ventaKey;
 const coverage=Coverage.fromSources({otKey,original,sale:sources.ventas[saleKey],remitos:sources.remitos});Coverage.assertReceipts({otKey,original,coverage,inventories});
 const probe=structuredClone(original),groups=new Map(),proofs=[];
 const coveredReceipts=new Set();
 for(let i=0;i<materials.length;i++){
  const row=materials[i];if(!plain(row))throw fail('Renglón incompleto.');
  if(typeof row.productoKey==='string'){
   if(!Object.hasOwn(inventories,row.productoKey))throw fail('Falta revisar el inventario de un producto de la OT.');
   for(const [receipt,entry]of Object.entries(inventories[row.productoKey]?.rendicionesOT||{}))if(entry.ot===otKey&&receipt!==row.stockRegistro&&!materials.some(m=>m?.stockRegistro===receipt))throw fail('Hay un recibo de la OT omitido en sus renglones.');
  }
  const physical=['entregada','instalada','devuelta','devueltaPendiente','enTecnico','danada','faltante'];
  if(row.stockRegistro||physical.some(f=>nonzero(row[f]))){
   if(row.stockPendiente||row._recuperado||row.adicionalOT||row.destinoVenta==='nueva')throw fail('Material pendiente o con destino adicional.');
   const productKey=row.productoKey,allocation=original.ventaFbKey||original.ventaKey;if(typeof productKey!=='string'||typeof allocation!=='string'||!plain(inventories[productKey]))throw fail('Falta inventario o venta canónica.');
   if(!groups.has(productKey))groups.set(productKey,[]);groups.get(productKey).push({rowKey:String(i),row,allocation});
   if(coveredReceipts.has(row.stockRegistro))throw fail('Hay un recibo repetido.');coveredReceipts.add(row.stockRegistro);
   // Only physically verified fields are removed from this temporary activity
   // probe. Documentary/signature/checklist history is still protected.
   for(const f of physical)probe.materiales[i][f]=0;
   for(const f of ['stockRegistro','stockRevision','stockBaseInstalada','entregadoEn','entregadoPor','entregadoA','recibidoEn','recibidoPor','estadoCustodia','custodiaActiva','custodiaClasificada'])delete probe.materiales[i][f];
  }
 }
 if(groups.size){
  for(const f of ['remitosEntrega','custodiaIniciada','custodiaRendida','custodiaEntregadaEn','custodiaRendidaEn','custodiaRendidaPor','custodiaTecnico'])delete probe[f];
  for(const [key,other]of Object.entries(otherOrders))if(key!==otKey){
   for(const row of Object.values(other?.materiales||{}))if(row?.stockRegistro&&[...groups.values()].some(rows=>rows.some(r=>r.row.stockRegistro===row.stockRegistro)))throw fail('El recibo también está vinculado a otra OT.');
  }
 }
 // Applies the complete existing relationship policy to the independently
 // verified activity projection, never to a caller-provided pristine summary.
 // Admin compound deletion explicitly permits the OT's own documentary work.
 // The original is hashed; external financial/history references still deny.
 // No global Policy.assertNoActivity guard is weakened for any other action.
 if(typeof otKey!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(otKey)||['constructor','prototype','__proto__'].includes(otKey)||original._svListSummary||original._svPagedSummary)throw fail('Hace falta una OT original completa.');
 const result=relations(otKey,original,sources),patch={...result.patch};
 for(const [productKey,rows]of groups){const r=Stock.reverse({inventory:inventories[productKey],productKey,otKey,rows,operationId,at,actor});patch['sisventas/inventario_operativo/'+productKey]=r.inventory;proofs.push({productKey,beforeHash:G.digest(inventories[productKey]),afterHash:G.digest(r.inventory),reversal:r.proof});}
 return{...result,patch,stockProof:{schema:1,operationId,otKey,originalHash:G.digest(original),otherOrdersHash:G.digest(otherOrders),products:proofs}};
}
module.exports={plan};
