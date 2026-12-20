'use strict';
// Puerto local de Clientes. No instala rutas, acciones ni credenciales en el navegador.
const {isDeepStrictEqual:same}=require('node:util');
const {openLocalHost}=require('./local-admin-delete-host-v4');
const {check,rights}=require('./local-admin-delete-plan-v4');
const {digest}=require('./labor-guard');
const Controller=require('../js/core/v4/admin-delete-controller');
const plain=x=>x&&Object.getPrototypeOf(x)===Object.prototype;
const key=x=>typeof x==='string'&&/^[-_a-zA-Z0-9]{1,128}$/.test(x)&&!['constructor','prototype','__proto__'].includes(x);
const modern='sisventas/credencialesPorCliente',legacy='sisventas/credenciales';
function manifestSeed(seed){
 check(seed?.kind==='v4-fictional'&&plain(seed.originals),'synthetic');
 const raw=structuredClone(seed.originals),clients=raw['sisventas/clientes'];
 check(plain(clients),'clients');
 const owners=new Map();
 for(const [k,row]of Object.entries(clients)){
  check(key(k)&&plain(row),'client');
  for(const id of [k,row.id,row.codigo]){
   if(id==null||id==='')continue;
   check(typeof id==='string'||Number.isSafeInteger(id),'client-id');
   const alias=String(id);
   if(!owners.has(alias))owners.set(alias,new Set());
   owners.get(alias).add(k);
  }
 }
 for(const root of [modern,legacy]){
  check(plain(raw[root]),'credentials-coverage');
  for(const [alias,rows]of Object.entries(raw[root])){
   const candidates=owners.get(alias);
   check(key(alias)&&candidates?.size===1&&plain(rows),'credential-owner');
   const [owner]=candidates;
   check(alias===(root===modern?owner:String(clients[owner].id||clients[owner].codigo||owner)),'credential-path');
   const ids=Object.keys(rows);
   check(ids.length>0&&ids.every(id=>key(id)&&same(rows[id],{kind:'v4-fictional',owner})),'credential-marker');
   raw[root][alias]={owner,count:ids.length,exclusive:true,revision:digest({root,alias,rows})};
  }
 }
 return {kind:'v4-fictional',originals:raw};
}
async function open({mode,directory,seed,session,authority}){
 check(mode==='v4-fictional'&&typeof session==='function'&&typeof authority==='function','local-only');
 const bound=session();
 function identity(){
  const s=session(),r=authority(),profile=rights(r);
  check(s===bound&&s.active===true&&s.uid===profile.uid&&s.authUid===s.uid&&key(s.sessionId)&&
   s.role===profile.role&&s.permissionRevision===profile.permissionRevision&&
   s.impersonating===false&&!s.viewing&&!s.passwordChangeRequired&&
   r.active===true&&profile.canDeleteClient,'session');
  return {uid:s.uid,role:s.role,permissionRevision:s.permissionRevision,sessionId:s.sessionId};
 }
 const initial=identity();
 function access(){
  check(same(identity(),initial),'session');
  const {sessionId,...actor}=initial;
  return {...actor,impersonating:false,canDeleteClient:true,canDeleteSale:false,canDeleteOT:false};
 }
 const host=await openLocalHost({mode,directory,session,authority:access,seed:seed===undefined?undefined:manifestSeed(seed)});
 const {databaseId,uid,current}=host.transport;
 if(!current()){host.close();check(false,'session');}
 async function send(action,payload){
  check(current(),'session');
  if(action==='preview'){
   const input=Controller.input(payload);
   check(input.target.scope!=='venta'&&!input.reverseSales.length,'client-only');
   return host.transport.send(action,input);
  }
  check(['confirm','resolve','cancel','backup'].includes(action),'action');
  return host.transport.send(action,payload);
 }
 return Object.freeze({databaseId,uid,current,authorizePending:current,send,close:host.close});
}
module.exports={open,manifestSeed};
