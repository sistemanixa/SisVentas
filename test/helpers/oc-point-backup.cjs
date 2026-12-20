'use strict';
// Local OC receiver only. No fetch, grants, HTTP listener or mounted transport.
const {isDeepStrictEqual:same}=require('node:util'),{verify}=require('node:crypto');
const Store=require('../../cotizador/purchase-receipt-sqlite-v4');
const {base}=require('./oc-integral-sqlite.cjs');
const {parts,put,digest}=require('../../cotizador/labor-guard');
const {wire}=require('./v4-oc-lease-local.cjs');
const {receiver}=require('./demo-frame-receiver-399.cjs');
const Authority=require('./v4-oc-demo-authority.cjs');
const check=(v,reason)=>{if(!v)throw Error(reason);};
const slot=id=>'_local_oc/backups/'+digest(id);
const receiptPath=l=>'sv_labor_receipts/'+l.opId;
function open({file,current,databaseURL,publicKeys,storeFactory=Store.open}){
 const keys={receipt:publicKeys.receipt,annul:publicKeys.annul};
 check(!keys.receipt.equals(keys.annul),'keys');
 const store=storeFactory(file,base),actor=structuredClone(current());
 function live(){check(same(actor,current())&&!actor.svPasswordChangeRequired,'session');}
 function commitWithBackup({cfg,url,init}){
  const {frame,signature}=init.demoFrame,{purpose,operationId:id,lease,patch,preconditions:old}=frame;
  check(['receipt','annul'].includes(purpose)&&cfg.purpose===purpose&&cfg.databaseURL===databaseURL&&
   keys[purpose].equals(cfg.publicKey)&&same(cfg.current(),actor)&&init.redirect==='error'&&
   init.headers['x-sv-demo-frame-hash']===frame.frameHash,'binding');
  const signed=Buffer.from(JSON.stringify(['demo-joint-exact-v1',databaseURL,frame.frameHash]));
  const {frameHash,...body}=frame;
  check(digest(body)===frameHash&&verify(null,signed,keys[purpose],Buffer.from(signature,'base64')),'signature');
  return store.atomic(tx=>{
   live();
   check(!tx.one(id)&&tx.read(slot(id))===null,'duplicate');
   check(tx.read('sv_labor_guard')===null,'busy');
   // BEGIN IMMEDIATE excludes all other writers during acquisition and release.
   tx.write('sv_labor_guard',lease);
   const prior={};
   let image={};
   for(const p of Object.keys(old)){
    check(!p.startsWith('_local_oc')&&(p.includes('/')||p==='sv_labor_guard'||p==='sv_purchase_commercial_active'||(p==='sv_purchase_pending'&&old[p]===null&&!Object.keys(patch).some(k=>k===p||k.startsWith(p+'/')))||/^sv_[a-z_]+_config$/.test(p)),'scope '+p);
    const pending=p==='sv_purchase_pending';
    if(pending)check(tx.hasPending()===false,'pending');
    const search=/^sv_(commercial_pages|client_accounts)\/v1\/search(ByStatus)?\/[^/]+$/.test(p);
    if(search)check(tx.exactSearch(p,old[p])>0,'search');
    const raw=pending?null:search?old[p]:tx.read(p);
    check(raw!==undefined,'unavailable');
    const v=prior[p]=wire(raw);
    if(v!==null)image=put(image,parts(p),v);
   }
   const stats=receiver({purpose,databaseURL,current,publicKey:keys[purpose]})(url,init,image);
   check(stats.observed&&!stats.existsOnly,'coverage');
   Authority.inspect(frame,actor,p=>prior[p]);
   // The signed OLD contains the acquired guard. The actual previous guard was absent.
   const backup={databaseURL,frame,signature,guardBefore:null};
   const proof={operationId:id,hash:digest(backup),frameHash:frame.frameHash};
   tx.write(slot(id),JSON.stringify(backup));
   for(const [p,v] of Object.entries(patch)){
    check(!p.startsWith('_local_oc'),'scope');
    tx.write(p,wire(v));
   }
   check(tx.read('sv_labor_guard')===null&&same(wire(tx.read(receiptPath(lease))),wire(patch[receiptPath(lease)])),'receipt');
   tx.insert(proof);live();check(Date.now()<lease.expiresAt,'expired');
   return stats;
  });
 }
 function readBackup(id){
  const v=store.snapshot();
  try{
   live();
   const proof=v.one(id),raw=v.read(slot(id));
   if(!proof&&raw===null)return null;
   check(proof&&raw,'incomplete');
   const backup=JSON.parse(raw),{frame,signature}=backup,{frameHash,...body}=frame;
   const {purpose,lease,actorUid:uid,role,accessVersion}=frame;
   check(backup.databaseURL===databaseURL&&digest(backup)===proof.hash&&digest(body)===frameHash&&proof.frameHash===frameHash&&
    id===frame.operationId&&['receipt','annul'].includes(purpose)&&verify(null,Buffer.from(JSON.stringify(['demo-joint-exact-v1',databaseURL,frameHash])),keys[purpose],Buffer.from(signature,'base64')),'proof');
   check(actor.uid===uid&&actor.svAccessVersion===accessVersion,'actor');
   for(const p of ['sv_chat_roles/'+uid,'sv_permisos/'+role,'sv_access_resets/'+uid,'sisventas/config/stockFlow'])
    check(same(wire(v.read(p)),frame.preconditions[p]),'authority '+p);
   const receipt=wire(v.read(receiptPath(lease)));
   check(same(receipt,wire(frame.patch[receiptPath(lease)])),'receipt');
   live();
   return {backup,receipt};
  }finally{v.close();}
 }
 return {commitWithBackup,readBackup,close:()=>store.close()};
}
module.exports={open};
