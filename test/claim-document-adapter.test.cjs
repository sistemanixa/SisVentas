'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const API=require('../js/core/claim-document-adapter.v1');
const Lists=require('../js/core/record-list-model'),Images=require('../js/core/stock-model-digest');
const source='sisventas/reclamos/key',summary='sisventas/listados_resumen/reclamos/key';
function setup(api=API,storage={}){
 const row={estado:'nuevo',cliente:'Cliente',creadorUid:'u',historial:[{texto:'Anterior',ts:1}],_svListRevision:1,_svListOperation:'old',pagos:{p:27.49},comisiones:12.23};
 const data={[source]:structuredClone(row),[summary]:Lists.summary('reclamos',row)};
 const request={claimKey:'key',kind:'note',note:'Control de servicio',expectedHash:Images.sourceDigest(row)};
 const actor={uid:'u',name:'Operador'};
 let writes=0,live=true,lose=false;
 const reconnect=()=>api.create({...storage,capture:()=>actor,current:a=>live&&actor===a,allowed:()=>live,operationId:()=>'op2',now:()=>42,
  readFresh:async path=>data[path],
  compareAndUpdate:async ({preconditions,patch,operationId})=>{
   if(Object.entries(preconditions).some(([p,v])=>Images.sourceDigest(data[p])!==Images.sourceDigest(structuredClone(v))))return {committed:false,operationId};
   assert.ok(Object.keys(patch).every(p=>p===summary||p.startsWith(source+'/')));
   for(const [path,value]of Object.entries(patch)){
    if(path===summary)data[path]=value;
    else data[source][path.slice(source.length+1)]=value;
   }
   writes++;
   if(lose)throw Error('Respuesta perdida');
   return {committed:true,operationId};
  }});
 return {data,adapter:reconnect(),reconnect,request,actor,get writes(){return writes;},revoke:()=>live=false,lost:()=>lose=true};
}
test('nota, diagnóstico y cierre remoto actualizan el original y el resumen en un lote',async()=>{
 for(const [kind,estado] of [['note','nuevo'],['diagnose','diagnostico'],['remote-close','cerrado']]){
  const f=setup(),a=f.adapter,h=await a.prepare({...f.request,kind});
  assert.equal((await a.commit(h)).status,'committed');
  assert.equal(f.data[source].estado,estado);
  assert.equal(f.data[source].historial.length,2);
  assert.deepEqual(f.data[summary],Lists.summary('reclamos',f.data[source]));
  assert.equal(f.data[source]._svListRevision,2);
  assert.deepEqual(f.data[source].pagos,{p:27.49});
  assert.equal(f.data[source].comisiones,12.23);
  await assert.rejects(a.commit(h),{code:'SV_CLAIM_REVIEW'});
  assert.equal(f.writes,1);
 }
});
test('una respuesta perdida se resuelve comprobando ambas imágenes sin reenviar',async()=>{
 const f=setup(),a=f.adapter;f.lost();
 assert.equal((await a.commit(await a.prepare(f.request))).status,'unknown');
 await assert.rejects(a.prepare(f.request),{code:'SV_CLAIM_PENDING'});
 f.data[summary]._svListRevision++;
 assert.equal((await a.resolve('key')).status,'unknown');
 f.data[summary]._svListRevision--;
 assert.deepEqual(await a.resolve('key'),{status:'committed',operationId:'op2'});
 assert.equal(f.writes,1);
});
test('rechaza revisión en conflicto, índice obsoleto, actor retirado y cierre sin cobertura',async()=>{
 const f=setup(),a=f.adapter;
 for(const kind of ['close-unresolved','close-visit'])await assert.rejects(a.prepare({...f.request,kind}),{code:'SV_CLAIM_REVIEW'});
 const h=await a.prepare(f.request);
 f.data[summary]._svListRevision++;
 assert.equal((await a.commit(h)).status,'rejected');
 await assert.rejects(a.prepare(f.request),{code:'SV_CLAIM_STALE'});
 f.data[summary]._svListRevision--;
 const next=await a.prepare(f.request);f.revoke();
 await assert.rejects(a.commit(next),{code:'SV_CLAIM_SESSION'});
 assert.equal(f.writes,0);
});
test('la fábrica de navegador prepara notas con WebCrypto sin dependencias de servidor',async()=>{
 const context=vm.createContext({crypto:globalThis.crypto,structuredClone,TextEncoder});
 context.window=context;
 // El clon de la VM debe usar el prototipo del mismo contexto que WebCrypto y el modelo.
 context.structuredClone=vm.runInContext('value=>JSON.parse(JSON.stringify(value))',context);
 for(const f of ['stock-model-digest','record-list-model','claim-delete-policy','claim-business-model.v1','claim-document-adapter.v1']){
  vm.runInContext(fs.readFileSync(require.resolve('../js/core/'+f),'utf8'),context);
 }
 const f=setup(context.SVClaimDocumentAdapter);
 const result=await f.adapter.commit(await f.adapter.prepare(f.request));
 assert.equal(result.status,'committed');
 assert.equal(f.data[source].historial[1].texto,f.request.note);
});
test('el cierre sin resolver exige verificar las consultas inversas también al confirmar',async()=>{
 const Links=require('../cotizador/claim-delete-links');
 for(const changed of [false,true]){
  const f=setup(),actor={uid:'u',name:'Operador'};
  let writes=0,rechecked=0;
  const readDerived=({claimKey,expectedHash})=>Links.resolve({claimKey,expectedHash,
   read:p=>f.data[p]??null,query:()=>null});
  const a=API.create({capture:()=>actor,current:x=>x===actor,allowed:()=>true,operationId:()=>'close1',now:()=>100,
   readFresh:p=>f.data[p],readDerived,compareAndUpdate:assert.fail,
   compareWithCoverage:async ({coverage,operationId,patch})=>{
    const live=await readDerived({claimKey:'key',expectedHash:f.request.expectedHash});
    if(changed)live.snapshot.queries[Object.keys(live.snapshot.queries)[0]]=Images.digest({sale:{reclamoKey:'key'}});
    rechecked=Object.keys(coverage.queries).length;
    if(Images.digest(live.snapshot)!==Images.digest(coverage))return {committed:false,operationId};
    assert.equal(patch[source+'/estado'],'cerrado');
    assert.equal(patch[summary]._svListOperation,operationId);
    writes++;return {committed:true,operationId};
   }});
  const handle=await a.prepare({...f.request,kind:'close-unresolved'});
  assert.equal((await a.commit(handle)).status,changed?'rejected':'committed');
  assert.equal(rechecked,8);
  assert.equal(writes,changed?0:1);
 }
});
test('la recuperación pertenece al autor y no confunde otra revisión con la operación perdida',async()=>{
 const f=setup(),a=f.adapter;
 f.lost();
 const result=await a.commit(await a.prepare(f.request));
 assert.equal(result.status,'unknown');
 f.actor.uid='otro';
 await assert.rejects(a.resolve('key'),{code:'SV_CLAIM_SESSION'});
 f.actor.uid='u';
 f.data[source]._svListOperation='posterior';
 f.data[summary]=Lists.summary('reclamos',f.data[source]);
 assert.equal((await a.resolve('key')).status,'unknown');
 await assert.rejects(a.prepare(f.request),{code:'SV_CLAIM_PENDING'});
 assert.equal(f.writes,1);
});
test('Recargar tras perder el acuse conserva la intención sin notas ni datos comerciales',async()=>{
 const store=new Map();
 const pendingStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
 const f=setup(API,{pendingStorage,databaseId:'demo.invalid'});
 f.lost();
 const result=await f.adapter.commit(await f.adapter.prepare(f.request));
 assert.equal(result.status,'unknown');
 assert.equal(store.size,1);
 assert.doesNotMatch([...store.values()][0],/Control de servicio|Cliente|pagos|comisiones/);
 const second=f.reconnect();
 await assert.rejects(second.prepare(f.request),{code:'SV_CLAIM_PENDING'});
 assert.equal((await second.resolve('key')).status,'committed');
 assert.equal(store.size,0);
 assert.equal(f.writes,1);
});
test('Sin almacenamiento de la intención se detiene antes del envío',async()=>{
 const f=setup(API,{databaseId:'demo.invalid',pendingStorage:{getItem:()=>null,setItem(){throw Error('quota');},removeItem(){}}});
 await assert.rejects(f.adapter.commit(await f.adapter.prepare(f.request)),{code:'SV_CLAIM_STORAGE'});
 assert.equal(f.writes,0);
});
