(function(root,factory){
 'use strict';
 if(typeof module==='object'&&module.exports)module.exports=factory(require('../purchase-canonical-projections.v1'));
 else root.SVOTJointV4=factory(root.SVPurchaseCanonicalProjections);
})(globalThis,function(canonical){
 'use strict';
 function create(send){
  if(typeof send!=='function'||!canonical?.financial?.digest)throw TypeError('Falta confirmación conjunta de OT');
  return ({expectedPatch,...intent})=>send({...intent,hash:canonical.financial.digest(expectedPatch)});
 }
 async function install(root,{provider,cutId,signal,confirmCut}){
  const session=root.SVV4Session.bind(root),actor=session.capture(),database=root.fbDB;
  const current=()=>session.current(actor)&&!actor.viewing&&root.fbDB===database&&
   session.canOpen(actor,'ordentrabajo')&&session.canRead(actor,'ordenesTrabajo')&&!signal?.aborted;
  if(!current()||typeof provider?.otMaterials!=='function'||typeof confirmCut!=='function')
   throw Error('Falta verificar la OT y su corte');
  const joint=create(provider.otMaterials({root,current,actor,cutId,database}));
  return root.SVOTDirectHost.install(root,{joint,expectedCutId:cutId,signal,confirmCut:async port=>{
   const marker=await port.readFresh('sisventas/config/stockFlow');
   return marker?.schema===1&&marker.ready===true&&marker.cutId===cutId&&
    await confirmCut(port)===true&&current();
  }});
 }
 return Object.freeze({create,install});
});
