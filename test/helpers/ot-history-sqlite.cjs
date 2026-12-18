'use strict';
// Sólo imágenes pequeñas de laboratorio. La revisión es global en esta base ficticia.
const {DatabaseSync}=require('node:sqlite');
const {digest,child,parts,put}=require('../../cotizador/labor-guard');
const Policy=require('../../cotizador/ot-lifecycle-policy');
const a=require('node:assert/strict');
function open({file,seed,checkpoint=()=>{},normalizeCommit=false}){
 const db=new DatabaseSync(file);
 db.exec('PRAGMA synchronous=FULL; PRAGMA busy_timeout=1000');
 function atomic(fn){
  db.exec('BEGIN IMMEDIATE');
  try{const result=fn();db.exec('COMMIT');return result;}
  catch(e){db.exec('ROLLBACK');throw e;}
 }
 function append(data){
  db.prepare('INSERT INTO images(body,hash) VALUES(?,?)').run(JSON.stringify(data),digest(data));
 }
 if(seed)atomic(()=>{
  db.exec('CREATE TABLE images(seq INTEGER PRIMARY KEY, body TEXT, hash TEXT); CREATE TABLE archive(id TEXT PRIMARY KEY, body TEXT); CREATE TABLE guard(id INTEGER PRIMARY KEY, fence TEXT, expires INTEGER)');
  append(seed);
 });
 const latest=()=>db.prepare('SELECT * FROM images ORDER BY seq DESC LIMIT 1').get();
 function image(){
  const row=latest(),data=JSON.parse(row.body);a.equal(digest(data),row.hash);
  return {data,seq:row.seq};
 }
 let base;
 const read=p=>child((base||image()).data,parts(p));
 function acquire(lease){
  atomic(()=>{
   const snap=image();
   if(snap.data.sv_labor_receipts?.[lease.opId])throw Object.assign(Error('receipt'),{statusCode:403});
   db.prepare('DELETE FROM guard WHERE expires<=?').run(Date.now());
   db.prepare('INSERT INTO guard VALUES(1,?,?)').run(lease.fence,lease.expiresAt);
   base=snap;
  });
 }
 async function abort(lease){db.prepare('DELETE FROM guard WHERE fence=?').run(lease.fence);base=null;}
 function commitWithBackup(patch,lease,actor,backup,current){
  checkpoint('ready');
  atomic(()=>{
   a.equal(db.prepare('SELECT fence FROM guard').get()?.fence,lease.fence);
   a.equal(latest().seq,base.seq,'corte concurrente');
   a.equal(Policy.token(actor,lease).svOTLifecycleVersion,1);
   Policy.validate(actor,read('sv_chat_roles/'+actor.uid),read('sv_permisos/'+actor.role));
   const receipt=patch['sv_labor_receipts/'+lease.opId];
   a.equal(receipt.result.backupHash,digest(backup));
   db.prepare('INSERT INTO archive VALUES(?,?)').run(lease.opId,JSON.stringify(backup));
   a.equal(digest(JSON.parse(db.prepare('SELECT body FROM archive WHERE id=?').get(lease.opId).body)),receipt.result.backupHash);
   checkpoint('backup');
   let data=base.data;
   for(const [p,v]of Object.entries(patch))data=put(data,parts(p),v);
   // Al escribir por hojas, la primera alta audit/0 forma un mapa numérico.
   // La sesión de ensayo RTDB persiste su representación de lectura canónica.
   append(normalizeCommit===true?require('../../cotizador/sale-financial-dependencies-model').normalizeRtdb(data):data);
   db.exec('DELETE FROM guard');
   current();a.ok(Date.now()<lease.expiresAt);
  });
  base=null;
  checkpoint('committed');
 }
 return {kind:'v4-fictional',read,exists:p=>read(p)!==null,acquire,abort,commitWithBackup,
  readAsUser(p,identity){a.equal(identity.uid,'u');a.equal(identity.claims.uid,'u');return read(p);},
  verifyOTDeliveryFence:()=>read('fixtureFence'),
  readBackup(id){const row=db.prepare('SELECT body FROM archive WHERE id=?').get(id);return row?JSON.parse(row.body):null;},
  inspect:image,change(p,v){atomic(()=>append(put(image().data,parts(p),v)));},close:()=>db.close()};
}
module.exports={open};
