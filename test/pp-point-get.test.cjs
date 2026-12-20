'use strict';
const {fixture}=require('./helpers/commercial-ownership-fixtures.cjs');
const {createCommercialOwnership}=require('../cotizador/commercial-ownership');
const assert=require('node:assert/strict');
const {test}=require('node:test');
function setup(){
 const {db}=fixture(),ref=db.ref.bind(db),events=[];
 db.root.sisventas.presupuestos.budget.responsableUid='a';
 db.ref=p=>({get:async()=>{events.push(p);try{return await ref(p).get();}finally{events.push('done:'+p);}}});
 const api=createCommercialOwnership({db,auth:{verifyIdToken:async uid=>({uid})},enabled:true,scopedReads:true,
  queryReader:async(p,field,id)=>{events.push('query');return {[id]:db.root.sv_usuarios[id]};}});
 const authorize=()=>api.authorize({method:'GET',url:'/comerciales/presupuestos/registro/budget',headers:{authorization:'Bearer a'}},'presupuestos');
 return {db,api,authorize,events};
}
test('GET de presupuesto propio solapa la ficha exacta con el contexto fresco',async()=>{
 const {api,authorize,events}=setup(),actor=await authorize();events.length=0;
 const rows=await api.visibleRecordsByIds(actor,'presupuestos',['budget']);
 assert.equal(rows.budget.total,200);
 const calls=events.filter(e=>!e.startsWith('done:'));
 assert.deepEqual(calls.slice().sort(),['query','sisventas/presupuestos/budget','sv_chat_roles/a','sv_permisos/vendedor']);
 assert.ok(events.indexOf('sisventas/presupuestos/budget')<events.indexOf('done:sv_chat_roles/a'));
});
test('La revisión fresca del módulo prevalece sobre el punto ya solicitado',async()=>{
 const {api,authorize,db}=setup(),actor=await authorize();
 db.root.sv_permisos.vendedor.indiceModulos={};
 await assert.rejects(api.visibleRecordsByIds(actor,'presupuestos',['budget']),e=>e.statusCode===403);
});
