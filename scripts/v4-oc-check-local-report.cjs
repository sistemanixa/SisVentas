'use strict';
// Verify an existing local run. Never open a database or infer deployment.
const assert=require('node:assert/strict');
const fs=require('node:fs');
function verify(report,source){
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
 }
 return true;
}
module.exports={verify};
if(require.main===module){
 const [, ,report,source]=process.argv;
 verify(JSON.parse(fs.readFileSync(report,'utf8')),fs.readFileSync(source));
 console.log('Verified the six recorded emulator cases');
}
