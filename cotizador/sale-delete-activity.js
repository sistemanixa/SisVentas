'use strict';
const Matcher=require('./payment-membership-matcher');
const OTDelete=require('./ot-delete-policy');
const {pool}=require('./payment-snapshot');
const domains=Object.freeze(['agenda','ordenes','listas_materiales','remitos','equipos','tickets','ordenesTrabajo']);
const fail=domain=>Object.assign(Error('La venta tiene actividad en '+domain+'. Resolvé sus vínculos antes de eliminar; no se modificó ningún registro.'),{statusCode:409,code:'SV_SALE_DELETE_ACTIVITY'});
const physicalField=name=>/material|custodia|stock|rendicion|remito|inventar|entreg|instal|devol|devuelt|consum|reserv|recibid|recepci|danad|faltante|enTecnico|enCompra|delivery|physical|fisic|receipt|return|ledger|movement/i.test(name.normalize('NFD').replace(/[\u0300-\u036f]/g,''));
// Narrow persisted form of OTMaterialCustody.normalizeMaterial / MaterialRows.
// Never run those normalizers here: their display defaults cannot prove zero.
const zeroQuantities=['entregada','instalada','devueltaPendiente','devuelta','enTecnico','danada','faltante'];
const plannedFields=new Set(['productoKey','cod','desc','vendida','unidad','cantidadInstalada','adicionalOT','destinoVenta','custodiaActiva','custodiaClasificada',...zeroQuantities]);
function plannedRow(original,documentary=false){
 if(!original||typeof original!=='object'||Array.isArray(original))return false;
 const service=original.esManoDeObra===true&&!Object.hasOwn(original,'productoKey')&&!Object.hasOwn(original,'productoFbKey');
 const row=structuredClone(original);
 // Converted budgets use productoFbKey and carry historical price descriptors.
 if(row.productoKey==null&&typeof row.productoFbKey==='string')row.productoKey=row.productoFbKey;
 for(const field of ['cotizacionTipo','cotizacionUsada','descripcionPersonalizada','monedaOriginal','precioActualizadoEn','precioUsdOriginal','precioVigencia']){
  if(Object.hasOwn(row,field)&&['string','number','boolean'].includes(typeof row[field]))delete row[field];
 }
 if(Object.hasOwn(row,'costoStockReferencia')){
  const ref=row.costoStockReferencia;
  if(!ref||typeof ref!=='object'||Array.isArray(ref)||!Number.isFinite(ref.costoUnitario)||ref.costoUnitario<0||
     !Object.entries(ref).every(([k,v])=>['cantidad','cantidadFueraStock','costoUnitario','fecha','numero','orden'].includes(k)&&['string','number'].includes(typeof v)))return false;
  delete row.costoStockReferencia;
 }
 if(Object.hasOwn(row,'correccionMaterialId')){
  if(!documentary||!/^mfix_[a-f0-9]{32}$/.test(row.correccionMaterialId)||typeof row.correccionMaterialOTKey!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(row.correccionMaterialOTKey)||row.adicionalOT!==true||row.origen!=='adicional_ot'||row.destinoVenta!=='original'||typeof row.ventaDestinoFbKey!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(row.ventaDestinoFbKey)||typeof row.ventaDestinoId!=='string')return false;
  for(const key of ['correccionMaterialId','correccionMaterialOTKey','origen','ventaDestinoFbKey','ventaDestinoId'])delete row[key];
  if(row.cantidad!==row.vendida)return false;
  delete row.cantidad;
  if(Object.hasOwn(row,'stockPendiente')){if(row.stockPendiente!==false)return false;delete row.stockPendiente;}
  for(const key of ['agregadoEn','agregadoPor'])if(Object.hasOwn(row,key)){if(typeof row[key]!=='string')return false;delete row[key];}
  row.adicionalOT=false;
 }
 try{require('./sale-delete-delivery-reversal').projectCommercialDescriptors(row);}catch(_){return false;}
 return row&&typeof row==='object'&&!Array.isArray(row)&&Object.keys(row).every(field=>plannedFields.has(field))&&
  (service||typeof row.productoKey==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(row.productoKey)&&!['__proto__','constructor','prototype'].includes(row.productoKey))&&
  typeof row.cod==='string'&&row.cod.trim()!==''&&typeof row.desc==='string'&&typeof row.vendida==='number'&&Number.isFinite(row.vendida)&&row.vendida>0&&
  zeroQuantities.every(field=>Object.hasOwn(row,field)&&row[field]===0)&&row.custodiaActiva===false&&row.custodiaClasificada===false&&
  (!Object.hasOwn(row,'cantidadInstalada')||row.cantidadInstalada===0)&&(!Object.hasOwn(row,'unidad')||typeof row.unidad==='string')&&
  (!Object.hasOwn(row,'adicionalOT')||row.adicionalOT===false)&&(!Object.hasOwn(row,'destinoVenta')||row.destinoVenta==='original');
}
function plannedRows(value,documentary=false){return Array.isArray(value)&&Object.keys(value).length===value.length&&Object.keys(value).every((key,index)=>key===String(index))&&value.every(row=>plannedRow(row,documentary));}
function plannedChecks(value,documentary=false){
 const phases=['preparacion','instalacion','verificacion'];
 return value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===phases.length&&phases.every(phase=>{
  if(!Object.hasOwn(value,phase)||!Array.isArray(value[phase]))return false;
  const rows=value[phase];return (!documentary||rows.length===({preparacion:5,instalacion:3,verificacion:6})[phase])&&Object.keys(rows).length===rows.length&&Object.keys(rows).every((key,index)=>key===String(index)&&(documentary?typeof rows[index]==='boolean':rows[index]===false));
 });
}
function assertNoPhysicalOT(value,{allowDocumentary=false}={}){
 if(!value||typeof value!=='object'||Array.isArray(value))throw fail('OT con custodia desconocida');
 function visit(record,top=false){
  for(const [field,entry]of Object.entries(record)){
   if(top&&field==='checks'){
    if(plannedChecks(entry,allowDocumentary===true))continue;
    throw Object.assign(Error('El checklist de la OT no acredita un plan sin actividad. Revisalo antes de eliminar.'),{statusCode:409,code:'SV_SALE_DELETE_OT_PHYSICAL'});
   }
   // Inspect both RAW sources independently, never a merged presentation view.
   if(top&&['materiales','items'].includes(field)&&plannedRows(entry,allowDocumentary===true))continue;
   if(top&&['custodiaIniciada','custodiaRendida'].includes(field)&&entry===false&&(['materiales','items'].some(source=>value[source]?.length>0&&plannedRows(value[source],allowDocumentary===true))||allowDocumentary===true&&['materiales','items'].every(source=>!Object.hasOwn(value,source)||plannedRows(value[source],allowDocumentary===true))))continue;
   if(field==='items'||physicalField(field))throw Object.assign(Error('La OT conserva materiales o trazas físicas. Revisá su custodia antes de eliminar; no se modificó ningún registro.'),{statusCode:409,code:'SV_SALE_DELETE_OT_PHYSICAL'});
   if(entry&&typeof entry==='object')visit(entry);
  }
 }
 visit(value,true);
 let inspected=value;
 if(allowDocumentary===true){
  if(value.progreso!=null&&(typeof value.progreso!=='number'||!Number.isFinite(value.progreso)||value.progreso<0||value.progreso>100)||value.estado!=null&&typeof value.estado!=='string')throw fail('OT con datos de cierre inválidos');
  for(const field of ['cerrada','finalizada','cierreConObservaciones'])if(Object.hasOwn(value,field)&&typeof value[field]!=='boolean')throw fail('OT con datos de cierre inválidos');
  // Only the authenticated claim-child removal uses this view. Every RAW
  // field above was still inspected for physical traces, including nested
  // notes/photos. No original is changed or sent back with unchecked controls.
  inspected=structuredClone(value);
  for(const source of ['materiales','items'])if(Array.isArray(inspected[source]))for(const row of inspected[source])if(row.correccionMaterialId){for(const field of ['correccionMaterialId','correccionMaterialOTKey','origen','ventaDestinoFbKey','ventaDestinoId'])delete row[field];row.adicionalOT=false;}
  for(const field of ['checks','progreso','estado','cerrada','finalizada','cierreConObservaciones','fechaCierre','cerradaEn','finalizadaEn','fechaCompletada','notasTecnico','intervenciones','firma','firmaTecnico','fotos','fotosTecnico','fotosVisita','evidenciasFotos','evidencias','imagenes','adjuntos','archivos','firmaClienteUrl','firmada','fechaFirma','conformidadCliente','conformidad','nombreConformidad','observacionesCierre','actaObservaciones','obsTecnico','firmaUrl','firmaURL','firmaBase64','firmaCliente','firmaNombreCliente','nombreClienteFirma'])delete inspected[field];
 }
 try{OTDelete.assertNoActivity(inspected);}catch(error){throw Object.assign(error,{statusCode:409});}
}
async function validate(read,sale,otRecords,verified=new Set(),cascadingAgenda=new Set(),options={}){
 for(const [id,record] of Object.entries(otRecords))if(!verified.has(id))assertNoPhysicalOT(record,options);
 const values=await pool(domains,domain=>read('sisventas/'+domain));
 const snapshot={};
 for(const [index,domain]of domains.entries()){
  const rows=values[index]||{};snapshot[domain]=rows;
  for(const [rowKey,row] of Object.entries(rows)){
   if(domain==='agenda'&&cascadingAgenda.has(rowKey))continue;
   if(domain==='listas_materiales'&&rowKey===options.detachedList&&row.ventaFbKey===sale.fbKey)continue;
   if(Matcher.belongsToSale(row,sale))throw fail(domain);
   const otRefs=[row.otKey,row.otId,row.otNumero,row.ordenTrabajoId,row.ordenTrabajoFbKey].filter(Boolean).map(String);
   if(Object.entries(otRecords).some(([id,ot])=>otRefs.some(ref=>[id,ot.id,ot.numero,ot.otId].filter(Boolean).map(String).includes(ref))))throw fail(domain);
  }
 }
 for(const record of [sale,...Object.values(otRecords)]){
  if(record.stockExistenteReservado||record.compraConjuntaId||record.compraConfirmacion||record.aplicacionExteriorId||record.aplicacionExteriorPendiente||record.recepcionPendiente||record.ordenesIds&&Object.keys(record.ordenesIds).length||record.listaMaterialesKey||record.listaMaterialesId)throw fail('compras o stock reservado');
  if(['equipos','tickets'].some(domain=>record[domain]&&Object.keys(record[domain]).length))throw fail('equipos o tickets embebidos');
 }
 return snapshot;
}
module.exports={domains,validate,assertNoPhysicalOT};
