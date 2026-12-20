'use strict';
// Sólo demoSites. Ambos alcances comparten una única reserva persistida en el archivo.
const Store=require('../../cotizador/purchase-receipt-sqlite-v4');
const {base}=require('./oc-integral-sqlite.cjs');
const {ticket}=require('../../js/core/v4/admin-delete-controller');
const {randomUUID}=require('node:crypto');
const {isDeepStrictEqual:same}=require('node:util');
const slot='_local_f4/journal/demoSites';
const check=x=>{if(!x)throw Error('F4_JOURNAL_BUSY');};
function open({file,kind,session},phase){
 check(kind==='v4-fictional'&&['principal','grupo'].includes(phase));
 const owner=randomUUID();
 let db,closed=false,writing=null,terminal=null,issued=null;
 const read=v=>{const text=v.read(slot);return text===null?null:JSON.parse(text);};
 function factory(path,id){
  check(path===file&&id===base);
  const store=Store.open(path,id);
  return {...store,atomic(fn){
   return store.atomic(tx=>{
    // El escritor no puede consolidar una pregunta cancelada por otra ventana.
    if(writing)check(same(read(tx),writing));
    return fn(tx);
   });
  }};
 }
 function wrap(raw){
  const {uid,databaseId}=raw;
  const key='sv.admin.delete.v4:'+JSON.stringify([databaseId,uid]);
  const guard=()=>check(!closed&&raw.current()&&session().uid===uid&&raw.storage.getItem(key)===null);
  const validate=row=>{
   check(row.uid===uid&&row.phase===phase&&row.databaseId===databaseId&&raw.authorizePending(row.ref));
  };
  const current=()=>{
   guard();
   const v=db.snapshot();
   try{return read(v);}finally{v.close();}
  };
  db=Store.open(file,base);
  const storage={
   getItem(k){
    check(k===key);
    const row=current();
    if(!row)return null;
    validate(row);
    if(row.owner===owner&&row.stage==='preview'&&same(issued,row))return null;
    return JSON.stringify(row.ref);
   },
   setItem(k,value){
    check(k===key&&issued&&value===JSON.stringify(issued.ref));
    guard();validate(issued);
    db.atomic(tx=>{
     check(same(read(tx),issued));
     tx.write(slot,JSON.stringify({...issued,stage:'pending'}));
    });
   },
   removeItem(k){
    check(k===key&&terminal);
    guard();validate(terminal);
    db.atomic(tx=>{
     check(same(read(tx),terminal));
     tx.write(slot,null);
    });
    terminal=issued=null;
   }
  };
  async function send(action,payload){
   const before=current();
   if(action==='preview'){
    check(!before);
    const result=await raw.send(action,payload);
    guard();
    const row={uid,databaseId,phase,owner,ref:ticket(result),stage:'preview'};
    validate(row);
    db.atomic(tx=>{
     check(!read(tx));tx.write(slot,JSON.stringify(row));
    });
    issued=row;
    return result;
   }
   if(action==='backup')return raw.send(action,payload);
   check(before&&same(before.ref,ticket(payload)));
   validate(before);
   if(action==='confirm')check(before.owner===owner&&before.stage==='pending'&&same(issued?.ref,before.ref));
   check(!writing);
   writing=before;
   try{
    const result=await raw.send(action,payload);
    guard();
    if(['committed','cancelled','stale'].includes(result.status)&&same(ticket(result),before.ref))terminal=before;
    return result;
   }finally{writing=null;}
  }
  return {...raw,storage,send};
 }
 return {factory,wrap,close(){if(!closed){closed=true;db?.close();}}};
}
module.exports={open};
