'use strict';
// Separate compatibility checks only. Never use these results to approve current writers.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync}=require('node:child_process'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const cases=[
 {name:'receipt-map',commit:'57103b46ff5779740a5f590f0219ab20eea7459c',
  test:'test/purchase-v3-target-map-coupled.test.cjs',variable:'SV_PURCHASE_RULES_BASE',count:1},
 {name:'fiscal-vendors',commit:'b8a19f01b5f06f63a770b985e06ab6e9c6fb25b9',
  test:'test/sale-delete-fiscal-runtime-overlay.test.cjs',variable:'SV_FISCAL_EFFECTIVE_SOURCE_ROOT',count:9}
];
function check(c){
 const input=process.env[c.variable];
 assert.ok(input&&path.isAbsolute(input),c.variable+' requires an absolute local path');
 if(c.name==='receipt-map'){
  assert.equal(createHash('sha256').update(fs.readFileSync(input)).digest('hex'),
   '8c0b6b99c37e2cabec8f167b633c14c39b347a586234ff2049c9a9f1b1dc5276');
 }
 const git=(...args)=>execFileSync('git',args,{windowsHide:true});
 const original=git('show',c.commit+':'+c.test);
 assert.equal(original.toString(),fs.readFileSync(c.test,'utf8').replace(/\r\n/g,'\n'),'Test changed. Review both versions.');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sv-reference-'));
 try{
  const tar=path.join(dir,'reference.tar');
  const files=['cotizador','js/core','scripts/lib','test/helpers',c.test];
  if(c.name==='fiscal-vendors')files.push('index.html','js/app.v3.22.1.js','cloud-functions/emitir-factura/labor-bridge.cjs');
  git('-c','core.autocrlf=false','archive','--format=tar','--output='+tar,c.commit,'--',...files);
  execFileSync('tar',['-xf',tar,'-C',dir],{windowsHide:true});
  assert.deepEqual(fs.readFileSync(path.join(dir,c.test)),original);
  const env={};
  for(const key of ['PATH','SystemRoot','TEMP','TMP','TMPDIR','HOME','USERPROFILE',c.variable])
   if(process.env[key])env[key]=process.env[key];
  const output=execFileSync(process.execPath,['--test','--test-reporter=tap',c.test],
   {cwd:dir,env,windowsHide:true,encoding:'utf8'});
  for(const [label,value] of Object.entries({pass:c.count,fail:0,cancelled:0,skipped:0}))
   assert.ok(output.split(/\r?\n/).includes('# '+label+' '+value),c.name+' '+label);
  return {contract:c.name,commit:c.commit,test:c.test,pass:c.count,currentWriterApproved:false};
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
}
for(const entry of cases)console.log(JSON.stringify(check(entry)));
