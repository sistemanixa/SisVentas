'use strict';
const {isDeepStrictEqual:same}=require('node:util');
const {digest}=require('./labor-guard');
const Accounts=require('./client-account-projections');
const History=require('./client-history-projections');
const Scope=require('./client-scope-plan-v4');
const check=ok=>{if(!ok)throw Object.assign(Error('El corte coordinado de Clientes requiere revisión.'),{statusCode:409});};
// snapshot() returns a pinned revision. compareAndCommit must compare the journal,
// permissions, session and the complete revision including all dependency writers.
function create({databaseURL,cutId,source}){
 check(source?.databaseURL===databaseURL&&source.cutId===cutId&&typeof source.snapshot==='function'&&
  typeof source.compareAndCommit==='function'&&source.protocol==='client-group-fenced-v1');
 async function transact({databaseId,cutId:requested,id,action,auth},work){
  check(requested===cutId);
  const journalPath='sv_client_group_operations/v1/'+id;
  const view=await source.snapshot({databaseId,cutId,id,action,auth:structuredClone(auth)});
  check(view?.databaseId===databaseId&&view.cutId===cutId&&Number.isSafeInteger(view.revision)&&view.revision>0&&
   (view.exclusive===true||action!=='confirm')&&same(view.auth,auth)&&typeof view.read==='function');
  const raw=async path=>{const value=await view.read(path);check(value!==undefined);return value;};
  const previous=await raw(journalPath);
  let sent=false,snapshot;
  try{return await work({
   journal:()=>structuredClone(previous),
   async readCut(roots,target){
    check(same(roots,Scope.roots)&&typeof view.originals==='function');
    const cut=await view.originals(roots,target);
    check(cut?.exhaustive===true&&cut.revision===view.revision&&cut.manifestSchema===1&&
     cut.credentialOwnersVerified===true&&cut.dependenciesVerified===true);
    snapshot={databaseId,cutId,exhaustive:true,originals:cut.originals};
    return {...snapshot,revision:view.revision};
   },
   async readProtected(path){
    check(/^sisventas\/credenciales(?:PorCliente)?\/[-a-zA-Z0-9_]+$/.test(path));
    return raw(path);
   },
   async commit({entry,mutation,auth:current}){
    check(!sent&&same(current,auth)&&entry.id===id&&entry.actorUid===auth.uid&&entry.databaseId===databaseId&&entry.cutId===cutId);
    sent=true;
    const patch={};
    if(mutation){
     check(previous?.status==='prepared'&&entry.status==='committed'&&mutation.revision===view.revision&&
      digest(snapshot)===mutation.sourceHash&&entry.sourceHash===mutation.sourceHash);
     for(const [path,value]of Object.entries(mutation.patch)){
      check(same(await raw(path),mutation.before[path]));
      patch[path]=value;
     }
     const get=async path=>Accounts.overlay(path,await raw(path),patch);
     const history=await raw('sv_client_history_config');
     await Accounts.augment({patch,raw,get});
     await History.augment({patch,raw,get,enabled:history!==null});
     for(const [path,value]of Object.entries(patch))if(path.startsWith('sisventas/'))
      check(Object.hasOwn(mutation.patch,path)&&same(value,mutation.patch[path]));
    }
    patch[journalPath]=entry;
    const result=await source.compareAndCommit({view,databaseId,cutId,revision:view.revision,auth,previous,journalPath,patch});
    check(result?.committed===true&&result.id===id&&result.patchHash===digest(patch));
   }
  });}finally{await view.release?.();}
 }
 return Object.freeze({databaseURL,cutId,transact});
}
module.exports={create};
