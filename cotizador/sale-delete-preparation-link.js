'use strict';
const Money=require('./commercial-models/commercial-money.v1');
const Policy=require('./commercial-models/purchase-action-policy.v1');
const View=require('./purchase-gather-draft-view');
const root='sisventas/listas_materiales/', drafts='sv_purchase_exterior_drafts/';
const key=s=>typeof s==='string'&&/^[-A-Za-z0-9_]{1,120}$/.test(s)&&!['constructor','prototype','__proto__'].includes(s);
const fail=()=>Object.assign(Error('La compra cambió o tiene actividad. Revisá la preparación antes de eliminar la venta.'),{statusCode:409,code:'SV_SALE_DELETE_PREPARATION'});
function check(ok){if(!ok)throw fail();}
function editable(list){
 check(list?.estado==='preparacion'&&Array.isArray(list.items)&&list.items.length);
 for(const field of ['ordenesIds','ordenes','stockExistenteReservado','compraConfirmacion','aplicacionExteriorId','aplicacionExteriorPendiente','recepcionPendiente','splitManifest','splitBase','gatherAdditions','desagrupada','cancelacionExteriorPendiente','cancelacionExteriorBloqueo'])check(!list[field]);
}
function transferRows(sim,id,items){
 const extra=sim.extras??[];
 check(Array.isArray(extra));
 for(const r of sim.rows.filter(x=>x.sourceListId===id)){
  // Older material templates without an actual order have no quantity.
  if(r.qty==null&&!r.method&&!r.productKey)continue;
  check(Number.isFinite(r.qty)&&r.qty>=0);
  if(r.qty===0){check(!r.include);continue;}
  const item=items.find(i=>i.linea===r.sourceLine&&i.sourceListId===id);
  check(!r.purchaseExcluded&&key(r.productKey)&&item?.productoKey===r.productKey&&r.code);
  check((r.method==='exterior'&&r.include===true)||(r.method==='local'&&r.include===false));
  const validPrice=value=>(typeof value==='number'||typeof value==='string'&&value.trim()!=='')&&Number.isFinite(Number(value))&&Number(value)>=0;
  check(validPrice(r.agreed)&&validPrice(r.usd));
  const stock={...r,destination:'stock'};
  for(const field of ['sourceLine','sourceListId','saleLabel','sourceQty','needed','existing','baselinePart','baselineUnit','requestedQty','purchaseExcluded'])delete stock[field];
  check(!extra.some(x=>x.key===stock.key));
  extra.push(stock);
 }
 if(extra.length)sim.extras=extra;
}
function reduceGroup(group,id,saleKey,draft,operationId){
 // Fold only additions already incorporated into the saved draft.
 if(group.gatherAdditions){
  check(draft&&draft.sourceReadRevision===group._svReadRevision&&!View.view({list:group,draft}).hasAdditions);
  group=structuredClone(group);delete group.gatherAdditions;
 }
 editable(group);
 check(group.origen==='conjunta'&&!group.compraConjuntaId&&Array.isArray(group.sources)&&group.sources.length>=2);
 const ids=new Set(),sales=new Set();
 for(const source of group.sources){
  check(key(source.listId)&&key(source.ventaFbKey)&&!ids.has(source.listId)&&!sales.has(source.ventaFbKey));
  ids.add(source.listId);sales.add(source.ventaFbKey);
 }
 check(group.sources.some(s=>s.listId===id&&s.ventaFbKey===saleKey));
 const lines=new Set();
 for(const row of group.items){
  check(ids.has(row.sourceListId)&&typeof row.linea==='string'&&row.linea.startsWith(row.sourceListId+':')&&!lines.has(row.linea));
  lines.add(row.linea);
 }
 const next=structuredClone(group);
 next.sources=next.sources.filter(s=>s.listId!==id);
 next.items=next.items.filter(i=>i.sourceListId!==id);
 check(next.items.length<group.items.length&&next.sources.every(s=>next.items.some(i=>i.sourceListId===s.listId)));
 if(next.gatherSources){
  check(Array.isArray(next.gatherSources)&&next.gatherSources.every(s=>s.kind==='sale'&&sales.has(s.key))&&new Set(next.gatherSources.map(s=>s.key)).size===sales.size&&next.gatherSources.length===sales.size);
  next.gatherSources=next.gatherSources.filter(s=>s.key!==saleKey);
 }
 const revision=group._svReadRevision??0;
 check(Number.isSafeInteger(revision)&&revision>=0&&Number.isSafeInteger(revision+1));
 function reduceSimulator(sim){
  check(sim&&sim.version===6&&sim.parameters);
  if(sim.rows?.length){
   check(Array.isArray(sim.rows)&&sim.rows.length===lines.size&&new Set(sim.rows.map(r=>r.sourceLine)).size===lines.size);
   for(const row of sim.rows)check(lines.has(row.sourceLine)&&row.sourceLine.startsWith(row.sourceListId+':')&&ids.has(row.sourceListId));
   transferRows(sim,id,group.items);
   sim.rows=sim.rows.filter(r=>r.sourceListId!==id);
  }
  check(!sim.extras?.some(row=>row.sourceListId===id));
  for(const field of ['baseline','revenue']){
   check(next.sources.every(s=>Number.isFinite(s[field])));
   sim.parameters[field]=Money.sum(next.sources.map(s=>s[field]));
  }
  sim.complete=false;
  for(const field of ['result','pending','hasForeign'])delete sim[field];
  return sim;
 }
 if(next.simuladorParaguay)reduceSimulator(next.simuladorParaguay);

 if(draft){
  View.view({list:group,draft});
  check(draft.sourceReadRevision===revision&&Number.isSafeInteger(draft.revision+1)&&draft.simulator.rows?.length);
  const simulator=reduceSimulator(structuredClone(draft.simulator));
  delete simulator.importHistory;
  simulator.parameters={baseline:simulator.parameters.baseline,revenue:simulator.parameters.revenue};
  next.gatherAdditions=[{revision:revision+1,operationId,baseDraftRevision:draft.revision,simulator}];
 }
 return next;
}

async function prepare({read,query,sale,saleKey,actor,permissions,operationId,timestamp,patch}){
 const id=sale.listaMaterialesId;
 if(!id||sale.compraEstado!=='preparacion')return null;
 check(key(id)&&(!sale.listaMaterialesKey||sale.listaMaterialesKey===id));
 check(Policy.allowed({role:'admin',permissions,kind:'cancel-preparation'}));
 const [child,ownDraft]=await Promise.all([read(root+id),read(drafts+id)]);
 editable(child);
 check(child.origen==='venta'&&child.ventaFbKey===saleKey&&ownDraft===null&&!child.simuladorParaguay?.extras?.length);
 const parent=child.compraConjuntaId;
 const snapshot={id,child};
 async function checkOrders(listKey){
  const rows=await query('sisventas/ordenes','listaMaterialesId',listKey);
  check(rows===null||rows&&typeof rows==='object'&&!Array.isArray(rows)&&Object.keys(rows).length===0);
 }
 await checkOrders(id);
 patch[root+id]=null;
 if(parent){
  check(key(parent)&&parent!==id);
  const [group,draft]=await Promise.all([read(root+parent),read(drafts+parent)]);
  check(Array.isArray(group?.sources)&&group.sources.length<=20);
  await checkOrders(parent);
  Object.assign(snapshot,{group,draft});
  const next=reduceGroup(group,id,saleKey,draft,operationId);
  patch[root+parent]=next;

 }
 return snapshot;
}
module.exports={prepare};
