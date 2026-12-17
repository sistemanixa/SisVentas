'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),Model=require('../cotizador/purchase-business-planner');
test('manual order bounds concurrent reads and keeps input order',async()=>{
  const F=require('../cotizador/sale-financial-dependencies-model'),Graph=require('../cotizador/sale-delete-target-index'),p=Graph.ROOT+'/coverage/revision';let revision=8;
  const data={'sisventas/proveedores/provider':{activo:true,nombre:'Provider'},'sisventas/productos/product':{codigo:'P1',nombre:'Ficticio',activo:true},'sisventas/inventario_operativo/product':{general:0,reservado:0,enCompra:0}};
  const input={request:{schema:1,operationId:'unique_race_op',kind:'manual-order',input:{expectedHash:F.sourceDigest(null),providerKey:'provider',number:'OC-10001',date:'2026-12-05',items:[{productKey:'product',quantity:2,unitCost:12}]}},actor:'admin',stamp:100,read:async path=>path===p?revision:structuredClone(data[path]??null),query:async()=>{return{};}};
 let active=0,peak=0;const read=input.read;
 input.request.input.items=Array.from({length:9},(_,i)=>({productKey:'product'+i,quantity:2,unitCost:12}));
 input.read=async path=>{
  if(!/product[0-9]$/.test(path))return read(path);
  peak=Math.max(peak,++active);await new Promise(resolve=>setImmediate(resolve));active--;
  const value=await read(path.slice(0,-1));if(value.codigo)value.codigo+=path.slice(-1);return value;
 };
 const result=await Model.plan(input);
 assert.deepEqual(result.records.slice(1).map(r=>r.path.split('/').pop()),input.request.input.items.map(r=>r.productKey));
 assert.equal(peak,6);
});
