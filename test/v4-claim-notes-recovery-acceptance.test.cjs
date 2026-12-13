'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const Adapter=require('../js/core/claim-document-adapter.v1');
const Images=require('../js/core/stock-model-digest'),Lists=require('../js/core/record-list-model');
// This conditional RAM transport tests adapter composition, not Firebase CAS or admission.
function fixture(){
 const source='sisventas/reclamos/c',summary='sisventas/listados_resumen/reclamos/c';
 const row={estado:'nuevo',cliente:'Ficticio',creadorUid:'u',historial:[{texto:'Original',ts:1}],_svListRevision:1,_svListOperation:'old',pagos:{p:27.49},comisiones:12.23,materiales:{p:{qty:2,entregada:1,instalada:1}},costo:7.13};
 const data={[source]:structuredClone(row),[summary]:Lists.summary('reclamos',row)},storage=new Map();
 const pendingStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
 const actor={uid:'u',name:'Ficticio'};let sequence=0,writes=0,lose=false;
 const create=()=>Adapter.create({pendingStorage,databaseId:'demo',capture:()=>actor,current:a=>a===actor,allowed:()=>true,now:()=>100,operationId:()=>`op-${++sequence}`,readFresh:async p=>structuredClone(data[p]),compareAndUpdate:async r=>{
  for(const [p,before] of Object.entries(r.preconditions))if(Images.sourceDigest(data[p])!==Images.sourceDigest(before))return {committed:false,operationId:r.operationId};
  for(const [p,value]of Object.entries(r.patch)){
   if(p===summary)data[p]=structuredClone(value);
   else {assert.ok(p.startsWith(source+'/'));data[source][p.slice(source.length+1)]=structuredClone(value);}
  }
  writes++;if(lose)throw Error('Synthetic lost ACK');return {committed:true,operationId:r.operationId};
 }});
 return {data,row,source,summary,storage,create,request:(kind,note)=>({claimKey:'c',kind,note,expectedHash:Images.sourceDigest(data[source])}),lost:()=>lose=true,get writes(){return writes;}};
}
function conserved(f){for(const k of ['pagos','comisiones','materiales','costo'])assert.deepEqual(f.data[f.source][k],f.row[k],k);assert.deepEqual(f.data[f.summary],Lists.summary('reclamos',f.data[f.source]));}
test('V4-33 dos notas preparadas desde la misma revisión no pisan historia; la rechazada se prepara de nuevo',async()=>{
 const f=fixture(),a=f.create(),b=f.create(),ha=await a.prepare(f.request('note','Primera')),hb=await b.prepare(f.request('note','Segunda'));
 assert.equal((await a.commit(ha)).status,'committed');assert.equal((await b.commit(hb)).status,'rejected');assert.equal(f.writes,1);
 assert.deepEqual(f.data[f.source].historial.map(x=>x.texto),['Original','Primera']);
 assert.equal((await b.commit(await b.prepare(f.request('note','Segunda')))).status,'committed');
 assert.deepEqual(f.data[f.source].historial.map(x=>x.texto),['Original','Primera','Segunda']);assert.equal(f.writes,2);assert.equal(f.data[f.source]._svListRevision,3);conserved(f);
});
test('V4-33 diagnóstico y cierre remoto con ACK perdido se recuperan tras recrear sin segunda escritura',async()=>{
 const f=fixture(),a=f.create();assert.equal((await a.commit(await a.prepare(f.request('diagnose')))).status,'committed');
 f.lost();const receipt=await a.commit(await a.prepare(f.request('remote-close')));assert.equal(receipt.status,'unknown');assert.equal(f.writes,2);
 const snapshot=structuredClone(f.data);const b=f.create();assert.deepEqual(await b.resolve('c'),{status:'committed',operationId:receipt.operationId});
 assert.equal((await b.resolve('c')).status,'none');assert.equal(f.storage.size,0);assert.equal(f.writes,2);assert.deepEqual(f.data,snapshot);assert.equal(f.data[f.source].estado,'cerrado');assert.equal(f.data[f.source].resolucion,'remota');assert.equal(f.data[f.source].historial.length,3);conserved(f);
});
