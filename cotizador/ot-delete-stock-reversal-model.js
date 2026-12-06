'use strict';
// Private candidate: no admission, claims, database writes or financial changes.
const req=require;
const G=req('./labor-guard'),Money=req('./commercial-models/commercial-money.v1.js'),State=req('./ot-material-state');
const add=(...v)=>Money.quantitySum(v),copy=structuredClone;
const fail=m=>Object.assign(Error(m),{code:'SV_OT_DELETE_STOCK_REVIEW',statusCode:409});
const key=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v)&&!['constructor','prototype','__proto__'].includes(v);
function qty(v){if(typeof v!=='number'||!Number.isFinite(v)||v<0||add(v)!==v)throw fail('Cantidad no canónica.');return v;}
function object(v){if(!v||typeof v!=='object'||Array.isArray(v))throw fail('Fuente incompleta.');return v;}
function stateHash(inv,op){const v=copy(inv);if(v.cancelacionesOT){delete v.cancelacionesOT[op];if(!Object.keys(v.cancelacionesOT).length)delete v.cancelacionesOT;}return G.digest(v);}
function exactDelta(before,delta){
 const after=qty(add(before,delta));
 if(add(after,-before)!==delta)throw fail('El saldo de stock no admite ese cambio con precisión exacta.');
 return after;
}
function canceledReceipt(inv,productKey,receipt,entry,held,installed,received){
 const operationId=entry.canceladoPorOperacion;
 if(operationId==null)return;
 if(!key(operationId)||held!==0)throw fail('El recibo cancelado conserva una custodia o identidad inválida.');
 const proof=inv.cancelacionesOT?.[operationId];
 if(!proof||proof.schema!==1||proof.operationId!==operationId||proof.productKey!==productKey||proof.otKey!==entry.ot||!Array.isArray(proof.rows))throw fail('Falta el comprobante de la cancelación de stock.');
 const matches=proof.rows.filter(row=>row?.receipt===receipt),row=matches[0];
 if(matches.length!==1||!key(entry.fila)||row.rowKey!==entry.fila||row.allocation!==entry.venta||row.revision!==entry.revision-1||row.installed!==installed||row.received!==received)throw fail('El comprobante no corresponde al recibo cancelado.');
 const released=qty(row.held),regularized=qty(row.regularized);
 if(regularized>released||qty(row.refund)!==add(released,-regularized))throw fail('El comprobante de la devolución es inconsistente.');
}
function bounds(inv,productKey){
 for(const f of ['general','reservado','consumido'])qty(inv[f]);
 const assigned=object(inv.asignaciones??{}),receipts=object(inv.rendicionesOT??{});
 if(inv.cancelacionesOT!=null)object(inv.cancelacionesOT);
 let held=0,installed=0,reservedAssigned=0,consumedAssigned=0;
 const byAllocation=new Map();
 for(const [sale,a]of Object.entries(assigned)){
  if(!key(sale))throw fail('Asignación sin identidad canónica.');
  object(a);
  reservedAssigned=exactDelta(reservedAssigned,qty(a.reservado??0));
  consumedAssigned=exactDelta(consumedAssigned,qty(a.consumido??0));
 }
 for(const [receipt,e]of Object.entries(receipts)){
  object(e);
  if(!/^[a-f0-9]{64}$/.test(receipt)||!key(e.venta)||!key(e.ot)||!Number.isSafeInteger(e.revision)||e.revision<1)throw fail('Recibo no canónico.');
  const h=qty(e.enReserva??0),i=qty(e.instalada),r=qty(e.recibidas??0);
  if(exactDelta(qty(e.deReserva??0),qty(e.deGeneral??0))!==i)throw fail('El origen del consumo no coincide.');
  canceledReceipt(inv,productKey,receipt,e,h,i,r);
  held=exactDelta(held,h);
  installed=exactDelta(installed,i);
  const t=byAllocation.get(e.venta)||{held:0,installed:0,received:0};
  t.held=exactDelta(t.held,h);
  t.installed=exactDelta(t.installed,i);
  t.received=exactDelta(t.received,r);
  byAllocation.set(e.venta,t);
 }
 if(held>inv.reservado||installed>inv.consumido||reservedAssigned>inv.reservado||consumedAssigned>inv.consumido)throw fail('El inventario global no respalda sus asignaciones.');
 for(const [sale,t]of byAllocation){
  const a=assigned[sale];
  if(!a||t.held>qty(a.reservado??0)||t.installed>qty(a.consumido??0)||t.received>qty(a.liberado??0))throw fail('La asignación de venta no respalda sus recibos.');
 }
}
function verifiedRegularization(inv,{receipt,otKey,productKey,rowKey,allocation,revision}){
 let regularized=0;
 const revisions=new Set();
 for(const [op,entries]of Object.entries(inv.confirmacionesOT??{}))for(const [index,audit]of Object.entries(entries??{})){
  if(audit?.receipt!==receipt)continue;
  if(!key(op)||(index!==rowKey&&index!=='r'+rowKey)||audit.ot!==otKey||audit.venta!==allocation||audit.producto!==productKey||audit.fila!==rowKey||!['delivery','installation'].includes(audit.kind)||audit.stockDiscrepancy||!Number.isSafeInteger(audit.revision)||audit.revision<1||audit.revision>revision||revisions.has(audit.revision)||!/^[a-f0-9]{64}$/.test(audit.signature||''))throw fail('Historial de stock ambiguo.');
  const r=qty(audit.regularization),mirror=inv.regularizacionesOT?.[op]?.[index];
  if(r>0&&G.digest(mirror??null)!==G.digest(audit)||r===0&&mirror!=null)throw fail('Regularización sin respaldo.');
  revisions.add(audit.revision);
  regularized=exactDelta(regularized,r);
 }
 if(revisions.size!==revision)throw fail('Faltan revisiones de stock.');
 for(const [op,entries]of Object.entries(inv.regularizacionesOT??{}))for(const [index,mirror]of Object.entries(entries??{})){
  if(mirror?.receipt!==receipt)continue;
  const original=inv.confirmacionesOT?.[op]?.[index];
  if(!original||qty(original.regularization)===0||G.digest(original)!==G.digest(mirror))throw fail('Regularización huérfana.');
 }
 return regularized;
}
function reverse({inventory,productKey,otKey,rows,operationId,at,actor}){
 if(actor?.role!=='admin'||actor.allowed!==true||actor.active===false||actor.viewAs===true||![productKey,otKey,operationId,actor.uid].every(key)||!Number.isSafeInteger(at)||at<=0)throw fail('Sin autoridad administrativa.');
 object(inventory);
 if(!Array.isArray(rows)||!rows.length)throw fail('Falta identificar materiales.');
 const inv=copy(inventory),beforeHash=G.digest(inventory),old=inv.cancelacionesOT?.[operationId];
 const inputHash=G.digest({productKey,otKey,rows,actorUid:actor.uid});
 bounds(inv,productKey);
 if(old){
  if(old.inputHash!==inputHash||old.otKey!==otKey||old.productKey!==productKey||old.afterHash!==stateHash(inv,operationId))throw fail('Operación ya vinculada a otro contenido o estado.');
  return{inventory:inv,proof:copy(old),replayed:true};
 }
 const seen=new Set(),seenRows=new Set(),changes=[];
 let refund=0,heldTotal=0;
 for(const selection of rows){
  const {rowKey,row,allocation}=object(selection);
  if(!key(rowKey)||seenRows.has(rowKey)||!key(allocation)||!row||row.productoKey!==productKey)throw fail('Material sin identidad canónica.');
  const receipt=row.stockRegistro,entry=inv.rendicionesOT?.[receipt];
  if(!/^[a-f0-9]{64}$/.test(receipt||'')||seen.has(receipt)||!entry||entry.canceladoPorOperacion!=null||entry.ot!==otKey||entry.venta!==allocation||entry.fila!==rowKey||entry.revision!==row.stockRevision||!Number.isSafeInteger(entry.revision)||entry.revision<1)throw fail('Recibo ajeno, duplicado o incompleto.');
  seen.add(receipt);
  seenRows.add(rowKey);
  if(!State.receiptBoundToRow({otKey,rowKey,productKey,allocation,row,receipt,entry}))throw fail('El recibo no corresponde al renglón.');
  const installed=qty(entry.instalada),held=qty(entry.enReserva??0),received=qty(entry.recibidas??0);
  if(qty(row.instalada??0)!==installed||row.cantidadInstalada!=null&&qty(row.cantidadInstalada)!==installed)throw fail('El consumo instalado no coincide.');
  if(qty(row.devuelta??0)!==received||qty(row.entregada)!==exactDelta(exactDelta(held,received),installed)||row.custodiaActiva!==true)throw fail('La custodia y el recibo no coinciden.');
  if(qty(row.enTecnico??0)>held||row.ventaDestinoFbKey!=null&&row.ventaDestinoFbKey!==allocation||row.productoFbKey!=null&&row.productoFbKey!==productKey)throw fail('La clasificación o identidad del material es contradictoria.');
  for(const f of ['danada','faltante','devueltaPendiente'])if(qty(row[f]??0)!==0)throw fail('Hay incidencias pendientes.');
  const regularized=verifiedRegularization(inv,{receipt,otKey,productKey,rowKey,allocation,revision:entry.revision});
  if(regularized>held||regularized>0&&(received>0||installed>0))throw fail('La mezcla de devoluciones, consumo y regularizaciones requiere revisión.');
  const assigned=object(inv.asignaciones[allocation]);
  assigned.reservado=exactDelta(qty(assigned.reservado??0),-held);
  assigned.liberado=exactDelta(qty(assigned.liberado??0),held);
  inv.reservado=exactDelta(inv.reservado,-held);
  entry.enReserva=0;
  entry.revision++;
  entry.canceladoPorOperacion=operationId;
  const delta=exactDelta(held,-regularized);
  refund=exactDelta(refund,delta);
  heldTotal=exactDelta(heldTotal,held);
  changes.push({rowKey,receipt,revision:row.stockRevision,allocation,held,installed,received,regularized,refund:delta});
 }
 // A receipt omitted from rows must never be silently orphaned by OT deletion.
 for(const [receipt,entry]of Object.entries(inv.rendicionesOT??{}))if(entry.ot===otKey&&!seen.has(receipt))throw fail('Hay otro recibo de esta OT sin cubrir.');
 inv.general=exactDelta(inv.general,refund);
 const proof={schema:1,operationId,otKey,productKey,actorUid:actor.uid,at,inputHash,beforeHash,afterHash:stateHash(inv,operationId),rows:changes,refund,held:heldTotal};
 inv.cancelacionesOT??={};
 inv.cancelacionesOT[operationId]=copy(proof);
 bounds(inv,productKey);
 return{inventory:inv,proof,replayed:false};
}
module.exports={reverse};
