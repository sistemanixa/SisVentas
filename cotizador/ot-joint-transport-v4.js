'use strict';
const {isDeepStrictEqual:same}=require('node:util');
const Joint=require('./ot-joint-commit-v4');
const Model=require('./ot-lifecycle-model');
const Assigned=require('./ot-personal-scope');
const F=require('./sale-financial-dependencies-model');
const key=v=>typeof v==='string'&&/^[-A-Za-z0-9_]{1,128}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v);
const fields='at,cutId,expectedRevision,hash,kind,lines,operationId,otKey';
const deny=()=>{throw Error('Contexto de OT no disponible');};
function envelope({businessAuth,databaseURL},dispatch){
 if(!databaseURL||typeof businessAuth?.verifyIdToken!=='function')
  throw TypeError('Faltan los puertos de OT');
 return async function handle(req,pathname,body){
  if(req.method!=='POST'||pathname!=='/v4/ot/materials')return {status:404,body:{}};
  const intent=structuredClone(body?.intent),operationId=intent?.operationId;
  if(!key(operationId))return {status:400,body:{}};
  const reply=(status,state)=>({status,body:{action:'ot-materials',operationId,status:state}});
  if(body.databaseURL!==databaseURL||!key(body.cutId)||body.cutId!==intent.cutId||
   Object.keys(body).sort().join(',')!=='cutId,databaseURL,intent'||Object.keys(intent).sort().join(',')!==fields||
   !key(intent.otKey)||!Array.isArray(intent.lines)||intent.lines.length>100)return reply(409,'rejected');
  const header=String(req.headers?.authorization||'').match(/^Bearer\s+(\S+)$/i);
  if(!header)return reply(401,'rejected');
  let claims;
  try{claims=await businessAuth.verifyIdToken(header[1]);}catch{return reply(401,'rejected');}
  if(!key(claims?.uid)||claims.svPasswordChangeRequired===true)return reply(401,'rejected');
  return dispatch({intent,operationId,claims,reply});
 };
}
function create({businessAuth,databaseURL,Adapter,isService,readAsUser,readFresh,atomicCommit,now}){
 if([Adapter?.create,isService,readAsUser,readFresh,atomicCommit].some(fn=>typeof fn!=='function'))
  throw TypeError('Faltan los puertos de OT');
 return envelope({businessAuth,databaseURL},async({intent,operationId,claims,reply})=>{
  const uid=claims.uid;
  let dispatched=false,conflict=false;
  try{
   const profilePath='sv_chat_roles/'+uid,profile=await readFresh(profilePath);
   if(!key(profile?.rol)||profile.activo!==true)deny();
   const cfgPath='sv_permisos/'+profile.rol,dirPath='sv_chat_directorio/'+uid;
   const [cfg,directory]=await Promise.all([readFresh(cfgPath),readFresh(dirPath)]);
   if(!Number.isSafeInteger(cfg?.indiceRevision)||typeof directory?.nombre!=='string'||!directory.nombre.trim())deny();
   const actor={uid,role:profile.rol,permissionRevision:cfg.indiceRevision,name:directory.nombre,accessVersion:claims.svAccessVersion??null};
   // Only this delivery request. The user-visible OT itself becomes the full
   // OLD value. A partial/stale view must conflict at the conditional store.
   const delivery=intent.kind==='delivery'&&!intent.lines.some(l=>l&&Object.hasOwn(l,'undoDelivery'));
   const otPath='sisventas/ordenes_trabajo/'+intent.otKey;
   const scope=new Map([[profilePath,profile],[cfgPath,cfg],[dirPath,directory]]);
   const readJoint=delivery?async path=>{
    if(scope.has(path))return scope.get(path);
    if(path===otPath){
     const visible=await readAsUser(path,{uid,claims});
     if(!visible)deny();
     scope.set(path,visible);
     return visible;
    }
    return readFresh(path);
   }:readFresh;
   const confirm=Joint.create({Adapter,isService,now,authenticatedActor:async()=>actor,readFresh:readJoint,
    authorize:async({original,otKey,readFresh:raw})=>{
     if(!original||otKey!==intent.otKey||!key(original.ventaFbKey))deny();
     if(!delivery&&F.sourceDigest(await readAsUser(otPath,{uid,claims}))!==F.sourceDigest(original))deny();
     if(!await raw('sisventas/ventas/'+original.ventaFbKey))deny();
     // Joint already bound profile and permissions. Bind directory as well.
     if(delivery)await raw(dirPath);
     else for(const [path,value] of scope)
      if(F.sourceDigest(await raw(path))!==F.sourceDigest(value))deny();
     if(['tecnico','tecnico_vendedor'].includes(actor.role)){
      const link=await raw('sv_empleado_uid/'+uid);
      if(!key(link?.perfilFbKey))deny();
      const account=await raw('sv_usuarios/'+link.perfilFbKey);
      if(account?.uid!==uid||account.activo===false||!key(account.empleadoFbKey))deny();
      const employee=await raw('sisventas/empleados/'+account.empleadoFbKey);
      if(!employee||employee.activo===false||!['tecnicoFbKey','empleadoFbKey','tecnicoKey'].some(k=>key(original[k]))||
         !Assigned.assigned(original,{...employee,fbKey:account.empleadoFbKey},{}))deny();
     }
     return {allowed:true,closed:Model.closed(original)};
    },
    atomicCommit:async plan=>{
     if(dispatched||plan.operationId!==operationId||plan.preconditions['sisventas/config/stockFlow']?.cutId!==intent.cutId)deny();
     if(delivery){
      if(!scope.has(otPath))deny();
      for(const [p,v] of scope)if(!same(plan.preconditions[p],v))deny();
     }
     dispatched=true;
     try{return await atomicCommit(plan);}catch(e){conflict=e?.code==='SV_OT_JOINT_CONFLICT';throw e;}
    }});
   const result=await confirm(intent);
   if(dispatched&&result.committed===true&&result.operationId===operationId)return reply(200,'committed');
   return reply(503,'unknown');
  }catch{return !dispatched||conflict?reply(409,'rejected'):reply(503,'unknown');}
 });
}
// Puerto exclusivo de laboratorio. No se registra en el router ni alterna
// con atomicCommit al faltar cobertura, permiso o comprobante.
function createCoordinatedTrial({businessAuth,databaseURL,mode,openStore,isService,atomicCommit}){
 if(mode!=='v4-fictional'||atomicCommit!==undefined||typeof openStore!=='function'||typeof isService!=='function')
  throw TypeError('Falta el proveedor coordinado de ensayo');
 const Service=require('./ot-coordinated-delivery-local-v4');
 return envelope({businessAuth,databaseURL},async({intent,operationId,claims,reply})=>{
  if(intent.kind!=='delivery')return reply(409,'rejected');
  const identity={uid:claims.uid,claims};
  let store;
  try{
   store=await openStore();
   const service=Service.create({mode,store,session:()=>identity,isService,leafWire:true});
   const result=await service.execute(intent);
   if(result?.committed===true&&result.operationId===operationId)return reply(200,'committed');
  }catch{
   // Una excepción del proveedor puede llegar después de la transacción.
   // Conservar el intento para verificar sin repetir el envío.
  }finally{await store?.close?.();}
  return reply(503,'unknown');
 });
}
module.exports={create,createCoordinatedTrial};
