'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const {source}=require('./helpers/active-app').readActiveApp(),{apply}=require('../scripts/lib/sale-ot-link-app-patch.cjs'),Link=require('../js/core/sale-ot-link');
const integrated=source.includes('function ventaDetalleVinculoOT('),patched=integrated?source:apply(source);
function fn(text,name){const start=text.indexOf('function '+name+'('),end=text.indexOf('\n}',start);assert.ok(start>=0&&end>start);return text.slice(start,end+2);}
function context(venta,ots){
 const ctx={window:{otData:ots,SVSaleOTLink:Link},_svRegistroPerteneceVenta:(row,sale)=>row.ventaFbKey===sale.fbKey,_svResolverVentaRegistro:row=>row.ventaFbKey===venta.fbKey?venta:null};
 vm.createContext(ctx);for(const name of ['ventaDetalleOTFinalizada','ventaDetalleOTEnCurso','ventaDetalleVinculoOT','ventaDetalleResolverOT','ventaDetalleRepararVinculoOT'])vm.runInContext(fn(patched,name),ctx);return ctx;
}
test('the new app resolver selects the saved primary independently of backlink order',()=>{
 const a={id:'OT-208',fbKey:'a',ventaFbKey:'s'},b={id:'OT-209',fbKey:'b',ventaFbKey:'s'},sale={fbKey:'s',otId:'b',otNumero:'OT-209'},ctx=context(sale,[a,b]);
 if(!integrated){vm.runInContext(fn(source,'ventaDetalleResolverOT').replace('function ventaDetalleResolverOT(','function previousResolver('),ctx);assert.equal(ctx.previousResolver(sale),a);}
 assert.equal(ctx.ventaDetalleResolverOT(sale),b);assert.equal(ctx.ventaDetalleVinculoOT(sale).status,'conflict');
});
test('the real repair function cannot mutate or write a conflicting link, even when forced',()=>{
 const a={id:'OT-208',fbKey:'a',ventaFbKey:'s'},b={id:'OT-209',fbKey:'b',ventaFbKey:'s'},sale={fbKey:'s',otId:'b'},ctx=context(sale,[a,b]),before=JSON.stringify([sale,a,b]);let writes=0;
 ctx.window.fbDB={};ctx.window.fbUpdate=()=>{writes++;throw Error('No escribir');};
 for(const options of [{},{persistir:true},{soloLectura:true},{otForzada:a,persistir:true},{otForzada:b,persistir:true}])assert.equal(ctx.ventaDetalleRepararVinculoOT(sale,options),null);
 assert.equal(writes,0);assert.equal(JSON.stringify([sale,a,b]),before);
});
test('missing explicit or ambiguous backlinks do not use the old material/date heuristic or repair',()=>{
 const a={id:'OT-208',fbKey:'a',ventaFbKey:'s'},b={id:'OT-209',fbKey:'b',ventaFbKey:'s'};
 for(const sale of [{fbKey:'s',otId:'missing'},{fbKey:'s'}]){const ctx=context(sale,[a,b]);assert.equal(ctx.ventaDetalleResolverOT(sale),null);assert.equal(ctx.ventaDetalleRepararVinculoOT(sale,{persistir:true}),null);}
});
test('a coherent link still supports read-only inspection without changing the sale',()=>{
 const a={id:'OT-208',fbKey:'a',ventaFbKey:'s'},sale={fbKey:'s',otId:'a'},ctx=context(sale,[a]),before=JSON.stringify([sale,a]);assert.equal(ctx.ventaDetalleRepararVinculoOT(sale,{soloLectura:true}),a);assert.equal(JSON.stringify([sale,a]),before);
});
test('a missing integration module blocks repair rather than silently restoring the old heuristic',()=>{
 const a={id:'OT-208',fbKey:'a',ventaFbKey:'s'},sale={fbKey:'s',otId:'a'},ctx=context(sale,[a]);delete ctx.window.SVSaleOTLink;assert.equal(ctx.ventaDetalleResolverOT(sale),null);assert.equal(ctx.ventaDetalleRepararVinculoOT(sale,{persistir:true}),null);
});
test('the next app compiles with the visible conflict and guarded creation integration',()=>{
 new vm.Script(patched);assert.match(patched,/Hay '\s*\+ vinculoOTDetalle\.candidates\.length \+ ' OT para esta venta/);assert.match(patched,/puedeCrearOTDesdeVenta = !conflictoVinculoOTDetalle && !vinculoOTDetalle\.hasExplicit/);assert.match(patched,/escapeHTML\(textoVinculoOTDetalle\)/);
 assert.throws(()=>apply(patched),/contrato OT esperado/);
});
test('linking a claim keeps its own inverses without replacing or fabricating the primary sale OT',async()=>{
 for(const fields of [{otId:'primary',otNumero:'OT-208',otGenerada:true},{}]){
  const sale={fbKey:'s',id:'V-1',...fields},visit={fbKey:'visit',id:'OT-209'},claim={fbKey:'claim',id:'R-1'},before=JSON.stringify([sale,visit,claim]);let patch;
  const ctx={window:{fbDB:{},fbRef:()=>({}),fbUpdate:async(ref,value)=>{patch=value;}},notify:()=>{}};vm.createContext(ctx);vm.runInContext(fn(patched,'_guardarVinculoReclamoExistente'),ctx);
  await ctx._guardarVinculoReclamoExistente(claim,visit,sale,{});
  assert.equal(patch['sisventas/reclamos/claim/otKey'],'visit');assert.equal(patch['sisventas/reclamos/claim/ventaFbKey'],'s');
  assert.equal(patch['sisventas/ordenes_trabajo/visit/reclamoKey'],'claim');assert.equal(patch['sisventas/ordenes_trabajo/visit/ventaFbKey'],'s');
  for(const field of ['otId','otNumero','otGenerada'])assert.equal(Object.hasOwn(patch,'sisventas/ventas/s/'+field),false);
  assert.equal(JSON.stringify([sale,visit,claim]),before);
 }
});
