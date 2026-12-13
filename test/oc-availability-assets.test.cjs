'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs');
test('publication helper is in the offline shell and loads before active consumers',()=>{
 for(const file of ['index.html','sw.js']){
  const src=fs.readFileSync(file,'utf8'),asset='./js/core/purchase-projection-availability.v1.js?v=4.0.0';
  a.equal(src.split(asset).length,2);
  for(const name of ['commercial-report','client-account','client-history'])
   a.ok(src.indexOf(asset)<src.indexOf('./js/modules/'+name+'-host.v1.js'),file+' '+name);
 }
});