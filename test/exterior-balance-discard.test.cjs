'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const fixture=require('./helpers/purchase-gather-direct-fixture.cjs');
const {open}=require('./helpers/exterior-local-transaction.cjs');
const Graph=require('../cotizador/sale-delete-target-index');
const Images=require('../js/core/stock-model-digest'),Operational=require('../js/core/operational-read-model');
const {put}=require('../cotizador/labor-guard');
const base='sisventas/listas_materiales/',draft='sv_purchase_exterior_drafts/',counter='sv_purchase_exterior_draft_counters/';
const lists=joint=>joint?{
 list:{estado:'preparacion',origen:'conjunta',sources:[{listId:'a',ventaFbKey:'s1'},{listId:'b',ventaFbKey:'s2'}],items:[],_svReadRevision:3},
 a:{estado:'preparacion',compraConjuntaId:'list',ventaFbKey:'s1',items:[{costoUnitario:37}],_svReadRevision:4},
 b:{estado:'borrador',compraConjuntaId:'list',ventaFbKey:'s2',items:[],_svReadRevision:1}
}:{list:{estado:'preparacion',origen:'venta',ventaFbKey:'s1',items:[{costoUnitario:7,cantidad:2}],_svReadRevision:3}};
const doc={schema:1,status:'draft',flow:'exterior-direct',revision:2,sourceReadRevision:3,simulator:{version:6,rows:[{qty:0}]}};
const input={listKey:'list',expectedRevision:2,expectedSourceRevision:3};
for(const [joint,id] of [[false,'list'],[true,'list'],[true,'a'],[true,'b'],[true,'denied']]){
 test('Direct conserva borrador antes de enviar '+joint+' '+id,async()=>{
  const f=fixture({onRead:p=>{if(id==='denied'&&p==='order-query/b')throw Error('lectura denegada');}});
  for(const [k,row] of Object.entries(lists(joint)))f.state.set(base+k,row);
  f.state.set(draft+'list',structuredClone(doc));
  f.state.set('order-query/'+id,{order:{listaMaterialesId:id}});
  const before=structuredClone(f.state);
  await a.rejects(f.api.discardDraft(input),/[oó]rden|denegada/i);
  a.deepEqual(f.state,before);a.equal(f.calls.updates,0);a.equal(f.storage.size,0);
 });
}
async function setup(t,joint){
 const fs=require('node:fs'),path=require('node:path'),dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'bal-v4-')),file=path.join(dir,'state.sqlite');
 const rows=lists(joint),actor={uid:'actor',claims:{uid:'actor',svAccessVersion:8}};
 let tree={sisventas:{listas_materiales:rows,ordenes:{},pagos:{p:{monto:15}},inventario_operativo:{p:{general:7}},ventas:{s1:{precio:10},s2:{precio:20}}},
  sv_purchase_exterior_drafts:{list:doc},sv_chat_roles:{actor:{activo:true,rol:'admin'}},sv_permisos:{admin:{indiceVersion:2,indiceRevision:4,indiceModulos:{ordenes:true,balancecompra:true,detalle:true},acciones:{ventas:{corregirCosto:true}}}},sv_access_resets:{actor:{version:8}}};
 const graph=await Graph.prepare(Object.fromEntries(Graph.roots.map(r=>[r,r==='sisventas/listas_materiales'?rows:r==='sisventas/ventas'?tree.sisventas.ventas:null])),{generation:'discard-coverage'});
 for(const [p,v] of Object.entries(graph.patch))tree=put(tree,p.split('/'),v);
 const expectedHashes={};
 for(const [k,row] of Object.entries(rows)){
  expectedHashes[k]=Images.sourceDigest(row);
  tree=put(tree,('sisventas/compras_resumen/listas_materiales/'+k).split('/'),Operational.summary('listas_materiales',row));
 }
 const first=open(file,tree),second=open(file);
 t.after(()=>{first.close();second.close();fs.rmSync(dir,{recursive:true,force:true});});
 const req={kind:'cancel',operationId:'cancel_fictional',expectedHashes,...input},client=first.client(actor,()=>true);
 return {first,second,client,req,file,actor};
}
for(const joint of [false,true]){
 for(const [p,v] of [
  ...Object.keys(lists(joint)).map(k=>['sisventas/ordenes/nueva',{listaMaterialesId:k}]),
  [draft+'list/simulator/rows/0/qty',9],[counter+'list',{revision:3}],
  ...(joint?[[draft+'a',doc],[base+'b/_svReadRevision',2]]:[])
 ])test('intercalación '+joint+' '+p+' '+(v.listaMaterialesId||''),async t=>{
  const {first,second,client,req}=await setup(t,joint),apply=await client.prepare(req);
  second.edit(p,v);const before=second.load();a.throws(apply);a.deepEqual(first.load(),before);a.equal(await client.resolve(req),'unknown');
 });
 test('descarte indivisible, orden ajena y acuse perdido '+joint,async t=>{
  const {first,second,client,req,file,actor}=await setup(t,joint),run=await client.prepare(req);
  second.edit('sisventas/ordenes/otra',{listaMaterialesId:'otra'});
  const before=second.load();run();const after=first.load();
  a.equal(after.sv_purchase_exterior_drafts?.list??null,null);
  a.equal(after.sv_purchase_exterior_draft_counters.list.revision,3);
  a.equal(after.sv_purchase_exterior_draft_ops[req.operationId].beforeRevision,2);
  for(const k of Object.keys(req.expectedHashes)){
   const row=after.sisventas.listas_materiales[k];a.equal(row.estado,'cancelada');
   a.deepEqual(after.sisventas.compras_resumen.listas_materiales[k],Operational.summary('listas_materiales',row));
   Graph.validateRecord(base+k,row,baseGraph(after,k));
  }
  for(const k of ['ventas','pagos','ordenes','inventario_operativo'])a.deepEqual(after.sisventas[k],before.sisventas[k]);
  const restarted=open(file);
  try{a.equal(await restarted.client(actor,()=>true).resolve(req),'committed');}finally{restarted.close();}
  a.throws(run);a.deepEqual(first.load(),after);
 });
}
function baseGraph(t,k){return Graph.recordPath(base+k).split('/').reduce((v,p)=>v[p],t);}

// Test transport only. Never register this combined cancellation as the existing
// two-stage UI writer, which would also try to release sources after the commit.
for(const joint of [false,true])for(const race of [false,true])
 test('Direct → SQLite, acuse perdido y orden al aplicar '+joint+' '+race,async t=>{
  const {first,second,client,req,actor,file}=await setup(t,joint);
  const root=fixture().root;
  root.fbAuth.currentUser={uid:actor.uid,getIdTokenResult:async()=>({claims:actor.claims})};
  root.currentUserUid=actor.uid;root.PERMISOS_ROLES.admin.indiceRevision=4;
  const create=require('../js/core/purchase-exterior-direct').create;
  const snapshot=require('../js/core/purchase-source-snapshot.v1');
  const visited=[];let attempts=0,offline=false,operationId,prior,record;
  function connect(provider){
   const api=create(root,{snapshot});
   api.install({
    ref:(_,path='')=>path,onValue(){throw Error('unexpected subscription')},
    query:(path,field,id,n)=>({path,field,id,n}),orderByChild:v=>v,equalTo:v=>v,limitToFirst:v=>v,
    async get(path){
     if(offline)throw Error('corte después del envío');
     const state=provider.load();
     if(typeof path==='object'){
      a.equal(path.path,'sisventas/ordenes');a.equal(path.field,'listaMaterialesId');a.equal(path.n,1);
      visited.push(path.id);
      const hit=Object.values(state.sisventas.ordenes).find(o=>o.listaMaterialesId===path.id);
      return {val:()=>hit??null};
     }
     const value=path==='sv_purchase_protocol/config'?{schema:1,ready:true,exteriorDirectSchema:1}:path.split('/').reduce((v,k)=>v?.[k],state)??null;
     return {val:()=>value};
    },
    async update(path,patch){
     attempts++;a.equal(path,'');
     operationId=patch[counter+'list'].operationId;
     record={...req,operationId};
     const run=await client.prepare(record,patch);
     if(race)second.edit('sisventas/ordenes/late',{listaMaterialesId:joint?'b':'list'});
     prior=second.load();offline=true;
     run();throw Error('acuse perdido');
    }
   });
   return api;
  }
  const api=connect(first);
  await a.rejects(api.discardDraft(input),/corte después/);
  a.deepEqual(visited.sort(),Object.keys(req.expectedHashes).sort());
  a.ok(prior);a.equal(api.hasPending(),true);
  const after=second.load(),db=open(file);
  try{
   offline=false;const fresh=connect(db);
   if(race){
    a.deepEqual(after,prior);await a.rejects(fresh.resolvePending(),{code:'SV_PURCHASE_EXTERIOR_UNCONFIRMED'});
    a.equal(fresh.hasPending(),true);a.equal(await client.resolve(record),'unknown');
   }else{
    const result=await fresh.resolvePending();
    a.equal(result.operationId,operationId);a.equal(result.committed,true);a.equal(result.draftRevision,3);
    a.equal((await fresh.captureDraft({listKey:'list'})).discarded,true);
    a.equal(await client.resolve(record),'committed');a.equal(fresh.hasPending(),false);
    a.equal((await fresh.resolvePending()).pending,false);
   }
   a.deepEqual(db.load(),after);a.equal(attempts,1);
  }finally{db.close();}
 });
