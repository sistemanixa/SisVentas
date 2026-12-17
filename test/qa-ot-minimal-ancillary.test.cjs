'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {start,path,sku}=require('./helpers/ot-minimal-http.cjs');
const {get,set}=require('./helpers/purchase-order-receipt-persistence.fixture.cjs');
const Adapter=require('../js/core/stock-clean-ot-adapter.v1');
const Client=require('../js/core/v4/ot-joint-session');
const Transport=require('../cotizador/ot-joint-transport-v4');
const {isDeepStrictEqual:same}=require('node:util');
async function active(t){
 const f=await start(t,true);
 // Explicit active state before deriving both views.
 set(f.state,path+'/estado','en_curso');
 await refresh(f);
 return f;
}
async function refresh(f){
 const List=require('../cotizador/record-list-model'),Graph=require('../cotizador/sale-delete-target-index');
 set(f.state,List.index+'/ordenes_trabajo/ot',List.summary('ordenes_trabajo',get(f.state,path)));
 const graph=await Graph.prepare(Object.fromEntries(Graph.roots.map(p=>[p,get(f.state,p)])),{generation:'joint-test'});
 for(const [p,v] of Object.entries(graph.patch))set(f.state,p,v);
}
const role='sv_chat_roles/actor/activo';
for(const [field,value] of [[path+'/estado','completada'],[role,false]])for(const phase of ['prepared','commit']){
 test('Compacta · '+phase+' · '+field,async t=>{
  const f=await active(t);
  await f.prepare();
  let cut;
  function change(){set(f.state,field,value);cut=structuredClone(f.state);}
  if(phase==='commit')f.beforeApply=change;else change();
  await a.rejects(f.save,{code:'SV_STOCK_WRITE_REJECTED'});
  a.ok(cut);a.deepEqual(f.state,cut);
  a.equal(f.posts,1);a.equal(f.attempts,phase==='commit'?1:0);
  a.equal(f.commits,0);a.equal(f.pending.size,0);
  a.equal(get(f.state,sku).general,11);
 });
}
// El puerto compacto sólo emite entregas. Revertir por el transporte completo.
async function undo(f){
 const databaseURL='https://demo.invalid',now=()=>f.clock+1;
 const actor={uid:'actor',role:'admin',permissionRevision:1,accessVersion:null,name:'Admin'};
 const readFresh=async p=>get(f.state,p),isService=(_,p)=>p.service;
 const handle=Transport.create({databaseURL,now,Adapter,isService,readFresh,
  businessAuth:{verifyIdToken:async()=>({uid:actor.uid})},
  readAsUser:async(p,user)=>{a.equal(user.uid,actor.uid);a.equal(p,path);return readFresh(p);},
  atomicCommit:async({patch,operationId,preconditions})=>{
   a.equal(operationId,'reverse');
   for(const [p,v] of Object.entries(preconditions))a.ok(same(get(f.state,p),v),p);
   const next=structuredClone(f.state);
   for(const [p,v] of Object.entries(patch))set(next,p,v);
   f.state=next;f.commits++;return {operationId,committed:true};
  }});
 const joint=Client.create(async intent=>{
  const response=await handle({method:'POST',headers:{authorization:'Bearer fixture'}},'/v4/ot/materials',{intent,cutId:'cut',databaseURL});
  a.equal(response.status,200);a.equal(response.body.status,'committed');
  return {committed:true,operationId:response.body.operationId};
 });
 const adapter=Adapter.create({now,isService,joint,readFresh,update:a.fail,capture:()=>actor,current:u=>u===actor,
  databaseId:'demo',operationId:()=> 'reverse',pendingStorage:{getItem:k=>f.pending.get(k)??null,setItem:(k,v)=>f.pending.set(k,v),removeItem:k=>f.pending.delete(k)}});
 const ready=await adapter.prepare({otKey:'ot',kind:'delivery',expectedRevision:3});
 return adapter.save(ready,[{undoDelivery:'op'}]);
}
test('Entrega compacta y reversión completa mantienen documentos y notas',async t=>{
 const f=await active(t);
 const ancillary=()=>{const ot=get(f.state,path),r=ot.materiales[0];return [ot.notasTecnico,ot.firma,ot.adjuntos,ot.observaciones,r.notas,r.detalle];};
 const initial=ancillary();
 a.equal(Buffer.byteLength(JSON.stringify(initial[0])),1389483);
 await f.prepare();a.doesNotMatch(JSON.stringify(f.projection),/notas|adjuntos|firma|observaciones|detalle/);
 a.equal((await f.save()).status,'committed');a.deepEqual(ancillary(),initial);
 const receipt=get(f.state,path+'/remitosEntrega/op');a.equal(receipt.items[0].cantidad,1);
 a.equal(get(f.state,sku).general,10);
 const notes=get(f.state,path+'/notasTecnico');
 notes.push({texto:'Nota posterior a la entrega'});
 set(f.state,path+'/notasTecnico',notes);
 await refresh(f);
 initial[0]=structuredClone(notes);
 a.equal((await undo(f)).status,'committed');
 a.deepEqual(ancillary(),initial);a.equal(get(f.state,sku).general,11);
 a.equal(get(f.state,path+'/materiales/0/entregada'),0);
 a.deepEqual(get(f.state,path).audit.at(-1).remito,receipt);
 a.equal(f.commits,2);a.equal(f.pending.size,0);
});
test('Histórico sin estado · deshacer no asume una OT activa',async t=>{
 const f=await start(t,true);
 await f.prepare();a.equal((await f.save()).status,'committed');
 set(f.state,path+'/estado',null);await refresh(f);
 const before=structuredClone(f.state);
 a.equal(get(f.state,path+'/estado'),null);
 await a.rejects(undo(f),{code:'SV_STOCK_OT_REVIEW'});
 a.deepEqual(f.state,before);a.equal(f.commits,1);
});
