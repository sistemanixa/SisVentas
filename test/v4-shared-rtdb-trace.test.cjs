'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {trace}=require('./helpers/shared-rtdb-trace.cjs');
const url='http://127.0.0.1:9909/shared.json?ns=demo-joint-12345678-1234';
function fixture(){
 let rev=0,stored=null,requests=0;
 const observer=trace(url,async(_,init)=>{
  requests++;
  if(init.method==='GET')return Response.json(stored,{headers:{etag:String(rev)}});
  if(init.headers.get('if-match')!==String(rev))return Response.json(stored,{status:412});
  const {revision,data}=JSON.parse(init.body);
  stored={data,revision};rev++;
  return Response.json(stored);
 });
 const write=(v,tag=String(v-1))=>observer.request(url,{method:'PUT',headers:{'If-Match':tag},body:JSON.stringify({revision:v,data:{value:v,optional:null}})});
 return {observer,write,read:()=>observer.request(url),replace:()=>{rev++;stored={revision:rev}},requests:()=>requests};
}
test('una línea causal admite orden de claves RTDB y dos solicitudes competidoras',async()=>{
 const f=fixture();await f.read();await f.write(1);await f.read();
 await Promise.all([f.write(2),f.write(2)]);await f.read();
 const r=f.observer.report();
 a.equal(r.commits,1);a.equal(r.seeds,1);a.equal(r.reads,3);a.equal(r.conflicts,1);
 a.ok(r.requestBodyBytes>0&&r.responseBodyBytes>0);
});
test('no acepta otra base ni escritura sin lectura',async()=>{
 for(const u of [url+'a',url.replace('shared','otra'),url.replace('9909','9910')]){
  const f=fixture();await a.rejects(f.observer.request(u));a.equal(f.requests(),0);
 }
 const f=fixture();await a.rejects(f.write(1));a.equal(f.requests(),0);
});
test('exige continuidad y relectura final',async()=>{
 for(const change of [true,false]){
  const f=fixture();await f.read();await f.write(1);await f.read();
  if(change){f.replace();await f.read();await f.write(3);await f.read()}
  else await f.write(2);
  a.throws(f.observer.report);
 }
});

test('el último cambio no puede reemplazar un comprobante confirmado',async()=>{
 let doc=null;
 const o=trace(url,async(_,init)=>{
  if(init.method==='PUT')doc=JSON.parse(init.body);
  return Response.json(doc,{headers:{etag:String(doc?.revision||0)}});
 });
 await o.request(url);
 for(const [i,archive] of [{},{a:{backup:'uno'}},{a:{backup:'otro'},b:{backup:'dos'}}].entries()){
  await o.request(url,{method:'PUT',headers:{'If-Match':String(i)},body:JSON.stringify({seal:'demo',revision:i+1,archive})});
  await o.request(url);
 }
 a.throws(o.report,/comprobante/);
});
