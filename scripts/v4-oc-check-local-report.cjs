'use strict';
// Verify an existing local run. Never open a database or infer deployment.
const assert=require('node:assert/strict');
const fs=require('node:fs');
function checkRow(row,linked,mode){
 if(mode==='positive'){
  assert.equal(row.status,'ACK');
  assert.equal(row.verified,linked?90:73);
  assert.deepEqual(row.diff,[]);
  assert.equal(row.tree,true);
 }else{
  assert.equal(row.status,'PERMISSION_DENIED');
  assert.equal(row.unchanged,true);
 }
}
function verify(report,source,replayReport){
 const candidate=require('./v4-oc-local-guards.cjs').candidate(source);
 assert.equal(report.source,require('node:crypto').createHash('sha256').update(candidate).digest('hex'));
 assert.equal(report.bytes,candidate.length);
 assert.equal(report.full,true);
 assert.equal(report.closed,true);
 assert.equal(report.tests.length,6);
 for(const linked of [true,false]){
  for(const mode of ['positive','inactive','obsolete-stock']){
   const rows=report.tests.filter(x=>x.linked===linked&&x.mode===mode);
   assert.equal(rows.length,1);
   const [row]=rows;
   checkRow(row,linked,mode);
  }
 }
 if(replayReport){
  for(const key of ['source','bytes','full','closed'])assert.equal(replayReport[key],report[key]);
  const rows=replayReport.tests;
  assert.equal(rows.length,7);
  let i=0;
  for(const linked of [true,false]){
   const modes=linked?['stale-sale','positive','identical','altered']:['positive','identical','altered'];
   for(const mode of modes){
    const row=rows[i++];
    assert.equal(row.linked,linked);
    assert.equal(row.mode,mode);
    assert.ok(Number.isFinite(row.remaining)&&row.remaining>row.ms&&row.ms>=0);
    checkRow(row,linked,mode);
   }
  }
 }
 return true;
}
module.exports={verify};
if(require.main===module){
 const [, ,report,source,replay]=process.argv;
 verify(JSON.parse(fs.readFileSync(report,'utf8')),fs.readFileSync(source),replay&&JSON.parse(fs.readFileSync(replay,'utf8')));
 console.log(replay?'Verified admission and replay reports':'Verified the six recorded emulator cases');
}
