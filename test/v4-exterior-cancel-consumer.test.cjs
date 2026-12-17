'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const Consumer=require('../cotizador/purchase-exterior-cancel-consumer-v4');
const Graph=require('../cotizador/sale-delete-target-index'),Operational=require('../js/core/operational-read-model'),Images=require('../js/core/stock-model-digest'),{put}=require('../cotizador/labor-guard');
async function fixture(mutate=()=>{}){
 const original={estado:'preparacion',items:[{costoUnitario:7,cantidad:2}],_svReadRevision:3};
 let tree={sisventas:{listas_materiales:{list:original},ordenes:{},inventario_operativo:{p:{general:11,stockFlowRevision:2}},pagos:{p:{monto:40}}},sv_chat_roles:{actor:{activo:true,rol:'admin'}},sv_permisos:{admin:{indiceVersion:2,indiceRevision:4,indiceModulos:{ordenes:true,balancecompra:true,detalle:true},acciones:{ventas:{corregirCosto:true}}}},sv_access_resets:{actor:{version:8}}};
 const graph=await Graph.prepare(Object.fromEntries(Graph.roots.map(r=>[r,r==='sisventas/listas_materiales'?{list:original}:null])),{generation:'cancel-authority'});
 for(const[p,v]of Object.entries(graph.patch))tree=put(tree,p.split('/'),v);
 tree=put(tree,'sisventas/compras_resumen/listas_materiales/list'.split('/'),Operational.summary('listas_materiales',original));
 let valid=true;const identity={uid:'actor',claims:{uid:'actor',svAccessVersion:8}};
 const get=p=>structuredClone(p.split('/').reduce((v,k)=>v?.[k],tree)??null);
 const query=async q=>{a.equal(q.path,'sisventas/ordenes');a.equal(q.equalTo,'list');a.equal(q.limitToFirst,1);return null;};
 const consumer=Consumer.create({readFresh:async p=>get(p),query,authenticatedActor:async()=>identity,current:i=>valid&&i===identity,now:()=>123});
 const input={listKey:'list',operationId:'cancel-op',expectedHashes:{list:Images.sourceDigest(original)}};
 mutate(tree,identity,input);
 return{tree,input,consumer,get,retire(){valid=false;},async prepare(){return consumer.prepare(input);},points:p=>new Map(p.paths.map(k=>[k,get(k)]))};
}
test('política canónica permite admin y acota patch a lista/espejo/Graph, dinero intacto',async()=>{const f=await fixture(),before=structuredClone(f.tree),p=await f.prepare(),patch=p.decide(f.points(p),new Map([['list',null]]));a.equal(p.readyToCommit,false);a.ok(p.paths.includes('sv_access_resets/actor'));a.equal(patch['sisventas/listas_materiales/list/_svReadRevision'],4);let after=structuredClone(f.tree);for(const[k,v]of Object.entries(patch))after=put(after,k.split('/'),v);a.deepEqual(after.sisventas.listas_materiales.list.items,before.sisventas.listas_materiales.list.items);a.deepEqual(after.sisventas.inventario_operativo,before.sisventas.inventario_operativo);a.deepEqual(after.sisventas.pagos,before.sisventas.pagos);a.deepEqual(f.tree,before);a.ok(Object.keys(patch).every(k=>!k.startsWith('sisventas/ventas/')&&!k.startsWith('sisventas/inventario_operativo/')));});
for(const [name,fn]of [['module',t=>{delete t.sv_permisos.admin.indiceModulos.detalle;}],['veto',t=>{t.sv_permisos.admin.acciones.ventas.corregirCosto=false;}],['reset',t=>{t.sv_access_resets.actor.required=true;}],['role',t=>{t.sv_chat_roles.actor.rol='vendedor';}],['claims',(_,i)=>{i.claims.uid='other';}]])test('rechaza '+name+' con política real',async()=>{const f=await fixture(fn);await a.rejects(f.prepare);});
for(const p of ['sv_chat_roles/actor','sv_permisos/admin','sv_access_resets/actor'])test('cambio autoridad al aplicar '+p+' rechaza sin mutar',async()=>{const f=await fixture(),plan=await f.prepare(),points=f.points(plan);points.set(p,{changed:true});a.throws(()=>plan.decide(points,new Map([['list',null]])));});
test('retiro sesión y lista extra fuera alcance se rechazan',async()=>{let f=await fixture(),p=await f.prepare();f.retire();a.throws(()=>p.decide(f.points(p),new Map([['list',null]])));f=await fixture((_,i,b)=>{b.expectedHashes.other='a'.repeat(64);});await a.rejects(f.prepare);});

for(const [name,change] of [
 ['uid',i=>{i.uid=i.claims.uid='other';}],
 ['claim',i=>{i.claims.uid='other';}],
 ['access',i=>{i.claims.svAccessVersion=9;}]
])test('cancelación no usa identidad mutada entre planificación y commit: '+name,async()=>{
 let actor;const f=await fixture((_,i)=>{actor=i;});
 const p=await f.prepare(),before=structuredClone(f.tree);
 change(actor);
 a.throws(()=>p.decide(f.points(p),new Map([['list',null]])),e=>e.code==='SV_EXTERIOR_CANCEL_AUTHORITY');
 a.deepEqual(f.tree,before);
});
test('congela huella aceptada antes de consultar la identidad',async()=>{
 const f=await fixture();f.input.expectedHashes.list='a'.repeat(64);
 const task=f.prepare();
 f.input.expectedHashes.list=Images.sourceDigest(f.tree.sisventas.listas_materiales.list);
 await a.rejects(task);
});
