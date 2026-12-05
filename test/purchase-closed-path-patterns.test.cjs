'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),B=require('../scripts/lib/purchase-approved-direct-v3-rules.cjs');
const all=new RegExp(B.targetPattern),partitions=B.targetPatterns.map(p=>new RegExp(p)),allowed=p=>partitions.some(re=>re.test(p));
const sample=p=>p.startsWith('$')?(['$line','$index','$receipt','$provider','$entry'].includes(p)||p.startsWith('$shapeArray')?'0':'field_sample'):p;
test('la unión particionada coincide con el patrón completo para todas las hojas y variantes rechazadas',()=>{
 let count=0;for(const spec of B.specs)for(const prefix of [['sisventas',spec.domain,'record_sample'],['sisventas','compras_resumen',spec.domain,'record_sample']]){const p=[...prefix,...spec.parts.map(sample)].join('/');for(const value of [p,p+'/unapproved',p.slice(0,p.lastIndexOf('/')),p.replace('/record_sample/','/other_record/')]){assert.equal(allowed(value),all.test(value),value);count++;}if(prefix[1]!=='compras_resumen')assert(allowed(p),p);}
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
