'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {create}=require('./helpers/purchase-receipt-interleave.cjs');
const wire=require('../js/core/purchase-approved-wire.v1');
for(const standalone of [true,false])for(const allowed of [true,false]){
 test((standalone?'simple':'linked')+' administrative receipt '+allowed,async()=>{
  const nativeProfile={indiceVersion:2,indiceRevision:4,indiceModulos:{ordenes:true},acciones:{ordenes:{registrarRecepcion:allowed,anularRecepcion:true}}};
  const expected=structuredClone(nativeProfile);
  const h=await create({standalone,cleanStock:true,nativeProfile});
  let send;
  try{
   const before=h.state();
   a.equal(before.sv_chat_roles.u.rol,'administrativo');
   a.deepEqual(before.sv_permisos.administrativo,expected);
   send=h.receive();
   if(!allowed){
    await a.rejects(send,{code:'SV_PURCHASE_DENIED'});
    a.deepEqual(h.state(),before);
    a.equal(h.operationId==null,true);
   }else{
    await Promise.race([send,h.reached]);
    const ap=h.get('sv_purchase_approvals/'+h.operationId);
    a.equal(ap.role,'administrativo');a.equal(ap.permissionRevision,4);
    a.equal(Object.keys(ap.preconditions).length,standalone?68:85);
    a.equal(Object.keys(wire.buildPatch(ap)).length,standalone?73:90);
    await h.project();await send;await h.replay();
    for(const branch of ['','compras_resumen/']){
     const stock=h.get('sisventas/'+branch+'inventario_operativo/P');
     a.deepEqual([stock.general,stock.enCompra,stock.stockFlowRevision],[11,0,4]);
    }
   }
   a.deepEqual(nativeProfile,expected);
  }finally{await h.close();await send?.catch(()=>{})}
 });
}
