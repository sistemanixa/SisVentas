'use strict';
// Exclusivo de pruebas Node. Sin rutas HTTP ni montaje en el arranque de la aplicación.
const {DatabaseSync}=require('node:sqlite');
const {digest}=require('../../cotizador/labor-guard');
const {randomUUID}=require('node:crypto');
const key=k=>typeof k==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(k)&&!['constructor','prototype','__proto__'].includes(k);
function requireValid(ok){if(!ok)throw Error('Operación de producto no autorizada o desactualizada.');}
function open({kind,products,authority}){
 requireValid(kind==='v4-fictional'&&typeof authority==='function');
 const db=new DatabaseSync(':memory:');
 db.exec(`CREATE TABLE product(k TEXT PRIMARY KEY,body TEXT NOT NULL,stamp TEXT NOT NULL,hash TEXT NOT NULL);
 CREATE TABLE receipt(id TEXT PRIMARY KEY, actor TEXT NOT NULL, intent TEXT NOT NULL);
 CREATE TABLE refs(k TEXT PRIMARY KEY, FOREIGN KEY(k) REFERENCES product(k) ON DELETE RESTRICT);
 PRAGMA foreign_keys=ON;`);
 const upsert=db.prepare('INSERT INTO product VALUES(?,?,?,?) ON CONFLICT(k) DO UPDATE SET body=excluded.body,stamp=excluded.stamp,hash=excluded.hash');
 function put(k,row){requireValid(key(k)&&row&&(!Object.hasOwn(row,'fbKey')||row.fbKey===k));upsert.run(k,JSON.stringify(row),randomUUID(),digest({...row,fbKey:k}));}
 for(const [k,v] of Object.entries(products))put(k,v);
 const read=db.prepare('SELECT body,stamp FROM product WHERE k=?');
 const remove=db.prepare('DELETE FROM product WHERE k=? AND stamp=? AND hash=?');
 const receipt=db.prepare('SELECT actor,intent FROM receipt WHERE id=?');
 const get=k=>{const row=read.get(k);return row&&JSON.parse(row.body);};
 function actor(){
  const a=authority();
  requireValid(a?.uid&&a.uid===a.authUid&&a.active===true&&!a.viewing&&!a.reset&&a.sessionId&&a.database&&a.role&&
   a.modules?.productos===true&&a.actions?.productos?.eliminar===true&&Number.isSafeInteger(a.revision)&&a.revision>=0);
  return digest(a);
 }
 function connect(root,{beforeCommit,afterCommit,direct=false}={}){
  const bound=actor(),database=root.fbDB,user=root.fbAuth.currentUser;
  const seen=new Map();
  function valid(){
   const a=authority();
   return bound===actor()&&database===root.fbDB&&root.fbAuth.currentUser===user&&user.uid===a.uid&&
    root.currentUserUid===a.uid&&root.currentRole===a.role&&root.PERMISOS_ROLES[a.role]?.indiceRevision===a.revision&&
    !root._impersonacionOriginal&&root.tienePermiso('productos.eliminar')===true;
  }
  function load(k){
   requireValid(valid()&&key(k));
   const row=read.get(k);requireValid(row);
   const data=JSON.parse(row.body);
   seen.set(k,{stamp:row.stamp,hash:digest({...data,fbKey:k})});
   return {...data,fbKey:k};
  }
  function resolve(id){
   requireValid(valid());const row=receipt.get(id);
   if(!row)return {committed:false,operationId:id};
   requireValid(row.actor===bound);return {committed:true,operationId:id};
  }
  async function transactProducts({operationId:id,current,products:rows,batch}){
   requireValid(valid()&&current()&&key(id)&&Array.isArray(rows)&&rows.length>0&&rows.length<=500&&
     (batch===true||batch===false&&rows.length===1));
   const expected=rows.map(p=>{
    const k=p.fbKey,s=seen.get(k);
    requireValid(key(k)&&s&&s.hash===digest(p));return {k,...s};
   });
   requireValid(new Set(expected.map(e=>e.k)).size===expected.length);
   if(direct&&!batch){
    // Sólo con un SDK de laboratorio explícito. La transacción se reevalúa al cambiar la fila.
    const {k,hash}=expected[0],ref=root.fbRef(database,'sisventas/productos/'+k);
    const reply=await root.fbRunTransaction(ref,value=>{
     if(!valid()||!current()||!value||value.fbKey&&value.fbKey!==k||digest({...value,fbKey:k})!==hash)return undefined;
     return null;
    },{applyLocally:false});
    requireValid(typeof reply?.committed==='boolean');
    return {operationId:id,committed:reply.committed};
   }
   const intent=digest(expected);
   await beforeCommit?.({operationId:id,expected:structuredClone(expected)});
   db.exec('BEGIN IMMEDIATE');
   try{
    requireValid(valid()&&current());
    const previous=receipt.get(id);
    if(previous)requireValid(previous.actor===bound&&previous.intent===intent);
    else{
     for(const {k,stamp,hash} of expected){
      if(remove.run(k,stamp,hash).changes!==1){db.exec('ROLLBACK');return {committed:false,operationId:id};}
     }
     db.prepare('INSERT INTO receipt VALUES(?,?,?)').run(id,bound,intent);
     requireValid(valid()&&current());
    }
    db.exec('COMMIT');
   }catch(e){db.exec('ROLLBACK');throw e;}
   await afterCommit?.(id);
   return resolve(id);
  }
  return {load,port:Object.freeze({transactProducts,resolve})};
 }
 return {connect,put,get,protect:k=>db.prepare('INSERT INTO refs VALUES(?)').run(k),
  count:()=>db.prepare('SELECT count(*) AS n FROM receipt').get().n,close:()=>db.close()};
}
module.exports={open};
