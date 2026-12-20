'use strict';
// Ensayo local. El anfitrión fija sesión, base y bóveda. El solicitante sólo aporta un ticket.
const fs=require('node:fs'),path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const {isDeepStrictEqual:same}=require('node:util');
const {digest}=require('./labor-guard');
const Plan=require('./local-admin-delete-plan-v4');
const {check}=Plan;
const {manifestSeed}=require('./client-delete-provider-v4');
const Snapshot=require('./client-delete-snapshot-v4');
const {open}=require('./client-delete-coordinator-v4');
const {ticket}=require('../js/core/v4/admin-delete-controller');
const mode='v4-fictional';
const denied=()=>Object.assign(Error('No se pudo autorizar la recuperación.'),{code:'SV_RESTORE_DENIED'});
function read(db,table,k){
 const row=db.prepare('SELECT body,hash FROM '+table+' WHERE k=?').get(k);
 if(!row)return null;
 const value=JSON.parse(row.body);
 check(digest(value)===row.hash,'integrity');
 return value;
}
// Una sola lectura SQLite sobre la bóveda. Ninguna base intermedia en disco.
function snapshotIdentity(file){
 const stat=fs.lstatSync(file,{bigint:true});
 check(stat.isFile()&&['-wal','-shm','-journal'].every(suffix=>!fs.existsSync(file+suffix)),'snapshot');
 return [stat.dev,stat.ino,stat.size,stat.mtimeNs,stat.ctimeNs];
}
function loadRecords(vault,proof,onRead){
 const ref={...proof.receipt,uid:proof.uid};
 check(/^[a-f0-9]{64}$/.test(ref.backupHash),'snapshot');
 const file=path.join(vault,ref.backupHash+'.sqlite');
 const identity=snapshotIdentity(file);
 const db=new DatabaseSync(file,{readOnly:true});
 try{
  db.exec('PRAGMA temp_store=MEMORY; PRAGMA query_only=ON; BEGIN');
  check(db.prepare('PRAGMA journal_mode').get().journal_mode==='delete','journal');
  check(read(db,'meta','databaseId')===proof.databaseId,'database');
  const review=read(db,'reviews',proof.ref.id);
  check(digest(review)===proof.ref.reviewHash&&review.accessVersion===proof.accessVersion&&
   review.actor.uid===proof.uid&&review.actor.permissionRevision===proof.permissionRevision,'review');
  const records=Object.fromEntries(db.prepare('SELECT k FROM records').all().map(({k})=>[k,read(db,'records',k)]));
  onRead();
  Snapshot.verify(vault,ref);
  check(same(snapshotIdentity(file),identity),'changed');
  return {records,review};
 }finally{db.close();}
}
async function examine({records,review},proof){
 const originals=Object.fromEntries(Plan.roots.map(p=>[p,p==='sv_labor_receipts'?{}:records[p]??{}]));
 check(digest(originals)===review.sourceHash,'source');
 const raw=manifestSeed({kind:mode,originals}).originals;
 const args={databaseId:proof.databaseId,cutId:review.cutId};
 const plan=await Plan.build({...args,raw,actor:review.actor,operation:review});
 check(same(plan.patch,{})&&same(plan.counts,review.counts),'scope');
 plan.finish({...args,id:review.id,raw:structuredClone(raw)});
 // Auditar también las fichas ajenas que el plan de baja no seleccionó.
 const groups=raw['sisventas/clientes_unificados'],links=raw['sisventas/clientes_unificados_indice'];
 const clients=raw['sisventas/clientes'];
 for(const [key,g] of Object.entries(groups)){
  const members=new Set(g.legacyFbKeys),sites=new Set();
  check(members.size===g.legacyFbKeys.length&&members.has(g.principalLegacyFbKey),'members');
  for(const id of members){
   const c=clients[id],link=links[id];
   check(c&&link?.clienteKey===key,'link');
   if(link.sinDomicilio===true){
    check(id===g.principalLegacyFbKey&&!link.sedeKey&&!c.dir&&!c.direccion,'anchor');
    continue;
   }
   check(!c.clientePrincipalFbKey||(id!==g.principalLegacyFbKey&&c.clientePrincipalFbKey===g.principalLegacyFbKey),'parent');
   const site=g.sedes?.[link.sedeKey];
   check(site?.legacyFbKey===id&&String(site.legacyId??'')===String(c.id??'')&&
    (site.direccion||'')===(c.dir||c.direccion||''),'site');
   sites.add(link.sedeKey);
  }
  check(sites.size===g.cantidadSedes&&sites.size===Object.keys(g.sedes||{}).length,'coverage');
 }
 for(const [id,link] of Object.entries(links))check(groups[link.clienteKey]?.legacyFbKeys.includes(id),'orphan');
 const directory=require('./client-account-directory').prepare({clients,index:links,structures:groups});
 const {put,parts}=require('./labor-guard');
 let expected={};
 for(const [p,value] of Object.entries(directory))expected=put(expected,parts(p),value);
 const norm=require('./payment-membership-index').normalizeRtdb;
 check(same(norm(expected.sv_client_accounts?.v1?.directory),norm(records.sv_client_accounts?.v1?.directory)),'directory');
 return records;
}
function openTrial({kind,directory,session,vault=path.join(directory,'vault'),checkpoint=()=>{},onRead=()=>{}}){
 check(kind===mode,'trial');
 const host=open({mode,directory,session,vault});
 const issued=new WeakMap(),file=path.join(directory,'client-coordinator.sqlite');
 function pinned(ref,receipt,fn){
  const db=new DatabaseSync(file,{readOnly:true});
  try{
   db.exec('BEGIN');
   const review=read(db,'reviews',ref.id),head=read(db,'meta','head');
   const live=read(db,'records','sv_labor_receipts/'+ref.id);
   check(host.current()&&read(db,'meta','databaseId')===host.databaseId,'session');
   check(head&&digest(review)===ref.reviewHash&&digest(live)===receipt.receiptHash,'receipt');
   const proof={databaseId:host.databaseId,uid:host.uid,accessVersion:review.accessVersion,
    permissionRevision:review.actor.permissionRevision,sourceCut:review.cutId,head,ref,receipt};
   return fn(proof);
  }finally{db.close();}
 }
 async function prepare(input){
  try{
   const ref=ticket(input),receipt=await host.send('backup',ref);
   return pinned(ref,receipt,proof=>{
    const handle=Object.freeze({id:ref.id,revision:proof.head,sourceCut:proof.sourceCut});
    issued.set(handle,proof);return handle;
   });
  }catch{throw denied();}
 }
 async function recover(handle){
  const proof=issued.get(handle);issued.delete(handle);
  check(proof,'review');
  const {ref}=proof;
  try{
   const verified=await host.send('backup',ref);
   const copy=pinned(ref,verified,fresh=>{
    check(same(fresh,proof),'stale');
    return loadRecords(vault,proof,onRead);
   });
   const records=await examine(copy,proof);
   await checkpoint('verified');
   const renewed=await host.send('backup',ref);
   return pinned(ref,renewed,fresh=>{
    check(same(fresh,proof),'stale');
    return {id:ref.id,revision:proof.head,sourceCut:proof.sourceCut,records};
   });
  }catch{throw denied();}
 }
 return Object.freeze({prepare,recover,close:host.close});
}
module.exports={openTrial};
