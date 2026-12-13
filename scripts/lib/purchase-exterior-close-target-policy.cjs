'use strict';
// Leaf admission only. The envelope owns actor/session, exhaustive records/targets,
// source-hash/revision fencing, immutable receipt and complete arithmetic proofs.
// Ports are trusted build-time expression compilers, never receipt booleans.
const and=parts=>'('+parts.join(' && ')+')',or=parts=>'('+parts.join(' || ')+')';
const child=(node,path)=>node+'.child('+JSON.stringify(path)+')';
const value=(node,path)=>child(node,path)+'.val()';
const domains=Object.freeze(['ventas','listas_materiales','ordenes','inventario_operativo']);
const portNames=Object.freeze(['saleLine','saleTotal','inventory','order','listLinks']);
const summaryFields=Object.freeze({
 ordenes:['numero','proveedor','proveedorKey','proveedorFinalResumen','proveedoresFinales','ventaId','ventaFbKey','cliente','listaMaterialesId','fecha','ts','estado','total','monto','totalRealRecibido','totalPresupuestadoRecibido','diferenciaCompra','generacionPendiente','cancelacionPendiente','recibidoEn','actualizadoEn','usuario','items','recepcionPendiente'],
 listas_materiales:['exteriorCloseOperationId','cerradaEn','cerradaPor','numero','nombreLista','origen','cliente','estado','ventaId','ventaFbKey','fecha','ts','ordenadaEn','usuario','compraConjuntaId','desagrupada','stockExistenteReservado','exteriorCanceladoEn','aplicacionExteriorId','aplicacionExteriorPendiente','cancelacionExteriorPendiente','cancelacionExteriorBloqueo','compraConfirmacion','ordenesIds','items','sources','simuladorParaguay'],
 inventario_operativo:['codigo','descripcion','unidad','general','stockFlowRevision','enCompra','costoReferenciaStock']
});
const excluded=Object.freeze(['audit','auditoria','comprobantesCompra','recepciones','operaciones','asignaciones','rendicionesOT','foto','imagen','imagenUrl','productoImagenUrl','imageUrl','fotoUrl','audioUrl','archivoUrl','archivoData','data','base64','pdf','snapshot','ventaOriginal','saleFingerprint']);
const booleans=['recepcionPendiente','aplicacionExteriorPendiente','cancelacionExteriorPendiente'];
const expression=(x,name)=>{if(typeof x!=='string'||!x.trim()||x.length>4096)throw Error('Missing snapshot expression: '+name);return x;};
function create(compilers={}){
 if(!compilers||typeof compilers!=='object'||Object.keys(compilers).some(k=>!portNames.includes(k))||Object.values(compilers).some(v=>typeof v!=='function'))throw Error('Unknown target-policy compiler');
 function predicate(input){
  const ctx={};for(const name of ['post','intent','receipt','record','target'])ctx[name]=expression(input?.[name],name);
  const {post,intent,receipt,record,target}=ctx,domain=value(record,'domain'),key=value(record,'key'),rel=value(target,'path');
  const sourcePath=value(record,'path'),sourceOld='root.child('+sourcePath+')',sourceNew=post+'.child('+sourcePath+')';
  Object.assign(ctx,{sourceOld,sourceNew,relative:rel,domain,key});Object.freeze(ctx);
  const oldBase='('+value(target,'summary')+" === true ? root.child('sisventas/compras_resumen/').child("+domain+').child('+key+') : '+sourceOld+')';
  const newBase='('+value(target,'summary')+" === true ? "+post+".child('sisventas/compras_resumen/').child("+domain+').child('+key+') : '+sourceNew+')';
  const oldLeaf=oldBase+'.child('+rel+')',newLeaf=newBase+'.child('+rel+')';
  const atPath=pattern=>rel+'.matches('+pattern+')';
  const field=(name,condition)=>and([rel+' === '+JSON.stringify(name),condition]);
  const equalNew=expr=>value(target,'value')+' === '+expr;
  const operation=value(intent,'operationId');
  const metadata=or([
   field('_svReadRevision',and([child(target,'value')+'.isNumber()',equalNew(value(record,'afterRevision'))])),
   field('_svReadOperation',equalNew(operation)),
   field('_svPurchaseOperation',and([value(target,'summary')+' === false',equalNew(operation)]))
  ]);
  const port=name=>{if(!compilers[name])return 'false';const out=compilers[name](ctx);if(typeof out!=='string'||!out.trim()||/^(?:\(?\s*(?:true|1)\s*\)?)$/.test(out))throw Error('Compiler must emit a bound predicate: '+name);return '('+out+')';};
  // All paths are relative scalar leaves. There is intentionally no price/payment,
  // quantity alias, enCompra, consumed ledger or arbitrary source-field fallback.
  const numericFields='costoUnitarioAntesPreparacion|costoTotalCompra|costoUnitarioCompra|costoVersion|cantidadCompraReal|costoRealCompraAcumulado|ultimoCostoCompraReal|precioAcordadoCompra|cotizacionCompra|cantidadStock|costoStockUnitario|cantidadComprar|costoCompraUnitario|cantidad|cantidadPendiente|precioUnitarioUSD|cotizacion|costoTotal|conciliacionCompraActualizadaEn|general|reservado|enCompra|consumido|liberado|unit|stamp|cantidadOrdenada|cantidadRecibida|cantidadCostoReal|costoUnitario|costoUnitarioPresupuestado|costoRealAcumulado|costoUnitarioReal|ultimoCostoReal|subtotal|sourceLine|sourceSaleQty|sourceOriginalUnit|total|monto|totalRealRecibido|totalPresupuestadoRecibido|diferenciaCompra|ts|recibidoEn|index|cerradaEn';
  const numberPath=or([atPath('/^([-A-Za-z0-9_]+\\/)*('+numericFields+')$/'),atPath('/^(operaciones|recepcionesAplicadas)\\/[-A-Za-z0-9_]{8,160}$/')]);
  // Availability only: trusted ports must still bind these exact RAW values to
  // their original source. No other numeric field accepts string conversion.
  const rawBeforeUnit=and([domain+" === 'ventas'",atPath('/^items\\/(0|[1-9][0-9]*)\\/costoUnitarioAntesPreparacion$/'),child(target,'value')+'.isString()',value(target,'value')+'.matches(/^(0|[1-9][0-9]{0,12})(\\.[0-9]{1,6})?$/)']);
  const rawSaleId=and([or([and([domain+" === 'ordenes'",rel+" === 'ventaId'"]),and([domain+" === 'inventario_operativo'",atPath('/^asignaciones\\/[-A-Za-z0-9_]{1,160}\\/ventaId$/')])]),child(target,'value')+'.isNumber()']);
  const fieldType=and([value(target,'present')+' === true',or([rawBeforeUnit,rawSaleId,and([rel+" === 'margenPct'",child(target,'value')+'.isNumber()']),and([numberPath,child(target,'value')+'.isNumber()',value(target,'value')+' >= 0']),and(['!'+numberPath,rel+" !== 'margenPct'",child(target,'value')+'.isString()',value(target,'value')+'.length <= 4096'])])]);
  const assignment=receipt+".child('inventory').child("+value(record,'inventorySlot')+" + '').child('assignments').child("+value(target,'assignmentSlot')+" + '')";
  const assignmentInit=and([child(target,'assignmentSlot')+'.isNumber()',value(target,'assignmentSlot')+' >= 0',value(target,'assignmentSlot')+' % 1 === 0',or(['consumido','liberado'].map(f=>rel+" === 'asignaciones/' + "+value(assignment,'saleKey')+" + '/"+f+"'")),"!"+sourceOld+".child('asignaciones').child("+value(assignment,'saleKey')+').exists()',equalNew('0')]);
  const categories=or([
   and([domain+" === 'ventas'",atPath('/^items\\/(0|[1-9][0-9]*)\\/(costoUnitarioAntesPreparacion|costoTotalCompra|costoUnitarioCompra|costoVersion|cantidadCompraReal|costoRealCompraAcumulado|ultimoCostoCompraReal|proveedorCompra|proveedorCompraKey|proveedorCompraReal|proveedorCompraRealKey|origenCompra|precioAcordadoCompra|monedaCompra|cotizacionCompra|preparacionCompra\\/(cantidadStock|costoStockUnitario|cantidadComprar|costoCompraUnitario)|compraExteriorAplicada\\/(origen|proveedor|proveedorKey|cantidad|cantidadStock|cantidadPendiente|precioUnitarioUSD|cotizacion))$/'),port('saleLine')]),
   and([domain+" === 'ventas'",atPath('/^(costoTotal|margenPct|conciliacionCompraActualizadaEn|conciliacionCompraActualizadaPor)$/'),port('saleTotal')]),
   and([domain+" === 'inventario_operativo'",or([atPath('/^(general|reservado|asignaciones\\/[-A-Za-z0-9_]{1,160}\\/(reservado|ventaId)|operaciones\\/[-A-Za-z0-9_]{8,160}|costoReferenciaStock\\/(unit|order|number|stamp|receipt|basis))$/'),assignmentInit,and([atPath('/^(enCompra|consumido)$/'),'!'+sourceOld+'.exists()',equalNew('0')])]),port('inventory')]),
   and([domain+" === 'ordenes'",'!'+sourceOld+'.exists()',atPath('/^(numero|origen|listaMaterialesId|proveedorKey|proveedor|estado|fecha|ts|recibidoEn|usuario|moneda|total|monto|totalRealRecibido|totalPresupuestadoRecibido|diferenciaCompra|ventaFbKey|ventaId|cliente|listaOrigenId|proveedorFinalResumen|items\\/(0|[1-9][0-9]*)\\/(productoKey|codigo|descripcion|unidad|cantidadOrdenada|cantidadRecibida|cantidadCostoReal|costoUnitario|costoUnitarioPresupuestado|costoRealAcumulado|costoUnitarioReal|ultimoCostoReal|proveedorFinal|proveedorFinalKey|subtotal|destino|sourceLine|sourceSaleQty|sourceOriginalUnit|proveedorUrl)|recepciones\\/(0|[1-9][0-9]*)\\/(id|ts|usuario|items\\/(0|[1-9][0-9]*)\\/(index|cantidad|costoUnitarioReal|proveedor|proveedorKey)))$/'),port('order')]),
   and([or([domain+" === 'ventas'",domain+" === 'listas_materiales'"]),atPath('/^(compraEstado|estado|cerradaEn|cerradaPor|exteriorCloseOperationId|listaMaterialesId|ordenesCompraIds\\/(0|[1-9][0-9]*)|ordenesIds\\/(0|[1-9][0-9]*)|recepcionesAplicadas\\/[-A-Za-z0-9_]{8,160})$/'),port('listLinks')])
  ]);
  const summaries=or(Object.entries(summaryFields).map(([d,fields])=>and([domain+' === '+JSON.stringify(d),or(fields.concat(['_svReadRevision','_svReadOperation']).map(f=>atPath('/^'+f+'(\\/.*)?$/')))])));
  const special=or(booleans.map(f=>and([rel+' === '+JSON.stringify(f),value(sourceNew,f)+' === true',value(target,'present')+' === true',equalNew('true')])));
  const mirror=and([summaries,'!'+atPath('/^([-A-Za-z0-9_]+\\/)*('+excluded.join('|')+')(\\/[-A-Za-z0-9_]+)*$/'),or([special,and(['!'+or(booleans.map(f=>rel+' === '+JSON.stringify(f))),newLeaf+'.val() === '+sourceNew+'.child('+rel+').val()'])])]);
  return and([
   or(domains.map(d=>domain+' === '+JSON.stringify(d))),child(record,'key')+'.isString()',key+'.matches(/^[-A-Za-z0-9_]{1,160}$/)',...['constructor','prototype','__proto__'].map(k=>key+' !== '+JSON.stringify(k)),
   or([domain+" !== 'ordenes'",'!'+sourceOld+'.exists()']),
   sourcePath+" === 'sisventas/' + "+domain+" + '/' + "+key,
   child(target,'path')+'.isString()',rel+'.matches(/^[-A-Za-z0-9_]+(\\/[-A-Za-z0-9_]+)*$/)','!'+atPath('/^([-A-Za-z0-9_]+\\/)*(__proto__|constructor|prototype)(\\/[-A-Za-z0-9_]+)*$/'),
   child(target,'summary')+'.isBoolean()',child(target,'oldPresent')+'.isBoolean()',child(target,'present')+'.isBoolean()',
   value(record,'beforePresent')+' === '+sourceOld+'.exists()',
   value(record,'beforeRevision')+' === ('+child(sourceOld,'_svReadRevision')+'.exists() ? '+value(sourceOld,'_svReadRevision')+' : 0)',
   value(record,'afterRevision')+' === '+value(record,'beforeRevision')+' + 1',
   value(sourceNew,'_svReadRevision')+' === '+value(record,'afterRevision'),value(sourceNew,'_svReadOperation')+' === '+operation,value(sourceNew,'_svPurchaseOperation')+' === '+operation,
   value(target,'oldPresent')+' === '+oldLeaf+'.exists()',or([and([value(target,'oldPresent')+' === true',value(target,'oldValue')+' === '+oldLeaf+'.val()']),and([value(target,'oldPresent')+' === false','!'+child(target,'oldValue')+'.exists()'])]),
   value(target,'present')+' === '+newLeaf+'.exists()',or([and([value(target,'present')+' === true',value(target,'value')+' === '+newLeaf+'.val()',or([child(target,'value')+'.isNumber()',child(target,'value')+'.isString()',child(target,'value')+'.isBoolean()'])]),and([value(target,'present')+' === false','!'+child(target,'value')+'.exists()'])]),
   or([value(target,'summary')+' === false',mirror]),or([metadata,and([fieldType,categories])])
  ]);
 }
 return Object.freeze({predicate});
}
module.exports=Object.freeze({create,predicate:create().predicate,domains,summaryFields,excluded});
