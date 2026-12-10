'use strict';
const Own=require('./commercial-ownership'),F=require('./sale-financial-dependencies-model');
const Policy=require('./commercial-models/purchase-action-policy.v1');
const fail=()=>Object.assign(Error('La sesión o los permisos de Compras cambiaron.'),{code:'SV_PURCHASE_AUTH_CHANGED',statusCode:403});
async function readAuthority({read,request}){
 if(!request||typeof request.actorUid!=='string'||!/^[-A-Za-z0-9_]{1,128}$/.test(request.actorUid)||!Policy.roles.includes(request.role))throw fail();
 const resolve=request.kind==='resolve';let original;
 if(resolve){original=await read('sv_purchase_requests/'+request.input?.targetOperationId);if(original?.actorUid!==request.actorUid||original.role!==request.role||original.operationId!==request.input?.targetOperationId||original.kind==='resolve')throw fail();}
 const profile=await read('sv_chat_roles/'+request.actorUid),checked={profile,cfg:await read('sv_permisos/'+profile?.rol)};
 const cfg=checked.cfg,currentProfile=checked.profile;
 if(currentProfile?.activo!==true||currentProfile.rol!==request.role||!cfg||!Policy.allowed({role:request.role,permissions:cfg,kind:request.kind,input:request.input,original})||request.permissionRevision!==cfg.indiceRevision)throw fail();
 const effective=resolve?original:request;
 if(effective.kind==='gather-sources'&&effective.input?.sources?.some(s=>s.kind==='budget')&&!Own.moduleAllowed('admin','presupuesto',{admin:cfg}))throw fail();
 const reset=await read('sv_access_resets/'+request.actorUid),version=reset?.version??null;
 if(reset?.required===true||(request.accessVersion??null)!==version)throw fail();
 return{role:request.role,permissionRevision:cfg.indiceRevision,accessVersion:version,purchaseAction:Policy.action(effective.kind,effective.input),permissionDigest:F.digest(cfg),profile:structuredClone(currentProfile),permissions:structuredClone(cfg),reset:structuredClone(reset)};
}
module.exports=Object.freeze({readAuthority});
