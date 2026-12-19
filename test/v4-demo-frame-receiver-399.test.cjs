'use strict';
const test=require('node:test'),a=require('node:assert/strict'),{generateKeyPairSync,sign}=require('node:crypto');
const {local,install}=require('./helpers/v4-oc-rtdb-lab.cjs');
const {client}=require('./helpers/v4-oc-client-flow.cjs');
const {receiver}=require('./helpers/demo-frame-receiver-399.cjs');
for(const purpose of ['receipt','annul'])test('observación independiente de firma, destinos y estado · '+purpose,async()=>{
 const databaseURL='http://127.0.0.1:9909/?ns=demo-oc-contract',keys=generateKeyPairSync('ed25519');
 let done=false;
 const f=local({phase:purpose,kind:'linked',inventoryLeaves:true,verifiedOperator:true,indexedLeaves:true,
  clientFlow:client({drop:true}).clientFlow,prepareSeed:install,authorizeFrame:async frame=>{
   const {frameHash,patch,actorUid:uid,accessVersion:svAccessVersion,lease}=frame;
   const signature=sign(null,Buffer.from(JSON.stringify(['demo-joint-exact-v1',databaseURL,frameHash])),keys.privateKey).toString('base64');
   const init={method:'PATCH',demoFrame:{frame,signature},headers:{'x-sv-demo-frame-hash':frameHash},body:JSON.stringify(patch)};
   const identity={uid,token:{svAccessVersion,actorUid:uid,svLaborService:true,mode:'commit',digest:lease.digest,fence:lease.fence,opId:lease.opId}};
   const target=i=>{const u=new URL(databaseURL);u.pathname='/.json';u.searchParams.set('auth_variable_override',JSON.stringify(i));return u};
   const config={databaseURL,purpose,publicKey:keys.publicKey,current:()=>({uid,svAccessVersion})};
   const inspect=receiver(config),image=structuredClone(f.tree()),url=target(identity);
   for(const mutate of [
    x=>delete x.demoFrame,x=>x.demoFrame.signature='',x=>x.demoFrame.frame.cutId='otro',
    x=>x.demoFrame.frame.preconditions.sv_labor_guard.fence='otro',
    x=>x.body='{}',x=>x.method='PUT'
   ]){
    const next=structuredClone(init);mutate(next);a.throws(()=>inspect(url,next,image));
   }
   for(const overrides of [{purpose:'delivery'},{publicKey:generateKeyPairSync('ed25519').publicKey},{current:()=>({uid:'otra'})}]){
    a.throws(()=>receiver({...config,...overrides})(url,init,image))
   }
   const altered=structuredClone(identity);altered.token.fence='otro';a.throws(()=>inspect(target(altered),init,image));
   const revised=structuredClone(image);revised.sv_client_history.v1.state.revision++;a.throws(()=>inspect(url,init,revised));
   a.throws(()=>inspect(url.href.replace('demo-oc-contract','demo-otra'),init,image));
   const active={uid,svAccessVersion};let calls=0;
   a.throws(()=>receiver({...config,current:()=>{if(calls++)active.uid='otra';return active}})(url,init,image));
   const result=inspect(url,init,image);a.ok(result.observed);a.equal(result.transmitted,false);
   a.throws(()=>inspect(url,init,image),{reason:'duplicate'});done=true;
   return {approved:false,frameHash}
  }});
 const result=await f.run();a.equal(done,true);a.equal(result.attempts(),0)
});
