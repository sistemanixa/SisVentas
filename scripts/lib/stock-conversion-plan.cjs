'use strict';
// Offline conversion plan. No network client, writes, or activation.
const {provisional}=require('./stock-provisional.cjs');
const {quantitySum}=require('../../js/core/commercial-money.v1');
const Projection=require('../../js/core/operational-read-model');
const {sourceDigest}=require('../../js/core/stock-model-digest');
const legacy=['reservado','asignaciones','consumido','rendicionesOT','confirmacionesOT','regularizacionesOT','cancelacionesOT','correccionesOT'];
function rows(map){
 if(map==null)return [];
 if(typeof map!=='object')throw Error('Formato histórico desconocido');
 const entries=Object.values(map).filter(x=>x!==null);
 if(entries.some(row=>typeof row!=='object'||Array.isArray(row)))throw Error('Fila histórica incompleta');
 return entries;
}
function plan({records,mirrors,expectedKeys,cutId}){
 if(!/^[A-Za-z0-9_-]{1,128}$/.test(cutId||'')||typeof cutId!=='string'||!Array.isArray(expectedKeys)||!expectedKeys.length||
    new Set(expectedKeys).size!==expectedKeys.length||!records||!mirrors||Object.keys(records).length!==expectedKeys.length||
    Object.keys(mirrors).some(k=>!Object.hasOwn(records,k)))throw Error('Cobertura incompleta');
 const patch={},checks=[],totals=[],recount=[];
 for(const sku of expectedKeys){
  if(!Projection.key(sku)||sku==='_svCoverage'||!Object.hasOwn(records,sku))throw Error('Producto no identificado');
  const before=records[sku],mirror=mirrors[sku]??null;
  if(!before||typeof before!=='object'||Array.isArray(before)||before._svSummary||before.stockFlowRevision!=null||before.stockTransition!=null)throw Error('Formato de origen inesperado');
  const revision=before._svReadRevision??0;
  if(!Number.isSafeInteger(revision)||revision<0||revision>=Number.MAX_SAFE_INTEGER)throw Error('Revisión inválida');
  if(mirror&&sourceDigest(mirror)!==sourceDigest(Projection.summary('inventario_operativo',before)))throw Error('El resumen de stock cambió');
  const assignments=rows(before.asignaciones),receipts=rows(before.rendicionesOT);
  const result=provisional({general:before.general,reservado:before.reservado??0,enCompra:before.enCompra??0,
   assignments:assignments.map(a=>a.reservado??0),receipts:receipts.map(r=>r.enReserva??0),
   regularized:Object.keys(before.regularizacionesOT??{}).length>0});
  const source='sisventas/inventario_operativo/'+sku,target='sisventas/compras_resumen/inventario_operativo/'+sku;
  const after={...before,general:result.available,stockFlowRevision:0,_svReadRevision:revision+1,_svReadOperation:cutId};
  for(const f of legacy){delete after[f];if(Object.hasOwn(before,f))patch[source+'/'+f]=null;}
  for(const f of ['general','stockFlowRevision','_svReadRevision','_svReadOperation'])patch[source+'/'+f]=after[f];
  patch[target]=Projection.summary('inventario_operativo',after);
  checks.push({sku,before:sourceDigest(before),mirror:sourceDigest(mirror),after:sourceDigest(after)});
  if(result.assignedMismatch||result.regularized)recount.push({sku,assignedMismatch:result.assignedMismatch,regularized:result.regularized});
  totals.push(result.available);
 }
 return {patch,checks,recount,available:quantitySum(totals),readyToPublish:false,physicalCountRequired:true};
}
module.exports={plan};
