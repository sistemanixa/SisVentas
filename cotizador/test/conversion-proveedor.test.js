const test=require('node:test');const assert=require('node:assert/strict');
const {convertirPrecioProveedor:c}=require('../conversion-proveedor');
const {dolarSistema,validarGuarani}=require('../conversion-proveedor');
test('usa el dólar seleccionado del sistema y valida la moneda y vigencia de la fuente web',()=>{
 assert.equal(dolarSistema({dolarConversion:'mep',oficial:1000,mep:1500}),1500);
 assert.throws(()=>dolarSistema({}));
 const datos={base:'USD',quote:'PYG',rate:5960.75,date:new Date().toISOString().slice(0,10)};
 assert.equal(validarGuarani(datos).pygPorUsd,5960.75);
 assert.throws(()=>validarGuarani({...datos,quote:'ARS'}));
 assert.throws(()=>validarGuarani({...datos,date:'2000-01-01'}));
});
const cfg={habilitado:true,arsPorUsd:1500,pygPorUsd:7500,actualizadoEn:123};
test('convierte USD y PYG preservando el precio original y la cotización',()=>{
 const usd=c({requiereConversion:true,moneda:'USD',precioOriginal:67},cfg);
 assert.equal(usd.precioArs,100500);assert.equal(usd.precioOriginal,67);assert.equal(usd.monedaOriginal,'USD');assert.equal(usd.moneda,'ARS');assert.equal(usd.conversion.configuradaEn,123);
 const pyg=c({requiereConversion:true,moneda:'PYG',precioOriginal:75000},cfg);assert.equal(pyg.precioArs,15000);
 assert.equal(c(usd,cfg),usd);
});
test('no convierte sin autorización o con cotizaciones inválidas',()=>{
 const r={requiereConversion:true,moneda:'USD',precioOriginal:67};
 for(const config of [null,{...cfg,habilitado:false},{...cfg,arsPorUsd:0},{...cfg,arsPorUsd:Infinity}])assert.throws(()=>c(r,config));
 assert.throws(()=>c({...r,moneda:'PYG'},{...cfg,pygPorUsd:0}));
});

test('V4-27 la referencia de respaldo identifica la tasa y la fecha realmente usadas',()=>{
 const {referenciaDolar}=require('../conversion-proveedor');
 const config={dolarConversion:'mep',mep:0,blue:1520,fuenteFecha:'2026-12-10T12:00:00Z',fechasFuente:{blue:'2026-12-11T14:00:00Z'}};
 assert.deepEqual(referenciaDolar(config),{tipo:'blue',valor:1520,fuenteFecha:config.fechasFuente.blue});
 assert.equal(referenciaDolar({...config,fechasFuente:null}).fuenteFecha,'');
});

test('V4-27 sin respuesta válida o con otra cotización más nueva no se pisa la referencia USD/PYG',async()=>{
 const fs=require('node:fs'),vm=require('node:vm');
 const src=fs.readFileSync(require.resolve('../index.js'),'utf8');
 const start=src.indexOf('let consultaGuarani;'),end=src.indexOf('async function convertirMonedaProveedor',start);
 assert.ok(start>=0&&end>start);
 const today=new Date().toISOString().slice(0,10);
 const previous=new Date(Date.now()-86400000).toISOString().slice(0,10);
 const original={fecha:today,pygPorUsd:7500,consultadoEn:Date.now()-2000};
 let saved=structuredClone(original),writes=0;
 const ref={get:async()=>({val:()=>structuredClone(saved)}),transaction:async update=>{
  const next=update(structuredClone(saved));
  if(!next)return {committed:false};
  writes++;saved=next;return {committed:true,snapshot:{val:()=>saved}};
 }};
 const ctx=vm.createContext({db:{ref:path=>{assert.equal(path,'sisventas/config/guarani');return ref;}},validarGuarani,AbortSignal});
 vm.runInContext(src.slice(start,end),ctx);
 const quote={base:'USD',quote:'PYG',rate:7400,date:today};
 for(const response of [null,{...quote,quote:'ARS'},{...quote,date:previous},{...quote,date:'2001-01-01'}]){
  ctx.fetch=async()=>({ok:!!response,json:async()=>response});
  await assert.rejects(ctx.obtenerGuarani(true));
  assert.deepEqual(saved,original);
 }
 ctx.fetch=async()=>{saved={...original,consultadoEn:Date.now(),pygPorUsd:7800};return {ok:true,json:async()=>quote};};
 await assert.rejects(ctx.obtenerGuarani(true));
 assert.equal(saved.pygPorUsd,7800);
 assert.equal(writes,0);
 ctx.fetch=async()=>({ok:true,json:async()=>quote});
 assert.equal((await ctx.obtenerGuarani(true)).pygPorUsd,7400);
 assert.equal(writes,1);
});
