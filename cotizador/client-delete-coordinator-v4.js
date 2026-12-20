'use strict';
// Ensayo privado. Único escritor de esta base ficticia. No hay ruta HTTP o SDK.
const {DatabaseSync}=require('node:sqlite');
const {randomUUID}=require('node:crypto');
const fs=require('node:fs'),path=require('node:path');
const {isDeepStrictEqual:same}=require('node:util');
const {createLaborGuard,digest,child,put,parts}=require('./labor-guard');
const Plan=require('./local-admin-delete-plan-v4');
const {check}=Plan;
const {manifestSeed}=require('./client-delete-provider-v4');
const C=require('../js/core/v4/admin-delete-controller');
const key=s=>typeof s==='string'&&/^[-_a-zA-Z0-9]{1,128}$/.test(s)&&!['constructor','prototype','__proto__'].includes(s);
const Snapshot=require("./client-delete-snapshot-v4");
function open({mode,directory,session,seed,vault=path.join(directory,"vault"),checkpoint=()=>{}}){
 check(mode==='v4-fictional'&&path.isAbsolute(directory)&&typeof session==='function','lab');
 const bound=session(),identity=structuredClone(bound);
 const uid=identity.uid;
 check(key(uid)&&identity.authUid===uid&&identity.active===true&&identity.role==='admin'&&
  identity.impersonating===false&&!identity.viewing&&!identity.passwordChangeRequired&&
  (!identity.realUid||identity.realUid===uid)&&Number.isSafeInteger(identity.permissionRevision)&&identity.permissionRevision>0&&key(identity.sessionId)&&Number.isSafeInteger(identity.accessVersion)&&identity.accessVersion>0,'identity');
 const file=path.join(directory,'client-coordinator.sqlite');
 if(seed!==undefined){
  check(seed.kind===mode&&seed.data?.sisventas,'seed');
  const data=seed.data.sisventas;
  manifestSeed({kind:mode,originals:{'sisventas/clientes':data.clientes,
   'sisventas/credenciales':data.credenciales,'sisventas/credencialesPorCliente':data.credencialesPorCliente}});
  fs.mkdirSync(directory,{recursive:true,mode:0o700});
  fs.closeSync(fs.openSync(file,'wx',0o600));
 }
 check(fs.lstatSync(file).isFile(),'database');
 const db=new DatabaseSync(file);
 let busy=false,closed=false,retired=false;
 const readValue=(table,k)=>{
  const row=db.prepare('SELECT body,hash FROM '+table+' WHERE k=?').get(k);
  if(!row)return null;
  const value=JSON.parse(row.body);check(digest(value)===row.hash,'integrity');return value;
 };
 function insert(table,k,value){
  db.prepare('INSERT INTO '+table+' VALUES(?,?,?)').run(k,JSON.stringify(value),digest(value));
 }
 function locate(p){
  const names=parts(p),size=names[0]==='sisventas'||names[0]==='sv_labor_receipts'?2:1;
  check(names.length>=size&&names.length>0,'root-read');
  return [names.slice(0,size).join('/'),names.slice(size)];
 }
 function read(p){
  const [root,rest]=locate(p);
  return child(readValue('records',root),rest);
 }
 function write(p,v){
  const [root,rest]=locate(p);
  const next=rest.length?put(readValue('records',root),rest,v):v;
  if(root.startsWith('sv_labor_receipts/'))check(rest.length===0&&next,'receipt');
  else db.prepare('DELETE FROM records WHERE k=?').run(root);
  if(next!=null)insert('records',root,next);
 }
 let databaseId;
 try{
  db.exec('PRAGMA synchronous=FULL; PRAGMA busy_timeout=0;');
  if(seed!==undefined){
   db.exec('BEGIN IMMEDIATE');
   for(const table of ['meta','records','reviews','cancelled','archives'])
    db.exec('CREATE TABLE '+table+'(k TEXT PRIMARY KEY, body TEXT NOT NULL, hash TEXT NOT NULL)');
   insert('meta','databaseId',randomUUID());
   for(const [root,domain]of Object.entries(seed.data)){
    if(['sisventas','sv_labor_receipts'].includes(root)){
     for(const [k,v]of Object.entries(domain)){check(key(k),'branch');insert('records',root+'/'+k,v);}
    }else{check(key(root)&&root!=='sv_labor_guard','branch');insert('records',root,domain);}
   }
   actor();db.exec('COMMIT');
  }
  databaseId=readValue('meta','databaseId');check(key(databaseId),'database');
 }catch(e){db.close();throw e;}
 function actor(){
  check(!retired&&!closed&&session()===bound&&same(identity,bound),'session');
  const user=read('sv_chat_roles/'+uid),reset=read('sv_access_resets/'+uid),cfg=read('sv_permisos/admin');
  check(user?.activo===true&&user.rol==='admin'&&reset?.version===identity.accessVersion&&!reset.required&&
   cfg?.indiceVersion===2&&cfg.indiceRevision===identity.permissionRevision&&
   cfg.indiceModulos?.clientes===true&&cfg.acciones?.clientes?.eliminar===true&&
   cfg.bloqueados?.clientes!==true&&!Object.values(cfg.bloqueados||{}).includes('clientes'),'authority');
  return {uid,role:'admin',impersonating:false,permissionRevision:cfg.indiceRevision,canDeleteClient:true};
 }
 function current(){
  try{actor();return true;}catch{retired=true;return false;}
 }
 if(!current()){db.close();throw Error('Sesión no autorizada');}
 function version(){return readValue('meta','head')||databaseId;}
 function authorize(review){
  const live=actor();
  check(same(review.actor,live)&&review.databaseId===databaseId&&review.accessVersion===identity.accessVersion,'owner');
 }
 function status(review){
  authorize(review);
  const ref={id:review.id,reviewHash:digest(review)};
  const receipt=read('sv_labor_receipts/'+review.id);
  if(!receipt)return {...ref,status:readValue('cancelled',review.id)?'cancelled':version()===review.cutId?'prepared':'stale'};
  const archive=readValue('archives',review.id);
  check(receipt.actorUid===uid&&receipt.digest===ref.reviewHash&&receipt.result.id===review.id&&
   archive?.reviewHash===ref.reviewHash&&digest(archive.originals)===review.sourceHash&&
   receipt.result.backupHash===(archive.snapshotHash?Snapshot.proof({...ref,uid},archive.snapshotHash):digest(archive)),'receipt');
  return {...ref,status:'committed',cutId:receipt.result.cutId,backupHash:receipt.result.backupHash,receiptHash:digest(receipt)};
 }
 function coverage(){
  check(read('sv_labor_config/ready')===true,'coordination');
  for(const [domain,path,schema] of [
   ['client_accounts','coverage/all',1],['client_history','state',1],['commercial_pages','coverage',1],
   ['sale_delete_relations','coverage',2],['sale_financial_dependencies','coverage',1]
  ]){
   const base='sv_'+domain,row=read(base+'/v1/'+path);
   check(row?.ready===true&&row.schema===schema&&key(row.generation),'coverage-'+domain);
   if(domain.startsWith('sale_')){
    if(domain==='sale_financial_dependencies')check(row.unresolved===0,'unresolved');
   }else{
    const cfg=read(base+'_config');
    check(cfg?.ready===true&&cfg.schema===1&&cfg.generation===row.generation,'generation');
   }
  }
 }
 async function plan(review){
  coverage();
  authorize(review);
  check(version()===review.cutId,'revision');
  const originals={};
  // No se autoriza la baja de ventas. No se inspeccionan recibos de terceros.
  for(const p of Plan.roots)originals[p]=p==='sv_labor_receipts'?{}:read(p)??{};
  const raw=manifestSeed({kind:mode,originals}).originals;
  const data=await Plan.build({raw,actor:review.actor,databaseId,cutId:review.cutId,operation:review});
  check(Object.keys(data.patch).length===0,'scope');
  return {originals,raw,data};
 }
 async function confirm(review){
  const prior=status(review);
  if(prior.status!=='prepared')return prior;
  const {id}=review,reviewHash=digest(review),cutId=randomUUID();
  let lock;
  const store={
   read:async p=>read(p),exists:async p=>read(p)!=null,
   acquire:async lease=>{
    check(db.isTransaction&&!lock&&lease.actorUid===uid&&lease.opId===id&&lease.digest===reviewHash,'lease');
    authorize(review);lock=lease;
   },
   abort:async()=>{lock=null;},
   commit:async(patch,lease)=>{
    check(db.isTransaction&&same(lock,lease)&&lease.expiresAt>Date.now()&&version()===review.cutId,'fence');
    authorize(review);
    const receipt=patch['sv_labor_receipts/'+id];
    check(receipt?.fence===lease.fence&&receipt.digest===reviewHash&&receipt.actorUid===uid&&patch.sv_labor_guard===null,'receipt');
    for(const [p,v] of Object.entries(patch)){
     if(p==='sv_labor_guard')continue;
     check(/^sisventas\/(clientes|clientes_unificados|clientes_unificados_indice|credenciales|credencialesPorCliente)\//.test(p)||
      p.startsWith('sv_client_accounts/v1/')||p==='sv_labor_receipts/'+id,'destination');
     write(p,v);
    }
    db.prepare('DELETE FROM meta WHERE k=?').run('head');insert('meta','head',cutId);
    checkpoint('staged');authorize(review);
    Snapshot.verify(vault,{...status(review),uid});
    check(lease.expiresAt>Date.now(),'commit');
   }
  };
  const guard=createLaborGuard({store,clientAccounts:true,clientHistory:true,commercialPages:true,
   saleFinancialDependencies:true,saleDeleteRelations:true,operationalSummaries:true});
  await guard.run({...review.actor,mode:'user',claims:{uid,svAccessVersion:identity.accessVersion},opId:id,
   operation:'v4-fictional-client-delete',transportDigest:reviewHash},async scope=>{
   const {originals,raw,data}=await plan(review);
   check(digest(originals)===review.sourceHash&&same(data.counts,review.counts),'source');
   const snapshotHash=await Snapshot.capture({file,vault,review});
   checkpoint('snapshot');authorize(review);
   const archive={reviewHash,originals,snapshotHash};
   insert('archives',id,archive);
   const stored=readValue('archives',id);
   check(same(stored,archive),'backup');
   const backup=manifestSeed({kind:mode,originals:stored.originals}).originals;
   check(same(raw,backup),'backup');
   const patch=data.finish({databaseId,cutId:review.cutId,id,raw:backup});
   await scope.update(patch);
   scope.beforeCommit(()=>authorize(review));
   return {id,cutId,backupHash:Snapshot.proof({id,reviewHash,uid},stored.snapshotHash)};
  });
  return status(review);
 }
 function authorizedReview(payload){
  const t=C.ticket(payload);check(same(t,payload),'ticket');
  const review=readValue('reviews',t.id);
  check(review&&digest(review)===t.reviewHash,'ticket');
  authorize(review);
  return review;
 }
 function authorizePending(payload){
  if(busy||!current())return false;
  try{authorizedReview(structuredClone(payload));return current();}catch{return false;}
 }
 async function send(action,payload){
  check(!busy&&current(),'busy');
  busy=true;
  try{
   db.exec('BEGIN IMMEDIATE');
   const profile=actor();
   let result;
   if(action==='preview'){
    const {target,reverseSales}=C.input(payload);
    check(target.scope!=='venta'&&!reverseSales.length,'client-only');
    const review={id:randomUUID(),databaseId,cutId:version(),target,reverseSales,actor:profile,accessVersion:identity.accessVersion};
    const {originals,data}=await plan(review);
    review.sourceHash=digest(originals);review.counts=data.counts;
    insert('reviews',review.id,review);
    result={id:review.id,reviewHash:digest(review),target,reverseSales,counts:data.counts,stock:[]};
   }else{
    const review=authorizedReview(payload);
    if(action==='confirm')result=await confirm(review);
    else{
     check(['backup','resolve','cancel'].includes(action),'action');
     result=status(review);
     if(action==='backup'){
      check(result.status==='committed','backup');
      if(readValue('archives',review.id).snapshotHash)Snapshot.verify(vault,{...result,uid});
     }
     if(action==='cancel'&&result.status==='prepared'){
      insert('cancelled',review.id,C.ticket(payload));result=status(review);
     }
    }
   }
   check(current(),'session');
   db.exec('COMMIT');
   if(action==='confirm')checkpoint('committed');
   return result;
  }catch(e){if(db.isTransaction)db.exec('ROLLBACK');throw e;}
  finally{busy=false;}
 }
 return Object.freeze({databaseId,uid,current,authorizePending,send,close(){check(!busy,'busy');closed=true;if(db.isOpen)db.close();}});
}
module.exports={open};
