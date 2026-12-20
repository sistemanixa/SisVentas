'use strict';
// Fixture local. El lector no recibe claves privadas, imagen inicial ni comando de envío.
const fs=require('node:fs'),a=require('node:assert/strict');
const {createPublicKey,generateKeyPairSync}=require('node:crypto');
const Store=require('../../cotizador/purchase-receipt-sqlite-v4');
const {digest}=require('../../cotizador/labor-guard');
const {prepare,unpack}=require('./oc-search-blocks-v2.cjs');
const {file,purpose,sessionId,orderKey,mode,actor,optimized,pins}=JSON.parse(fs.readFileSync(0,'utf8'));
const current=()=>structuredClone(actor);
const id=purpose+'01';
function writeJSON(obj){fs.writeSync(1,JSON.stringify(obj));}
async function issue(){
 const {capture}=require('./oc-blocks-operator.cjs');
 const db=require('./oc-integral-sqlite.cjs').open(file);
 const keys={[purpose]:generateKeyPairSync('ed25519')};
 const raw=optimized?require('./f2-index-distinct.cjs').distinct(Store.open):Store.open;
 let writes=0;
 const storeFactory=(...args)=>{
  const s=raw(...args);
  return {...s,atomic:fn=>s.atomic(tx=>{
   const result=fn({...tx,write(p,v){writes++;tx.write(p,v);}});
   if(mode==='before')process.exit(75);
   return result;
  })};
 };
 const x={file,current,keys,orderKey,db,sessionId,storeFactory,f4Archive:true};
 await capture(x,purpose,async input=>{
  const {ticket,commit}=await prepare(x,purpose,input);
  const {patch,conditions}=ticket.body;
  const old=require('./oc-search-blocks-v2.cjs').expand(conditions);
  const previous=Object.fromEntries(Object.keys(patch).map(p=>[p,old[p]]));
  writeJSON({pid:process.pid,key:keys[purpose].publicKey.export({format:'pem',type:'spki'}),
   previous:digest(previous),destinations:Object.keys(patch).length});
  a.equal(commit(ticket).committed,true);
  a.equal(writes,Object.keys(patch).length+2);
  process.exit(76);
 });
 throw Error('No se ejecutó el corte');
}
function recover(){
 const publicKeys=Object.fromEntries(Object.entries(pins).map(([k,v])=>[k,createPublicKey(v)]));
 const {databaseURL}=require('./oc-point-command.cjs');
 const seen=[];
 const storeFactory=(...args)=>{
  const s=Store.open(...args);
  return {close:s.close,snapshot(){
   const v=s.snapshot();
   return {close:v.close,one(k){seen.push('proof');return v.one(k);},read(p){
    seen.push(p);
    const value=v.read(p);
    if(p.startsWith('sv_labor_receipts/')){
     // El control de sesión se repite antes de liberar la instantánea.
     const cfg=v.read('sv_purchase_protocol/config');seen.push('protocol');
     a.ok(cfg?.ready&&cfg.paymentHistorySession===sessionId,'protocol');
     if(mode==='rotate')actor.svAccessVersion++;
    }
    return value;
   }};
  }};
 };
 const port=require('./oc-point-backup.cjs').open({file,current,publicKeys,databaseURL,storeFactory});
 try{
  const sealed=port.readBackup(id);
  a.ok(sealed,'missing');
  const {ticket,old}=unpack(sealed,publicKeys[purpose]);
  const b=ticket.body;
  a.equal(b.purpose,purpose);
  a.equal(b.id,id);
  a.equal(b.orderKey,orderKey);
  a.equal(b.sessionId,sessionId);
  a.deepEqual(b.claims,current());
  a.equal(sealed.receipt.result.operationId,id);
  a.equal(sealed.receipt.result.committed,true);
  const copy=new (require('node:sqlite').DatabaseSync)(':memory:');
  try{
   copy.exec('CREATE TABLE old(path TEXT PRIMARY KEY, value TEXT NOT NULL)');
   const insert=copy.prepare('INSERT INTO old VALUES(?,?)');
   for(const p of Object.keys(b.patch))insert.run(p,JSON.stringify(old[p]));
   const previous=Object.fromEntries(copy.prepare('SELECT * FROM old').all().map(r=>[r.path,JSON.parse(r.value)]));
   writeJSON({pid:process.pid,previous:digest(previous),reads:seen.length,id,
    frameHash:sealed.backup.frame.frameHash,cost:previous['sisventas/ventas/s'].items[0].costoTotalCompra,
    stock:previous['sisventas/inventario_operativo/p0'].general});
  }finally{copy.close();}
 }finally{port.close();}
}
if(mode==='before'||mode==='after')issue().catch(e=>{console.error(e);process.exitCode=1;});
else recover();
