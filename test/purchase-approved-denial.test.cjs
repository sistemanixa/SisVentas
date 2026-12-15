'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const create=require('../js/core/purchase-approved-writes'),Policy=require('../js/core/purchase-action-policy.v1');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
test('Rechazo explícito conserva la intención y la consulta posterior no repite el negocio',async()=>{
 const actor={uid:'actor',role:'admin',permissions:{indiceVersion:2,indiceModulos:{ordenes:true,balancecompra:true,detalle:true}},permissionRevision:1,authorityRevision:1};
 const approval=require('./helpers/purchase-approved-protocol-fixture.cjs')({operationId:'operation1',uid:actor.uid}).approval;
 const events=new Map(),writes=[];let pending;
 const sdk={ref:(_,p='')=>p,onValue:(p,fn)=>{events.set(p,fn);return()=>events.delete(p)},update:async(_,patch)=>{writes.push(patch);if(writes.length===2)throw Object.assign(Error('PERMISSION_DENIED'),{code:'PERMISSION_DENIED'})}};
 const api=create({sdk,db:{},session:()=>actor,makeId:()=>'operation1',allowed:(actor,kind,input,original)=>Policy.allowed({role:actor.role,permissions:actor.permissions,kind,input,original}),descriptor:{get:()=>pending,set:(_,v)=>pending=structuredClone(v),remove:()=>pending=null},timeoutMs:200});
 const exec=()=>api.execute({kind:'receipt',input:{orderKey:'order'}}),emit=(p,v)=>events.get('sv_purchase_'+p+'/operation1')({val:()=>v});
 const first=a.rejects(exec(),e=>e.code==='SV_PURCHASE_APPROVAL_PENDING'&&/rechazó/.test(e.message)&&/verific/i.test(e.message));
 await tick();emit('approvals',approval);await first;
 a.equal(events.size,0);a.equal(pending.operationId,'operation1');a.equal(pending.phase,'committing');
 const next=exec();await tick();emit('approvals',approval);await tick();emit('receipts',{committed:true,actorUid:'actor',operationId:'operation1'});await tick();a.ok(pending);emit('pending',null);await next;
 a.equal(pending,null);a.equal(writes.length,2);a.equal(events.size,0);
});
