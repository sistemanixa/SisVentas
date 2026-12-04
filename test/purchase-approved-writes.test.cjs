'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),create=require('../js/core/purchase-approved-writes');
function fixture(){
 const f={listeners:new Map(),writes:[],descriptors:new Map(),session:{uid:'actor',role:'admin',permissionRevision:1,accessVersion:null,authorityRevision:1},http:0};
 const sdk={ref:(_db,path='')=>path,onValue:(path,fn)=>{f.listeners.set(path,fn);return()=>f.listeners.delete(path);},update:async(_ref,patch)=>{f.writes.push(structuredClone(patch));if(f.failCommit&&f.writes.length===2)throw Error('lost ACK');}};
 f.api=create({sdk,db:{},session:()=>f.session,descriptor:{get:u=>f.descriptors.get(u),set:(u,d)=>f.descriptors.set(u,structuredClone(d)),remove:u=>f.descriptors.delete(u)},makeId:()=> 'operation1',timeoutMs:50});
 f.emit=(path,value)=>f.listeners.get(path)?.({val:()=>value});f.approval={schema:1,operationId:'operation1',actorUid:'actor',patch:{'sisventas/ventas/sale/costoTotal':10}};return f;
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
test('request and approved commit use SDK only, wait for exact receipt and clean listeners',async()=>{
 const f=fixture(),promise=f.api.execute({kind:'receipt',input:{orderKey:'order'}});await tick();f.emit('sv_purchase_approvals/operation1',f.approval);await tick();assert.equal(f.writes.length,2);assert.equal(f.descriptors.size,1);f.emit('sv_purchase_receipts/operation1',{operationId:'operation1',actorUid:'actor',committed:true});await promise;assert.equal(f.listeners.size,0);assert.equal(f.descriptors.size,0);
});
test('lost commit ACK retains operation and retry only listens, never sends another source update',async()=>{
 const f=fixture();f.failCommit=true;
 const first=f.api.execute({kind:'receipt',input:{orderKey:'order'}});await tick();f.emit('sv_purchase_approvals/operation1',f.approval);await assert.rejects(first,{code:'SV_PURCHASE_APPROVAL_PENDING'});assert.equal(f.writes.length,2);
 const second=f.api.execute({kind:'receipt',input:{orderKey:'order'}});await tick();f.emit('sv_purchase_approvals/operation1',f.approval);await tick();f.emit('sv_purchase_receipts/operation1',{operationId:'operation1',actorUid:'actor',committed:true});await second;assert.equal(f.writes.length,2);
});
test('different action cannot replace an unresolved operation, session switch sends no commit',async()=>{
 const f=fixture(),first=f.api.execute({kind:'receipt',input:{orderKey:'order'}});await tick();f.session={uid:'other',authorityRevision:1};f.emit('sv_purchase_approvals/operation1',f.approval);await assert.rejects(first,{code:'SV_PURCHASE_SESSION'});assert.equal(f.writes.length,1);
 f.session={uid:'actor',role:'admin',permissionRevision:1,accessVersion:null,authorityRevision:1};await assert.rejects(()=>f.api.execute({kind:'receipt',input:{orderKey:'different'}}),{code:'SV_PURCHASE_UNRESOLVED'});
});
