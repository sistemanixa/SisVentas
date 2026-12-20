'use strict';
const {randomUUID}=require('node:crypto');
const {isDeepStrictEqual:same}=require('node:util');
const Scope=require('./client-scope-plan-v4');
const {digest}=require('./labor-guard');
const base='/clientes/grupo/',actions=['preview','confirm','cancel','resolve','backup'];
const key=x=>typeof x==='string'&&/^[-_a-zA-Z0-9]{1,128}$/.test(x)&&!['constructor','prototype','__proto__'].includes(x);
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(x);
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const check=(ok,statusCode=409)=>{if(!ok)throw Object.assign(Error('No se pudo acreditar la baja de Clientes.'),{statusCode});};
const zero={agenda:0,cobros_adjuntos:0,cobros_cuenta_adjuntos:0,cobros_grupos:0,ordenes_trabajo:0,pagos:0,presupuestos:0,ventas:0};
const group='sisventas/clientes_unificados',clients='sisventas/clientes',idx=group+'_indice';
function members(raw,target){
 const ids=target.scope==='grupo'?raw[group][target.groupKey].legacyFbKeys:[target.clientKey];
 return ids.slice().sort().map(k=>{
  const c=raw[clients][k],link=raw[idx][k];
  return [k,link.sedeKey||null,c.id??null,c.nombre||c.razonSocial||'',c.dir||c.direccion||'',c.activo??null,c.activoRevision??null];
 });
}
function preimage(originals,patch){
 return Object.fromEntries(Object.keys(patch).map(path=>{
  const root=Scope.roots.find(p=>path.startsWith(p+'/'));check(root);
  const row=path.slice(root.length+1).split('/').reduce((r,k)=>r?.[k],originals[root]);
  check(row!==undefined);
  return [path,structuredClone(row)];
 }));
}
function create({authorize,store,databaseURL,enabled=false}){
 let mounted;
 function install({databaseId,cutId,storage,authority}){
  check(!mounted&&enabled&&key(databaseId)&&uuid(cutId)&&new URL(databaseURL).hostname.split('.')[0]===databaseId&&
   authority?.databaseURL===databaseURL&&authority.cutId===cutId&&typeof authority.transact==='function'&&
   typeof storage?.insertOnce==='function'&&typeof storage.lookup==='function',503);
  mounted=Object.freeze({databaseId,cutId,storage,authority});
 }
 async function handle(req,body){
  check(mounted&&enabled,503);
  const {databaseId,cutId,storage,authority}=mounted;
  const url=new URL(req.url,'http://localhost'),action=url.pathname.slice(base.length);
  check(req.method==='POST'&&!url.search&&url.pathname===base+action&&actions.includes(action)&&body?.databaseId===databaseId,400);
  async function identity(){
   const {uid,claims}=await authorize(req);
   check(key(uid)&&claims?.uid===uid&&!claims.svPasswordChangeRequired&&Number.isSafeInteger(claims.auth_time)&&claims.auth_time>0,403);
   const [role,policy]=await Promise.all([store.read('sv_chat_roles/'+uid),store.read('sv_permisos/admin')]);
   check(role?.activo===true&&role.rol==='admin'&&policy?.indiceVersion===2&&Number.isSafeInteger(policy.indiceRevision)&&
    policy.indiceRevision>0&&policy.indiceModulos?.clientes===true&&policy.acciones?.clientes?.eliminar===true&&
    !Object.values(policy.bloqueados||{}).includes('clientes'),403);
   return {uid,version:claims.svAccessVersion??null,session:claims.auth_time,role,policy};
  }
  const auth=await identity(),actor={uid:auth.uid,role:'admin',permissionRevision:auth.policy.indiceRevision,impersonating:false,canDeleteClient:true};
  const stamp=digest(auth),input=body.payload,preview=action==='preview';
  check(input&&typeof input==='object'&&!Array.isArray(input),400);
  if(preview)check(same(input,{target:input.target,reverseSales:[]})&&['grupo','domicilio'].includes(input.target?.scope),400);
  else check(uuid(input.id)&&hash(input.reviewHash)&&same(input,{id:input.id,reviewHash:input.reviewHash}),400);
  const id=preview?randomUUID():input.id,slot='client_'+id;
  const verify=async()=>check(same(await identity(),auth),403);
  return authority.transact({databaseId,cutId,id,action,auth:structuredClone(auth)},async tx=>{
   const previous=await tx.journal();
   const set=async(entry,mutation)=>{
    await verify();
    await tx.commit({entry,mutation,auth:structuredClone(auth)});
   };
   const archived=async expected=>{
    const copy=await storage.lookup(slot);
    check(copy&&copy.id===slot&&copy.databaseId===databaseId&&copy.cutId===cutId&&copy.actorUid===actor.uid&&digest(copy)===expected);
   };
   if(!preview){
    if(!previous){await verify();return {...input,status:'unknown'};}
    check(previous.actorUid===actor.uid&&previous.databaseId===databaseId&&previous.cutId===cutId&&previous.reviewHash===input.reviewHash,403);
    if(previous.status==='committed'){
     await archived(previous.backupHash);
     const receipt={...input,cutId,backupHash:previous.backupHash,status:'committed'};
     check(previous.receiptHash===digest({...receipt,actorUid:actor.uid}));
     await verify();return {...receipt,receiptHash:previous.receiptHash};
    }
    check(action!=='backup');
    if(action==='resolve'||previous.status!=='prepared'){await verify();return {...input,status:previous.status};}
    if(action==='cancel'){await set({...previous,status:'cancelled'});return {...input,status:'cancelled'};}
    check(action==='confirm'&&previous.stamp===stamp,403);
   }else check(!previous);
   const target=preview?input.target:previous.target;
   const cut=await tx.readCut(Scope.roots,target);
   check(cut?.exhaustive===true&&cut.databaseId===databaseId&&cut.cutId===cutId&&Number.isSafeInteger(cut.revision)&&cut.revision>0);
   const snapshot={databaseId,cutId,exhaustive:true,originals:cut.originals};
   const sourceHash=digest(snapshot),revision=cut.revision;
   const binding={databaseId,cutId,id,actorUid:actor.uid,stamp,sourceHash,revision,target};
   const reviewHash=digest(binding);
   if(!preview&&reviewHash!==previous.reviewHash){await set({...previous,status:'stale'});return {...input,status:'stale'};}
   let proposed;
   const context={actor,target,snapshot},plan=Scope.create(),review=plan.prepare(context,patch=>{proposed=patch;});
   if(preview){
    check(same(body.members,members(snapshot.originals,target)));
    await set({...binding,reviewHash,status:'prepared'});
    return {target,reverseSales:[],stock:[],id,reviewHash,counts:{...zero,...review.counts}};
   }
   // The destination list is derived only from the server's reviewed cut.
   const before=preimage(snapshot.originals,proposed);
   for(const path of Object.keys(before)){
    if(!/^sisventas\/credenciales(?:PorCliente)?\//.test(path))continue;
    const manifest=before[path],root=path.slice(0,path.lastIndexOf('/')),alias=path.split('/').at(-1);
    const rows=await tx.readProtected(path);
    check(rows&&typeof rows==='object'&&!Array.isArray(rows)&&Object.keys(rows).length===manifest.count&&
     digest({root,alias,rows})===manifest.revision);
    before[path]=rows;
   }
   const record={schema:1,databaseId,cutId,id:slot,reviewHash,sourceHash,revision,target,actorUid:actor.uid,before,patch:proposed};
   const backupHash=digest(record);
   await verify();await storage.insertOnce(slot,structuredClone(record));await archived(backupHash);
   const patch=plan.decide(review,context,{verified:true,databaseId,cutId,sourceHash,backupId:slot});
   check(same(patch,proposed));
   const receipt={...input,cutId,backupHash,status:'committed'},receiptHash=digest({...receipt,actorUid:actor.uid});
   await set({...previous,status:'committed',backupHash,receiptHash},{patch,sourceHash,revision,before});
   return {...receipt,receiptHash};
  });
 }
 return Object.freeze({install,handle,matches:path=>actions.some(action=>path===base+action)});
}
module.exports={create};
