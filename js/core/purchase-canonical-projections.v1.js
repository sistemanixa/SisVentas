/* Generated canonical business projections. Source pins accompany the delivery.
 * No IO, eval, authority, Guard runtime or server fallback. */
(function(root){'use strict';
const encoder=new TextEncoder();
const Buffer={byteLength:s=>encoder.encode(String(s)).length,from:(s,encoding)=>{if(encoding&&encoding!=='utf8')throw Error('Unsupported canonical encoding');const b=encoder.encode(String(s));return {toString:fmt=>{if(fmt!=='hex')throw Error('Unsupported canonical encoding');return Array.from(b,v=>v.toString(16).padStart(2,'0')).join('');}};}};
const K=[],H=[];for(let p=2;K.length<64;p++){let prime=true;for(let n=2;n*n<=p;n++)if(p%n===0){prime=false;break;}if(prime){if(H.length<8)H.push((Math.sqrt(p)%1*4294967296)|0);K.push((Math.cbrt(p)%1*4294967296)|0);}}
function sha256(text){const input=encoder.encode(text),n=Math.ceil((input.length+9)/64)*64,b=new Uint8Array(n);b.set(input);b[input.length]=128;const dv=new DataView(b.buffer),bits=input.length*8;dv.setUint32(n-8,Math.floor(bits/4294967296));dv.setUint32(n-4,bits>>>0);const h=H.slice(),w=new Int32Array(64),ror=(v,n)=>(v>>>n)|(v<<(32-n));for(let off=0;off<n;off+=64){for(let i=0;i<16;i++)w[i]=dv.getInt32(off+i*4);for(let i=16;i<64;i++){const x=w[i-15],y=w[i-2];w[i]=(w[i-16]+(ror(x,7)^ror(x,18)^(x>>>3))+w[i-7]+(ror(y,17)^ror(y,19)^(y>>>10)))|0;}let[a,c,d,e,f,g,j,k]=h;for(let i=0;i<64;i++){const t1=(k+(ror(f,6)^ror(f,11)^ror(f,25))+((f&g)^(~f&j))+K[i]+w[i])|0,t2=((ror(a,2)^ror(a,13)^ror(a,22))+((a&c)^(a&d)^(c&d)))|0;k=j;j=g;g=f;f=(e+t1)|0;e=d;d=c;c=a;a=(t1+t2)|0;}[a,c,d,e,f,g,j,k].forEach((v,i)=>h[i]=(h[i]+v)|0);}return h.map(v=>(v>>>0).toString(16).padStart(8,'0')).join('');}
const crypto={createHash:name=>{if(name!=='sha256')throw Error('Unsupported canonical hash');let text='';return {update(value){if(typeof value!=='string')throw Error('Canonical hash requires text');text+=value;return this;},digest(encoding){if(encoding!=='hex')throw Error('Unsupported canonical hash encoding');return sha256(text);}};}};
const definitions={"js/core/purchase-order-models.v1.js":function(module,exports,require){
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

},"js/core/operational-read-model.js":function(module,exports,require){
(function(root,factory){'use strict';const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.SVOperationalReadModel=api;})(typeof window==='object'?window:globalThis,function(){
 'use strict';
 const domains=Object.freeze(['ordenes','listas_materiales','inventario_operativo']);
 const revision='_svReadRevision',operation='_svReadOperation',index='sisventas/compras_resumen';
 const excluded=Object.freeze(['audit','auditoria','comprobantesCompra','recepciones','operaciones','asignaciones','rendicionesOT','foto','imagen','imagenUrl','productoImagenUrl','imageUrl','fotoUrl','audioUrl','archivoUrl','archivoData','data','base64','pdf','snapshot','ventaOriginal','saleFingerprint']);
 const fields=Object.freeze({
  ordenes:['numero','proveedor','proveedorKey','proveedorFinalResumen','proveedoresFinales','ventaId','ventaFbKey','cliente','listaMaterialesId','fecha','ts','estado','total','monto','totalRealRecibido','totalPresupuestadoRecibido','diferenciaCompra','generacionPendiente','cancelacionPendiente','recibidoEn','actualizadoEn','usuario','items','recepcionPendiente'],
  listas_materiales:['numero','nombreLista','origen','cliente','estado','ventaId','ventaFbKey','fecha','ts','ordenadaEn','usuario','compraConjuntaId','desagrupada','stockExistenteReservado','exteriorCanceladoEn','exteriorCloseOperationId','cerradaEn','cerradaPor','aplicacionExteriorId','aplicacionExteriorPendiente','cancelacionExteriorPendiente','cancelacionExteriorBloqueo','compraConfirmacion','ordenesIds','items','sources','simuladorParaguay'],
  inventario_operativo:['codigo','descripcion','unidad','general','reservado','enCompra','costoReferenciaStock']
 });
 const booleanOnly=Object.freeze(['recepcionPendiente','aplicacionExteriorPendiente','cancelacionExteriorPendiente']);
 const clone=v=>v==null?null:JSON.parse(JSON.stringify(v));
 function key(v){return typeof v==='string'&&v.length>0&&v.length<=768&&!/[.#$\[\]/\x00-\x1f\x7f]/.test(v)&&!['__proto__','constructor','prototype','_svCoverage'].includes(v);}
 function path(value){let p=String(value?.toString?value.toString():value||'');if(/^https?:\/\//.test(p))p=decodeURIComponent(new URL(p).pathname);p=p.replace(/^\/+|\/+$/g,'');return p;}
 function recordPath(value){const parts=path(value).split('/');return parts[0]==='sisventas'&&domains.includes(parts[1])&&key(parts[2])?parts.slice(0,3).join('/'):null;}
 function strip(value,depth=0){
  if(depth>8)throw Error('Preparación demasiado profunda para su resumen.');
  if(value==null)return null;if(typeof value==='number'&&!Number.isFinite(value))throw Error('Importe de resumen inválido.');
  if(Array.isArray(value))return value.map(v=>strip(v,depth+1));
  if(typeof value==='object'){const out={};for(const [k,v]of Object.entries(value))if(!excluded.includes(k)){if(!key(k))throw Error('Campo de preparación inválido.');out[k]=strip(v,depth+1);}return out;}
  if(!['string','number','boolean'].includes(typeof value))throw Error('Dato de preparación inválido.');return value;
 }
 function summary(domain,record){
  if(!domains.includes(domain)||!record||typeof record!=='object'||Array.isArray(record))throw Error('Registro operativo inválido.');
  if(domain==='inventario_operativo'&&record.stockFlowRevision!=null&&
    (!Number.isSafeInteger(record.stockFlowRevision)||record.stockFlowRevision<0||record.reservado!=null))throw Error('Revisión de stock incompatible.');
  const out={[revision]:Number(record[revision])||0};
  if(domain==='inventario_operativo'&&record.stockFlowRevision!=null)out.stockFlowRevision=record.stockFlowRevision;
  if(record[operation]!=null)out[operation]=record[operation];for(const field of fields[domain])if(record[field]!=null){if(booleanOnly.includes(field)){if(record[field])out[field]=true;}else if(field==='compraConfirmacion'&&typeof record[field]==='object'){const compact={};for(const key of ['estado','fecha'])if(record[field][key]!=null)compact[key]=record[field][key];out[field]=compact;}else out[field]=strip(record[field]);}return out;
 }
 function plan(source,before,after,operationId){
  const p=recordPath(source);if(!p||p!==path(source))throw Error('El guardado debe identificar un registro operativo.');
  const domain=p.split('/')[1],id=p.split('/')[2],target=index+'/'+domain+'/'+id;
  if(after===null)return {[p]:null,[target]:null};
  if(!after||typeof after!=='object'||Array.isArray(after))throw Error('Registro operativo inválido.');
  const old=before?.[revision]??0;if(!Number.isSafeInteger(old)||old<0||old>=Number.MAX_SAFE_INTEGER)throw Error('Revisión operativa inválida.');
  const value=clone(after);if(!Object.hasOwn(before||{},'fbKey'))delete value.fbKey;delete value._svSummary;value[revision]=old+1;value[operation]=operationId||'fixture-revision-'+(old+1);
  return {[p]:value,[target]:summary(domain,value)};
 }
 function parseIndex(domain,value){
  const meta=value?._svCoverage;if(!meta||meta.ready!==true||meta.schema!==1||!Number.isSafeInteger(meta.baselineCount)||meta.baselineCount<0||!/^[a-f0-9]{64}$/.test(meta.sourceHash||''))throw Error('El listado de Compras no está preparado.');
  const out={};for(const [id,row]of Object.entries(value))if(id!=='_svCoverage'){
   if(!key(id)||!row||!Number.isSafeInteger(row[revision])||row[revision]<0)throw Error('Resumen operativo inválido.');
   out[id]={...summary(domain,row),_svSummary:true};
  }return out;
 }
 return Object.freeze({domains,revision,operation,index,fields,excluded,booleanOnly,key,path,recordPath,summary,plan,clone,parseIndex});
});

},"cotizador/sale-delete-target-index.js":function(module,exports,require){
'use strict';
const F=require('./sale-financial-dependencies-model');
const Matcher=require('./payment-membership-matcher');
const P=require('./payment-membership-index');
const ROOT='sv_sale_delete_relations/v1',CONFIG='sv_sale_delete_relations/config',FINANCIAL_ROOT=ROOT+'/financial/v1';
const domains=Object.freeze(['ventas','pagos','ordenes_trabajo','presupuestos','reclamos','agenda','ordenes','listas_materiales','remitos','equipos','tickets','ordenesTrabajo','gastos','ctaemp','comisiones_generacion']);
const roots=Object.freeze(domains.map(d=>'sisventas/'+d).concat('sv_commission_generation'));
const financialRoots=new Set(['sisventas/ventas','sisventas/gastos','sisventas/ctaemp','sisventas/comisiones_generacion','sv_commission_generation']);
const families=new Set(['technical','businessExact','businessDigits','budgetIdentity','budgetSale','claimIdentity','claimSale','otReference']);
const hex=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
const fail=message=>Object.assign(Error(message),{statusCode:409,code:'SV_SALE_DELETE_TARGET_INDEX'});
const txt=Matcher.txtKey,upper=v=>txt(v).replace(/^#/,'').toUpperCase();
function key(v){try{P.recordKey(v);if(['__proto__','constructor','prototype'].includes(v))throw Error();return v;}catch(_){throw fail('Clave de relación inválida.');}}
function classify(path){
 if(typeof path!=='string')throw fail('Ruta de relación inválida.');const parts=path.split('/');
 if(parts[0]==='sv_commission_generation'&&parts.length===2){key(parts[1]);return {root:parts[0],domain:parts[0],key:parts[1]};}
 if(parts[0]!=='sisventas'||!domains.includes(parts[1])||parts.length!==(parts[1]==='ctaemp'?4:3))throw fail('Se requiere un original individual del circuito.');
 parts.slice(2).forEach(key);return {root:parts.slice(0,2).join('/'),domain:parts[1],key:parts.at(-1)};
}
function originalPath(path){
 if(typeof path!=='string')throw fail('Ruta inválida.');const parts=path.split('/');
 if(parts[0]==='sv_commission_generation'){if(parts.length<2)throw fail('No se sustituye una colección del circuito.');const p=parts.slice(0,2).join('/');classify(p);return p;}
 if(parts[0]!=='sisventas')return null;if(parts.length===1)throw fail('No se sustituye la base comercial.');if(!domains.includes(parts[1]))return null;
 const n=parts[1]==='ctaemp'?4:3;if(parts.length<n)throw fail('No se sustituye una colección del circuito.');const p=parts.slice(0,n).join('/');classify(p);return p;
}
function add(set,family,value){if(value)set.add(family+'/'+F.digest(value));}
function refs(set,record){const r=Matcher.paymentReferences(record);for(const family of ['technical','businessExact','businessDigits'])for(const value of r[family])add(set,family,value);}
function saleTokens(sale){const out=new Set(),r=Matcher.saleReferences(sale);for(const family of ['technical','businessExact','businessDigits'])for(const value of r[family])add(out,family,value);for(const value of [sale.fbKey,sale.id,sale.numero].map(upper))add(out,'budgetSale',value);for(const value of [sale.fbKey,sale.ventaKey,sale.ventaFbKey,sale.id,sale.idOriginal,sale.numero,sale.ventaId].map(txt))add(out,'claimSale',value);return [...out].sort();}
function recordPath(path){classify(path);return ROOT+'/records/'+F.digest(path);}
function image(path,row){
 const kind=classify(path);if(row===null)return null;if(!plain(row))throw fail('Original de relación inválido.');
 const normalized=P.normalizeRecord(row);if(!normalized)throw fail('Original vacío de relación inválido.');const tokens=new Set();
 if(['pagos','ordenes_trabajo','agenda','ordenes','listas_materiales','remitos','equipos','tickets','ordenesTrabajo'].includes(kind.domain))refs(tokens,normalized);
 if(kind.domain==='presupuestos'){
  for(const value of [kind.key,normalized.id,normalized.numero,normalized.nro].map(upper))add(tokens,'budgetIdentity',value);
  for(const value of [normalized.ventaFbKey,normalized.ventaGeneradaFbKey,normalized.ventaId,normalized.ventaGeneradaId].map(upper))add(tokens,'budgetSale',value);
 }
 if(kind.domain==='reclamos'){
  for(const value of [kind.key,normalized.id,normalized.numero].map(txt))add(tokens,'claimIdentity',value);
  for(const value of [normalized.ventaKey,normalized.ventaFbKey,normalized.ventaId].map(txt))add(tokens,'claimSale',value);
 }
 if(['reclamos','agenda','ordenes','listas_materiales','remitos','equipos','tickets','ordenesTrabajo'].includes(kind.domain))for(const value of [normalized.otKey,normalized.otId,normalized.otNumero,normalized.ordenTrabajoId,normalized.ordenTrabajoFbKey].map(txt))add(tokens,'otReference',value);
 const aliases=kind.domain==='ventas'?saleTokens({...normalized,fbKey:kind.key}):[];
 return {schema:2,path,domain:kind.domain,key:kind.key,sourceHash:F.sourceDigest(kind.domain==='ordenes_trabajo'?require('./ot-fields-model').sourceOT(normalized):normalized),...(tokens.size?{tokens:[...tokens].sort()}:{}),...(aliases.length?{aliases}:{})};
}
function validateImage(v){
 if(!plain(v)||v.schema!==2||typeof v.path!=='string'||!hex(v.sourceHash))throw fail('Metadatos de relación inválidos.');const k=classify(v.path);
 if(v.domain!==k.domain||v.key!==k.key||Object.keys(v).sort().join(',')!==['schema','path','domain','key','sourceHash',...(Object.hasOwn(v,'tokens')?['tokens']:[]),...(Object.hasOwn(v,'aliases')?['aliases']:[])].sort().join(',')||k.domain!=='ventas'&&Object.hasOwn(v,'aliases'))throw fail('Coordenadas de relación inválidas.');
 for(const list of [v.tokens,v.aliases].filter(value=>value!==undefined))if(!Array.isArray(list)||list.length===0||list.some(t=>typeof t!=='string'||t.split('/').length!==2||!families.has(t.split('/')[0])||!hex(t.split('/')[1]))||F.digest([...new Set(list)].sort())!==F.digest(list))throw fail('Referencias de relación inválidas.');
 return v;
}
function validateRecord(path,row,stored){const expected=image(path,row);if(expected===null){if(stored!==null)throw fail('El índice conserva un original inexistente.');return null;}validateImage(stored);if(F.digest(expected)!==F.digest(stored))throw fail('El original y sus referencias cambiaron.');return expected;}
function bucketPathsForSale(sale){
 if(!plain(sale)||typeof sale.fbKey!=='string')throw fail('Venta original sin clave.');key(sale.fbKey);const tokens=new Set(saleTokens(sale));
 for(const value of [sale.presupuestoFbKey,sale.pptoFbKey,sale.presupuestoId,sale.pptoOrigen,sale.presupuestoOrigen,sale.pptoId].map(upper))add(tokens,'budgetIdentity',value);
 for(const value of [sale.reclamoKey,sale.reclamoFbKey,sale.reclamoFBKey,sale.reclamoId].map(txt))add(tokens,'claimIdentity',value);
 return [...tokens].sort().map(token=>ROOT+'/refs/'+token);
}
function bucketPathsForOTs(records){if(!plain(records))throw fail('OT candidatas inválidas.');const tokens=new Set();for(const [id,ot]of Object.entries(records)){key(id);if(!plain(ot))throw fail('OT candidata inválida.');for(const value of [id,ot.id,ot.otId,ot.numero].map(txt))add(tokens,'otReference',value);}return [...tokens].sort().map(t=>ROOT+'/refs/'+t);}
function saleOwnerBucketPaths(record){validateImage(record);return (record.tokens||[]).filter(t=>['technical','businessExact','businessDigits','budgetSale','claimSale'].includes(t.split('/')[0])).map(t=>ROOT+'/saleAliases/'+t);}
function validateCoverage(v){if(!plain(v)||Object.keys(v).sort().join(',')!=='generation,ready,records,revision,schema,sourceAccumulator'||v.schema!==2||v.ready!==true||typeof v.generation!=='string'||!/^[A-Za-z0-9_-]{8,160}$/.test(v.generation)||!Number.isSafeInteger(v.revision)||v.revision<1||!Number.isSafeInteger(v.records)||v.records<0||!hex(v.sourceAccumulator))throw fail('El circuito de vínculos no está preparado.');return structuredClone(v);}
function validateConfig(config,coverage){validateCoverage(coverage);if(!plain(config)||Object.keys(config).sort().join(',')!=='generation,ready,schema,writerSchema'||config.schema!==2||config.writerSchema!==1||config.ready!==true||config.generation!==coverage.generation)throw fail('La generación de vínculos no está habilitada.');return structuredClone(config);}
function financialPath(path){if(path!==F.ROOT&&!path.startsWith(F.ROOT+'/'))throw fail('Ruta financiera ajena.');return FINANCIAL_ROOT+path.slice(F.ROOT.length);}
async function prepare(sources,{generation}={}){
 if(!plain(sources)||Object.keys(sources).length!==roots.length||roots.some(root=>!Object.hasOwn(sources,root)))throw fail('Se requieren todas las fuentes completas del circuito.');
 const changes=[];for(const root of roots){const rows=sources[root];if(rows!==null&&!plain(rows))throw fail('Fuente completa inválida.');for(const [id,row]of Object.entries(rows||{})){key(id);if(root==='sisventas/ctaemp'){if(!plain(row))throw fail('Cuenta de empleado inválida.');for(const [mov,original]of Object.entries(row)){key(mov);changes.push({path:root+'/'+id+'/'+mov,before:null,after:original});}}else changes.push({path:root+'/'+id,before:null,after:row});}}
 const coverage={schema:2,ready:true,generation,revision:1,records:0,sourceAccumulator:'0'.repeat(64)};validateCoverage(coverage);
 const financial=await F.prepare(Object.fromEntries([...financialRoots].map(root=>[root.split('/').at(-1),null])),{generation});
 const initial={};for(const[path,value]of Object.entries(financial.patch))initial[financialPath(path)]=value;
 const read=async path=>path===ROOT+'/coverage'?coverage:Object.hasOwn(initial,path)?structuredClone(initial[path]):null;
 const patch={...initial,...await require('./sale-delete-target-index-delta').delta({changes,read})};
 patch[CONFIG]={schema:2,writerSchema:1,generation,ready:true};return {patch,coverage:patch[ROOT+'/coverage']};
}
async function prepareWithImages(sources,{generation,images}={}){
 const streamed=['sisventas/ordenes_trabajo','sisventas/reclamos'],retained=roots.filter(root=>!streamed.includes(root));
 if(!plain(sources)||Object.keys(sources).length!==retained.length||retained.some(root=>!Object.hasOwn(sources,root))||!Array.isArray(images))throw fail('Se requieren las fuentes retenidas y las imágenes verificadas.');
 // These roots are explicitly supplied as complete images, never inferred empty.
 const prepared=await prepare({...sources,...Object.fromEntries(streamed.map(root=>[root,null]))},{generation}),seen=new Set(),coverage=validateCoverage(prepared.coverage),modulus=1n<<256n;
 for(const entry of images){
  validateImage(entry);if(!streamed.includes(classify(entry.path).root)||seen.has(entry.path))throw fail('Imagen de preparación repetida o ajena.');seen.add(entry.path);
  prepared.patch[recordPath(entry.path)]=structuredClone(entry);
  for(const token of entry.tokens||[])prepared.patch[ROOT+'/refs/'+token+'/'+F.digest(entry.path)]=true;
  coverage.records++;coverage.sourceAccumulator=((BigInt('0x'+coverage.sourceAccumulator)+BigInt('0x'+F.digest(entry)))%modulus).toString(16).padStart(64,'0');
 }
 validateCoverage(coverage);prepared.patch[ROOT+'/coverage']=coverage;return {patch:prepared.patch,coverage};
}
module.exports={ROOT,CONFIG,FINANCIAL_ROOT,domains,roots,financialRoots,fail,plain,classify,originalPath,recordPath,image,validateImage,validateRecord,bucketPathsForSale,bucketPathsForOTs,saleOwnerBucketPaths,validateCoverage,validateConfig,financialPath,prepare,prepareWithImages};

},"cotizador/sale-financial-dependencies-model.js":function(module,exports,require){
'use strict';
const {digest}=require('./labor-guard'),Matcher=require('./payment-membership-matcher'),{esComision}=require('./commission-calculations');
const {normalizeRtdb}=require('./payment-membership-index');
const sourceDigest=value=>digest(normalizeRtdb(value??null));
const ROOT='sv_sale_financial_dependencies/v1',domains=['gastos','ctaemp','comisiones_generacion','sv_commission_generation'];
const fail=message=>Object.assign(Error(message),{code:'SV_SALE_FINANCIAL_INCOMPLETE',statusCode:409});
const key=value=>typeof value==='string'&&value.length>0&&!/[.#$\[\]\/\x00-\x1f\x7f]/.test(value)&&!['__proto__','constructor','prototype'].includes(value);
function classify(path){const parts=path.split('/');if(parts[0]==='sv_commission_generation'&&parts.length===2&&key(parts[1]))return {domain:parts[0],saleKey:parts[1]};if(parts[0]!=='sisventas'||!['ventas',...domains.slice(0,3)].includes(parts[1])||parts.length!==(parts[1]==='ctaemp'?4:3)||parts.slice(2).some(part=>!key(part)))throw fail('Se requieren originales financieros individuales.');return {domain:parts[1],saleKey:parts[1]==='ventas'?parts[2]:null};}
const norm=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
function image(path,row){row=normalizeRtdb(row??null);if(row==null)return null;if(typeof row!=='object'||Array.isArray(row))throw fail('Original financiero inválido.');const kind=classify(path),refs=kind.domain==='ventas'?Matcher.saleReferences({...row,fbKey:kind.saleKey}):Matcher.paymentReferences(row),tokens=[];for(const type of ['technical','businessExact','businessDigits'])for(const value of refs[type]||[])tokens.push(type+'/'+digest(value));const commission=esComision(row)||['tipo','tipoPagable','origen','tipomov'].some(field=>norm(row[field]).includes('comisi'))||['comisionId','comisionKey','pct','pctOriginal','gananciaBase','baseGanancia','porcentaje'].some(field=>row[field]!=null)||norm(row.descripcion).includes('comisi')||kind.domain==='comisiones_generacion'||kind.domain==='sv_commission_generation';if(kind.domain==='sv_commission_generation')tokens.push('technical/'+digest(kind.saleKey));return normalizeRtdb({path,domain:kind.domain,saleKey:kind.saleKey,tokens:[...new Set(tokens)].sort(),commission,sourceHash:sourceDigest(row)});}
function validateCoverage(value){if(value?.schema!==1||value.ready!==true||!key(value.generation)||!Number.isSafeInteger(value.revision)||value.revision<1||!Number.isSafeInteger(value.unresolved)||value.unresolved<0||!domains.every(domain=>/^[a-f0-9]{64}$/.test(value.sources?.[domain]||'')&&Number.isSafeInteger(value.counts?.[domain])&&value.counts[domain]>=0)||value.unresolved>domains.reduce((sum,domain)=>sum+value.counts[domain],0))throw fail('Falta cobertura financiera completa.');return structuredClone(value);}
async function prepare(sources,{generation}={}){if(!key(generation))throw fail('Generación inválida.');for(const domain of ['ventas',...domains])if(!Object.hasOwn(sources,domain)||sources[domain]===undefined)throw fail('Falta fuente completa '+domain+'.');const changes=[];for(const domain of ['ventas',...domains])for(const [id,row]of Object.entries(sources[domain]||{})){if(domain==='ctaemp'){for(const [movement,record]of Object.entries(row||{}))changes.push({path:'sisventas/ctaemp/'+id+'/'+movement,before:null,after:record});}else changes.push({path:(domain==='sv_commission_generation'?domain:'sisventas/'+domain)+'/'+id,before:null,after:row});}const empty={schema:1,ready:true,generation,revision:1,unresolved:0,counts:Object.fromEntries(domains.map(domain=>[domain,0])),sources:Object.fromEntries(domains.map(domain=>[domain,'0'.repeat(64)]))};const patch=await require('./sale-financial-dependencies-delta').delta({changes,read:async path=>path===ROOT+'/coverage'?empty:null});patch[ROOT+'/schema']=1;return {patch,coverage:patch[ROOT+'/coverage']};}
module.exports={sourceDigest,normalizeRtdb,ROOT,domains,fail,key,image,classify,digest,validateCoverage,prepare};

},"cotizador/labor-guard.js":function(module,exports,require){
const crypto=require('node:crypto');
const failure=(statusCode,message,code)=>Object.assign(Error(message),{statusCode,code});
const copy=v=>v==null?null:structuredClone(v);
function canonical(v){if(v==null)return 'null';if(Array.isArray(v))return '['+v.map(canonical).join(',')+']';if(typeof v==='object')return '{'+Object.keys(v).filter(k=>v[k]!==undefined).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';return JSON.stringify(v);}
const digest=v=>crypto.createHash('sha256').update(canonical(v)).digest('hex');
function parts(path){if(typeof path!=='string'||!path||path.length>2048)throw failure(400,'Ruta inválida');const out=path.split('/');if(out.some(p=>!p||Buffer.byteLength(p)>768||/[.#$\[\]\x00-\x1f\x7f]/.test(p)))throw failure(400,'Ruta inválida');return out;}
function child(value,path){let node=value;for(const p of path){if(!node||typeof node!=='object'||!Object.hasOwn(node,p))return null;node=node[p];}return copy(node);}
function put(value,path,next){if(!path.length)return copy(next);let root=value&&typeof value==='object'?copy(value):{},node=root;const assign=(target,key,value)=>Object.defineProperty(target,key,{value,writable:true,enumerable:true,configurable:true});for(const p of path.slice(0,-1)){if(!Object.hasOwn(node,p)||!node[p]||typeof node[p]!=='object')assign(node,p,{});node=node[p];}if(next==null)delete node[path.at(-1)];else assign(node,path.at(-1),copy(next));return root;}

module.exports={failure,copy,canonical,digest,parts,child,put};

},"cotizador/payment-membership-matcher.js":function(module,exports,require){
'use strict';
const crypto=require('node:crypto');
// These three functions preserve the published v3.14.0 matcher, including its
// truthy String conversion, technical priority and significant leading zeroes.
function txtKey(x){return String(x||'').trim();}
function saleKeys(v){
 v=v||{};
 const exactas=[v.fbKey,v.ventaFbKey,v.ventaKey,v.id,v.idOriginal,v.numeroOriginal,v.ventaIdOriginal,v.numero,v.ventaId,v.idVenta,v.nro,v.codigo].map(txtKey).filter(Boolean);
 const visibles=[v.id,v.idOriginal,v.numeroOriginal,v.ventaIdOriginal,v.numero,v.ventaId,v.idVenta,v.nro,v.codigo].map(txtKey).filter(Boolean);
 const nums=visibles.map(k=>k.replace(/\D/g,'')).filter(Boolean);
 return{exactas:Array.from(new Set(exactas)),nums:Array.from(new Set(nums))};
}
function belongsToSale(reg,venta){
 if(!reg||!venta)return false;
 const claves=saleKeys(venta);
 const refsTecnicas=[reg.ventaFbKey,reg.ventaKey,reg.ventaGeneradaFbKey,reg.ventaOrigenFbKey].map(txtKey).filter(Boolean);
 if(refsTecnicas.length){const tecnicas=[venta.fbKey,venta.ventaFbKey,venta.ventaKey].map(txtKey).filter(Boolean);return refsTecnicas.some(r=>tecnicas.includes(r));}
 const refs=[reg.venta,reg.ventaId,reg.idVenta,reg.nroVenta,reg.numeroVenta,reg.ventaNumero].map(txtKey).filter(Boolean);
 if(refs.some(r=>claves.exactas.includes(r)))return true;
 const nums=refs.map(r=>r.replace(/\D/g,'')).filter(Boolean);
 return claves.nums.some(n=>nums.includes(n));
}
const TECHNICAL_FIELDS=Object.freeze(['ventaFbKey','ventaKey','ventaGeneradaFbKey','ventaOrigenFbKey']);
const BUSINESS_FIELDS=Object.freeze(['venta','ventaId','idVenta','nroVenta','numeroVenta','ventaNumero']);
const MATCHER_HASH=crypto.createHash('sha256').update([txtKey,saleKeys,belongsToSale].map(fn=>fn.toString().replace(/\r\n?/g,'\n')).join('\n')).digest('hex');
function paymentReferences(record){
 const technical=Array.from(new Set(TECHNICAL_FIELDS.map(key=>txtKey(record?.[key])).filter(Boolean))).sort();
 if(technical.length)return{hasTechnicalRefs:true,technical,businessExact:[],businessDigits:[]};
 const businessExact=Array.from(new Set(BUSINESS_FIELDS.map(key=>txtKey(record?.[key])).filter(Boolean))).sort();
 return{hasTechnicalRefs:false,technical:[],businessExact,businessDigits:Array.from(new Set(businessExact.map(value=>value.replace(/\D/g,'')).filter(Boolean))).sort()};
}
function saleReferences(sale){const keys=saleKeys(sale);return{technical:Array.from(new Set([sale?.fbKey,sale?.ventaFbKey,sale?.ventaKey].map(txtKey).filter(Boolean))).sort(),businessExact:keys.exactas.slice().sort(),businessDigits:keys.nums.slice().sort()};}
module.exports={txtKey,saleKeys,belongsToSale,paymentReferences,saleReferences,TECHNICAL_FIELDS,BUSINESS_FIELDS,MATCHER_HASH};

},"cotizador/commission-calculations.js":function(module,exports,require){
'use strict';
const Money=require('./commercial-models/commercial-money');
const _gastosPagosCache=null;
function _gastoPagosArray(g) {
  if (_gastosPagosCache && g && _gastosPagosCache.has(g)) return _gastosPagosCache.get(g);
  var pagos = g && g.pagos ? g.pagos : {};
  var resultado;
  if (Array.isArray(pagos)) {
    resultado = pagos.map(function(p, idx){ return Object.assign({}, p || {}, { _idx:idx }); });
  } else {
    resultado = Object.keys(pagos).map(function(k){
      return Object.assign({}, pagos[k] || {}, { _key:k });
    }).sort(function(a,b){ return (a.ts||0)-(b.ts||0); });
  }
  if (_gastosPagosCache && g) _gastosPagosCache.set(g, resultado);
  return resultado;
}
function pagoGastoEstaAnulado(pago) {
  return !!(pago && (pago.anulado === true || String(pago.estado || '').toLowerCase() === 'anulado'));
}
function totalPagadoGasto(g) {
  if (!g) return 0;
  var pagos = _gastoPagosArray(g);
  if (pagos && pagos.length) {
    return Math.max(0,parseFloat(g.saldoPagadoLegacy)||0) + pagos.reduce(function(s,p){
      return s + (pagoGastoEstaAnulado(p) ? 0 : (parseFloat(p && p.monto) || 0));
    }, 0);
  }
  return parseFloat(g.montoPagado) || 0;
}
function normalizarEstadoGasto(g) {
  var est = String((g && g.estado) || '').toLowerCase();
  if (est === 'rechazado' || est === 'anulado') return est;
  var monto = parseFloat(g && g.monto) || 0;
  var pagado = totalPagadoGasto(g);
  if (monto > 0 && Math.round(pagado * 100) >= Math.round(monto * 100)) return 'pagado';
  if (pagado > 0) return 'pagado_parcial';
  var esComision = String((g && (g.tipoPagable || g.origen)) || '').toLowerCase() === 'comision';
  var tieneAprobacion = !!(g && (g.aprobadoTs || g.aprobadoPor || g.fechaAprobacion));
  if (est === 'pendiente_aprobacion' || (g && g.requiereAprobacion && !tieneAprobacion)) return 'pendiente_aprobacion';
  // Las comisiones migradas por versiones anteriores quedaron erróneamente
  // como pendientes de pago aunque nunca habían sido aprobadas.
  if (esComision && !tieneAprobacion && est !== 'aprobado') return 'pendiente_aprobacion';
  if (est === 'aprobado' || est === 'pendiente_pago') return 'pendiente_pago';
  return 'pendiente_pago';
}
function esComision(gasto) {
    return String((gasto && (gasto.tipoPagable || gasto.origen || gasto.tipo)) || '').toLowerCase().indexOf('comisi') >= 0;
  }
function claveGrupo(gasto) {
    return String(gasto.ventaFbKey || gasto.ventaId || ('sinventa:' + gasto.fbKey));
  }
function porcentaje(gasto, movimiento) {
    var directo = parseFloat((movimiento && movimiento.pct) || gasto.pct || gasto.porcentaje);
    if (directo > 0) return directo;
    var match = String((movimiento && movimiento.descripcion) || gasto.descripcion || '').match(/([0-9]+(?:[.,][0-9]+)?)\s*%/);
    return match ? (parseFloat(match[1].replace(',', '.')) || 0) : 0;
  }
function baseGanancia(gasto, movimiento) {
    var base = parseFloat((movimiento && movimiento.gananciaBase) || gasto.gananciaBase);
    if (base > 0) return base;
    var pct = porcentaje(gasto, movimiento);
    return pct > 0 ? (parseFloat(gasto.monto) || 0) * 100 / pct : 0;
  }
function registroComparable(record){
    var copy=Object.assign({},record||{});delete copy.fbKey;delete copy.empFbKey;delete copy.movFbKey;return copy;
  }
module.exports={totalPagadoGasto,normalizarEstadoGasto,esComision,claveGrupo,porcentaje,baseGanancia,registroComparable};

},"cotizador/commercial-models/commercial-money.js":function(module,exports,require){
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SVCommercialMoney = api;
})(typeof window === 'object' ? window : globalThis, function () {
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
});

},"cotizador/payment-membership-index.js":function(module,exports,require){
'use strict';
const crypto=require('node:crypto');
const Matcher=require('./payment-membership-matcher');
const {MATCHER_HASH,TECHNICAL_FIELDS,BUSINESS_FIELDS,paymentReferences,saleReferences}=Matcher;
const VERSION=1,INDEX_ROOT='sv_labor_indexes/paymentRefs_v1',COVERAGE_PATH=INDEX_ROOT+'/coverage';
const KINDS=Object.freeze(['technical','businessExact','businessDigits']);
const HEX=/^[a-f0-9]{64}$/,MODULUS=1n<<256n;
const invalid=message=>Object.assign(Error(message),{statusCode:400,code:'SV_PAYMENT_INDEX_INPUT'});
const corrupt=message=>Object.assign(Error(message),{statusCode:503,code:'SV_PAYMENT_INDEX_INVALID'});
function plain(v){return v&&typeof v==='object'&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v));}
function assign(obj,key,value){Object.defineProperty(obj,key,{value,writable:true,enumerable:true,configurable:true});}
function recordKey(key){if(typeof key!=='string'||!key||Buffer.byteLength(key)>768||/[.#$\[\]\/\x00-\x1f\x7f]/.test(key))throw invalid('Clave de pago inválida');return key;}
function canonical(value){if(value===null)return'null';if(Array.isArray(value))return'['+value.map(canonical).join(',')+']';if(plain(value))return'{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+canonical(value[key])).join(',')+'}';return JSON.stringify(value);}
const digest=value=>crypto.createHash('sha256').update(canonical(value)).digest('hex');
// Prospective images use RTDB semantics: null and empty containers disappear;
// dense numeric maps are returned as arrays, as DataSnapshot.val() returns them.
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
function normalizeRecord(record){
 if(record==null)return null;
 if(!plain(record))throw invalid('Registro de pago inválido');
 const normalized=normalizeRtdb(record);if(normalized!==null&&!plain(normalized))throw invalid('Registro de pago inválido');return normalized;
}
function bucketPath(kind,token){if(!KINDS.includes(kind)||typeof token!=='string'||!token||token.trim()!==token)throw invalid('Referencia de pago inválida');return INDEX_ROOT+'/'+kind+'/'+crypto.createHash('sha256').update(token).digest('hex');}
function queryPaths(sale){const refs=saleReferences(sale),paths=[];for(const kind of KINDS)for(const token of refs[kind])paths.push(bucketPath(kind,token));return Array.from(new Set(paths)).sort();}
function reversePath(key){return INDEX_ROOT+'/byPayment/'+recordKey(key);}
function relationImage(record){const image=Object.create(null);for(const key of [...TECHNICAL_FIELDS,...BUSINESS_FIELDS])if(Object.hasOwn(record,key))assign(image,key,record[key]);return image;}
function reverseMetadata(key,record){
 recordKey(key);record=normalizeRecord(record);if(record===null)return null;
 const refs=paymentReferences(record),tokenPaths=[];
 for(const kind of KINDS)for(const token of refs[kind])tokenPaths.push(bucketPath(kind,token).slice(INDEX_ROOT.length+1));
 return{schema:VERSION,matcherHash:MATCHER_HASH,relationDigest:digest({schema:VERSION,matcherHash:MATCHER_HASH,relations:relationImage(record)}),tokenPaths:tokenPaths.sort(),hasTechnicalRefs:refs.hasTechnicalRefs};
}
function indexEntries(key,record){
 const meta=reverseMetadata(key,record),entries=Object.create(null);if(!meta)return entries;
 for(const relative of meta.tokenPaths)assign(entries,INDEX_ROOT+'/'+relative+'/'+key,true);
 assign(entries,reversePath(key),meta);return entries;
}
function validateReverse(key,record,metadata){
 const expected=reverseMetadata(key,record);if(canonical(normalizeRtdb(metadata??null))!==canonical(normalizeRtdb(expected)))throw corrupt('La pertenencia del pago no coincide con sus referencias');return expected;
}
function contribution(key,metadata){return digest({key:recordKey(key),relationDigest:metadata.relationDigest,tokenPaths:metadata.tokenPaths,hasTechnicalRefs:metadata.hasTechnicalRefs});}
function addHash(accumulator,value,sign=1){let next=(BigInt('0x'+accumulator)+BigInt(sign)*BigInt('0x'+value))%MODULUS;if(next<0n)next+=MODULUS;return next.toString(16).padStart(64,'0');}
function coverageDigest(meta){return digest({schema:meta.schema,matcherHash:meta.matcherHash,paymentCount:meta.paymentCount,membershipCount:meta.membershipCount,relationAccumulator:meta.relationAccumulator});}
function validateCoverage(metadata,{requireReady=true}={}){
 const keys=['schema','matcherHash','generation','ready','paymentCount','membershipCount','relationAccumulator','buildDigest','sequence'];
 if(!plain(metadata)||Object.keys(metadata).length!==keys.length||keys.some(key=>!Object.hasOwn(metadata,key))||metadata.schema!==VERSION||metadata.matcherHash!==MATCHER_HASH||typeof metadata.generation!=='string'||!/^[A-Za-z0-9_-]{8,160}$/.test(metadata.generation)||typeof metadata.ready!=='boolean'||requireReady&&!metadata.ready||![metadata.paymentCount,metadata.membershipCount,metadata.sequence].every(n=>Number.isSafeInteger(n)&&n>=0)||!HEX.test(metadata.relationAccumulator)||!HEX.test(metadata.buildDigest)||metadata.buildDigest!==coverageDigest(metadata))throw corrupt('La cobertura del índice de pagos no está preparada o no es válida');
 if(metadata.membershipCount>metadata.paymentCount*12)throw corrupt('Los contadores del índice de pagos no coinciden');
 return JSON.parse(JSON.stringify(metadata));
}
function buildIndex(payments,{generation,ready=false,sequence=0}={}){
 if(payments!=null&&!plain(payments)&&!Array.isArray(payments))throw invalid('Colección de pagos inválida');
 const patch=Object.create(null),coverage={schema:VERSION,matcherHash:MATCHER_HASH,generation,ready,paymentCount:0,membershipCount:0,relationAccumulator:'0'.repeat(64),buildDigest:'',sequence};
 for(const [key,record]of Object.entries(payments||{})){
  const metadata=reverseMetadata(key,record);if(!metadata)continue;
  Object.assign(patch,indexEntries(key,record));coverage.paymentCount++;coverage.membershipCount+=metadata.tokenPaths.length;coverage.relationAccumulator=addHash(coverage.relationAccumulator,contribution(key,metadata));
 }
 coverage.buildDigest=coverageDigest(coverage);validateCoverage(coverage,{requireReady:false});assign(patch,COVERAGE_PATH,coverage);return{patch,coverage};
}
// A writer supplies every touched record's actual inverse metadata, including
// explicit null for a new payment. Missing metadata is never an empty bucket.
function planIndexDelta(changes,{coverage}={}){
 if(!Array.isArray(changes))throw invalid('Cambios de pagos inválidos');
 const next=validateCoverage(coverage),patch=Object.create(null),seen=new Set();
 if(!changes.length)return{patch,coverage:next,changedPayments:0};
 if(next.sequence===Number.MAX_SAFE_INTEGER)throw corrupt('La secuencia del índice de pagos se agotó');
 for(const change of changes){
  if(!plain(change)||!Object.hasOwn(change,'before')||!Object.hasOwn(change,'after')||!Object.hasOwn(change,'reverseBefore'))throw invalid('Faltan las imágenes o pertenencia del pago');
  const key=recordKey(change.key);if(seen.has(key))throw invalid('Pago repetido en el delta');seen.add(key);
  const before=validateReverse(key,change.before,change.reverseBefore),after=reverseMetadata(key,change.after);
  const previous=indexEntries(key,change.before),following=indexEntries(key,change.after);
  for(const path of Object.keys(previous))if(!Object.hasOwn(following,path))assign(patch,path,null);
  for(const [path,value]of Object.entries(following))if(!Object.hasOwn(previous,path)||canonical(previous[path])!==canonical(value))assign(patch,path,value);
  if(before){next.paymentCount--;next.membershipCount-=before.tokenPaths.length;next.relationAccumulator=addHash(next.relationAccumulator,contribution(key,before),-1);}
  if(after){next.paymentCount++;next.membershipCount+=after.tokenPaths.length;next.relationAccumulator=addHash(next.relationAccumulator,contribution(key,after));}
 }
 next.sequence++;next.buildDigest=coverageDigest(next);validateCoverage(next);assign(patch,COVERAGE_PATH,next);return{patch,coverage:next,changedPayments:seen.size};
}
function paymentKeysForPatch(patch){
 if(!plain(patch))throw invalid('Cambios de pagos inválidos');const keys=new Set();
 for(const path of Object.keys(patch)){
  if(!path||path.length>2048||path.split('/').some(part=>{try{recordKey(part);return false;}catch{return true;}}))throw invalid('Ruta de guardado inválida');
  if(path==='sisventas'||path==='sisventas/pagos')throw invalid('Los pagos requieren registros individuales');
  if(path==='sv_labor_indexes'||path===INDEX_ROOT||path.startsWith(INDEX_ROOT+'/'))throw invalid('La pertenencia de pagos sólo la mantiene el coordinador');
  if(path.startsWith('sisventas/pagos/'))keys.add(recordKey(path.split('/')[2]));
 }
 return Array.from(keys).sort();
}
module.exports={...Matcher,VERSION,INDEX_ROOT,COVERAGE_PATH,KINDS,recordKey,normalizeRtdb,normalizeRecord,bucketPath,queryPaths,saleQueryPaths:queryPaths,reversePath,reverseMetadata,indexEntries,validateReverse,validateCoverage,buildIndex,planIndexDelta,paymentKeysForPatch,canonical,digest};

},"cotizador/sale-financial-dependencies-delta.js":function(module,exports,require){
'use strict';
const M=require('./sale-financial-dependencies-model');
const modulus=1n<<256n;
const accumulator=(before,hash,sign)=>((BigInt('0x'+before)+BigInt(sign)*BigInt('0x'+hash)+modulus)%modulus).toString(16).padStart(64,'0');
async function delta({changes,read}){
 const coverage=M.validateCoverage(await read(M.ROOT+'/coverage')),children=new Map(),patch=new Proxy({},{set(target,path,value){target[path]=value;const slash=path.lastIndexOf('/'),parent=path.slice(0,slash),id=path.slice(slash+1);if(!children.has(parent))children.set(parent,new Map());children.get(parent).set(id,value);return true;}}),affected=new Set(),seen=new Set();
 const get=async path=>Object.hasOwn(patch,path)?structuredClone(patch[path]):await read(path);
 const bucket=async path=>{const base={...await read(path)};for(const [id,value]of children.get(path)||[]){if(value===null)delete base[id];else base[id]=value;}return base;};
 for(const change of changes){
  if(seen.has(change.path))throw M.fail('Original repetido.');seen.add(change.path);const kind=M.classify(change.path),id=M.digest(change.path),path=M.ROOT+'/records/'+id,old=await read(path),before=M.image(change.path,change.before),after=M.image(change.path,change.after);
  if((old?.sourceHash??null)!==(before?.sourceHash??null))throw M.fail('El original y su cobertura financiera cambiaron.');
  if(old)for(const token of old.tokens||[])patch[M.ROOT+'/references/'+token+'/'+id]=null;
  if(kind.domain==='ventas'){
   for(const value of [before,after])if(value)for(const token of value.tokens||[]){for(const source of Object.keys(await bucket(M.ROOT+'/references/'+token)))affected.add(source);patch[M.ROOT+'/aliases/'+token+'/'+kind.saleKey]=value===after?true:null;}
   patch[M.ROOT+'/sales/'+kind.saleKey]=after?{generation:coverage.generation,sourceHash:after.sourceHash}:null;
  }else{
   coverage.counts[kind.domain]+=Number(after!==null)-Number(before!==null);
   if(!Number.isSafeInteger(coverage.counts[kind.domain])||coverage.counts[kind.domain]<0)throw M.fail('Contador financiero inválido.');
   affected.add(id);if(old)coverage.sources[kind.domain]=accumulator(coverage.sources[kind.domain],M.digest(old),-1);
  }
  patch[path]=after;if(after)for(const token of after.tokens||[])patch[M.ROOT+'/references/'+token+'/'+id]=true;
 }
 for(const id of affected){
  const path=M.ROOT+'/records/'+id,old=await read(path),next=await get(path);if(next?.domain==='ventas'||old?.domain==='ventas')continue;
  if(old){for(const saleKey of old.targets||[])patch[M.ROOT+'/bySale/'+saleKey+'/'+id]=null;if(old.unresolved)coverage.unresolved--;}
  if(next){const targets=new Set();for(const token of next.tokens||[])for(const [saleKey,present]of Object.entries(await bucket(M.ROOT+'/aliases/'+token))){if(present!==true||!M.key(saleKey))throw M.fail('Alias financiero inválido.');targets.add(saleKey);}
   const unresolved=targets.size>1||targets.size===0&&(next.commission||(next.tokens||[]).length>0);next.targets=[...targets].sort();next.unresolved=unresolved;patch[path]=M.normalizeRtdb(next);
   if(unresolved)coverage.unresolved++;else for(const saleKey of targets)patch[M.ROOT+'/bySale/'+saleKey+'/'+id]=true;
  }
  const domain=next?.domain||old?.domain;if(!seen.has(next?.path||old?.path)&&old)coverage.sources[domain]=accumulator(coverage.sources[domain],M.digest(old),-1);
  if(next)coverage.sources[domain]=accumulator(coverage.sources[domain],M.digest(M.normalizeRtdb(next)),1);
 }
 coverage.revision++;if(!Number.isSafeInteger(coverage.revision)||coverage.unresolved<0)throw M.fail('Revisión financiera inválida.');patch[M.ROOT+'/coverage']=coverage;return {...patch};
}
module.exports={delta};

},"cotizador/ot-fields-model.js":function(module,exports,require){
(function(root,factory){'use strict';var api=factory(typeof module==='object'&&module.exports?require('./record-list-model'):root.SVRecordListModel);if(typeof module==='object'&&module.exports)module.exports=api;else root.SVOTFieldsModel=api;})(typeof window==='object'?window:globalThis,function(Lists){
'use strict';
var groups=Object.freeze({programacion:Object.freeze(['fecha','hora','duracion','horaFin']),tecnico:Object.freeze(['tecnico','tecnicoFbKey']),tipoVisita:Object.freeze(['tipoVisita']),direccion:Object.freeze(['dir','direccion','direccionPersonalizada']),obs:Object.freeze(['obs']),obsTecnico:Object.freeze(['obsTecnico']),prioridad:Object.freeze(['prioridad'])});
var fields=Object.freeze(Object.values(groups).flat()),markers=Object.freeze(['_svOTFieldsBase','_svOTFieldsRevision','_svOTFieldsOperation']),listFields=Object.freeze(['_svListRevision','_svListOperation']);
var embedded=function(v){return typeof v==='string'&&/^data:[^,]+[,;]/i.test(v);};
var own=function(o,k){return Object.prototype.hasOwnProperty.call(o,k);},clone=function(v){return JSON.parse(JSON.stringify(v));},plain=function(v){return !!v&&typeof v==='object'&&!Array.isArray(v);},key=function(v){return typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v);};
function fail(message){throw Object.assign(Error(message||'La ficha de la OT necesita volver a cargarse.'),{code:'SV_OT_FIELDS_REVIEW',statusCode:409});}
function snapshot(row,field){if(embedded(row[field]))fail('Este campo contiene un adjunto histórico y necesita revisión.');return validateSnapshot(own(row,field)?{present:true,value:clone(row[field])}:{present:false});}
function validateSnapshot(value){if(embedded(value?.value))fail();if(!plain(value)||typeof value.present!=='boolean'||Object.keys(value).sort().join(',')!==(value.present?'present,value':'present'))fail();if(value.present&&(value.value===undefined||value.value!==null&&!['string','boolean','number'].includes(typeof value.value)))fail();return value;}
function validateBase(base){if(!plain(base)||base.schema!==1||!plain(base.values)||Object.keys(base).sort().join(',')!=='listOperation,listRevision,schema,values')fail();for(var field of Object.keys(base.values)){if(!fields.includes(field))fail();validateSnapshot(base.values[field]);}validateSnapshot(base.listRevision);validateSnapshot(base.listOperation);return base;}
function sourceOT(row){if(!plain(row)||!own(row,'_svOTFieldsBase'))return row;var base=validateBase(row._svOTFieldsBase),out=clone(row);for(var field of markers)delete out[field];for(var pair of Object.entries(base.values).concat([['_svListRevision',base.listRevision],['_svListOperation',base.listOperation]])){if(pair[1].present)out[pair[0]]=clone(pair[1].value);else delete out[pair[0]];}return out;}
function validDate(value){if(value==='')return true;if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;var parts=value.split('-').map(Number),d=new Date(parts[0],parts[1]-1,parts[2]);return d.getFullYear()===parts[0]&&d.getMonth()===parts[1]-1&&d.getDate()===parts[2];}
function validateValues(group,values){if(!own(groups,group)||!plain(values)||Object.keys(values).sort().join(',')!==groups[group].slice().sort().join(','))fail('El cambio no corresponde a un campo de la ficha.');for(var field of groups[group]){var v=values[field];if(['prioridad','direccionPersonalizada'].includes(field)){if(typeof v!=='boolean')fail();}else if(typeof v!=='string'||embedded(v)||v.length>(field==='obs'||field==='obsTecnico'?10000:field==='dir'||field==='direccion'?1000:200))fail('El texto supera el tamaño permitido.');}
 if(group==='programacion'){if(!validDate(values.fecha)||!['hora','horaFin'].every(function(k){return values[k]===''||/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(values[k]);})||!['','30 min','1 hora','1,5 horas','2 horas','3 horas','4 horas','6 horas','Día completo'].includes(values.duracion))fail('Revisá la fecha, la hora y la duración.');}
 if(group==='tecnico'&&(values.tecnicoFbKey!==''&&!key(values.tecnicoFbKey)||!!values.tecnico!==!!values.tecnicoFbKey))fail('Seleccioná un técnico válido.');
 if(group==='direccion'&&values.dir!==values.direccion)fail();
 if(group==='tipoVisita'&&!['Instalación nueva','Mantenimiento','Devolución','Reclamo post-venta'].includes(values.tipoVisita))fail();return values;
}
function plan(row,group,values,command){if(!plain(row)||!key(command?.id)||!key(command?.uid)||!Number.isSafeInteger(command.at)||command.at<0)fail();validateValues(group,values);var revision=row._svOTFieldsRevision??0,listRevision=row._svListRevision??0;if(!Number.isSafeInteger(revision)||revision<0||!Number.isSafeInteger(listRevision)||listRevision<0)fail();var base=own(row,'_svOTFieldsBase')?clone(validateBase(row._svOTFieldsBase)):{schema:1,values:{},listRevision:snapshot(row,'_svListRevision'),listOperation:snapshot(row,'_svListOperation')};for(var field of groups[group])if(!own(base.values,field))base.values[field]=snapshot(row,field);var change={schema:1,id:command.id,uid:command.uid,at:command.at,group:group,revision:revision+1,values:clone(values)};return {values:clone(values),base:base,revision:revision+1,listRevision:listRevision+1,operation:command.id,change:change,...(group==='obsTecnico'?{documental:Lists.documental({...row,...values})}:{})};}
function wire(otKey,p){if(!key(otKey))fail();var original='sisventas/ordenes_trabajo/'+otKey,summary='sisventas/listados_resumen/ordenes_trabajo/'+otKey,out={};if(p.documental)out[summary+'/_svListDocumental']=clone(p.documental);for(var prefix of [original,summary]){for(var entry of Object.entries(p.values))out[prefix+'/'+entry[0]]=entry[1];out[prefix+'/_svOTFieldsBase']=clone(p.base);out[prefix+'/_svOTFieldsRevision']=p.revision;out[prefix+'/_svOTFieldsOperation']=p.operation;out[prefix+'/_svListRevision']=p.listRevision;out[prefix+'/_svListOperation']=p.operation;}out['sv_ot_fields_audit/'+otKey+'/'+p.operation]=clone(p.change);return out;}
return Object.freeze({groups:groups,fields:fields,markers:markers,listFields:listFields,key:key,validateBase:validateBase,validateValues:validateValues,sourceOT:sourceOT,plan:plan,wire:wire});
});

},"cotizador/record-list-model.js":function(module,exports,require){
(function(root,factory){'use strict';const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.SVRecordListModel=api;})(typeof window==='object'?window:globalThis,function(){
 'use strict';
 const domains=Object.freeze(['ordenes_trabajo','reclamos','gastos']);
 const index='sisventas/listados_resumen',employeeIndex=index+'/gastos_empleado',revision='_svListRevision',operation='_svListOperation';
 const media=Object.freeze(['fotoBase64','evidenciaUrl','fotoUrl','audioUrl','archivoUrl','archivoData','firmaBase64','firmaUrl','firmaTecnicoUrl','imagenBase64','pdfBase64']);
 const omitted=Object.freeze({ordenes_trabajo:['fotos','fotosTecnico','fotosVisita','evidenciasFotos','evidencias','imagenes','adjuntos','archivos','notas','notasTecnico','historial','auditoria','firma','firmaTecnico','credenciales'],reclamos:['evidencias','adjuntos'],gastos:['auditoria','audit']});
 const key=k=>typeof k==='string'&&k.length>0&&k.length<=768&&!/[.#$\[\]/\x00-\x1f\x7f]/.test(k)&&!['__proto__','constructor','prototype'].includes(k);
 const clone=v=>v==null?null:JSON.parse(JSON.stringify(v));
function otEstadoNormalizado(ot) {
  var estado = String(ot && typeof ot === 'object' ? (ot.estado || ot.estadoOT || ot.estadoOrden || '') : (ot || ''))
    .toLowerCase()
    .trim()
    .replace(/[\s-]+/g, '_');
  return estado;
}

function otEstaCerrada(ot) {
  return [
    'completada','completado','con_observaciones',
    'finalizada','finalizado','cerrada','cerrado','terminada','terminado'
  ].indexOf(otEstadoNormalizado(ot)) >= 0;
}

function otFirmaUrl(ot) {
  if (!ot || typeof ot !== 'object') return '';
  var firma = ot.firmaClienteUrl || ot.firmaUrl || ot.firmaURL ||
    ot.firmaBase64 || ot.firmaCliente || ot.firma || '';
  if (firma && typeof firma === 'object') {
    firma = firma.url || firma.downloadURL || firma.dataUrl || firma.base64 || '';
  }
  return String(firma || '').trim();
}

function otFotoUrlDeNota(nota) {
  if (!nota) return '';
  if (typeof nota === 'string' && /^(?:https?:|data:image\/|blob:)/i.test(nota)) return nota;
  if (typeof nota !== 'object') return '';
  var fotoAnidada = nota.foto && typeof nota.foto === 'object' ? nota.foto : null;
  var imagenAnidada = nota.imagen && typeof nota.imagen === 'object' ? nota.imagen : null;
  var archivoAnidado = nota.archivo && typeof nota.archivo === 'object' ? nota.archivo : null;
  var adjuntoAnidado = nota.adjunto && typeof nota.adjunto === 'object' ? nota.adjunto : null;
  return String(
    nota.fotoUrl || nota.urlFoto || nota.imagenUrl || nota.imageUrl ||
    nota.downloadURL || nota.fotoBase64 || nota.imagenBase64 ||
    nota.archivoUrl || nota.adjuntoUrl || nota.mediaUrl ||
    nota.photoURL || nota.photoUrl || nota.src || nota.url ||
    (typeof nota.foto === 'string' ? nota.foto : '') ||
    (typeof nota.imagen === 'string' ? nota.imagen : '') ||
    (typeof nota.archivo === 'string' ? nota.archivo : '') ||
    (typeof nota.adjunto === 'string' ? nota.adjunto : '') ||
    (fotoAnidada && (fotoAnidada.url || fotoAnidada.fotoUrl || fotoAnidada.downloadURL || fotoAnidada.src)) ||
    (imagenAnidada && (imagenAnidada.url || imagenAnidada.imagenUrl || imagenAnidada.downloadURL || imagenAnidada.src)) ||
    (archivoAnidado && (archivoAnidado.url || archivoAnidado.archivoUrl || archivoAnidado.downloadURL || archivoAnidado.src)) ||
    (adjuntoAnidado && (adjuntoAnidado.url || adjuntoAnidado.adjuntoUrl || adjuntoAnidado.downloadURL || adjuntoAnidado.src)) ||
    ''
  ).trim();
}

function otNotasNormalizadas(ot) {
  var origen = ot && ot.notasTecnico;
  var notas = [];
  if (Array.isArray(origen)) {
    notas = origen.map(function(nota, indice) {
      if (!nota) return null;
      return typeof nota === 'object'
        ? Object.assign({ _arrayIndex:indice }, nota)
        : { _arrayIndex:indice, texto:String(nota || '') };
    }).filter(Boolean);
  } else if (origen && typeof origen === 'object') {
    notas = Object.keys(origen).sort(function(a, b) {
      var notaA = origen[a] || {}, notaB = origen[b] || {};
      return (parseInt(notaA.ts, 10) || 0) - (parseInt(notaB.ts, 10) || 0);
    }).map(function(key) {
      var nota = origen[key];
      if (!nota) return null;
      return typeof nota === 'object'
        ? Object.assign({ _firebaseKey:key }, nota)
        : { _firebaseKey:key, texto:String(nota || '') };
    }).filter(Boolean);
  }
  notas = notas.map(function(nota) {
    var normalizada = typeof nota === 'object'
      ? Object.assign({}, nota)
      : { texto:String(nota || '') };
    var fotoUrl = otFotoUrlDeNota(nota);
    if (fotoUrl) normalizada.fotoUrl = fotoUrl;
    return normalizada;
  });

  // Compatibilidad con OTs que guardaron evidencias en colecciones separadas.
  [
    ot && ot.fotos,
    ot && ot.fotosTecnico,
    ot && ot.fotosVisita,
    ot && ot.evidenciasFotos,
    ot && ot.evidencias,
    ot && ot.imagenes,
    ot && ot.adjuntos,
    ot && ot.archivos
  ].forEach(function(coleccion) {
    var fotos = Array.isArray(coleccion) ? coleccion : Object.values(coleccion || {});
    fotos.forEach(function(foto) {
      var url = otFotoUrlDeNota(foto);
      if (!url || notas.some(function(nota){ return otFotoUrlDeNota(nota) === url; })) return;
      var datos = foto && typeof foto === 'object' ? foto : {};
      notas.push({
        texto: datos.texto || datos.descripcion || datos.titulo || 'Foto de la OT',
        autor: datos.autor || datos.usuario || 'Técnico',
        rol: datos.rol || 'tecnico',
        ts: parseInt(datos.ts || datos.fechaTs || datos.timestamp, 10) || 0,
        fotoUrl: url,
        fotoStoragePath: datos.fotoStoragePath || datos.storagePath || '',
        _fotoLegacy: true
      });
    });
  });
  return notas;
}

function otResumenDocumental(ot) {
  ot = ot || {};
  if (!otEstaCerrada(ot)) return { completo:true, faltantes:[], fotos:0, firma:false };
  var notas = typeof otNotasNormalizadas === 'function' ? otNotasNormalizadas(ot) : [];
  var fotos = notas.filter(function(nota) {
    return typeof otFotoUrlDeNota === 'function' && !!otFotoUrlDeNota(nota);
  }).length;
  var firma = typeof otFirmaUrl === 'function' && !!otFirmaUrl(ot);
  var conformidad = String(ot.conformidadCliente || ot.conformidad || '').trim();
  var nombreCliente = String(ot.nombreConformidad || ot.firmaNombreCliente || ot.nombreClienteFirma || '').trim();
  var observaciones = String(ot.observacionesCierre || ot.actaObservaciones || ot.obsTecnico || '').trim();
  var faltantes = [];
  if (!fotos) faltantes.push('fotos');
  if (!firma) faltantes.push('firma');
  if (!conformidad) faltantes.push('conformidad');
  if (!nombreCliente) faltantes.push('aclaración');
  if (!observaciones) faltantes.push('observaciones del acta');
  return {
    completo:faltantes.length === 0,
    faltantes:faltantes,
    fotos:fotos,
    firma:firma
  };
}

 const documental=otResumenDocumental;
 function summary(domain,record){
  if(!domains.includes(domain)||!record||typeof record!=='object'||Array.isArray(record))throw Error('Registro de listado inválido');
  const attachments=[];
  function walk(value,path,depth){
   if(depth>8)throw Error('Registro demasiado profundo para el listado');
   if(value===null||['boolean','number','string'].includes(typeof value)){
    if(typeof value==='number'&&!Number.isFinite(value))throw Error('Número inválido');
    if(typeof value==='string'&&/^data:[^,]+[,;]/i.test(value)){attachments.push(path);return undefined;}
    return value;
   }
   if(!value||typeof value!=='object')throw Error('Dato de listado inválido');
   if(Array.isArray(value))return value.map((child,i)=>walk(child,path.concat(String(i)),depth+1)??null);
   const out={};for(const [field,child]of Object.entries(value)){
    if(!key(field))throw Error('Campo inválido');
    if((depth===0&&field==='fbKey')||field==='_svListSummary'||field==='_svListAttachments')continue;
    if(media.includes(field)||(depth===0&&omitted[domain].includes(field))){if(child!==null&&child!==false&&child!=='')attachments.push(path.concat(field));continue;}
    const next=walk(child,path.concat(field),depth+1);if(next!==undefined)out[field]=next;
   }return out;
  }
  const out=walk(record,[],0);out[revision]=Number(record[revision])||0;out._svListSummary=true;
  if(domain==='ordenes_trabajo')out._svListDocumental=documental(record);
  if(attachments.length)out._svListAttachments=attachments;
  return out;
 }
 const publicFields=Object.freeze(["ts","fecha","vencimiento","fechaPago","fechaImputacion","periodoTrabajo","tipo","categoria","monto","montoPagado","medio","proveedor","empleadoId","empleadoFbKey","empleadoNombre","esFijoBase","recurrenciaActiva","tipoPagable","origen","legacyKey","movimientoCtaKey","gastoFbKey","gastoKey","saldoPagadoLegacy","estado","reembolsado","montoCompensado","adelantoCompensado","sueldoBase","sueldoBruto","bonificacion","mes","periodoDescuento","periodoComputo","requiereAprobacion","aprobadoPor","aprobadoTs","fechaAprobacion","ventaId","numeroVenta","ventaNumero","ventaFbKey","cliente","clienteNombre","bonificacionCantidad","bonificacionValorUnitario","bonificacionConceptoId","bonificacionConceptoNombre","bonificacionGrupoId"]),paymentFields=Object.freeze(["monto","fecha","ts","medio","anulado","estado","editadoTs"]);
 function isCommission(row){const norm=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();return ['tipoPagable','origen','tipo'].some(k=>norm(row?.[k])==='comision')||['pct','pctOriginal','gananciaBase','baseGanancia','porcentaje'].some(k=>row?.[k]!=null);}
 function publicExpense(row){if(!isCommission(row))return summary('gastos',row);const out={_svListSummary:true,[revision]:Number(row?.[revision])||0};if(row?.[operation]!=null)out[operation]=row[operation];
  for(const field of publicFields)if(row?.[field]!=null&&['string','number','boolean'].includes(typeof row[field]))out[field]=row[field];
  if(Object.hasOwn(row||{},'bajaAdministrativa'))out.bajaAdministrativa=true;
  const id=String(row?.ventaId||row?.numeroVenta||row?.ventaNumero||''),client=String(row?.cliente||row?.clienteNombre||'');out.descripcion=isCommission(row)?'Comisión venta #'+id+(client?' · '+client:''):String(row?.descripcion||row?.desc||'');
  for(const field of ['pagos','compensaciones','adelantosAplicados'])if(row?.[field]&&typeof row[field]==='object'){const safe={};for(const [key,value]of Object.entries(row[field])){if(!key||!value||typeof value!=='object')continue;const entry={};for(const k of paymentFields.concat(['gastoFbKey','periodoDescuento','periodoComputo','mes']))if(value[k]!=null&&['string','number','boolean'].includes(typeof value[k]))entry[k]=value[k];if(Object.keys(entry).length)safe[key]=entry;}if(Object.keys(safe).length)out[field]=safe;}
  return out;
 }
 function requireComplete(record){if(record?._svListSummary===true)throw Error('Abrí el detalle antes de guardar este registro.');return record;}
 function complete(domain,record){requireComplete(record);return summary(domain,record);}
 function path(v){let p=String(v?.toString?v.toString():v||'');if(/^https?:\/\//.test(p))p=decodeURIComponent(new URL(p).pathname);return p.replace(/^\/+|\/+$/g,'');}
 function recordPath(v){const p=path(v).split('/');return p[0]==='sisventas'&&domains.includes(p[1])&&key(p[2])?p.slice(0,3).join('/'):null;}
 function plan(source,before,after,id){const p=recordPath(source);if(p!==path(source))throw Error('Seleccioná un registro concreto.');const domain=p.split('/')[1],target=index+'/'+domain+'/'+p.split('/')[2];if(after===null)return {[p]:null,[target]:null,...(domain==='gastos'?{[employeeIndex+'/'+p.split('/')[2]]:null}:{})};requireComplete(after);const old=before?.[revision]??0;if(!Number.isSafeInteger(old)||old<0||old>=Number.MAX_SAFE_INTEGER)throw Error('Revisión de listado inválida');if(after[revision]!=null&&after[revision]!==old)throw Error('El registro cambió. Volvé a abrir el detalle antes de guardar.');const value=clone(after);if(!Object.hasOwn(before||{},'fbKey'))delete value.fbKey;delete value._svListSummary;delete value._svListAttachments;delete value._svListDocumental;value[revision]=old+1;value[operation]=id||'fixture-'+(old+1);return {[p]:value,[target]:summary(domain,value),...(domain==='gastos'?{[employeeIndex+'/'+p.split('/')[2]]:publicExpense(value)}:{})};}
 function parseIndex(domain,value){if(!domains.includes(domain))throw Error('Dominio de listado inválido');const meta=value?._svCoverage;if(meta?.schema!==1||meta.ready!==true||!Number.isSafeInteger(meta.baselineCount)||meta.baselineCount<0||!/^[a-f0-9]{64}$/.test(meta.sourceHash||''))throw Error('El listado todavía no está preparado.');const out={};for(const [id,row]of Object.entries(value))if(id!=='_svCoverage'){if(!key(id)||!row||!Number.isSafeInteger(row[revision])||row[revision]<0||row._svListSummary!==true)throw Error('Resumen incompleto');out[id]=clone(row);}return out;}
 return Object.freeze({domains,index,employeeIndex,publicFields,paymentFields,publicExpense,isCommission,revision,operation,media,omitted,key,path,recordPath,clone,summary,complete,requireComplete,plan,parseIndex,documental});
});

},"cotizador/sale-delete-target-index-delta.js":function(module,exports,require){
'use strict';
const M=require('./sale-delete-target-index'),F=require('./sale-financial-dependencies-model'),D=require('./sale-financial-dependencies-delta');
const modulus=1n<<256n;
const accumulate=(before,value,sign)=>((BigInt('0x'+before)+BigInt(sign)*BigInt('0x'+F.digest(value))+modulus)%modulus).toString(16).padStart(64,'0');
async function delta({changes,read}){
 if(!Array.isArray(changes)||typeof read!=='function')throw M.fail('Cambios de vínculos inválidos.');
 const coverage=M.validateCoverage(await read(M.ROOT+'/coverage')),patch={},seen=new Set(),financial=[];
 for(const change of changes){
  if(!change||Object.keys(change).sort().join(',')!=='after,before,path'||seen.has(change.path))throw M.fail('Original repetido o cambio inválido.');seen.add(change.path);const kind=M.classify(change.path),before=M.image(change.path,change.before),after=M.image(change.path,change.after),recordPath=M.recordPath(change.path),old=await read(recordPath);
  if(before){M.validateImage(old);if(F.digest(old)!==F.digest(before))throw M.fail('El índice no corresponde al original anterior.');}else if(old!==null)throw M.fail('Ya existe cobertura para el original nuevo.');
  if(before){coverage.records--;coverage.sourceAccumulator=accumulate(coverage.sourceAccumulator,before,-1);for(const token of before.tokens||[])patch[M.ROOT+'/refs/'+token+'/'+F.digest(change.path)]=null;for(const token of before.aliases||[])patch[M.ROOT+'/saleAliases/'+token+'/'+kind.key]=null;}
  patch[recordPath]=after;
  if(after){coverage.records++;coverage.sourceAccumulator=accumulate(coverage.sourceAccumulator,after,1);for(const token of after.tokens||[])patch[M.ROOT+'/refs/'+token+'/'+F.digest(change.path)]=true;for(const token of after.aliases||[])patch[M.ROOT+'/saleAliases/'+token+'/'+kind.key]=true;}
  if(M.financialRoots.has(kind.root))financial.push(change);
 }
 if(financial.length){
  const derived=await D.delta({changes:financial,read:path=>read(M.financialPath(path))});
  for(const[path,value]of Object.entries(derived)){
   patch[M.financialPath(path)]=value;
   const prefix=F.ROOT+'/records/';if(!path.startsWith(prefix))continue;
   const id=path.slice(prefix.length),before=await read(M.financialPath(path));
   if(value?.domain==='ventas'||before?.domain==='ventas')continue;
   for(const [entry,present]of [[before,null],[value,true]]){
    if(entry===null)continue;
    if(!entry||F.digest(entry.path)!==id||!Array.isArray(entry.targets??[])||(entry.targets||[]).some(target=>!F.key(target)))throw M.fail('Candidatos financieros inválidos.');
    for(const target of entry.targets||[])patch[M.FINANCIAL_ROOT+'/candidatesBySale/'+target+'/'+id]=present;
   }
  }
 }
 coverage.revision++;if(!Number.isSafeInteger(coverage.revision)||!Number.isSafeInteger(coverage.records)||coverage.records<0)throw M.fail('Revisión de vínculos inválida.');patch[M.ROOT+'/coverage']=coverage;return patch;
}
module.exports={delta};

},"cotizador/purchase-exterior-source-shape.js":function(module,exports,require){
'use strict';
const Financial = require('./sale-financial-dependencies-model');
const Quote = require('./commercial-models/purchase-exterior-close-money.v1');

const ROOT = 'sv_purchase_exterior_source_shapes';
const COST_POLICY = 'sale-cost-micro-v1';
const LIMIT = BigInt(Number.MAX_SAFE_INTEGER);
const SCALE = 1000000n;
const MAX_ITEMS = 1000;
const MAX_SOURCES = 20;
const UNIT_FIELDS = [
  'costoUnitarioAntesPreparacion', 'costoCompraAnterior', 'costoUnitarioPresupuestado',
  'costoUnitarioCompra', 'costoUnitario', 'costoCompra'
];
const QUANTITY_FIELDS = ['qty', 'cantidad', 'cant'];
const SOURCE_PATH = /^sisventas\/(ventas|listas_materiales)\/([-A-Za-z0-9_]{1,160})$/;
const BLOCKED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const HEX = /^[a-f0-9]{64}$/;
const hex = value => typeof value === 'string' && value.length === 64 && HEX.test(value);
const present = value => value !== undefined && value !== null;
const record = value => value !== null && typeof value === 'object' &&
  [Object.prototype, null].includes(Object.getPrototypeOf(value));

function coordinates(path) {
  if (typeof path !== 'string' || path !== path.trim()) return null;
  const matched = SOURCE_PATH.exec(path);
  return matched && !BLOCKED_KEYS.has(matched[2]) ? {domain: matched[1], key: matched[2]} : null;
}

function recordPath(path) {
  if (!coordinates(path)) throw new TypeError('Se requiere la ruta de una venta o lista de materiales.');
  return ROOT + '/' + Financial.digest(path);
}

function countDense(rows, minimum, maximum) {
  if (!Array.isArray(rows) || rows.length < minimum || rows.length > maximum ||
      Object.keys(rows).length !== rows.length) return null;
  for (let index = 0; index < rows.length; index++) {
    if (!Object.hasOwn(rows, index) || !record(rows[index])) return null;
  }
  return rows.length;
}

function quantity(item) {
  const values = QUANTITY_FIELDS.filter(field => Object.hasOwn(item, field)).map(field => item[field]);
  if (!values.length) return null;
  let units;
  for (const value of values) {
    if (typeof value === 'string' && (value.trim() !== value || !/^(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/.test(value))) return null;
    const fraction = Quote.decimal(value);
    const micro = fraction.n * (SCALE / fraction.d);
    if (micro === 0n || (units !== undefined && units !== micro)) return null;
    units = micro;
  }
  return values[0];
}

function costMicro(item) {
  if (present(item.costoTotalCompra)) {
    const total = Quote.decimal(item.costoTotalCompra);
    return total.n * (SCALE / total.d);
  }
  const historical = UNIT_FIELDS.map(field => item[field]).find(value => present(value) && value !== '');
  const qty = quantity(item);
  if (!present(historical) || qty === null) return null;
  return BigInt(Quote.survivingAtCost(qty, historical)) * (SCALE / 100n);
}

function saleFields(items) {
  let total = 0n;
  for (const item of items) {
    const contribution = costMicro(item);
    if (contribution === null) return null;
    total += contribution;
    if (total > LIMIT) return null;
  }
  return {canonicalCostMicro: Number(total), costPolicy: COST_POLICY};
}

function listFields(raw) {
  const joint = raw.origen === 'conjunta';
  const sources = !joint && !present(raw.sources) ? [] : raw.sources;
  const sourcesCount = countDense(sources, joint ? 1 : 0, joint ? MAX_SOURCES : 0);
  return sourcesCount === null ? null : {sourcesDense: true, sourcesCount};
}

function image(path, raw) {
  const source = coordinates(path);
  if (!source || !record(raw)) return null;
  const isSale = source.domain === 'ventas';
  const minimum = !isSale && raw.origen === 'stock_paraguay' ? 0 : 1;
  const items = !present(raw.items) && minimum === 0 ? [] : raw.items;
  const itemsCount = countDense(items, minimum, MAX_ITEMS);
  const sourceRevision = raw._svReadRevision ?? 0;
  if (itemsCount === null || !Number.isSafeInteger(sourceRevision) || sourceRevision < 0) return null;

  try {
    const fields = isSale ? saleFields(items) : listFields(raw);
    if (fields === null) return null;
    // A row with only null or empty containers disappears from the committed RTDB image.
    const normalized = Financial.normalizeRtdb(raw);
    if (itemsCount > 0 && countDense(normalized?.items, minimum, MAX_ITEMS) !== itemsCount) return null;
    if (fields.sourcesCount > 0 && countDense(normalized?.sources, 1, MAX_SOURCES) !== fields.sourcesCount) return null;
    return {schema: 1, ...source, path, sourceHash: Financial.sourceDigest(raw), sourceRevision,
      dense: true, itemsCount, ...fields};
  } catch (_) {
    // The existing relation index can still maintain originals ineligible for direct close.
    return null;
  }
}

function patchForChanges(changes) {
  const patch = {};
  for (const {path, after} of changes) {
    if (!coordinates(path)) continue;
    const target = recordPath(path);
    if (Object.hasOwn(patch, target)) throw new TypeError('Original repetido en la actualización de índices.');
    patch[target] = image(path, after);
  }
  return patch;
}

function isProjectionEntry(path, value) {
  if (typeof path !== 'string' || !path.startsWith(ROOT + '/') || !hex(path.slice(ROOT.length + 1))) return false;
  // Deletions are limited to originals already bound by the projection capability.
  if (value === null) return true;
  if (!record(value)) return false;
  const source = coordinates(value.path);
  if (!source || value.schema !== 1 || value.domain !== source.domain || value.key !== source.key ||
      recordPath(value.path) !== path || value.dense !== true || !hex(value.sourceHash) ||
      !Number.isSafeInteger(value.sourceRevision) || value.sourceRevision < 0) return false;

  const isSale = source.domain === 'ventas';
  const common = ['dense', 'domain', 'itemsCount', 'key', 'path', 'schema', 'sourceHash', 'sourceRevision'];
  if (!Number.isSafeInteger(value.itemsCount) || value.itemsCount < (isSale ? 1 : 0) || value.itemsCount > MAX_ITEMS) return false;
  if (isSale) {
    if (value.costPolicy !== COST_POLICY || !Number.isSafeInteger(value.canonicalCostMicro) || value.canonicalCostMicro < 0) return false;
    common.push('canonicalCostMicro', 'costPolicy');
  } else {
    if (value.sourcesDense !== true || !Number.isSafeInteger(value.sourcesCount) ||
        value.sourcesCount < 0 || value.sourcesCount > MAX_SOURCES ||
        (value.sourcesCount > 0 && value.itemsCount === 0)) return false;
    common.push('sourcesDense', 'sourcesCount');
  }
  return Object.keys(value).sort().join(',') === common.sort().join(',');
}

module.exports = Object.freeze({ROOT, COST_POLICY, image, recordPath, patchForChanges, isProjectionEntry});

},"cotizador/commercial-models/purchase-exterior-close-money.v1.js":function(module,exports,require){
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./commercial-money.v1'));
  else root.SVPurchaseExteriorCloseMoney = factory(root.SVCommercialMoney);
})(typeof window === 'object' ? window : globalThis, function (Money) {
  'use strict';
  const limit=BigInt(Number.MAX_SAFE_INTEGER), zero={n:0n,d:1n}, cent={n:100n,d:1n};
  const fail=()=>Object.assign(Error('Revisá la precisión de los importes o cantidades antes de cerrar la compra.'),{code:'SV_EXTERIOR_CLOSE_MONEY'});
  const check=ok=>{if(!ok)throw fail();};
  const abs=n=>n<0n?-n:n;
  function exact(n){check(abs(n)<=limit);return n;}
  function gcd(a,b){for(a=abs(a);b!==0n;[a,b]=[b,a%b]){}return a||1n;}
  function fraction(n,d){check(d>0n);const g=gcd(n,d);return {n:exact(n/g),d:exact(d/g)};}
  function decimal(value) {
    check(typeof value==='number'&&Number.isFinite(value)||typeof value==='string'&&/^\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(value));
    let x;try{x=Money.decimal(value);}catch(_){throw fail();}
    let {n,d}=x;
    while(d>1n&&n%10n===0n){n/=10n;d/=10n;}
    // At this bound distinct six-place fraction values cannot round to the same double.
    check(n>=0n&&d<=1000000n&&n<4294967296n*d);
    return {n:exact(n),d:exact(d)};
  }
  const optional=v=>v===undefined||v===null||v===''?zero:decimal(v);
  const positive=x=>{check(x.n>0n);return x;};
  const encode=x=>({n:Number(x.n),d:Number(x.d)});
  const decoded=x=>Number(x.n)/Number(x.d);
  function mul(a,b){const g=gcd(a.n,b.d),h=gcd(b.n,a.d);return fraction(exact((a.n/g)*(b.n/h)),exact((a.d/h)*(b.d/g)));}
  function div(a,b){positive(b);return mul(a,{n:b.d,d:b.n});}
  function add(a,b){const g=gcd(a.d,b.d),l=a.d/g,r=b.d/g;return fraction(exact(exact(a.n*r)+exact(b.n*l)),exact(a.d*r));}
  const sub=(a,b)=>add(a,{n:-b.n,d:b.d});
  const sum=values=>values.reduce(add,zero);
  const small=(a,b)=>sub(a,b).n<=0n?a:b;
  function rounded(a){const x=mul(a,cent);check(x.n>=0n);return exact(x.n/x.d+(x.n%x.d>=x.d/2n+x.d%2n?1n:0n));}
  function allocate(total,weighted){
    if(!weighted.length){check(total===0n);return {totalCents:0,weightTotal:0,weightDenominator:1,residual:0,threshold:null,rows:[]};}
    const wd=weighted.reduce((d,r)=>exact((d/gcd(d,r.weight.d))*r.weight.d),1n);
    const parts=weighted.map(r=>({slot:r.slot,weight:exact(r.weight.n*(wd/r.weight.d))}));
    const w=parts.reduce((s,r)=>exact(s+r.weight),0n);check(w>0n);
    for(const p of parts){const n=exact(total*p.weight);p.floor=n/w;p.remainder=n%w;}
    const residual=total-parts.reduce((s,r)=>exact(s+r.floor),0n);
    check(residual>=0n&&residual<BigInt(parts.length));
    const ranked=[...parts].sort((a,b)=>a.remainder===b.remainder?a.slot-b.slot:a.remainder>b.remainder?-1:1);
    const limitRow=residual?ranked[Number(residual)-1]:null;
    let pw=0n,pf=0n,pb=0n;
    const rows=parts.map(r=>{
      const bonus=limitRow&&(r.remainder>limitRow.remainder||r.remainder===limitRow.remainder&&r.slot<=limitRow.slot)?1n:0n;
      pw=exact(pw+r.weight);pf=exact(pf+r.floor);pb=exact(pb+bonus);
      return {slot:r.slot,weight:Number(r.weight),floorCents:Number(r.floor),remainder:Number(r.remainder),bonus:Number(bonus),
        cents:Number(exact(r.floor+bonus)),prefixWeight:Number(pw),prefixFloor:Number(pf),prefixBonus:Number(pb)};
    });
    check(pb===residual&&pf+pb===total);
    return {totalCents:Number(total),weightTotal:Number(w),weightDenominator:Number(wd),residual:Number(residual),
      threshold:limitRow?{remainder:Number(limitRow.remainder),slot:limitRow.slot}:null,rows};
  }
  function exchange(p,goods) {
    check(['USD','USDT'].includes(p.payment));
    const usd=positive(decimal(p.usd));
    if(p.payment==='USD')return {fx:usd,usd,feeARS:zero,proof:null};
    const ratio=positive(decimal(p.usdtPerUsd)), rate=positive(decimal(p.usdt)), fee=optional(p.fee),balance=optional(p.balance);
    const tokens=positive(add(mul(goods,ratio),fee)), used=small(balance,tokens);
    check(['current','historic'].includes(p.valuation));
    const held=p.valuation==='historic'&&used.n>0n?positive(decimal(p.historic)):rate;
    const cost=add(mul(sub(tokens,used),rate),mul(used,held)), effective=div(cost,tokens);
    return {fx:mul(effective,ratio),usd,feeARS:mul(fee,effective),proof:{ratio:encode(ratio),rate:encode(rate),held:encode(held),balance:encode(balance),fee:encode(fee),tokens:encode(tokens),used:encode(used),cost:encode(cost),effective:encode(effective)}};
  }
  function shipping(p,mode,usd){
    if(mode==='onsite')return decimal(p.tripTotalARS);
    const components=['logisticsARS','transportARS','courierARS'];
    if(components.some(key=>Object.hasOwn(p,key)))return fraction(rounded(sum(components.map(key=>optional(p[key])))),100n);
    if(Object.hasOwn(p,'remoteTotalARS'))return decimal(p.remoteTotalARS);
    return add(mul(decimal(p.shippingInsuredUSD),usd),optional(p.remoteOther));
  }
  function quote({rows,extras,parameters:p,chosen}){
    check(Array.isArray(rows)&&Array.isArray(extras)&&p&&['remote','onsite'].includes(chosen));
    const slots=[];
    for(const [source,list]of [['sale',rows],['stock',extras]]){
      check(Object.keys(list).length===list.length);
      for(const [index,row]of list.entries()){
        check(row&&['local','stock','exterior'].includes(row.method)&&!(source==='stock'&&row.method==='stock'));
        if(row.purchaseExcluded===true||row.method==='stock')continue;
        const qty=decimal(row.qty);
        if(qty.n===0n){check(source==='sale');continue;}
        const price=positive(decimal(row.agreed));
        slots.push({slot:slots.length,source,index,method:row.method,qty,price,weight:mul(qty,price)});
      }
    }
    const foreign=slots.filter(r=>r.method==='exterior'), extStock=foreign.filter(r=>r.source==='stock');
    const fx=foreign.length?exchange(p,sum(foreign.map(r=>r.weight))):{fx:zero,usd:zero,feeARS:zero,proof:null};
    const mainShipping=foreign.length?shipping(p,chosen,fx.usd):zero;
    const general=allocate(rounded(add(mainShipping,fx.feeARS)),foreign);
    const extraInput=optional(p.extraLogisticsUSD);
    const extrasAllocation=allocate(extraInput.n?rounded(mul(extraInput,positive(decimal(p.usd)))):0n,extStock);
    const normal=new Map(general.rows.map(r=>[r.slot,r.cents])),extra=new Map(extrasAllocation.rows.map(r=>[r.slot,r.cents]));
    const lines=slots.map(r=>{
      const converted=r.method==='exterior'?mul(r.weight,fx.fx):r.weight,base=rounded(converted),
        logisticsCents=normal.get(r.slot)||0,extraLogisticsCents=extra.get(r.slot)||0;
      return {slot:r.slot,source:r.source,index:r.index,method:r.method,units:encode(r.qty),unitPriceBase:encode(r.price),
        converted:encode(converted),baseCents:Number(base),logisticsCents,extraLogisticsCents,landedCents:Number(exact(base+BigInt(logisticsCents)+BigInt(extraLogisticsCents)))};
    });
    return {fx:encode(fx.fx),exchange:fx.proof,shipping:encode(mainShipping),feeARS:encode(fx.feeARS),general,extras:extrasAllocation,rows:lines};
  }
  function survivingAtCost(quantity,unit){
    return Number(rounded(mul(decimal(quantity),decimal(unit))));
  }
  return Object.freeze({quote,decimal,encode,decoded,survivingAtCost});
});

},"cotizador/commercial-models/commercial-money.v1.js":function(module,exports,require){
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SVCommercialMoney = api;
})(typeof window === 'object' ? window : globalThis, function () {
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
});

},"cotizador/commercial-pages-projections.js":function(module,exports,require){
'use strict';
const M=require('./commercial-pages-model'),Index=require('./payment-membership-index'),Own=require('./commercial-ownership'),Matcher=require('./payment-membership-matcher'),crypto=require('crypto');
const same=(a,b)=>require('./labor-guard').canonical(a)===require('./labor-guard').canonical(b);
const InstallationDisplay=require('./ot-installation-display-delta');
function refs(s){if(!s)return[];const r=Matcher.saleReferences(s);return Object.entries(r).flatMap(([kind,values])=>values.map(v=>kind+'/'+M.hash(v)));}
function recordIds(patch,domain){const found=new Set();for(const p of Object.keys(patch)){if(p==='sisventas'||p==='sisventas/'+domain)throw Error('La proyección comercial requiere registros individuales.');const a=p.split('/');if(a[0]==='sisventas'&&a[1]===domain&&a[2])found.add(a[2]);}return found;}
// Resolve only the points the serial model is about to consume. Keep its
// arithmetic and iteration order, and never use this reader for final checks.
async function groupPoints(paths,raw){
 const {pool}=require('./payment-snapshot');
 const values=await pool(paths,async path=>{
  try{return await raw(path);}catch(error){throw error||Error('Falta una lectura del listado comercial.');}
 },6);
 const points=new Map(paths.map((path,i)=>[path,values[i]]));
 return path=>points.has(path)?points.get(path):raw(path);
}
async function augment({patch,raw,get,targetDelete=false}){if(!Object.keys(patch).some(p=>/^sisventas\/(ventas|pagos|presupuestos)(\/|$)/.test(p)||p==='sisventas'))return;const config=await raw('sv_commercial_pages_config');if(config?.ready!==true)return;if(config.schema!==1)throw Error('La configuración del listado comercial requiere revisión.');const coverage=await raw(M.ROOT+'/coverage');if(coverage?.ready!==true||coverage.schema!==1||coverage.generation!==config.generation||!Number.isSafeInteger(coverage.revision))throw Error('La cobertura comercial no está lista.');
 if(config.nativeCollectionsReady===true&&(config.nativeCollectionsSchema!==1||coverage.nativeCollectionsSchema!==1))throw Error('La cobertura nativa de Cobranzas no está completa.');
 const saleKeys=recordIds(patch,'ventas'),paymentKeys=recordIds(patch,'pagos'),saleSources=new Map(),rowCache=new Map(),refDelta=new Map();
 const budgetKeys=recordIds(patch,'presupuestos');
 for(const id of budgetKeys){
  const before=await raw('sisventas/presupuestos/'+id),after=await get('sisventas/presupuestos/'+id),ownerFields=['responsableUid','creadaPorUid','creadoPorUid','usuarioUid','empleadoUid','creadaPor','creadoPor','createdBy','usuario','empleado'];
  if(before&&after&&ownerFields.every(k=>same(before[k]??null,after[k]??null)))continue;
  const linked=await raw(M.ROOT+'/budgetSales/'+M.hash(id));for(const [sale,v]of Object.entries(linked||{}))if(v===true){const source=await get('sisventas/ventas/'+sale);if(source&&!Object.hasOwn(source,'responsableUid'))saleKeys.add(sale);}
 }
 if(saleKeys.size===0&&paymentKeys.size===0)return;

 // Metadata-only sale changes do not need to download or rewrite related payments.
 // Compare the full before/after images excluding only these non-economic fields.
 if(paymentKeys.size===0&&saleKeys.size>0&&!Object.keys(patch).some(p=>p.startsWith('sisventas/presupuestos/'))){
  const ignored=new Set(['audit','estadoInst','observaciones','obs','factura','emisionesFiscales','facturaAnulada','fechaAnulacionFiscal','facturaAnuladaPor','notaCredito','idNotaCredito','historialFiscal']),economic=s=>Object.fromEntries(Object.entries(s||{}).filter(([k])=>!ignored.has(k)));
  const changes=[];let safe=true;
  for(const id of saleKeys){const before=await raw('sisventas/ventas/'+id),after=await get('sisventas/ventas/'+id),old=await raw(M.ROOT+'/records/sales/'+id);if(!before||!after||!old||!same(economic(before),economic(after))){safe=false;break;}
   const row={...old,installation:String(after.estadoInst||'').slice(0,60),invoiced:!!after.factura,notes:String(after.observaciones||after.obs||'').slice(0,2000),...M.displayFields(after)};
   if(!same(row,old))changes.push({kind:'sales',key:id,before:old,after:row});
  }
  if(safe){if(changes.length){const revision=coverage.revision+1;if(!Number.isSafeInteger(revision))throw Error('Secuencia comercial agotada.');Object.assign(patch,config.nativeCollectionsReady!==true&&InstallationDisplay.plan(changes,M)||await M.delta(changes,{read:raw,generation:coverage.generation,revision,nativeCollections:config.nativeCollectionsReady===true&&config.nativeCollectionsSchema===1}));patch[M.ROOT+'/coverage']={...coverage,revision};}return;}
 }

 const readSale=async id=>{if(!saleSources.has(id))saleSources.set(id,await get('sisventas/ventas/'+id));return saleSources.get(id);};
 for(const id of saleKeys){const before=await raw('sisventas/ventas/'+id),after=await readSale(id);if(before?.presupuestoFbKey)patch[M.ROOT+'/budgetSales/'+M.hash(String(before.presupuestoFbKey))+'/'+id]=null;if(after?.presupuestoFbKey)patch[M.ROOT+'/budgetSales/'+M.hash(String(after.presupuestoFbKey))+'/'+id]=true;for(const r of refs(before?{...before,fbKey:id}:null))refDelta.set(r+'/'+id,null);for(const r of refs(after?{...after,fbKey:id}:null))refDelta.set(r+'/'+id,true);}
 async function relatedSale(p){if(!p)return null;const r=Matcher.paymentReferences(p),candidates=new Set();for(const [kind,values]of Object.entries(r)){if(!Array.isArray(values))continue;for(const value of values){const bucket=kind+'/'+M.hash(value),data={...await raw(M.ROOT+'/saleRefs/'+bucket)};for(const [path,v]of refDelta)if(path.startsWith(bucket+'/')){const id=path.slice(bucket.length+1);if(v)data[id]=true;else delete data[id];}for(const[id,v]of Object.entries(data))if(v===true)candidates.add(id);}}
 const matches=[];for(const id of candidates){const s=await readSale(id);if(s&&Matcher.belongsToSale(p,{...s,fbKey:id}))matches.push(id);}if(matches.length>1)throw Error('El cobro tiene referencias ambiguas.');return matches[0]||null;}
 for(const id of paymentKeys){const old=await raw(M.ROOT+'/records/payments/'+id);if(old?.saleKey)saleKeys.add(old.saleKey);const next=await get('sisventas/pagos/'+id),sale=await relatedSale(next);if(sale)saleKeys.add(sale);}
 let people;async function owner(s,id,old){
  if(Object.hasOwn(s,'responsableUid'))return M.key(s.responsableUid)?s.responsableUid:'';
  // Match the canonical commercial reader: linked budget precedes legacy authors.
  const budget=s.presupuestoFbKey?await get('sisventas/presupuestos/'+s.presupuestoFbKey):null,candidate=budget||s,domain=budget?'presupuestos':'ventas';
  if(Object.hasOwn(candidate,'responsableUid'))return M.key(candidate.responsableUid)?candidate.responsableUid:'';
  if(!people)people=Own.profiles(await raw('sv_usuarios'),await raw('sv_chat_roles'));
  return Own.owner(candidate,domain,people)||'';
 }
 async function clientKey(s,before,old){
  if(old?.clientKey&&['clientePrincipalKey','clienteFbKey','clienteKey','clienteId','idCliente','cliente'].every(k=>same(before?.[k]??null,s[k]??null)))return old.clientKey;
  if(s.clientePrincipalKey)return String(s.clientePrincipalKey);
  const ref=s.clienteFbKey||s.clienteKey;if(ref&&M.key(String(ref))){const index=await get('sisventas/clientes_unificados_indice/'+ref);if(index?.clienteKey)return String(index.clienteKey);}
  return M.clientIdentity(s);
 }
 const changes=[],allPayments=new Map();for(const id of saleKeys){const before=await raw('sisventas/ventas/'+id),source=await readSale(id),old=await raw(M.ROOT+'/records/sales/'+id);if(before&&!old)throw Error('Falta una venta en el listado preparado.');const candidateKeys=new Set(paymentKeys);
 const singleDelete=targetDelete&&saleKeys.size===1&&!paymentKeys.size&&before&&!source;
 const bucketRead=singleDelete?await groupPoints(Index.queryPaths({...before,fbKey:id}),raw):raw;
 for(const s of [before,source])if(s)for(const path of Index.queryPaths({...s,fbKey:id})){const bucket=await bucketRead(path);for(const[k,v]of Object.entries(bucket||{}))if(v===true)candidateKeys.add(k);}
 const related=[];for(const k of candidateKeys){let p;if(allPayments.has(k))p=allPayments.get(k);else{p=await get('sisventas/pagos/'+k);allPayments.set(k,p);}if(p&&[before,source].some(s=>s&&Matcher.belongsToSale(p,{...s,fbKey:id})))paymentKeys.add(k);if(p&&source&&Matcher.belongsToSale(p,{...source,fbKey:id}))related.push({...p,fbKey:k});}
 const row=source?M.saleRow(id,source,related,{ownerUid:await owner(source,id,old),clientKey:await clientKey(source,before,old)}):null;rowCache.set(id,row);changes.push({kind:'sales',key:id,before:old,after:row});}
 for(const id of paymentKeys){const source=allPayments.has(id)?allPayments.get(id):await get('sisventas/pagos/'+id),before=await raw('sisventas/pagos/'+id),old=await raw(M.ROOT+'/records/payments/'+id);if(before&&!old)throw Error('Falta un cobro en el listado preparado.');const idSale=await relatedSale(source),sale=idSale?(rowCache.get(idSale)||await raw(M.ROOT+'/records/sales/'+idSale)):null;changes.push({kind:'payments',key:id,before:old,after:source?M.paymentRow(id,source,sale,{nativeCollections:config.nativeCollectionsReady===true&&config.nativeCollectionsSchema===1,related:idSale?Array.from(allPayments,([fbKey,payment])=>payment?{...payment,fbKey}:null).filter(payment=>payment&&Matcher.belongsToSale(payment,{...saleSources.get(idSale),fbKey:idSale})):[]}):null});}
 const revision=coverage.revision+1;if(!Number.isSafeInteger(revision))throw Error('Secuencia comercial agotada.');
 let read=raw;
 if(targetDelete&&changes.length===1&&changes[0].kind==='sales'&&changes[0].before&&!changes[0].after){
  const row=changes[0].before;
  const paths=M.scopes(row.ownerUid).flatMap(scope=>[
   M.ROOT+'/totals/'+scope,M.ROOT+'/clients/'+scope+'/'+M.hash(row.clientKey)
  ]);
  read=await groupPoints(paths,raw);
 }
 Object.assign(patch,await M.delta(changes,{read,generation:coverage.generation,revision,nativeCollections:config.nativeCollectionsReady===true&&config.nativeCollectionsSchema===1}));for(const[p,v]of refDelta)patch[M.ROOT+'/saleRefs/'+p]=v;patch[M.ROOT+'/coverage']={...coverage,scopes:{...coverage.scopes,...Object.fromEntries(changes.flatMap(c=>c.after?M.scopes(c.after.ownerUid):[]).map(k=>[k,true]))},revision,sales:coverage.sales+changes.filter(c=>c.kind==='sales').reduce((n,c)=>n+Number(!!c.after)-Number(!!c.before),0),payments:coverage.payments+changes.filter(c=>c.kind==='payments').reduce((n,c)=>n+Number(!!c.after)-Number(!!c.before),0)};
}
async function prepare(input){input={...input,sales:structuredClone(input.sales||{}),payments:structuredClone(input.payments||{})};const built=await M.build(input);for(const[id,s]of Object.entries(input.sales||{})){for(const r of refs({...s,fbKey:id}))built.patch[M.ROOT+'/saleRefs/'+r+'/'+id]=true;if(s.presupuestoFbKey)built.patch[M.ROOT+'/budgetSales/'+M.hash(String(s.presupuestoFbKey))+'/'+id]=true;}
 // Offline receipt from the SAME canonical build, not from an arbitrary pair of snapshots.
 // Never written to RTDB. No second calculation of historical money or ownership.
 const hash=value=>require('./labor-guard').digest(Index.normalizeRtdb(value)),rows={sales:{},payments:{}};
 for(const kind of ['sales','payments']){const prefix=M.ROOT+'/records/'+kind+'/';for(const[path,row]of Object.entries(built.patch))if(path.startsWith(prefix))rows[kind][path.slice(prefix.length)]=row;}
 built.activitySnapshot=Object.freeze({schema:1,kind:'canonical-pages-build-snapshot',salesHash:hash(input.sales||{}),paymentsHash:hash(input.payments||{}),rowsHash:hash(rows),coverageHash:hash(built.coverage)});
 return built;
}
module.exports={augment,prepare,refs};

},"cotizador/commercial-pages-model.js":function(module,exports,require){
'use strict';
const crypto=require('node:crypto'),Money=require('./commercial-models/commercial-money'),Sales=require('./commercial-models/sales-read-model'),Matcher=require('./payment-membership-matcher');
const Search=require('./commercial-models/sales-search-model'),CollectionSearch=require('./commercial-models/collection-search-model'),NativePayment=require('./native-payment-summary');
const CreatorLatest=require('./commercial-creator-latest');
const ROOT='sv_commercial_pages/v1',SCHEMA=1,PAGE_SIZE=50;
const fail=m=>Object.assign(Error(m),{statusCode:503,code:'SV_COMMERCIAL_PAGES_NOT_READY'});
const key=v=>typeof v==='string'&&v.length>0&&Buffer.byteLength(v)<=768&&!/[.#$\[\]\/\x00-\x1f\x7f]/.test(v)&&!['__proto__','constructor','prototype'].includes(v);
const hash=v=>crypto.createHash('sha256').update(String(v)).digest('hex');
const cents=v=>Money.cents(Money.decimal(parseFloat(v)||0));
function date(value,stamp){let s=String(value||'').trim(),m=s.match(/^(\d{4})-(\d{2})-(\d{2})/);if(!m){const d=s.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{2}|\d{4})$/);if(d)m=[null,d[3].length===2?'20'+d[3]:d[3],d[2].padStart(2,'0'),d[1].padStart(2,'0')];}if(m){const n=Date.UTC(+m[1],+m[2]-1,+m[3]),d=new Date(n);if(d.getUTCFullYear()===+m[1]&&d.getUTCMonth()===+m[2]-1&&d.getUTCDate()===+m[3])return m[1]+'-'+m[2]+'-'+m[3];}if(Number.isFinite(Number(stamp))&&Number(stamp)>0)return new Intl.DateTimeFormat('en-CA',{timeZone:'America/Argentina/Buenos_Aires',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(Number(stamp)));return '0000-00-00';}
const activePayment=p=>!!p&&!p.anulado&&String(p.estado||'').toLowerCase()!=='anulado';
const cancelled=s=>s?.anulada===true||['anulada','anulado','cancelada','cancelado'].includes(String(s?.estado||s?.estadoPago||'').toLowerCase());
const scopes=uid=>['all',...(uid&&key(uid)?['u_'+uid]:[])];
function orderKey(row){const day=99999999-Number(row.date.replace(/-/g,''));return String(day).padStart(8,'0')+'_'+Buffer.from(row.key,'utf8').toString('hex');}
const safe=(value,max=300)=>String(value??'').slice(0,max);
function clientIdentity(s){return String(s.clientePrincipalKey||s.clienteFbKey||s.clienteKey||s.clienteId||s.idCliente||s.idClienteOriginal||safe(s.cliente||'Sin cliente').trim());}
// Same creator semantics as ventaResponsableComercialReporte, not ownership/display author.
function reportCreator(venta){
 venta=venta||{};const autores=[venta.creadaPor,venta.creadoPor,venta.usuario,venta.createdBy],creador=autores.map(valor=>String(valor||'').trim()).find(Boolean);if(creador)return creador;
 const creacion=(Array.isArray(venta.audit)?venta.audit:[]).find(registro=>registro&&String(registro.usuario||'').trim()&&/^(?:venta\s+(?:adicional\s+)?cread[ao]\b|cread[ao]\b)/i.test(String(registro.accion||'').trim())&&!/^sistema$/i.test(String(registro.usuario).trim()));return creacion?String(creacion.usuario).trim():'';
}
const monthKey=v=>typeof v==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(v);
const creatorKey=label=>hash(JSON.stringify(label));
function creatorFields(s){
 try{const raw=s.fecha||'',month=typeof raw==='string'?raw.slice(0,7):null;return {creatorHash:creatorKey(reportCreator(s)),creatorMonth:monthKey(month)?month:null,creatorDateInvalid:typeof raw!=='string'&&!Array.isArray(raw)};}
 catch(_){return {creatorHash:null,creatorMonth:null,creatorDateInvalid:false};}
}
function displayFields(s){return{invoiceCae:safe(s.factura?.cae,32),noteCreditCae:safe(s.notaCredito?.cae,32),authorUid:safe(s.creadorOriginalUid||s.creadaPorUid||s.creadoPorUid||s.usuarioUid,128),assignedName:safe(s.responsableNombre,160),...creatorFields(s),creatorOrder:CreatorLatest.evidence(s)};}
function saleRow(id,s,payments,{ownerUid='',clientKey}={}){if(!s)return null;if(!key(id))throw fail('Clave de venta inválida.');const globals=payments.filter(p=>Matcher.belongsToSale(p,{...s,fbKey:id})),embedded=(Array.isArray(s.pagos)?s.pagos:[]).filter(activePayment);const selected=globals.length?globals.filter(activePayment):embedded;const paid=globals.length||selected.length?selected.reduce((a,p)=>a+cents(p.monto??p.importe),0):cents(s.totalPagado||s.pagado||s.montoPagado);const hasTotal=['total','totalVenta','importe','monto'].some(k=>s[k]!=null),total=cents(hasTotal?Sales.storedSaleTotal(s):Sales.saleTotal(s)),tax=cents(s.iva||0);const row={...(key(s.presupuestoFbKey)?{presupuestoFbKey:s.presupuestoFbKey}:{}),...(key(s.conversionId)?{conversionId:s.conversionId}:{}),key:id,_svPagedSummary:true,paymentSource:globals.length?'global':selected.length?'embedded':'legacy',clientRecordKey:safe(s.clienteFbKey||s.clienteKey,128),references:Matcher.saleKeys({...s,fbKey:id}).exactas,number:safe(s.id||s.numero||id,128),date:date(s.fechaOrden||s.fecha,s.ts),client:safe(s.cliente||'Sin cliente'),clientKey:clientKey||clientIdentity(s),ownerUid:ownerUid||'',author:safe(s.creadorOriginalNombre||s.creadaPor||s.creadoPor||s.usuario||s.empleado,160),totalCents:total,netCents:total-tax,ivaCents:tax,paidCents:paid,balanceCents:cancelled(s)?0:Math.max(0,total-Math.min(total,paid)),cancelled:cancelled(s),status:total===0?'sin_cargo':paid>=total?'pago_total':paid>0?'seniado':'pendiente_pago',installation:safe(s.estadoInst,60),invoiced:!!s.factura,notes:safe(s.observaciones||s.obs,2000)};Object.assign(row,displayFields(s));row.sort=orderKey(row);return row;}
function paymentRow(id,p,sale,{nativeCollections=false,related=[]}={}){if(!p)return null;if(!key(id))throw fail('Clave de cobro inválida.');const row={key:id,_svPagedSummary:true,saleKey:sale?.key||'',saleNumber:sale?.number||safe(p.venta||p.ventaId||p.idVenta,128),client:safe(p.cliente||sale?.client||'Sin cliente'),ownerUid:sale?.ownerUid||'',date:date(p.fecha||p.fechaPago,p.ts),amountCents:cents(p.monto??p.importe),cancelled:!activePayment(p),medium:safe(p.medio||p.medioPago,160),reference:safe(p.referencia||p.ref,500),hasReceipt:!!(p.comprobanteRef||p.comprobanteAdjunto||p.comprobante)};row.sort=orderKey(row);if(nativeCollections)Object.assign(row,NativePayment.enrich(id,p,sale,related,date));return row;}
function emptyMeta(generation){return{schema:SCHEMA,generation,revision:0,sales:0,payments:0,activeSales:0,activePayments:0,debtCents:0,debtorCount:0,days:{},creatorLatestSchema:1,creatorMonthsSchema:1,creatorMonthsRecords:0,creatorMonths:{}};}
const emptyDay=()=>({salesCents:0,netCents:0,ivaCents:0,sales:0,paidCents:0,payments:0});
const collectionMeta=m=>{const {creatorLatestSchema,creatorMonthsSchema,creatorMonthsRecords,creatorMonths,...rest}=m;return rest;};
const clone=v=>v==null?null:structuredClone(v);
function validateMeta(m){if(!m||m.schema!==SCHEMA||!key(m.generation)||!Number.isSafeInteger(m.revision)||m.revision<0||(m.days!=null&&typeof m.days!=='object'))throw fail('El resumen comercial todavía no está preparado.');for(const f of ['sales','payments','activeSales','activePayments','debtCents','debtorCount'])if(!Number.isSafeInteger(m[f])||m[f]<0)throw fail('El resumen comercial requiere revisión.');if(!m.days&&(m.activeSales>0||m.activePayments>0))throw fail('Faltan los totales por fecha.');m.days=m.days||{};return m;}
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
function creatorBook(value,sales,expected){
 const book=value??{};if(!object(book))throw fail('El contador por creador requiere preparación.');let total=0;
 for(const [id,b]of Object.entries(book)){if(!/^[a-f0-9]{64}$/.test(id)||!object(b)||!object(b.months??{})||!Number.isSafeInteger(b.invalidDates)||b.invalidDates<0)throw fail('El contador por creador requiere revisión.');total+=b.invalidDates;for(const [month,n]of Object.entries(b.months??{})){if(!monthKey(month)||!Number.isSafeInteger(n)||n<1)throw fail('El mes por creador requiere revisión.');total+=n;}}
 if(!Number.isSafeInteger(expected)||expected<0||!Number.isSafeInteger(total)||total!==expected||total>sales)throw fail('El contador por creador excede la cobertura.');return book;
}
function creatorDelta(m,row,sign){
 if(m.creatorMonthsSchema!==1)return;
 try{const book=creatorBook(m.creatorMonths,m.sales-sign,m.creatorMonthsRecords),month=row.creatorMonth??null;if(!/^[a-f0-9]{64}$/.test(row.creatorHash)||typeof row.creatorDateInvalid!=='boolean'||month!==null&&!monthKey(month)||row.creatorDateInvalid&&month!==null)throw fail('Falta evidencia del creador.');
  if(row.creatorDateInvalid||month!==null){const b=book[row.creatorHash]??={months:{},invalidDates:0};b.months??={};if(row.creatorDateInvalid)b.invalidDates+=sign;else{const n=(b.months[month]||0)+sign;if(n===0)delete b.months[month];else b.months[month]=n;}if(b.invalidDates===0&&!Object.keys(b.months).length)delete book[row.creatorHash];}
  const expected=m.creatorMonthsRecords+sign*Number(row.creatorDateInvalid||month!==null);creatorBook(book,m.sales,expected);m.creatorMonthsRecords=expected;m.creatorMonths=book;
 }catch(_){m.creatorMonthsSchema=0;delete m.creatorMonthsRecords;delete m.creatorMonths;}
}
function creatorMonthCount(meta,{creator,month}={}){
 const m=validateMeta(clone(meta));if(typeof creator!=='string'||!monthKey(month)||m.creatorMonthsSchema!==1)throw fail('El resumen mensual por creador todavía no está preparado.');const b=creatorBook(m.creatorMonths,m.sales,m.creatorMonthsRecords)[creatorKey(creator)];if(b?.invalidDates)throw fail('La fecha histórica del creador requiere revisión.');return b?.months?.[month]||0;
}
async function delta(changes,{read,generation,revision,nativeCollections=false}={}){const patch={},metas=new Map(),clients=new Map();async function meta(scope){if(!metas.has(scope)){const old=await read(ROOT+'/totals/'+scope);const m=old?clone(validateMeta(old)):emptyMeta(generation);if(m.generation!==generation)throw fail('Cambió la generación del listado.');m.revision=revision;metas.set(scope,m);}return metas.get(scope);}
 for(const c of changes){if(nativeCollections){if(c.kind==='payments')for(const [row,sign]of [[c.before,-1],[c.after,1]])if(row?.groupKey)patch[ROOT+'/paymentGroups/'+hash(row.groupKey)+'/'+row.key]=sign>0?true:null;for(const [row,sign]of [[c.before,-1],[c.after,1]])if(row){const kind=c.kind==='sales'?'collection':'payments',projected=kind==='collection'?CollectionSearch.collection(row):row;const previous=sign>0?c.before:c.after,prior=previous&&(kind==='collection'?CollectionSearch.collection(previous):previous);if(kind==='collection')patch[ROOT+'/records/collection/'+row.key]=sign>0?{...projected,nativeSchema:1}:null;if(!prior||prior.sort!==projected.sort||JSON.stringify(CollectionSearch.terms(prior,kind))!==JSON.stringify(CollectionSearch.terms(projected,kind)))for(const term of CollectionSearch.terms(projected,kind))patch[ROOT+'/search/'+kind+'/'+term+'/'+row.sort]=sign>0?row.key:null;}}if(!['sales','payments'].includes(c.kind)||!key(c.key))throw fail('Cambio comercial inválido.');patch[ROOT+'/records/'+c.kind+'/'+c.key]=c.after||null;for(const [row,sign]of [[c.before,-1],[c.after,1]]){if(!row)continue;for(const scope of scopes(row.ownerUid)){patch[ROOT+'/pages/'+scope+'/'+c.kind+'/'+row.sort]=sign>0?row:null;if(c.kind==='sales'){const previous=sign>0?c.before:c.after;const unchanged=previous&&previous.sort===row.sort&&previous.ownerUid===row.ownerUid&&JSON.stringify(Search.terms(previous))===JSON.stringify(Search.terms(row));if(!unchanged)for(const term of Search.terms(row))patch[ROOT+'/search/'+scope+'/'+term+'/'+row.sort]=sign>0?row.key:null;}if(c.kind==='sales')for(const ref of row.references||[row.key,row.number])patch[ROOT+'/lookup/'+scope+'/'+hash(ref)+'/'+row.key]=sign>0?true:null;if(scope==='all'&&c.kind==='sales')patch[ROOT+'/pages/all/collection/'+row.sort]=sign>0?{...CollectionSearch.collection(row),...(nativeCollections?{nativeSchema:1}:{})}:null;const m=await meta(scope);m[c.kind]+=sign;if(c.kind==='sales'){creatorDelta(m,row,sign);if(!row.creatorOrder||m.creatorMonthsSchema!==1)m.creatorLatestSchema=0;if(row.creatorMonth&&row.creatorHash){const path=ROOT+'/creatorMonths/'+scope+'/'+row.creatorHash+'/'+row.creatorMonth+'/'+row.key;patch[path]=sign>0&&row.creatorOrder?{...row.creatorOrder,key:row.key,creatorHash:row.creatorHash,creatorMonth:row.creatorMonth}:null;}}const day=m.days[row.date]||(m.days[row.date]=emptyDay());if(c.kind==='sales'){if(!row.cancelled){m.activeSales+=sign;for(const f of ['salesCents','netCents','ivaCents'])day[f]+=sign*row[f==='salesCents'?'totalCents':f];day.sales+=sign;}const id=scope+'/'+hash(row.clientKey),path=ROOT+'/clients/'+id;if(!clients.has(id)){const value=Number(await read(path))||0;clients.set(id,{before:value,next:value});}clients.get(id).next+=sign*row.balanceCents;}else if(!row.cancelled){m.activePayments+=sign;day.paidCents+=sign*row.amountCents;day.payments+=sign;}}}}
 for(const [id,c]of clients){if(!Number.isSafeInteger(c.next)||c.next<0)throw fail('El saldo histórico no coincide con el índice.');patch[ROOT+'/clients/'+id]=c.next||null;const scope=id.split('/')[0],m=await meta(scope);m.debtCents+=c.next-c.before;m.debtorCount+=Number(c.next>0)-Number(c.before>0);}
 for(const[scope,m]of metas){for(const[k,d]of Object.entries(m.days)){if(Object.values(d).every(v=>v===0))delete m.days[k];else if(!Object.values(d).every(v=>Number.isSafeInteger(v)&&v>=0))throw fail('Un total comercial no coincide.');}validateMeta(m);patch[ROOT+'/totals/'+scope]=m;if(scope==='all')patch[ROOT+'/collectionTotals']={...collectionMeta(m),days:Object.fromEntries(Object.entries(m.days).map(([day,v])=>[day,{salesCents:v.salesCents,sales:v.sales,paidCents:v.paidCents,payments:v.payments}]))};}return patch;}
async function build({sales={},payments={},owner=()=>'',clientKey=clientIdentity,generation='fixture-generation-1',nativeCollections=false}={}){const rows={},changes=[];for(const[id,s]of Object.entries(sales)){rows[id]=saleRow(id,s,Object.entries(payments).map(([fbKey,p])=>({...p,fbKey})),{ownerUid:owner(s,id),clientKey:clientKey(s,id)});changes.push({kind:'sales',key:id,before:null,after:rows[id]});}for(const[id,p]of Object.entries(payments)){const matches=Object.entries(sales).filter(([k,s])=>Matcher.belongsToSale(p,{...s,fbKey:k}));if(matches.length>1)throw fail('Un cobro tiene referencias ambiguas; no se prepara un resumen incompleto.');changes.push({kind:'payments',key:id,before:null,after:paymentRow(id,p,matches.length?rows[matches[0][0]]:null,{nativeCollections,related:matches.length?Object.entries(payments).filter(([key,payment])=>Matcher.belongsToSale(payment,{...matches[0][1],fbKey:matches[0][0]})).map(([fbKey,payment])=>({...payment,fbKey})):[]})});}const patch=await delta(changes,{read:async()=>null,generation,revision:1,nativeCollections});patch[ROOT+'/coverage']={schema:SCHEMA,generation,revision:1,ready:true,sales:Object.keys(sales).length,payments:Object.keys(payments).length,...(nativeCollections?{nativeCollectionsSchema:1}:{}),scopes:Object.fromEntries(['all',...Object.values(rows).flatMap(r=>scopes(r.ownerUid))].map(k=>[k,true]))};if(!patch[ROOT+'/totals/all'])patch[ROOT+'/totals/all']={...emptyMeta(generation),revision:1};if(!patch[ROOT+'/collectionTotals'])patch[ROOT+'/collectionTotals']={...collectionMeta(patch[ROOT+'/totals/all'])};return{patch,coverage:patch[ROOT+'/coverage']};}
function dashboard(meta,day){validateMeta(meta);const today=meta.days[day]||emptyDay(),month=day.slice(0,7),monthly=Object.entries(meta.days).filter(([d])=>d.startsWith(month)).reduce((a,[,d])=>{for(const k of Object.keys(a))a[k]+=d[k];return a},emptyDay());return{today,monthly,debtCents:meta.debtCents,debtorCount:meta.debtorCount,totalSales:meta.sales,totalPayments:meta.payments};}
module.exports={creatorMonthCount,displayFields,ROOT,SCHEMA,PAGE_SIZE,key,hash,date,scopes,orderKey,saleRow,paymentRow,emptyMeta,validateMeta,delta,build,dashboard,clientIdentity,activePayment};

},"cotizador/commercial-models/sales-read-model.js":function(module,exports,require){
(function (root, factory) {
  var identity = typeof module === 'object' && module.exports
    ? require('./identity-index.js')
    : root.SisVentas.V3.Identity;
  var economics = typeof module === 'object' && module.exports
    ? require('./budget-read-model.js')
    : root.SisVentas.V3.BudgetReadModel;
  var money = typeof module === 'object' && module.exports ? require('./commercial-money.js') : root.SVCommercialMoney;
  var api = factory(identity, economics, money);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else {
    root.SisVentas = root.SisVentas || {};
    root.SisVentas.V3 = root.SisVentas.V3 || {};
    root.SisVentas.V3.SalesReadModel = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (identity, economics, money) {
  'use strict';

  var saleDefinition = {
    technicalField: 'fbKey',
    businessFields: ['id', 'numero', 'nro', 'codigo', 'idOriginal', 'numeroOriginal', 'ventaIdOriginal'],
    nameFields: []
  };

  var paymentRelation = {
    technicalFields: ['ventaFbKey', 'ventaKey', 'ventaGeneradaFbKey', 'ventaOrigenFbKey'],
    businessFields: ['ventaId', 'idVenta', 'venta', 'nroVenta', 'numeroVenta', 'ventaNumero', 'ventaGeneradaId', 'ventaOrigenId'],
    nameFields: []
  };

  function number(value) {
    return economics.parseNumber(value);
  }

  function storedSaleTotal(sale) {
    return number(sale && (sale.total != null ? sale.total
      : sale.totalVenta != null ? sale.totalVenta
        : sale.importe != null ? sale.importe
          : sale.monto));
  }

  function saleEconomic(sale) {
    var source = sale || {};
    var prepared = Object.assign({}, source);
    var hasGeneralPercent = ['descuentoGeneral', 'descuentoPct', 'porcentajeDescuento'].some(function (field) {
      return source[field] !== undefined && source[field] !== null && source[field] !== '';
    });
    if (!hasGeneralPercent && source.descuento !== undefined && source.descuento !== null && source.descuento !== '') {
      var itemSources = Array.isArray(source.items) ? source.items : Object.values(source.items || {});
      var lineDiscount = itemSources.map(economics.normalizeItem).reduce(function (sum, item) {
        return sum + item.discount;
      }, 0);
      prepared.descuentoAmt = Math.max(0, number(source.descuento) - lineDiscount);
      delete prepared.descuento;
    }
    // Sales store the taxable subtotal, while the quotation reader exposes the
    // subtotal before the general discount. Validate the sale against its own
    // field contract instead of treating a legitimate discount as a mismatch.
    delete prepared.subtotal;
    var model = economics.build(prepared);
    // Older sale writers rounded the discount amount before subtracting it.
    // Recognize that exact stored chain; never accept an unexplained cent gap.
    var exactDecimal = function (a, b) {
      try { var x=money.decimal(a), y=money.decimal(b); return x.n*y.d === y.n*x.d; } catch (_) { return false; }
    };
    var exactAmount = function (a, b) { return money.isAmount(a) && money.isAmount(b) && Number(a)>=0 && Number(b)>=0 && exactDecimal(a,b); };
    var present = function (object, field) { return Object.prototype.hasOwnProperty.call(object,field); };
    var historicalLinesExact = function () { return model.items.every(function (item) {
      var raw=item.source, fields=['sub','subtotal','totalItem','importe','total'];
      if (item.conflicts.length || !present(raw,'qty') || !present(raw,'punit') || !fields.some(function (field) { return present(raw,field); })) return false;
      if (!['qty','cantidad','cant','unidades'].every(function (field) { return !present(raw,field) || exactDecimal(raw[field],item.quantity); }) ||
          !['punit','precio','precioUnitario','precio_unitario','precioVenta','unitario','valorUnitario'].every(function (field) { return !present(raw,field) || exactDecimal(raw[field],item.unitNet); }) ||
          !['disc','descuentoPct','porcentajeDescuento','descuento'].every(function (field) { return !present(raw,field) || exactDecimal(raw[field],item.discountPct); })) return false;
      try { if (money.line(raw.qty,raw.punit,raw.disc==null?0:raw.disc)/100 !== item.net) return false; } catch (_) { return false; }
      return fields.every(function (field) { return !present(raw,field) || exactAmount(raw[field],item.net); });
    }); };
    if (!model.ready && model.mode === 'items' && typeof source.conIva === 'boolean' &&
        ['descuento','subtotal','iva','total'].every(function (field) { return money.isAmount(source[field]) && Number(source[field])>=0; }) &&
        source.descuentoGeneral != null && source.descuentoGeneral !== '' && exactDecimal(source.descuentoGeneral,Number(source.descuentoGeneral)) &&
        Number(source.descuentoGeneral) >= 0 && Number(source.descuentoGeneral) <= 100 &&
        ['descuentoPct','porcentajeDescuento'].every(function (field) { return !present(source,field) || exactDecimal(source[field],source.descuentoGeneral); }) &&
        ['ivaPct','tasaIva','porcentajeIva'].every(function (field) { return !present(source,field) || (exactDecimal(source[field],Number(source[field])) && Number(source[field])>=0 && Number(source[field])<=100 && (!source.conIva || exactDecimal(source[field],model.ivaRate))); }) &&
        historicalLinesExact()) {
      var historicalDiscount = money.percentage(model.subtotal, Number(source.descuentoGeneral));
      var historicalBase = money.sum([model.subtotal, -historicalDiscount]);
      if (exactAmount(source.descuento, money.sum([model.lineDiscount, historicalDiscount])) &&
          exactAmount(source.subtotal, historicalBase) &&
          (!present(source,'descuentoAmt') || exactAmount(source.descuentoAmt,historicalDiscount))) {
        var amountBased = Object.assign({}, prepared, { descuentoAmt:historicalDiscount });
        ['descuentoGeneral', 'descuentoPct', 'porcentajeDescuento', 'descuento'].forEach(function (field) { delete amountBased[field]; });
        var historicalModel = economics.build(amountBased);
        if (historicalModel.ready && ['total','totalPresupuesto','importeTotal'].every(function (field) { return !present(source,field) || exactAmount(source[field],historicalModel.total); }) &&
            exactAmount(source.iva, historicalModel.iva)) {
          model = Object.freeze(Object.assign({}, historicalModel, { source:model.source, generalDiscountPct:Number(source.descuentoGeneral) }));
        }
      }
    }
    if (source.subtotal != null && !economics.moneyValuesEqual(number(source.subtotal), model.taxableBase) &&
        !economics.moneyValuesEqual(number(source.subtotal), model.subtotal)) {
      var conflicts = model.conflicts.concat([{kind:'subtotal-mismatch',path:'sale.subtotal',stored:number(source.subtotal),computed:model.taxableBase}]);
      return Object.freeze(Object.assign({},model,{conflicts:Object.freeze(conflicts),ready:false}));
    }
    return model;
  }

  function saleTotalFromEconomic(sale, economic) {
    // The writer rounds each discounted line once. Older readers rounded the
    // discount first, which can subtract an extra cent. Accept only the exact
    // stored line/subtotal/tax chain, never a blanket balance tolerance.
    if (economic.mode === 'items' && sale && Array.isArray(sale.items) && sale.items.length && typeof sale.conIva === 'boolean') {
      var cents = function (v) { return money.cents(money.decimal(v)); };
      var valid = true, sum = 0;
      sale.items.forEach(function (item) {
        var qty = Number(item.qty), price = Number(item.punit), discount = Number(item.disc == null ? 0 : item.disc);
        if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(price) || price < 0 || !Number.isFinite(discount) || discount < 0 || discount > 100 || item.sub == null) { valid = false; return; }
        var line = money.line(item.qty, item.punit, item.disc == null ? 0 : item.disc);
        if (cents(Number(item.sub)) !== line) valid = false;
        sum += line;
      });
      var general = Number(sale.descuentoGeneral == null ? 0 : sale.descuentoGeneral);
      var subtotal = money.discount(sum, general);
      var tax = sale.conIva ? money.vat(subtotal) : 0;
      var stored = storedSaleTotal(sale);
      if (valid && Number.isFinite(general) && general >= 0 && general <= 100 && sale.subtotal != null && sale.iva != null &&
          cents(Number(sale.subtotal)) === subtotal && cents(Number(sale.iva)) === tax && cents(stored) === subtotal + tax &&
          Math.abs(cents(stored) - cents(economic.total)) <= Math.min(5, sale.items.length + 1)) return stored;
    }
    return economic.mode === 'items' ? economic.total : storedSaleTotal(sale);
  }

  function saleTotal(sale) {
    return saleTotalFromEconomic(sale, saleEconomic(sale));
  }

  function paymentAmount(payment) {
    return number(payment && (payment.monto != null ? payment.monto
      : payment.importe != null ? payment.importe
        : payment.total != null ? payment.total
          : payment.pagado));
  }

  function isCancelled(record) {
    var value = identity.normalized(record && record.estado);
    return !!(record && record.anulado === true) || value === 'ANULADO' || value === 'ANULADA' || value === 'CANCELADO';
  }

  function paymentIdentity(payment) {
    var technical = identity.text(payment && (payment.fbKey || payment.key));
    if (technical) return 'KEY|' + technical;
    return [
      'LEGACY',
      identity.text(payment && (payment.fecha || payment.fechaPago || payment.createdAt)),
      paymentAmount(payment),
      identity.normalized(payment && (payment.medio || payment.medioPago || payment.formaPago)),
      identity.text(payment && (payment.ventaFbKey || payment.ventaKey || payment.ventaId || payment.idVenta || payment.venta))
    ].join('|');
  }

  function SalesReadModel(sales, payments) {
    this.sales = Array.isArray(sales) ? sales.slice() : [];
    this.payments = Array.isArray(payments) ? payments.slice() : [];
    this.salesIndex = new identity.IdentityIndex(this.sales, saleDefinition);
    this.paymentsBySaleKey = new Map();
    this.conflicts = [];
    this._buildPayments();
  }

  SalesReadModel.prototype._buildPayments = function () {
    var self = this;
    var seenPayments = new Map();

    this.payments.forEach(function (payment) {
      if (!payment || isCancelled(payment)) return;
      var paymentKey = paymentIdentity(payment);
      if (seenPayments.has(paymentKey)) {
        self.conflicts.push({
          kind: 'duplicate-payment',
          key: paymentKey,
          records: [seenPayments.get(paymentKey), payment]
        });
        return;
      }
      seenPayments.set(paymentKey, payment);

      var resolved = self.salesIndex.resolveRecord(payment, paymentRelation);
      if (resolved.status !== 'found') {
        self.conflicts.push({
          kind: resolved.status === 'ambiguous' ? 'ambiguous-payment-sale' : 'orphan-payment',
          payment: payment,
          resolution: resolved
        });
        return;
      }

      var saleKey = identity.text(resolved.value && resolved.value.fbKey);
      if (!saleKey) {
        self.conflicts.push({
          kind: 'sale-without-technical-key',
          payment: payment,
          sale: resolved.value
        });
        return;
      }

      var bucket = self.paymentsBySaleKey.get(saleKey);
      if (!bucket) {
        bucket = [];
        self.paymentsBySaleKey.set(saleKey, bucket);
      }
      bucket.push(payment);
    });
  };

  SalesReadModel.prototype.resolveSale = function (reference) {
    if (typeof reference === 'string' || typeof reference === 'number') {
      var technical = this.salesIndex.resolveTechnical(reference);
      if (technical.status !== 'missing') return technical;
      return this.salesIndex.resolveBusiness(reference);
    }
    return this.salesIndex.resolveRecord(reference || {}, paymentRelation);
  };

  SalesReadModel.prototype.paymentsFor = function (saleOrReference) {
    var resolved = saleOrReference && saleOrReference.fbKey
      ? this.salesIndex.resolveTechnical(saleOrReference.fbKey)
      : this.resolveSale(saleOrReference);
    if (resolved.status !== 'found') return [];
    return (this.paymentsBySaleKey.get(identity.text(resolved.value.fbKey)) || []).slice();
  };

  SalesReadModel.prototype.paidFor = function (saleOrReference) {
    return this.paymentsFor(saleOrReference).reduce(function (sum, payment) {
      return sum + paymentAmount(payment);
    }, 0);
  };

  SalesReadModel.prototype.summaryFor = function (saleOrReference) {
    var resolved = saleOrReference && saleOrReference.fbKey
      ? this.salesIndex.resolveTechnical(saleOrReference.fbKey)
      : this.resolveSale(saleOrReference);
    if (resolved.status !== 'found') {
      return Object.freeze({
        status: resolved.status,
        sale: null,
        total: 0,
        paid: 0,
        balance: 0,
        payments: Object.freeze([])
      });
    }
    // Reuse within this call only: records and payments can change between reads.
    var economic = saleEconomic(resolved.value);
    var total = saleTotalFromEconomic(resolved.value, economic);
    var payments = this.paymentsFor(resolved.value);
    var paid = payments.reduce(function (sum, payment) {
      return sum + paymentAmount(payment);
    }, 0);
    return Object.freeze({
      status: 'found',
      sale: resolved.value,
      economic: economic,
      total: total,
      paid: paid,
      balance: Math.max(0, total - Math.min(total, paid)),
      payments: Object.freeze(payments)
    });
  };

  SalesReadModel.prototype.audit = function () {
    return {
      sales: this.salesIndex.conflicts(),
      relations: this.conflicts.slice()
    };
  };

  return {
    SalesReadModel: SalesReadModel,
    saleEconomic: saleEconomic,
    saleTotal: saleTotal,
    storedSaleTotal: storedSaleTotal,
    paymentAmount: paymentAmount,
    paymentIdentity: paymentIdentity
  };
});

},"cotizador/commercial-models/identity-index.js":function(module,exports,require){
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else {
    root.SisVentas = root.SisVentas || {};
    root.SisVentas.V3 = root.SisVentas.V3 || {};
    root.SisVentas.V3.Identity = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function text(value) {
    return String(value == null ? '' : value).trim();
  }

  function normalized(value) {
    return text(value).toLocaleUpperCase('es-AR');
  }

  function valuesFrom(record, fields) {
    var seen = new Set();
    return (fields || []).map(function (field) {
      return text(record && record[field]);
    }).filter(function (value) {
      var key = normalized(value);
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  function addToMultiMap(map, key, value) {
    var normalizedKey = normalized(key);
    if (!normalizedKey) return;
    var entries = map.get(normalizedKey);
    if (!entries) {
      entries = [];
      map.set(normalizedKey, entries);
    }
    if (entries.indexOf(value) < 0) entries.push(value);
  }

  function resolution(status, value, matchedBy, key, candidates) {
    return Object.freeze({
      status: status,
      value: value || null,
      matchedBy: matchedBy || null,
      key: key || '',
      candidates: Object.freeze((candidates || []).slice())
    });
  }

  function IdentityIndex(records, options) {
    options = options || {};
    this.technicalField = options.technicalField || 'fbKey';
    this.businessFields = options.businessFields || [];
    this.nameFields = options.nameFields || [];
    this.records = Array.isArray(records) ? records.slice() : [];
    this.byTechnical = new Map();
    this.byBusiness = new Map();
    this.byName = new Map();
    this.missingTechnical = [];
    this._build();
  }

  IdentityIndex.prototype._build = function () {
    var self = this;
    this.records.forEach(function (record) {
      var technicalKey = text(record && record[self.technicalField]);
      if (technicalKey) addToMultiMap(self.byTechnical, technicalKey, record);
      else self.missingTechnical.push(record);
      valuesFrom(record, self.businessFields).forEach(function (key) {
        addToMultiMap(self.byBusiness, key, record);
      });
      valuesFrom(record, self.nameFields).forEach(function (key) {
        addToMultiMap(self.byName, key, record);
      });
    });
  };

  IdentityIndex.prototype._resolveMap = function (map, key, matchedBy) {
    var lookup = normalized(key);
    var candidates = lookup ? (map.get(lookup) || []) : [];
    if (candidates.length === 1) return resolution('found', candidates[0], matchedBy, text(key), candidates);
    if (candidates.length > 1) return resolution('ambiguous', null, matchedBy, text(key), candidates);
    return resolution('missing', null, matchedBy, text(key), []);
  };

  IdentityIndex.prototype.resolveTechnical = function (key) {
    return this._resolveMap(this.byTechnical, key, 'technical');
  };

  IdentityIndex.prototype.resolveBusiness = function (key) {
    return this._resolveMap(this.byBusiness, key, 'business');
  };

  IdentityIndex.prototype.resolveName = function (key) {
    return this._resolveMap(this.byName, key, 'name');
  };

  IdentityIndex.prototype.resolveRecord = function (record, relation) {
    relation = relation || {};
    var technical = valuesFrom(record, relation.technicalFields || []);
    var business = valuesFrom(record, relation.businessFields || []);
    var names = valuesFrom(record, relation.nameFields || []);
    var i;
    var resolved;

    // Una referencia técnica almacenada es autoritativa. Si quedó inválida,
    // jamás se reemplaza silenciosamente por un número comercial visible.
    if (technical.length) {
      for (i = 0; i < technical.length; i += 1) {
        resolved = this.resolveTechnical(technical[i]);
        if (resolved.status !== 'missing') return resolved;
      }
      return resolution('missing', null, 'technical', technical[0], []);
    }

    for (i = 0; i < business.length; i += 1) {
      resolved = this.resolveBusiness(business[i]);
      if (resolved.status !== 'missing') return resolved;
    }
    for (i = 0; i < names.length; i += 1) {
      resolved = this.resolveName(names[i]);
      if (resolved.status !== 'missing') return resolved;
    }
    return resolution('missing', null, null, '', []);
  };

  IdentityIndex.prototype.conflicts = function () {
    function duplicates(map, kind) {
      var out = [];
      map.forEach(function (records, key) {
        if (records.length > 1) out.push({ kind: kind, key: key, records: records.slice() });
      });
      return out;
    }
    return {
      technical: duplicates(this.byTechnical, 'technical'),
      business: duplicates(this.byBusiness, 'business'),
      names: duplicates(this.byName, 'name'),
      missingTechnical: this.missingTechnical.slice()
    };
  };

  return {
    IdentityIndex: IdentityIndex,
    normalized: normalized,
    text: text,
    valuesFrom: valuesFrom
  };
});

},"cotizador/commercial-models/budget-read-model.js":function(module,exports,require){
(function (root, factory) {
  var money = typeof module === 'object' && module.exports ? require('./commercial-money.js') : root.SVCommercialMoney;
  var api = factory(money);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else {
    root.SisVentas = root.SisVentas || {};
    root.SisVentas.V3 = root.SisVentas.V3 || {};
    root.SisVentas.V3.BudgetReadModel = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (money) {
  'use strict';

  var DEFAULT_IVA_RATE = 21;
  var MONEY_TOLERANCE = 0.011;

  function firstDefined(record, fields, fallback) {
    var source = record || {};
    for (var index = 0; index < fields.length; index += 1) {
      var value = source[fields[index]];
      if (value !== undefined && value !== null && value !== '') return value;
    }
    return fallback;
  }

  function parseNumber(value) {
    if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
    var raw = String(value == null ? '' : value).trim().replace(/\s/g, '');
    if (!raw) return 0;
    var negative = /^-/.test(raw) || /^\(.*\)$/.test(raw);
    raw = raw.replace(/[^0-9,.-]/g, '').replace(/-/g, '');
    if (!raw) return 0;

    var comma = raw.lastIndexOf(',');
    var dot = raw.lastIndexOf('.');
    if (comma >= 0 && dot >= 0) {
      if (comma > dot) raw = raw.replace(/\./g, '').replace(',', '.');
      else raw = raw.replace(/,/g, '');
    } else if (comma >= 0) {
      raw = raw.replace(/\./g, '').replace(',', '.');
    } else {
      var dotCount = (raw.match(/\./g) || []).length;
      if (dotCount > 1) raw = raw.replace(/\./g, '');
      else if (dotCount === 1) {
        var sides = raw.split('.');
        if (sides[1].length === 3 && sides[0].length <= 3) raw = sides[0] + sides[1];
      }
    }
    var parsed = Number(raw);
    if (!Number.isFinite(parsed)) return 0;
    return negative ? -parsed : parsed;
  }

  function roundMoney(value) {
    var parsed = Number(value);
    if (!Number.isFinite(parsed)) return 0;
    return money.amount(parsed);
  }

  function percent(value) {
    return Math.min(100, Math.max(0, parseNumber(value)));
  }

  function values(record, fields) {
    var source = record || {};
    return fields.reduce(function (result, field) {
      if (source[field] !== undefined && source[field] !== null && source[field] !== '') {
        result.push({ field: field, value: parseNumber(source[field]) });
      }
      return result;
    }, []);
  }

  function conflict(kind, path, stored, computed) {
    return Object.freeze({
      kind: kind,
      path: path,
      stored: roundMoney(stored),
      computed: roundMoney(computed),
      delta: roundMoney(computed - stored)
    });
  }

  function moneyValuesEqual(stored, computed) {
    if (money.cents(money.decimal(stored)) === money.cents(money.decimal(computed))) return true;
    // Los presupuestos anteriores a V3 se guardaban redondeados al peso.
    // Una diferencia de centavos contra el cálculo canónico no representa
    // una inconsistencia comercial cuando el valor persistido es entero.
    return Number.isInteger(stored) && Math.abs(stored - Math.round(computed)) < MONEY_TOLERANCE;
  }

  function addMoneyConflicts(target, record, fields, computed, path, kind) {
    values(record, fields).forEach(function (entry) {
      if (!moneyValuesEqual(entry.value, computed)) {
        target.push(conflict(kind, path + '.' + entry.field, entry.value, computed));
      }
    });
  }

  function sourceItems(record) {
    var source = firstDefined(record, ['items', 'productos', 'detalle', 'renglones'], []);
    if (Array.isArray(source)) return source.slice();
    if (source && typeof source === 'object') return Object.values(source);
    return [];
  }

  function normalizeItem(item, index) {
    var source = item || {};
    var quantityValue = firstDefined(source, ['qty', 'cantidad', 'cant', 'unidades'], 1);
    var quantity = Math.max(0, parseNumber(quantityValue));
    var discountPct = percent(firstDefined(source, ['disc', 'descuentoPct', 'porcentajeDescuento', 'descuento'], 0));
    var unitValue = firstDefined(source, [
      'punit', 'precio', 'precioUnitario', 'precio_unitario', 'precioVenta', 'unitario', 'valorUnitario'
    ], null);
    var explicitPrice = unitValue !== null;
    var validPrice = explicitPrice && (typeof unitValue === 'number' ? Number.isFinite(unitValue) : /^-?[\d.,]+$/.test(String(unitValue).trim())) && parseNumber(unitValue) >= 0;
    var unitNet = validPrice ? parseNumber(unitValue) : 0;
    var storedLineValues = values(source, ['sub', 'subtotal', 'totalItem', 'importe']);

    if (!explicitPrice && storedLineValues.length && storedLineValues[0].value > 0 && quantity > 0) {
      var factor = 1 - discountPct / 100;
      unitNet = factor > 0
        ? storedLineValues[0].value / quantity / factor
        : storedLineValues[0].value / quantity;
    }

    var gross=0,net=0,discount=0,conflicts=[];
    try { gross=money.product(quantity,unitNet);net=money.line(quantity,unitNet,discountPct)/100;discount=money.sum([gross,-net]); }
    catch (_) { conflicts.push(Object.freeze({kind:'amount-out-of-range',path:'items['+index+']'})); }
    addMoneyConflicts(conflicts, source, ['sub', 'subtotal', 'totalItem', 'importe'], net,
      'items[' + index + ']', 'line-total-mismatch');
    if (!(quantity > 0)) {
      conflicts.push(Object.freeze({ kind: 'invalid-quantity', path: 'items[' + index + '].quantity' }));
    }
    if (!(validPrice || !explicitPrice && unitNet > 0)) {
      conflicts.push(Object.freeze({ kind: 'missing-unit-price', path: 'items[' + index + '].unitNet' }));
    }

    return Object.freeze({
      index: index,
      source: source,
      code: String(firstDefined(source, ['cod', 'codigo', 'sku'], '') || '').trim(),
      description: String(firstDefined(source, ['descripcionPersonalizada', 'desc', 'descripcion', 'nombre', 'producto'], '') || '').trim(),
      quantity: quantity,
      unitNet: unitNet,
      discountPct: discountPct,
      gross: gross,
      discount: discount,
      net: net,
      conflicts: Object.freeze(conflicts)
    });
  }

  function explicitIvaState(record, options) {
    var source = record || {};
    if (source.conIva !== undefined) return source.conIva !== false;
    if (source.incluyeIva !== undefined) return source.incluyeIva === true;
    if (source.sinIva !== undefined) return source.sinIva !== true;
    if (options && options.defaultIncludesIva !== undefined) return options.defaultIncludesIva === true;
    return true;
  }

  function build(record, options) {
    var source = record || {};
    var items = sourceItems(source).map(normalizeItem);
    var conflicts = [];
    items.forEach(function (item) {
      Array.prototype.push.apply(conflicts, item.conflicts);
    });

    var grossSubtotal = money.sum(items.map(function(item){return item.gross;}));
    var lineDiscount = money.sum(items.map(function(item){return item.discount;}));
    var subtotal = money.sum(items.map(function(item){return item.net;}));
    var generalDiscountPct = percent(firstDefined(source, [
      'descuentoGeneral', 'descuentoPct', 'porcentajeDescuento', 'descuento'
    ], 0));
    var hasGeneralPercent = ['descuentoGeneral', 'descuentoPct', 'porcentajeDescuento', 'descuento'].some(function (field) {
      return source[field] !== undefined && source[field] !== null && source[field] !== '';
    });
    var storedGeneralDiscount = Math.max(0, parseNumber(source.descuentoAmt));
    var generalDiscount = hasGeneralPercent
      ? money.sum([subtotal,-money.discount(money.cents(money.decimal(subtotal)),generalDiscountPct)/100])
      : roundMoney(Math.min(subtotal, storedGeneralDiscount));
    var taxableBase = money.sum([subtotal,-generalDiscount]);
    var includesIva = explicitIvaState(source, options || {});
    var ivaRate = includesIva ? percent(firstDefined(source, ['ivaPct', 'tasaIva', 'porcentajeIva'], DEFAULT_IVA_RATE)) : 0;
    var iva = includesIva ? money.percentage(taxableBase,ivaRate) : 0;
    var total = money.sum([taxableBase,iva]);

    addMoneyConflicts(conflicts, source, ['subtotal'], subtotal, 'budget', 'subtotal-mismatch');
    if (source.descuentoAmt !== undefined && source.descuentoAmt !== null && source.descuentoAmt !== '') {
      if (!moneyValuesEqual(storedGeneralDiscount, generalDiscount)) {
        conflicts.push(conflict('general-discount-mismatch', 'budget.descuentoAmt', storedGeneralDiscount, generalDiscount));
      }
    }
    addMoneyConflicts(conflicts, source, ['iva'], iva, 'budget', 'iva-mismatch');
    addMoneyConflicts(conflicts, source, ['total', 'totalPresupuesto', 'importeTotal'], total, 'budget', 'total-mismatch');

    var mode = items.length ? 'items' : 'empty';
    if (!items.length && values(source, ['total', 'totalPresupuesto', 'importeTotal']).some(function (entry) { return entry.value > 0; })) {
      mode = 'legacy-total-only';
      conflicts.push(Object.freeze({ kind: 'total-without-items', path: 'budget.items' }));
    }

    return Object.freeze({
      source: source,
      mode: mode,
      number: String(firstDefined(source, ['id', 'numero', 'nro'], '') || '').trim(),
      client: String(firstDefined(source, ['cliente', 'clienteNombre'], '') || '').trim(),
      items: Object.freeze(items),
      grossSubtotal: grossSubtotal,
      lineDiscount: lineDiscount,
      subtotal: subtotal,
      generalDiscountPct: generalDiscountPct,
      generalDiscount: generalDiscount,
      taxableBase: taxableBase,
      includesIva: includesIva,
      ivaRate: ivaRate,
      iva: iva,
      total: total,
      conflicts: Object.freeze(conflicts),
      ready: mode === 'items' && conflicts.length === 0
    });
  }

  function legacyFields(model) {
    var result = model && model.items ? model : build(model || {});
    return Object.freeze({
      subtotal: result.subtotal,
      descuentoAmt: result.generalDiscount,
      iva: result.iva,
      total: result.total,
      conIva: result.includesIva
    });
  }

  return {
    DEFAULT_IVA_RATE: DEFAULT_IVA_RATE,
    parseNumber: parseNumber,
    roundMoney: roundMoney,
    moneyValuesEqual: moneyValuesEqual,
    normalizeItem: normalizeItem,
    build: build,
    legacyFields: legacyFields
  };
});

},"cotizador/commercial-models/sales-search-model.js":function(module,exports,require){
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.SVSalesSearchModel=api;})(typeof window==='object'?window:null,function(){'use strict';
function normalize(value){return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim().replace(/ +/g,' ');}
const encode=s=>Array.from(s,c=>c.charCodeAt(0).toString(16).padStart(2,'0')).join('');
function terms(row){const set=new Set();for(const field of [row?.number,row?.client,row?.notes]){const text=normalize(field).slice(0,2000);for(let i=0;i+3<=text.length;i++)set.add(encode(text.slice(i,i+3)));}return Array.from(set);}
function query(value){const text=normalize(value);if(!text)return{text:'',term:''};if(text.length<3)throw Error('Escribí al menos 3 caracteres para buscar en todo el historial.');if(text.length>160)throw Error('La búsqueda es demasiado larga.');const word=text.split(' ').sort((a,b)=>b.length-a.length)[0];// The index already includes every three-character window. Avoid common prefixes.
const source=word.length>=3?word:text;
const start=/^[a-z]{6,}$/.test(source)?Math.floor((source.length-3)/2):0;
return{text,term:encode(source.slice(start,start+3))};}
function matches(row,value){const text=normalize(value);return [row?.number,row?.client,row?.notes].some(v=>normalize(v).includes(text));}
return{normalize,terms,query,matches};});

},"cotizador/commercial-models/collection-search-model.js":function(module,exports,require){
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.SVCollectionSearchModel=api;})(typeof window==='object'?window:null,function(){'use strict';
const normalize=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim().replace(/ +/g,' ');
const encode=value=>Array.from(value,c=>c.charCodeAt(0).toString(16).padStart(2,'0')).join('');
const fields=(row,kind)=>kind==='payments'?[row.saleNumber,row.client,row.medium]:[row.number,row.client];
function terms(row,kind){const out=new Set();for(const field of fields(row,kind)){const text=normalize(field).slice(0,2000);for(const size of [2,3])for(let i=0;i+size<=text.length;i++)out.add(encode(text.slice(i,i+size)));}return [...out];}
function query(value){const text=normalize(value);if(!text)return{text:'',term:''};if(text.length<2)throw Error('Escribí al menos 2 caracteres.');if(text.length>160)throw Error('La búsqueda es demasiado larga.');const word=text.split(' ').sort((a,b)=>b.length-a.length)[0],selected=word.length>=2?word:text;return{text,term:encode(selected.slice(0,3))};}
const matches=(row,value,kind)=>fields(row,kind).some(field=>normalize(field).includes(normalize(value)));
const collection=row=>Object.fromEntries(['key','number','client','clientKey','clientRecordKey','date','sort','totalCents','paidCents','balanceCents','cancelled','presupuestoFbKey','conversionId'].filter(field=>row[field]!==undefined).map(field=>[field,row[field]]));
return Object.freeze({normalize,terms,query,matches,collection});});

},"cotizador/native-payment-summary.js":function(module,exports,require){
'use strict';
const Money=require('./commercial-models/commercial-money');
const cents=value=>Money.cents(Money.decimal(parseFloat(value)||0));
const active=payment=>payment&&!payment.anulado&&String(payment.estado||'').toLowerCase()!=='anulado';
function enrich(id,payment,sale,related,date){
 let balance=null;for(const field of ['saldoRestante','saldo_restante','nuevoSaldo','saldoPosterior'])if(payment[field]!==''&&payment[field]!=null&&Number.isFinite(parseFloat(payment[field]))){balance=Math.max(0,cents(payment[field]));break;}
 if(balance===null&&active(payment)&&sale&&sale.totalCents>0){
  const rows=related.slice().sort((a,b)=>date(b.fecha,b.ts).localeCompare(date(a.fecha,a.ts))||(Number(b.ts)||0)-(Number(a.ts)||0)||String(a.fbKey).localeCompare(String(b.fbKey),'en'));
  const at=rows.findIndex(row=>row.fbKey===id),tied=rows.some(row=>row.fbKey!==id&&active(row)&&date(row.fecha,row.ts)===date(payment.fecha,payment.ts)&&(Number(row.ts)||0)===(Number(payment.ts)||0));
  // Without a recorded balance, identical historical timestamps cannot establish
  // which payment came first. Keep that individual balance unknown, not invented.
  if(at>=0&&!tied){const total=cents(payment.totalVenta)||sale.totalCents,paid=rows.slice(at).filter(active).reduce((sum,row)=>sum+cents(row.monto??row.importe),0);if(!Number.isSafeInteger(paid))throw Error('El historial de cobros supera la precisión permitida.');balance=Math.max(0,total-paid);}
 }
 const stamp=Number(payment.ts)||0;if(!Number.isSafeInteger(stamp)||stamp<0)throw Error('La fecha del cobro requiere revisión.');
 const reverse=String(99999999-Number(date(payment.fecha||payment.fechaPago,payment.ts).replace(/-/g,''))).padStart(8,'0');
 return{nativeSchema:1,clientRecordKey:String(sale?.clientRecordKey||payment.clienteFbKey||payment.clienteKey||''),groupKey:String(payment.grupoPago||''),hasReceipt:!!(payment.comprobanteRef||payment.comprobanteAdjunto||payment.comprobanteCuenta&&(payment.grupoPago||payment.pagoCuentaGrupo)),balanceAfterCents:balance,isUSD:String(payment.moneda||'').toUpperCase()==='USD'||parseFloat(payment.montoUSD)>0,amountUSD:Number(payment.montoUSD||payment.montoOriginal)||0,exchangeRate:Number(payment.tipoCambio)||0,currency:String(payment.moneda||''),manualQuote:payment.cotizacionEditada===true,sort:reverse+'_'+(Number.MAX_SAFE_INTEGER-stamp).toString(16).padStart(16,'0')+Buffer.from(id,'utf8').toString('hex')};
}
module.exports={enrich};

},"cotizador/commercial-creator-latest.js":function(module,exports,require){
'use strict';
const unavailable=()=>Object.assign(Error('Últimas ventas por creador sin evidencia suficiente.'),{code:'SV_CREATOR_LATEST_NOT_READY',statusCode:503});
function timestamp(fecha,respaldoTs){
 if(fecha instanceof Date)return fecha.getTime();
 const texto=String(fecha||'').trim().split(' ')[0].split('T')[0];let partes;
 if(/^\d{4}-\d{1,2}-\d{1,2}$/.test(texto)){partes=texto.split('-').map(Number);return Date.UTC(partes[0],partes[1]-1,partes[2]);}
 if(/^\d{1,2}[\/-]\d{1,2}[\/-]\d{2,4}$/.test(texto)){partes=texto.split(/[\/-]/).map(Number);return Date.UTC(partes[2]<100?2000+partes[2]:partes[2],partes[1]-1,partes[0]);}
 const nativo=Date.parse(texto);return Number.isNaN(nativo)?parseFloat(respaldoTs)||0:nativo;
}
function evidence(s){try{
 const raw=s.fecha||'';
 if(typeof raw!=='string')return null;
 const fechaOrden=String(s.fechaOrden||s.fechaISO||(()=>{const ts=timestamp(s.fecha,s.ts);if(!ts)return '';const d=new Date(ts);return isNaN(d.getTime())?'':d.getUTCFullYear()+'-'+String(d.getUTCMonth()+1).padStart(2,'0')+'-'+String(d.getUTCDate()).padStart(2,'0');})()||'').slice(0,10);
 const loaderTime=timestamp(fechaOrden||s.fecha,s.ts),loaderTs=Number(s.ts||0);
 return Number.isFinite(loaderTime)&&Number.isFinite(loaderTs)?{schema:1,rawDate:raw,loaderTime,loaderTs}:null;
 }catch(_){return null;}}
const indexKey=k=>/^(0|[1-9]\d*)$/.test(k)&&Number(k)<4294967295;
const ORDER_CONTRACT='raw-locale-desc_loader-time-desc_ts-desc_js-index-first-asc_other-codepoint-asc_v1';
function stableKeyCompare(a,b){
 const ai=indexKey(a),bi=indexKey(b);
 if(ai&&bi)return Number(a)-Number(b);
 if(ai!==bi)return ai?-1:1;
 const ac=Array.from(a,c=>c.codePointAt(0)),bc=Array.from(b,c=>c.codePointAt(0));
 for(let i=0;i<Math.min(ac.length,bc.length);i++)if(ac[i]!==bc[i])return ac[i]-bc[i];
 return ac.length-bc.length;
}
function select({meta,coverage,scope,creator,month,members,locale,expectedLocale}={}){
 const Model=require('./commercial-pages-model');
 if(!coverage?.ready||coverage.schema!==1||coverage.scopes?.[scope]!==true||meta?.generation!==coverage.generation||!Number.isSafeInteger(meta?.revision)||meta.revision<0||meta.revision>coverage.revision||meta?.creatorLatestSchema!==1)throw unavailable();
 if(typeof locale!=='string'||locale!==expectedLocale)throw unavailable();
 let collator;try{collator=new Intl.Collator(locale);if(Intl.Collator.supportedLocalesOf([locale],{localeMatcher:'lookup'})[0]!==locale)throw unavailable();}catch(_){throw unavailable();}
 const count=Model.creatorMonthCount(meta,{creator,month});
 if(members!=null&&(typeof members!=='object'||Array.isArray(members)))throw unavailable();
 const rows=Object.entries(members||{}).map(([key,v])=>{
 if(!Model.key(key)||!v||v.key!==key||v.schema!==1||v.creatorHash!==Model.hash(JSON.stringify(creator))||v.creatorMonth!==month||typeof v.rawDate!=='string'||v.rawDate.slice(0,7)!==month||!Number.isFinite(v.loaderTime)||!Number.isFinite(v.loaderTs))throw unavailable();
 return v;
 });
 if(rows.length!==count)throw unavailable();
 rows.sort((a,b)=>{
 const raw=collator.compare(b.rawDate,a.rawDate);if(raw)return raw;
 const load=b.loaderTime-a.loaderTime||b.loaderTs-a.loaderTs;if(load)return load;
 // Deliberate presentation tie-break; no claim of legacy insertion-order parity.
 return stableKeyCompare(a.key,b.key);
 });
 return {schema:1,orderContract:ORDER_CONTRACT,generation:coverage.generation,revision:coverage.revision,scope,creatorHash:Model.hash(JSON.stringify(creator)),month,locale,count,scanned:rows.length,refs:rows.slice(0,5).map(v=>({key:v.key,rawDate:v.rawDate}))};
}
module.exports={evidence,select,timestamp,stableKeyCompare,ORDER_CONTRACT};

// The caller authorizes scope and supplies a fresh server read; no originals path.
async function readLatest({read,scope,creator,month,locale,expectedLocale}={}){
 const Model=require('./commercial-pages-model');
 if(typeof read!=='function'||!(scope==='all'||typeof scope==='string'&&scope.startsWith('u_')&&Model.key(scope.slice(2)))||typeof creator!=='string'||!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw unavailable();
 const root=Model.ROOT,header=await read(root+'/coverage'),meta=await read(root+'/totals/'+scope);
 const members=await read(root+'/creatorMonths/'+scope+'/'+Model.hash(JSON.stringify(creator))+'/'+month);
 const selected=select({meta,coverage:header,scope,creator,month,members,locale,expectedLocale});
 const rows=await Promise.all(selected.refs.map(async ref=>{
 const row=await read(root+'/records/sales/'+ref.key),member=members[ref.key],order=row?.creatorOrder,fields=['schema','rawDate','loaderTime','loaderTs'];
 if(!row||row.key!==ref.key||row.creatorHash!==selected.creatorHash||row.creatorMonth!==month||scope!=='all'&&row.ownerUid!==scope.slice(2)||!order||Object.prototype.toString.call(order)!=='[object Object]'||Reflect.ownKeys(order).length!==fields.length||fields.some(k=>!Object.prototype.propertyIsEnumerable.call(order,k)||order[k]!==member[k])||!Number.isSafeInteger(row.totalCents))throw unavailable();
 return {...row,creatorRawDate:ref.rawDate};
 }));
 const after=await read(root+'/coverage');
 if(!after?.ready||after.generation!==header.generation||after.revision!==header.revision||after.scopes?.[scope]!==true)throw unavailable();
 return {...selected,rows};
}
module.exports.readLatest=readLatest;

},"cotizador/commercial-ownership.js":function(module,exports,require){
'use strict';
const reads=require('./domain-read-policy');
const fail=(statusCode,message)=>Object.assign(Error(message),{statusCode});
const roles=['admin','administrativo','vendedor','tecnico_vendedor','tecnico'];
const key=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v);
// Las identidades siguen siendo ASCII; las claves de registros heredados admiten
// espacios y Unicode como Proyectos, sin permitir segmentos ni propiedades especiales.
const recordKey=v=>typeof v==='string'&&v.length>0&&v.length<=128&&!/[.#$\[\]\/\x00-\x1f\x7f]/.test(v)&&!['__proto__','constructor','prototype','hasOwnProperty'].includes(v);
function linkedBudgetKey(value){
 if(!value||!['string','number','boolean'].includes(typeof value))return null;
 const id=String(value);
 return id&&Buffer.byteLength(id)<=768&&!/[.#$\[\]\/\x00-\x1f\x7f]/.test(id)&&!['__proto__','constructor','prototype','hasOwnProperty'].includes(id)?id:null;
}
const normalize=v=>String(v||'').trim().normalize('NFC').toLocaleLowerCase('es');
const role=v=>normalize(v).replace(/^administrador$/,'admin').replace(/^tecnico-vendedor$/,'tecnico_vendedor');
function moduleAllowed(r,m,permissions){
 if(!roles.includes(r))return false;
 const cfg=permissions?.[r];
 if(cfg)return cfg.indiceVersion===2&&cfg.indiceModulos?.[m]===true&&!Object.values(cfg.bloqueados||{}).includes(m);
 return !reads.restrictedDefaults[m]||reads.restrictedDefaults[m].includes(r);
}
function eligible(r,domain,permissions){return (domain==='ventas'?['venta','detalle']:['presupuesto']).some(m=>moduleAllowed(r,m,permissions));}
function validateCommercialActor(actor,profile,permissions){
 if(actor?.mode!=='user'||actor.commercialContext!==true||!['ventas','presupuestos'].includes(actor.domain)||!actor.uid||actor.claims?.uid!==actor.uid||actor.claims?.svPasswordChangeRequired===true||profile?.activo!==true||profile.rol!==actor.role||!roles.includes(actor.role))throw Object.assign(fail(403,'La sesión comercial cambió. Volvé a ingresar.'),{code:'SV_LABOR_AUTH_CHANGED'});
 if((permissions?.indiceRevision??null)!==(actor.permissionRevision??null)||require('./labor-guard').digest(permissions||{})!==actor.permissionDigest)throw Object.assign(fail(409,'Los permisos cambiaron. Volvé a revisar la operación.'),{code:'SV_LABOR_AUTH_CHANGED'});
 if(!(actor.domain==='ventas'?moduleAllowed(actor.role,'venta',{[actor.role]:permissions}):eligible(actor.role,'presupuestos',{[actor.role]:permissions}))||actor.operation==='commercial-assign'&&actor.role!=='admin')throw fail(403,'El módulo de ventas ya no está habilitado para esta operación');
}
function profiles(users,identities){
 const counts={};for(const u of Object.values(users||{}))if(key(u.uid))counts[u.uid]=(counts[u.uid]||0)+1;
 return Object.entries(users||{}).filter(([,u])=>counts[u.uid]===1&&u.activo!==false&&identities?.[u.uid]?.activo===true&&role(u.rol)===identities[u.uid].rol&&roles.includes(identities[u.uid].rol)).map(([id,u])=>({uid:u.uid,id,name:String(u.nombre||u.login||'Usuario').slice(0,160),role:identities[u.uid].rol,aliases:[u.nombre,u.login,u.email,u.mail,u.empleadoFbKey,u.empleadoId,u.empFbKey].filter(Boolean).map(normalize)}));
}
function owner(record,domain,people){
 if(!record)return null;
 if(Object.hasOwn(record,'responsableUid'))return key(record.responsableUid)?record.responsableUid:null;
 const explicit=['creadaPorUid','creadoPorUid','usuarioUid','empleadoUid'].map(k=>record[k]).filter(Boolean);
 if(explicit.length){const unique=[...new Set(explicit)];return unique.length===1&&key(unique[0])?unique[0]:null;}
 // Un comisionado o vendedor no prueba autoría. No usar empleado/vendedor de ventas.
 const names=(domain==='ventas'?[record.creadaPor,record.creadoPor,record.createdBy,record.usuario]:[record.creadoPor,record.usuario,record.empleado]).filter(Boolean).map(normalize);
 if(!names.length)return null;
 const matches=new Set();for(const name of names){const found=people.filter(p=>p.aliases.includes(name));if(found.length!==1)return null;matches.add(found[0].uid);}
 return matches.size===1?[...matches][0]:null;
}
function ownerSource(r,domain,budgets){if(Object.hasOwn(r,'responsableUid'))return{record:r,domain};const sourceKey=domain==='ventas'?linkedBudgetKey(r.presupuestoFbKey):null,source=sourceKey?budgets?.[sourceKey]:null;return{record:source||r,domain:source?'presupuestos':domain};}
function recordOwner(r,domain,c,budgets){const source=ownerSource(r,domain,budgets);return owner(source.record,source.domain,c.people);}
function originalAuthor(record,domain,budgets){
 const sourceKey=domain==='ventas'?linkedBudgetKey(record.presupuestoFbKey):null,source=sourceKey?budgets?.[sourceKey]:null;
 const candidate=source||record;
 const created=Object.values(candidate.audit||{}).find(a=>/^(?:presupuesto\s+creado|venta\s+(?:adicional\s+)?creada|creado\b)/i.test(a.accion||'')&&a.usuario);
 return {name:String(candidate.creadorOriginalNombre||created?.usuario||candidate.creadaPor||candidate.creadoPor||candidate.usuario||candidate.empleado||'Sin registrar'),uid:candidate.creadorOriginalUid||candidate.creadaPorUid||candidate.creadoPorUid||candidate.empleadoUid||''};
}
function historicalConversionAudit(record,budgets){
 if(Object.values(record.audit||{}).some(e=>e.tipo==='conversion_presupuesto_venta'))return null;
 const sourceKey=linkedBudgetKey(record.presupuestoFbKey),source=sourceKey?budgets?.[sourceKey]:null;if(!source)return null;
 const events=Object.values(source.audit||{}).filter(e=>e.usuario&&e.fecha&&(/Cliente considerado visto y aceptado al convertir a venta/i.test(e.accion||'')||e.tipo==='conversion_presupuesto_venta'));
 if(events.length!==1)return null;
 const event=events[0],author=originalAuthor(record,'ventas',budgets);
 return {tipo:'conversion_presupuesto_venta',fecha:event.fecha,usuario:event.usuario,accion:'Conversión histórica de '+(source.id||'presupuesto de origen')+' a '+(record.id||'venta')+' · Creador original: '+author.name+' · Según auditoría del presupuesto',referenciaHistorica:true};
}
function createCommercialOwnership({auth,db,enabled=false,now=Date.now,collectionReader,scopedReads=false,queryReader,listReadConcurrency=6,readAsUser}){
 if(!Number.isInteger(listReadConcurrency)||listReadConcurrency<1||listReadConcurrency>16)throw Error('La concurrencia de lectura debe estar entre 1 y 16.');
 if(scopedReads&&typeof queryReader!=='function')throw Error('La lectura acotada requiere consultas indexadas');
 // Instantánea privada, de un solo uso dentro de la petición que autorizó al actor.
 // No es una caché entre consultas: cada authorize vuelve a verificar Auth y roles.
 const requestContexts=new WeakMap(),requestBindings=new WeakMap(),authorizedOriginals=new WeakMap();
 const actorBinding=actor=>require('./labor-guard').digest({uid:actor.uid,realUid:actor.realUid,role:actor.role,domain:actor.domain,viewing:actor.viewing,claims:actor.claims,permissionRevision:actor.permissionRevision,permissionDigest:actor.permissionDigest});
 const read=async p=>(await db.ref(p).get()).val();
 async function readCollection(p,conditional,actor){
  if(scopedReads&&actor&&actor.role!=='admin'){
   // El índice pertenece al campo canónico, no a una copia que deba repararse
   // cada vez que guarda un escritor. null incluye los históricos sin vínculo.
   const values=await Promise.allSettled([actor.uid,null].map(async uid=>{
    try{return await queryReader(p,'responsableUid',uid)||{};}
    catch(_){throw fail(503,'No se pudo consultar el listado. Reintentá más tarde');}
   }));
   const error=values.find(r=>r.status==='rejected');if(error)throw error.reason;
   const result=Object.create(null);
   for(const {value}of values)for(const [id,r]of Object.entries(value)){
    if(Object.hasOwn(result,id)&&require('./labor-guard').canonical(result[id])!==require('./labor-guard').canonical(r))throw fail(409,'Cambió la asignación del registro. Volvé a actualizar');
    Object.defineProperty(result,id,{value:r,writable:true,enumerable:true,configurable:true});
   }
   return Object.fromEntries(Object.keys(result).sort().map(id=>[id,result[id]]));
  }
  return conditional&&collectionReader&&typeof collectionReader.read==='function'&&['sisventas/ventas','sisventas/presupuestos'].includes(p)?collectionReader.read(p):read(p);
 }
 async function context(uid){
  if(scopedReads&&uid){
   if(!key(uid))throw fail(403,'Identidad inválida');
   const values=await Promise.allSettled([(async()=>{
    const identity=await read('sv_chat_roles/'+uid);
    if(identity?.activo!==true||!roles.includes(identity.rol))throw fail(403,'Acceso inactivo');
    return {identity,cfg:await read('sv_permisos/'+identity.rol)};
   })(),(async()=>{
    try{return await queryReader('sv_usuarios','uid',uid);}
    catch(_){throw fail(503,'No se pudo verificar tu acceso. Reintentá más tarde');}
   })()]);
   const error=values.find(r=>r.status==='rejected');if(error)throw error.reason;
   const [{identity,cfg},users]=values.map(r=>r.value);
   const identities={[uid]:identity},people=profiles(users,identities);
   if(people.length!==1)throw fail(403,'La cuenta requiere revisión de identidad');
   return {people,identities,permissions:cfg?{[identity.rol]:cfg}:{},scoped:true};
  }
  const results=await Promise.allSettled([read('sv_usuarios'),read('sv_chat_roles'),read('sv_permisos')]);
  const failure=results.find(result=>result.status==='rejected');if(failure)throw failure.reason;
  const [users,identities,permissions]=results.map(result=>result.value);
  return {people:profiles(users,identities),identities:identities||{},permissions:permissions||{}};
 }
 function assertReadContext(actor,domain,c){
  if(!c.scoped)return;
  if(c.identities[actor.uid]?.rol!==actor.role)throw fail(409,'El rol cambió. Volvé a ingresar');
  if(!reads.allows(domain,actor.role,m=>moduleAllowed(actor.role,m,c.permissions),a=>{
   const [group,name]=a.split('.'),value=c.permissions[actor.role]?.acciones?.[group]?.[name];return typeof value==='boolean'?value:actor.role==='admin';
  }))throw fail(403,'Módulo no habilitado para este rol');
 }
 async function legacyPeople(c,candidate){
  if(!c.scoped||Object.hasOwn(candidate,'responsableUid')||['creadaPorUid','creadoPorUid','usuarioUid','empleadoUid'].some(k=>candidate[k]))return;
  if(!c.peopleTask)c.peopleTask=(async()=>{
   const values=await Promise.allSettled([read('sv_usuarios'),read('sv_chat_roles')]),error=values.find(r=>r.status==='rejected');if(error)throw error.reason;
   c.people=profiles(values[0].value,values[1].value);
  })();
  await c.peopleTask;
 }
 async function authorize(req,domain,viewUid){
  if(!['ventas','presupuestos'].includes(domain))throw fail(404,'Módulo no disponible');
  const token=String(req.headers.authorization||'').match(/^Bearer\s+(\S+)$/i);if(!token)throw fail(401,'Sesión requerida');
  let u,c;
  if(enabled&&typeof auth.verifyIdTokenWithContext==='function'){
   // The trusted auth wrapper invokes this only after real token verification.
   // Keep context errors distinct from authentication failures.
   const result=await auth.verifyIdTokenWithContext(token[1],async identity=>{
    try{return {value:await context(identity.uid)};}catch(error){return {error};}
   }).catch(()=>{throw fail(401,'Sesión inválida');});
   u=result.identity;if(result.context.error)throw result.context.error;c=result.context.value;
  }else{
   try{u=await auth.verifyIdToken(token[1],true);}catch(_){throw fail(401,'Sesión inválida');}
  }
  if(!enabled)throw fail(503,'La privacidad comercial todavía no está habilitada');
  c=c||await context(u.uid);const own=c.identities[u.uid];if(!key(u.uid)||own?.activo!==true||!roles.includes(own.rol))throw fail(403,'Acceso inactivo');
  if(viewUid&&viewUid!==u.uid){if(own.rol!=='admin'||!key(viewUid))throw fail(403,'Contexto no autorizado');}
  const uid=viewUid||u.uid;if(scopedReads&&uid!==u.uid)c=await context(uid);
  const identity=c.identities[uid],person=c.people.find(p=>p.uid===uid);
  if(identity?.activo!==true||!person)throw fail(403,'La cuenta requiere revisión de identidad');
  const canRead=reads.allows(domain,identity.rol,m=>moduleAllowed(identity.rol,m,c.permissions),a=>{
   const [group,name]=a.split('.'),v=c.permissions[identity.rol]?.acciones?.[group]?.[name];return typeof v==='boolean'?v:identity.rol==='admin';
  });
  if(!canRead)throw fail(403,'Módulo no habilitado para este rol');
  const actor={uid,realUid:u.uid,role:identity.rol,name:person.name,domain,viewing:uid!==u.uid};
  Object.defineProperty(actor,'claims',{value:u});
  Object.defineProperty(actor,'permissionRevision',{value:c.permissions[identity.rol]?.indiceRevision??null});
  Object.defineProperty(actor,'permissionDigest',{value:require('./labor-guard').digest(c.permissions[identity.rol]||{})});
  requestContexts.set(actor,c);requestBindings.set(actor,actorBinding(actor));return actor;
 }
 async function linkedBudgets(records,concurrency=6){
  const ids=[...new Set(Object.values(records||{}).map(record=>linkedBudgetKey(record?.presupuestoFbKey)).filter(Boolean))],budgets=Object.create(null);
  let cursor=0,failed=false,failure;
  await Promise.all(Array.from({length:Math.min(concurrency,ids.length)},async()=>{
   while(!failed&&cursor<ids.length){
    const id=ids[cursor++];
    try{budgets[id]=await read('sisventas/presupuestos/'+id);}
    catch(error){if(!failed){failed=true;failure=error;}}
   }
  }));
  if(failed)throw failure;return budgets;
 }
 async function recordsContext(domain,authorizedContext,useCollectionReader=false,actor){
  const results=await Promise.allSettled([authorizedContext||context(scopedReads?actor?.uid:undefined),readCollection('sisventas/'+domain,useCollectionReader,actor)]);
  const failure=results.find(result=>result.status==='rejected');if(failure)throw failure.reason;
  let [c,loaded]=results.map(result=>result.value);
  if(actor)assertReadContext(actor,domain,c);
  // La propiedad explícita prevalece sobre el presupuesto de origen. No leer
  // fichas de origen de ventas ajenas que nunca podrán integrar esta respuesta.
  // Las ventas antiguas sin responsable conservan la resolución histórica.
  const records=actor&&actor.role!=='admin'?Object.fromEntries(Object.entries(loaded||{}).filter(([,r])=>!Object.hasOwn(r,'responsableUid')||r.responsableUid===actor.uid)):loaded||{};
  // Only complete list reads opt into a wider bounded pool. Point lookups and
  // write validation retain their existing six-reader limit and fresh reads.
  const budgets=domain==='ventas'?await linkedBudgets(
   // list también publica autor original y conversión. visibleRecords sólo resuelve propiedad.
   useCollectionReader?records:actor.role==='admin'?{}:Object.values(records).filter(r=>!Object.hasOwn(r,'responsableUid')),
   useCollectionReader?listReadConcurrency:6):null;
  if(c.scoped)for(const r of Object.values(records)){
   const source=domain==='ventas'?budgets?.[linkedBudgetKey(r?.presupuestoFbKey)]:null,candidate=Object.hasOwn(r,'responsableUid')?r:source||r;
   // Sólo la resolución histórica por nombre necesita el directorio completo
   // para detectar homónimos. No volver a leer permisos de todos los roles.
   await legacyPeople(c,candidate);
  }
  return {c,records,budgets};
 }
 async function list(actor){const authorizedContext=requestContexts.get(actor);requestContexts.delete(actor);const {c,records,budgets}=await recordsContext(actor.domain,authorizedContext,true,actor);const result={};for(const [id,r]of Object.entries(records)){const uid=recordOwner(r,actor.domain,c,budgets);if(actor.role==='admin'||uid===actor.uid){result[id]={...r,_svOwnerUid:uid||'',_svOriginalAuthor:originalAuthor(r,actor.domain,budgets)};const event=actor.domain==='ventas'?historicalConversionAudit(r,budgets):null;if(event)result[id]._svConversionAudit=event;}}return {records:result};}
 async function options(actor){if(actor.role!=='admin'||actor.viewing)throw fail(403,'Solo el administrador puede reasignar');const c=await context();return {users:c.people.filter(p=>eligible(p.role,actor.domain,c.permissions)).map(p=>({uid:p.uid,nombre:p.name,rol:p.role})).sort((a,b)=>a.nombre.localeCompare(b.nombre,'es'))};}
 async function mutate(actor,body,assign){
  // Preparar consume una sola vez la instantánea de esta misma petición,
  // obtenida por authorize. Otra operación requiere un contexto fresco;
  // reasignar conserva su revalidación propia y nunca utiliza esta instantánea.
  const authorizedContext=!assign?requestContexts.get(actor):null;if(!assign)requestContexts.delete(actor);
  if(actor.viewing)throw fail(403,'Volvé a tu cuenta para modificar el responsable');
  if(assign&&actor.role!=='admin')throw fail(403,'Solo el administrador puede reasignar');
  if(!key(body?.id))throw fail(400,'Registro inválido');
  const c=authorizedContext&&!authorizedContext.scoped?authorizedContext:await context(),budgets=actor.domain==='ventas'?Object.create(null):null;let target;
  if(assign){target=c.people.find(p=>p.uid===body.uid);if(!target||!eligible(target.role,actor.domain,c.permissions))throw fail(403,'La persona ya no tiene habilitado este módulo');}
  const ref=db.ref('sisventas/'+actor.domain+'/'+body.id),stamp=now(),authorDirectory=new Map();let error,listener,initial;
  try{
   await new Promise((resolve,reject)=>{listener=snapshot=>{initial=snapshot.val();resolve();};ref.on('value',listener,reject);});
   if(budgets)Object.assign(budgets,await linkedBudgets([initial]));
   if(actor.domain==='ventas'&&actor.role==='admin'&&initial&&(assign||!initial.responsableUid)&&!Object.hasOwn(initial,'creadorOriginalUid')){
    const source=originalAuthor(initial,actor.domain,budgets),matches=c.people.filter(p=>p.aliases.includes(normalize(source.name))),authorUid=source.uid||(matches.length===1?matches[0].uid:null);
    if(key(authorUid))authorDirectory.set(authorUid,await read('sv_chat_directorio/'+authorUid));
   }
   for(let attempt=0;attempt<3;attempt++){
   let missingSource,missingAuthor,authorReview=false;
   const result=await ref.transaction(current=>{
    try{
     error=null;missingSource=null;missingAuthor=null;authorReview=false;if(!current)throw fail(404,'Registro no disponible');
     const sourceKey=actor.domain==='ventas'?linkedBudgetKey(current.presupuestoFbKey):null;
     // Si cambió la referencia durante la preparación, no decidir propiedad
     // ni autoría con otro presupuesto. Cargar esa ficha y revalidar el mismo
     // registro en una transacción nueva, con un límite por solicitud.
     if(sourceKey&&!Object.hasOwn(budgets,sourceKey)){missingSource=sourceKey;return;}
     const currentOwner=recordOwner(current,actor.domain,c,budgets);
     if(!assign){if(actor.role!=='admin'&&currentOwner!==actor.uid)throw fail(403,'Este registro no está asignado a tu cuenta');if(current.responsableUid)return current;if(actor.domain==='ventas'&&actor.role!=='admin')throw fail(403,'Un administrador debe vincular el responsable de este registro histórico antes de editarlo');target=c.people.find(p=>p.uid===currentOwner);if(!target)return current;}
     if(assign&&(Number(body.revision||0)!==Number(current.responsableRevision||0)||String(body.owner||'')!==String(current.responsableUid||'')))throw fail(409,'Cambió el responsable. Actualizá antes de reasignar');
     if(current.responsableUid===target.uid)return current;
     const source=originalAuthor(current,actor.domain,budgets),matches=c.people.filter(p=>p.aliases.includes(normalize(source.name))),resolvedAuthor=source.uid||(matches.length===1?matches[0].uid:null),authorUid=actor.domain==='ventas'&&!key(resolvedAuthor)?null:resolvedAuthor,canAddAuthor=actor.domain==='ventas'?!Object.hasOwn(current,'creadorOriginalUid'):!current.creadorOriginalUid;
     const original={};if(canAddAuthor&&authorUid){
      if(actor.domain!=='ventas'){original.creadorOriginalUid=authorUid;original.creadorOriginalNombre=source.name;}
      else{
       if(!authorDirectory.has(authorUid)){missingAuthor=authorUid;return;}
       const directoryName=authorDirectory.get(authorUid)?.nombre;
       if(typeof directoryName==='string'&&directoryName&&(current.creadorOriginalNombre===undefined||current.creadorOriginalNombre===directoryName)){
        original.creadorOriginalUid=authorUid;if(current.creadorOriginalNombre===undefined)original.creadorOriginalNombre=directoryName;
       }else authorReview=true;
      }
     }else if(actor.domain==='ventas'&&canAddAuthor&&(current.creadorOriginalNombre!==undefined||source.uid))authorReview=true;
     if((actor.domain==='ventas'?!Object.hasOwn(current,'creadoEn'):!current.creadoEn)&&Number.isFinite(current.ts))original.creadoEn=current.ts;
     const audit=Object.values(current.audit||{}).concat([{fecha:new Date(stamp).toISOString(),ts:stamp,usuario:actor.name,actorUid:actor.realUid,accion:assign?'Reasignación comercial':'Vinculación de identidad histórica',responsableAnterior:currentOwner||null,responsableNuevo:target.uid,...(authorReview?{autorOriginalPendiente:true}:{})}]);
     return {...current,...original,responsableUid:target.uid,responsableNombre:target.name,responsableRol:target.role,responsableRevision:Number(current.responsableRevision||0)+1,responsableActualizadoEn:stamp,audit};
    }catch(e){error=e;return;}
   },undefined,false);
   if(missingSource){if(attempt===2)throw fail(409,'Cambió el presupuesto de origen. Actualizá el registro');Object.assign(budgets,await linkedBudgets([{presupuestoFbKey:missingSource}]));continue;}
   if(missingAuthor){if(attempt===2)throw fail(409,'Cambió la autoría original. Actualizá el registro');authorDirectory.set(missingAuthor,await read('sv_chat_directorio/'+missingAuthor));continue;}
   if(error)throw error;if(!result.committed)throw fail(409,'No se pudo confirmar. Actualizá el registro');return {record:result.snapshot.val(),...(authorReview?{warnings:[{code:'SV_COMMERCIAL_AUTHOR_REVIEW',mensaje:'Se conservó la autoría histórica sin agregar una identidad que no coincide con el directorio.'}]}:{})};
   }
  }finally{if(listener)ref.off('value',listener);}
 }
 async function visibleRecords(actor,domain){const {c,records,budgets}=await recordsContext(domain,undefined,false,actor);return Object.fromEntries(Object.entries(records).filter(([,r])=>actor.role==='admin'||recordOwner(r,domain,c,budgets)===actor.uid));}
 async function authorizedRecord(actor,domain,record,c,readSource=read){
  if(!record||typeof record!=='object'||Array.isArray(record))throw fail(404,'Registro no disponible');
  const budgets=Object.create(null),source=linkedBudgetKey(record.presupuestoFbKey);
  if(actor.role!=='admin'&&domain==='ventas'&&!Object.hasOwn(record,'responsableUid')&&source)budgets[source]=await readSource('sisventas/presupuestos/'+source);
  if(actor.role!=='admin')await legacyPeople(c,Object.hasOwn(record,'responsableUid')?record:budgets[source]||record);
  if(actor.role!=='admin'&&recordOwner(record,domain,c,budgets)!==actor.uid)throw fail(404,'Registro no disponible');
  return record;
 }
 async function otMaterialRecord(actor,id,otKey){
  const seal=requestBindings.get(actor);requestBindings.delete(actor);requestContexts.delete(actor);
  if(!seal||actorBinding(actor)!==seal||actor.domain!=='ventas'||actor.viewing||actor.realUid!==actor.uid||!['admin','administrativo'].includes(actor.role)||!recordKey(id)||!recordKey(otKey)||typeof readAsUser!=='function')throw fail(403,'Sin acceso a los materiales de esta OT');
  const hash=value=>require('./labor-guard').digest(value),c=await context(actor.uid),cfg=c.permissions[actor.role]||{};
  const action=(group,name)=>typeof cfg.acciones?.[group]?.[name]==='boolean'?cfg.acciones[group][name]:actor.role==='admin';
  if(c.identities[actor.uid]?.activo!==true||c.identities[actor.uid]?.rol!==actor.role||hash(cfg)!==actor.permissionDigest||!moduleAllowed(actor.role,'ordentrabajo',c.permissions)||!moduleAllowed(actor.role,'venta',c.permissions)||!action('ot','corregirMateriales')||!action('ventas','editar'))throw fail(403,'No tenés permiso para agregar materiales a esta OT');
  const otPath='sisventas/ordenes_trabajo/'+otKey,ot=await readAsUser(otPath,actor),sale=await read('sisventas/ventas/'+id);
  if(!ot||!sale||sale.fbKey&&sale.fbKey!==id||ot.fbKey&&ot.fbKey!==otKey||ot.ventaFbKey!==id||ot.ventaKey&&ot.ventaKey!==id||ot.ventaId&&ot.ventaId!==sale.id)throw fail(409,'El vínculo entre la OT y la venta requiere revisión');
  if(actor.role!=='admin'&&['completada','completado','finalizada','finalizado','con_observaciones','cerrada','cerrado','terminada','terminado'].includes(String(ot.estado||'').toLowerCase()))throw fail(403,'Sólo el administrador puede corregir una OT completada');
  const claimKey=ot.reclamoKey||ot.reclamoFbKey;let claim=null;
  if(ot.origen==='reclamo'||claimKey){
   if(!recordKey(claimKey))throw fail(409,'Falta verificar el reclamo de origen');
   claim=await readAsUser('sisventas/reclamos/'+claimKey,actor);
   if(!claim||claim.fbKey&&claim.fbKey!==claimKey||[ot.reclamoKey,ot.reclamoFbKey,sale.reclamoKey,sale.reclamoFbKey].filter(v=>v!==undefined&&v!==null&&v!=='').some(v=>v!==claimKey)||[claim.ventaFbKey,claim.ventaKey].filter(v=>v!==undefined&&v!==null&&v!=='').some(v=>v!==id)||(claim.ventaFbKey||claim.ventaKey)!==id||claim.otKey!==otKey||claim.otFbKey&&claim.otFbKey!==otKey||(sale.reclamoKey||sale.reclamoFbKey)!==claimKey)throw fail(409,'Los vínculos del reclamo requieren revisión');
  }else if((sale.otKey||sale.otFbKey)!==otKey)throw fail(409,'La venta no acredita esta OT');
  const [freshOT,freshSale,freshCfg,freshProfile,freshClaim]=await Promise.all([readAsUser(otPath,actor),read('sisventas/ventas/'+id),read('sv_permisos/'+actor.role),read('sv_chat_roles/'+actor.uid),claimKey?readAsUser('sisventas/reclamos/'+claimKey,actor):null]);
  if(hash(freshOT)!==hash(ot)||hash(freshSale)!==hash(sale)||hash(freshCfg||{})!==hash(cfg)||freshProfile?.activo!==true||freshProfile.rol!==actor.role||hash(freshClaim)!==hash(claim))throw fail(409,'La OT, la venta o tus permisos cambiaron. Volvé a abrir el formulario');
  return {record:{...sale,fbKey:id},projection:'ot-material-origin-v1'};
 }
 async function assertRecord(actor,domain,id){
  if(!['ventas','presupuestos'].includes(domain)||!recordKey(id))throw fail(404,'Registro no disponible');
  // Comprobar una ficha no necesita construir todo el listado comercial.
  // El contexto se relee por operación; no se reutiliza una autorización vieja.
  const results=await Promise.allSettled([context(scopedReads?actor.uid:undefined),read('sisventas/'+domain+'/'+id)]);
  const failure=results.find(result=>result.status==='rejected');if(failure)throw failure.reason;
  const [c,record]=results.map(result=>result.value);
  assertReadContext(actor,domain,c);
  return authorizedRecord(actor,domain,record,c);
 }
 async function selectedRecords(actor,domain,ids,c,asUser=false,pointRead=read){
  if(!['ventas','presupuestos'].includes(domain)||!Array.isArray(ids))throw fail(404,'Registros no disponibles');
  const selected=[...new Set(ids.filter(recordKey))],result=Object.create(null);
  if(!selected.length)return result;
  // Un contexto fresco para este conjunto exacto, nunca para otra operación.
  assertReadContext(actor,domain,c);let cursor=0,error;
  // Una sola promesa por origen en este lote de lectura. Nunca entre solicitudes
  // ni para originales que se usan como evidencia de cobros.
  const sources=new Map();
  function readSource(path){
   if(!sources.has(path))sources.set(path,read(path));
   return sources.get(path);
  }
  await Promise.all(Array.from({length:Math.min(6,selected.length)},async()=>{
   while(!error&&cursor<selected.length){
    const id=selected[cursor++];
    try{const path='sisventas/'+domain+'/'+id,original=asUser?await readAsUser(path,actor):await pointRead(path);result[id]=await authorizedRecord(actor,domain,original,c,asUser?read:readSource);if(asUser)authorizedOriginals.set(result[id],{actor,domain,id,binding:actorBinding(actor),hash:require('./labor-guard').digest(result[id])});}
    catch(e){if(e.statusCode!==404)error=e;}
   }
  }));
  if(error)throw error;
  return result;
 }
 async function visibleRecordsByIds(actor,domain,ids){
  if(!['ventas','presupuestos'].includes(domain)||!Array.isArray(ids))throw fail(404,'Registros no disponibles');
  if(!ids.some(recordKey))return Object.create(null);
  // Sólo la ficha individual de una petición autenticada por esta instancia.
  // Solapar las dos lecturas como assertRecord. Validar el contexto fresco
  // antes de procesar el original. No reutilizar autorización ni datos.
  if(domain==='ventas'&&ids.length===1&&actor.domain===domain&&requestContexts.has(actor)&&requestBindings.get(actor)===actorBinding(actor)){
   const id=ids[0];
   const [fresh,point]=await Promise.allSettled([context(scopedReads?actor.uid:undefined),read('sisventas/ventas/'+id)]);
   if(fresh.status==='rejected')throw fresh.reason;
   return selectedRecords(actor,domain,[id],fresh.value,false,async()=>{
    if(point.status==='rejected')throw point.reason;
    return point.value;
   });
  }
  return selectedRecords(actor,domain,ids,await context(scopedReads?actor.uid:undefined));
 }
 // Only an actor just issued by this exact authorizer can consume its private
 // context once. No client flag, serialized actor or cross-request cache.
 async function readAuthorizedRecordsByIds(actor,domain,ids){
  const c=requestContexts.get(actor),seal=requestBindings.get(actor);
  requestContexts.delete(actor);requestBindings.delete(actor);
  if(!c||!seal||domain!==actor.domain||actorBinding(actor)!==seal||typeof readAsUser!=='function')throw fail(403,'La autorización de esta consulta ya no está disponible');
  return selectedRecords(actor,domain,ids,c,true);
 }

 function consumeAuthorizedRecordRead(actor,domain,id,record){
  const proof=authorizedOriginals.get(record);authorizedOriginals.delete(record);
  if(!proof||proof.actor!==actor||proof.domain!==domain||proof.id!==id||proof.binding!==actorBinding(actor)||proof.hash!==require('./labor-guard').digest(record))throw fail(403,'Falta la lectura autorizada original de esta consulta');
  return {path:'sisventas/'+domain+'/'+id,record:structuredClone(record)};
 }

 return {authorize,list,options,otMaterialRecord,assign:(a,b)=>mutate(a,b,true),prepare:(a,b)=>mutate(a,b,false),visibleRecords,assertRecord,visibleRecordsByIds,readAuthorizedRecordsByIds,consumeAuthorizedRecordRead};
}
module.exports={createCommercialOwnership,moduleAllowed,eligible,profiles,owner,ownerSource,recordOwner,linkedBudgetKey,originalAuthor,validateCommercialActor};

},"cotizador/domain-read-policy.js":function(module,exports,require){
(function(root) {
  'use strict';
  // Compartida por el cliente y el generador de reglas. Los dominios restantes
  // conservan compatibilidad hasta migrar sus consultas y proyecciones.
  var domains = {
    presencia:{modules:['notificaciones'],actions:['dashboard.chat']},notif_leidas:{modules:['notificaciones']},notificaciones_estado:{modules:['notificaciones']},notificaciones_admin:{modules:['usuarios']},
    categorias:{modules:['productos','venta','presupuesto','ordentrabajo','gastos']},dolarHistorico:{modules:['productos','venta','presupuesto','ordentrabajo','reportes']},
    clientes:{modules:['clientes','venta','detalle','presupuesto','ordentrabajo','soporte','equipos','informes','remitos','servicios','cobranzas']},
    clientes_unificados:{modules:['clientes','venta','detalle','presupuesto','ordentrabajo','soporte','cobranzas']},
    clientes_unificados_indice:{modules:['clientes','venta','detalle','presupuesto','ordentrabajo','soporte','cobranzas']},
    productos:{modules:['productos','venta','presupuesto','ordentrabajo','kits','ordenes','balancecompra','actualizadorprecios']},
    ventas:{modules:['detalle','venta','cobranzas','comisiones','reportes','estadisticas','rentabilidad','facturas','creditofiscal','cuentacorriente'],actions:['dashboard.metricasGlobales']},
    presupuestos:{modules:['presupuesto','venta','detalle','balancecompra']},
    pagos:{modules:['cobranzas','detalle','venta','gastos','tesoreria','reportes','rentabilidad','cuentacorriente'],actions:['dashboard.metricasGlobales']},
    pagos_realizados:{modules:['cobranzas','gastos','tesoreria']},
    proveedores:{modules:['proveedores']},
    ordenesTrabajo:{modules:['ordentrabajo','agenda'],actions:['dashboard.otsPendientes']},
    ordenes_trabajo:{modules:['ordentrabajo','agenda'],actions:['dashboard.otsPendientes']},
    kits:{modules:['kits','productos','venta','presupuesto','ordentrabajo']},
    haberes:{modules:['empleados']},
    hsextra_solicitudes:{modules:[],actions:['empleados.autorizarHoras']},
    gastos_adjuntos:{modules:['gastos','tesoreria'],actions:['empleados.verCuentas']},
    cobros_grupos:{modules:['cobranzas']},cobros_adjuntos:{modules:['cobranzas']},control_cobros:{modules:['cobranzas']},
    cobros_cuenta:{modules:['cobranzas','cuentacorriente']},cobros_cuenta_adjuntos:{modules:['cobranzas','cuentacorriente']},control_cobro_cuenta:{modules:['cobranzas','cuentacorriente']},
    auditoria_pagos:{modules:['cobranzas','gastos','tesoreria']},
    credenciales:{modules:[],actions:['credenciales.ver','ot.editarCredenciales']},credencialesPorCliente:{modules:[],actions:['credenciales.ver','ot.editarCredenciales']},
    comisiones_generacion:{modules:['comisiones'],actions:['empleados.verCuentas']},
    inventario_operativo:{modules:['productos','ordentrabajo']},listas_materiales:{modules:['productos','ordentrabajo','ordenes']},
    tareas:{modules:['tareas','ordentrabajo']},procesos:{modules:['procesos','ordentrabajo']},
    comunicados:{modules:['notificaciones']},comunicados_lecturas:{modules:['notificaciones']},
    log_actividad:{modules:['usuarios'],actions:['dashboard.miActividad']},uso_usuarios:{modules:['usuarios']},
    empleados: {modules:[],actions:['empleados.verCuentas','empleados.editar']},
    'config/cargos': {modules:['configuracion'],actions:['empleados.verCuentas','empleados.editar']},
    vacaciones: {modules:['vacaciones']},
    gastos: {modules:['gastos','comisiones','tesoreria','reportes','rentabilidad'],actions:['empleados.verCuentas','dashboard.metricasGlobales']},
    comprobantesCompra: {modules:['creditofiscal','facturas'],actions:['dashboard.metricasGlobales']},
    comprobantesVenta: {modules:['creditofiscal','facturas'],actions:['dashboard.metricasGlobales']},
    caja: {modules:['caja','tesoreria','gastos']},
    ordenes: {modules:['ordenes','balancecompra']},
    ordenes_compra: {modules:['ordenes','balancecompra']},
    informes: {modules:['informes']},
    reclamos: {modules:['soporte']},
    tickets: {modules:['soporte']},
    garantias: {modules:['garantias']},
    equipos: {modules:['equipos','garantias']},
    remitos: {modules:['remitos']},
    agenda: {modules:['agenda']},
    servicios: {modules:['servicios','presupuesto','venta','ordentrabajo']}
  };
  var internalRoles = ['admin','administrativo','vendedor','tecnico_vendedor','tecnico'];
  var restrictedDefaults = {
    creditofiscal:['admin','administrativo'],facturas:['admin','administrativo'],
    configuracion:['admin'],caja:['admin','administrativo','vendedor','tecnico_vendedor'],
    tesoreria:['admin','administrativo'],gastos:['admin','administrativo'],
    comisiones:['admin','administrativo'],reportes:['admin','administrativo'],rentabilidad:['admin'],empleados:['admin','administrativo'],
    vacaciones:['admin','administrativo'],
    clientes:['admin','administrativo','vendedor','tecnico_vendedor'],detalle:['admin','administrativo','vendedor','tecnico_vendedor'],
    productos:['admin','administrativo','vendedor','tecnico_vendedor'],kits:['admin','administrativo','vendedor','tecnico_vendedor'],
    cobranzas:['admin','administrativo','vendedor','tecnico_vendedor'],cuentacorriente:['admin','administrativo'],estadisticas:['admin','administrativo'],proveedores:['admin','administrativo'],usuarios:['admin'],actualizadorprecios:['admin','administrativo'],
    ordenes:['admin','administrativo'],balancecompra:['admin'],
    presupuesto:['admin','administrativo','vendedor','tecnico_vendedor'],
    venta:['admin','administrativo','vendedor','tecnico_vendedor']
  };
  function allows(domain,role,moduleAllowed,actionAllowed) {
    if(internalRoles.indexOf(role)===-1 || !domains[domain]) return false;
    var policy=domains[domain];
    return policy.modules.some(moduleAllowed) || (policy.actions||[]).some(actionAllowed||function(){return false;});
  }
  var actionDefaults={'empleados.verCuentas':['admin'],'empleados.editar':['admin','administrativo']};
  var api={domains:domains,internalRoles:internalRoles,restrictedDefaults:restrictedDefaults,actionDefaults:actionDefaults,allows:allows};
  if(typeof module==='object' && module.exports) module.exports=api;
  else root.SVDomainReads=api;
})(typeof window==='object'?window:globalThis);

},"cotizador/ot-installation-display-delta.js":function(module,exports,require){
'use strict';
// Installation is display metadata. An exactly unchanged economic row needs
// neither a totals read nor a zero-sum rewrite of balances and monthly metrics.
const same=(a,b)=>require('./labor-guard').canonical(a)===require('./labor-guard').canonical(b);
function plan(changes,M){
 if(!Array.isArray(changes)||!changes.length)return null;const patch={};
 for(const c of changes){const a=c?.before,b=c?.after;
  if(c?.kind!=='sales'||!M.key(c.key)||!a||!b||a.key!==c.key||b.key!==c.key||!M.key(b.sort)||typeof b.installation!=='string'||b.installation.length>60)return null;
  const economic=row=>Object.fromEntries(Object.entries(row).filter(([k])=>k!=='installation'));
  if(!same(economic(a),economic(b)))return null;
  patch[M.ROOT+'/records/sales/'+c.key]=b;
  for(const scope of M.scopes(b.ownerUid))patch[M.ROOT+'/pages/'+scope+'/sales/'+b.sort]=b;
 }
 return patch;
}
module.exports={plan};

},"cotizador/client-account-projections.js":function(module,exports,require){
'use strict';
const Mode=require('./commercial-models/client-account-mode.v1');
const P=require('./client-account-projection'),M=require('./commercial-pages-model'),Directory=require('./client-account-directory'),Ledger=require('./client-account-ledger');
const {isDeepStrictEqual}=require('node:util');
const same=(a,b)=>isDeepStrictEqual(a??null,b??null),fail=message=>Object.assign(Error(message),{code:'SV_CLIENT_ACCOUNTS_INCOMPLETE'}),copy=value=>value==null?null:structuredClone(value);
function overlayEntries(path,value,entries){value=copy(value);for(const[p,v]of entries){if(p===path)value=copy(v);else if(p.startsWith(path+'/')){const parts=p.slice(path.length+1).split('/');let node=value||(value={});for(const k of parts.slice(0,-1))node=node[k]||(node[k]={});if(v===null)delete node[parts.at(-1)];else node[parts.at(-1)]=copy(v);}else if(path.startsWith(p+'/')){value=copy(v);for(const k of path.slice(p.length+1).split('/'))value=value?.[k]??null;}}return value;}
const overlay=(path,value,patch)=>overlayEntries(path,value,Object.entries(patch));
function compiledOverlay(patch){
 const entries=Object.entries(patch),exact=new Map(),descendants=new Map();
 entries.forEach(([path],index)=>{exact.set(path,index);const parts=path.split('/');for(let n=1;n<=parts.length;n++){const prefix=parts.slice(0,n).join('/');if(!descendants.has(prefix))descendants.set(prefix,[]);descendants.get(prefix).push(index);}});
 return(path,value)=>{const indexes=new Set(descendants.get(path)||[]),parts=path.split('/');for(let n=1;n<parts.length;n++){const index=exact.get(parts.slice(0,n).join('/'));if(index!==undefined)indexes.add(index);}return overlayEntries(path,value,[...indexes].sort((a,b)=>a-b).map(index=>entries[index]));};
}
async function rebuildLedgers({patch,raw}){
 // Only ledger destinations are appended below; sources and memberships are
 // fixed during this pass, so index their intersections once, in patch order.
 const project=compiledOverlay(patch);
 for(const[path,account]of Object.entries(patch).filter(([path])=>new RegExp('^'+P.ROOT+'/records/[^/]+/[a-f0-9]{64}$').test(path))){const[,scope,id]=path.slice(P.ROOT.length+1).split('/'),ledgerPath=P.ROOT+'/ledgers/'+scope+'/'+id;if(!account){patch[ledgerPath]=null;continue;}const inputs={account,sales:[],payments:[]};for(const kind of ['sales','payments']){const memberPath=P.ROOT+'/members/'+scope+'/'+id+'/'+kind,members=project(memberPath,await raw(memberPath))||{};
   // Preserve membership order and drain all started reads before leaving the guard.
   const rows=Object.values(members);
   for(let offset=0;offset<rows.length;offset+=4){
    const batch=await Promise.allSettled(rows.slice(offset,offset+4).map(async member=>{
     const sourcePath=P.ROOT+'/sources/'+kind+'/'+member.key;
     const source=project(sourcePath,await raw(sourcePath));
     if(!source||source.accountId!==id||!M.scopes(source.ownerUid).includes(scope))throw fail('El extracto tiene un miembro fuera de su ámbito.');
     return source;
    }));
    for(const result of batch){
     if(result.status==='rejected')throw result.reason;
     inputs[kind].push(result.value);
    }
   }
  }const ledger=Ledger.build(inputs),{movements,...meta}=ledger;meta.days={};for(const row of movements){const day=row.date||'0000-00-00';if(!meta.days[day])meta.days[day]={openingCents:row.openingCents,closingCents:row.balanceCents,count:0};meta.days[day].closingCents=row.balanceCents;meta.days[day].count++;}patch[ledgerPath]={meta,rows:Object.fromEntries(movements.map(row=>[row.sort,row]))};}
}
// Called inside the same financial fence, after commercial summary generation.
// Disabled candidates do not read customer roots or alter an original record.
// A receipt may update cost without changing the account. RTDB omits nulls
// and empty collections. Compare the entire contribution after resolving identity.
function unchangedSale(change){
 if(change.kind!=='sales'||!change.before||!change.after)return false;
 const {normalizeRtdb}=require('./payment-membership-index');
 return require('node:util').isDeepStrictEqual(normalizeRtdb(change.before),normalizeRtdb(change.after));
}
async function augment({patch,raw,get,receipt=false}){
 const relevant=Object.keys(patch).some(p=>p.startsWith(M.ROOT+'/records/')||/^sisventas\/(ventas|pagos|clientes|clientes_unificados|clientes_unificados_indice)(\/|$)/.test(p));if(!relevant)return;
 const {pool}=require('./payment-snapshot');
 const [config,beforeCoverage]=await pool(['sv_client_accounts_config',P.ROOT+'/coverage/all'],raw);let mode;try{mode=Mode.classify(config,{installed:beforeCoverage!=null});}catch(_){throw fail('La configuración de cuentas requiere revisión.');}if(mode.state==='legacy')return;if(mode.state==='paused')throw fail('El guardado de cuentas está temporalmente en actualización.');if(beforeCoverage?.ready!==true||beforeCoverage.schema!==1||beforeCoverage.generation!==config.generation)throw fail('Falta la cobertura completa de cuentas.');const [commercialConfig,commercialBefore]=await pool(['sv_commercial_pages_config',M.ROOT+'/coverage'],raw);if(commercialConfig?.ready!==true||commercialConfig.schema!==1||commercialConfig.nativeCollectionsReady!==true||commercialConfig.nativeCollectionsSchema!==1||commercialBefore?.ready!==true||commercialBefore.schema!==1||commercialBefore.generation!==commercialConfig.generation||commercialBefore.nativeCollectionsSchema!==1||commercialBefore.sales!==beforeCoverage.salesRecords||commercialBefore.payments!==beforeCoverage.paymentRecords)throw fail('Falta una cobertura comercial coherente con las cuentas.');
 const staged={...patch},changedDirectory=await Directory.update({patch:staged,raw,get}),affected={sales:new Set(),payments:new Set()},seenDependencies=new Set();
 for(const path of Object.keys(staged)){const parts=path.slice(M.ROOT.length+1).split('/');if(path.startsWith(M.ROOT+'/records/')&&['sales','payments'].includes(parts[1])&&M.key(parts[2]))affected[parts[1]].add(parts[2]);}
 const queue=[...changedDirectory,...[...affected.sales].map(id=>P.ROOT+'/sources/sales/'+id)];for(const path of queue){if(seenDependencies.has(path))continue;seenDependencies.add(path);const dependents=await raw(P.ROOT+'/dependents/'+P.hash(path))||{};for(const kind of ['sales','payments'])for(const[id,present]of Object.entries(dependents[kind]||{})){if(present!==true||!M.key(id))throw fail('La dependencia de una cuenta requiere revisión.');affected[kind].add(id);if(kind==='sales')queue.push(P.ROOT+'/sources/sales/'+id);}}
 const changes=[],commercialChanges=[],afterSales=new Map(),read=async path=>overlay(path,await raw(path),staged);function synchronize(kind,id,row,{identity,rowLabel}){if(identity.status!=='linked'||!identity.recordKey)return row;const after={...row,client:rowLabel,...(kind==='sales'?{clientKey:identity.sourceKey}:{})};if(!same(row,after))commercialChanges.push({kind,key:id,before:row,after});return after;}
 for(const id of affected.sales){const before=await raw(P.ROOT+'/sources/sales/'+id),originalBefore=await raw('sisventas/ventas/'+id);if(originalBefore&&!before)throw fail('Falta una venta en la cobertura de cuentas.');const source=await get('sisventas/ventas/'+id),commercial=overlay(M.ROOT+'/records/sales/'+id,await raw(M.ROOT+'/records/sales/'+id),staged);let after=null;if(source){if(!commercial||commercial.key!==id)throw fail('Falta la venta en su listado completo.');const resolution=await Directory.resolve(source,{read,previous:before?.identity,preserveUnresolved:before?.identityStamp===Directory.stamp(source)});after=P.saleSummaryContribution(id,synchronize('sales',id,commercial,resolution),resolution.identity,commercial.ownerUid||'',source);const Own=require('./commercial-ownership'),budgetKey=!Object.hasOwn(source,'responsableUid')?Own.linkedBudgetKey(source.presupuestoFbKey):null,budget=budgetKey?await get('sisventas/presupuestos/'+budgetKey):null;after.ownerEvidence=require('./client-account-owner-evidence').fromSaleAndBudgets(source,budgetKey&&budget?{[budgetKey]:budget}:{});Object.assign(after,{identityStamp:Directory.stamp(source),dependencies:resolution.dependencies});Object.assign(after.public,{addressKey:resolution.address.key,addressStatus:resolution.address.status});}afterSales.set(id,after);changes.push({kind:'sales',key:id,before,after});}
 for(const id of affected.payments){const before=await raw(P.ROOT+'/sources/payments/'+id),originalBefore=await raw('sisventas/pagos/'+id);if(originalBefore&&!before)throw fail('Falta un cobro en la cobertura de cuentas.');const source=await get('sisventas/pagos/'+id),commercial=overlay(M.ROOT+'/records/payments/'+id,await raw(M.ROOT+'/records/payments/'+id),staged);let after=null;if(source){if(!commercial||commercial.key!==id||commercial.nativeSchema!==1)throw fail('Falta el cobro nativo en su listado completo.');const parent=commercial.saleKey?(afterSales.has(commercial.saleKey)?afterSales.get(commercial.saleKey):await raw(P.ROOT+'/sources/sales/'+commercial.saleKey)):null;if(commercial.saleKey&&!parent)throw fail('Falta la venta del cobro en las cuentas.');const resolution=parent?{identity:parent.identity,rowLabel:parent.public.client,address:{key:parent.public.addressKey,status:parent.public.addressStatus},dependencies:[...(parent.dependencies||[]),P.ROOT+'/sources/sales/'+commercial.saleKey]}:await Directory.resolve(source,{read,previous:before?.identity,preserveUnresolved:before?.identityStamp===Directory.stamp(source)});after=P.paymentSummaryContribution(id,synchronize('payments',id,commercial,resolution),resolution.identity,parent?.ownerUid||'');Object.assign(after,{identityStamp:Directory.stamp(source),dependencies:[...new Set(resolution.dependencies)].sort()});Object.assign(after.public,{addressKey:resolution.address.key,addressStatus:resolution.address.status});}changes.push({kind:'payments',key:id,before,after});}
 if(commercialChanges.length){const coverage=overlay(M.ROOT+'/coverage',commercialBefore,staged);if(coverage.generation!==commercialBefore.generation||![commercialBefore.revision,commercialBefore.revision+1].includes(coverage.revision))throw fail('La revisión comercial cambió.');const revision=coverage.revision===commercialBefore.revision?coverage.revision+1:coverage.revision;Object.assign(staged,await M.delta(commercialChanges,{read,generation:coverage.generation,revision,nativeCollections:true}));staged[M.ROOT+'/coverage']={...coverage,revision};}
 const actual=changes.filter(change=>!same(change.before,change.after)&&!(receipt&&unchangedSale(change)));if(actual.length){const delta=await P.delta(actual,{read:raw,generation:config.generation,revision:beforeCoverage.revision+1});Object.assign(staged,delta);await rebuildLedgers({patch:staged,raw});}
 Object.assign(patch,staged);
}
async function prepare(input){const built=await P.build(input);await rebuildLedgers({patch:built.patch,raw:async()=>null});return built;}
module.exports={augment,prepare,rebuildLedgers,overlay,compiledOverlay};

},"cotizador/commercial-models/client-account-mode.v1.js":function(module,exports,require){
(function(root,factory){'use strict';const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.SVClientAccountMode=api;})(typeof window==='object'?window:globalThis,function(){'use strict';
const WRITER='coordinated-v1';
function classify(config,{installed=false}={}){
 if(config==null)return Object.freeze({state:installed?'paused':'legacy',coordinated:installed,ready:false});
 if(typeof config!=='object'||Array.isArray(config)||typeof config.ready!=='boolean'||config.writerMode!==undefined&&config.writerMode!==WRITER)throw Error('Esta versión no puede abrir las cuentas. Actualizá SisVentas.');
 const coordinated=config.ready||config.writerMode===WRITER||installed;
 if(coordinated&&(config.schema!==1||typeof config.generation!=='string'||!config.generation||config.generation.length>160))throw Error('Esta versión no puede abrir las cuentas. Actualizá SisVentas.');
 return Object.freeze({state:config.ready?'active':coordinated?'paused':'legacy',coordinated,ready:config.ready,generation:config.generation});
}
return Object.freeze({WRITER,classify});
});

},"cotizador/client-account-projection.js":function(module,exports,require){
'use strict';
const crypto=require('node:crypto'),Commercial=require('./commercial-pages-model'),Matcher=require('./payment-membership-matcher'),Identity=require('./commercial-models/client-identity-model'),Search=require('./commercial-models/collection-search-model');
const ROOT='sv_client_accounts/v1',SCHEMA=1;
const OwnerEvidence=require('./client-account-owner-evidence');
const copy=value=>value==null?null:JSON.parse(JSON.stringify(value));
const canonical=value=>value===null?'null':Array.isArray(value)?'['+value.map(canonical).join(',')+']':typeof value==='object'?'{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+canonical(value[key])).join(',')+'}':JSON.stringify(value);
const hash=value=>crypto.createHash('sha256').update(String(value)).digest('hex');
const fail=message=>Object.assign(Error(message),{code:'SV_CLIENT_ACCOUNTS_INCOMPLETE'});
const key=Commercial.key,scopes=Commercial.scopes;
const fields=(source,names)=>Object.fromEntries(names.filter(name=>source[name]!==undefined).map(name=>[name,copy(source[name])]));
const numbers=['salesRecords','paymentRecords','activeSales','activePayments','totalCents','paidCents','balanceCents'];
const emptyTotals=()=>({accounts:0,debtors:0,totalCents:0,paidCents:0,balanceCents:0,salesRecords:0,paymentRecords:0});
function validateIdentity(identity){if(!identity||!identity.accountKey||typeof identity.accountKey!=='string'||identity.accountKey.length>4096||!['linked','declared','legacy','unresolved','ambiguous'].includes(identity.status)||typeof identity.sourceKey!=='string'||typeof identity.label!=='string'||identity.recordKey&&!key(identity.recordKey))throw fail('Falta una identidad de cliente verificada.');return fields(identity,['accountKey','sourceKey','recordKey','status','label']);}
function validateRow(row,kind){if(!row||!key(row.key)||row.kind!==kind||row.schema!==SCHEMA||!key(row.accountId)||hash(row.identity?.accountKey)!==row.accountId||!row.public||row.public.key!==row.key||!key(row.public.sort)||row.ownerUid&&!key(row.ownerUid))throw fail('El miembro de la cuenta requiere revisión.');validateIdentity(row.identity);for(const name of numbers)if(!Number.isSafeInteger(row.sums[name]))throw fail('Los importes de la cuenta requieren revisión.');return row;}
function saleContribution(id,source,related,identity,owner){
 const row=Commercial.saleRow(id,source,related,{ownerUid:owner,clientKey:identity.sourceKey});return saleSummaryContribution(id,row,identity,owner,source);
}
function saleSummaryContribution(id,row,identity,owner,source){
 const eligible=!row.cancelled&&row.totalCents>0,paid=eligible?Math.min(row.totalCents,row.paidCents):0;
 return {schema:SCHEMA,kind:'sales',ownerEvidence:source?OwnerEvidence.fromSale(source):null,key:id,accountId:hash(identity.accountKey),identity:validateIdentity(identity),ownerUid:owner,public:{...fields(row,['key','number','date','sort','client','totalCents','paidCents','balanceCents','cancelled','installation','invoiced','author','ownerUid','paymentSource','clientRecordKey','presupuestoFbKey','conversionId']),embeddedRecords:require('./client-account-embedded').entries(id,source,row.paymentSource==='global'),addressKey:'',addressStatus:'unknown'},sums:{salesRecords:1,paymentRecords:0,activeSales:Number(eligible),activePayments:0,totalCents:eligible?row.totalCents:0,paidCents:paid,balanceCents:eligible?row.totalCents-paid:0},activity:null};
}
function paymentContribution(id,source,sale,related,identity){
 const row=Commercial.paymentRow(id,source,sale?.commercial,{nativeCollections:true,related});return paymentSummaryContribution(id,row,identity,sale?.ownerUid||'');
}
function paymentSummaryContribution(id,row,identity,owner){
 const activity=row.cancelled?null:{sort:row.sort,key:id,date:row.date==='0000-00-00'?null:row.date,unknownDate:row.date==='0000-00-00'};
 return{schema:SCHEMA,kind:'payments',key:id,accountId:hash(identity.accountKey),identity:validateIdentity(identity),ownerUid:owner,public:fields(row,['key','saleKey','saleNumber','client','date','sort','amountCents','cancelled','medium','hasReceipt','balanceAfterCents','currency','amountUSD','isUSD','exchangeRate','manualQuote','groupKey']),sums:{salesRecords:0,paymentRecords:1,activeSales:0,activePayments:Number(!row.cancelled),totalCents:0,paidCents:0,balanceCents:0},activity};
}
function accountSort(meta){return (Number.MAX_SAFE_INTEGER-meta.balanceCents).toString(16).padStart(16,'0')+'_'+meta.id;}
function metaFor(identity,id,generation,revision){return{schema:SCHEMA,generation,revision,id,identity:validateIdentity(identity),...Object.fromEntries(numbers.map(name=>[name,0])),latestPaymentDate:null,latestPaymentUnknown:false,debtDates:{}};}
function checkMeta(meta,generation){if(!meta||meta.schema!==SCHEMA||meta.generation!==generation||hash(meta.identity?.accountKey)!==meta.id)throw fail('La cuenta no tiene cobertura vigente.');if(meta.debtDates==null&&meta.balanceCents===0)meta.debtDates={};if(!meta.debtDates||typeof meta.debtDates!=='object'||Array.isArray(meta.debtDates)||Object.values(meta.debtDates).some(v=>!Number.isSafeInteger(v)||v<0)||Object.values(meta.debtDates).reduce((a,b)=>a+b,0)!==meta.balanceCents)throw fail('Las fechas de la deuda no tienen cobertura completa.');for(const name of numbers)if(!Number.isSafeInteger(meta[name])||name!=='paidCents'&&meta[name]<0)throw fail('La cuenta tiene totales incompletos.');if(meta.paidCents>meta.totalCents||meta.balanceCents!==meta.totalCents-meta.paidCents)throw fail('El saldo no coincide con la cuenta completa.');return meta;}
function totalsContribution(meta){const eligible=!!meta&&meta.activeSales>0;return{accounts:Number(eligible),debtors:Number(eligible&&meta.balanceCents>0),totalCents:eligible?meta.totalCents:0,paidCents:eligible?meta.paidCents:0,balanceCents:eligible?meta.balanceCents:0,salesRecords:meta?.salesRecords||0,paymentRecords:meta?.paymentRecords||0};}

// Receives verified before/after contributions from a coordinated writer. It never
// changes a sale, payment, customer or commission and never reads their roots.
async function delta(changes,{read,readFirst,generation,revision,building=false,emptyOwners=[]}={}){
 if(!key(generation)||!Number.isSafeInteger(revision)||revision<1||typeof read!=='function')throw fail('Falta la cobertura de las cuentas.');
 const seen=new Set();for(const change of changes){const identity=change.kind+'/'+change.key;if(seen.has(identity))throw fail('Un miembro aparece dos veces en la operación.');seen.add(identity);}const patch={},affected=new Map(),scopeStates=new Map(),activityPatches=new Map();
 async function scopeState(scope){if(scopeStates.has(scope))return scopeStates.get(scope);
  const results=await Promise.allSettled([read(ROOT+'/coverage/'+scope),read(ROOT+'/totals/'+scope)]);
  for(const result of results)if(result.status==='rejected')throw result.reason;
  let coverage=results[0].value;const totals=results[1].value;
  let fresh=false;if(!building&&scope.startsWith('u_')&&!coverage&&!totals&&scopeStates.get('all')?.coverage.ownerManifest===1&&await read(ROOT+'/owners/'+scope.slice(2))===null){coverage={schema:SCHEMA,generation,revision:revision-1,ready:true,salesRecords:0,paymentRecords:0};fresh=true;}if(!building&&(!coverage||coverage.ready!==true||coverage.schema!==SCHEMA||coverage.generation!==generation||!totals&&!fresh||totals&&(totals.generation!==generation||totals.revision!==coverage.revision)))throw fail('El ámbito de la cuenta todavía no está preparado.');if(!building&&scope==='all'&&revision!==coverage.revision+1)throw fail('La revisión de la cuenta cambió.');const value={coverage:coverage||{schema:SCHEMA,generation,revision,salesRecords:0,paymentRecords:0},totals:totals?copy(totals):{schema:SCHEMA,generation,revision,...emptyTotals(),debtDates:{}}};for(const field of Object.keys(emptyTotals()))if(!Number.isSafeInteger(value.totals[field]))throw fail('Los totales del ámbito están incompletos.');if(value.totals.debtDates==null&&value.totals.balanceCents===0)value.totals.debtDates={};if(!value.totals.debtDates||typeof value.totals.debtDates!=='object'||Array.isArray(value.totals.debtDates))throw fail('Las fechas de deuda del ámbito están incompletas.');scopeStates.set(scope,value);return value;}
 async function account(scope,id,identity){const name=scope+'/'+id;if(affected.has(name))return affected.get(name);const path=ROOT+'/records/'+name,before=await read(path);if(before)checkMeta(before,generation);if(!before&&!activityPatches.has(id))activityPatches.set(id,new Map());const item={scope,id,path,before:copy(before),after:before?copy(before):metaFor(identity,id,generation,revision)};affected.set(name,item);await scopeState(scope);return item;}
 const globalScope=await scopeState('all'),evidenceEnabled=building||globalScope.coverage.ownerEvidenceVersion===1;
 if(evidenceEnabled&&!building){const header=await read(ROOT+'/ownerEvidence');if(header?.schema!==1||header.ready!==true||header.generation!==generation||header.revision!==globalScope.coverage.revision||header.salesRecords!==globalScope.coverage.salesRecords)throw fail('Falta la evidencia completa de responsables.');}
 for(const change of changes){if(!['sales','payments'].includes(change.kind)||!key(change.key))throw fail('Cambio de cuenta inválido.');for(const row of [change.before,change.after])if(row)validateRow(row,change.kind);if(change.before&&change.before.key!==change.key||change.after&&change.after.key!==change.key)throw fail('La clave del miembro no coincide.');const sourcePath=ROOT+'/sources/'+change.kind+'/'+change.key,stored=await read(sourcePath);if(canonical(stored??null)!==canonical(change.before??null))throw fail('El registro de cuenta cambió durante la operación.');patch[sourcePath]=change.after||null;
  if(evidenceEnabled&&change.kind==='sales')Object.assign(patch,OwnerEvidence.additions([change.before,change.after].filter(Boolean).map(row=>row.ownerEvidence)));

  for(const [row,sign]of [[change.before,-1],[change.after,1]])if(row){for(const dependency of row.dependencies||[])patch[ROOT+'/dependents/'+hash(dependency)+'/'+row.kind+'/'+row.key]=sign>0?true:null;for(const scope of scopes(row.ownerUid)){const item=await account(scope,row.accountId,row.identity);for(const name of numbers)item.after[name]+=sign*row.sums[name];if(row.kind==='sales'&&row.sums.balanceCents){const day=row.public.date||'0000-00-00';item.after.debtDates[day]=(item.after.debtDates[day]||0)+sign*row.sums.balanceCents;if(item.after.debtDates[day]===0)delete item.after.debtDates[day];}if(sign>0){const ambiguous=item.after.identity.status==='ambiguous'||row.identity.status==='ambiguous';item.after.identity=copy(row.identity);if(ambiguous)item.after.identity.status='ambiguous';}patch[ROOT+'/members/'+scope+'/'+row.accountId+'/'+change.kind+'/'+row.public.sort]=sign>0?row.public:null;const state=await scopeState(scope);state.coverage[change.kind==='sales'?'salesRecords':'paymentRecords']+=sign;}
   if(row.activity){const path=ROOT+'/activity/'+row.accountId+'/'+row.activity.sort;patch[path]=sign>0?row.activity:null;if(!activityPatches.has(row.accountId))activityPatches.set(row.accountId,new Map());activityPatches.get(row.accountId).set(row.activity.sort,sign>0?row.activity:null);}
  }
 }
 // Last-payment date is global metadata already available to account readers,
 // but financial totals remain isolated by the sale's verified owner scope.
 for(const [id,updates]of activityPatches){const existingScopes=await read(ROOT+'/accountScopes/'+id)||{};let identity=[...affected.values()].find(item=>item.id===id)?.after.identity;if(!identity)throw fail('Falta el cliente de la actividad.');for(const[scope,value]of Object.entries(existingScopes))if(value===true)await account(scope,id,identity);
  const candidates=new Map();let cursor=null;for(let pass=0;pass<Math.ceil(updates.size/50)+2;pass++){const values=readFirst?await readFirst(ROOT+'/activity/'+id,50,cursor):await read(ROOT+'/activity/'+id)||{},entries=Object.entries(values).sort(([a],[b])=>a.localeCompare(b));for(const[sort,value]of entries)if(!updates.has(sort)&&value)candidates.set(sort,value);if(candidates.size||entries.length<50||!readFirst)break;cursor=entries.at(-1)[0];}
  for(const[sort,value]of updates)if(value)candidates.set(sort,value);const latest=[...candidates].sort(([a],[b])=>a.localeCompare(b))[0]?.[1];for(const item of affected.values())if(item.id===id){item.after.latestPaymentDate=latest?.date||null;item.after.latestPaymentUnknown=latest?.unknownDate===true;}
 }
 for(const item of affected.values()){const {scope,id,before}=item;let after=item.after;after.revision=revision;checkMeta(after,generation);if(after.salesRecords+after.paymentRecords===0)after=null;else after.sort=accountSort(after);patch[item.path]=after;patch[ROOT+'/accountScopes/'+id+'/'+scope]=after?true:null;
  for(const [meta,sign]of [[before,-1],[after,1]])if(meta&&meta.activeSales>0){patch[ROOT+'/pages/'+scope+'/'+accountSort(meta)]=sign>0?meta:null;patch[ROOT+'/pagesByStatus/'+scope+'/'+(meta.balanceCents>0?'pending':'settled')+'/'+accountSort(meta)]=sign>0?meta:null;for(const term of Search.terms({number:meta.identity.sourceKey,client:meta.identity.label},'collection')){patch[ROOT+'/search/'+scope+'/'+term+'/'+accountSort(meta)]=sign>0?id:null;patch[ROOT+'/searchByStatus/'+scope+'/'+(meta.balanceCents>0?'pending':'settled')+'/'+term+'/'+accountSort(meta)]=sign>0?id:null;}}
  const state=await scopeState(scope),old=totalsContribution(before),next=totalsContribution(after);for(const field of Object.keys(emptyTotals()))state.totals[field]+=next[field]-old[field];for(const[meta,sign]of [[before,-1],[after,1]])if(meta?.activeSales>0)for(const[day,value]of Object.entries(meta.debtDates||{})){state.totals.debtDates[day]=(state.totals.debtDates[day]||0)+sign*value;if(state.totals.debtDates[day]===0)delete state.totals.debtDates[day];}
 }
 for(const uid of emptyOwners){if(!key(uid))throw fail('Responsable inválido.');await scopeState('u_'+uid);}if(building)await scopeState('all');
 for(const [scope,state]of scopeStates){for(const [name,value]of Object.entries(state.totals))if(Object.hasOwn(emptyTotals(),name)&&(!Number.isSafeInteger(value)||name!=='paidCents'&&value<0))throw fail('El resumen completo de cuentas no coincide.');if(state.totals.balanceCents!==state.totals.totalCents-state.totals.paidCents)throw fail('La deuda histórica no coincide con el resumen.');for(const field of ['salesRecords','paymentRecords'])if(!Number.isSafeInteger(state.coverage[field])||state.coverage[field]<0||state.coverage[field]!==state.totals[field])throw fail('La cobertura no coincide con los miembros completos.');if(scope==='all'){state.coverage.ownerManifest=1;if(evidenceEnabled){state.coverage.ownerEvidenceVersion=1;patch[ROOT+'/ownerEvidence']={schema:1,ready:true,generation,revision,salesRecords:state.coverage.salesRecords};}}else if(scope.startsWith('u_'))patch[ROOT+'/owners/'+scope.slice(2)]=true;state.coverage.revision=revision;state.coverage.ready=true;state.totals.revision=revision;patch[ROOT+'/coverage/'+scope]=state.coverage;patch[ROOT+'/totals/'+scope]=state.totals;}
 return patch;
}

async function build({sales,payments,customers,owner,owners=[],budgets,generation,revision=1}={}){
 if(!sales||!payments||!customers||!['clients','index','structures'].every(name=>Object.hasOwn(customers,name)&&customers[name]!==undefined)||typeof owner!=='function')throw fail('Falta el directorio completo de identidades o responsables.');
 if(Object.values(sales).some(s=>s&&!Object.hasOwn(s,'responsableUid')&&require('./commercial-ownership').linkedBudgetKey(s.presupuestoFbKey))&&(!budgets||typeof budgets!=='object'||Array.isArray(budgets)))throw fail('Falta la fuente de presupuestos para verificar responsables históricos.');
 const identities=Identity.create({clients:customers.clients||{},index:customers.index||{},structures:customers.structures||{}}),salesByRef=new Map(),salesContext=new Map(),bySale=new Map(),paymentSale=new Map();
 for(const[id,sale]of Object.entries(sales)){if(!key(id)||!sale)throw fail('Venta inválida en la cobertura.');for(const[kind,values]of Object.entries(Matcher.saleReferences({...sale,fbKey:id})))for(const value of values){const ref=kind+'/'+hash(value);if(!salesByRef.has(ref))salesByRef.set(ref,new Set());salesByRef.get(ref).add(id);}bySale.set(id,[]);}
 for(const[id,payment]of Object.entries(payments)){if(!key(id)||!payment)throw fail('Cobro inválido en la cobertura.');const candidates=new Set();for(const[kind,values]of Object.entries(Matcher.paymentReferences(payment)))for(const value of Array.isArray(values)?values:[])for(const sale of salesByRef.get(kind+'/'+hash(value))||[])candidates.add(sale);const matches=[...candidates].filter(sale=>Matcher.belongsToSale(payment,{...sales[sale],fbKey:sale}));if(matches.length>1)throw fail('Un cobro tiene más de una venta posible; no se puede declarar completa la cuenta.');paymentSale.set(id,matches[0]||null);if(matches.length)bySale.get(matches[0]).push({...payment,fbKey:id});}
 const changes=[];for(const[id,sale]of Object.entries(sales)){const identity=identities.resolve(sale),uid=owner(sale,id)||'';if(typeof uid!=='string'||uid&&!key(uid))throw fail('No se pudo verificar el responsable de una venta.');const contribution=saleContribution(id,sale,bySale.get(id),identity,uid),address=identities.resolveAddress(sale);contribution.ownerEvidence=OwnerEvidence.fromSaleAndBudgets(sale,budgets);contribution.public.addressKey=address.key;contribution.public.addressStatus=address.status;const context={identity,ownerUid:uid,commercial:Commercial.saleRow(id,sale,bySale.get(id),{ownerUid:uid,clientKey:identity.sourceKey})};salesContext.set(id,context);changes.push({kind:'sales',key:id,before:null,after:contribution});}
 for(const[id,payment]of Object.entries(payments)){const saleId=paymentSale.get(id),sale=saleId?salesContext.get(saleId):null,identity=sale?.identity||identities.resolve(payment),contribution=paymentContribution(id,payment,sale,saleId?bySale.get(saleId):[],identity);if(saleId){const address=identities.resolveAddress(sales[saleId]);contribution.public.addressKey=address.key;contribution.public.addressStatus=address.status;}else{const address=identities.resolveAddress(payment);contribution.public.addressKey=address.key;contribution.public.addressStatus=address.status;}changes.push({kind:'payments',key:id,before:null,after:contribution});}
 const Directory=require('./client-account-directory'),directory=Directory.prepare(customers),readDirectory=async path=>{if(Object.hasOwn(directory,path))return directory[path];const prefix=path+'/';const rows=Object.entries(directory).filter(([p])=>p.startsWith(prefix)&&!p.slice(prefix.length).includes('/'));return rows.length?Object.fromEntries(rows.map(([p,v])=>[p.slice(prefix.length),v])):null;};
 for(const change of changes){
  const source=change.kind==='sales'?sales[change.key]:payments[change.key];
  const parent=change.kind==='payments'&&paymentSale.get(change.key);
  const resolution=await Directory.resolve(parent?sales[parent]:source,{read:readDirectory});
  if(parent)resolution.dependencies.push(ROOT+'/sources/sales/'+parent);
  // Una venta sin nombre queda pendiente hasta la actualización coordinada.
  // La identidad de la cuenta y la etiqueta de un pago vinculado siguen verificadas.
  if(resolution.identity.status==='linked'&&(change.kind!=='sales'||source.cliente))
   change.after.public.client=resolution.rowLabel;
  change.after.identity=resolution.identity;
  change.after.accountId=hash(resolution.identity.accountKey);
  Object.assign(change.after,{identityStamp:Directory.stamp(source),dependencies:[...new Set(resolution.dependencies)].sort()});
 }
 const patch={...directory,...await delta(changes,{read:async()=>null,generation,revision,building:true,emptyOwners:owners})};return{patch,generation,revision,sales:Object.keys(sales).length,payments:Object.keys(payments).length};
}
// Internal preparation only. The caller must hold the shared writer fence and
// verify Auth/profile/role again before commit; this is not a public route.
async function prepareEmptyScope({uid,aliases,generation,read}={}){
 const coverage=await read(ROOT+'/coverage/all'),evidence=await read(ROOT+'/ownerEvidence');
 await OwnerEvidence.proveEmpty({identity:uid,aliases,generation,coverage,evidence,read});
 if(await read(ROOT+'/coverage/u_'+uid)!==null||await read(ROOT+'/totals/u_'+uid)!==null)throw fail('El ámbito ya existe o requiere revisión.');
 return delta([],{read,generation,revision:coverage.revision+1,emptyOwners:[uid]});
}
module.exports={ROOT,SCHEMA,prepareEmptyScope,hash,build,delta,checkMeta,validateRow,saleContribution,paymentContribution,saleSummaryContribution,paymentSummaryContribution};

},"cotizador/commercial-models/client-identity-model.js":function(module,exports,require){
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.SVClientIdentityModel=api;})(typeof window==='object'?window:null,function(){'use strict';
const recordRefs=['clienteFbKey','clienteKey','clienteId','idCliente','idClienteOriginal','fbKeyCliente','id_cli'];
const clientRefs=['fbKey','clienteFbKey','clienteKey','id','clienteId','idCliente','idClienteOriginal'];
const text=value=>{if(value&&typeof value==='object'||typeof value==='function'||typeof value==='symbol')throw Error('La referencia del cliente no es textual.');return String(value||'').trim();},own=(object,key)=>Object.hasOwn(object,key)?object[key]:undefined,physicalKey=key=>typeof key==='string'&&key.length>0&&new TextEncoder().encode(key).length<=768&&!/[.#$\[\]\/\x00-\x1f\x7f]/.test(key)&&!['__proto__','constructor','prototype'].includes(key),unique=values=>[...new Set(values.filter(Boolean))];
function variants(value){if(typeof value==='number'&&!Number.isSafeInteger(value))throw Error('La referencia numérica del cliente perdió precisión.');const key=text(value);if(!key)return[];if(key.length>768)throw Error('La referencia del cliente es demasiado larga.');return unique([key,...(/^\d+$/.test(key)?[key.replace(/^0+(?=\d)/,'')]:[])]);}
function refs(source,fields){return unique(fields.flatMap(field=>variants(source?.[field])));}
function create({clients={},index={},structures={}}={}){
 const entries=Object.entries(clients).map(([key,value])=>{if(!physicalKey(key)||!value||typeof value!=='object'||Array.isArray(value)||value.fbKey&&value.fbKey!==key)throw Error('El directorio contiene una identidad técnica contradictoria.');return{...value,fbKey:key};}),byKey=new Map(entries.map(value=>[value.fbKey,value])),aliases=new Map();
 for(const client of entries)for(const alias of refs(client,clientRefs)){if(!aliases.has(alias))aliases.set(alias,new Set());aliases.get(alias).add(client.fbKey);}
 function rootOf(key){let client=byKey.get(key),seen=new Set();if(!client)return{recordKey:'',uncertain:true};const unified=own(index,key),principal=unified?.clienteKey&&own(structures,unified.clienteKey)?.principalLegacyFbKey;if(principal){if(!byKey.has(String(principal)))return{recordKey:'',uncertain:true};client=byKey.get(String(principal));}
  while(client?.clientePrincipalFbKey){const parent=String(client.clientePrincipalFbKey);if(seen.has(parent))return{recordKey:'',uncertain:true,reason:'cycle'};if(!byKey.has(parent))return{recordKey:'',uncertain:true,reason:'missing'};seen.add(parent);client=byKey.get(parent);}return{recordKey:client?.fbKey||'',uncertain:!client};}
 function candidate(key){const logical=text(own(index,key)?.clienteKey)||key,root=rootOf(key);return{logical,recordKey:root.recordKey,uncertain:root.uncertain,reason:root.reason||''};}
 function resolve(source){source=source||{};const declared=text(source.clientePrincipalKey),references=refs(source,recordRefs),matches=new Map();for(const ref of references)for(const key of aliases.get(ref)||[])matches.set(key,candidate(key));const logical=unique([...matches.values()].map(value=>value.logical)),roots=unique([...matches.values()].map(value=>value.recordKey)),uncertain=[...matches.values()].some(value=>value.uncertain),legacyKey=text(source.clienteFbKey||source.clienteKey||source.clienteId||source.idCliente||source.idClienteOriginal||source.cliente||'Sin cliente'),label=text(source.cliente||source.clienteNombre||source.nombreCliente||'Sin cliente');
  if(declared){const conflict=logical.some(value=>value!==declared),linked=!conflict&&!uncertain&&logical.length===1&&roots.length===1;return{accountKey:'client:'+declared,sourceKey:declared,recordKey:linked?roots[0]:'',status:conflict?'ambiguous':linked?'linked':'declared',label};}
  if(logical.length===1){const linked=!uncertain&&roots.length===1;return{accountKey:'client:'+logical[0],sourceKey:logical[0],recordKey:linked?roots[0]:'',status:linked?'linked':[...matches.values()].some(value=>value.reason==='cycle')?'ambiguous':'unresolved',label};}
  if(logical.length>1)return{accountKey:'ambiguous:'+JSON.stringify(references.slice().sort()),sourceKey:legacyKey,recordKey:'',status:'ambiguous',label};
  return{accountKey:'legacy:'+legacyKey,sourceKey:legacyKey,recordKey:'',status:references.length?'unresolved':'legacy',label};
 }
 function resolveAddress(source){source=source||{};const explicit=refs(source,['domicilioFbKey','sedeFbKey','clienteSedeFbKey','domicilioId','sedeId']),references=explicit.length?explicit:refs(source,recordRefs),keys=new Set();for(const ref of references)for(const key of aliases.get(ref)||[])keys.add(key);if(keys.size!==1)return{key:'',status:keys.size>1?'ambiguous':'unknown'};const key=[...keys][0],identity=resolve(source),logical=candidate(key).logical;if(identity.status==='ambiguous'||identity.accountKey.startsWith('client:')&&logical!==identity.sourceKey)return{key:'',status:'ambiguous'};return{key,status:explicit.length?'explicit':'referenced'};}
 return Object.freeze({resolve,resolveAddress,variants,bindings:()=>Object.fromEntries([...aliases].map(([alias,keys])=>[alias,[...keys].map(key=>({key,...candidate(key)}))]))});
}
return Object.freeze({create,variants});});

},"cotizador/client-account-owner-evidence.js":function(module,exports,require){
'use strict';
const crypto=require('node:crypto');
const ROOT='sv_client_accounts/v1';
const uid=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v);
// Same normalization as commercial-ownership; accents deliberately remain distinct.
const normalize=v=>String(v||'').trim().normalize('NFC').toLocaleLowerCase('es');
const hash=v=>crypto.createHash('sha256').update(normalize(v)).digest('hex');
const fail=()=>Object.assign(Error('No se puede verificar un ámbito vacío. Un administrador debe revisar su habilitación.'),{code:'SV_CLIENT_ACCOUNTS_INCOMPLETE'});
function fromRecord(record,domain='ventas'){
 if(!record||typeof record!=='object'||Array.isArray(record))throw fail();
 let explicit=[];
 if(Object.hasOwn(record,'responsableUid'))explicit=[record.responsableUid];
 else explicit=['creadaPorUid','creadoPorUid','usuarioUid','empleadoUid'].map(k=>record[k]).filter(Boolean);
 const names=explicit.length||Object.hasOwn(record,'responsableUid')?[]:(domain==='presupuestos'?['creadoPor','usuario','empleado']:['creadaPor','creadoPor','createdBy','usuario']).map(k=>record[k]).filter(Boolean);
 const uids=[...new Set(explicit.filter(uid))].sort(),legacyAliases=[...new Set(names.map(hash))].sort();return{schema:1,complete:true,uidsCount:uids.length,legacyAliasesCount:legacyAliases.length,uids,legacyAliases};
}
const fromSale=record=>fromRecord(record,'ventas');
function fromSaleAndBudgets(record,budgets){const source=require('./commercial-ownership').ownerSource(record,'ventas',budgets),rows=[fromSale(record),fromRecord(source.record,source.domain)],uids=[...new Set(rows.flatMap(row=>row.uids))].sort(),legacyAliases=[...new Set(rows.flatMap(row=>row.legacyAliases))].sort();return{schema:1,complete:true,uidsCount:uids.length,legacyAliasesCount:legacyAliases.length,uids,legacyAliases};}
function validate(value){const uids=value?.uids??(value?.uidsCount===0?[]:null),legacyAliases=value?.legacyAliases??(value?.legacyAliasesCount===0?[]:null);if(value?.schema!==1||value.complete!==true||!Array.isArray(uids)||!Array.isArray(legacyAliases)||value.uidsCount!==uids.length||value.legacyAliasesCount!==legacyAliases.length||uids.some(v=>!uid(v))||legacyAliases.some(v=>typeof v!=='string'||!/^[a-f0-9]{64}$/.test(v)))throw fail();return{...value,uids,legacyAliases};}
function additions(rows){const patch={};for(const row of rows){const value=validate(row);for(const id of value.uids)patch[ROOT+'/ownerUIDHistory/'+id]=true;for(const alias of value.legacyAliases)patch[ROOT+'/ownerAliasHistory/'+alias]=true;}return patch;}
// Proof only: never writes coverage and never treats absent evidence as an empty history.
async function proveEmpty({identity,aliases,generation,coverage,evidence,read}){
 if(!uid(identity)||!Array.isArray(aliases)||!aliases.length||aliases.some(v=>typeof v!=='string'||!normalize(v))||typeof read!=='function'||coverage?.ready!==true||coverage.schema!==1||coverage.ownerEvidenceVersion!==1||coverage.generation!==generation||!Number.isSafeInteger(coverage.revision)||coverage.revision<1||!Number.isSafeInteger(coverage.salesRecords)||coverage.salesRecords<0||evidence?.schema!==1||evidence.ready!==true||evidence.generation!==generation||evidence.revision!==coverage.revision||evidence.salesRecords!==coverage.salesRecords)throw fail();
 const paths=[ROOT+'/owners/'+identity,ROOT+'/ownerUIDHistory/'+identity,...new Set(aliases.map(a=>ROOT+'/ownerAliasHistory/'+hash(a)))];
 for(const path of paths)if(await read(path)!==null)throw fail();
 return{schema:1,generation,revision:coverage.revision,uid:identity,verifiedEmpty:true};
}
module.exports={ROOT,fromSale,fromRecord,fromSaleAndBudgets,validate,additions,proveEmpty};

},"cotizador/client-account-embedded.js":function(module,exports,require){
'use strict';
const crypto=require('node:crypto'),M=require('./commercial-pages-model');
const canonical=value=>value==null?'null':Array.isArray(value)?'['+value.map(canonical).join(',')+']':typeof value==='object'?'{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}':JSON.stringify(value),digest=value=>crypto.createHash('sha256').update(canonical(value)).digest('hex');
function entries(saleKey,sale,hasGlobals){if(hasGlobals||!Array.isArray(sale?.pagos))return[];return sale.pagos.flatMap((payment,index)=>{if(!M.activePayment(payment))return[];const row=M.paymentRow('embedded-'+index,payment),paymentHash=digest(payment),token=digest([saleKey,index,paymentHash]);return[{token,index,paymentHash,date:row.date,amountCents:row.amountCents,medium:row.medium||'Efectivo',hasReceipt:!!(payment.comprobanteAdjunto||payment.comprobanteRef||payment.comprobante||payment.comprobanteCuenta&&(payment.grupoPago||payment.pagoCuentaGrupo))}];});}
function document(value){const raw=value?.data?value:typeof value==='string'?{data:value}:null;if(!raw)return null;const data=String(raw.data||''),match=data.match(/^data:(application\/pdf|image\/(?:png|jpeg|webp));base64,[A-Za-z0-9+/=\r\n]+$/);if(!match||data.length>3*1024*1024)throw Object.assign(Error('El comprobante histórico tiene un formato no admitido.'),{statusCode:422});return{data,tipo:match[1],nombre:String(raw.nombre||'Comprobante histórico').slice(0,200),...(Number.isSafeInteger(raw.ts)?{ts:raw.ts}:{})};}
module.exports={entries,digest,document};

},"cotizador/client-account-directory.js":function(module,exports,require){
'use strict';
const Identity=require('./commercial-models/client-identity-model'),M=require('./commercial-pages-model'),crypto=require('node:crypto');
const ROOT='sv_client_accounts/v1/directory',hash=value=>crypto.createHash('sha256').update(String(value)).digest('hex'),refs=['clienteFbKey','clienteKey','clienteId','idCliente','idClienteOriginal','fbKeyCliente','id_cli'],clientFields=['id','clienteFbKey','clienteKey','clienteId','idCliente','idClienteOriginal','clientePrincipalFbKey','nombre'];
const copy=value=>value==null?null:structuredClone(value),pick=(value,fields)=>Object.fromEntries(fields.filter(k=>value?.[k]!==undefined).map(k=>[k,copy(value[k])])),aliases=(key,row)=>[...new Set([key,...clientFields.filter(k=>k!=='clientePrincipalFbKey'&&k!=='nombre').flatMap(k=>Identity.variants(row?.[k]))])];
const fail=()=>Object.assign(Error('La identidad del cliente requiere revisión antes de actualizar su cuenta.'),{code:'SV_CLIENT_IDENTITY_INCOMPLETE'});
function stamp(source){return hash(JSON.stringify(require('./payment-membership-index').normalizeRtdb(pick(source,[...refs,'clientePrincipalKey','domicilioFbKey','sedeFbKey','clienteSedeFbKey','domicilioId','sedeId']))||{}));}
function prepare(customers){if(!customers||!['clients','index','structures'].every(k=>Object.hasOwn(customers,k)))throw fail();Identity.create(customers);const patch={};for(const[key,row]of Object.entries(customers.clients||{})){patch[ROOT+'/clients/'+key]=pick(row,clientFields);for(const ref of aliases(key,row))patch[ROOT+'/aliases/'+hash(ref)+'/'+key]=true;}for(const[key,row]of Object.entries(customers.index||{})){if(!M.key(key))throw fail();patch[ROOT+'/index/'+key]=pick(row,['clienteKey']);}for(const[key,row]of Object.entries(customers.structures||{})){if(!M.key(key))throw fail();patch[ROOT+'/structures/'+key]=pick(row,['principalLegacyFbKey']);}return patch;}
async function update({patch,raw,get}){
 const changed=new Set();for(const[domain,kind]of [['clientes','clients'],['clientes_unificados_indice','index'],['clientes_unificados','structures']]){
  const root='sisventas/'+domain,ids=new Set();for(const path of Object.keys(patch)){if(path===root){if(!patch[path]||typeof patch[path]!=='object')throw fail();const previous=await raw(ROOT+'/'+kind)||{};for(const key of new Set([...Object.keys(previous),...Object.keys(patch[path])]))ids.add(key);}else if(path.startsWith(root+'/'))ids.add(path.slice(root.length+1).split('/')[0]);}
  for(const key of ids){if(!M.key(key))throw fail();const technical=ROOT+'/'+kind+'/'+key,before=await raw(technical),source=Object.hasOwn(patch,root)?patch[root][key]??null:await get(root+'/'+key),after=source===null?null:pick(source,kind==='clients'?clientFields:kind==='index'?['clienteKey']:['principalLegacyFbKey']);if(JSON.stringify(before)===JSON.stringify(after))continue;patch[technical]=after;changed.add(technical);
   if(kind==='clients')for(const[row,sign]of [[before,-1],[after,1]])if(row)for(const alias of aliases(key,row)){const path=ROOT+'/aliases/'+hash(alias);patch[path+'/'+key]=sign>0?true:null;changed.add(path);}
  }
 }
 return changed;
}
async function resolve(source,{read,previous=null,preserveUnresolved=false}={}){
 const dependencies=new Set(),clients={},index={},structures={},pending=new Set(),required=new Set(),readPoint=async path=>{dependencies.add(path);return read(path);};
 const references=[...new Set(refs.concat(['domicilioFbKey','sedeFbKey','clienteSedeFbKey','domicilioId','sedeId']).flatMap(k=>Identity.variants(source?.[k])))];
 for(const ref of references){const bucket=await readPoint(ROOT+'/aliases/'+hash(ref))||{};if(Object.keys(bucket).length>100)throw fail();for(const[key,value]of Object.entries(bucket)){if(value!==true||!M.key(key))throw fail();pending.add(key);required.add(key);}}
 let steps=0;for(const key of pending){if(++steps>256)throw fail();const client=await readPoint(ROOT+'/clients/'+key);if(!client){if(required.has(key))throw fail();continue;}clients[key]=client;const entry=await readPoint(ROOT+'/index/'+key);if(entry){index[key]=entry;const group=entry.clienteKey;if(!M.key(group))throw fail();if(!Object.hasOwn(structures,group)){structures[group]=await readPoint(ROOT+'/structures/'+group)||{};const principal=structures[group].principalLegacyFbKey;if(principal){if(!M.key(principal))throw fail();pending.add(principal);}}}if(client.clientePrincipalFbKey){if(!M.key(client.clientePrincipalFbKey))throw fail();pending.add(client.clientePrincipalFbKey);}}
 const model=Identity.create({clients,index,structures}),calculated=model.resolve(source),frozen=preserveUnresolved&&previous&&['legacy','unresolved','ambiguous'].includes(previous.status),identity=frozen?{...previous,label:calculated.label}:preserveUnresolved&&previous?.status==='linked'&&calculated.accountKey!==previous.accountKey&&['legacy','unresolved'].includes(calculated.status)?{...previous,status:'unresolved',recordKey:''}:calculated;
 if(identity.status==='linked'&&clients[identity.recordKey]?.nombre)identity.label=String(clients[identity.recordKey].nombre).slice(0,300);
 // La cuenta se agrupa por titular. La fila representa al cliente de la venta,
 // nunca al domicilio de instalación ni a una coincidencia por nombre.
 const key=String(source.clienteFbKey||source.clienteKey||'');
 let rowLabel=identity.label;
 if(identity.status==='linked'&&key&&key!==identity.recordKey){
  const record=Object.hasOwn(clients,key)&&model.resolveAddress({clienteFbKey:key}).key===key?clients[key]:null;
  rowLabel=String(record?.nombre||source.cliente||'Sin cliente').slice(0,300);
 }
 return{identity,rowLabel,address:frozen?{key:'',status:previous.status==='ambiguous'?'ambiguous':'unknown'}:model.resolveAddress(source),dependencies:[...dependencies].sort(),identityStamp:stamp(source)};
}
module.exports={ROOT,prepare,update,resolve,stamp,hash};

},"cotizador/client-account-ledger.js":function(module,exports,require){
'use strict';
const crypto=require('node:crypto'),Projection=require('./client-account-projection');
const hash=value=>crypto.createHash('sha256').update(value).digest('hex'),fail=()=>Object.assign(Error('El extracto no coincide con la cuenta completa. Volvé a actualizar.'),{code:'SV_CLIENT_LEDGER_INCOMPLETE'}),copy=value=>JSON.parse(JSON.stringify(value)),validDate=value=>{if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;const[y,m,d]=value.split('-').map(Number),date=new Date(Date.UTC(y,m-1,d));return date.getUTCFullYear()===y&&date.getUTCMonth()===m-1&&date.getUTCDate()===d;},sum=(a,b)=>{const value=a+b;if(!Number.isSafeInteger(value))throw fail();return value;};
// Receives the complete minimal membership of one authorized client scope.
// It never manufactures a reconciliation row from a partial page or changes money.
function build({account,sales,payments}={}){
 if(!account||!Array.isArray(sales)||!Array.isArray(payments)||sales.length!==account.salesRecords||payments.length!==account.paymentRecords)throw fail();Projection.checkMeta(account,account.generation);
 const seen=new Set();for(const[kind,rows]of [['sales',sales],['payments',payments]])for(const row of rows){Projection.validateRow(row,kind);const id=kind+'/'+row.key;if(row.accountId!==account.id||seen.has(id))throw fail();seen.add(id);}
 const moves=[],bySale=new Map(),saleKeys=new Set(sales.map(row=>row.key));let excludedPayments=0;
 for(const payment of payments){const sale=payment.public.saleKey;if(!saleKeys.has(sale)){excludedPayments++;continue;}if(!bySale.has(sale))bySale.set(sale,[]);bySale.get(sale).push(payment);}
 function movement(value){value.id=hash(JSON.stringify([account.id,value.kind,value.saleKey,value.date,value.medium||'',value.legacy===true]));value.unknownDate=!validDate(value.date);value.date=value.unknownDate?'':value.date;value.sort=(value.date||'0000-00-00').replace(/-/g,'')+'_'+(value.kind==='sale'?'0':'1')+'_'+value.id;moves.push(value);}
 for(const sale of sales){if(!sale.sums.activeSales)continue;const row=sale.public,total=sale.sums.totalCents,targetPaid=sale.sums.paidCents,related=bySale.get(sale.key)||[],groups=new Map();
  movement({kind:'sale',saleKey:sale.key,saleNumber:row.number,date:row.date,debitCents:total,creditCents:0,paymentKeys:[]});
  for(const payment of related){if(!payment.sums.activePayments)continue;const p=payment.public,date=validDate(p.date)?p.date:'',medium=String(p.medium||'Efectivo'),identity=JSON.stringify([date,medium.toLowerCase()]);if(!groups.has(identity))groups.set(identity,{date,medium,originalCents:0,paymentKeys:[],receiptPaymentKeys:[],embeddedTokens:[],hasReceipt:false});const group=groups.get(identity);group.originalCents=sum(group.originalCents,p.amountCents);group.paymentKeys.push(payment.key);if(p.hasReceipt===true)group.receiptPaymentKeys.push(payment.key);group.hasReceipt=group.hasReceipt||p.hasReceipt===true;}
  if(!related.length&&row.paymentSource==='embedded')for(const payment of row.embeddedRecords||[]){const date=validDate(payment.date)?payment.date:'',medium=String(payment.medium||'Efectivo'),identity=JSON.stringify([date,medium.toLowerCase()]);if(!groups.has(identity))groups.set(identity,{date,medium,originalCents:0,paymentKeys:[],receiptPaymentKeys:[],embeddedTokens:[],hasReceipt:false});const group=groups.get(identity);group.originalCents=sum(group.originalCents,payment.amountCents);if(payment.hasReceipt)group.embeddedTokens.push(payment.token);group.hasReceipt=group.hasReceipt||payment.hasReceipt===true;}
  let cumulative=0,applied=0;for(const group of [...groups.values()].sort((a,b)=>a.date.localeCompare(b.date)||a.medium.localeCompare(b.medium))){cumulative=sum(cumulative,group.originalCents);const next=Math.min(total,cumulative),creditCents=sum(next,-applied);applied=next;movement({kind:'payment',saleKey:sale.key,saleNumber:row.number,...group,paymentKeys:group.paymentKeys.sort(),debitCents:0,creditCents,limitedToSale:creditCents!==group.originalCents});}
  if(applied!==targetPaid){if(related.length||groups.size)throw fail();movement({kind:'payment',saleKey:sale.key,saleNumber:row.number,date:row.date,debitCents:0,creditCents:targetPaid,originalCents:null,paymentKeys:[],legacy:true,hasReceipt:false});}
 }
 moves.sort((a,b)=>a.sort.localeCompare(b.sort));let debitCents=0,creditCents=0,balanceCents=0;for(const row of moves){debitCents=sum(debitCents,row.debitCents);creditCents=sum(creditCents,row.creditCents);row.openingCents=balanceCents;balanceCents=sum(balanceCents,sum(row.debitCents,-row.creditCents));row.balanceCents=balanceCents;}
 if(debitCents!==account.totalCents||creditCents!==account.paidCents||balanceCents!==account.balanceCents)throw fail();return{schema:1,generation:account.generation,revision:account.revision,accountId:account.id,totalCents:debitCents,paidCents:creditCents,balanceCents,movements:moves,excludedPayments,unknownDates:moves.filter(row=>row.unknownDate).length};
}
function page(ledger,{cursor=null,from=null,to=null}={}){
 if(!ledger||ledger.schema!==1||!Array.isArray(ledger.movements)||from!==null&&!validDate(from)||to!==null&&!validDate(to)||from&&to&&from>to||cursor!==null&&typeof cursor!=='string')throw fail();const all=ledger.movements,filtered=all.filter(row=>(!from||row.date>=from)&&(!to||row.date<=to)),at=cursor===null?0:filtered.findIndex(row=>row.sort===cursor)+1;if(cursor!==null&&at===0)throw fail();const rows=filtered.slice(at,at+50),prior=from?all.filter(row=>!row.date||row.date<from).at(-1)?.balanceCents||0:0;return{rows:copy(rows),cursor:rows.at(-1)?.sort||cursor,hasMore:at+rows.length<filtered.length,openingCents:prior,closingCents:filtered.at(-1)?.balanceCents??prior,totalMovements:filtered.length,unknownDates:ledger.unknownDates,generation:ledger.generation,revision:ledger.revision};
}
module.exports={build,page};

},"cotizador/sale-delete-target-projections.js":function(module,exports,require){
'use strict';
const M=require('./sale-delete-target-index');
const D=require('./sale-delete-target-index-delta');
const F=require('./sale-financial-dependencies-model');
const ExteriorShape=require('./purchase-exterior-source-shape');
const {put,parts}=require('./labor-guard');
const {pool}=require('./payment-snapshot');
function affects(path){return M.roots.some(root=>path===root||path.startsWith(root+'/')||root.startsWith(path+'/'));}
async function augment({patch,raw,get,exists}){
 if(Object.keys(patch).some(path=>path==='sv_sale_delete_relations'||path.startsWith('sv_sale_delete_relations/')||'sv_sale_delete_relations'.startsWith(path+'/')))throw M.fail('Los vínculos sólo se actualizan desde sus originales.');
 const paths=new Set();for(const path of Object.keys(patch))if(affects(path)){const original=M.originalPath(path);if(original)paths.add(original);}
 if(!paths.size)return {maintained:false};
 const config=await raw(M.CONFIG);
 if(config===null){if(typeof exists!=='function'||await exists('sv_sale_delete_relations')!==false)throw M.fail('El circuito de vínculos está incompleto.');return {maintained:false};}
 // Cache only this augmentation's metadata promises, never original bodies or
 // another request. Every consumer receives a clone: the financial delta can
 // mutate its working images without changing another read's original.
 const metadata=new Map(),originals=new Map();
 const read=async path=>{if(!metadata.has(path))metadata.set(path,Promise.resolve().then(()=>raw(path)));return structuredClone(await metadata.get(path));};
 const financialRecord=path=>M.financialPath(F.ROOT+'/records/'+F.digest(path));
 await pool([...paths],async path=>originals.set(path,await raw(path)));
 const changes=[];
 for(const path of paths){
  const before=originals.get(path);let after=before;
  // Project the final wire patch, including source revisions added by the
  // other coordinated projectors after the caller staged its own changes.
  for(const [entry,value]of Object.entries(patch))if(entry===path)after=structuredClone(value);else if(entry.startsWith(path+'/'))after=put(after,parts(entry.slice(path.length+1)),value);
  if(F.digest(before)!==F.digest(after))changes.push({path,before,after});
 }
 const financial=changes.filter(change=>M.financialRoots.has(M.classify(change.path).root));
 const initial=[M.ROOT+'/coverage',...Array.from(paths,M.recordPath),...(financial.length?[M.FINANCIAL_ROOT+'/coverage',...financial.map(change=>financialRecord(change.path))]:[])];
 await pool([...new Set(initial)],path=>read(path));
 const coverage=M.validateCoverage(await read(M.ROOT+'/coverage'));M.validateConfig(config,coverage);
 const buckets=new Set(),references=new Set();
 for(const change of changes){
  if(!M.financialRoots.has(M.classify(change.path).root))continue;
  const kind=F.classify(change.path),before=F.image(change.path,change.before),after=F.image(change.path,change.after);
  if(kind.domain==='ventas')for(const image of [before,after])for(const token of image?.tokens||[]){const path=M.financialPath(F.ROOT+'/references/'+token);buckets.add(path);references.add(path);}
  else for(const token of after?.tokens||[])buckets.add(M.financialPath(F.ROOT+'/aliases/'+token));
 }
 await pool([...buckets],path=>read(path));
 const affected=new Set();
 for(const path of references)for(const id of Object.keys(await read(path)||{}))if(/^[a-f0-9]{64}$/.test(id))affected.add(M.financialPath(F.ROOT+'/records/'+id));
 await pool([...affected],path=>read(path));
 // The delta validates every affected image. Non-financial changes leave the
 // financial tree untouched; equal aliases never substitute for real buckets.
 const derived=await D.delta({changes,read}),sourceShapePatch=ExteriorShape.patchForChanges(changes);Object.assign(patch,derived,sourceShapePatch);
 return {maintained:true,generation:coverage.generation,revision:derived[M.ROOT+'/coverage'].revision,sourceShapePatch};
}
module.exports={affects,augment};

},"cotizador/payment-snapshot.js":function(module,exports,require){
'use strict';
const Index=require('./payment-membership-index');
const {digest}=require('./labor-guard');
const fail=(statusCode,message,code='SV_PAYMENT_INDEX_INVALID')=>Object.assign(Error(message),{statusCode,code});
const own=(o,k)=>Object.hasOwn(o||{},k);
function concurrency(value){if(!Number.isInteger(value)||value<1||value>16)throw TypeError('La concurrencia de cobros debe estar entre 1 y 16.');return value;}
async function pool(items,work,readConcurrency=6){
 concurrency(readConcurrency);
 const values=new Array(items.length);let cursor=0,error;
 await Promise.all(Array.from({length:Math.min(readConcurrency,items.length)},async()=>{while(!error){const i=cursor++;if(i>=items.length)return;try{values[i]=await work(items[i]);}catch(e){error=e;}}}));
 if(error)throw error;return values;
}
// One request/fence only. Never interprets an absent bucket as proof of coverage.
// Source records, including annulled payments, remain the accounting authority.
function createPaymentSnapshot({store,maxCandidates=10000,financialSales=false,readConcurrency=6}={}){
 concurrency(readConcurrency);
 const readers=(items,work)=>pool(items,work,readConcurrency);
 if(!store?.readAsUser)throw TypeError('Falta la lectura autorizada de cobros');
 return async function load(scope,actor,saleKeys){
  if(!scope?.get||!actor?.uid||actor.claims?.uid!==actor.uid||!Array.isArray(saleKeys)||!saleKeys.length||saleKeys.length>100||new Set(saleKeys).size!==saleKeys.length)throw fail(400,'Ventas del cobro inválidas');
  const coverage=Index.validateCoverage(await scope.get(Index.COVERAGE_PATH));
  const cache=new Map(),authorized=new Map(),read=path=>{
   if(!cache.has(path))cache.set(path,scope.get(path));return cache.get(path);
  };
  const readUser=path=>{
   if(!authorized.has(path))authorized.set(path,(async()=>{
    if(scope.getAsUser)return scope.getAsUser(path);
    const visible=await store.readAsUser(path,actor),current=await read(path);
    if(digest(visible)!==digest(current))throw fail(409,'El registro cambió. Volvé a revisar el cobro.','SV_CAS_CONFLICT');return current;
   })());return authorized.get(path);
  };
  const sales=Object.create(null),payments=Object.create(null),bySale=Object.create(null);
  await readers(saleKeys,async key=>{
   Index.recordKey(key);const path='sisventas/ventas/'+key;
   if(financialSales){const context=scope.actor;if(context?.uid!==actor.uid||context.mode!=='user'||!['cobranzas.registrar','cobranzas.anular'].includes(context.financialAction)||!context.role||!context.permissionDigest)throw fail(403,'Falta verificar el permiso de cobro','SV_PAYMENT_ACTION_REQUIRED');}
   // La operación financiera autorizada lee sólo la venta indicada internamente.
   // Esto no concede lectura comercial ni devuelve su contenido al navegador.
   const value=financialSales?await read(path):await readUser(path);
   if(!value||typeof value!=='object'||Array.isArray(value))throw fail(409,'La venta ya no está disponible para cobrar','SV_PAYMENT_SALE_MISSING');
   sales[key]={...value,fbKey:key};
  });
  const paths=[...new Set(saleKeys.flatMap(key=>Index.queryPaths(sales[key])))],observedBuckets=new Map();
  await readers(paths,async path=>{
   const bucket=await read(path);if(bucket===null)return;
   if(!bucket||typeof bucket!=='object')throw fail(503,'El índice de cobros requiere revisión');
   for(const [key,value]of Object.entries(bucket)){
    if(Array.isArray(bucket)&&value===null)continue;
    Index.recordKey(key);if(value!==true)throw fail(503,'El índice de cobros requiere revisión');
    if(!observedBuckets.has(key))observedBuckets.set(key,new Set());observedBuckets.get(key).add(path);
    if(observedBuckets.size>maxCandidates)throw fail(413,'Esta venta requiere una revisión específica de su historial','SV_PAYMENT_SCOPE_SIZE');
   }
  });
  await readers([...observedBuckets.keys()],async key=>{
   // Authorized source read also seeds this request's guard image for deltas;
   // do not download the same payment once as service and again as the user.
   const payment=await readUser('sisventas/pagos/'+key);
   if(payment===null)throw fail(503,'El índice de cobros tiene una referencia ausente');
   // The authorized source defines the exact queried memberships. Check every
   // observed bucket, including missing expected links when another link found
   // this candidate. Reverse metadata is required by the central delta only for
   // records actually mutated; it is not a second source of accounting values.
   const expected=Index.indexEntries(key,payment),queried=paths.filter(path=>own(expected,path+'/'+key)),observed=observedBuckets.get(key);
   if(!queried.length||queried.length!==observed.size||queried.some(path=>!observed.has(path)))throw fail(503,'La relación del cobro requiere revisión');
   // Do not broaden the user's read access to any matching historical payment.
   payments[key]={...payment,fbKey:key};
  });
  for(const key of saleKeys)bySale[key]=Object.keys(payments).filter(id=>Index.belongsToSale(payments[id],sales[key])).map(id=>payments[id]);
  return {sales,payments,bySale,coverage};
 };
}
module.exports={createPaymentSnapshot,pool};

}},cache=new Map();
function resolve(from,request){if(request==='crypto'||request==='node:crypto')return request;if(!request.startsWith('.'))throw Error('Unsupported canonical dependency '+request);const parts=from.split('/');parts.pop();for(const p of request.split('/'))if(p==='..')parts.pop();else if(p!=='.')parts.push(p);let id=parts.join('/');if(!/\.(js|cjs)$/.test(id))id+='.js';return id;}
function load(id){if(id==='crypto'||id==='node:crypto')return crypto;if(cache.has(id))return cache.get(id).exports;if(!Object.hasOwn(definitions,id))throw Error('Missing canonical dependency '+id);const m={exports:{}};cache.set(id,m);try{definitions[id](m,m.exports,r=>{
 if(id==='cotizador/client-account-projections.js'&&r==='node:util'){
  // Scoped to account projections: plain RTDB records, lists and scalar values.
  function isDeepStrictEqual(left,right){
   if(Object.is(left,right))return true;
   if(!left||!right||typeof left!=='object'||typeof right!=='object')return false;
   if(Array.isArray(left)!==Array.isArray(right)||Array.isArray(left)&&left.length!==right.length)return false;
   const keys=Object.keys(left);
   return keys.length===Object.keys(right).length&&keys.every(k=>Object.hasOwn(right,k)&&isDeepStrictEqual(left[k],right[k]));
  }
  return {isDeepStrictEqual};
 }
 return load(resolve(id,r));
});}catch(e){cache.delete(id);throw e;}return m.exports;}
const entries={"models":"js/core/purchase-order-models.v1.js","projection":"js/core/operational-read-model.js","graph":"cotizador/sale-delete-target-index.js","financial":"cotizador/sale-financial-dependencies-model.js","paymentIndex":"cotizador/payment-membership-index.js","shape":"cotizador/purchase-exterior-source-shape.js","pages":"cotizador/commercial-pages-projections.js","accounts":"cotizador/client-account-projections.js","relations":"cotizador/sale-delete-target-projections.js"};
const api=Object.freeze(Object.fromEntries(Object.entries(entries).map(([name,id])=>[name,load(id)])));
if(typeof module==='object'&&module.exports)module.exports=api;else root.SVPurchaseCanonicalProjections=api;
})(globalThis);
