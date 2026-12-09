'use strict';
const Own=require('./commercial-ownership'),Cost=require('./sale-cost-correction'),F=require('./sale-financial-dependencies-model');
const fail=()=>Object.assign(Error('La sesión o los permisos de Compras cambiaron.'),{code:'SV_PURCHASE_AUTH_CHANGED',statusCode:403});
async function readAuthority({read,request}){
 if(!request||typeof request.actorUid!=='string'||!/^[-A-Za-z0-9_]{1,128}$/.test(request.actorUid)||!['admin','administrativo'].includes(request.role))throw fail();
 const resolve=request.kind==='resolve',profile=resolve?await read('sv_chat_roles/'+request.actorUid):null;
 const manual=request.role==='administrativo';
 if(manual&&!['manual-order','resolve'].includes(request.kind))throw fail();
 const checked=resolve||manual?await (async()=>{const p=profile||await read('sv_chat_roles/'+request.actorUid);return{profile:p,cfg:await read('sv_permisos/'+p?.rol)};})():await Cost.access(read,request.actorUid);
 const cfg=checked.cfg,currentProfile=checked.profile;
 if(currentProfile?.activo!==true||currentProfile.rol!==request.role||!cfg||!(manual?Own.moduleAllowed('administrativo','ordenes',{administrativo:cfg})&&cfg.acciones?.ordenes?.editar===true:['balancecompra','ordenes','detalle'].every(module=>Own.moduleAllowed('admin',module,{admin:cfg})))||request.permissionRevision!==cfg.indiceRevision)throw fail();
 if(manual&&resolve){const original=await read('sv_purchase_requests/'+request.input?.targetOperationId);if(original?.actorUid!==request.actorUid||original.kind!=='manual-order'||original.role!=='administrativo')throw fail();}
 if(request.kind==='gather-sources'&&request.input?.sources?.some(s=>s.kind==='budget')&&!Own.moduleAllowed('admin','presupuesto',{admin:cfg}))throw fail();
 const reset=await read('sv_access_resets/'+request.actorUid),version=reset?.version??null;
 if(reset?.required===true||(request.accessVersion??null)!==version)throw fail();
 return{role:request.role,permissionRevision:cfg.indiceRevision,accessVersion:version,permissionDigest:F.digest(cfg),profile:structuredClone(currentProfile),permissions:structuredClone(cfg),reset:structuredClone(reset)};
}
module.exports=Object.freeze({readAuthority});
