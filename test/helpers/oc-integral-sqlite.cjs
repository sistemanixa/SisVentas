'use strict';
// Isolated synthetic bootstrap and failure injection. No server or real database.
const {DatabaseSync}=require('node:sqlite');
const {isDeepStrictEqual:same}=require('node:util');
const Store=require('../../cotizador/purchase-receipt-sqlite-v4');
const Provider=require('../../cotizador/purchase-receipt-conditional-provider-v4');
const Adapter=require('../../js/core/purchase-order-receipt-adapter.v1');
const Projection=require('../../js/core/purchase-order-sale-projection.v1');
const Joint=require('../../js/core/v4/receipt-joint');
const {base}=require('./oc-durable-client.cjs');
function open(file,seed){
 const db=new DatabaseSync(file);
 if(seed){
  db.exec('PRAGMA journal_mode=WAL; CREATE TABLE oc_scope(id INTEGER PRIMARY KEY CHECK(id=1),name TEXT NOT NULL);CREATE TABLE oc_data(seq INTEGER PRIMARY KEY,path TEXT NOT NULL UNIQUE,value TEXT NOT NULL);CREATE TABLE oc_ack(id TEXT PRIMARY KEY, body TEXT NOT NULL,hash TEXT NOT NULL)');
  db.exec("CREATE INDEX oc_material_sale ON oc_data(value,path) WHERE path GLOB 'sisventas/listas_materiales/*/venta*'");
  db.prepare('INSERT INTO oc_scope VALUES(1,?)').run(base);
 }
 const store=Store.open(file,base);
 if(seed)store.atomic(tx=>{for(const [k,v]of Object.entries(seed))tx.write(k,v);});
 function inspect(fn){
  const v=store.snapshot();
  try{return fn(v);}finally{v.close();}
 }
 function load(){
  return inspect(v=>Object.fromEntries(db.prepare("SELECT DISTINCT substr(path,1,instr(path||'/','/')-1) AS root FROM oc_data").all().map(({root})=>[root,v.read(root)])));
 }
 function connect({identity,databaseId,cutId,current,beforeApply,cut,observe,coordinatedSession}){
  const actor=structuredClone(identity);
  const trial={
   databaseId:base,
   snapshot(){
    const v=store.snapshot();
    return {...v,read(p){const value=v.read(p);observe?.('snapshot',p,value);return value;}};
   },
   atomic(fn){
    let applied=false;
    const result=store.atomic(tx=>{
     const out=fn({...tx,read(p){const value=tx.read(p);observe?.('atomic',p,value);return value;},insert(ack){tx.insert(ack);applied=true;}});
     if(applied)cut?.('before');
     return out;
    });
    if(applied)cut?.('after');
    return result;
   }
  };
  return Provider.create({coordinatedSession,Adapter,Projection,Joint,store:trial,databaseId,cutId,
   current:a=>current()&&same(identity,actor)&&same(a,actor),authenticatedActor:async()=>actor,
   beforeApply});
 }
 return {load,connect,point:p=>inspect(v=>v.read(p)),one:id=>inspect(v=>v.one(id)),close:()=>{store.close();db.close();},
  count:()=>db.prepare('SELECT COUNT(*) n FROM oc_ack').get().n,
  mutate:(p,v)=>store.atomic(t=>t.write(p,v))};
}
module.exports={open,base};
