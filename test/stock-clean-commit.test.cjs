'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {create}=require('../js/core/stock-clean-commit.v1');
const intent={certificate:{operationId:'op',cutId:'cut',kind:'delivery',otKey:'ot',afterOTRevision:1,
 lines:[{rowKey:'0',qty:2}],groups:[{productKey:'sku',denominator:1}]},pointers:{sku:{otKey:'ot',group:0,operationId:'op'}}};
test('acuse perdido se resuelve por el mismo ID sin repetir update',async()=>{
 let writes=0,evidence;
 const port=create({current:()=>true,readFresh:async()=>({schema:1,ready:true,cutId:'cut'}),
  update:async()=>{writes++;evidence=structuredClone(intent);throw Error('ACK perdido');}});
 await assert.rejects(port.commit({cutId:'cut',operationId:'op',patch:{p:1}}),{code:'SV_STOCK_WRITE_UNCONFIRMED',operationId:'op'});
 assert.deepEqual(await port.resolve({operationId:'op',expected:intent,readEvidence:async()=>evidence}),{status:'committed',operationId:'op'});
 for(const change of [v=>v.certificate.lines[0].qty=3,v=>v.certificate.lines[0].qty='2',v=>v.pointers.sku.group=1]){
  const changed=structuredClone(evidence);change(changed);
  assert.deepEqual(await port.resolve({operationId:'op',expected:intent,readEvidence:async()=>changed}),{status:'unknown',operationId:'op'});
 }
 assert.equal(writes,1);
});
test('una revocación entre la respuesta del corte y el update impide el envío',async()=>{
 let calls=0,writes=0;
 const port=create({current(){calls++;if(calls===2)queueMicrotask(()=>{calls=99;});return calls<99;},
  readFresh:async()=>({schema:1,ready:true,cutId:'cut'}),update:async()=>writes++});
 await assert.rejects(port.commit({cutId:'cut',operationId:'op',patch:{p:1}}),{code:'SV_STOCK_SESSION'});
 assert.equal(writes,0);
});
test('rechazo de permisos Firebase es definitivo y no crea otro intento',async()=>{
 let writes=0;
 const port=create({current:()=>true,readFresh:async()=>({schema:1,ready:true,cutId:'cut'}),
  update:async()=>{writes++;throw Object.assign(Error('Permission denied'),{code:'PERMISSION_DENIED'});}});
 await assert.rejects(port.commit({cutId:'cut',operationId:'op',patch:{p:1}}),{code:'SV_STOCK_WRITE_REJECTED',operationId:'op'});
 assert.equal(writes,1);
});
test('el cambio del corte o de sesión bloquea el update',async()=>{
 let writes=0,current=true;
 const port=create({current:()=>current,readFresh:async()=>({schema:1,ready:true,cutId:'nuevo'}),update:async()=>writes++});
 await assert.rejects(port.commit({cutId:'anterior',operationId:'op',patch:{p:1}}),{code:'SV_STOCK_NOT_READY'});
 const next=create({current:()=>current,readFresh:async()=>{current=false;return {schema:1,ready:true,cutId:'nuevo'};},update:async()=>writes++});
 await assert.rejects(next.commit({cutId:'nuevo',operationId:'op',patch:{p:1}}),{code:'SV_STOCK_SESSION'});
 assert.equal(writes,0);
});
