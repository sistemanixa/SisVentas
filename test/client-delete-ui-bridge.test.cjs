'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {actor,scope,seed,snapshot,image}=require('./helpers/client-delete-sqlite.cjs');
const {bridge}=require('./helpers/client-delete-bridge.cjs');
const {load}=require('./helpers/app-functions.cjs');
for(const mode of ['cancel','confirm','lost','second','staged','protected','stale'])test('Cliente desde ficha hasta SQLite local · '+mode,async t=>{
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());await seed(db);
 const live={databaseId:scope.databaseId,cutId:scope.cutId,actor:{...actor},epoch:1};
 if(mode==='protected')db.prepare("UPDATE originals SET row=? WHERE path='sisventas/ventas/v'").run(JSON.stringify({clienteKey:'old',total:25,comisionTotal:6,items:[{qty:1,punit:25}]}));
 const original=()=>snapshot(db).snapshot.originals;
 const before=original(),previous=image(db),prompts=[],notes=[],calls=[],store=new Map();
 const rows=k=>Object.entries(before['sisventas/'+k]).map(([fbKey,x])=>({...x,fbKey}));
 const b=bridge({db,current:()=>live,checkpoint(point){if(point===mode)throw Error('interrupted');if(point==='ack'&&mode==='lost')throw Error('lost');}});
 const port=Object.fromEntries(Object.keys(b).map(k=>[k,async x=>{calls.push(k);return structuredClone(await b[k](structuredClone(x)));}]));
 const c={console,Promise,Object,Array,String,Number,Date,currentRole:'admin',currentUserUid:actor.uid,currentUser:'Operador',
  PERMISOS_ROLES:{admin:{indiceRevision:4}},fbAuth:{currentUser:{uid:actor.uid}},fbDB:{app:{options:{databaseURL:'https://demo.invalid'}}},
  SVLegacyClientDeleteV4:port,clientesData:rows('clientes'),clientesUnificadosIndice:{},clientesUnificadosData:{},
  ventasList:rows('ventas'),pptoData:rows('presupuestos'),otData:rows('ordenes_trabajo'),_pagosListaActual:rows('pagos'),
  tienePermiso:k=>k==='clientes.eliminar',svConfirm:async m=>{prompts.push(m);if(mode==='stale')db.prepare("UPDATE originals SET row=? WHERE path='sisventas/clientes/old'").run(JSON.stringify({nombre:'Cliente de prueba',activo:false}));return mode!=='cancel';},notify:m=>notes.push(m),
  sessionStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)}};
 c.window=c;
 load(c,['svCapturarContextoOperacion','rolActualNormalizado','esAdmin','_svTxtClave','_svTxtNombre','_svVentaClaves','_svRegistroPerteneceVenta','_svVariantesClaveCliente','_svClienteClaves','_svRegistroPerteneceCliente','obtenerEstructuraClientePorLegacy','eliminarCliente']);
 await c.eliminarCliente({dataset:{cid:'old'}});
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
 a.deepEqual(calls,mode==='lost'?['prepare','confirm','resolve']:['prepare','confirm']);
 a.equal(db.prepare('SELECT count(*) n FROM receipts').get().n,1);
 const expected=structuredClone(before);
 for(const [k,id] of Object.entries({clientes:'old',ventas:'v',pagos:'p',presupuestos:'b',ordenes_trabajo:'ot'}))delete expected['sisventas/'+k][id];
 a.deepEqual(original(),expected);
});
