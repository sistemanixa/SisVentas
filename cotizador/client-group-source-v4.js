'use strict';
// El acceso para aplicar el lote sólo existe bajo las reglas de exclusión.
// Nunca se lee ni reemplaza la raíz. La sesión de la pantalla no recibe secretos.
const {randomUUID}=require('node:crypto');
const {isDeepStrictEqual:same}=require('node:util');
const {digest}=require('./labor-guard');
const Scope=require('./client-scope-plan-v4');
const check=(ok,statusCode=409)=>{if(!ok)throw Object.assign(Error('La ficha cambió o no se pudo confirmar la baja.'),{statusCode});};
const key=s=>typeof s==='string'&&/^[-_a-zA-Z0-9]{1,128}$/.test(s)&&!['constructor','prototype','__proto__'].includes(s);
const base='sisventas/',modern=base+'credencialesPorCliente',legacy=base+'credenciales',lock='sv_client_group_fence';
const allowed=p=>/^sisventas\/(?:clientes|clientes_unificados|clientes_unificados_indice|credenciales|credencialesPorCliente)\/[-a-zA-Z0-9_]+(?:\/[-a-zA-Z0-9_]+)*$/.test(p)||/^sv_client_(?:accounts|history)\/v1\//.test(p);
function create({databaseURL,databaseId,cutId,store,accessToken,fetchImpl=fetch,now=Date.now}){
 const url=new URL(databaseURL);
 check((url.protocol==='https:'&&url.hostname.split('.')[0]===databaseId&&!url.search||url.protocol==='http:'&&url.hostname==='127.0.0.1'&&databaseId.startsWith('demo-')&&url.searchParams.get('ns')===databaseId)&&url.pathname==='/'&&!url.username&&!url.password);
 const leases=new WeakMap();
 async function write(path,method,body,auth,id,fence,stage){
  const endpoint=new URL(url);endpoint.pathname='/'+path+'.json';
  endpoint.searchParams.set('print','silent');
  endpoint.searchParams.set('auth_variable_override',JSON.stringify({uid:'sv-client-group-v4',token:{svGroupStage:stage,svGroupActor:auth.uid,svGroupRevision:auth.policy.indiceRevision,svGroupFence:fence,svGroupId:id,svGroupCut:cutId}}));
  const response=await fetchImpl(endpoint,{method,headers:{Authorization:'Bearer '+await accessToken(),'Content-Type':'application/json'},body:method==='DELETE'?undefined:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
  await response.body?.cancel();check(response.ok,response.status===403||response.status===401?409:503);
 }
 async function snapshot({auth,databaseId:db,cutId:cut,id,action}){
  check(db===databaseId&&cut===cutId&&key(id)&&key(auth.uid));
  const fence=randomUUID(),journalPath='sv_client_group_operations/v1/'+id;
  const lease={id,fence,actor:auth.uid,cutId,expiresAt:now()+30000};
  const protect=action==='confirm';
  const cache=new Map();
  async function read(path){
   check(path&&typeof path==='string'&&!path.startsWith('/')&&!path.includes('..'));
   if(!cache.has(path))cache.set(path,Promise.resolve(store.read(path)));
   return structuredClone(await cache.get(path));
  }
  let locked=false;
  async function release(){
   if(!locked)return;
   locked=false;
   await write(lock,'DELETE',null,auth,id,fence,'release').catch(()=>{});
  }
  // La vista previa no detiene a otros operadores. Sólo confirmar toma exclusión.
  async function originals(roots,target){
   check(same(roots,Scope.roots)&&key(target?.groupKey));
   if(protect){
    lease.expiresAt=now()+30000;
    await write(lock,'PUT',lease,auth,id,fence,'acquire');locked=true;
    const prior=await read(journalPath);cache.clear();
    const [current,role,policy]=await Promise.all([read(journalPath),read('sv_chat_roles/'+auth.uid),read('sv_permisos/admin')]);
    check(same(prior,current)&&same(role,auth.role)&&same(policy,auth.policy),409);
   }
   const originals={};
   // No descargar credenciales de terceros. Las dos claves admitidas son la
   // clave interna y el código anterior. El plan comprueba titulares ambiguos.
   const paths=roots.filter(p=>p!==legacy&&p!==modern);
   let at=0;
   await Promise.all(Array.from({length:6},async()=>{while(at<paths.length){
    const path=paths[at++],value=await read(path);
    check(value!==undefined);originals[path]=value??{};
   }}));
   const clients=originals[base+'clientes'],group=originals[base+'clientes_unificados'][target.groupKey];
   check(Array.isArray(group?.legacyFbKeys)&&group.legacyFbKeys.length&&group.legacyFbKeys.every(key));
   const members=target.scope==='grupo'?group.legacyFbKeys:[target.clientKey];
   check(members.every(k=>key(k)&&group.legacyFbKeys.includes(k)&&Object.hasOwn(clients,k)));
   originals[modern]={};originals[legacy]={};
   const aliases=new Map();
   for(const [k,c] of Object.entries(clients)){
    for(const v of [k,c.id,c.codigo])if(v!=null&&v!==''){
     const alias=String(v);if(!aliases.has(alias))aliases.set(alias,new Set());aliases.get(alias).add(k);
    }
   }
   const queries=[];
   for(const k of members){
    const row=clients[k];
    for(const alias of new Set([k,row.id,row.codigo].filter(v=>v!=null&&v!=='').map(String))){
     check(key(alias)&&aliases.get(alias)?.size===1);
     for(const root of [modern,legacy])queries.push({k,alias,root});
    }
   }
   let i=0;
   await Promise.all(Array.from({length:6},async()=>{while(i<queries.length){
    const {k,alias,root}=queries[i++],rows=await read(root+'/'+alias);
    if(rows===null)continue;
    check(alias===(root===modern?k:String(clients[k].id||clients[k].codigo||k)));
    check(rows&&typeof rows==='object'&&!Array.isArray(rows)&&Object.keys(rows).length>0&&Object.keys(rows).every(key));
    for(const item of Object.values(rows))check(item&&typeof item==='object'&&!Array.isArray(item)&&
      [item.clienteFbKey,item.fbKeyCliente,item.clienteKey,item.owner].every(v=>v==null||v===k)&&
      [item.clienteId,item.idCliente].every(v=>v==null||aliases.get(String(v))?.size===1&&aliases.get(String(v)).has(k)));
    originals[root][alias]={owner:k,count:Object.keys(rows).length,exclusive:true,revision:digest({root,alias,rows})};
   }}));
   view.revision=Number.parseInt(digest(originals).slice(0,12),16)+1;
   return {exhaustive:true,manifestSchema:1,credentialOwnersVerified:true,dependenciesVerified:true,originals,revision:view.revision};
  }
  const view={databaseId,cutId,auth,revision:1,exclusive:protect,read,originals,release};
  leases.set(view,{journalPath,action,fence,id,locked:()=>locked,done:()=>{locked=false;},lease});return view;
 }
 async function compareAndCommit({view,auth,previous,journalPath,patch,revision,databaseId:db,cutId:cut}){
  const item=leases.get(view);leases.delete(view);
  check(item&&db===databaseId&&cut===cutId&&revision===view.revision&&same(auth,view.auth)&&journalPath===item.journalPath);
  const entry=patch[journalPath],keys=Object.keys(patch);
  check(entry?.id===item.id&&entry.actorUid===auth.uid&&entry.cutId===cutId&&entry.databaseId===db);
  const committed=entry.status==='committed';
  if(committed){
   check(item.locked()&&item.lease.expiresAt>now()&&previous?.status==='prepared'&&entry.reviewHash===previous.reviewHash&&
    keys.length>1&&keys.every(p=>p===journalPath||allowed(p)));
   await write('','PATCH',{...patch,[lock]:null},auth,item.id,item.fence,'commit');item.done();
  }else{
   check(keys.length===1&&((!previous&&entry.status==='prepared'&&item.action==='preview')||
    (previous?.status==='prepared'&&entry.reviewHash===previous.reviewHash&&['cancelled','stale'].includes(entry.status))));
   await write(journalPath,'PUT',entry,auth,item.id,item.fence,entry.status);
  }
  return {committed:true,id:item.id,patchHash:digest(patch)};
 }
 return Object.freeze({databaseURL,cutId,snapshot,compareAndCommit,protocol:'client-group-fenced-v1'});
}
module.exports={create};
