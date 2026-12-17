'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {create}=require('../js/core/stock-clean-ot-session.v1');
function fixture(){
 const ot={id:'OT-2',stockFlowRevision:1,custodiaIniciada:true,materiales:['p','q'].map(productoKey=>({
  productoKey,vendida:2,entregada:2,instalada:0,custodiaActiva:true,custodiaClasificada:false
 }))};
 const inventory=Object.fromEntries(['p','q'].map(k=>[k,{general:5,_svReadRevision:1,stockFlowRevision:1}]));
 const data={sisventas:{config:{stockFlow:{schema:1,cutId:'cut',ready:true}},productos:{p:{},q:{}},
  ordenes_trabajo:{ot},listados_resumen:{ordenes_trabajo:{ot:structuredClone(ot)}},
  inventario_operativo:inventory,compras_resumen:{inventario_operativo:structuredClone(inventory)}}};
 const store=new Map(),writes=[],actor={uid:'u',role:'admin',permissionRevision:1,accessVersion:null,name:'Eva'};
 const sessionStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
 const readsLog=[];
 const readFresh=async path=>{readsLog.push(path);return structuredClone(path.split('/').reduce((o,k)=>o?.[k],data)??null);};
 const read=()=>readFresh('sisventas/ordenes_trabajo/ot');
 const make=(readConfirmed=read,uid='u')=>create({databaseURL:'https://test.invalid',sessionStorage,readFresh,readConfirmed,
  capture:()=>({...actor,uid}),current:x=>x.permissionRevision===actor.permissionRevision,
  operationId:()=>'op'+writes.length,isService:r=>!!r.esManoDeObra,now:()=>1000,
  update:async patch=>{
   writes.push(patch);
   for(const [path,value] of Object.entries(patch)){
    const keys=path.split('/'),last=keys.pop();
    keys.reduce((o,k)=>o[k]??={},data)[last]=structuredClone(value);
   }
   throw Error('acuse perdido');
  }});
 const context={...structuredClone(ot),fbKey:'ot'},draft=structuredClone(context);
 for(const m of draft.materiales)Object.assign(m,{instalada:1,devueltaPendiente:1});
 const lose=async(original=context,next=draft,kind='custody')=>{
  const session=make(),prepared=await session.prepare(original,{kind});
  await a.rejects(session.save(original,next,{kind,prepared}),{code:'SV_STOCK_WRITE_UNCONFIRMED'});
  a.equal(store.size,1);
  await a.rejects(make().save(original,next,{kind}),{code:'SV_STOCK_WRITE_UNCONFIRMED'});
 };
 return {readsLog,make,lose,context,actor,store,writes,read,db:data.sisventas};
}
test('dos filas, acuses perdidos al rendir y recibir, sesión recreada sin duplicar',async()=>{
 const {make,lose,context,store,writes,db}=fixture();
 await lose();
 a.equal((await make(undefined,'otro').resolve(context)).status,'none');
 const first=await make().resolve(context);
 a.equal(first.confirmed,true);a.equal(first.ot.custodiaRendida,true);
 a.equal(first.ot.custodiaRendidaPor,'Eva');a.equal(store.size,0);
 a.deepEqual(db.ordenes_trabajo.ot,db.listados_resumen.ordenes_trabajo.ot);
 a.equal(Object.keys(writes[0]).some(k=>k.includes('inventario')),false);
 const draft=structuredClone(first.ot);
 for(const m of draft.materiales)Object.assign(m,{devueltaPendiente:0,devuelta:1});
 await lose(first.ot,draft,'return');
 const pointer=db.inventario_operativo.q.stockTransition;
 delete db.inventario_operativo.q.stockTransition;
 a.equal((await make().resolve(first.ot)).status,'unknown');a.equal(store.size,1);
 db.inventario_operativo.q.stockTransition=pointer;
 const second=await make().resolve(first.ot);
 a.equal(second.confirmed,true);a.equal(second.operationId,'op1');
 for(const m of second.ot.materiales){
  a.deepEqual([m.instalada,m.devueltaPendiente,m.devuelta],[1,0,1]);
  for(const inv of [db.inventario_operativo,db.compras_resumen.inventario_operativo])
   a.equal(inv[m.productoKey].general,6);
 }
 a.deepEqual(db.ordenes_trabajo.ot,db.listados_resumen.ordenes_trabajo.ot);
 a.equal((await make().resolve(context)).status,'none');a.equal(store.size,0);a.equal(writes.length,2);
});
for(const fault of ['offline','retirada','certificado distinto'])test('relectura '+fault+' conserva intento de dos filas',async()=>{
 const {make,lose,context,actor,store,writes,read}=fixture();
 await lose();
 const session=make(async()=>{
  if(fault==='offline')throw Error('offline');
  const fresh=await read();
  if(fault==='retirada')actor.permissionRevision++;
  else fresh.stockTransition.lines.pop();
  return fresh;
 });
 if(fault==='certificado distinto')a.equal((await session.resolve(context)).status,'unknown');
 else await a.rejects(session.resolve(context),fault==='offline'?/offline/:{code:'SV_STOCK_SESSION'});
 a.equal(store.size,1);
 a.equal((await make().resolve(context)).confirmed,true);a.equal(store.size,0);a.equal(writes.length,1);
});

for(const change of ['ninguno','certificado','p','q','ambos'])test('ACK devolución: cambio entre evidencia y documento — '+change,async t=>{
 const {make,lose,context,store,writes,read,db,readsLog}=fixture();
 await lose();
 const first=await make().resolve(context);
 a.equal(first.confirmed,true);
 const draft=structuredClone(first.ot);
 for(const m of draft.materiales)Object.assign(m,{devueltaPendiente:0,devuelta:1});
 await lose(first.ot,draft,'return');
 const pending=structuredClone(store),inventory=db.inventario_operativo,original=structuredClone(db);
 readsLog.length=0;
 let reads=0;
 const result=await make(async(key,id)=>{
  a.equal(key,'ot');a.equal(id,'op1');a.equal(++reads,1);
  if(change==='certificado')db.ordenes_trabajo.ot.stockTransition.lines.pop();
  if(change==='p'||change==='ambos')inventory.p.stockTransition.operationId='opNueva';
  if(change==='q'||change==='ambos')delete inventory.q.stockTransition;
  return read();
 }).resolve(first.ot);
 a.equal(reads,1);a.equal(writes.length,2);
 a.deepEqual(readsLog,['sisventas/ordenes_trabajo/ot','sisventas/inventario_operativo/p/stockTransition','sisventas/inventario_operativo/q/stockTransition']);
 for(const k of ['p','q'])for(const inv of [inventory,db.compras_resumen.inventario_operativo])
  a.equal(inv[k].general,6);
 t.diagnostic(JSON.stringify({change,status:result.status,confirmed:result.confirmed===true,pending:store.size,writes:writes.length}));
 if(change==='ninguno'){
  a.equal(result.confirmed,true);a.equal(store.size,0);
 }else{
  a.equal(result.status,'unknown');a.notEqual(result.confirmed,true);a.deepEqual(store,pending);
  // Sólo se restituye la evidencia ficticia para comprobar la recuperación sin reenvío.
  Object.assign(db,structuredClone(original));
  const recovered=await make().resolve(first.ot);
  a.equal(recovered.confirmed,true);a.equal(recovered.operationId,'op1');a.equal(store.size,0);
 }
 a.equal((await make().resolve(first.ot)).status,'none');
 a.equal(writes.length,2);a.deepEqual(db,original);
});
