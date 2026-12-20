'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {actor,scope,seed,snapshot,image}=require('./helpers/client-delete-sqlite.cjs');
const {bridge}=require('./helpers/client-delete-bridge.cjs');
const {load}=require('./helpers/app-functions.cjs');
for(const mode of ['cancel','confirm','lost','second','staged','protected','stale','history','historyAlias','historyLost','historyDenied','historyFault','historyRevision','historyRevoked','historyBusy','historyBusyValid'])test('Cliente desde ficha hasta SQLite local · '+mode,async t=>{
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());await seed(db);
 const live={databaseId:scope.databaseId,cutId:scope.cutId,actor:{...actor},epoch:1};
 if(mode==='protected')db.prepare("UPDATE originals SET row=? WHERE path='sisventas/ventas/v'").run(JSON.stringify({clienteKey:'old',total:25,comisionTotal:6,items:[{qty:1,punit:25}]}));
 const original=()=>snapshot(db).snapshot.originals;
 const before=original(),previous=image(db),prompts=[],notes=[],calls=[],store=new Map();
 const rows=k=>Object.entries(before['sisventas/'+k]).map(([fbKey,x])=>({...x,fbKey}));
 let fault=false,busyResult;
 const history=mode.startsWith('history');
 const b=bridge({db,current:()=>{if(fault){fault=false;throw Error('authority unavailable');}return live;},checkpoint(point){
  if(mode==='historyBusyValid'&&point==='staged')busyResult=b.resolve({clientKey:'old'});
  if(mode==='historyBusy'&&point==='staged'){
   live.actor.canDeleteClient=false;
   busyResult=b.resolve({clientKey:'old'});
   live.actor.canDeleteClient=true;
  }
  if(point==='ack'&&['historyLost','historyFault','historyRevision','historyRevoked'].includes(mode))throw Error('lost');
  if(point===mode)throw Error('interrupted');
  if(point==='ack'&&mode==='lost')throw Error('lost');
 }});
 const port=Object.fromEntries(Object.keys(b).map(k=>[k,async x=>{calls.push(k);
   a.deepEqual(Object.keys(x).sort(),k==='prepare'?['clientKey']:['clientKey','operationId']);
   const pending=b[k](structuredClone(x));
   if(k==='resolve'&&calls.length===3){
    if(mode==='historyFault')fault=true;
    if(mode==='historyRevision')live.actor.permissionRevision++;
    if(mode==='historyRevoked')live.actor.canDeleteClient=false;
   }
   return structuredClone(await pending);}]));
 const c={console,Promise,Object,Array,String,Number,Date,currentRole:'admin',currentUserUid:actor.uid,currentUser:'Operador',
  PERMISOS_ROLES:{admin:{indiceRevision:4}},fbAuth:{currentUser:{uid:actor.uid}},fbDB:{app:{options:{databaseURL:'https://demo.invalid'}}},
  SVLegacyClientDeleteV4:port,clientesData:rows('clientes'),clientesUnificadosIndice:{},clientesUnificadosData:{},
  ventasList:rows('ventas'),pptoData:rows('presupuestos'),otData:rows('ordenes_trabajo'),_pagosListaActual:rows('pagos'),
  tienePermiso:k=>k==='clientes.eliminar',svConfirm:async m=>{prompts.push(m);if(mode==='stale')db.prepare("UPDATE originals SET row=? WHERE path='sisventas/clientes/old'").run(JSON.stringify({nombre:'Cliente de prueba',activo:false}));return mode!=='cancel';},notify:m=>notes.push(m),
  sessionStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)}};
 c.window=c;
 load(c,['svCapturarContextoOperacion','rolActualNormalizado','esAdmin','_svTxtClave','_svTxtNombre','_svVentaClaves','_svRegistroPerteneceVenta','_svVariantesClaveCliente','_svClienteClaves','_svRegistroPerteneceCliente','obtenerEstructuraClientePorLegacy','eliminarCliente','eliminarClienteDesdeHistorial']);
 if(history){
  const button={style:{},dataset:{},setAttribute(){}},rendered=new Error('botón creado');
  Object.assign(c,{document:{getElementById:id=>id==='hc-eliminar-cliente'?button:null},
   clienteRaizRegistro:r=>r,clientesDelGrupo:r=>[r],showPage(){throw rendered;}});
  load(c,['verHistorialCliente','svControlesCliente','esAdminOAdministrativo']);
  a.throws(()=>c.verHistorialCliente('old'),e=>e===rendered);
  a.equal(button.disabled,false);a.equal(button.dataset.cid,'old');
  if(mode==='historyAlias')c.clientesData[1].id='old';
  if(mode==='historyDenied')c.tienePermiso=()=>false;
  await c.eliminarClienteDesdeHistorial();
 }else await c.eliminarCliente({dataset:{cid:'old'}});
 if(['historyAlias','historyDenied'].includes(mode)){
  a.deepEqual(calls,[]);a.equal(prompts.length,0);a.deepEqual(original(),before);a.deepEqual(image(db),previous);return;
 }
 if(mode==='historyBusyValid')a.deepEqual(await busyResult,{status:'unknown'});
 if(mode==='historyBusy'){
  const busyStatus=await busyResult;
  a.equal(db.prepare('SELECT count(*) n FROM receipts').get().n,0);
  a.deepEqual(busyStatus,{status:'review'});
  a.deepEqual(original(),before);a.deepEqual(image(db),previous);return;
 }
 if(['historyRevision','historyRevoked','historyFault'].includes(mode)){
  a.equal(store.size,1);a.equal(prompts.length,1);
  const token=Array.from(store.values())[0];
  const intent=JSON.parse(token);
  a.equal(intent.clientKey,'old');
  a.equal(db.prepare('SELECT count(*) n FROM receipts').get().n,1);
  a.equal(notes.includes('Eliminación del cliente confirmada.'),false);
  live.actor={...actor};
  await c.eliminarClienteDesdeHistorial();
  a.deepEqual(calls,['prepare','confirm','resolve','resolve']);
  a.deepEqual(Array.from(store.values()),[token]);
  a.equal(notes.includes('Eliminación del cliente confirmada.'),false);
  return;
 }
 if(['protected','stale','second','staged'].includes(mode)){
  a.equal(prompts.length,mode==='protected'?0:1);
  if(mode==='stale')before['sisventas/clientes'].old.activo=false;
  a.deepEqual(original(),before);a.deepEqual(image(db),previous);
  a.equal(db.prepare('SELECT count(*) n FROM receipts').get().n,0);
  a.equal(calls.filter(k=>k==='confirm').length,mode==='protected'?0:1);
  return;
 }
 a.equal(prompts.length,1,JSON.stringify({calls,notes}));a.equal(store.size,0,notes.join(' '));
 if(mode==='cancel'){a.deepEqual(calls,['prepare']);a.deepEqual(original(),before);a.deepEqual(image(db),previous);return;}
 a.equal(notes.at(-1),'Eliminación del cliente confirmada.');
 a.deepEqual(calls,['lost','historyLost'].includes(mode)?['prepare','confirm','resolve']:['prepare','confirm']);
 a.equal(db.prepare('SELECT count(*) n FROM receipts').get().n,1);
 const expected=structuredClone(before);
 for(const [k,id] of Object.entries({clientes:'old',ventas:'v',pagos:'p',presupuestos:'b',ordenes_trabajo:'ot'}))delete expected['sisventas/'+k][id];
 a.deepEqual(original(),expected);
});
