'use strict';
// Explicit offline integration test. A crashed process leaves a real lease to expire.
const a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{fork}=require('node:child_process');
const {createLaborGuard,put,parts,child,digest}=require('../cotizador/labor-guard');
const Store=require('../cotizador/labor-rtdb-store'),Projector=require('../cotizador/purchase-commercial-projector');
const Events=require('../cotizador/purchase-projection-event');
const id='operation1',pending='sv_purchase_pending/'+id,sourcePath='sv_purchase_approval_sources/'+id;
const receipt='sv_labor_receipts/'+Projector.opId(id);
const caller='purchase-events@fixture-project.iam.gserviceaccount.com',instance='demo-purchases',source='//firebasedatabase.googleapis.com/projects/_/locations/us-central1/instances/'+instance;
const audience='https://receiver.example.invalid';
global.fetch=()=>a.fail('offline');
async function worker(req){
 const queue=new Map();let sequence=0;
 process.on('message',({key,status,value})=>{const done=queue.get(key);queue.delete(key);done({ok:status===200,status,json:async()=>value})});
 const fetchImpl=async(url,opts)=>{
  a.equal(url.origin,'https://store.invalid');
  const key=++sequence,request=Promise.withResolvers();
  queue.set(key,request.resolve);
  const override=JSON.parse(url.searchParams.get('auth_variable_override')||'null');
  process.send({key,method:opts.method,path:decodeURIComponent(url.pathname.slice(1,-5)),body:opts.body&&JSON.parse(opts.body),
   projection:override?.token?.svPurchaseCommercialProjectionOperationId,shallow:url.searchParams.has('shallow')});
  return request.promise;
 };
 const store=Store.createLaborRtdbStore({databaseURL:'https://store.invalid',accessToken:async()=>'',fetchImpl});
 const guard=createLaborGuard({store,commercialPages:true,clientAccounts:true,saleDeleteRelations:true,purchaseProjections:true,purchaseCommercialWrites:true});
 const projector=Projector.create({store,guard,enabled:true});
 const handler=Events.create({contract:'commercial-commit',enabled:true,projector,caller,instance,source,audience,
  verifyToken:async(_,aud)=>{a.equal(aud,audience);const t=Math.floor(Date.now()/1000);return {email:caller,email_verified:true,iss:'https://accounts.google.com',aud,sub:'123456789',iat:t,exp:t+3600}},
  readEventBody:async r=>r.body});
 let result;
 try{result=await handler.handle(req)}catch(e){result={code:e.code,statusCode:e.statusCode}}
 process.send({result},()=>process.disconnect());
}
if(process.argv[2]==='worker')process.once('message',worker);
else require('node:test')('commercial-commit: duplicate, crash before PATCH, lost acknowledgement and fresh process',{timeout:90000},async t=>{
 const src=fs.readFileSync(require.resolve('./purchase-commercial-projections.test.cjs'),'utf8');
 const end=src.indexOf("\ntest('commercial event derives");
 a.ok(end>0);
 const fixture=vm.compileFunction(src.slice(0,end)+'\nreturn fixture;',['require'])(require);
 const f=await fixture(false),at=Date.now();
 const delta={schema:2,operationId:id,kind:'commercial-commit',actorUid:'actor',at,records:[{path:f.path,kind:'graph',beforePresent:true}]};
 const req={method:'POST',headers:{authorization:'Bearer synthetic','content-type':'application/json','ce-specversion':'1.0',
  'ce-type':'google.firebase.database.ref.v1.created','ce-instance':instance,'ce-source':source,'ce-id':'demo-event-1',
  'ce-time':new Date(at).toISOString(),'ce-ref':'sv_purchase_changes/'+id},body:{data:null,delta}};
 const initial={...f.state,sv_purchase_changes:{[id]:delta},sv_labor_config:{schema:1,ready:true,writerSchema:2}};
 let state=structuredClone(initial),commits=0;
 const get=p=>child(state,parts(p));
 async function deliver(mode){
  const counts={GET:0,PUT:0,PATCH:0,DELETE:0},worker=fork(__filename,['worker'],{windowsHide:true});
  const trace=[],result=Promise.withResolvers();let outcome,crash=false;
  worker.on('error',result.reject);
  worker.on('exit',code=>{if(crash||code===0&&outcome)result.resolve(outcome);else result.reject(Error('worker failed '+code))});
  worker.on('message',msg=>{
   try{
    if(msg.result){outcome=msg.result;return}
    const {key,method,path,body}=msg;counts[method]++;
    let value=null,status=200;
    if(method==='GET'){
     a.ok(path);trace.push(path);value=get(path);
     if(msg.shallow&&value)value=Object.fromEntries(Object.keys(value).map(k=>[k,true]));
    }else if(method==='PUT'){
     a.equal(path,'sv_labor_guard');
     if(state.sv_labor_guard?.expiresAt>Date.now()||get(receipt))status=403;
     else state=put(state,parts(path),body);
    }else if(method==='PATCH'){
     a.equal(path,'');a.equal(msg.projection,id);
     a.equal(body[receipt].fence,state.sv_labor_guard.fence);
     a.equal(body[receipt].digest,state.sv_labor_guard.digest);
     a.equal(body[pending],null);a.equal(body[sourcePath],null);
     a.equal(body.sv_purchase_commercial_active,null);a.equal(body.sv_labor_guard,null);
     for(const p of ['sv_sale_delete_relations/config','sv_commercial_pages_config','sv_client_accounts_config'])a.equal(body[p+'/ready'],true);
     a.ok(Object.keys(body).every(k=>!k.startsWith('sisventas/')));
     if(mode==='crash'){crash=true;worker.kill();return}
     let next=state;for(const [p,v]of Object.entries(body))next=put(next,parts(p),v);
     state=next;commits++;
     if(mode==='lost'){crash=true;worker.kill();return}
    }else a.fail('unexpected method');
    worker.send({key,status,value});
   }catch(error){worker.kill();result.reject(error)}
  });
  worker.send(req);
  const value=await result.promise;
  t.diagnostic(JSON.stringify({mode,...counts,distinct:new Set(trace).size,commits,status:value?.status||value?.code||'interrupted'}));
  if(mode==='duplicate'){a.deepEqual(trace,[pending]);a.equal(counts.PUT+counts.PATCH+counts.DELETE,0)}
  return value;
 }
 a.equal((await deliver('normal')).status,'projected');
 const expected=structuredClone(state);
 a.equal((await deliver('duplicate')).status,'already_processed');a.deepEqual(state,expected);
 state=structuredClone(initial);commits=0;
 await deliver('crash');a.equal(commits,0);a.equal(get(pending),true);a.equal(get(receipt),null);
 const lock=state.sv_labor_guard;a.ok(lock.expiresAt>Date.now());
 a.deepEqual({...state,sv_labor_guard:null},{...initial,sv_labor_guard:null});
 const busy=await deliver('busy');a.equal(busy.code,'SV_PURCHASE_EVENT_RETRY');a.equal(busy.statusCode,503);
 a.equal(commits,0);a.deepEqual(state.sv_labor_guard,lock);
 while(Date.now()<=lock.expiresAt)await new Promise(resolve=>setTimeout(resolve,Math.max(1,lock.expiresAt-Date.now()+1)));
 await deliver('lost');a.equal(commits,1);a.equal(get(pending),null);a.equal(get(sourcePath),null);
 a.deepEqual(get(receipt).result,{projected:true,operationId:id});
 a.equal(digest(state.sisventas),digest(initial.sisventas));
 a.deepEqual({...state,sv_labor_receipts:null},{...expected,sv_labor_receipts:null});
 const after=digest(state);
 a.equal((await deliver('duplicate')).status,'already_processed');a.equal(commits,1);a.equal(digest(state),after);
});
