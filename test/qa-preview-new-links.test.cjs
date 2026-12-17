'use strict';
const test=require('node:test');
const a=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {seed,actor,scope}=require('./helpers/client-delete-sqlite.cjs');
const {bridge}=require('./helpers/client-delete-bridge.cjs');

async function setup(t){
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());await seed(db);
 const port=bridge({db,current:()=>({actor:{...actor},databaseId:scope.databaseId,cutId:scope.cutId,epoch:1})});
 const put=(path,doc)=>db.prepare('INSERT OR REPLACE INTO originals VALUES(?,?)').run('sisventas/'+path,JSON.stringify(doc));
 const state=()=>['originals','derived','requests','receipts'].map(k=>db.prepare('SELECT * FROM '+k+' ORDER BY rowid').all());
 put('ventas/foreignSale',{clienteKey:'other',total:98765});
 put('ordenes_trabajo/ot',{ventaKey:'v',remitosEntrega:{r:{id:'r',items:[{ventaKey:'v',cantidad:1}]}}});
 put('remitos/control',{ventaKey:'v',items:[{ventaKey:'v',cantidad:2}]});
 const read=()=>port.preview({clientKey:'old'});
 const first=await read();
 a.equal(first.docs.remitos,2);a.deepEqual(first.summary.pagos,{count:1,arsCents:2500});
 async function race(path,doc){
  const pending=read();put(path,doc);
  const after=state();
  await a.rejects(pending,{code:'SV_CLIENT_DELETE_REVIEW'});
  const fresh=await read();
  a.deepEqual(state(),after);a.equal(fresh.readOnly,true);
  a.doesNotMatch(JSON.stringify(fresh),/foreignSale|98765|other|secret/);
  a.deepEqual(fresh.summary.pagos,first.summary.pagos);
  a.deepEqual(fresh.summary.ventas,first.summary.ventas);
  return fresh;
 }
 return {race,put};
}
test('Nuevo pago con dos vínculos no suma ni expone el importe compartido',async t=>{
 const {race}=await setup(t);
 const r=await race('pagos/secret',{ventaKey:'v',ventaFbKey:'foreignSale',monto:98765});
 a.equal(r.shared.pagos,1);a.equal(r.amountsVerified,false);a.equal(r.docs.remitos,2);
});
test('Nueva copia con renglón ajeno excluye sólo el remito afectado',async t=>{
 const {race}=await setup(t);
 const r=await race('remitos/r',{operationId:'r',ventaKey:'v',items:[{clienteKey:'other',cantidad:1}]});
 a.equal(r.docs.remitos,1);a.equal(r.shared.remitos,1);a.equal(r.amountsVerified,false);
});
test('Cabecera con dos ventas no debe dejar el mismo remito contado por la OT',async t=>{
 const {race}=await setup(t);
 const r=await race('remitos/r',{operationId:'r',ventaKey:'v',ventaFbKey:'foreignSale',items:[{ventaKey:'v',cantidad:1}]});
 a.equal(r.shared.remitos,1);a.equal(r.amountsVerified,false);a.equal(r.docs.remitos,1);
});
test('Imputación inversa nueva en grupo cerrado sin actualizar cabecera exige revisión',async t=>{
 const {put,race}=await setup(t);
 put('pagos/p',{ventaKey:'v',grupoPago:'batch',monto:25});
 put('cobros_grupos/batch',{pagoKeys:{p:true},cantidadImputaciones:1,monto:25});
 const r=await race('pagos/secret',{ventaKey:'foreignSale',grupoPago:'batch',monto:98765});
 a.equal(r.amountsVerified,false);a.ok(r.shared.grupos||r.ambiguous.grupos);
});
