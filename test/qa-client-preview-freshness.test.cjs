'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {seed,actor,scope,snapshot}=require('./helpers/client-delete-sqlite.cjs');
const {bridge}=require('./helpers/client-delete-bridge.cjs');
const {preview,roots}=require('../cotizador/client-dependencies-preview-v4');
const input={clientKey:'old'};
async function fixture(t){
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());await seed(db);
 const current=()=>({actor:{...actor},databaseId:scope.databaseId,cutId:scope.cutId,epoch:1});
 const state=()=>['originals','derived','requests','receipts'].map(k=>db.prepare('SELECT * FROM '+k+' ORDER BY rowid').all());
 const take=()=>snapshot(db,roots).snapshot;
 function move(){
  const result=db.prepare('UPDATE originals SET row=? WHERE path=?').run(JSON.stringify({clienteKey:'other',total:25}),'sisventas/ventas/v');
  a.equal(result.changes,1);
 }
 return {state,take,move,open:()=>bridge({db,current})};
}
test('Fotografía histórica explícita conserva su corte aun si cambia la pertenencia',async t=>{
 const {take,state,move}=await fixture(t),old=take();
 move();const live=take(),before=state();
 a.equal(old.cutId,live.cutId);a.equal(old.databaseId,live.databaseId);
 const read=snapshot=>preview({...input,actor,snapshot});
 a.equal(read(old).summary.pagos.arsCents,2500);
 a.equal(read(live).summary.pagos,undefined);
 a.deepEqual(state(),before);
});
for(const phase of ['lectura','retorno'])test('Vista actual: reasignación en '+phase+' con el mismo corte exige revisión o resultado fresco',async t=>{
 const {open,state,move}=await fixture(t),port=open();
 a.equal((await port.preview(input)).summary.pagos.arsCents,2500);
 const pending=port.preview(input).then(value=>({value}),error=>({code:error.code}));
 let before;
 const change=()=>{move();before=state();};
 if(phase==='lectura')change();else queueMicrotask(change);
 const result=await pending;
 a.deepEqual(state(),before);
 const fresh=await open().preview(input);
 a.equal(fresh.readOnly,true);a.equal(fresh.summary.pagos,undefined);a.equal(fresh.summary.ventas,undefined);
 a.deepEqual(state(),before);
 if('code' in result)a.equal(result.code,'SV_CLIENT_DELETE_REVIEW');
 else a.deepEqual(result.value,fresh,'El puente devolvió la fotografía anterior como vista actual');
});
