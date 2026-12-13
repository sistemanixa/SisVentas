(function(root,factory){'use strict';const api=factory(typeof module==='object'&&module.exports?require('./inventory-balance.v1'):root.SVInventoryBalance);if(typeof module==='object'&&module.exports)module.exports=api;else root.SVInventoryBalanceConsumers=api;})(globalThis,function(Balance){
 'use strict';
 const denied=e=>['PERMISSION_DENIED','permission-denied','database/permission-denied'].includes(e?.code);
 function purchaseSnapshot(state){if(state?.errors?.inventario_operativo)return {phase:denied(state.errors.inventario_operativo)?'denied':'error'};if(state?.started!==true||state.loaded?.inventario_operativo!==true)return {phase:'pending'};if(!state.inventory||typeof state.inventory!=='object'||Array.isArray(state.inventory))return {phase:'error'};return {phase:'ready',records:state.inventory,complete:true};}
 function officeSnapshot(page){if(page?.error)return {phase:denied(page.error)?'denied':'error'};if(page?.loaded!==true)return {phase:'pending'};if(!Array.isArray(page.rows))return {phase:'error'};const records=Object.create(null);for(const row of page.rows){const id=Balance.productKey(row?.productKey||row?.key);if(!id)continue;const invalid=row.review===true||row.invalid===true||row.key!==id||Object.hasOwn(records,id);records[id]=invalid?{invalid:true}:row.inventory;}return {phase:'ready',records,complete:page.complete===true&&!page.cursor};}
 function purchases({getState,...ports}){if(typeof getState!=='function')throw TypeError('Falta el estado existente de Compras.');return Balance.create({...ports,getSnapshot:()=>purchaseSnapshot(getState())});}
 function office({getPage,...ports}){if(typeof getPage!=='function')throw TypeError('Falta la página existente de Oficina.');return Balance.create({...ports,getSnapshot:()=>officeSnapshot(getPage())});}
 const applications=new WeakMap();
 function application(root){
  const role=root.currentRole,ctx={user:root.fbAuth?.currentUser,uid:root.currentUserUid,db:root.fbDB,role,revision:root.PERMISOS_ROLES?.[role]?.indiceRevision,epoch:root._svOperacionesSesionEpoch||0};
  const equals=(a,b)=>['user','uid','db','role','revision','epoch'].every(k=>a[k]===b[k]);
  const snapshotContext=()=>({user:root.fbAuth?.currentUser,uid:root.currentUserUid,db:root.fbDB,role:root.currentRole,revision:root.PERMISOS_ROLES?.[root.currentRole]?.indiceRevision,epoch:root._svOperacionesSesionEpoch||0});
  const prior=applications.get(root);if(prior&&equals(prior.context,ctx))return prior.reader;
  prior?.reader.retire();
  const reader=Balance.create({capture:()=>ctx,current:()=>!!ctx.user&&ctx.user.uid===ctx.uid&&!!ctx.db&&Number.isSafeInteger(ctx.revision)&&equals(ctx,snapshotContext())&&!root._impersonacionOriginal,
   allowed:()=>{try{return root.svPuedeLeerDominio?.('ordenes')===true;}catch{return false;}},
   getSnapshot:()=>{const state=root.SisVentasCompras?.state,source=state?.readContext;
    if(!source||source.user!==ctx.user||source.uid!==ctx.uid||source.db!==ctx.db||source.role!==ctx.role||source.revision!==ctx.revision||source.sessionEpoch!==ctx.epoch)return {phase:'pending'};
    try{if(source.valid&&!source.valid())return {phase:'pending'};}catch(_){return {phase:'pending'};}
    return purchaseSnapshot(state);
   }});
  applications.set(root,{context:ctx,reader});return reader;
 }
 return Object.freeze({purchaseSnapshot,officeSnapshot,purchases,office,application,limitInput:Balance.limitInput});
});
