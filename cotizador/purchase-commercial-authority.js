'use strict';
const Own=require('./commercial-ownership'),Cost=require('./sale-cost-correction'),F=require('./sale-financial-dependencies-model');
const fail=()=>Object.assign(Error('La sesión o los permisos de Compras cambiaron.'),{code:'SV_PURCHASE_AUTH_CHANGED',statusCode:403});
async function readAuthority({read,request}){
 if(!request||typeof request.actorUid!=='string'||!/^[-A-Za-z0-9_]{1,128}$/.test(request.actorUid)||request.role!=='admin')throw fail();
 const {profile,cfg}=await Cost.access(read,request.actorUid);
 if(profile.rol!=='admin'||!cfg||!['balancecompra','ordenes','detalle'].every(module=>Own.moduleAllowed('admin',module,{admin:cfg}))||request.permissionRevision!==cfg.indiceRevision)throw fail();
 const reset=await read('sv_access_resets/'+request.actorUid),version=reset?.version??null;
 if(reset?.required===true||(request.accessVersion??null)!==version)throw fail();
 return{role:'admin',permissionRevision:cfg.indiceRevision,accessVersion:version,permissionDigest:F.digest(cfg),profile:structuredClone(profile),permissions:structuredClone(cfg),reset:structuredClone(reset)};
}
module.exports=Object.freeze({readAuthority});
