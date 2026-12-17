'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),Held=require('../cotizador/ot-custody-held-authority'),Index=require('../cotizador/record-list-model');
const row=(extra={})=>({productoKey:'product',cod:'P-FICTIONAL',vendida:3,entregada:3,instalada:0,devuelta:0,custodiaActiva:true,...extra});
function fixture(){const ot={ventaFbKey:'sale',materiales:[row(),row()]},other={ventaFbKey:'sale',materiales:[row({entregada:2,vendida:2})]},records={ot,other},index={_svCoverage:{schema:1,ready:true,baselineCount:2,sourceHash:'a'.repeat(64)},ot:Index.summary('ordenes_trabajo',ot),other:Index.summary('ordenes_trabajo',other)};const values={'sisventas/listados_resumen/ordenes_trabajo':index,'sisventas/ordenes_trabajo/ot':ot,'sisventas/ordenes_trabajo/other':other,'sisventas/productos/product':{codigo:'P-FICTIONAL'}};return{ot,other,index,values,read:async p=>structuredClone(values[p]??null),query:async(p,field,value)=>p==='sisventas/ordenes_trabajo'?Object.fromEntries(Object.entries(records).filter(([,o])=>o[field]===value)):{},group:[{rowKey:'0',transition:{row:ot.materiales[0],target:row({instalada:3})}},{rowKey:'1',transition:{row:ot.materiales[1],target:row({instalada:3})}}]};}
test('held authority uses projected current rows and full verified sibling original',async()=>{const f=fixture(),held=await Held.compute({...f,otKey:'ot',productKey:'product'});assert.equal(held.get('0'),2);assert.equal(held.get('1'),2);assert.equal(f.ot.materiales[0].instalada,0);});
test('held authority keeps unchanged sibling custody and excludes other allocations',async()=>{const f=fixture();f.group=f.group.slice(0,1);let held=await Held.compute({...f,otKey:'ot',productKey:'product'});assert.equal(held.get('0'),5);const g=fixture();g.group=g.group.slice(0,1);g.other.materiales[0].destinoVenta='nueva';g.other.materiales[0].ventaDestinoFbKey='foreign';g.index.other=Index.summary('ordenes_trabajo',g.other);held=await Held.compute({...g,otKey:'ot',productKey:'product'});assert.equal(held.get('0'),3);});
test('held authority refuses omitted index members and stale sibling summaries',async()=>{const f=fixture();delete f.index.other;await assert.rejects(Held.compute({...f,otKey:'ot',productKey:'product'}));const g=fixture();g.other.materiales[0].entregada=1;await assert.rejects(Held.compute({...g,otKey:'ot',productKey:'product'}));});
test('held authority refuses unknown physical custody instead of treating it as zero',async()=>{const f=fixture();f.other.materiales[0].custodiaActiva=false;f.index.other=Index.summary('ordenes_trabajo',f.other);await assert.rejects(Held.compute({...f,otKey:'ot',productKey:'product'}));await assert.rejects(Held.compute({...fixture(),otKey:'ot',productKey:'product',query:undefined}));});
for(const mode of ['permutado','faltante','duplicado','ruta'])test('custodia y manifiesto '+mode,async()=>{
 const f=fixture();
 Object.assign(f.other,{notas:'texto',fotos:['imagen']});
 f.index.other=Index.summary('ordenes_trabajo',f.other);
 const paths=f.index.other._svListAttachments;
 assert.equal(paths.length,2);
 paths.reverse();
 if(mode==='faltante')paths.pop();
 if(mode==='duplicado')paths[0]=paths[1];
 if(mode==='ruta')paths[0].push('otra');
 const result=Held.compute({...f,otKey:'ot',productKey:'product'});
 if(mode==='permutado')assert.equal((await result).get('0'),2);
 else await assert.rejects(result,{code:'SV_OT_MATERIAL_REVIEW'});
});
