'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {seed,actor,scope,snapshot}=require('./helpers/client-delete-sqlite.cjs');
const {bridge}=require('./helpers/client-delete-bridge.cjs');
const {createPreview}=require('../cotizador/legacy-client-delete-service-v4');
const input={clientKey:'old'},review={code:'SV_CLIENT_DELETE_REVIEW'};
async function setup(t){
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());await seed(db);
 const live={actor:{...actor},databaseId:scope.databaseId,cutId:scope.cutId,epoch:1};
 const current=()=>live,port=bridge({db,current});
 const state=()=>['originals','derived','requests','receipts'].map(k=>db.prepare('SELECT * FROM '+k+' ORDER BY rowid').all());
 const put=(k,row)=>db.prepare('INSERT OR REPLACE INTO originals VALUES(?,?)').run('sisventas/'+k,JSON.stringify(row));
 return {db,live,current,port,state,put};
}
for(const k of ['uid','cutId'])test('Tras resolver la lectura y antes de que el puente devuelva el informe cambia '+k,async t=>{
 const {live,port,state}=await setup(t),before=state();
 const pending=port.preview(input);
 queueMicrotask(()=>{if(k==='uid')live.actor.uid='otherAdmin';else live.cutId='later';});
 await a.rejects(pending,review);a.deepEqual(state(),before);
});
test('Reasignación de venta mientras se lee y avance de corte descartan la foto anterior',async t=>{
 const {live,current,db,state,put}=await setup(t);
 let release;
 const view=createPreview({current,inspect:({roots})=>{
  const old=snapshot(db,roots).snapshot;return new Promise(resolve=>{release=()=>resolve(old);});
 }});
 const pending=view(input);
 put('ventas/v',{clienteKey:'other',responsableUid:'otherAgent',total:25});
 live.cutId='later';const before=state();release();
 await a.rejects(pending,review);a.deepEqual(state(),before);
});
test('El puente rechaza una reasignación posterior aunque no cambie el corte',async t=>{
 const {port,state,put}=await setup(t);
 const pending=port.preview(input);
 put('ventas/v',{clienteKey:'other',responsableUid:'otherAgent',total:25});
 const before=state();await a.rejects(pending,review);const fresh=await port.preview(input);
 a.equal(fresh.summary.pagos,undefined);a.equal(fresh.summary.ventas,undefined);
 a.deepEqual(state(),before);
});
for(const mode of ['inside','outside','both'])test('Ocultar remito compartido '+mode,async t=>{
 const {port,state,put}=await setup(t);
 put('ventas/foreignSale',{clienteKey:'other',total:98765});
 const doc={id:'foreignReceipt',items:[{ventaKey:'v',cantidad:1},{ventaKey:'foreignSale',cantidad:999}]};
 if(mode!=='outside')put('ordenes_trabajo/ot',{ventaKey:'v',remitosEntrega:{foreignReceipt:doc}});
 if(mode!=='inside')put('remitos/foreignReceipt',{ventaKey:'v',...doc});
 const before=state(),r=await port.preview(input);
 a.deepEqual(state(),before);a.equal(r.readOnly,true);a.doesNotMatch(JSON.stringify(r),/foreign|98765|999|other/i);
 a.deepEqual(r.summary.pagos,{count:1,arsCents:2500});
 a.deepEqual([r.docs.remitos,r.shared.remitos,r.amountsVerified],[0,1,false]);
});
