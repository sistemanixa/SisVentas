'use strict';
// Puerto de ensayo. Sin SDK ni acceso al DOM. Sólo el grupo cerrado demoSites.
const {isDeepStrictEqual:same}=require('node:util');
const {randomUUID}=require('node:crypto');
const {realpathSync}=require('node:fs');
const Point=require('./f4-point.cjs');
const Store=require('../../cotizador/purchase-receipt-sqlite-v4');
const Controller=require('../../js/core/v4/admin-delete-controller');
const {digest}=require('../../cotizador/labor-guard');
const {target}=require('./f4-group-contract.cjs');
const {base}=require('./oc-integral-sqlite.cjs');
const slot='_local_f4/plan/demoSites',cancelled=id=>'_local_f4/cancelled/'+id;
const check=x=>{if(!x)throw Error('F4_PORT_REVIEW');};
function open(options){return bind(options,false);}
function openAfterPrimary(options){return bind(options,true);}
function bind({kind,file,session,storage,selection,storeFactory=Store.open,checkpoint=()=>{},observe=()=>{}},anchored){
 check(kind==='v4-fictional');
 const actor=structuredClone(session());
 const databaseId='f4-'+digest([base,realpathSync(file)]);
 let closed=false,issued=null;
 const active=()=>!closed&&same(actor,session())&&actor.uid==='u'&&actor.authUid==='u'&&
  actor.accessVersion===1&&!!actor.sessionId&&!actor.impersonating&&!actor.viewing&&!actor.passwordChangeRequired;
 let invalid=false;
 function current(){if(!active())invalid=true;return !invalid;}
 check(current());
 const store=storeFactory(file,base);
 const writer=anchored?require('./f4-site-chain.cjs'):Point;
 const point=writer.open({kind,file,session,storeFactory,checkpoint});
 const siteCount=anchored?2:3;
 function authorize(v,authority){
  check(current());
  const profile=v.read('sv_chat_roles/u'),reset=v.read('sv_access_resets/u'),cfg=v.read('sv_permisos/admin');
  check(profile.activo&&profile.rol==='admin'&&reset.version===actor.accessVersion&&!reset.required&&
   authority.permissionRevision===cfg.indiceRevision&&authority.stamp===digest([profile,reset,cfg,actor])&&current());
 }
 function checkSelection(){
  const selected=structuredClone(selection());
  check(same(selected.target,target)&&selected.primary==='demoMain'&&(anchored?selected.anchorKey===selected.primary:!selected.anchorKey));
  const v=store.snapshot();
  try{
   const g=v.read('sisventas/clientes_unificados/demoSites');
   check(g.principalLegacyFbKey===selected.primary&&g.cantidadSedes===siteCount&&Object.keys(g.sedes).length===siteCount&&Array.isArray(selected.keys)&&
    same([...selected.keys].sort(),[...g.legacyFbKeys].sort())&&new Set(selected.keys).size===3);
   const sites=new Set();
   for(const k of selected.keys){
    const link=v.read('sisventas/clientes_unificados_indice/'+k);
    check(link.clienteKey===target.groupKey);
    if(anchored&&k===selected.primary){
     const row=v.read('sisventas/clientes/'+k);
     check(same(link,{clienteKey:target.groupKey,sinDomicilio:true})&&row.activo===false&&
      !Object.hasOwn(row,'dir')&&!Object.hasOwn(row,'direccion')&&!row.clientePrincipalFbKey&&
      v.read('sisventas/credencialesPorCliente/'+k)===null);
     continue;
    }
    check(!link.sinDomicilio&&g.sedes[link.sedeKey].legacyFbKey===k);
    sites.add(link.sedeKey);
   }
   check(sites.size===siteCount);
   if(anchored){
    const plan=JSON.parse(v.read(slot));
    check(plan.chain&&digest(plan.chain)===plan.source&&plan.paths.length===19&&
     v.read('_local_f4/valid')===true&&digest(Object.fromEntries(plan.paths.map(p=>[p,v.read(p)])))===plan.beforeHash);
   }
  }finally{v.close();}
 }
 function lookup(v,t){
  const row=JSON.parse(v.read(slot));
  check(Boolean(row.chain)===anchored);
  authorize(v,row.authority);
  const previous=v.read(cancelled(t.id));
  if(previous){
   check(same(previous,t)&&!v.one(t.id));
   return {cancelled:true};
  }
  check(row.id===t.id&&digest(row)===t.reviewHash&&same(row.target,target));
  const full={...t,cutId:row.cutId,target,counts:row.counts};
  return {row,full,done:!!v.one(t.id)};
 }
 function inspect(t){
  const v=store.snapshot();
  try{return lookup(v,t);}finally{v.close();}
 }
 function authorizePending(t){
  if(!current())return false;
  inspect(t); // Mismo control de autoridad y vínculo que resolve, sin enviar acciones.
  return current();
 }
 function cancel(t){
  return store.atomic(tx=>{
   const {row,done,cancelled:was}=lookup(tx,t);
   if(!was){
    check(!done&&tx.read('_local_f4/valid')===true&&!tx.read('sv_labor_guard')&&!tx.read('sv_labor_receipts/'+t.id));
    // Rotar sólo la propuesta. La revisión anterior no debe poder confirmarse
    // mediante otro emisor que todavía conserve el ticket completo.
    tx.write(cancelled(t.id),t);
    tx.write(slot,JSON.stringify({...row,id:randomUUID()}));
    authorize(tx,row.authority);
   }
   return {...t,status:'cancelled'};
  });
 }
 async function send(action,input){
  try{
   check(current());
   const payload=structuredClone(input);
   observe(action);
   if(action==='preview'){
    check(same(payload,{target,reverseSales:[]}));
    const full=point.preview();
    check(same(full.target,target)&&full.counts.clientes===3&&full.counts.domicilios===siteCount&&full.counts.credenciales===siteCount);
    check(Object.entries(full.counts).every(([k,n])=>['clientes','domicilios','credenciales'].includes(k)||n===0));
    checkSelection();
    issued=Controller.ticket(full);
    return {...issued,target,reverseSales:[],stock:[],counts:full.counts};
   }
   const t=Controller.ticket(payload);
   check(same(payload,t)&&['confirm','cancel','resolve','backup'].includes(action));
   const state=inspect(t);
   if(state.cancelled){
    check(action==='resolve'||action==='cancel');
    return {...t,status:'cancelled'};
   }
   if(state.done)return point.resolve(state.full);
   if(action==='cancel')return cancel(t);
   check(same(point.preview(),state.full));
   if(action==='resolve')return {...t,status:'prepared'};
   check(action==='confirm'&&same(issued,t));
   checkSelection();
   issued=null;
   const ack=point.confirm(state.full);
   check(same(ack,point.resolve(state.full))&&current());
   return ack;
  }catch{throw Error('F4_PORT_REVIEW');}
 }
 return Object.freeze({port:Object.freeze({databaseId,uid:actor.uid,current,send,storage,authorizePending}),
  close(){if(!closed){closed=true;point.close();store.close();}}});
}
module.exports={open,openAfterPrimary};
