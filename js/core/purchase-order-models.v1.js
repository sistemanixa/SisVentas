/* Pure business factories; source digests are recorded beside this module. No IO or authorization grant. */
(function(root,factory){'use strict';const api=factory(root);if(typeof module==='object'&&module.exports)module.exports=api;else root.SVPurchaseOrderModels=api;})(typeof globalThis==='object'?globalThis:this,function(root){
'use strict';
function moneyFactory(){
  'use strict';

  function decimal(value) {
    const source = String(value);
    const match = /^(-?)(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(source);
    if (!match) throw Error('Importe decimal inválido.');
    const exponent = Number(match[4] || 0);
    if (Math.abs(exponent) > 24 || source.length > 80) throw Error('Importe fuera de rango.');
    const numerator = BigInt(match[2] + (match[3] || '')) * (match[1] ? -1n : 1n);
    const scale = (match[3] || '').length - exponent;
    return scale < 0 ? { n: numerator * 10n ** BigInt(-scale), d: 1n }
      : { n: numerator, d: 10n ** BigInt(scale) };
  }
  function simplify(value) {
    let left = value.n < 0n ? -value.n : value.n, right = value.d;
    while (right) { const remainder = left % right; left = right; right = remainder; }
    return left ? { n: value.n / left, d: value.d / left } : { n: 0n, d: 1n };
  }
  const multiply = (a, b) => simplify({ n: a.n * b.n, d: a.d * b.d });
  const add = (a, b) => simplify({ n: a.n * b.d + b.n * a.d, d: a.d * b.d });
  const divide = (a, b) => {
    if (b.n === 0n) throw Error('No se puede dividir por cero.');
    const sign = b.n < 0n ? -1n : 1n;
    return simplify({ n: a.n * b.d * sign, d: a.d * b.n * sign });
  };
  const numeric = value => Number(value.n) / Number(value.d);
  function cents(value) {
    const negative = value.n < 0n;
    const absolute = negative ? -value.n : value.n;
    const scaled = absolute * 100n;
    const closed = (scaled * 2n + value.d) / (value.d * 2n);
    const signed = negative ? -closed : closed;
    if (signed > BigInt(Number.MAX_SAFE_INTEGER) || signed < BigInt(Number.MIN_SAFE_INTEGER)) throw Error('Importe fuera de rango.');
    return Number(signed);
  }
  function isAmount(value) {
    try { const v=decimal(value); return v.n*100n%v.d===0n && Number.isSafeInteger(Number(v.n*100n/v.d)); } catch (_) { return false; }
  }
  const amount = value => cents(decimal(value)) / 100;
  const sum = values => cents(values.map(decimal).reduce(add, { n: 0n, d: 1n })) / 100;
  const product = (...values) => cents(values.map(decimal).reduce(multiply, { n: 1n, d: 1n })) / 100;
  const rawProduct = (...values) => numeric(values.map(decimal).reduce(multiply, { n: 1n, d: 1n }));
  const quantitySum = values => numeric(values.map(decimal).reduce(add, { n: 0n, d: 1n }));
  const quotient = (value, denominator) => cents(divide(decimal(value), decimal(denominator))) / 100;
  const percentage = (value, percent) => cents(divide(multiply(decimal(value), decimal(percent)), decimal(100))) / 100;

  function ratio(numerators,denominators) { return cents(denominators.map(decimal).reduce(divide,numerators.map(decimal).reduce(multiply,{n:1n,d:1n})))/100; }
  function line(quantity, price, percent = 0) {
    const discount = decimal(percent);
    if (discount.n < 0n || discount.n > 100n * discount.d) throw Error('Descuento inválido.');
    return cents(multiply(multiply(decimal(quantity), decimal(price)), {
      n: 100n * discount.d - discount.n, d: 100n * discount.d
    }));
  }
  function discount(centsValue, percent = 0) {
    const rate = decimal(percent);
    if (!Number.isSafeInteger(centsValue) || rate.n < 0n || rate.n > 100n * rate.d) throw Error('Subtotal inválido.');
    return cents({ n: BigInt(centsValue) * (100n * rate.d - rate.n), d: 10000n * rate.d });
  }
  function vat(centsValue) {
    if (!Number.isSafeInteger(centsValue)) throw Error('Subtotal inválido.');
    return cents({ n: BigInt(centsValue) * 21n, d: 10000n });
  }
  function allocate(total, weights) {
    const totalCents = cents(decimal(total));
    const sign = totalCents < 0 ? -1 : 1;
    const absolute = BigInt(Math.abs(totalCents));
    const values = weights.map(decimal);
    if (values.some(value => value.n < 0n)) throw Error('Proporción inválida.');
    const sumWeights = values.reduce(add, { n: 0n, d: 1n });
    if (sumWeights.n === 0n) {
      if (absolute !== 0n) throw Error('Faltan proporciones para distribuir el importe.');
      return weights.map(() => 0);
    }
    const portions = values.map((value, index) => {
      const part = divide(multiply({ n: absolute, d: 1n }, value), sumWeights);
      return { index, cents: part.n / part.d, remainder: part.n % part.d, denominator: part.d };
    });
    let remaining = absolute - portions.reduce((sum, value) => sum + value.cents, 0n);
    const priority = portions.slice().sort((a, b) => {
      const difference = b.remainder * a.denominator - a.remainder * b.denominator;
      return difference < 0n ? -1 : difference > 0n ? 1 : a.index - b.index;
    });
    for (const part of priority) { if (remaining === 0n) break; part.cents++; remaining--; }
    return portions.map(value => sign * Number(value.cents) / 100);
  }
  return Object.freeze({ decimal, cents, line, discount, vat, amount, sum, product, rawProduct, quantitySum, quotient, percentage, allocate, isAmount, ratio });

}

function costFactory(){
 'use strict';
 const amount=(...values)=>{for(const value of values)if(value!==null&&value!==undefined&&value!==''){const n=Number(value);if(!Number.isFinite(n)||n<0)throw Error('Hay un costo inválido en el material.');return n;}return 0;};
 const quantity=item=>{const value=Number(item.qty??item.cantidad??item.cant);if(!Number.isFinite(value)||value<=0)throw Error('Cambió la cantidad del material en la venta.');return value;};
 const original=item=>amount(item.costoUnitarioAntesPreparacion,item.costoCompraAnterior,item.costoUnitarioPresupuestado,item.costoUnitarioCompra,item.costoUnitario,item.costoCompra,item.costoTotalCompra==null?null:Number(item.costoTotalCompra)/quantity(item));
 function resolve(items,orderItem){
  const code=String(orderItem.codigo||'').trim().toUpperCase(),matches=item=>!!item&&(orderItem.productoKey&&[item.productoKey,item.productoId,item.pid,item.fbKeyProducto].some(key=>String(key||'')===String(orderItem.productoKey))||code&&String(item.cod||item.codigo||'').trim().toUpperCase()===code);
  if(orderItem.sourceLine!=null){
   const text=String(orderItem.sourceLine).split(':').at(-1),index=/^\d+$/.test(text)?Number(text):-1,item=items[index];
   if(!matches(item)||orderItem.sourceSaleQty!=null&&quantity(item)!==Number(orderItem.sourceSaleQty)||orderItem.sourceOriginalUnit!=null&&Math.abs(original(item)-Number(orderItem.sourceOriginalUnit))>0.000001)throw Error('Cambió el renglón de '+code+' en la venta. Revisá la recepción pendiente.');
   return index;
  }
  const indices=items.map((item,index)=>matches(item)?index:-1).filter(index=>index>=0);
  if(indices.length>1)throw Error('Hay varios renglones de '+code+' en la venta. Revisá cuál corresponde antes de confirmar la recepción.');
  if(!indices.length)throw Error('El material '+(code||orderItem.productoKey||'')+' ya no está en la venta. Revisá la recepción pendiente.');
  return indices[0];
 }
 function apply(item,orderItem,movement,costOfItem){
  const next=JSON.parse(JSON.stringify(item)),qty=quantity(item),plan=item.preparacionCompra;
  const stock=plan?Number(plan.cantidadStock):0,purchased=plan?Number(plan.cantidadComprar):qty;
  if(!Number.isFinite(stock)||stock<0||!Number.isFinite(purchased)||purchased<0||Math.abs(stock+purchased-qty)>0.000001)throw Error('Cambió la preparación de materiales. Revisá la compra.');
  const originalUnit=item.costoUnitarioAntesPreparacion==null?amount(item.costoUnitarioPresupuestado,costOfItem?Number(costOfItem(item))/qty:null,original(item)):Number(item.costoUnitarioAntesPreparacion);
  const budget=plan?amount(plan.costoCompraUnitario):amount(item.costoUnitarioPresupuestado,item.costoUnitarioCompra,item.costoUnitario,item.costoCompra,orderItem.costoUnitarioPresupuestado,orderItem.costoUnitario);
  const stockUnit=plan?amount(plan.costoStockUnitario):originalUnit,priorQty=amount(item.cantidadCompraReal),priorTotal=amount(item.costoRealCompraAcumulado),accepted=Number(movement.qty),realUnit=Number(movement.costoUnitarioReal);
  if(!Number.isFinite(accepted)||accepted<=0||!Number.isFinite(realUnit)||realUnit<0||priorQty+accepted>purchased+0.000001)throw Error('La recepción supera la cantidad pendiente de la venta.');
  const realQty=priorQty+accepted,realTotal=priorTotal+accepted*realUnit,plannedTotal=stock*stockUnit+purchased*budget,effectiveTotal=stock*stockUnit+realTotal+Math.max(0,purchased-realQty)*budget;
  Object.assign(next,{costoUnitarioAntesPreparacion:originalUnit,costoUnitarioPresupuestado:plannedTotal/qty,costoTotalPresupuestado:plannedTotal,cantidadCompraReal:realQty,costoRealCompraAcumulado:realTotal,costoTotalCompra:Math.round(effectiveTotal*100)/100,costoUnitarioCompra:Math.round(effectiveTotal/qty*100)/100,ultimoCostoCompraReal:realUnit,proveedorCompraReal:movement.proveedor,proveedorCompraRealKey:movement.proveedorKey});
  return next;
 }
 return Object.freeze({resolve,apply,amount,quantity,original});

}

function stockFactory(Money){
'use strict';
const legacy=Object.freeze(['reservado','asignaciones','consumido','rendicionesOT','confirmacionesOT','regularizacionesOT','cancelacionesOT','correccionesOT']);
const fail=()=>Object.assign(Error('Este inventario requiere la conversión validada al circuito único antes de operar.'),{code:'SV_STOCK_CLEAN_REVIEW',statusCode:409});
function clean(value,{allowMissing=false}={}){if(value===null&&allowMissing)return{general:0,enCompra:0,stockFlowRevision:0};if(!value||typeof value!=='object'||Array.isArray(value)||legacy.some(k=>Object.hasOwn(value,k))||typeof value.general!=='number'||!Number.isFinite(value.general)||value.general<0||!Number.isSafeInteger(value.stockFlowRevision)||value.stockFlowRevision<0||value.enCompra!==undefined&&(typeof value.enCompra!=='number'||!Number.isFinite(value.enCompra)||value.enCompra<0))throw fail();return value;}
function receive(value,quantity){clean(value);if(typeof quantity!=='number'||!Number.isFinite(quantity)||quantity<=0||value.stockFlowRevision>=Number.MAX_SAFE_INTEGER)throw fail();const next=Money.quantitySum([value.general,quantity]);if(!(next>value.general))throw fail();return{general:next,stockFlowRevision:value.stockFlowRevision+1};}
return Object.freeze({clean,receive,legacy});

}

function catalogFactory(){
'use strict';
// Canonical ProductProviderReadModel.isLabor classification, kept in parity tests.
const normalized=value=>String(value??'').trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es-AR');
function isLabor(product){
 product=product||{};
 const explicit=product.esManoDeObra===true||product.esManoDeObra===1||normalized(product.esManoDeObra)==='true'||product.esManoObra===true||product.esManoObra===1||normalized(product.esManoObra)==='true';
 if(explicit)return true;
 const category=normalized(product.categoria||product.catId||product.tipoProducto),name=normalized(product.nombre||product.descripcion);
 return category.includes('mano de obra')||/^mano de obra\b/.test(name);
}
return Object.freeze({...(Object.freeze({isLabor})),create:catalogFactory});

}

function identityFactory(sourceDigest){
'use strict';



const key = value => typeof value === 'string' && /^[-A-Za-z0-9_]{1,160}$/.test(value)
  && !['__proto__', 'constructor', 'prototype'].includes(value);
const hash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const number = value => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const oldProductKey = row => row?.productoKey || row?.codigo;
const oldQuantity = row => row?.cantidadOrdenada ?? row?.cantidad;
const fail = () => Object.assign(Error('Cambió la identidad de un material. Volvé a abrir la orden para editarla.'),
  {code:'SV_PURCHASE_MANUAL_ROW_IDENTITY', statusCode:409});

function resolve(order, items) {
  if (!Array.isArray(items) || !items.length || items.length > 100 || order && !Array.isArray(order.items)) throw fail();
  const previous = order?.items || [];
  const originalKeys = previous.map(oldProductKey);
  if (originalKeys.some(product => !key(product))) throw fail();
  const known = new Set(originalKeys);
  const explicit = item => item && ['sourceIndex', 'sourceHash', 'newRow'].some(field => Object.hasOwn(item, field));
  const positional = !!order && !items.some(explicit);
  if (positional && (items.length !== previous.length || known.size !== previous.length ||
    items.some((item, index) => item?.productKey !== originalKeys[index]))) throw fail();

  const used = new Set();
  return items.map((item, index) => {
    if (!item || !key(item.productKey) || !number(item.quantity) || item.quantity <= 0 || !number(item.unitCost)) throw fail();
    const indexed = Object.hasOwn(item,'sourceIndex') || Object.hasOwn(item,'sourceHash');
    const newIntent = Object.hasOwn(item,'newRow');
    if (newIntent && (item.newRow !== true || indexed || !order)) throw fail();
    let sourceIndex, original;
    if (indexed) {
      sourceIndex = item.sourceIndex;
      if (!order || !Number.isInteger(sourceIndex) || sourceIndex < 0 || sourceIndex >= previous.length ||
        used.has(sourceIndex) || !hash(item.sourceHash) || originalKeys[sourceIndex] !== item.productKey ||
        sourceDigest(previous[sourceIndex]) !== item.sourceHash) throw fail();
      used.add(sourceIndex);
      original = previous[sourceIndex];
    } else if (positional) {
      sourceIndex = index;
      original = previous[index];
    } else if (known.has(item.productKey) && !newIntent) {
      throw fail();
    }
    const previousQuantity = oldQuantity(original);
    if (original && !number(previousQuantity)) throw fail();
    if (order && order.origen !== 'manual' && (items.length !== previous.length ||
      sourceIndex !== index || item.quantity !== previousQuantity)) throw fail();
    return {input:item, previous:original, requiresCatalog:!original || item.quantity > previousQuantity};
  });
}

return Object.freeze({...(Object.freeze({resolve})),create:identityFactory});

}

function manualFactory(Money,Stock,Catalog,RowIdentity,hash){
'use strict';


const key=v=>typeof v==='string'&&/^[-A-Za-z0-9_]{1,160}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v);
const number=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
const fail=()=>Object.assign(Error('La orden, sus materiales o el stock pendiente requieren revisión.'),{code:'SV_PURCHASE_MANUAL_REVIEW',statusCode:409});
const newKey=operationId=>'manual_'+hash(operationId).slice(0,32);
function plan({operationId,orderKey,order=null,orderNumber,providerKey,provider,items,products,inventory,stamp,date,actor,actorName=actor}){
 const retainedProvider=order?.proveedorKey===providerKey,providerSnapshot=retainedProvider?{nombre:order.proveedor}:provider;
 if(!key(operationId)||!key(orderKey)||!key(actor)||!key(providerKey)||!providerSnapshot||!retainedProvider&&providerSnapshot.activo===false||typeof providerSnapshot.nombre!=='string'||!providerSnapshot.nombre.trim()||!Number.isSafeInteger(stamp)||stamp<=0||typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Array.isArray(items)||!items.length||items.length>100)throw fail();
 if(order&&(order.recepcionPendiente||order.cancelacionPendiente||order.generacionPendiente||order.anulada||!['borrador','enviada'].includes(order.estado)||!Array.isArray(order.items)||order.items.some(item=>Number(item.cantidadRecibida)>0)))throw fail();
 if(!order&&(orderKey!==newKey(operationId)||typeof orderNumber!=='string'||!/^OC-[0-9]{4,12}$/.test(orderNumber)))throw fail();
 const oldQty=new Map(),newQty=new Map(),stocks={};
 for(const row of order?.items||[]){const product=row.productoKey||row.codigo,quantity=row.cantidadOrdenada??row.cantidad;if(!key(product)||!number(quantity))throw fail();oldQty.set(product,Money.quantitySum([oldQty.get(product)||0,quantity]));}
 const nextItems=RowIdentity.resolve(order,items).map(({input,previous,requiresCatalog})=>{
  const product=products?.[input.productKey];
  if(requiresCatalog&&(!product||product.activo===false||Catalog.isLabor(product)||typeof product.codigo!=='string'||!product.codigo||typeof product.nombre!=='string'))throw fail();
  newQty.set(input.productKey,Money.quantitySum([newQty.get(input.productKey)||0,input.quantity]));
  if(previous){
   const next=structuredClone(previous);
   const previousQuantity=previous.cantidadOrdenada??previous.cantidad;
   const previousCost=typeof previous.costoUnitario==='string'&&previous.costoUnitario.trim() ? Number(previous.costoUnitario) : previous.costoUnitario;
   if(input.quantity===previousQuantity&&input.unitCost===previousCost)return next;
   const quantityField=Object.hasOwn(previous,'cantidadOrdenada')?'cantidadOrdenada':'cantidad';
   if(input.quantity!==previousQuantity)next[quantityField]=input.quantity;
   if(input.unitCost!==previousCost)next.costoUnitario=input.unitCost;
   next.subtotal=Money.product(input.quantity,input.unitCost);
   return next;
  }
  return{productoKey:input.productKey,codigo:product.codigo,descripcion:product.nombre,unidad:'Unidad',cantidadOrdenada:input.quantity,cantidadRecibida:0,costoUnitario:input.unitCost,subtotal:Money.product(input.quantity,input.unitCost)};
 });
 for(const product of new Set([...oldQty.keys(),...newQty.keys()])){
  const delta=Money.quantitySum([newQty.get(product)||0,-(oldQty.get(product)||0)]);if(!delta)continue;
  if(!Object.hasOwn(inventory||{},product))throw fail();const original=inventory[product],before=Stock.clean(original,{allowMissing:true});if(!before||!number(before.enCompra??0)||before.operaciones?.[operationId]||Money.quantitySum([before.enCompra??0,delta])<0)throw fail();
  const after=structuredClone(before);after.enCompra=Money.quantitySum([before.enCompra,delta]);after.operaciones={...after.operaciones,[operationId]:stamp};stocks[product]=after;
 }
 const total=Money.sum(nextItems.map((item,index)=>item.subtotal??Money.product(items[index].quantity,items[index].unitCost)));
 const next=order?structuredClone(order):{numero:orderNumber,origen:'manual',estado:'borrador',moneda:'ARS',recepciones:[],ts:stamp,usuario:String(actorName),creadoPorUid:actor};
 Object.assign(next,{proveedor:providerSnapshot.nombre,proveedorKey:providerKey,fecha:date,items:nextItems,total,monto:total,descripcion:nextItems.length+' materiales',actualizadoEn:stamp,actualizadoPor:String(actorName)});
 return{order:next,inventory:stocks};
}
return Object.freeze({...(Object.freeze({plan,newKey})),create:manualFactory});

}

function statusFactory(Money,Stock){
'use strict';

const fail=()=>Object.assign(Error('La orden o sus cantidades pendientes requieren revisión.'),{code:'SV_PURCHASE_STATUS_REVIEW',statusCode:409});
const key=v=>typeof v==='string'&&/^[-A-Za-z0-9_]{1,160}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v);
const number=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
function plan({operationId,orderKey,order,inventory={},status,stamp,actor}){
 if(!key(operationId)||!key(orderKey)||!key(actor)||!Number.isSafeInteger(stamp)||stamp<=0||!order||!Array.isArray(order.items)||!['enviada','cancelada'].includes(status)||order.generacionPendiente||order.recepcionPendiente||order.anulada||order.estado==='recibida'||order.estado==='cancelada'&&!order.cancelacionPendiente||status==='enviada'&&order.estado!=='borrador')throw fail();
 const next=structuredClone(order),stocks={},grouped=new Map();
 if(status==='cancelada'){
  for(const item of order.items){const product=item.productoKey||item.codigo,ordered=item.cantidadOrdenada??item.cantidad,received=item.cantidadRecibida??0;if(!key(product)||!number(ordered)||!number(received)||received>ordered)throw fail();grouped.set(product,Money.quantitySum([grouped.get(product)||0,ordered,-received]));}
  for(const [product,quantity]of grouped){
   if(!quantity)continue;const before=Stock.clean(inventory[product]),legacy='cancel_'+orderKey;if(!before||!number(before.enCompra)||before.operaciones?.[operationId])throw fail();
   if(before.operaciones?.[legacy]){if(order.cancelacionPendiente!==true)throw fail();continue;}
   if(before.enCompra<quantity)throw fail();
   const after=structuredClone(before);after.enCompra=Money.quantitySum([before.enCompra,-quantity]);after.operaciones={...after.operaciones,[legacy]:stamp,[operationId]:stamp};stocks[product]=after;
  }
 }
 next.estado=status;next.actualizadoEn=stamp;next.actualizadoPor=actor;delete next.cancelacionPendiente;
 return{order:next,inventory:stocks};
}
return Object.freeze({...(Object.freeze({plan})),create:statusFactory});

}

function receiptFactory(Costs,Money,Stock){
'use strict';
function same(a,b){if(Object.is(a,b))return true;if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;const x=Object.keys(a).sort(),y=Object.keys(b).sort();return x.length===y.length&&x.every((k,i)=>k===y[i]&&same(a[k],b[k]));}
const fail=()=>Object.assign(new Error('La recepción cambió o requiere revisar sus cantidades y destino.'),{code:'SV_PURCHASE_RECEIPT_REVIEW',statusCode:409});
const key=v=>typeof v==='string'&&/^[-A-Za-z0-9_]{1,160}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v);
const nonnegative=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
function plan({operationId,orderKey,order,sale,inventory,lines,stamp,actor}){
  if(!key(operationId)||!key(orderKey)||!key(actor)||!Number.isSafeInteger(stamp)||stamp<=0||!order||!Array.isArray(order.items)||!Array.isArray(lines)||!lines.length||lines.length>100||order.generacionPendiente||order.cancelacionPendiente||order.recepcionPendiente||['cancelada','recibida'].includes(order.estado))throw fail();
  // A receipt is an all-record operation. Mixed prior markers are not a replay.
  if((order.recepciones||[]).some(r=>r.id===operationId))throw fail();
  const linked=!!order.ventaFbKey;
  // Reject conflicting originals before deriving inventory, sale or receipt evidence.
  if(order.anulada||order.anulacionRecepcion||(order.fbKey!=null&&order.fbKey!==orderKey)||
     (order.ventaKey!=null&&order.ventaKey!==order.ventaFbKey)||(order.ventaId&&!linked))throw fail();
  if(linked){
    if(!key(order.ventaFbKey)||!sale||!Array.isArray(sale.items)||sale.eliminado||sale.anulada||sale.anulado||
       sale.compraEstado==='cerrada'||sale.estadoPago==='anulada'||(sale.fbKey!=null&&sale.fbKey!==order.ventaFbKey)||
       (order.ventaId!=null&&sale.id!=null&&order.ventaId!==sale.id))throw fail();
    const refs=sale.ordenesCompraIds;
    if(refs!=null&&(!Array.isArray(refs)||!refs.includes(orderKey)||new Set(refs).size!==refs.length||!refs.every(key)))throw fail();
  }
  const nextOrder=structuredClone(order),nextSale=linked?structuredClone(sale):null,stocks={},used=new Set(),saleRows=new Set();
  const grouped=new Map();
  for(const line of lines){
    if(!Number.isSafeInteger(line.index)||line.index<0||used.has(line.index)||!nonnegative(line.quantity)||line.quantity===0||!nonnegative(line.unitCost)||!key(line.providerKey)||typeof line.provider!=='string'||!line.provider.trim())throw fail();
    used.add(line.index);
    const before=order.items[line.index],item=nextOrder.items[line.index];
    if(!before||!same(before,line.expectedItem))throw fail();
    const ordered=before.cantidadOrdenada??before.cantidad,received=before.cantidadRecibida??0;
    if(!nonnegative(ordered)||!nonnegative(received)||Money.quantitySum([received,line.quantity])>ordered)throw fail();
    const product=before.productoKey||before.codigo;if(!key(product))throw fail();
    const group=grouped.get(product)||{quantity:0,cost:0};
    group.quantity=Money.quantitySum([group.quantity,line.quantity]);group.cost=Money.sum([group.cost,Money.product(line.quantity,line.unitCost)]);grouped.set(product,group);
    const previousQty=before.cantidadCostoReal??received,previousCost=before.costoRealAcumulado??0;
    if(!nonnegative(previousQty)||!nonnegative(previousCost))throw fail();
    Object.assign(item,{costoUnitarioPresupuestado:before.costoUnitarioPresupuestado??before.costoUnitario,cantidadRecibida:Money.quantitySum([received,line.quantity]),cantidadCostoReal:Money.quantitySum([previousQty,line.quantity]),costoRealAcumulado:Money.sum([previousCost,Money.product(line.quantity,line.unitCost)]),ultimoCostoReal:line.unitCost,proveedorFinal:line.provider,proveedorFinalKey:line.providerKey});
    item.costoUnitarioReal=item.costoRealAcumulado/item.cantidadCostoReal;
    if(linked){
      const index=Costs.resolve(nextSale.items,before);if(saleRows.has(index))throw fail();saleRows.add(index);
      nextSale.items[index]=Costs.apply(nextSale.items[index],before,{qty:line.quantity,costoUnitarioReal:line.unitCost,proveedor:line.provider,proveedorKey:line.providerKey},i=>i.costoTotalCompra??Money.product(Costs.original(i),Costs.quantity(i)));
    }
  }
  for(const [product,group] of grouped){
    const original=Stock.clean(inventory?.[product]);if(!original||!nonnegative(original.enCompra)||original.enCompra<group.quantity||original.operaciones?.[operationId])throw fail();
    const next=structuredClone(original);next.enCompra=Money.quantitySum([next.enCompra,-group.quantity]);
    // Every physically received unit enters the same available balance.
    // Sale linkage still drives the unchanged cost reconciliation below.
    Object.assign(next,Stock.receive(next,group.quantity));
    next.costoReferenciaStock={unit:group.cost/group.quantity,order:orderKey,number:order.numero||'',stamp,receipt:operationId,basis:'costo_final_con_gastos'};
    next.operaciones={...next.operaciones,[operationId]:stamp};stocks[product]=next;
  }
  const complete=nextOrder.items.every(item=>item.cantidadRecibida>=(item.cantidadOrdenada??item.cantidad));
  nextOrder.estado=complete?'recibida':'recepcion_parcial';nextOrder.recibidoEn=stamp;
  const receivedRows=nextOrder.items.filter(item=>Number(item.cantidadRecibida)>0);
  if(receivedRows.some(item=>!nonnegative(item.costoRealAcumulado)||!nonnegative(item.costoUnitarioPresupuestado??item.costoUnitario)))throw fail();
  nextOrder.totalRealRecibido=Money.sum(receivedRows.map(item=>item.costoRealAcumulado));nextOrder.totalPresupuestadoRecibido=Money.sum(receivedRows.map(item=>Money.product(item.cantidadRecibida,item.costoUnitarioPresupuestado??item.costoUnitario)));nextOrder.diferenciaCompra=Money.sum([nextOrder.totalPresupuestadoRecibido,-nextOrder.totalRealRecibido]);nextOrder.proveedorFinalResumen=[...new Set(receivedRows.map(item=>item.proveedorFinal||nextOrder.proveedor).filter(Boolean))].join(' · ');
  nextOrder.recepciones=[...(order.recepciones||[]),{id:operationId,ts:stamp,usuario:actor,items:lines.map(l=>({index:l.index,cantidad:l.quantity,costoUnitarioReal:l.unitCost,proveedor:l.provider,proveedorKey:l.providerKey}))}];
  if(nextSale){
    if(nextSale.recepcionesAplicadas?.[operationId])throw fail();
    nextSale.recepcionesAplicadas={...nextSale.recepcionesAplicadas,[operationId]:stamp};
    nextSale.costoTotal=Money.sum(nextSale.items.map(item=>item.costoTotalCompra??Money.product(Costs.original(item),Costs.quantity(item))));
    const base=Number(nextSale.subtotal)>0?Number(nextSale.subtotal):Math.max(0,Number(nextSale.total??nextSale.totalVenta??0)-(nextSale.conIva===false?0:Number(nextSale.iva||0)));if(!Number.isFinite(base))throw fail();nextSale.margenPct=base>0?(base-nextSale.costoTotal)/base*100:0;nextSale.conciliacionCompraActualizadaEn=stamp;nextSale.conciliacionCompraActualizadaPor=actor;
    nextSale.compraEstado=complete?'recibida_parcial_o_total':'recepcion_parcial';
  }
  return {order:nextOrder,sale:nextSale,inventory:stocks,complete};
}
return Object.freeze({plan,create:receiptFactory});


}

function reconcileFactory(Money,Receipt){
'use strict';

const fail=()=>Object.assign(Error('Los costos recibidos necesitan revisión antes de conciliarlos.'),{code:'SV_PURCHASE_RECONCILE_REVIEW',statusCode:409});
const key=v=>typeof v==='string'&&/^[-A-Za-z0-9_]{1,160}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v);
const amount=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
function plan({operationId,orderKey,order,sale,inventory={},changes,stamp,actor}){
 if(!key(operationId)||!key(orderKey)||!key(actor)||!Number.isSafeInteger(stamp)||stamp<=0||!order||!Array.isArray(order.items)||!['recibida','recepcion_parcial'].includes(order.estado)||order.recepcionPendiente||order.cancelacionPendiente||order.generacionPendiente||!Array.isArray(changes)||!changes.length||changes.length>100||order.ventaId&&!order.ventaFbKey||order.ventaFbKey&&(!sale||!Array.isArray(sale.items)||sale.anulado||sale.anulada||sale.eliminado))throw fail();
 const next=structuredClone(order),nextSale=order.ventaFbKey?structuredClone(sale):null,used=new Set(),saleRows=new Set(),stocks={};
 for(const change of changes){
  if(!Number.isSafeInteger(change.index)||change.index<0||used.has(change.index)||!amount(change.unitCost)||!key(change.providerKey)||typeof change.provider!=='string'||!change.provider.trim())throw fail();used.add(change.index);
  const original=order.items[change.index],row=next.items[change.index],received=original?.cantidadRecibida,previous=original?.costoRealAcumulado;
  if(!amount(received)||received<=0||!amount(previous)||original.cantidadCostoReal!==received)throw fail();
  const total=Money.product(received,change.unitCost),delta=Money.sum([total,-previous]);
  Object.assign(row,{costoRealAcumulado:total,ultimoCostoReal:change.unitCost,costoUnitarioReal:change.unitCost,proveedorFinal:change.provider,proveedorFinalKey:change.providerKey});
  if(nextSale){
   const index=Receipt.resolve(nextSale.items,original);if(saleRows.has(index))throw fail();saleRows.add(index);
   const item=nextSale.items[index],quantity=Receipt.quantity(item);
   if(!amount(item.cantidadCompraReal)||item.cantidadCompraReal<received||!amount(item.costoRealCompraAcumulado)||item.costoRealCompraAcumulado<previous||!amount(item.costoTotalCompra))throw fail();
   const actual=Money.sum([item.costoRealCompraAcumulado,delta]),effective=Money.sum([item.costoTotalCompra,delta]);if(actual<0||effective<0)throw fail();
   Object.assign(item,{costoRealCompraAcumulado:actual,costoTotalCompra:effective,costoUnitarioCompra:effective/quantity,ultimoCostoCompraReal:change.unitCost,proveedorCompraReal:change.provider,proveedorCompraRealKey:change.providerKey});
  }
 }
 const receivedRows=next.items.filter(item=>Number(item.cantidadRecibida)>0);
 if(receivedRows.some(item=>!amount(item.costoRealAcumulado)||!amount(item.costoUnitarioPresupuestado??item.costoUnitario)))throw fail();
 next.totalRealRecibido=Money.sum(receivedRows.map(item=>item.costoRealAcumulado));next.totalPresupuestadoRecibido=Money.sum(receivedRows.map(item=>Money.product(item.cantidadRecibida,item.costoUnitarioPresupuestado??item.costoUnitario)));next.diferenciaCompra=Money.sum([next.totalPresupuestadoRecibido,-next.totalRealRecibido]);next.conciliadoEn=stamp;next.conciliadoPor=actor;
 next.proveedorFinalResumen=[...new Set(receivedRows.map(item=>item.proveedorFinal||next.proveedor).filter(Boolean))].join(' · ');next.proveedoresFinales=[...new Set(receivedRows.map(item=>item.proveedorFinalKey||next.proveedorKey).filter(Boolean))];
 if(nextSale){nextSale.costoTotal=Money.sum(nextSale.items.map(item=>{if(!amount(item.costoTotalCompra))throw fail();return item.costoTotalCompra;}));const base=Number(nextSale.subtotal)>0?Number(nextSale.subtotal):Math.max(0,Number(nextSale.total??nextSale.totalVenta??0)-(nextSale.conIva===false?0:Number(nextSale.iva||0)));if(!Number.isFinite(base))throw fail();nextSale.margenPct=base>0?(base-nextSale.costoTotal)/base*100:0;nextSale.conciliacionCompraActualizadaEn=stamp;nextSale.conciliacionCompraActualizadaPor=actor;}
 else{
  const grouped=new Map();for(const item of receivedRows){const product=item.productoKey||item.codigo;if(!key(product))throw fail();const group=grouped.get(product)||{quantity:0,cost:0};group.quantity=Money.quantitySum([group.quantity,item.cantidadRecibida]);group.cost=Money.sum([group.cost,item.costoRealAcumulado]);grouped.set(product,group);}
  for(const [product,group]of grouped){const original=inventory[product];if(!original)throw fail();if(original.costoReferenciaStock?.order===orderKey){const after=structuredClone(original);after.costoReferenciaStock={...after.costoReferenciaStock,unit:group.cost/group.quantity,stamp,basis:'costo_final_con_gastos'};stocks[product]=after;}}
 }
 return{order:next,sale:nextSale,inventory:stocks};
}
return Object.freeze({...(Object.freeze({plan})),create:reconcileFactory});

}

function deleteFactory(Costs,Stock,Money){
'use strict';

const fail=message=>Object.assign(Error(message),{code:'SV_PURCHASE_DELETE_BLOCKED'});
const copy=value=>structuredClone(value);
const inventoryKey=value=>{const result=String(value||'sin_referencia').replace(/[.#$\[\]\/]/g,'_').replace(/[^a-zA-Z0-9_-]/g,'_').slice(0,120);if(['__proto__','constructor','prototype'].includes(result))throw fail('Clave de inventario inválida.');return result;};
const key=value=>{if(typeof value!=='string'||!value||/[.#$\[\]\/\x00-\x1f]/.test(value))throw fail('Referencia inválida.');return value;};
const number=value=>{if(value==null||value===''||!Number.isFinite(Number(value))||Number(value)<0)throw fail('Falta una cantidad o costo original válido.');return Number(value);};
function prepareOrderDeletion({order,inventoryByKey,sale,list,preserveOrder=false}){
 if(!order||order._svListSummary||order._svPagedSummary)throw fail('Hace falta la orden original completa.');
 const orderKey=key(order.fbKey);if(orderKey.startsWith('plan_')&&!preserveOrder||order.recepcionPendiente||order.cancelacionPendiente||order.generacionPendiente)throw fail('Completá la recepción pendiente o cancelá la orden; conserva su trazabilidad.');
 if(!preserveOrder&&Object.hasOwn(order,'recuperacionesCompra'))
  throw Object.assign(Error('Esta orden conserva historial de recuperación y no se puede eliminar. Anulala si corresponde.'),{code:'SV_PURCHASE_DELETE_RECOVERY_HISTORY',statusCode:409});
 if(!Array.isArray(order.items))throw fail('Los materiales requieren revisión.');
 const patch={},preconditions={};const write=(path,before,after)=>{preconditions[path]=copy(before);patch[path]=copy(after);};
 const refs=(record,field)=>{const raw=record[field];if(!Array.isArray(raw)||raw.some(value=>typeof value!=='string'))throw fail('Los vínculos de compra requieren revisión.');return raw;};
 if(order.ventaId&&!order.ventaFbKey)throw fail('Falta resolver la referencia técnica de la venta.');
 let nextSale;if(order.ventaFbKey){key(order.ventaFbKey);if(!sale)throw fail('Falta la venta original.');nextSale=copy(sale);const remaining=refs(sale,'ordenesCompraIds').filter(id=>id!==orderKey);if(!sale.ordenesCompraIds.includes(orderKey))throw fail('La venta ya no referencia esta orden.');nextSale.ordenesCompraIds=remaining;if(!remaining.length)nextSale.compraEstado='preparacion';}
 if(order.listaMaterialesId){key(order.listaMaterialesId);if(!list)throw fail('Falta la lista original.');const next=copy(list);next.ordenesIds=refs(list,'ordenesIds').filter(id=>id!==orderKey);if(!list.ordenesIds.includes(orderKey))throw fail('La lista ya no referencia esta orden.');if(!next.ordenesIds.length)next.estado='preparacion';write('sisventas/listas_materiales/'+order.listaMaterialesId,list,next);}
 const inventories=new Map(),identities=new Map(),matched=new Set();let costsChanged=false;
 for(const item of order.items){
  const ordered=number(item.cantidadOrdenada??item.cantidad),received=number(item.cantidadRecibida??0);if(received>ordered)throw fail('La recepción supera lo ordenado.');if(received>0)throw Object.assign(Error('La anulación requiere evidencia verificable de corrección del ingreso o devolución física; no se modificó stock ni costos.'),{code:'SV_PURCHASE_PHYSICAL_EVIDENCE_REQUIRED',statusCode:409});
  if(order.estado==='cancelada')continue;
  const pending=Money.quantitySum([ordered,-received]);if(!pending&&!received)continue;
  const identity=item.productoKey||item.codigo;if(!identity)throw fail('Falta identificar el producto.');const product=inventoryKey(identity);if(identities.has(product)&&identities.get(product)!==identity)throw fail('Dos productos comparten la misma clave de inventario.');identities.set(product,identity);let inv=inventories.get(product);if(!inv){Stock.clean(inventoryByKey?.[product]);inv=copy(inventoryByKey[product]);inventories.set(product,inv);}
  const subtract=(record,field,amount)=>{if(!amount)return;const before=number(record[field]);if(before<amount)throw fail('Stock insuficiente para revertir; revisá entregas o devoluciones.');record[field]=Money.quantitySum([before,-amount]);};
  subtract(inv,'enCompra',pending);
  if(received&&nextSale){subtract(inv,'reservado',received);const allocation=inv.asignaciones?.[order.ventaFbKey];if(!allocation)throw fail('Falta la asignación original de stock.');subtract(allocation,'reservado',received);
   if(nextSale.ordenesCompraIds.length)throw fail('Hay otras órdenes: falta atribuir los costos recibidos a esta orden.');
   if(!Array.isArray(nextSale.items))throw fail('Faltan los renglones originales de venta.');const index=Costs.resolve(nextSale.items,item);if(matched.has(index))throw fail('Varios materiales apuntan al mismo renglón.');matched.add(index);const line=nextSale.items[index];
   if(number(line.cantidadCompraReal)!==received)throw fail('La cantidad conciliada no corresponde exclusivamente a esta recepción.');
   const total=number(line.costoTotalPresupuestado),unit=number(line.costoUnitarioPresupuestado),quantity=Costs.quantity(line);
   if(Money.amount(total)!==Money.product(unit,quantity))throw fail('Los snapshots de costo presupuestado son contradictorios.');
   if(line.preparacionCompra){const plan=line.preparacionCompra,stock=number(plan.cantidadStock),purchased=number(plan.cantidadComprar);if(Money.quantitySum([stock,purchased])!==quantity||received>purchased)throw fail('La preparación no coincide con las cantidades originales.');const planned=Money.sum([Money.rawProduct(stock,number(plan.costoStockUnitario)),Money.rawProduct(purchased,number(plan.costoCompraUnitario))]);if(planned!==Money.amount(total))throw fail('La preparación no coincide con el costo presupuestado original.');}
   Object.assign(line,{cantidadCompraReal:0,costoRealCompraAcumulado:0,costoTotalCompra:total,costoUnitarioCompra:unit});for(const field of ['ultimoCostoCompraReal','proveedorCompraReal','proveedorCompraRealKey'])delete line[field];costsChanged=true;
  }else if(received)subtract(inv,'general',received);
 }
 if(costsChanged){nextSale.costoTotal=Money.sum(nextSale.items.map(line=>number(line.costoTotalCompra)));const income=number(nextSale.subtotal);if(income<=0)throw fail('Falta una base neta positiva para conservar las métricas.');nextSale.margenPct=Money.quantitySum([income,-nextSale.costoTotal])/income*100;}
 for(const [product,inventory]of inventories)write('sisventas/inventario_operativo/'+product,inventoryByKey[product],inventory);
 if(nextSale)write('sisventas/ventas/'+order.ventaFbKey,sale,nextSale);
 const original=copy(order);delete original.fbKey;write('sisventas/ordenes/'+orderKey,original,preserveOrder?{...original,estado:'cancelada',anulada:true}:null);
 return {patch,preconditions};
}
return Object.freeze({...({prepareOrderDeletion,inventoryKey}),create:deleteFactory});

}

function policyFactory(){
 'use strict';
 const roles=Object.freeze(['admin','administrativo','vendedor','tecnico_vendedor','tecnico']);
 const actions=Object.freeze({crearManual:'Crear órdenes manuales',editarOrden:'Editar órdenes existentes',marcarEnviada:'Marcar orden como enviada',registrarRecepcion:'Registrar recepción de mercadería',conciliarCostos:'Conciliar costos de una recepción',cancelarBorrador:'Cancelar órdenes pendientes',eliminarBorrador:'Eliminar borradores',anularRecepcion:'Anular recepción y revertir stock',recuperarOperacion:'Revisar operaciones anteriores de una orden'});
 const kinds=Object.freeze({'manual-order':'crearManual','edit-order':'editarOrden',receipt:'registrarRecepcion','order-reconcile':'conciliarCostos','order-delete':'eliminarBorrador','order-cancel-received':'anularRecepcion'});
 const exterior=Object.freeze(['confirm','apply-costs','save-materials','cancel-preparation','discard-preparation','close-purchase','prepare-sale','gather-sources','joint-split','materialize-split']);
 const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
 function config(role,permissions){return plain(permissions?.[role])?permissions[role]:permissions;}
 function moduleAllowed(role,permissions,module='ordenes'){const cfg=config(role,permissions);return roles.includes(role)&&plain(cfg)&&cfg.indiceVersion===2&&cfg.indiceModulos?.[module]===true&&!Object.values(cfg.bloqueados||{}).includes(module);}
 function value({role,permissions,action}){if(!roles.includes(role)||!Object.hasOwn(actions,action))return false;const cfg=config(role,permissions),group=cfg?.acciones?.ordenes;if(group!==undefined&&(!plain(group)||Object.keys(group).some(key=>!Object.hasOwn(actions,key)&&!['editar','eliminar'].includes(key))))return false;if(plain(group)&&Object.hasOwn(group,action))return group[action]===true;
  if(action==='crearManual'&&role==='administrativo')return group?.editar===true;
  if(role!=='admin')return false;
  if(action==='eliminarBorrador'&&group?.eliminar===false)return false;
  return true;
 }
 function action(kind,input={},original){if(Object.hasOwn(kinds,kind))return kinds[kind];if(kind==='order-status')return input?.status==='enviada'?'marcarEnviada':input?.status==='cancelada'?'cancelarBorrador':null;if(kind==='recover-journal'&&input?.target==='order')return'recuperarOperacion';if(kind==='resolve'&&original&&original.kind!=='resolve')return action(original.kind,original.input);return null;}
 function allowed({role,permissions,kind,input={},original}){
  if(!moduleAllowed(role,permissions))return false;
  if(kind==='resolve')return !!original&&original.kind!=='resolve'&&allowed({role,permissions,kind:original.kind,input:original.input});
  const key=action(kind,input);if(key)return value({role,permissions,action:key});
  if(!exterior.includes(kind)&&!(kind==='recover-journal'&&input?.target==='list'))return false;
  const cfg=config(role,permissions);return role==='admin'&&moduleAllowed(role,permissions,'balancecompra')&&moduleAllowed(role,permissions,'detalle')&&cfg?.acciones?.ventas?.corregirCosto!==false;
 }
 return Object.freeze({roles,actions,kinds,exterior,config,moduleAllowed,value,action,allowed});

}

const invalid=message=>Object.assign(Error(message),{statusCode:400,code:"SV_PAYMENT_INDEX_INPUT"});
function plain(v){return v&&typeof v==='object'&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v));}
function assign(obj,key,value){Object.defineProperty(obj,key,{value,writable:true,enumerable:true,configurable:true});}
function recordKey(key){if(typeof key!=='string'||!key||new TextEncoder().encode(key).length>768||/[.#$\[\]\/\x00-\x1f\x7f]/.test(key))throw invalid('Clave de pago inválida');return key;}
function canonical(v){if(v==null)return 'null';if(Array.isArray(v))return '['+v.map(canonical).join(',')+']';if(typeof v==='object')return '{'+Object.keys(v).filter(k=>v[k]!==undefined).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';return JSON.stringify(v);}
function normalizeRtdb(value,depth=0,ancestors=new Set()){
 if(depth>32)throw invalid('Pago demasiado anidado');
 if(value===null)return null;
 if(typeof value==='string'||typeof value==='boolean')return value;
 if(typeof value==='number'){if(!Number.isFinite(value))throw invalid('Número de pago inválido');return Object.is(value,-0)?0:value;}
 if(!plain(value)&&!Array.isArray(value))throw invalid('Valor de pago inválido');
 if(ancestors.has(value))throw invalid('Pago circular');ancestors.add(value);
 try{
  const out={};let count=0,max=-1,numeric=true;
  for(const key of Object.keys(value)){
   recordKey(key);const next=normalizeRtdb(value[key],depth+1,ancestors);if(next===null)continue;
   assign(out,key,next);count++;
   if(!/^(0|[1-9][0-9]*)$/.test(key)||Number(key)>2147483647)numeric=false;else max=Math.max(max,Number(key));
  }
  if(!count)return null;
  if(numeric&&max<2*count){const array=Array(max+1).fill(null);for(const key of Object.keys(out))array[Number(key)]=out[key];return array;}
  return out;
 }finally{ancestors.delete(value);}
}



const kinds=Object.freeze(['manual-order','order-status','receipt','order-reconcile','order-delete']);
const Money=moneyFactory(),Costs=costFactory(),Stock=stockFactory(Money),Catalog=catalogFactory(),Policy=policyFactory();
function fail(message){return Object.assign(Error(message),{code:'SV_PURCHASE_ORDER_MODEL_REVIEW'});}
function check(signal){if(signal?.aborted)throw Object.assign(Error('Cálculo cancelado.'),{name:'AbortError'});}
function create({digestText}={}){
 const hash=digestText||async function(text){if(!root.crypto?.subtle)throw fail('Falta SHA256 local.');const b=await root.crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));return Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('');};
 async function hashed(text,signal){check(signal);const out=await hash(text);check(signal);if(typeof out!=='string'||!/^[a-f0-9]{64}$/.test(out))throw fail('La huella local no es válida.');return out;}
 async function newOrderKey(operationId,{signal}={}){if(typeof operationId!=='string'||!/^[-A-Za-z0-9_]{1,160}$/.test(operationId))throw fail('Operación inválida.');return 'manual_'+(await hashed(operationId,signal)).slice(0,32);}
 async function plan(kind,input,{signal}={}){
  check(signal);if(!kinds.includes(kind)||!input||typeof input!=='object'||Array.isArray(input))throw fail('Operación no admitida.');
  const captured=structuredClone(input);let model;
  if(kind==='manual-order'){
   if(!Array.isArray(captured.items)||!captured.items.length||captured.items.length>100)throw fail('Revisá los materiales.');
   const opHash=await hashed(captured.operationId,signal),cache=new Map();
   for(const item of captured.items){if(Number.isInteger(item?.sourceIndex)){const row=captured.order?.items?.[item.sourceIndex];if(row!==undefined){const image=canonical(normalizeRtdb(row??null));if(!cache.has(image))cache.set(image,await hashed(image,signal));}}}
   const identities=identityFactory(value=>{const image=canonical(normalizeRtdb(value??null));if(!cache.has(image))throw fail('Falta el snapshot original del material.');return cache.get(image);});
   model=manualFactory(Money,Stock,Catalog,identities,value=>{if(value!==captured.operationId)throw fail('Cambió la operación.');return opHash;});
  }else model=kind==='order-status'?statusFactory(Money,Stock):kind==='receipt'?receiptFactory(Costs,Money,Stock):kind==='order-reconcile'?reconcileFactory(Money,Costs):deleteFactory(Costs,Stock,Money);
  check(signal);const result=kind==='order-delete'?model.prepareOrderDeletion(captured):model.plan(captured);check(signal);
  if((kind==='receipt'||kind==='order-reconcile')&&result.sale&&canonical(result.sale)!==canonical(captured.sale)){
   const prior=captured.sale?._svReadRevision??0,id=captured.operationId;
   if(!captured.sale||!Number.isSafeInteger(prior)||prior<0||!Number.isSafeInteger(prior+1)||
      typeof id!=='string'||!/^[-A-Za-z0-9_]{1,160}$/.test(id))throw fail('Revisá la versión de la venta vinculada.');
   result.sale={...result.sale,_svReadRevision:prior+1,_svReadOperation:id};
  }
  return result;
 }
 return Object.freeze({plan,newOrderKey,allowed:Policy.allowed,kinds});
}
return Object.freeze({create,kinds});

});
