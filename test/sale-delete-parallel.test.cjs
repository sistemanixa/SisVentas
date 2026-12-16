'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {create}=require('./helpers/sale-delete-native-http-lab.cjs');
test('Eliminación administrativa solapa referencias de cobro sin duplicar el envío',async()=>{
 const f=await create({mode:'targeted',input:{pagos:{},ordenes_trabajo:{}}});
 try{
  let active=0,peak=0;
  f.control.beforeRead=async path=>{
   if(!path.startsWith('sv_labor_indexes/paymentRefs_v1/'))return;
   peak=Math.max(peak,++active);
   await new Promise(resolve=>setImmediate(resolve));
   active--;
  };
  assert.equal((await f.request(f.body())).status,200);
  assert.equal(f.commits.length,1);
  assert.ok(peak>1&&peak<=6,String(peak));
 }finally{await f.close();}
});
