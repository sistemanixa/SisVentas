'use strict';
const Quote=require('./commercial-models/purchase-local-quote.v1'),Money=require('./commercial-models/commercial-money'),StoredCosts=require('./commercial-models/purchase-snapshot-costs.v1');
const clone=v=>structuredClone(v),plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v),key=v=>typeof v==='string'&&/^[-A-Za-z0-9_]{1,160}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v);
const fail=message=>Object.assign(Error(message||'La preparación cambió o requiere revisión antes de cancelarla.'),{code:'SV_PURCHASE_PREPARATION_CANCEL',statusCode:409});
const PRODUCT=['activo','eliminado','estado','esManoDeObra','esManoObra','categoria','catId','tipoProducto','nombre','descripcion','unidad','metrosPorPresentacion','cantidadPorPresentacion','contenidoPresentacion','codWeb','urlProveedor','url','proveedor','nom_prov','precioArsPublicado','precioGremio','compraARS','compra','monedaOriginal','precioOriginal','moneda','precioUsd','precioUSD','usd','dolarUsado','iva','fechaActualizacionPrecio','precioActualizadoEn','actualizadoEn','codigo','cod','sku'];
const PROVIDER=['proveedorKey','nombre','proveedor','costoRealArs','precioArsPublicado','precio','sinIva','disponibilidadProveedor','disponibilidad','estadoStock','disponibilidadProveedorTexto','disponibilidadTexto','url','codigoProveedor','actualizado','monedaOriginal','precioOriginal','dolarUsado','pais','monedaPublicada','monedaPrecio'];
const MASTER=['fbKey','key','id','nombre','activo','pais','url','monedaPrecios'];
function quantity(item){const fields=['qty','cantidad','cant'].filter(f=>item[f]!==undefined);if(fields.some(f=>!['number','string'].includes(typeof item[f])||typeof item[f]==='string'&&!item[f].trim()))throw fail('Revisá la cantidad original del material.');const values=fields.length?fields.map(f=>Number(item[f])):[1];if(values.some(v=>!Number.isFinite(v)||v<=0||v!==values[0]))throw fail('Revisá la cantidad original del material.');return values[0];}
function references(value){if(value==null)return false;if(!Array.isArray(value)&&!plain(value))throw fail('Las referencias de compra requieren revisión.');return Object.keys(value).length>0;}
function optionalQuantity(item,field){if(!Object.hasOwn(item,field))return 0;const value=item[field];if(!['number','string'].includes(typeof value)||typeof value==='string'&&!value.trim()||!Number.isFinite(Number(value))||Number(value)<0)throw fail('Una cantidad de reserva o recepción requiere revisión.');return Number(value);}
function materialRows(record){
 if(!plain(record))throw fail();
 if(!Object.hasOwn(record,'items'))return [];
 if(!Array.isArray(record.items)||Object.keys(record.items).length!==record.items.length||record.items.some(row=>!plain(row)))throw fail('Los materiales necesitan una lista completa verificable.');
 return record.items;
}
function verifyUnchangedCosts({list,child,sale,materials,items,source}){
 if(list.aplicacionExteriorId||child.aplicacionExteriorId||sale.aplicacionExteriorId||sale.compraExteriorAplicada||child.simuladorParaguay?.exteriorAppliedAt||list.simuladorParaguay?.exteriorAppliedAt)throw fail('Hay costos aplicados que necesitan revisión antes de cancelar sin materiales.');
 // An unconfirmed empty preparation is independent of the sale's own rows; discard it without repricing those rows.
 if(!items.length&&optionalQuantity(sale,'costoTotal')>0)throw fail('Hay un costo sin materiales que necesita revisión.');
 for(const item of items)if(optionalQuantity(item,'cantidadCompraReal')>0||optionalQuantity(item,'costoRealCompraAcumulado')>0||item.comisionCostoHistoricoPendiente===true||item.compraExteriorAplicada)throw fail('Hay recepción o costos pendientes de revisión.');
 for(const material of materials)if(optionalQuantity(material,'usarExistente')>0)throw fail('La elección de stock necesita revisión.');
 if(sale.compraEstado!=null&&!['','preparacion'].includes(sale.compraEstado))throw fail('El estado de compra de la venta necesita revisión.');
 for(const owner of new Set([list,child])){
  const rows=owner.simuladorParaguay?.rows;if(rows===undefined)continue;
  if(!Array.isArray(rows))throw fail();
  for(const row of rows){
   if(!plain(row))throw fail();
   if(owner!==child&&row.sourceListId&&row.sourceListId!==source.listId)continue;
   if(row.purchaseExcluded===true||row.include===false)continue;
   const fields=['qty','requestedQty'].filter(field=>Object.hasOwn(row,field));
   if(!fields.length||fields.some(field=>optionalQuantity(row,field)>0))throw fail('El simulador conserva productos activos sin una preparación verificable.');
  }
 }
}
function stockChoices({listKey,list,sources,children}){
 const bySource=new Map();
 const uncertain=()=>fail('No se puede comprobar a qué material corresponde la elección de stock.');
 for(const source of sources){
  const child=source.listId===listKey?list:children[source.listId];
  const materials=materialRows(child);
  const products=new Set();
  for(const material of materials){
   if(material.esManoDeObra===true||optionalQuantity(material,'usarExistente')===0)continue;
   if(!key(material.productoKey))throw uncertain();
   products.add(material.productoKey);
  }
  bySource.set(source.listId,{source,child,products});
 }
 function collect(simulator,sourceId){
  const rows=simulator?.rows;
  if(rows===undefined)return;
  if(!Array.isArray(rows))throw uncertain();
  for(const row of rows){
   if(!plain(row))throw uncertain();
   const hasStock=Number(row.existing)>0||row.purchaseExcluded!==true&&row.method==='stock'&&Number(row.needed)>0;
   if(!hasStock)continue;
   const selected=bySource.get(sourceId??row.sourceListId);
   if(!selected||row.sourceListId&&row.sourceListId!==selected.source.listId)throw uncertain();
   const ref=String(row.sourceLine??String(row.key||'').split('|')[1]??'');
   const parts=ref.split(':');
   if(parts.length>2||parts.length===2&&parts[0]!==selected.source.listId||!/^(0|[1-9][0-9]*)$/.test(parts.at(-1)))throw uncertain();
   const matches=materialRows(selected.child).filter(item=>item.esManoDeObra!==true&&String(item.linea)===parts.at(-1));
   if(matches.length!==1)throw uncertain();
   const material=matches[0],product=row.productKey||row.code;
   if(!key(product)||material.productoKey!==product||row.code&&String(material.codigo)!==String(row.code))throw uncertain();
   selected.products.add(product);
  }
 }
 collect(list.simuladorParaguay,list.origen==='conjunta'?null:listKey);
 for(const [sourceId,{child}]of bySource)if(sourceId!==listKey)collect(child.simuladorParaguay,sourceId);
 return [...bySource.values()].map(({source,products})=>({source,products}));
}
function locked(row,child=false){return !plain(row)||!['preparacion','borrador'].includes(row.estado)||row.compraConfirmacion||row.stockExistenteReservado||row.recepcionPendiente||row.cancelacionPendiente||row.desagrupada||(!child&&row.compraConjuntaId)||references(row.ordenesIds)||row.aplicacionExteriorPendiente||row.cancelacionExteriorPendiente||row.cancelacionExteriorBloqueo||row.splitBase!==undefined&&row.splitBase!==null||row.splitManifest!==undefined&&row.splitManifest!==null;}
function auditAppend(original,event,operationId){if(original==null)return [clone(event)];if(Array.isArray(original))return original.concat([clone(event)]);if(!plain(original)||Object.hasOwn(original,'purchase_cancel_'+operationId))throw fail('El historial de cancelación requiere revisión.');return {...clone(original),['purchase_cancel_'+operationId]:clone(event)};}
function historicalUnit(item){if(item.comisionCostoHistoricoPendiente===true)throw fail('El costo histórico del material requiere revisión.');const stored=StoredCosts.unit({...item,qty:quantity(item)});if(stored!==null){if(!Number.isFinite(stored)||stored<0)throw fail();if(stored===0&&item.costoVersion!==1&&item.costoOrigen!=='correccion_manual_autorizada'&&item.costoUnitarioAntesPreparacion==null&&item.costoUnitarioPresupuestado==null)throw fail('No se tomó un costo sin confirmar como cero.');return stored;}const usd=Number(item.costoUnitarioUSD),rate=Number(item.cotizacionUsada);if(Number.isFinite(usd)&&usd>0&&Number.isFinite(rate)&&rate>0)return Money.rawProduct(usd,rate);throw fail('Falta un costo histórico confirmado; no se reemplazó por el catálogo actual.');}
function plan({listKey,list,children={},sales={},products={},providers={},inventory={},context={},actor,stamp}){
 if(!key(listKey)||!plain(list)||!plain(children)||!plain(sales)||!plain(products)||!plain(providers)||!plain(inventory)||!plain(context)||typeof actor!=='string'||!actor||actor.length>200||!Number.isSafeInteger(stamp)||stamp<=0||!key(context.operationId)||context.ordersComplete!==true||!plain(context.orders)||!Number.isSafeInteger(context.graphCoverageRevision)||context.graphCoverageRevision<0||context.legacyExchangeRate!=null)throw fail();
 const operationId=context.operationId,sources=list.origen==='conjunta'?list.sources:list.ventaFbKey?[{listId:listKey,ventaFbKey:list.ventaFbKey}]:[];
 if(!Array.isArray(sources)||sources.length>20||list.origen==='conjunta'&&sources.length<2||list.origen!=='conjunta'&&list.origen!=='stock_paraguay'&&!list.ventaFbKey||list.origen==='stock_paraguay'&&list.ventaFbKey||sources.some(s=>!key(s.listId)||!key(s.ventaFbKey))||new Set(sources.map(s=>s.listId)).size!==sources.length||new Set(sources.map(s=>s.ventaFbKey)).size!==sources.length)throw fail();
 if(list.exteriorCanceladoEn){if(list.cancelacionExteriorPendiente||list.estado!=='cancelada'||sources.some(s=>{const row=s.listId===listKey?list:children[s.listId];return !row||row.estado!=='cancelada'||!row.exteriorCanceladoEn;}))throw fail('La cancelación anterior requiere recuperar su misma operación.');return {records:[],preconditions:[],alreadyCancelled:true};}
 if(list.cancelacionExteriorPendiente)throw fail('Hay una cancelación histórica pendiente; recuperá esa operación sin crear otra.');
 if(locked(list)||list.preparacionExteriorEliminada)throw fail();
 if(list.simuladorParaguay!=null)require('./commercial-models/purchase-simulator-archive-shape.v1').validate(list.simuladorParaguay);
 const ids=new Set([listKey,...sources.map(s=>s.listId)]);if(Object.values(context.orders).some(order=>ids.has(order?.listaMaterialesId)))throw fail('La preparación tiene órdenes registradas. Resolvelas antes de cancelar.');
 const conditions=new Map(),records=[],nextList=clone(list),date=new Date(stamp).toISOString();
 function condition(path,value){if(value!==null&&value!==undefined&&typeof value==='object')throw fail('Un dato de cotización no tiene forma escalar verificable.');if(typeof value==='number'&&!Number.isFinite(value))throw fail();conditions.set(path,value==null?{path,present:false}:{path,present:true,value});}
 function fields(path,record,names){for(const name of names)condition(path+'/'+name,record?.[name]);}
 for(const {source,products}of stockChoices({listKey,list,sources,children})){
  const aliases=[...new Set([source.ventaFbKey,source.ventaFbKey.slice(0,120)])];
  const markers=['existente_plan_'+source.listId.slice(0,120)];
  if(source.listId!==listKey)markers.push('existente_plan_'+(listKey+'_'+source.listId.slice(0,120)).slice(0,120));
  for(const productKey of products){
   const stock=inventory[productKey];
   if(!Object.hasOwn(inventory,productKey)||stock!==null&&!plain(stock)||stock?.asignaciones!=null&&!plain(stock.asignaciones)||stock?.operaciones!=null&&!plain(stock.operaciones)||stock?.rendicionesOT!=null&&!plain(stock.rendicionesOT)||aliases.some(id=>Object.hasOwn(stock?.asignaciones||{},id))||markers.some(id=>Object.hasOwn(stock?.operaciones||{},id))||Object.keys(stock?.rendicionesOT||{}).length>0)throw fail('El material '+productKey+' conserva una reserva o rendición que necesita revisión.');
   const path='sisventas/inventario_operativo/'+productKey;
   for(const id of aliases)condition(path+'/asignaciones/'+id,null);
   for(const id of markers)condition(path+'/operaciones/'+id,null);
   condition(path+'/rendicionesOT',null);
  }
 }
 condition('sv_sale_delete_relations/v1/coverage/revision',context.graphCoverageRevision);
 const config=context.tipoCambioConfig||{};if(!plain(config)||context.preferences!==undefined&&!plain(context.preferences))throw fail();
 const exchangeFields=[...new Set(['oficial','blue','mep','dolarConversion',...(typeof config.dolarConversion==='string'?[config.dolarConversion]:[]),...Object.keys(config)])];if(exchangeFields.some(f=>!key(f)||!['oficial','blue','mep','dolarConversion'].includes(f)))throw fail('La configuración de cotización necesita revisión antes de cancelar la preparación.');fields('sisventas/config/tipoCambio',config,exchangeFields);condition('sisventas/config/preferencias/margenProductoDefault',context.preferences?.margenProductoDefault);
 const registry=Object.entries(providers).map(([id,row])=>{if(!key(id)||!plain(row)||row.fbKey!==undefined&&row.fbKey!==id)throw fail();return {...Object.fromEntries(MASTER.filter(f=>f!=='fbKey'&&Object.hasOwn(row,f)).map(f=>[f,clone(row[f])])),fbKey:id};});
 function productFor(material){if(material.productoKey){if(!key(material.productoKey)||!plain(products[material.productoKey]))throw fail('Falta el producto original de '+material.codigo+'.');return [material.productoKey,products[material.productoKey]];}const candidates=Object.entries(products).filter(([,p])=>String(p?.codigo||p?.cod||'')===String(material.codigo));if(candidates.length!==1||!key(candidates[0][0]))throw fail('La referencia de producto es ambigua: '+material.codigo+'.');return candidates[0];}
 function captureProduct(id,p){const path='sisventas/productos/'+id;fields(path,p,PRODUCT);if(p.proveedores!==undefined&&!Array.isArray(p.proveedores))throw fail('La grilla de proveedores requiere revisión.');if(!p.proveedores?.length)condition(path+'/proveedores',null);else p.proveedores.forEach((pv,index)=>{if(!plain(pv))throw fail();fields(path+'/proveedores/'+index,pv,PROVIDER);});}
 const event={fecha:date,usuario:actor,accion:'Preparación exterior eliminada; productos devueltos a proveedores locales',ts:stamp,operacionCompra:operationId};
 for(const source of sources){
  const beforeChild=source.listId===listKey?list:children[source.listId],beforeSale=sales[source.ventaFbKey];if(locked(beforeChild,true)||beforeChild.ventaFbKey!==source.ventaFbKey||source.listId!==listKey&&beforeChild.compraConjuntaId!==listKey||!plain(beforeSale)||beforeChild.preparacionExteriorEliminada)throw fail();
  const materials=materialRows(beforeChild),items=materialRows(beforeSale),selected=materials.filter(m=>m.esManoDeObra!==true&&m.incluir!==false);
  if(selected.length&&!Array.isArray(beforeSale.items))throw fail();
  if(!selected.length)verifyUnchangedCosts({list,child:beforeChild,sale:beforeSale,materials,items,source});
  if(beforeChild.simuladorParaguay!=null)require('./commercial-models/purchase-simulator-archive-shape.v1').validate(beforeChild.simuladorParaguay);
  const child=source.listId===listKey?nextList:clone(beforeChild),sale=clone(beforeSale),matched=new Set(),replacements=[];
  if(beforeSale.anulada||beforeSale.anulado||beforeSale.eliminado||beforeSale.listaMaterialesId&&beforeSale.listaMaterialesId!==source.listId||references(beforeSale.ordenesCompraIds)||references(beforeSale.recepcionesAplicadas))throw fail('La venta tiene vínculos, órdenes o recepciones que requieren revisión.');
  for(const material of (child.items||[]).filter(m=>m.esManoDeObra!==true&&m.incluir!==false)){
   const code=String(material.codigo||'');if(!code)throw fail();let index=Number(material.linea),item=Number.isInteger(index)?sale.items[index]:null;
   if(!item||String(item.cod||item.codigo||'')!==code){const candidates=sale.items.map((row,i)=>[row,i]).filter(([row])=>String(row.cod||row.codigo||'')===code);if(candidates.length!==1)throw fail('Revisá la línea '+code+' de la venta.');[item,index]=candidates[0];}
   if(matched.has(index))throw fail('Dos materiales apuntan al mismo renglón de venta.');matched.add(index);
   const q=quantity(item);if(q!==optionalQuantity(material,'cantidadNecesaria')||optionalQuantity(item,'cantidadCompraReal')>0||optionalQuantity(item,'costoRealCompraAcumulado')>0||optionalQuantity(material,'usarExistente')>q)throw fail('Cambió la cantidad, hay reservas o recepciones de '+code+'.');
   const [productKey,product]=productFor(material);const aliases=['productoKey','productoId','pid','fbKeyProducto','productoFbKey'].filter(f=>item[f]!==undefined).map(f=>String(item[f]));if(aliases.some(value=>value!==productKey))throw fail('La identidad técnica del producto cambió.');captureProduct(productKey,product);
   const preferences=context.preferences&&Object.hasOwn(context.preferences,'margenProductoDefault')?{margenProductoDefault:context.preferences.margenProductoDefault}:{};
   const quote=Quote.quoteLocal(product,registry,{tipoCambioConfig:config,preferences});if(!key(quote.providerKey)||!providers[quote.providerKey])throw fail();fields('sisventas/proveedores/'+quote.providerKey,providers[quote.providerKey],MASTER);
   if(item.costoUnitarioAntesPreparacion==null)item.costoUnitarioAntesPreparacion=historicalUnit(item);else if(!((typeof item.costoUnitarioAntesPreparacion==='number'||typeof item.costoUnitarioAntesPreparacion==='string'&&item.costoUnitarioAntesPreparacion.trim()!=='')&&Number.isFinite(Number(item.costoUnitarioAntesPreparacion))&&Number(item.costoUnitarioAntesPreparacion)>=0))throw fail('El snapshot histórico de costo requiere revisión.');
   Object.assign(item,{origenCompra:'Local',proveedorCompra:quote.provider,proveedorCompraKey:quote.providerKey,costoUnitarioCompra:quote.unitCostARS,costoTotalCompra:Money.product(quote.unitCostARS,q),precioAcordadoCompra:quote.unitCostARS,monedaCompra:'ARS',cotizacionCompra:1});delete item.costoUnitarioUSD;delete item.compraExteriorAplicada;
   Object.assign(material,{proveedor:quote.provider,proveedorKey:quote.providerKey,proveedorUrl:quote.url,costoUnitario:quote.unitCostARS,origenVentaItem:clone(item)});replacements.push({codigo:code,linea:index,proveedor:quote.provider,proveedorKey:quote.providerKey,costoUnitario:quote.unitCostARS,cotizacionFuente:quote.inputHash});
  }
  if(replacements.length){sale.costoTotal=Money.sum(sale.items.map(item=>Money.product(historicalUnit(item),quantity(item))));const net=Number(sale.subtotal)>0?Number(sale.subtotal):Math.max(0,Number(sale.total??sale.totalVenta??0)-(sale.conIva===false?0:Number(sale.iva||0)));if(!Number.isFinite(net))throw fail();sale.margenPct=net?(net-sale.costoTotal)/net*100:0;}
  sale.audit=auditAppend(sale.audit,{...event,productos:replacements},operationId);
  child.preparacionExteriorEliminada={simulador:clone(child.simuladorParaguay??null),fecha:stamp,usuario:actor};delete child.simuladorParaguay;delete child.compraConjuntaId;child.estado='cancelada';child.exteriorCanceladoEn=stamp;child.cancelacionExteriorAplicada=operationId;child.audit=auditAppend(child.audit,event,operationId);
  records.push({path:'sisventas/ventas/'+source.ventaFbKey,before:clone(beforeSale),after:sale});if(source.listId!==listKey)records.push({path:'sisventas/listas_materiales/'+source.listId,before:clone(beforeChild),after:child});
 }
 if(!sources.some(s=>s.listId===listKey)){nextList.preparacionExteriorEliminada={simulador:clone(nextList.simuladorParaguay??null),fecha:stamp,usuario:actor};delete nextList.simuladorParaguay;nextList.audit=auditAppend(nextList.audit,event,operationId);}
 nextList.estado='cancelada';nextList.exteriorCanceladoEn=stamp;nextList.cancelacionExteriorAplicada=operationId;records.push({path:'sisventas/listas_materiales/'+listKey,before:clone(list),after:nextList});
 return {purpose:'purchase-costs',records,preconditions:[...conditions.values()],alreadyCancelled:false};
}
module.exports=Object.freeze({plan,stockChoices});
