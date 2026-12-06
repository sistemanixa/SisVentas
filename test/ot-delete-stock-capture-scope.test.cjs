'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const Module=require('node:module'),path=require('node:path');let missing;try{Module.createRequire(process.env.SV_FIREBASE_ADMIN_TEST_PACKAGE||path.resolve(__dirname,'../cotizador/package.json')).resolve('@firebase/database-compat');}catch{missing=true;}
if(missing){test('capture scope requires installed SDK tree model',{skip:'Install cotizador dependencies or set SV_FIREBASE_ADMIN_TEST_PACKAGE'},()=>{});}else{
const {fixture,physicalFixture,req,G,apply}=require('./helpers/ot-delete-stock-native-capture.cjs');
const references=()=>({cohort:req('./ot-delete-operational-contract').COHORT_PATH,stock:req('./ot-delete-stock-readiness').PATH});
const stockUpdates=f=>f.backend.transportStats.sdkUpdates;
function assertStopped(f,before){
 assert.equal(stockUpdates(f),0);
 assert.equal(f.backend.transportStats.businessCommits,0);
 assert.equal(f.nativeClaims.length,0);
 assert.equal(f.backend.get('sv_labor_guard'),null);
 assert.deepEqual(f.backend.get('sisventas'),before);
}
function replaceForwardedProof(f,replacement){
 const run=f.guard.run;
 let hit=0;
 f.guard.run=function(actor,work){
  if(actor.operation==='ot-delete'&&actor.otDeleteOperationalProof){
   hit++;assert.notEqual(actor.otDeleteOperationalProof,replacement);
   return run.call(this,{...actor,otDeleteOperationalProof:replacement},work);
  }
  return run.call(this,actor,work);
 };
 return ()=>hit;
}
test('cohort pins match and the original capture pair permits a single fictitious update',async()=>{
 const f=await physicalFixture({installed:2,returned:1});
 const pair=await f.readiness.capturePair();
 const stock=await f.readiness.assertCurrent(pair.stockProof);
 assert.equal(pair.operationalProof.cohortSha256,stock.writerCohortSha256);
 assert.equal(stock.writerCohortSha256,G.digest(f.backend.get(references().cohort)));
 await f.send(f.body);
 assert.equal(stockUpdates(f),1);
});
test('swapping a genuine operational proof from a different runtime instance is rejected',async()=>{
 const f=await physicalFixture({installed:2,returned:1}),other=await fixture();
 const before=structuredClone(f.backend.get('sisventas'));
 const pair=await other.readiness.capturePair();
 const reached=replaceForwardedProof(f,pair.operationalProof);
 await assert.rejects(f.send(f.body));
 assert.equal(reached(),1);
 assertStopped(f,before);
});
test('swapping a genuine proof from a separate capture in the same instance is rejected',async()=>{
 const f=await physicalFixture({installed:2,returned:1});
 const before=structuredClone(f.backend.get('sisventas'));
 const earlier=await f.readiness.capturePair();
 const reached=replaceForwardedProof(f,earlier.operationalProof);
 const result=await f.send(f.body).then(()=>({accepted:true}),error=>({accepted:false,code:error.code}));
 assert.equal(reached(),1);
 assert.equal(result.accepted,false,JSON.stringify({case:'mixed capture in same instance',sdkUpdates:stockUpdates(f),businessCommits:f.backend.transportStats.businessCommits}));
 assertStopped(f,before);
});
for(const change of ['revoke-role','signed-cohort-replacement'])test('final claims reject '+change+' after operational preparation',async()=>{
 const f=await physicalFixture({installed:2,returned:1});
 const before=structuredClone(f.backend.get('sisventas'));
 const real=f.store.otDeleteOperationalReadiness;
 let afterPrepare=0;
 f.store.otDeleteOperationalReadiness={...real,async commitClaims(args){
  const claims=await real.commitClaims(args);
  assert.equal(claims.svOTDeleteOperationalVersion,1);
  afterPrepare++;
  if(change==='revoke-role')apply(f.backend.state,{'sv_permisos/admin/acciones/ot/eliminar':false});
  else{
   const src=structuredClone(f.backend.get(references().cohort));
   delete src.signature;
   src.configurationSha256=G.digest('cohort ficticia revisada');
   const updated={...src,signature:crypto.sign(null,Buffer.from(G.canonical(src)),f.privateKey).toString('base64url')};
   apply(f.backend.state,{[references().cohort]:updated});
  }
  return claims;
 }};
 await assert.rejects(f.send(f.body));
 assert.equal(afterPrepare,1,'reach a complete operational proof immediately ahead of final stock claims');
 assertStopped(f,before);
});
test('same-instance proof swap after operational claims is rejected before stock claims',async()=>{const f=await physicalFixture({installed:2,returned:1}),before=structuredClone(f.backend.get('sisventas')),earlier=await f.readiness.capturePair(),real=f.store.otDeleteOperationalReadiness;let hit=0;f.store.otDeleteOperationalReadiness={...real,async commitClaims(args){const result=await real.commitClaims(args);args.actor.otDeleteOperationalProof=earlier.operationalProof;hit++;return result;}};await assert.rejects(f.send(f.body));assert.equal(hit,1);assertStopped(f,before);});

}
