'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),cp=require('node:child_process');
const Quote=require('../cotizador/commercial-models/ot-product-quote.v1'),{functionSource}=require('./helpers/app-functions.cjs'),{source}=require('./helpers/active-app').readActiveApp();
const defaults={tipoCambioConfig:{oficial:1640,blue:1700,mep:1650,dolarConversion:'oficial'},preferences:{margenProductoDefault:30}};
const clone=v=>JSON.parse(JSON.stringify(v));
function expected(product,context=defaults){const c={TIPO_CAMBIO_CONFIG:clone(context.tipoCambioConfig||{}),_margenProductoDefault:context.preferences?.margenProductoDefault,_tipoCambioActual:context.legacyExchangeRate??null,proveedoresData:context.providers||[],URL,SVCommercialMoney:require('../js/core/commercial-money.v1')};c.SisVentas={V3Bridge:{invoke:(_adapter,method,args,fallback)=>method==='isLabor'?require('../js/v3/product-provider-read-model').isLabor(args[0]):fallback}};c.window=c;vm.createContext(c);vm.runInContext(source.match(/var _PRECIOS_CONTAMINADOS_CONFIRMADOS_20260721 = \{[\s\S]*?\n\};/)[0],c);for(const name of Quote.sourceFunctions)vm.runInContext(functionSource(name),c);return{unitPriceARS:c.precioVentaCanonicoProducto(clone(product)).precioARS,unitCostARS:c.precioGremioARSDesdeProducto(clone(product)),monedaOrigen:c.precioVentaCanonicoProducto(clone(product)).monedaOrigen};}
const examples=[
 ['ARS normalized',{codigo:'P-FICTICIO',compraARS:100,ventaARS:150}],
 ['USD explicit sale',{codigo:'P-FICTICIO',compraARS:10000,venta:10,moneda:'USD'}],
 ['favorite provider and margin',{codigo:'P-FICTICIO',codWeb:'https://proveedor.invalid/p#old',compraARS:500,ventaARS:900,margenDeseado:40,proveedores:[{url:'https://otro.invalid/p',costoRealArs:200},{url:'https://proveedor.invalid/p#new',costoRealArs:100}]}],
 ['metres favorite presentation',{codigo:'P-FICTICIO',unidad:'metro',metrosPorPresentacion:305,codWeb:'https://proveedor.invalid/p',margenDeseado:40,proveedores:[{url:'https://proveedor.invalid/p',precio:31500,sinIva:true}]}],
 ['metres legacy provider',{codigo:'P-FICTICIO',unidad:'metro',metrosPorPresentacion:100,proveedor:'Local ficticio',compraARS:10000,ventaARS:15000}],
 ['provider IVA and foreign shipping',{codigo:'P-FICTICIO',codWeb:'https://www.flytec.com.py/item',margenDeseado:30,proveedores:[{url:'https://www.flytec.com.py/item',precio:10000,sinIva:true,ivaAlicuota:10.5,costoEnvioUSD:1.25}]}],
 ['explicit corrected legacy currency',{codigo:'P-FICTICIO',compraARS:100,ventaARS:200000,moneda:'ARS',dolarUsado:1640}],
 ['confirmed historical updater',{codigo:'P-60853',compraARS:93379345,ventaARS:133399059}],
 ['general historical updater',{codigo:'P-FICTICIO',compraARS:164000000,ventaARS:213200000,compraUSD:100000,ventaUSD:130000,precioActualizadoOrigen:'proveedor',tcGuardado:1640}],
 ['root cost current beats stale supplier',{codigo:'P-FICTICIO',compraARS:350,precioArsPublicado:100,ventaARS:500,proveedores:[{precio:50}]}],
 ['default margin',{codigo:'P-FICTICIO',ventaARS:800,compraARS:9000,margenDeseado:999}],
 ['unit precision',{codigo:'P-FICTICIO',compraARS:0.123456,ventaARS:0.4}],
 ['explicit zero cost',{codigo:'P-FICTICIO',compraARS:0,ventaARS:100}],
 ['explicit zero price and cost',{codigo:'P-FICTICIO',compraARS:0,ventaARS:0}],
 ['inactive suppliers with explicit bonus snapshot',{codigo:'P-FICTICIO',codWeb:'https://proveedor.invalid/p',margenDeseado:25,proveedores:[{url:'https://proveedor.invalid/p',precio:1000,bonificacion:10,costoRealArs:900}]}]
];
for(const[label,product]of examples)test('canonical OT quote parity: '+label,()=>{const before=clone(product),context=clone(defaults),q=Quote.quoteProduct(product,context),legacy=expected(product,context);for(const key of Object.keys(legacy))a.equal(q[key],legacy[key],key);a.match(q.inputHash,/^[a-f0-9]{64}$/);a.deepEqual(product,before);a.deepEqual(context,defaults);});
test('all extracted bodies remain identical to the active canonical functions',()=>{const body=fs.readFileSync('cotizador/commercial-models/ot-product-quote.v1.js','utf8').replaceAll('\r\n','\n');for(const name of Quote.sourceFunctions)a.ok(body.includes(functionSource(name)),name);cp.execFileSync(process.execPath,['scripts/sync-ot-product-quote-model.cjs','--check']);a.doesNotMatch(body,/\beval\s*\(|new\s+Function\s*\(|node:vm|require\([^)]*app/);});
test('context changes bind the quote and object ordering does not',()=>{const p=examples[0][1],q=Quote.quoteProduct(p,defaults);a.equal(q.inputHash,Quote.quoteProduct({ventaARS:150,compraARS:100,codigo:'P-FICTICIO'},{preferences:{margenProductoDefault:30},tipoCambioConfig:{dolarConversion:'oficial',mep:1650,blue:1700,oficial:1640}}).inputHash);for(const next of [{...defaults,tipoCambioConfig:{oficial:1700}},{...defaults,preferences:{margenProductoDefault:40}}])a.notEqual(Quote.quoteProduct(p,next).inputHash,q.inputHash);a.notEqual(Quote.quoteProduct({...p,ventaARS:151},defaults).inputHash,q.inputHash);});
test('selected exchange rate, fallback and default preference match the app',()=>{const p=examples[2][1];for(const context of [{tipoCambioConfig:{dolarConversion:'blue',oficial:1600,blue:1700},preferences:{margenProductoDefault:42}},{tipoCambioConfig:{},legacyExchangeRate:{venta:1650},preferences:{}}]){const actual=Quote.quoteProduct(p,context),old=expected(p,context);a.equal(actual.unitPriceARS,old.unitPriceARS);a.equal(actual.unitCostARS,old.unitCostARS);}});
test('missing exchange, cost or price never becomes an invented zero quote',()=>{for(const p of [null,{}, {codigo:'P',ventaARS:100},{codigo:'P',compraARS:100}])a.throws(()=>Quote.quoteProduct(p,defaults));a.throws(()=>Quote.quoteProduct(examples[0][1],{tipoCambioConfig:{},preferences:{}}),/cotización de dólar válida/);});
test('inactive products and all V3 labor variants are refused',()=>{for(const extra of [{activo:false},{eliminado:true},{estado:'inactivo'},{esManoDeObra:true},{esManoDeObra:1},{esManoObra:'true'},{categoria:'MANO DE OBRA'},{nombre:'Mano de obra visita'}])a.throws(()=>Quote.quoteProduct({...examples[0][1],...extra},defaults));});
test('unsafe or nonfinite context never enters a calculation',()=>{a.throws(()=>Quote.quoteProduct({...examples[0][1],compraARS:Infinity},defaults));a.throws(()=>Quote.quoteProduct(examples[0][1],{...defaults,unrecognized:true}));a.throws(()=>Quote.quoteProduct(JSON.parse('{"constructor":{},"compraARS":100,"ventaARS":150}'),defaults));});
test('OT aplica la misma referencia que la ficha cuando MEP es inválido o vigente',()=>{
 const product={codigo:'P-FICTICIO',compraARS:10000,venta:10,moneda:'USD'};
 for(const [mep,amount] of [['1700bad',16400],[1750,17500]]){
  const context={tipoCambioConfig:{dolarConversion:'mep',mep,oficial:1640}};
  const quote=Quote.quoteProduct(product,context);
  a.equal(quote.unitPriceARS,amount);
  a.equal(quote.unitPriceARS,expected(product,context).unitPriceARS);
  a.equal(quote.unitCostARS,10000);
 }
});
