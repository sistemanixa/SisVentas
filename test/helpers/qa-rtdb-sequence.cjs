'use strict';
const {summaryDigest}=require('../../cotizador/ot-summary-digest');
// Read-only observer for the shared paid F8 seed. No writes, repair or retry logic.
const a=require('node:assert/strict');
const G=require('../../cotizador/sale-delete-target-index');
const F=require('../../cotizador/sale-financial-dependencies-model');
const P=require('../../cotizador/payment-membership-index');
const Identity=require('../../cotizador/purchase-receipt-identity-v4');
const Lists=require('../../cotizador/record-list-model');
const Op=require('../../cotizador/operational-read-model');
const phases=['baseline','receipt','delivery','undoDelivery','annul','clientAddress','clientDelete'];
const read=(tree,path)=>path.split('/').reduce((row,key)=>row?.[key],tree);
function indexes(root,orderKey){
 const d=root.sisventas;
 G.validateConfig(read(root,G.CONFIG),read(root,G.ROOT+'/coverage'));
 const refs=read(root,G.ROOT+'/refs');
 const records=read(root,G.ROOT+'/records');
 for(const [key,row] of Object.entries(records)){
  a.equal(G.recordPath(row.path),G.ROOT+'/records/'+key);
  G.validateRecord(row.path,read(root,row.path)??null,row);
  for(const token of row.tokens||[])a.equal(read(refs,token+'/'+key),true,'missing relationship');
 }
 for(const [family,buckets] of Object.entries(refs))
  for(const [hash,members] of Object.entries(buckets))
   for(const [key,value] of Object.entries(members)){
    a.equal(value,true);a.ok(records[key]?.tokens?.includes(family+'/'+hash),'orphan relationship');
   }
 for(const p of ['ventas/s','pagos/p','ordenes/'+orderKey,'ordenes_trabajo/ot']){
  const path='sisventas/'+p;
  G.validateRecord(path,read(root,path),read(root,G.recordPath(path)));
 }
 const sale=d.ventas.s,path='sisventas/ventas/s',hash=F.digest(path);
 for(const prefix of [F.ROOT,G.FINANCIAL_ROOT]){
  const index=read(root,prefix),coverage=F.validateCoverage(index.coverage);
  a.equal(coverage.unresolved,0);
  a.deepEqual(index.sales.s,{generation:coverage.generation,sourceHash:F.sourceDigest(sale)});
  const row=index.records[hash];a.deepEqual(row,F.image(path,sale));
  for(const token of row.tokens){
   a.equal(read(index,'aliases/'+token+'/s'),true);
   a.equal(read(index,'references/'+token+'/'+hash),true);
  }
 }
 const pi=read(root,P.INDEX_ROOT);
 P.validateCoverage(pi.coverage);
 a.equal(pi.coverage.paymentCount,1);
 const meta=P.validateReverse('p',d.pagos.p,pi.byPayment.p);
 a.deepEqual(Object.keys(pi.byPayment),['p']);
 a.equal(pi.coverage.membershipCount,meta.tokenPaths.length);
 for(const token of meta.tokenPaths)a.equal(read(pi,token+'/p'),true);
 for(const kind of P.KINDS)for(const [key,bucket] of Object.entries(pi[kind]||{})){
  a.ok(meta.tokenPaths.includes(kind+'/'+key));a.deepEqual(bucket,{p:true});
 }
}
function paid(root){
 const d=root.sisventas,s=d.ventas.s;
 a.deepEqual(Object.keys(d.pagos),['p']);
 a.deepEqual([d.pagos.p.ventaFbKey,d.pagos.p.monto,s.total,s.totalPagado,s.estadoPago],['s',242,242,242,'pago_total']);
 for(const key of ['client_accounts','commercial_pages','client_history'])a.equal(root['sv_'+key+'_config'].ready,true);
 const pages=root.sv_commercial_pages.v1.records,h=root.sv_client_history.v1.sources;
 a.deepEqual(Object.keys(pages.payments),['p']);a.equal(pages.payments.p.amountCents,24200);
 a.equal(h.pagos.p.row.saleKey,'s');a.equal(h.pagos.p.row.receivedCents,24200);
 const totals=Object.values(root.sv_client_accounts.v1.totals);a.ok(totals.length);
 for(const t of totals)a.equal(t.paymentRecords,1);
 for(const row of [...totals,pages.sales.s,h.ventas.s.row])a.deepEqual([row.totalCents,row.paidCents,row.balanceCents],[24200,24200,0]);
}
function createVerifier({databaseId,orderKey}){
 a.ok(typeof databaseId==='string'&&databaseId.trim());
 let prev,step=-1,retries=0,rejections=0;
 const ids=[];
 function observe(event){
  a.equal(event.databaseId,databaseId,'database changed');
  const purpose=event.purpose;
  a.equal(event.revision,step+(event.kind==='retry'||event.kind==='rejected'?1:2),'revision mismatch');
  const kind=event.kind??(step===-1?'baseline':'commit'),id=event.operationId,root=event.root??event.data;
  if(kind==='retry'||kind==='rejected'){
   a.ok(prev);if(kind==='retry')a.ok(ids.includes(id),'unknown retry');
   a.deepEqual(root,prev,'non-commit changed persisted tree');
   if(kind==='retry')retries++;else rejections++;
   return phases[step];
  }
  const pos=step+1,i=Math.min(4,pos);
  a.ok(pos<phases.length);a.equal(kind,i?'commit':'baseline');
  const label=event.phase??purpose;
  if(label)a.equal(({seed:'baseline',initial:'baseline',undo:'undoDelivery'})[label]??label,phases[pos]);
  if(i)a.ok(typeof id==='string'&&id.trim()&&!ids.includes(id),'duplicate or missing ID');
  const d=root.sisventas,s=d.ventas.s,ot=d.ordenes_trabajo.ot,stock=d.inventario_operativo.p0;
  const key=orderKey??prev?.sisventas.ventas.s.ordenesCompraIds[0]??s.ordenesCompraIds[0];
  const order=d.ordenes[key];
  a.deepEqual(Object.keys(d.ordenes),[key]);
  const clients=!!(prev??root).sisventas.ordenes_trabajo.demoOrder;
  a.deepEqual(Object.keys(d.ordenes_trabajo).sort(),clients?['demoOrder','ot']:['ot']);
  if(clients){
   const extra=d.ordenes_trabajo.demoOrder;
   G.validateRecord('sisventas/ordenes_trabajo/demoOrder',extra,read(root,G.recordPath('sisventas/ordenes_trabajo/demoOrder')));
   a.equal(summaryDigest(d.listados_resumen.ordenes_trabajo.demoOrder),summaryDigest(Lists.summary('ordenes_trabajo',extra)));
   a.equal(extra.notas,'conservar');a.deepEqual(extra.fotos,['ficticia']);
   const dir=pos>=5?'Nueva':'Uno';
   a.equal(extra.dir,dir);a.equal(d.clientes.demoAddr.direccion,dir);
   a.equal(d.clientes_unificados.demoAddrGroup.sedes.sede_demoAddr.direccion,dir);
   for(const k of ['clientes','clientes_unificados_indice'])a.equal(!!d[k].demoDelete,pos<6);
   a.equal(!!d.clientes_unificados.demoDeleteGroup,pos<6);
   if(pos>4)for(const k of ['ventas','ordenes','listas_materiales','inventario_operativo'])a.deepEqual(d[k],prev.sisventas[k]);
  }else a.ok(pos<=4);
  a.deepEqual(Object.keys(d.ventas),['s']);
  if(prev){
   a.deepEqual(d.pagos,prev.sisventas.pagos);
   for(const k of ['sv_chat_roles','sv_access_resets','sv_permisos'])a.deepEqual(root[k],prev[k]);
   if(clients&&pos<=4)for(const k of ['clientes','clientes_unificados','clientes_unificados_indice'])a.deepEqual(d[k],prev.sisventas[k]);
   if(clients&&pos===6)a.deepEqual(d.ordenes_trabajo.demoOrder,prev.sisventas.ordenes_trabajo.demoOrder);
  }
  a.equal(root.sv_labor_guard,undefined);
  a.equal(root.sv_access_resets.u.version,1);
  if(pos>4){
   const receipt=root.sv_labor_receipts[id];
   a.equal(receipt.actorUid,'u');
   if(pos===5){
    const trial=root.sv_client_address_trial[id];
    a.equal(trial.scope.clientKey,'demoAddr');a.deepEqual(trial.scope.orders,['demoOrder']);
    a.equal(receipt.result.recordHash,require('../../cotizador/labor-guard').digest(trial));
   }else a.equal(receipt.result.operationId,id);
  }
  paid(root);indexes(root,key);
  a.deepEqual([i===0?s.items[0].costoTotalCompra:s.costoTotal,s.items[0].punit,s.items[0].qty],[i===0||i===4?40:44,100,2]);
  a.equal(ot.ventaFbKey,'s');
  a.deepEqual([stock.general,stock.enCompra,stock.stockFlowRevision],[[0,2,0],[2,0,1],[0,0,2],[2,0,3],[0,0,4]][i]);
  for(const field of ['reservado','consumido','asignaciones','rendicionesOT'])a.ok(!Object.hasOwn(stock,field));
  a.deepEqual(d.compras_resumen.inventario_operativo.p0,Op.summary('inventario_operativo',stock));
  a.deepEqual(d.compras_resumen.ordenes[key],Op.summary('ordenes',order));
  a.equal(summaryDigest(d.listados_resumen.ordenes_trabajo.ot),summaryDigest(Lists.summary('ordenes_trabajo',ot)));
  a.equal(ot.materiales[0].entregada,i===2?2:0);
  a.deepEqual(Object.keys(ot.remitosEntrega||{}),i===2?[id]:[]);
  if(pos>4){a.deepEqual(ot,prev.sisventas.ordenes_trabajo.ot);a.deepEqual(root.sv_purchase_receipt_origins,prev.sv_purchase_receipt_origins);}else if(i){
   const receipt=ids[0]??id,origin=root.sv_purchase_receipt_origins.v1[receipt];
   a.equal(order.recepciones.length,1);
   if(i<4)a.equal(Identity.verify({orderKey:key,order,operationId:receipt,record:origin}),true);
   else a.deepEqual(origin,{...prev.sv_purchase_receipt_origins.v1[receipt],reversedBy:id});
   if(i===1||i===4){
    a.equal(s._svReadOperation,id);a.deepEqual(ot,prev.sisventas.ordenes_trabajo.ot);
   }else{
    a.equal(stock.stockTransition.operationId,id);a.equal(ot.stockTransition.operationId,id);
    a.equal(ot.stockFlowRevision,prev.sisventas.ordenes_trabajo.ot.stockFlowRevision+1);
    for(const k of ['ventas','ordenes','listas_materiales'])a.deepEqual(d[k],prev.sisventas[k]);
    if(i===2){
     const slip=ot.remitosEntrega[id];
     a.deepEqual(slip.items.map(r=>[r.productoKey,r.ventaFbKey,r.cantidad]),[['p0','s',2]]);
     a.equal(slip.ajustesStock?.length??0,0);
    }else{
     const last=ot.audit.at(-1),{stockProof,...slip}=prev.sisventas.ordenes_trabajo.ot.remitosEntrega[ids[1]];
     a.deepEqual([last.tipo,last.operationId,last.reintegro,last.ajusteAnulado],['entrega_deshecha',id,2,0]);
     a.deepEqual(last.remito,slip);
    }
   }
  }
  prev=structuredClone(root);step=pos;if(i)ids.push(id);return phases[pos];
 }
 function finish(){a.equal(step,prev?.sisventas.ordenes_trabajo.demoOrder?6:4,'incomplete sequence');return {commits:ids.length,retries,rejections};}
 return {observe,finish};
}
module.exports={createVerifier};
