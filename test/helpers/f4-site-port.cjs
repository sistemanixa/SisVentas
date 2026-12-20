'use strict';
// Sólo el laboratorio demoSites. El plan de grupo certifica ausencia de actividad
// del conjunto; este puerto nunca acepta un destino ni un delta enviados por UI.
const {isDeepStrictEqual:same}=require('node:util');
const {randomUUID}=require('node:crypto');
const {realpathSync}=require('node:fs');
const {digest,child}=require('../../cotizador/labor-guard');
const Plan=require('../../cotizador/local-admin-delete-plan-v4');
const Directory=require('../../cotizador/client-account-directory');
const Store=require('../../cotizador/purchase-receipt-sqlite-v4');
const {base}=require('./oc-integral-sqlite.cjs');
const Group=require('./f4-group-contract.cjs');
const Controller=require('../../js/core/v4/admin-delete-controller');
const check=v=>{if(!v)throw Error('F4_SITE_REVIEW');};
const ids=['demoMain','demoSecond','demoKeep'],prefix='_local_f4/site/';
const slot='_local_f4/plan/demoSites',valid='_local_f4/valid';
const group='sisventas/clientes_unificados/demoSites';
const clients='sisventas/clientes/',index='sisventas/clientes_unificados_indice/';
const target=k=>({scope:'domicilio',groupKey:'demoSites',clientKey:k});
const record=id=>prefix+'reviews/'+id,archive=id=>prefix+'archives/'+id,receipt=id=>'sv_labor_receipts/'+id;
const currentRow=v=>JSON.parse(v.read(slot));
const points=(v,paths)=>Object.fromEntries(paths.map(p=>[p,v.read(p)]));
function authorize(v,actor,authority){
 const profile=v.read('sv_chat_roles/u'),reset=v.read('sv_access_resets/u'),cfg=v.read('sv_permisos/admin');
 check(actor.uid==='u'&&actor.authUid==='u'&&actor.accessVersion===1&&actor.sessionId&&!actor.viewing&&!actor.impersonating&&!actor.passwordChangeRequired);
 check(profile.activo===true&&profile.rol==='admin'&&reset.version===1&&!reset.required);
 check(cfg.indiceRevision===authority.permissionRevision&&authority.stamp===digest([profile,reset,cfg,actor]));
}
function live(v,actor){
 const row=currentRow(v);
 authorize(v,actor,row.authority);
 check(same(row.target,Group.target)&&v.read(valid)===true&&v.read('sv_labor_guard')===null);
 check(digest(points(v,row.paths))===row.beforeHash);
 return row;
}
function directory(raw){
 return Directory.prepare({clients:raw['sisventas/clientes'],structures:raw['sisventas/clientes_unificados'],index:raw['sisventas/clientes_unificados_indice']});
}
function expected(v,k){
 const g=v.read(group),link=v.read(index+k),row=v.read(clients+k);
 check(g.principalLegacyFbKey==='demoMain'&&same([...g.legacyFbKeys].sort(),[...ids].sort())&&g.cantidadSedes===3);
 check(link.clienteKey==='demoSites'&&link.sedeKey==='sede_'+k&&g.sedes[link.sedeKey].legacyFbKey===k);
 check(row.activo===false&&row.activoRevision===2&&row.id===g.sedes[link.sedeKey].legacyId);
 const patch={[group+'/sedes/'+link.sedeKey]:null,[group+'/cantidadSedes']:2};
 if(k==='demoMain'){
  patch[clients+k+'/dir']=null;patch[clients+k+'/direccion']=null;
  patch[index+k]={clienteKey:'demoSites',sinDomicilio:true};
  patch['sisventas/credencialesPorCliente/demoMain']=null;
 }else{
  patch[clients+k]=null;patch[index+k]=null;
  patch[group+'/legacyFbKeys']=g.legacyFbKeys.filter(x=>x!==k);
  if(k==='demoSecond')patch['sisventas/credenciales/102']=null;
 }
 return patch;
}
// Invocar una vez después de Point.install con la misma semilla ya cotejada.
// Sólo se conservan los deltas y huellas. No se copian las colecciones.
async function prepareSites({file,kind,initial,session,storeFactory=Store.open}){
 check(kind==='v4-fictional');
 const seed=structuredClone(initial),actor=structuredClone(session());
 const raw=Object.fromEntries(Plan.roots.map(p=>[p,child(seed,p.split('/'))??{}]));
 Group.checkOwners(raw);
 const who=Plan.rights({uid:actor.uid,role:'admin',permissionRevision:seed.sv_permisos.admin.indiceRevision,impersonating:false,canDeleteClient:true});
 const before=directory(raw),templates={};
 for(const k of ids){
  const args={databaseId:base,cutId:randomUUID()},id=randomUUID();
  const plan=await Plan.build({...args,actor:who,raw,operation:{id,target:target(k),reverseSales:[]}});
  check(!Object.keys(plan.patch).length&&plan.counts.domicilios===1&&plan.counts.clientes===Number(k!=='demoMain'));
  const patch=plan.finish({...args,id,raw:structuredClone(raw)});
  const after=directory(Plan.apply(raw,patch)),derived={};
  for(const p of new Set([...Object.keys(before),...Object.keys(after)])){
   if(!Object.hasOwn(after,p))derived[p]=null;
   else check(same(before[p],after[p]));
  }
  templates[k]={patch,derived,counts:plan.counts};
 }
 const store=storeFactory(file,base);
 try{
  store.atomic(tx=>{
   const row=live(tx,actor);
   check(row.seedHash===digest(seed)&&!row.originalSeed&&row.source===digest(raw));
   for(const k of ids){
    const {patch,derived,counts}=templates[k];
    check(same(patch,expected(tx,k))&&tx.read(prefix+'plan/'+k)===null);
    check(Object.keys(derived).every(p=>row.paths.includes(p)&&p.startsWith('sv_client_accounts/v1/directory/')));
    tx.write(prefix+'plan/'+k,JSON.stringify({seedHash:row.seedHash,patch:{...patch,...derived},counts}));
   }
   check(same(session(),actor));
  });
 }finally{store.close();}
}
function open({file,kind,session,storage,clientKey:k,storeFactory=Store.open,checkpoint=()=>{}}){
 check(kind==='v4-fictional'&&ids.includes(k));
 const actor=structuredClone(session()),store=storeFactory(file,base);
 let closed=false,issued=null;
 const current=()=>!closed&&same(session(),actor);
 function plan(v,id){
  const row=live(v,actor),template=JSON.parse(v.read(prefix+'plan/'+k));
  check((row.originalSeed??row.seedHash)===template.seedHash);
  const patch=expected(v,k);
  for(const [p,value] of Object.entries(template.patch)){
   if(p.startsWith('sv_client_accounts/v1/directory/')){
    check(k!=='demoMain'&&value===null&&row.paths.includes(p)&&p.endsWith('/'+k));
    patch[p]=null;
   }
  }
  check(same(patch,template.patch));
  const old=points(v,Object.keys(patch));
  check(Object.values(old).every(x=>x!==null));
  const review={id,target:target(k),authority:row.authority,counts:template.counts,revision:digest(row),oldHash:digest(old),patchHash:digest(patch)};
  return {review,old,patch};
 }
 function saved(v,t,review){
  const ack=v.one(t.id),r=v.read(receipt(t.id)),stored=JSON.parse(v.read(archive(t.id)));
  if(!ack){check(!r&&!stored);return null;}
  check(ack.operationId===t.id&&ack.hash===digest(stored)&&ack.receiptHash===digest(r));
  check(same(stored.review,review)&&digest(stored.old)===review.oldHash&&digest(stored.patch)===review.patchHash);
  check(r.actorUid===actor.uid&&r.digest===t.reviewHash&&r.result.id===t.id&&r.result.backupHash===ack.hash);
  return {...t,status:'committed',cutId:r.result.cutId,backupHash:ack.hash,receiptHash:ack.receiptHash};
 }
 function authorizedReview(v,t){
  const review=JSON.parse(v.read(record(t.id)));
  check(digest(review)===t.reviewHash&&review.id===t.id&&same(review.target,target(k)));
  authorize(v,actor,review.authority);
  return review;
 }
 function dispatch(v,action,input){
  if(action==='preview'){
   check(same(input,{target:target(k),reverseSales:[]}));
   const id=randomUUID(),{review}=plan(v,id);
   issued={id,reviewHash:digest(review)};
   v.write(record(id),JSON.stringify(review));
   return {...issued,target:target(k),counts:review.counts,reverseSales:[],stock:[]};
  }
  const t=Controller.ticket(input);
  check(same(t,input));
  const review=authorizedReview(v,t);
  const result=saved(v,t,review);
  if(result)return result;
  check(action!=='backup');
  const cancel=prefix+'cancel/'+t.id;
  if(v.read(cancel)===t.reviewHash)return {...t,status:'cancelled'};
  if(action==='cancel'){v.write(cancel,t.reviewHash);return {...t,status:'cancelled'};}
  if(v.read(valid)!==true||digest(currentRow(v))!==review.revision)return {...t,status:'stale'};
  const fresh=plan(v,t.id);
  check(same(fresh.review,review));
  if(action==='resolve')return {...t,status:'prepared'};
  check(action==='confirm'&&same(issued,t));
  const hash=digest(fresh),r={actorUid:actor.uid,digest:t.reviewHash,fence:randomUUID(),confirmedAt:Date.now(),
   result:{id:t.id,cutId:randomUUID(),backupHash:hash}};
  v.write(archive(t.id),JSON.stringify(fresh));
  for(const [p,value] of Object.entries(fresh.patch))v.write(p,value);
  v.write(receipt(t.id),r);v.insert({operationId:t.id,hash,receiptHash:digest(r)});
  checkpoint('staged');
  check(v.read(valid)===false&&same(points(v,Object.keys(fresh.patch)),fresh.patch));
  authorize(v,actor,review.authority);
  return saved(v,t,review);
 }
 async function send(action,payload){
  check(current()&&['preview','confirm','cancel','resolve','backup'].includes(action));
  const request=structuredClone(payload);
  const run=v=>{const result=dispatch(v,action,request);check(current());return result;};
  if(action==='resolve'||action==='backup'){
   const v=store.snapshot();try{return run(v);}finally{v.close();}
  }
  const result=store.atomic(run);
  if(action==='confirm'&&result.status==='committed')checkpoint('committed');
  return result;
 }
 const databaseId='f4-site-'+digest([realpathSync(file),k]);
 function authorizePending(t){
  if(!current())return false;
  const v=store.snapshot();
  try{
   authorizedReview(v,t);
   return current();
  }finally{v.close();}
 }
 const port=Object.freeze({databaseId,uid:actor.uid,current,send,storage,authorizePending});
 return {port,close(){if(!closed){closed=true;store.close();}}};
}
module.exports={open,prepareSites};
