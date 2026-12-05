'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),B=require('../scripts/lib/purchase-approved-direct-v3-rules.cjs');
const all=new RegExp(B.targetPattern),partitions=B.targetPatterns.map(p=>new RegExp(p)),allowed=p=>partitions.some(re=>re.test(p));
function sample(p,index,spec){if(!p.startsWith('$'))return p;const token=spec.closedTokens?.[index];if(token){const value=['0','field_sample','r_1_a','cancel_fixture','legacy_generation_'+'a'.repeat(64),'fixture-1'].find(value=>new RegExp('^'+token+'$').test(value));assert(value!==undefined,'falta muestra válida para '+p);return value;}return ['$line','$index','$receipt','$provider','$entry'].includes(p)||p.startsWith('$shapeArray')?'0':'field_sample';}
test('la unión particionada coincide con el patrón completo para todas las hojas y variantes rechazadas',()=>{
 let count=0;for(const spec of B.specs)for(const prefix of [['sisventas',spec.domain,'record_sample'],['sisventas','compras_resumen',spec.domain,'record_sample']]){const p=[...prefix,...spec.parts.map((p,i)=>sample(p,i,spec))].join('/');for(const value of [p,p+'/unapproved',p.slice(0,p.lastIndexOf('/')),p.replace('/record_sample/','/other_record/')]){assert.equal(allowed(value),all.test(value),value);count++;}if(prefix[1]!=='compras_resumen'&&!spec.summaryOnly)assert(allowed(p),p);}
 assert(count>4000);assert(B.targetPatterns.every(p=>p.startsWith('^')&&p.endsWith('$')));assert(Math.max(...B.targetPatterns.map(p=>p.length))<3000);
});
test('archivo no se duplica en resumen y shippingUSD histórico sólo existe en el archivo',()=>{
 assert(allowed('sisventas/listas_materiales/L/preparacionExteriorEliminada/simulador/parameters/shippingUSD'));
 assert(!allowed('sisventas/listas_materiales/L/simuladorParaguay/parameters/shippingUSD'));
 assert(!allowed('sisventas/compras_resumen/listas_materiales/L/preparacionExteriorEliminada/simulador/version'));
 assert(!allowed('sisventas/compras_resumen/listas_materiales/L/compraConfirmacion/ordenes/0/fbKey'));
 assert(allowed('sisventas/compras_resumen/listas_materiales/L/compraConfirmacion/estado'));
});
test('sólo arrays y hojas explícitas entran en las rutas de materiales y simulador',()=>{
 for(const p of ['sisventas/listas_materiales/L/items/0/proveedores/29/codigoProveedor','sisventas/listas_materiales/L/items/0/origenVentaItem/garantiaConfig/meses','sisventas/listas_materiales/L/simuladorParaguay/importHistory/0/changes/0/source/note'])assert(allowed(p),p);
 for(const p of ['sisventas/listas_materiales/L/items/0/proveedores/30/codigoProveedor','sisventas/listas_materiales/L/items/0/proveedores/x/codigoProveedor','sisventas/listas_materiales/L/items/0/origenVentaItem/arbitrary','sisventas/listas_materiales/L/simuladorParaguay/rows','sisventas/listas_materiales/L/simuladorParaguay/rows/0/arbitrary'])assert(!allowed(p),p);
});
test('la recuperación no concede el contenedor original ni un espejo de timestamp de inventario',()=>{
 assert(allowed('sisventas/compras_resumen/ordenes/O/recepcionPendiente'));
 assert(!allowed('sisventas/ordenes/O/recepcionPendiente'));
 assert(allowed('sisventas/inventario_operativo/P/actualizadoEn'));
 assert(!allowed('sisventas/compras_resumen/inventario_operativo/P/actualizadoEn'));
 assert(allowed('sisventas/ordenes/O/recepciones/0/items/0/costoUnitarioPresupuestado'));
 assert(!allowed('sisventas/ordenes/O/recepciones/0/items/0/arbitrary'));
});

test('enlaces manuales son hojas finitas y sólo proveedorUrl se refleja en resumen',()=>{
 for(const field of ['imagenUrl','proveedorUrl'])assert(allowed('sisventas/ordenes/O/items/0/'+field));
 assert(allowed('sisventas/compras_resumen/ordenes/O/items/0/proveedorUrl'));
 for(const p of ['sisventas/compras_resumen/ordenes/O/items/0/imagenUrl','sisventas/ordenes/O/items/0/imagenUrl/value','sisventas/ordenes/O/items/0/proveedorURL','sisventas/ordenes/O/items/10000/proveedorUrl'])assert(!allowed(p),p);
 const vm=require('node:vm');for(const [field,max]of [['imagenUrl',4*1024*1024+64],['proveedorUrl',4096]]){
  const spec=B.specs.find(s=>s.domain==='ordenes'&&s.parts.join('/')==='items/$line/'+field);assert(spec.closedShape);assert.equal(spec.mode,undefined);
  for(const value of ['', 'x'.repeat(max),'x'.repeat(max+1),{},12])assert.equal(vm.runInNewContext(spec.closedType,{newData:{isString:()=>typeof value==='string',val:()=>value}}),typeof value==='string'&&value.length<=max);
 }
});
