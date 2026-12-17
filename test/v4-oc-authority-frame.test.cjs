'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {local,install}=require('./helpers/v4-oc-rtdb-lab.cjs');
const {client}=require('./helpers/v4-oc-client-flow.cjs');
const {digest}=require('../cotizador/labor-guard');
for(const kind of ['standalone','linked'])for(const phase of ['receipt','annul']){
 for(const change of ['none','role','version','revision','amount','origin','lease','unrelated','denied']){
  test(kind+' '+phase+' autoridad '+change,async()=>{
   let seen=0,authorized,checked=false;
   const c=client({drop:true});
   const f=local({kind,phase,clientFlow:c.clientFlow,inventoryLeaves:true,verifiedOperator:true,prepareSeed:install,
    authorizeFrame:async ({frameHash,...frame})=>{
     seen++;authorized=frame;
     a.equal(frameHash,digest(frame));a.equal(frame.purpose,phase);
     a.deepEqual([frame.role,frame.permissionRevision,frame.accessVersion],['administrativo',4,8]);
     a.equal(frame.actorUid,frame.lease.actorUid);a.equal(frame.actorUid,'actor');
     a.equal(frame.lease.mode,'user');a.equal(frame.lease.digest,frame.patch['sv_labor_receipts/'+frame.lease.opId].digest);
     a.equal(frame.operationId,c.posts[0].id);
     const t=f.tree();
     if(change==='role')t.sv_chat_roles.actor.activo=false;
     if(change==='version')t.sv_access_resets.actor.version++;
     if(change==='revision')t.sv_permisos.administrativo.indiceRevision++;
     if(change==='origin')t.sv_purchase_receipt_origins={v1:{'fixture-receipt-1':{foreign:true}}};
     if(change==='lease')t.sv_labor_guard.fence='other';
     if(change==='unrelated')t.sisventas.inventario_operativo.product.extra=1;
     if(change==='amount')frame.patch['sisventas/inventario_operativo/product/general']=999;
     checked=true;return {approved:change!=='denied',frameHash:digest(frame)};
    }});
   const r=await f.run();a.equal(seen,1);a.equal(checked,true);a.equal(c.posts.length,1);
   if(change==='none'){
    a.equal(r.reply.status,200);a.equal(r.attempts(),1);a.deepEqual(r.patch,authorized.patch);
    a.equal((await c.resolve()).status,'committed');a.equal(c.posts.length,1);
   }else{
    if(change==='lease')a.equal(f.tree().sv_labor_guard.fence,'other');
    a.notEqual(r.reply.status,200);a.equal(r.attempts(),0);
    a.deepEqual(f.tree().sisventas.ordenes,f.before().sisventas.ordenes);
    a.deepEqual(f.tree().sisventas.ventas,f.before().sisventas.ventas);
   }
  });
 }
}
