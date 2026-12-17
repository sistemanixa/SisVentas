'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs');
const {build}=require('../scripts/v4-coverage/ot-compose-lab.cjs');
test('Composición OT rechaza entradas sin huella aprobada',()=>{
 a.throws(()=>build(Buffer.from('{}'),Buffer.from('{}'),Buffer.from('{}')),a.AssertionError);
});
const files=['SV_OT_COMMON','SV_OT_STRICT','SV_OT_FULL'].map(k=>process.env[k]);
test('Regeneración OT e integral exacta', {skip:files.every(x=>!x)},()=>{
 const inputs=files.map(f=>fs.readFileSync(f));
 const first=build(...inputs),second=build(...inputs);
 a.ok(first.out.equals(second.out));a.equal(first.report.margin,40563);
 const [,,full]=inputs.map(b=>JSON.parse(b)),candidate=JSON.parse(first.out);
 function verify(src,dst){
  for(const [k,v] of Object.entries(src)){
   if(k==='.read'||k==='.indexOn')a.deepEqual(dst[k],v);
   else if(v&&typeof v==='object')verify(v,dst?.[k]);
  }
 }
 verify(full,candidate);verify(candidate,full);
 for(let n=0;n<3;n++){
  const bad=inputs.slice();bad[n]=Buffer.concat([bad[n],Buffer.from(' ')]);
  a.throws(()=>build(...bad),a.AssertionError);
 }
});
