(function(root,factory){'use strict';const api=factory(typeof module==='object'&&module.exports?require('./commercial-money.v1.js'):root.SVCommercialMoney);if(typeof module==='object'&&module.exports)module.exports=api;else root.SVPurchaseReceiptAnnulModel=api;})(typeof globalThis==='object'?globalThis:this,function(Money){
'use strict';
const legacy=['reservado','asignaciones','consumido','rendicionesOT','confirmacionesOT','regularizacionesOT','cancelacionesOT','correccionesOT'];
const fail=()=>Object.assign(Error('La anulación requiere originales y evidencia física inequívoca.'),{code:'SV_PURCHASE_ANNUL_REVIEW'});
const key=x=>typeof x==='string'&&/^[-A-Za-z0-9_]{1,160}$/.test(x)&&!['__proto__','constructor','prototype'].includes(x);
const qty=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0;
const rev=x=>Number.isSafeInteger(x)&&x>=0&&x<Number.MAX_SAFE_INTEGER;
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const copy=x=>structuredClone(x);
function plan({operationId,actor,stamp,orderKey,order,expectedRevision,inventory,evidence,custody}){
 if(!Money||!key(operationId)||!key(actor)||!key(orderKey)||!Number.isSafeInteger(stamp)||stamp<=0||!order||order.eliminado||order.anulada||order.anulacionRecepcion||order.estado==='cancelada'||!rev(expectedRevision)||(order._svReadRevision??0)!==expectedRevision||!Array.isArray(order.items)||!order.items.length||order.items.length>100||order.recepcionPendiente||order.cancelacionPendiente||order.generacionPendiente)throw fail();
 if(!Array.isArray(order.recepciones)||!order.recepciones.length||order.recepciones.length>100)throw fail();
 const receipts=new Map(),totals=new Map();
 for(const receipt of order.recepciones){
  if(!key(receipt?.id)||receipts.has(receipt.id)||receipt.id===operationId||!Array.isArray(receipt.items)||!receipt.items.length||receipt.items.length>100)throw fail();
  if(!Number.isSafeInteger(receipt.ts)||receipt.ts<=0||receipt.ts>stamp)throw fail();
  receipts.set(receipt.id,receipt);const indices=new Set();
  for(const line of receipt.items){if(!Number.isInteger(line.index)||line.index<0||!order.items[line.index]||indices.has(line.index)||!qty(line.cantidad)||line.cantidad===0)throw fail();indices.add(line.index);totals.set(line.index,Money.quantitySum([totals.get(line.index)||0,line.cantidad]));}
 }
 // These are source snapshots, not an authorization claim. The host must bind
 // their provenance and semantics before admitting the resulting calculation.
 if(!evidence||!['incorrect-entry','supplier-return'].includes(evidence.kind)||!key(evidence.sourceKey)||evidence.orderKey!==orderKey||evidence.operationId!==operationId||!Array.isArray(evidence.receipts)||evidence.receipts.length!==receipts.size)throw fail();
 const used=new Set();for(const original of evidence.receipts){if(!receipts.has(original?.id)||used.has(original.id)||!same(original,receipts.get(original.id)))throw fail();used.add(original.id);}
 if(!custody||custody.orderKey!==orderKey||!Array.isArray(custody.lines)||custody.lines.length!==order.items.length)throw fail();
 const groups=new Map();
 for(let index=0;index<order.items.length;index++){
  const row=order.items[index],productKey=row?.productoKey,ordered=row?.cantidadOrdenada??row?.cantidad,received=row?.cantidadRecibida??0,c=custody.lines[index];
  if(!key(productKey)||!qty(ordered)||!qty(received)||received>ordered||(totals.get(index)||0)!==received||!c||c.index!==index||c.productKey!==productKey||c.delivered!==0||c.installed!==0||c.returnPending!==0||c.damaged!==0||c.missing!==0)throw fail();
  const g=groups.get(productKey)||{received:0,pending:0};g.received=Money.quantitySum([g.received,received]);g.pending=Money.quantitySum([g.pending,Money.quantitySum([ordered,-received])]);groups.set(productKey,g);
 }
 if(![...groups.values()].some(g=>g.received>0))throw fail();
 const stocks={},beforeStocks={};
 for(const [productKey,g]of groups){
  if(!g.received&&!g.pending)continue;const original=inventory?.[productKey];
  if(!original||legacy.some(k=>Object.hasOwn(original,k))||!qty(original.general)||!qty(original.enCompra)||!rev(original.stockFlowRevision)||original.general<g.received||original.enCompra<g.pending||Object.hasOwn(original.operaciones||{},operationId))throw fail();
  // Exigir el efecto del ingreso sobre este SKU incluso si el saldo alcanza.
  for(const receipt of receipts.values()){
   if(receipt.items.some(line=>order.items[line.index].productoKey===productKey)&&
      original.operaciones?.[receipt.id]!==receipt.ts)throw fail();
  }
  const next=copy(original);next.general=Money.quantitySum([original.general,-g.received]);next.enCompra=Money.quantitySum([original.enCompra,-g.pending]);
  if(g.received)next.stockFlowRevision=original.stockFlowRevision+1;
  next.operaciones={...original.operaciones,[operationId]:stamp};stocks[productKey]=next;beforeStocks[productKey]=copy(original);
 }
 const next=copy(order);next.estado='cancelada';next.anulada=true;
 next.anulacionRecepcion={schema:1,operationId,actor,stamp,kind:evidence.kind,sourceKey:evidence.sourceKey,receiptIds:[...receipts.keys()]};
 // Items, historical receipt events, financial facts and commercial links stay
 // byte-for-byte values. Operational revisions/projections belong to the host.
 return{status:'review',code:'SV_PURCHASE_PHYSICAL_EVIDENCE_REQUIRED',calculation:{order:next,inventory:stocks},preconditions:{order:copy(order),inventory:beforeStocks,evidence:copy(evidence),custody:copy(custody)},requires:['current-authority','physical-evidence-provenance','movement-direction-and-prior-effect','complete-custody-coverage','conditional-commit','canonical-projections']};
}
return Object.freeze({calculate:plan});
});
