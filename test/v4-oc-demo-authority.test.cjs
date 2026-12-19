'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {capture}=require('./helpers/v4-oc-plan-measure.fixture.cjs');
const {install}=require('./helpers/v4-oc-rtdb-lab.cjs');
const {client}=require('./helpers/v4-oc-client-flow.cjs');
const {demo,databaseURL}=require('./helpers/v4-oc-demo-authority.cjs');
const {digest}=require('../cotizador/labor-guard');
for(const phase of ['receipt','annul'])for(const mode of ['lost','changed','signed-body','role','revision','reset','operator','lease','history','financial','purpose','signature']){
 test(phase+' autoridad independiente '+mode,async()=>{
  const pair=await capture('linked'),initial=phase==='receipt'?pair.before:pair.after;
  await install(initial);
  let actor={uid:'actor',svAccessVersion:8},packet;
  const db=demo({initial,current:()=>actor,loseAck:true,beforeCommit:(p,race)=>{
   packet=structuredClone(p);
   const key='sisventas/inventario_operativo/product/enCompra';
   if(mode==='changed')delete p.patch[key];
   if(mode==='signed-body'){
    p.frame.patch[key]=p.patch[key]=123;
    const {frameHash,...f}=p.frame;p.frame.frameHash=digest(f);
   }
   if(mode==='role')race('sv_chat_roles/actor/activo',false);
   if(mode==='revision')race('sv_permisos/administrativo/indiceRevision',5);
   if(mode==='reset')race('sv_access_resets/actor/version',9);
   if(mode==='operator')actor={...actor,uid:'other'};
   if(mode==='lease')race('sv_labor_guard/fence','other');
   if(mode==='history')race('sv_client_history/v1/state/revision',999);
   if(mode==='financial')race('sv_sale_financial_dependencies/v1/sales/sale/sourceHash','changed');
   if(mode==='purpose')p.frame.purpose=phase==='receipt'?'annul':'receipt';
   if(mode==='signature')p.signature='';
  }});
  const before=db.tree(),c=client({drop:true});
  let reply;
  await c.clientFlow({handler:db.handle,databaseURL,orderKey:'order',order:before.sisventas.ordenes.order,
   kind:'linked',phase,read:db.read,observe:(intent,r)=>{reply=r;}});
  a.ok(packet,JSON.stringify(reply));a.equal(c.posts.length,1);
  if(mode==='lost'){
   a.equal(db.writes(),1);a.equal(reply.status,200);
   const after=db.tree();a.throws(()=>db.replay(packet));a.deepEqual(db.tree(),after);
   a.equal((await c.resolve()).status,'committed');a.equal(db.writes(),1);a.equal(c.posts.length,1);
   a.equal(after.sisventas.ventas.sale.costoTotal,phase==='receipt'?24:14);
  }else{
   a.notEqual(reply.status,200);a.equal(db.writes(),0);a.deepEqual(db.tree().sisventas,before.sisventas);
   a.deepEqual(db.tree().sv_purchase_receipt_origins,before.sv_purchase_receipt_origins);
   a.deepEqual(db.tree().sv_labor_receipts,before.sv_labor_receipts);
  }
 });
}
