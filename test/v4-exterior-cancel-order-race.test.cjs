'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const Graph=require('../cotizador/sale-delete-target-index');
const {prepare}=require('../cotizador/purchase-exterior-cancel-plan-v4');
const Operational=require('../js/core/operational-read-model');
const Images=require('../js/core/stock-model-digest');
const {put}=require('../cotizador/labor-guard');
const base='sisventas/listas_materiales/',mirror='sisventas/compras_resumen/listas_materiales/';
const get=(tree,path)=>path.split('/').reduce((v,k)=>v?.[k],tree)??null;
const apply=(tree,patch)=>Object.entries(patch).reduce((state,[k,v])=>put(state,k.split('/'),v),tree);
async function fixture(){
 const originals={
  p:{estado:'preparacion',origen:'conjunta',sources:[{listId:'a',ventaFbKey:'s1'},{listId:'b',ventaFbKey:'s2'}],items:[],_svReadRevision:3},
  a:{estado:'preparacion',compraConjuntaId:'p',ventaFbKey:'s1',items:[{costoUnitario:37}],simuladorParaguay:{version:6},_svReadRevision:4},
  b:{estado:'borrador',compraConjuntaId:'p',ventaFbKey:'s2',items:[],_svReadRevision:1}};
 const hashes=Object.fromEntries(Object.entries(originals).map(([k,v])=>[k,Images.sourceDigest(v)]));
 const roots=Object.fromEntries(Graph.roots.map(r=>[r,r==='sisventas/listas_materiales'?originals:null]));
 const graph=await Graph.prepare(roots,{generation:'test-order-absence'});
 let state=apply({sisventas:{listas_materiales:originals,ordenes:{},inventario_operativo:{s:{general:9}},pagos:{p:{monto:4.25}}}},graph.patch);
 for(const [k,v] of Object.entries(originals))state=put(state,(mirror+k).split('/'),Operational.summary('listas_materiales',v));
 let valid=true,commits=0;
 function query(spec){
  assert.equal(spec.limitToFirst,1);assert.equal(spec.orderByChild,'listaMaterialesId');assert.equal(spec.path,'sisventas/ordenes');
  const match=Object.entries(state.sisventas.ordenes).find(([,o])=>o.listaMaterialesId===spec.equalTo);
  return match?Object.fromEntries([match]):null;
 }
 const plan=await prepare({listKey:'p',expectedHashes:hashes,operationId:'cancel_1',actor:'actor',at:123},{
  readFresh:async p=>structuredClone(get(state,p)),query,current:uid=>valid&&uid==='actor'});
 function commit(){
  // No asynchronous break between observing both sets of inputs and applying.
  const points=new Map(plan.paths.map(p=>[p,get(state,p)]));
  const results=new Map(plan.queries.map(q=>[q.equalTo,query(q)]));
  state=apply(state,plan.decide(points,results));commits++;
 }
 return {plan,commit,get state(){return state},get commits(){return commits},retire(){valid=false;}};
}
for(const key of ['p','a','b'])test('V4-57 aparece orden para '+key+' después de revisar y antes de confirmar',async()=>{
 const f=await fixture();f.state.sisventas.ordenes.new={listaMaterialesId:key};
 const before=structuredClone(f.state);
 assert.throws(f.commit,{code:'SV_EXTERIOR_CANCEL_CONFLICT'});
 assert.deepEqual(f.state,before);assert.equal(f.commits,0);
});
test('V4-57 cancelar el conjunto recalcula sus índices una vez y no mueve dinero ni inventario',async()=>{
 const f=await fixture(),before=structuredClone(f.state);
 assert.equal(f.plan.readyToCommit,false);f.commit();
 for(const id of ['p','a','b']){
  const row=get(f.state,base+id);
  assert.equal(row._svReadRevision,get(before,base+id)._svReadRevision+1);
  assert.deepEqual(get(f.state,mirror+id),Operational.summary('listas_materiales',row));
  Graph.validateRecord(base+id,row,get(f.state,Graph.recordPath(base+id)));
 }
 for(const path of ['pagos','inventario_operativo'])assert.deepEqual(f.state.sisventas[path],before.sisventas[path]);
 assert.throws(f.commit,{code:'SV_EXTERIOR_CANCEL_CONFLICT'});assert.equal(f.commits,1);
});
for(const target of ['session','source','summary','coverage'])test('V4-57 cambia '+target+' sin crear orden',async()=>{
 const f=await fixture();
 if(target==='session')f.retire();
 if(target==='source')get(f.state,base+'b').estado='confirmada';
 if(target==='summary')get(f.state,mirror+'a')._svReadRevision++;
 if(target==='coverage')get(f.state,Graph.ROOT+'/coverage').revision++;
 assert.throws(f.commit,{code:'SV_EXTERIOR_CANCEL_CONFLICT'});assert.equal(f.commits,0);
});
