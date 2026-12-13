'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {run,wire}=require('./helpers/v4-oc-lease-local.cjs');
const {set,get}=require('./helpers/purchase-order-receipt-persistence.fixture.cjs');
for(const kind of ['standalone','linked']){
 test('two simultaneous confirmations '+kind,{timeout:5000},async()=>{
  let tree,release,ready=0,commits=0,refused=0;
  const barrier=new Promise(resolve=>{release=resolve;});
  const opts={kind,databaseURL:'http://127.0.0.1:9000/?ns=demo-test',now:()=>Date.UTC(2026,11,13),
   seed:async value=>{tree??=value;},read:async path=>get(tree,path),accessToken:async()=>'synthetic',
   fetchImpl:async(u,o)=>{
    const p=decodeURIComponent(u.pathname.slice(1,-5));
    if(o.method==='GET')return Response.json(get(tree,p));
    const reject=()=>new Response(null,{status:403});
    if(o.method==='PUT'){
     if(++ready===2)release();
     await barrier;
     if(tree.sv_labor_guard){refused++;return reject();}
     tree.sv_labor_guard=JSON.parse(o.body);
    }else if(o.method==='PATCH'){
     const payload=JSON.parse(o.body),guard=tree.sv_labor_guard;
     if(!guard||payload['sv_labor_receipts/'+guard.opId]?.fence!==guard.fence)return reject();
     for(const [path,value] of Object.entries(payload))set(tree,path,wire(value));
     commits++;
    }else throw Error('Unexpected call');
    return new Response(null,{status:204});
   }};
  const outcomes=await Promise.allSettled([run(opts),run(opts)]);
  assert.equal(ready,2);assert.equal(refused,1);assert.equal(commits,1);
  assert.equal(outcomes.filter(o=>o.status==='fulfilled').length,1);
  assert.equal(outcomes.find(o=>o.status==='rejected').reason.code,'SV_OC_RECEIPT_UNCONFIRMED');
  assert.equal(Object.keys(tree.sv_labor_receipts).length,1);
  assert.equal(get(tree,'sv_labor_guard'),null);
 });
}
