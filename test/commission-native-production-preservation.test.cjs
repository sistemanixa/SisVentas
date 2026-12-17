'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'../cotizador');
const native={};
native['ot-delete-command.js']='db5a57113bdd8b679e7f78ea436938d1bd6d5ef310573c3f9f9de9ba8c2decff';
native['ot-delete-http-adapter.js']='06b25cb17294629b25c4f01433888b80923a9fd927abbce2b3b0f2ab4e7f8969';
native['ot-delete-policy.js']='57f6ad50230371c28396209996ad3053044ac1e3e000817a4cf94527dd6ad848';
native['ot-delete-operational-runtime.js']='103f938f1bb94c998277d418ec0d744fa2f7097373cd97a4b76a85ff0893b23b';
native['office-stock.js']='ec94803f75ea15249acbe75ff9144fb90526c1e70e028a15023a74ff36cc1429';
native['office-stock-policy.js']='c6c125eae757f7aed9da74f80911bcaa253c671bd473637d9854c993791050e0';
native['office-stock-model.js']='13e9d1af210c2dc9eedc21e56a67dc2651dd29cc5dbeb35b1ec23ab35526e137';
native['office-stock-money.js']='0b4e003af1bf678c0be4f4e4770fdeb1b2c25cd62df0d68e0b0fce3f606c4fa5';
native['ot-delete-authority.js']='7de42dae8a3b4bbea99616e68e607b2ec9a9078ca445f95deb66f8cc65df10a2';
// Explicit reviewed Accounts-v2 extension; native signed v1 remains exercised in client-account-ot-native.
native['ot-delete-operational-contract.js']='2a9242d7c3cfc3340f6b64a58428ce7598f67d4583cfc8795e286854b1c3c33e';
native['ot-delete-linked-plan.js']='cfe28131388669273f2a42fd12080cf06dc670fb02f38fbb537b916a0527ef16';
// Five exact reviewed source blocks add signed Accounts-v2 support. Reversing only
// those blocks must reconstruct the original native contract hash below. Any other
// change still fails; the final four-file image derivation is tested separately.
const schema2Edits=[
  {
    "before": "const markerFields=['schema','capability','activationId','sourceSha256','rulesSha256','artifactSha256','manifestSha256','writerCohortSha256','pinsSha256','issuedAt'];",
    "after": "const accountPinFields=pinFields.concat(['accountsGeneration','accountsConfigSha256','minimumAccountsRevision']);\nconst markerFields=['schema','capability','activationId','sourceSha256','rulesSha256','artifactSha256','manifestSha256','writerCohortSha256','pinsSha256','issuedAt'];"
  },
  {
    "before": "function validPins(p){return exact(p,pinFields)&&p.schema===1&&text(p.activationId)&&['sourceSha256','rulesSha256','artifactSha256','manifestSha256','writerCohortSha256'].every(k=>hash(p[k]))&&text(p.operationalGeneration)&&text(p.pagesGeneration)&&Number.isSafeInteger(p.minimumPagesRevision)&&p.minimumPagesRevision>=1&&(p.recordListConfigSha256===null||hash(p.recordListConfigSha256));}\nfunction runtimeReady(r){return r?.coordinated===true&&r.readOnly===false&&r.commercialPages===true&&r.operationalSummaries===true&&r.clientHistory===false&&r.clientAccounts===false;}\nfunction reservedClaims(incoming={}){return{...Object.fromEntries(Object.keys(incoming||{}).filter(k=>k.startsWith(PREFIX)).map(k=>[k,null])),[PREFIX+'Version']:0};}",
    "after": "function validPins(p){return (p?.schema===1&&exact(p,pinFields)||p?.schema===2&&exact(p,accountPinFields)&&text(p.accountsGeneration)&&hash(p.accountsConfigSha256)&&Number.isSafeInteger(p.minimumAccountsRevision)&&p.minimumAccountsRevision>=1)&&text(p.activationId)&&['sourceSha256','rulesSha256','artifactSha256','manifestSha256','writerCohortSha256'].every(k=>hash(p[k]))&&text(p.operationalGeneration)&&text(p.pagesGeneration)&&Number.isSafeInteger(p.minimumPagesRevision)&&p.minimumPagesRevision>=1&&(p.recordListConfigSha256===null||hash(p.recordListConfigSha256));}\nfunction runtimeReady(r,pins){return r?.coordinated===true&&r.readOnly===false&&r.commercialPages===true&&r.operationalSummaries===true&&r.clientHistory===false&&r.clientAccounts===(pins?.schema===2);}\nfunction reservedClaims(incoming={}){return{...Object.fromEntries(Object.keys(incoming||{}).filter(k=>k.startsWith(PREFIX)).map(k=>[k,null])),[PREFIX+'Version']:0};}"
  },
  {
    "before": "  if(!key||!expected||operation!=='otDelete'||typeof read!=='function'||typeof exists!=='function'||!runtimeReady(runtime))return null;\n  try{const runtimeHash=digest(runtime),at=now(),marker=structuredClone(await read(PATH)),cohort=structuredClone(await read(COHORT_PATH));if(!Number.isSafeInteger(at)||!signed(marker,markerFields)||marker.schema!==1||marker.capability!=='ot-delete-operational-v1'||marker.pinsSha256!==digest(expected)||!Number.isSafeInteger(marker.issuedAt)||marker.issuedAt<0||marker.issuedAt>at||!['activationId','sourceSha256','rulesSha256','artifactSha256','manifestSha256','writerCohortSha256'].every(k=>marker[k]===expected[k])||digest(cohort)!==expected.writerCohortSha256||!cohortValid(cohort,at)||cohort.observedAt>marker.issuedAt)return null;\n   const paths=['sv_labor_config','sv_operational_read_config','sv_commercial_pages_config','sv_commercial_pages/v1/coverage','sv_record_list_config'],values=structuredClone(await Promise.all(paths.map(p=>read(p)))),[labor,operational,pages,coverage,recordList]=values;",
    "after": "  if(!key||!expected||operation!=='otDelete'||typeof read!=='function'||typeof exists!=='function'||!runtimeReady(runtime,expected))return null;\n  try{const runtimeHash=digest(runtime),at=now(),marker=structuredClone(await read(PATH)),cohort=structuredClone(await read(COHORT_PATH));if(!Number.isSafeInteger(at)||!signed(marker,markerFields)||marker.schema!==expected.schema||marker.capability!==(expected.schema===2?'ot-delete-operational-accounts-v2':'ot-delete-operational-v1')||marker.pinsSha256!==digest(expected)||!Number.isSafeInteger(marker.issuedAt)||marker.issuedAt<0||marker.issuedAt>at||!['activationId','sourceSha256','rulesSha256','artifactSha256','manifestSha256','writerCohortSha256'].every(k=>marker[k]===expected[k])||digest(cohort)!==expected.writerCohortSha256||!cohortValid(cohort,at)||cohort.observedAt>marker.issuedAt)return null;\n   const paths=['sv_labor_config','sv_operational_read_config','sv_commercial_pages_config','sv_commercial_pages/v1/coverage','sv_record_list_config'],values=structuredClone(await Promise.all(paths.map(p=>read(p)))),[labor,operational,pages,coverage,recordList]=values;"
  },
  {
    "before": "   for(const p of ABSENT)if(await exists(p)!==false)return null;\n   const after=await Promise.all(paths.map(p=>read(p)));if(digest(after)!==digest(values)||digest(await read(PATH))!==digest(marker)||digest(await read(COHORT_PATH))!==digest(cohort)||digest(runtime)!==runtimeHash||!runtimeReady(runtime))return null;for(const p of ABSENT)if(await exists(p)!==false)return null;\n   const proof=Object.freeze({schema:1,operation:'otDelete',activationId:expected.activationId,pinsSha256:digest(expected),markerSha256:digest(marker),cohortSha256:digest(cohort),rulesSha256:expected.rulesSha256,artifactSha256:expected.artifactSha256,sourceSha256:expected.sourceSha256,manifestSha256:expected.manifestSha256,operationalGeneration:expected.operationalGeneration,pagesGeneration:expected.pagesGeneration,verificationKind:'signed-ot-operational-cut-v1'});issued.add(proof);return proof;",
    "after": "   for(const p of ABSENT.filter(p=>expected.schema!==2||!p.startsWith('sv_client_accounts')))if(await exists(p)!==false)return null;\n   const accountState=expected.schema===2?await require('./client-account-operational-state').verify({read,pins:expected,pages:coverage,commercialConfig:pages}):null;\n   const after=await Promise.all(paths.map(p=>read(p)));if(digest(after)!==digest(values)||digest(await read(PATH))!==digest(marker)||digest(await read(COHORT_PATH))!==digest(cohort)||digest(runtime)!==runtimeHash||!runtimeReady(runtime,expected))return null;for(const p of ABSENT.filter(p=>expected.schema!==2||!p.startsWith('sv_client_accounts')))if(await exists(p)!==false)return null;\n   if(expected.schema===2&&digest(await require('./client-account-operational-state').verify({read,pins:expected,pages:after[3],commercialConfig:after[2]}))!==digest(accountState))return null;\n   const proof=Object.freeze({schema:1,operation:'otDelete',activationId:expected.activationId,pinsSha256:digest(expected),markerSha256:digest(marker),cohortSha256:digest(cohort),rulesSha256:expected.rulesSha256,artifactSha256:expected.artifactSha256,sourceSha256:expected.sourceSha256,manifestSha256:expected.manifestSha256,operationalGeneration:expected.operationalGeneration,pagesGeneration:expected.pagesGeneration,verificationKind:'signed-ot-operational-cut-v1'});issued.add(proof);return proof;"
  },
  {
    "before": "  if(runtime.dashboardActivity===true)await require('./dashboard-commercial-activity-proposal').augment({patch:expected,raw,get,beforeCommit:fn=>checks.push(fn)});else if(await existsFresh('sv_dashboard_commercial_activity_proposal')!==false)throw fail();",
    "after": "  if(runtime.clientAccounts===true)await require('./client-account-projections').augment({patch:expected,raw,get});\n  if(runtime.dashboardActivity===true)await require('./dashboard-commercial-activity-proposal').augment({patch:expected,raw,get,beforeCommit:fn=>checks.push(fn)});else if(await existsFresh('sv_dashboard_commercial_activity_proposal')!==false)throw fail();"
  }
];
function originalNativeContract(source){for(const edit of schema2Edits){assert.equal(source.split(edit.after).length,2,'Reviewed schema2 block must occur exactly once');source=source.replace(edit.after,edit.before);}return source;}
// Published v3.21.12 changed only live-list pagination and direct inactive count-to-zero.
// Reverse these two exact reviewed blocks; the original native hash below stays unchanged.
const stock12=require('./helpers/reviewed-stock-v32112-blocks.json');
// 54977695 changes the list, detail and DTO selection. Reconstruct cffdc959
// before applying the two historical Stock12 checks, preserving their exact pins.
const stockV4=require('./helpers/reviewed-stock-v4-reader.json');
function beforeV4Reader(source){
 assert.equal(stockV4.pairs.length,7);
 for(const {before,after} of stockV4.pairs){
  assert.equal(source.split(after).length,2,'Reviewed Office v4 reader block must occur exactly once');
  source=source.replace(after,()=>before);
 }
 assert.equal(crypto.createHash('sha256').update(source).digest('hex'),stock12.sourceSha256,'Stock12 reconstruction');
 return source;
}
// 35e171 changes the counter and Office serialization. Reconstruct the
// reviewed e99f10c7 input before testing the reader and native Stock12 pins.
const stockCount=require('./helpers/reviewed-stock-v4-count.json');
function beforeCount(file,source){
 const review=stockCount[file];
 assert.equal(review.pairs.length,2);
 for(const {after,before} of review.pairs){
  assert.equal(source.split(after).length,2,'Reviewed Office count block must occur exactly once: '+file);
  source=source.replace(after,()=>before);
 }
 return source;
}
function originalNativeStock(source){
 source=beforeCount('office-stock.js',source);
 return readerToNative(source);
}
function readerToNative(source){
 source=beforeV4Reader(source);
 for(const edit of stock12.pairs){assert.equal(source.split(edit.after).length,2,'Reviewed Stock12 block must occur exactly once');source=source.replace(edit.after,()=>edit.before);}
 assert.equal(crypto.createHash('sha256').update(source).digest('hex'),native['office-stock.js'],'Any change outside the two reviewed Stock12 blocks must fail');
 return source;
}

// Reverse only reviewed OT stock changes from ef1c0345 before earlier extensions.
const otStockEdits = require('./helpers/reviewed-ot-delete-stock-blocks.json');
function originalNativeSource(file,source){
 if(file==='office-stock-model.js')source=beforeCount(file,source);
 for(const {before,after} of otStockEdits[file] || []){
  assert.equal(source.split(after).length,2,'Reviewed OT stock block must occur exactly once: '+file);
  source=source.replace(after,()=>before);
 }
 if(['ot-delete-command.js','ot-delete-operational-contract.js'].includes(file)){
  for(const edit of require('./helpers/reviewed-ot-delete-read-waves.json')[file]){
   assert.equal(source.split(edit.after).length,2,'Reviewed OT read scheduling block must occur exactly once');
   source=source.replace(edit.after,()=>edit.before);
  }
 }
 if(file==='ot-delete-operational-contract.js')source=originalNativeContract(source);
 if(file==='office-stock.js')source=originalNativeStock(source);
 const actual=crypto.createHash('sha256').update(source).digest('hex');
 assert.equal(actual,native[file],file);
}
const projectedReview=require('./helpers/reviewed-stock-v4-projection.json');
function reverseProjection(file,source){
 const review=projectedReview[file];
 assert.equal(review.pairs.length,file==='office-stock.js'?7:1);
 for(const {before,after} of review.pairs){
  assert.equal(source.split(after).length,2,'Reviewed projection block must occur exactly once: '+file);
  source=source.replace(after,()=>before);
 }
 return source;
}

const precision=require('./helpers/reviewed-stock-v4-precision.json');
const serverModel='cotizador/office-stock-model.js';
const precisionHash=s=>crypto.createHash('sha256').update(s).digest('hex');
function reversePrecision(file,source){
 const final=precisionHash(source);
 assert.equal(precision.pairs.length,2);
 for(const {before,after} of precision.pairs){
  assert.equal(source.split(after).length,2,'Reviewed precision block must occur exactly once');
  source=source.replace(after,()=>before);
 }
 assert.equal(final,precision[file].final,file);
 assert.equal(precisionHash(source),precision[file].prior,file);
 return source;
}
for(const file of [serverModel,'js/core/office-stock-adjustment.js']){
 test('Stock12 exact precision layer '+file,()=>{
  const source=fs.readFileSync(path.join(root,'..',file),'utf8').replace(/\r\n/g,'\n');
  const prior=reversePrecision(file,source);
  if(file===serverModel)assert.equal(precisionHash(prior),stockCount['office-stock-model.js'].sha256);
  for(const {after} of precision.pairs)for(const change of ['',after+after,after.slice(1)])
   assert.throws(()=>reversePrecision(file,source.replace(after,()=>change)),/Reviewed precision block/);
  assert.throws(()=>reversePrecision(file,source+'// extra'),assert.AssertionError);
 });
}
function readNativeSource(file){
 if(file==='office-stock-model.js')return reversePrecision(serverModel,readProjectedSource(file));
 const source=readProjectedSource(file);
 if(!Object.hasOwn(projectedReview,file))return source;
 assert.equal(crypto.createHash('sha256').update(source).digest('hex'),projectedReview[file].sha256,file);
 return reverseProjection(file,source);
}
// Revert only the exact V4 lookup, batching and role changes before testing the original chain.
function beforeOfficeQueries(source){
 const lines=source.split('\n');
 for(const {at,before,after} of require('./helpers/office-stock-3363fc20-to-307a9638.json')){
  assert.deepEqual(lines.slice(at,at+after.length),after,'Office query block');
  lines.splice(at,after.length,...before);
 }
 return lines.join('\n');
}
test('Office query changes must match every line of the V4 extension',()=>{
 const source=fs.readFileSync(path.join(root,'office-stock.js'),'utf8').replace(/\r\n/g,'\n');
 for(const {at} of require('./helpers/office-stock-3363fc20-to-307a9638.json')){
  const lines=source.split('\n');lines[at]+=' ';
  assert.throws(()=>beforeOfficeQueries(lines.join('\n')),/Office query block/);
 }
});
function readProjectedSource(file){
 if(file==='office-stock.js')return beforeOfficeQueries(fs.readFileSync(path.join(root,file),'utf8').replace(/\r\n/g,'\n'));
 return fs.readFileSync(path.join(root,file),'utf8').replace(/\r\n/g,'\n');
}

test('native Stock and OT prerequisites preserve original hashes outside exact reviewed extensions',()=>{
 for(const file of Object.keys(native))originalNativeSource(file,readNativeSource(file));
});
for(const [file,edits] of Object.entries(otStockEdits)){
 test('native OT stock review rejects changes outside reviewed blocks: '+file,()=>{
  const source=readNativeSource(file);
  assert.throws(()=>originalNativeSource(file,source+'\n// Unreviewed native change'),error=>error.code==='ERR_ASSERTION'&&error.expected===native[file]);
 });
 test('native OT stock review rejects changes within a reviewed block: '+file,()=>{
  const source=readNativeSource(file),{after}=edits[0];
  const altered=source.replace(after,()=>after.replace('\n','\n// Unreviewed stock change\n'));
  assert.notEqual(altered,source);
  assert.throws(()=>originalNativeSource(file,altered),/Reviewed OT stock block must occur exactly once/);
 });
}
test('native Stock and OT-delete prerequisites are copied in standalone image',()=>{const docker=fs.readFileSync(path.join(root,'Dockerfile'),'utf8');for(const file of Object.keys(native))assert.ok(docker.split(/\r?\n/).some(line=>line.startsWith('COPY ')&&line.split(/\s+/).includes(file)),file);});
test('commission integration preserves native Stock and OT-delete guarded commit hooks',()=>{const store=fs.readFileSync(path.join(root,'labor-rtdb-store.js'),'utf8'),entry=fs.readFileSync(path.join(root,'index.js'),'utf8');for(const marker of ["require('./office-stock-policy').validate(actor,lease,patch)","require('./office-stock-policy').token(actor,lease)","require('./ot-delete-operational-contract').reservedClaims(actor?.claims)",'api.otDeleteOperationalReadiness.commitClaims'])assert.ok(store.includes(marker),marker);for(const marker of ["require('./ot-delete-authority').createOTDeleteAuthority","require('./office-stock').create"] )assert.ok(entry.includes(marker),marker);});
test('entire standalone local require closure resolves without replacing native hooks',()=>{const pending=['index.js'],seen=new Set();while(pending.length){const file=pending.pop();if(seen.has(file))continue;seen.add(file);const source=fs.readFileSync(path.join(root,file),'utf8');for(const match of source.matchAll(/require\(['"](\.[^'"]+)['"]\)/g)){const absolute=require.resolve(path.resolve(root,path.dirname(file),match[1]));assert.ok(absolute.startsWith(root+path.sep),match[1]);pending.push(path.relative(root,absolute));}}assert.ok(seen.size>140);});

test('standalone runtime installs native OT-delete readiness and preserves production flag contract',()=>{const {createLaborRuntime}=require('../cotizador/labor-runtime');const runtime=createLaborRuntime({db:{ref(){throw Error('No test database reads expected');}},databaseURL:'https://fixture.invalid',accessToken:async()=>{throw Error('No credentials permitted');},enabled:true,readOnly:false,operationalSummaries:true,commercialPages:true,deleteEnvironment:{}});assert.equal(typeof runtime.store.otDeleteOperationalReadiness.commitClaims,'function');assert.equal(runtime.store.otDeleteOperationalReadiness.configured,false);});
test('prepared opt-in writers coexist with native runtime without enabling them by default',()=>{const {createLaborRuntime}=require('../cotizador/labor-runtime');const opts={db:{ref(){throw Error('No database reads expected');}},databaseURL:'https://fixture.invalid',accessToken:async()=>{throw Error('No credentials permitted');},enabled:true,readOnly:false,operationalSummaries:true,commercialPages:true,deleteEnvironment:{},dashboardBudgets:false,dashboardActivity:false,dashboardPolicyRenewal:false,clientAccounts:false,clientHistory:false,saleFinancialDependencies:false};const runtime=createLaborRuntime(opts);assert.equal(runtime.guard.saleFinancialDependencies,false);assert.equal(runtime.guard.clientAccounts,false);assert.equal(runtime.guard.clientHistory,false);assert.equal(runtime.capabilities().coordinated,true);assert.equal(runtime.capabilities().commercialPages,true);assert.equal(runtime.capabilities().clientHistory,false);assert.equal(typeof runtime.store.otDeleteOperationalReadiness.commitClaims,'function');const prepared=createLaborRuntime({...opts,saleFinancialDependencies:true,clientAccounts:true,clientHistory:true});assert.equal(prepared.guard.saleFinancialDependencies,true);assert.equal(prepared.guard.clientAccounts,true);assert.equal(prepared.guard.clientHistory,true);});
test('optional native OT operational hook preserves prepared guard features',()=>{const {createLaborGuard}=require('../cotizador/labor-guard');const plain=createLaborGuard({store:{}}),native=createLaborGuard({store:{},otDeleteOperational:true,commercialPages:true,clientAccounts:true,clientHistory:true,saleFinancialDependencies:true});assert.equal(plain.affects('sisventas/ordenes_trabajo/fixture'),false);assert.equal(native.affects('sisventas/ordenes_trabajo/fixture'),true);assert.equal(native.clientHistory,true);assert.equal(native.saleFinancialDependencies,true);assert.throws(()=>createLaborGuard({store:{},otDeleteOperational:'true'}));});
for(const mutate of [source=>source.replace('const pageSize=100','const pageSize=101'),source=>source+'\n// Unknown alteration',source=>source.replace('async function history(','async function unreviewedHistory(')])test('native Stock12 review rejects unknown change '+String(mutate),()=>{const source=readNativeSource('office-stock.js');assert.throws(()=>originalNativeStock(mutate(source)));});

test('Office v4 reader matches the reviewed standalone input and helper',()=>{
 const digest=file=>crypto.createHash('sha256').update(readNativeSource(file)).digest('hex');
 assert.equal(crypto.createHash('sha256').update(beforeCount('office-stock.js',readNativeSource('office-stock.js'))).digest('hex'),'bb771c05aaf136f7b54be6cf6000e6860a940158e47381d6dc915c2fedb46cc1');
 assert.equal(digest('office-stock-read-model.js'),'0dc6317ff417f3302bbda38921dd9820f13227c96a5d566af4fff3d574f13938');
});
test('each reviewed Office v4 reader edit rejects removal, mutation and duplication',()=>{
 const source=beforeCount('office-stock.js',readNativeSource('office-stock.js'));
 for(const {after} of stockV4.pairs){
  for(const altered of ['',after.slice(1),after+after]){
   const candidate=source.replace(after,()=>altered);
   assert.notEqual(candidate,source);
   assert.throws(()=>readerToNative(candidate),/Reviewed Office v4 reader block must occur exactly once/);
  }
 }
});
test('an unrelated change cannot pass the intermediate Stock12 hash',()=>{
 assert.throws(()=>originalNativeStock(readNativeSource('office-stock.js')+'// extra'),/Stock12 reconstruction/);
});

for(const file of ['office-stock.js','office-stock-model.js']){
 test('reviewed count changes preserve original chain: '+file,()=>{
  const source=readNativeSource(file);
  assert.equal(crypto.createHash('sha256').update(source).digest('hex'),stockCount[file].sha256);
  originalNativeSource(file,source);
  for(const {after} of stockCount[file].pairs){
   for(const change of ['',after.slice(1),after+after]){
    const candidate=source.replace(after,()=>change);
    assert.notEqual(candidate,source);
    assert.throws(()=>originalNativeSource(file,candidate),/Reviewed Office count block must occur exactly once/);
   }
  }
  assert.throws(()=>originalNativeSource(file,source+'// extra'),file==='office-stock.js'?/Stock12 reconstruction/:/office-stock-model/);
 });
}

for(const file of ['office-stock.js','office-stock-read-model.js']){
 test('projected stock reconstructs the reviewed count and rejects altered blocks: '+file,()=>{
  const source=readProjectedSource(file),prior=readNativeSource(file);
  const digest=text=>crypto.createHash('sha256').update(text).digest('hex');
  const pin=file==='office-stock.js'?stockCount[file].sha256:'0dc6317ff417f3302bbda38921dd9820f13227c96a5d566af4fff3d574f13938';
  assert.equal(digest(prior),pin);
  for(const {after} of projectedReview[file].pairs){
   for(const change of ['',after.slice(1),after+after]){
    assert.throws(()=>reverseProjection(file,source.replace(after,()=>change)),/Reviewed projection block/);
   }
  }
  assert.notEqual(digest(reverseProjection(file,source+'// extra')),pin);
 });
}
