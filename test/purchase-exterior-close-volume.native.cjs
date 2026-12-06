'use strict';
// Run under the coordinated host QA mutex. One emulator compiles the exact
// pinned Rules; each volume fixture owns a fresh namespace seed and SDK app.
const {before,after,test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const H=require('./helpers/purchase-native-runtime.cjs'),body=require('./helpers/purchase-exterior-volume-body.cjs');
const runtime=H.prerequisites(),expected=process.env.SV_PURCHASE_RULES_SHA256,sourceRoot=path.resolve(__dirname,'..');
if(!/^[a-f0-9]{64}$/.test(expected||''))runtime.missing.push('SV_PURCHASE_RULES_SHA256 required');
const sha=()=>crypto.createHash('sha256').update(fs.readFileSync(runtime.rulesBase)).digest('hex');
let native,start,bodyMs;
before(async()=>{if(runtime.missing.length)return;assert.equal(sha(),expected);start=performance.now();native=await H.openEmulator({runtime});assert.equal(sha(),expected);console.log(JSON.stringify({phase:'volume-setup',rulesSHA256:sha(),rulesBytes:fs.statSync(runtime.rulesBase).size,rulesCompileMs:native.rulesCompileMs,offlineSetupMs:performance.now()-start}));},{timeout:130000});
after(async()=>{if(runtime.missing.length)return;try{await native?.close();}finally{assert.equal(sha(),expected);console.log(JSON.stringify({phase:'volume-closed',rulesSHA256:sha(),totalMs:performance.now()-start,businessMs:bodyMs}));}},{timeout:30000});
function bounded(promise,ms){let timer;return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Object.assign(new Error('SDK timeout is NOT a denial'),{code:'TEST_SDK_TIMEOUT'})),ms);})]).finally(()=>clearTimeout(timer));}
test('61 SKU commits and projects through SDK; exactly 6145 targets deny atomically',{timeout:180000,skip:runtime.missing.length?runtime.missing.join('; '):false},async()=>{
 const started=performance.now();try{const report=await body({sourceRoot,native,runtime,update:(send,{stage})=>bounded(send(),stage==='commit'?60000:30000)});assert.equal(report.length,2);console.log(JSON.stringify({phase:'volume-business',report}));}finally{bodyMs=performance.now()-started;}
});
