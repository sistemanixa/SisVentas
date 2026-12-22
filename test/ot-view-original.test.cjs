'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const {source}=require('./helpers/active-app').readActiveApp();
function part(a,b){
 const i=source.indexOf(a),j=source.indexOf(b,i+1);
 assert.ok(i>=0&&j>i,a);return source.slice(i,j);
}
function fixture(estado='completada'){
 const current={estado,ventaId:'V1'};
 const service={cod:'SRV',desc:'Mano de obra',qty:1,punit:100,sub:100};
 const sale={items:[service],conIva:true,total:121};
 const ot={...structuredClone(current),fbKey:'fixture'};
 const c={ot,prodData:{srv:{codigo:'SRV',esManoDeObra:true}},otBuscarVentaOrigen:()=>sale,
  origenOT:'reclamo',otResolverOrigen:()=>'reclamo',otPuedeCorregirProductos:()=>true,otEstaCerrada:()=>estado==='completada',FB_PATHS:{ordenesTrabajo:'test'},
  window:{fbGet:async()=>({val:()=>structuredClone(current)}),fbRef:()=>''}};
 const render=part('var materiales = [];\n    var materialesDerivados = false;', 'var indicesMostrados');
 const guard=part('async function _svCargaOperacion_otGuardarCorreccionProductos(', 'var audit = (actual.audit');
 vm.runInNewContext(part('function otValorEstable(', 'function otMaterialesConAdicionales(')+part('function otNormalizarMateriales(', 'function auditarIntegridadOT(')+
   '\nfunction view(){'+render+'return materialesFiltrados;}\n'+guard+'return actual;}',c);
 return {ot,sale,newSale:()=>c.otLeerSiMaterialesNoCambiaron(ot),current,view:c.view,read:()=>c._svCargaOperacion_otGuardarCorreccionProductos(ot,[{cod:'P1'}],'adicional',null,{adicional:true})};
}
test('abrir dos veces una OT sin materiales no convierte la mano de obra en material propio',async()=>{
 const f=fixture(),before=structuredClone(f.ot);
 for(let i=0;i<2;i++){
  assert.equal(f.view().length,0);
  assert.deepEqual(f.ot,before);
  assert.deepEqual(await f.read(),f.current);
 }
});
test('la custodia de V3 conserva el producto físico en la ficha y no lo escribe al consultar',async()=>{
 const f=fixture();f.sale.items.push({cod:'P1',desc:'Producto',qty:1});
 const rows=f.view();assert.equal(rows.length,1);assert.equal(rows[0].cod,'P1');
 assert.ok(f.ot.materiales.some(m=>m.cod==='P1'));assert.equal(Object.hasOwn(f.current,'materiales'),false);await assert.rejects(f.read(),/La OT cambió/);
});
test('la lectura fresca detecta otro material incorporado después de abrir',async()=>{
 const f=fixture();f.view();f.current.materiales=[{cod:'OTRO',qty:2}];
 await assert.rejects(f.read(),/La OT cambió/);
 assert.deepEqual(f.current.materiales,[{cod:'OTRO',qty:2}]);
});
test('reabrir con material propio mantiene la comparación y respeta cantidad concurrente',async()=>{
 const f=fixture();f.current.materiales=[{cod:'P1',desc:'Producto',qty:1}];f.ot.materiales=structuredClone(f.current.materiales);
 assert.equal(f.view().length,1);assert.deepEqual(await f.read(),f.current);
 f.current.materiales[0].qty=2;await assert.rejects(f.read(),/La OT cambió/);
});

test('OT en progreso con mano de obra permite ambos destinos y rechaza un cambio real',async()=>{
 const f=fixture('en_progreso');
 f.view(); f.view();
 assert.deepEqual(await f.read(),f.current);
 await f.newSale();
 f.current.materiales=[{cod:'CAM',qty:2}];
 await assert.rejects(f.newSale(),/La OT cambió/);
 await assert.rejects(f.read(),/La OT cambió/);
});
