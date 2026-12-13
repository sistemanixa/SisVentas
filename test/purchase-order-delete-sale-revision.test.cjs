'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const Request=require('../cotizador/purchase-commercial-request'),Materializer=require('../cotizador/purchase-approval-materializer'),Graph=require('../cotizador/sale-delete-target-index'),Operational=require('../cotizador/operational-read-model'),F=require('../cotizador/sale-financial-dependencies-model'),Wire=require('../cotizador/commercial-models/purchase-approved-wire.v1');
function put(t,p,v){let n=t;const ks=p.split('/');for(const k of ks.slice(0,-1))n=n[k]??={};n[ks.at(-1)]=structuredClone(v);}
async function fixture(revision){
 const state={},sale={ordenesCompraIds:['order','other'],items:[{productoKey:'p',cantidad:2,costoTotalCompra:14,precioUnitario:30}],costoTotal:14,subtotal:60,comisiones:{kept:9},...revision};
 const list={ordenesIds:['order','other'],estado:'enviada',_svReadRevision:3};
 for(const[p,v]of Object.entries({'sisventas/ventas/sale':sale,'sisventas/ordenes/order':{ventaFbKey:'sale',listaMaterialesId:'list',estado:'borrador',items:[]},'sisventas/listas_materiales/list':list})){
  if(Operational.domains.includes(p.split('/')[1]))for(const[k,x]of Object.entries(Operational.plan(p,null,v,'seed')))put(state,k,x);else put(state,p,v);
 }
 const read=async p=>structuredClone(p.split('/').reduce((v,k)=>v?.[k],state)??null);
 const graph=await Graph.prepare(Object.fromEntries(await Promise.all(Graph.roots.map(async p=>[p,await read(p)]))),{generation:'delete-sale-revision'});
 for(const[p,v]of Object.entries(graph.patch))put(state,p,v);put(state,'sv_operational_read_config',{schema:1,ready:true});
 const result=await Request.plan({request:{kind:'order-delete',operationId:'delete-operation',orderKey:'order'},read,actor:'admin',stamp:100});
 return{state,read,sale,result,input:{operationId:'delete-operation',actorUid:'admin',authority:{role:'admin',permissionRevision:1,accessVersion:null},purpose:'purchase-delete',records:result.records,read,stamp:100}};
}
for(const [name,metadata,expected]of [['absente',{},1],['existente',{_svReadRevision:7,_svReadOperation:'previous'},8]])test('order-delete real incrementa venta '+name+' una vez y conserva economía',async()=>{
 const f=await fixture(metadata),before=structuredClone(f.state),r=await Materializer.prepare(f.input),p=Wire.buildPatch(r.approval),salePath='sisventas/ventas/sale';
 a.equal(p[salePath+'/_svReadRevision'],expected);a.equal(p[salePath+'/_svReadOperation'],'delete-operation');
 const next=structuredClone(f.sale);next.ordenesCompraIds=['other'];next._svPurchaseOperation='delete-operation';next._svReadRevision=expected;next._svReadOperation='delete-operation';
 const coordinate=r.approval.records.find(x=>x.path===salePath);a.equal(coordinate.afterSourceHash,F.sourceDigest(next));
 a.deepEqual(f.result.records.find(x=>x.path===salePath).after.items,f.sale.items);a.deepEqual(f.state,before);
 a.equal(p['sisventas/listas_materiales/list/_svReadRevision'],2);a.equal(p['sisventas/compras_resumen/listas_materiales/list/_svReadRevision'],2);
 a.ok(r.privateSource.originals.some(x=>x.path===salePath&&x.value.comisiones.kept===9));
});
test('revisión venta inválida o agotada rechaza sin mutación',async()=>{for(const n of [-1,1.5,'7',Number.MAX_SAFE_INTEGER]){const f=await fixture({_svReadRevision:n});await a.rejects(()=>Materializer.prepare(f.input));}});
test('metadata de revisión aportada no permite salto',async()=>{const f=await fixture({_svReadRevision:7});const r=f.input.records.find(x=>x.path==='sisventas/ventas/sale');r.after._svReadRevision=900;r.after._svReadOperation='forged';const p=Wire.buildPatch((await Materializer.prepare(f.input)).approval);a.equal(p['sisventas/ventas/sale/_svReadRevision'],8);a.equal(p['sisventas/ventas/sale/_svReadOperation'],'delete-operation');});
