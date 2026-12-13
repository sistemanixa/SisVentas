'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {verify}=require('./helpers/v4-oc-commercial-postcommit.cjs');
test('receipt committed before event, flags gate queries, duplicate ignored',{timeout:10000},async t=>{
 const f=await require('./helpers/purchase-receipt-interleave.cjs').create({history:true,cleanStock:true});
 t.after(()=>f.close());
 const done=f.receive().catch(e=>e);
 await Promise.race([f.reached,done.then(e=>{throw e;})]);
 const options={backend:f.runtime,linked:true,operationId:f.operationId};
 await a.rejects(verify({...options,read:p=>p==='sv_client_accounts_config/ready'?true:f.get(p)}),{code:'ERR_ASSERTION'});
 await verify({...options,read:f.get});
 await f.project();a.equal((await done).operationId,f.operationId);
});
