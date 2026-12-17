'use strict';
// Sólo laboratorio. OC y OT comparten oc_data. La tabla pending sigue siendo
// privada del cliente y no participa en el commit de negocio ni en sus lecturas.
const a=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {open:orders,base}=require('./oc-integral-sqlite.cjs');
const Store=require('../../cotizador/purchase-receipt-sqlite-v4');
const {parts,put,digest}=require('../../cotizador/labor-guard');
const Policy=require('../../cotizador/ot-lifecycle-policy');
const meta='_f8',version=meta+'/version',lock=meta+'/guard';
const archive=id=>meta+'/archive/'+id;
function init(file,seed){
 a.ok(!Object.hasOwn(seed,meta));
 const db=orders(file,{...seed,[meta]:{version:1}});
 db.close();
 // El proveedor de recepción inserta el acuse exactamente dentro de su
 // transacción. Una consulta de resolución o un rollback no avanza la versión.
 const sql=new DatabaseSync(file);
 try{
  sql.exec(`CREATE TRIGGER f8_receipt AFTER INSERT ON oc_ack BEGIN
   UPDATE oc_data SET value=CAST(CAST(value AS INTEGER)+1 AS TEXT)
    WHERE path='_f8/version' AND json_type(value)='integer' AND CAST(value AS INTEGER)>0;
   SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'version') END;
  END;`);
 }finally{sql.close();}
}
function open(file,{checkpoint=()=>{}}={}){
 const writer=Store.open(file,base);
 const inspector=orders(file);
 let view;
 function inspect(){
  const {_f8,...data}=inspector.load();
  return {seq:_f8.version,data};
 }
 function read(p){return view?view.read(p):inspector.point(p);}
 function release(){view?.close();view=null;}
 function acquire(lease){
  a.ok(!view);
  const seq=writer.atomic(tx=>{
   if(tx.read('sv_labor_receipts/'+lease.opId))throw Object.assign(Error('receipt'),{statusCode:403});
   const prior=tx.read(lock);
   if(prior&&prior.expiresAt>Date.now())throw Object.assign(Error('guard'),{statusCode:423});
   const rev=tx.read(version);
   a.ok(Number.isSafeInteger(rev)&&rev>0);
   tx.write(lock,{fence:lease.fence,expiresAt:lease.expiresAt,revision:rev});
   return rev;
  });
  try{
   view=writer.snapshot();
   a.equal(view.read(version),seq,'cambio al abrir la instantánea');
  }catch(e){clear(lease);throw e;}
 }
 function clear(lease){
  release();
  writer.atomic(tx=>{if(tx.read(lock+'/fence')===lease.fence)tx.write(lock,null);});
 }
 // Los arrays se almacenan como una fila SQLite. Aplicar sus hojas dentro
 // del documento padre evita escribir un hijo SQL bajo una fila escalar.
 function writePatch(tx,patch){
  const records=new Map();
  for(const [p,v] of Object.entries(patch)){
   const keys=parts(p);
   a.notEqual(keys[0],meta);
   if(keys[0]!=='sisventas'){tx.write(p,v);continue;}
   const depth=['compras_resumen','listados_resumen'].includes(keys[1])?4:3;
   a.ok(keys.length>=depth);
   const path=keys.slice(0,depth).join('/');
   const old=records.has(path)?records.get(path):tx.read(path);
   records.set(path,put(old,keys.slice(depth),v));
  }
  for(const [p,v]of records)tx.write(p,v);
 }
 async function commitWithBackup(patch,lease,actor,backup,current){
  const expected=view.read(version);
  await checkpoint('ready');
  writer.atomic(tx=>{
   const guard=tx.read(lock);
   a.equal(guard.fence,lease.fence);
   a.equal(guard.revision,expected);
   const actual=tx.read(version);
   if(actual!==expected)throw Object.assign(Error('Revisión concurrente'),{code:'F8_STALE',actual,expected});
   a.equal(Policy.token(actor,lease).svOTLifecycleVersion,1);
   Policy.validate(actor,tx.read('sv_chat_roles/'+actor.uid),tx.read('sv_permisos/'+actor.role));
   const id=lease.opId,receipt='sv_labor_receipts/'+id;
   a.equal(tx.read(archive(id)),null);
   a.equal(tx.read(receipt),null);
   a.equal(patch[receipt].result.backupHash,digest(backup));
   // originals usa rutas con barras como claves. Serializar sin dividirlas.
   tx.write(archive(id),JSON.stringify(backup));
   a.equal(digest(JSON.parse(tx.read(archive(id)))),patch[receipt].result.backupHash);
   writePatch(tx,patch);
   tx.write(version,expected+1);
   tx.write(lock,null);
   current();
   a.ok(Date.now()<lease.expiresAt);
  });
  release();
 }
 return {kind:'v4-fictional',read,exists:p=>read(p)!==null,acquire,abort:async lease=>clear(lease),commitWithBackup,
  readAsUser(p,identity){a.equal(identity.uid,'u');a.equal(identity.claims.uid,'u');return read(p);},
  verifyOTDeliveryFence:()=>read('fixtureFence'),readBackup:id=>JSON.parse(read(archive(id))),
  inspect,close(){release();writer.close();inspector.close();}};
}
module.exports={init,open};
