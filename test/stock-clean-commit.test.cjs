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
function numericReceipt(){
 const expected=structuredClone(intent),c=expected.certificate;
 c.authority={uid:'u',accessVersion:null};
 c.rowSlots={'0':0,'2':1};
 c.lines.push({rowKey:'2',qty:1});
 c.groups[0].productKey='1';
 c.productSlots={'1':0};
 expected.pointers={'1':expected.pointers.sku};
 const evidence=structuredClone(expected),r=evidence.certificate;
 delete r.authority.accessVersion;
 r.lines={0:r.lines[0],1:r.lines[1]};
 r.groups={0:r.groups[0]};
 r.rowSlots=[0,null,1];
 r.productSlots=[,0];
 evidence.pointers=[null,evidence.pointers['1']];
 return {expected,evidence};
}
async function checkReceipt({expected,evidence},status){
 const port=create({current:()=>true,readFresh:assert.fail,update:assert.fail});
 const original=structuredClone({expected,evidence});
 assert.deepEqual(await port.resolve({operationId:'op',expected,readEvidence:async()=>evidence}),{status,operationId:'op'});
 assert.deepEqual({expected,evidence},original);
}
test('RTDB conserva índices numéricos, huecos y ceros sin compactar ni mutar',async()=>{
 const pair=numericReceipt();
 pair.expected.certificate.authority.accessVersion=0;
 pair.evidence.certificate.authority.accessVersion=0;
 await checkReceipt(pair,'committed');
});
test('RTDB omite accessVersion null sin perder la identidad de la autoridad',async()=>{
 const expected=structuredClone(intent);
 expected.certificate.authority={uid:'u',accessVersion:null};
 const evidence=structuredClone(expected);
 delete evidence.certificate.authority.accessVersion;
 await checkReceipt({expected,evidence},'committed');
});
test('RTDB no confirma claves desplazadas, tipos distintos, campos ausentes ni punteros incompletos',async()=>{
 for(const change of [
  r=>r.rowSlots=[0,1],r=>r.rowSlots={'00':0,2:1},r=>r.lines[1]=null,
  r=>r.lines[0].qty='2',r=>r.authority.accessVersion=false,r=>r.authority.accessVersion=0,
  r=>delete r.authority.uid,r=>r.groups[0].extra=0,r=>r.operationId='other',
  (r,e)=>e.pointers[1]=null,(r,e)=>e.pointers[1].group='0'
 ]){
  const pair=numericReceipt();
  change(pair.evidence.certificate,pair.evidence);
  await checkReceipt(pair,'unknown');
 }
});
