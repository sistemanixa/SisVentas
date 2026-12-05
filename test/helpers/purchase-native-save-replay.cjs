'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {createHash}=require('node:crypto');
const Raw=require('./purchase-raw-loader.cjs');

const namespace='demo-ot-fields-ui';
const sourceFiles=[
 'test/purchase-v3-preparation-browser.native.cjs',
 'test/helpers/purchase-native-browser.cjs',
 'test/helpers/purchase-native-runtime.cjs',
 'js/modules/purchase-orders.js',
 'js/modules/exterior-preparation.js',
 'js/core/purchase-commercial.js',
 'js/core/operational-writes.js',
];
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const get=(root,key)=>structuredClone(key.split('/').filter(Boolean).reduce((entry,part)=>entry?.[part],root)??null);
const keyOk=value=>typeof value==='string'&&/^[-A-Za-z0-9_]{8,160}$/.test(value);

function validateFixture(capture){
 assert.equal(capture.fictitious,true);
 assert.equal(capture.namespace,namespace);
 const endpoint=new URL(capture.loopback);
 assert(endpoint.protocol==='http:'&&endpoint.hostname==='127.0.0.1'&&endpoint.port);
 assert.equal(capture.snapshot?.sisventas?.ventas?.sale?.id,'V-fixture');
 assert.equal(capture.snapshot?.sisventas?.listas_materiales?.list?.numero,'LM-10001');
 assert.equal(capture.snapshot?.sv_chat_roles?.fixture_admin?.rol,'admin');
 assert.equal(sha(JSON.stringify(capture.snapshot)),capture.snapshotSha256);
}

async function diagnose(capture,raw){
 validateFixture(capture);
 const saved=capture.snapshot,trace=[];
 const read=async key=>{trace.push({operation:'read',path:key});return get(saved,key);};
 const query=async (key,field,expected)=>{
  trace.push({operation:'query',path:key,field});
  const rows=get(saved,key),matches=Object.entries(rows||{}).filter(([,row])=>get(row,field)===expected);
  return matches.length?Object.fromEntries(matches):null;
 };
 const F=raw.require('./sale-financial-dependencies-model');
 const requests=Object.values(saved.sv_purchase_requests||{}).filter(request=>request?.kind==='apply-costs');
 assert(requests.every(request=>keyOk(request.operationId)&&request.actorUid==='fixture_admin'));
 const attempts=[];
 for(const request of requests){
  const id=request.operationId,approval=saved.sv_purchase_approvals?.[id];
  const listPath='sisventas/listas_materiales/'+request.input?.listKey;
  const first=trace.length;
  const evidence={operationId:id,requestKind:request.kind,approvalStatus:approval?.status??null,
   expectedHash:request.input?.expectedHash??null,actualHash:F.sourceDigest(get(saved,listPath))};
  // The issuer uses this exact timestamp, persisted even in a rejected approval.
  if(!Number.isSafeInteger(approval?.createdAt)||approval.createdAt<=0){
   attempts.push({...evidence,phase:'issuer-timestamp-unavailable',reads:[]});
   continue;
  }
  const protocol=await read('sv_purchase_protocol/config');
  const stamp=approval.createdAt,approvalSchema=protocol?.approvalSchema??1;
  let phase='authority';
  try{
   const authority=await raw.require('./purchase-commercial-authority').readAuthority({read,request});
   phase='planner';
   const result=await raw.require('./purchase-business-planner').plan({request:structuredClone(request),read,query,
    actor:request.actorUid,stamp});
   // Preserve the issuer's list reference check between the planner and materializer.
   phase='list-reference';
   for(const record of result.records)if(record.path.startsWith('sisventas/listas_materiales/')){
    await raw.require('./purchase-split-reference-guard').check({
     recordKey:record.path.split('/')[2],record:record.before,read,
    });
   }
   phase='materializer';
   const derived=await raw.require('./purchase-approval-materializer').prepare({
    operationId:id,actorUid:request.actorUid,authority,purpose:result.purpose,records:result.records,
    preconditions:result.preconditions||[],read,stamp,approvalSchema,
   });
   attempts.push({...evidence,phase:'offline-approved',records:result.records.map(record=>record.path),
    targets:derived.approval.targets.length,reads:trace.slice(first)});
  }catch(error){
   attempts.push({...evidence,phase,code:error.code??null,statusCode:error.statusCode??null,
    message:error.message,stack:error.stack,reads:trace.slice(first)});
  }
 }
 return {fictitious:true,sourceSha256:capture.sourceSha256,snapshotSha256:capture.snapshotSha256,
  attempts,rawModules:raw.report()};
}

async function captureAndDiagnose({native,raw,sourceRoot,rulesFile,sdk,stage}){
 const endpoint=new URL(native.base);
 assert(endpoint.protocol==='http:'&&endpoint.hostname==='127.0.0.1'&&endpoint.port);
 assert.equal(native.ns,namespace);
 const snapshot=await native.get();
 const sourceHashes=Object.fromEntries(sourceFiles.map(file=>[file,sha(fs.readFileSync(path.join(sourceRoot,file)))]));
 const rawModules=raw.report();
 const capture={fictitious:true,namespace:native.ns,loopback:native.base,stage,
  rulesSha256:sha(fs.readFileSync(rulesFile)),sourceHashes,rawModules,
  sourceSha256:sha(JSON.stringify({sourceHashes,rawModules})),snapshotSha256:sha(JSON.stringify(snapshot)),snapshot,sdk};
 validateFixture(capture);
 const output=fs.mkdtempSync(path.join(os.tmpdir(),'purchase-fixture-apply-costs-'));
 const captureFile=path.join(output,'capture.fictitious.json'),diagnosticFile=path.join(output,'replay.fictitious.json');
 fs.writeFileSync(captureFile,JSON.stringify(capture,null,2));
 let report;
 try{report=await diagnose(capture,raw);}
 catch(error){report={fictitious:true,attempts:[{phase:'offline-setup',code:error.code??null,message:error.message,stack:error.stack}]};}
 fs.writeFileSync(diagnosticFile,JSON.stringify(report,null,2));
 return {captureFile,diagnosticFile,sourceSha256:capture.sourceSha256,
  attempts:report.attempts.map(({phase,code,statusCode,expectedHash,actualHash})=>({phase,code,statusCode,hashMatches:expectedHash===actualHash}))};
}

if(require.main===module){
 (async()=>{
  const capture=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
  const raw=Raw.create(process.env.SV_PURCHASE_BACKEND_ROOT);
  // A standalone replay must use the same inputs and every loaded byte from the original attempt.
  for(const entry of capture.rawModules)assert.equal(sha(fs.readFileSync(path.join(raw.root,entry.file))),entry.sha256);
  process.stdout.write(JSON.stringify(await diagnose(capture,raw),null,2)+'\n');
 })().catch(error=>{console.error(error.code||error.name);process.exitCode=1;});
}
module.exports={captureAndDiagnose,diagnose};
