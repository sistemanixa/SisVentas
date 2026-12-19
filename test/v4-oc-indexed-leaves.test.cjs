'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {local,install}=require('./helpers/v4-oc-rtdb-lab.cjs');
const {client}=require('./helpers/v4-oc-client-flow.cjs');
const {wire}=require('./helpers/v4-oc-lease-local.cjs');
const {digest}=require('../cotizador/labor-guard');
const F=require('../cotizador/sale-financial-dependencies-model');
const sale='sisventas/ventas/sale',rec=F.ROOT+'/records/'+digest(sale),summary=F.ROOT+'/sales/sale';
const options={kind:'linked',inventoryLeaves:true,verifiedOperator:true,indexedLeaves:true};
for(const phase of ['receipt','annul'])for(const mode of ['lost','summary','history','denied','missing','wrongHash','missingHistory']){
 test('RTDB demo por hojas '+phase+' '+mode,async t=>{
  const c=client({drop:true});
  let frame,ok=false;
  const f=local({...options,phase,clientFlow:c.clientFlow,prepareSeed:async tree=>{
   await install(tree);
   if(mode==='missingHistory')delete tree.sv_client_history_config;
   if(mode==='missing')delete tree.sv_sale_financial_dependencies;
  },authorizeFrame:async ({frameHash,...input})=>{
   frame=input;
   a.equal(digest(input),frameHash);
   a.equal(input.purpose,phase);
   a.deepEqual([input.actorUid,input.role,input.permissionRevision,input.accessVersion],['actor','administrativo',4,8]);
   a.equal(input.lease.actorUid,input.actorUid);a.equal(input.lease.mode,'user');
   const p=input.patch,old=input.preconditions;
   a.deepEqual(old[rec],F.image(sale,old[sale]));
   a.equal(old[summary].sourceHash,old[rec].sourceHash);
   a.equal(old['sv_client_history/v1/state'].generation,old.sv_client_history_config.generation);
   for(const path of [sale,rec,summary,F.ROOT+'/coverage'])a.equal(Object.hasOwn(p,path),false);
   a.equal(p[sale+'/_svReadRevision'],(old[sale]._svReadRevision??0)+1);
   a.equal(p[sale+'/_svReadOperation'],input.operationId);
   a.equal(p[summary+'/sourceHash'],p[rec+'/sourceHash']);a.ok(p[rec+'/sourceHash']);
   a.equal(p[F.ROOT+'/coverage/revision'],old[F.ROOT+'/coverage'].revision+1);
   a.equal(p['sv_labor_receipts/'+input.lease.opId].digest,input.lease.digest);
   a.equal(p.sv_labor_guard,null);a.deepEqual(old.sv_labor_guard,input.lease);
   if(mode==='summary')f.tree().sv_sale_financial_dependencies.v1.sales.sale.sourceHash='changed';
   if(mode==='history')f.tree().sv_client_history.v1.state.revision++;
   ok=true;
   return {frameHash:mode==='wrongHash'?'wrong':frameHash,approved:mode!=='denied'};
  }});
  const result=await f.run();
  if(mode.startsWith('missing'))a.equal(frame,undefined);
  else a.ok(ok,JSON.stringify(Object.keys(frame?.patch||{}).slice(0,12)));
  if(mode!=='lost'){
   a.notEqual(result.reply.status,200);a.equal(result.attempts(),0);
   a.deepEqual(f.tree().sisventas,f.before().sisventas);return;
  }
  a.equal(result.reply.status,200);a.deepEqual(result.patch,frame.patch);
  const expected={sisventas:structuredClone(f.tree().sisventas)};await install(expected);
  expected.sv_sale_financial_dependencies.v1.coverage.revision++;
  a.deepEqual(f.tree().sv_client_history,wire(expected.sv_client_history));
  a.deepEqual(f.tree().sv_sale_financial_dependencies,wire(expected.sv_sale_financial_dependencies));
  a.equal((await c.resolve()).status,'committed');a.equal(c.posts.length,1);a.equal(result.attempts(),1);
  t.diagnostic(JSON.stringify({phase,targets:Object.keys(frame.patch).length,old:Object.keys(frame.preconditions).length}));
 });
}
test('sin autoridad de lote no hay montaje',async()=>{
 await a.rejects(local({...options,phase:'receipt',prepareSeed:install}).run(),{code:'SV_OC_RECEIPT_CONFLICT'});
});
