'use strict';
// Laboratorio privado. El emulador conserva un documento sellado por escenario.
const a=require('node:assert/strict'),{createHmac,randomBytes}=require('node:crypto');
const {receiver}=require('./demo-frame-receiver-399.cjs');
const {digest,child,put,parts}=require('../../cotizador/labor-guard');
const {wire}=require('./v4-oc-lease-local.cjs');
const {set}=require('./purchase-order-receipt-persistence.fixture.cjs');
const {normalizeRtdb}=require('../../cotizador/sale-financial-dependencies-model');
function store(purpose,key){
 const host=process.env.FIREBASE_DATABASE_EMULATOR_HOST,ns=process.env.SV_JOINT_EXCLUSIVE;
 a.match(host,/^127\.0\.0\.1:[1-9]\d{3,4}$/);a.match(ns,/^demo-joint-[a-f0-9]{8}-[a-f0-9]{4}$/);
 a.ok(![8080,9046,4173,8766,53490,64314,24189,24204,50861].includes(Number(host.split(':')[1])));
 a.ok(['receipt','annul','delivery','undoDelivery'].includes(purpose));
 const url='http://'+host+'/joint/'+purpose+'.json?ns='+ns;
 const seal=body=>createHmac('sha256',key).update(JSON.stringify([ns,purpose,body])).digest('hex');
 const call=options=>fetch(url,{redirect:'error',signal:AbortSignal.timeout(10000),...options});
 async function read(){
  const r=await call({headers:{'X-Firebase-ETag':'true'}}),tag=r.headers.get('etag');
  a.equal(r.status,200);a.ok(tag);
  const obj=await r.json();
  if(obj===null)return {tag,value:null};
  a.equal(obj.mac,seal(obj.body));return {tag,value:JSON.parse(obj.body)};
 }
 async function save(tag,value){
  const body=JSON.stringify(value),payload=JSON.stringify({body,mac:seal(body)});
  a.ok(Buffer.byteLength(payload)<900000);
  const r=await call({method:'PUT',headers:{'Content-Type':'application/json','If-Match':tag},body:payload});
  await r.arrayBuffer();return r.status;
 }
 return {read,save}
}
function trial(purpose){
 const key=randomBytes(32),open=()=>store(purpose,key);
 let result,failure;
 async function inspectWire(cfg,url,init,image,backup=null){
  try{
   a.equal(cfg.purpose,purpose);a.ok(!result);
   const s=open(),empty=await s.read();a.equal(empty.value,null);
   const {frame}=init.demoFrame,{lease,patch,actorUid,accessVersion}=frame;
   const prior={version:1,image};
   a.equal(await s.save(empty.tag,prior),200);
   const base=await s.read();a.deepEqual(base.value,prior);
   const ot=!!frame.otKey,policy=ot?require('./ot-history-exact.cjs'):require('./v4-oc-demo-authority.cjs');
   const receiptPath='sv_labor_receipts/'+lease.opId;
   const ack=patch[receiptPath];
   if(ot){
    a.equal(backup.uid,actorUid);a.equal(backup.operationId,lease.opId);
    a.equal(backup.requestHash,lease.digest);a.equal(digest(backup),ack.result.backupHash)
   }
   function plan(snapshot,request){
    const state=snapshot.value.image;
    const stats=receiver(cfg)(url,request,state);
    policy.inspect(frame,...(ot?[purpose]:[]),cfg.current(),p=>child(state,parts(p)));
    let next=structuredClone(state);
    for(const [p,v]of Object.entries(patch)){
     if(ot)next=put(next,parts(p),v);else set(next,p,wire(v));
    }
    if(ot)next=normalizeRtdb(next);
    a.equal(next.sv_labor_guard??null,null);a.deepEqual(next.sv_labor_receipts[lease.opId],ack);
    return {stats,value:{version:2,image:next,previous:state,backup,frameHash:frame.frameHash,receipt:ack}}
   }
   a.throws(()=>plan(base,{...init,demoFrame:null}),{reason:'proof'});
   a.throws(()=>plan(base,{...init,body:'{}'}),{reason:'body'});
   const other=structuredClone(base);other.value.image.sv_chat_roles[actorUid].activo=false;
   a.throws(()=>plan(other,init));a.equal((await s.read()).tag,base.tag);
   async function submit(){
    const {value}=plan(base,init);
    return s.save(base.tag,value)
   }
   const responses=await Promise.all([submit(),submit()]);
   a.deepEqual(responses.sort(),[200,412]);
   // Ninguna respuesta de PUT se usa para resolver la operación.
   const reload=await open().read();
   const claims=cfg.current();a.equal(claims.uid,actorUid);a.equal(claims.svAccessVersion,accessVersion);
   a.equal(reload.value.version,2);a.equal(reload.value.frameHash,frame.frameHash);
   a.deepEqual(reload.value.receipt,ack);a.deepEqual(reload.value.previous,image);
   a.deepEqual(reload.value.backup,backup);
   a.deepEqual(reload.value.image.sv_labor_receipts[lease.opId],ack);
   a.throws(()=>plan(reload,init));a.equal((await open().read()).tag,reload.tag);
   result=reload.value.image;
   console.log(purpose,Object.keys(patch).length,'CAS 200/412, recuperación y rechazo de repetición');
  }catch(e){failure=e;throw e}
 }
 return {inspectWire,check(expected){if(failure)throw failure;a.ok(result);a.equal(digest(result),digest(expected))}}
}
module.exports={trial};
