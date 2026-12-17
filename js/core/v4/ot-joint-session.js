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
 async function install(root,{provider,cutId,signal,confirmCut,verifyCoverage}){
  const session=root.SVV4Session.bind(root),actor=session.capture(),database=root.fbDB;
  const current=()=>session.current(actor)&&!actor.viewing&&root.fbDB===database&&
   session.canOpen(actor,'ordentrabajo')&&session.canRead(actor,'ordenesTrabajo')&&!signal?.aborted;
  if(!current()||typeof provider?.otMaterials!=='function'||typeof confirmCut!=='function')
   throw Error('Falta verificar la OT y su corte');
  // La evidencia pertenece al anfitrión, nunca a una respuesta del escritor.
  const required=['delivery','shortage','absentStock','undoDelivery','undoRegularized','undoAudit'];
  const unavailable=()=>{throw Object.assign(Error('No se comprobó la entrega con ajuste y reversión.'),{code:'SV_OT_JOINT_UNAVAILABLE'});};
  const factory=provider.otMaterials;
  async function check(){
   if(!current()||typeof verifyCoverage!=='function'||provider.otMaterials!==factory)unavailable();
   const proof=await verifyCoverage({provider,database,actor,cutId,signal});
   if(!current()||provider.otMaterials!==factory||proof?.schema!==1||proof.provider!==provider||
    proof.database!==database||proof.actor!==actor||proof.cutId!==cutId||
    typeof proof.contractHash!=='string'||!/^[a-f0-9]{64}$/.test(proof.contractHash)||!required.every(k=>proof.cases?.[k]===true))unavailable();
   return proof.contractHash;
  }
  const hash=await check();
  const recheck=async()=>{if(await check()!==hash)unavailable();};
  const send=create(factory.call(provider,{root,current,actor,cutId,database}));
  const joint=async input=>{
   try{
    await recheck();
    if(!current()||input.cutId!==cutId)unavailable();
   }catch(cause){
    // Rechazo previo al envío. Un error posterior conserva su acuse pendiente.
    throw Object.assign(Error('Cobertura de OT no confirmada.'),{code:'VALIDATION_FAILED',cause});
   }
   return send(input);
  };
  return root.SVOTDirectHost.install(root,{joint,expectedCutId:cutId,signal,confirmCut:async port=>{
   const marker=await port.readFresh('sisventas/config/stockFlow');
   if(marker?.schema!==1||marker.ready!==true||marker.cutId!==cutId||await confirmCut(port)!==true)return false;
   await recheck();
   return current();
  }});
 }
 return Object.freeze({create,install});
});
