'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {bridge}=require('./helpers/client-delete-bridge.cjs');
const {seed,actor,scope,snapshot,publish,image}=require('./helpers/client-delete-sqlite.cjs');
const review={code:'SV_CLIENT_DELETE_REVIEW'},input={clientKey:'old'};
const ref=({operationId,clientKey})=>({operationId,clientKey});
async function fixture(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sv-drift-')),file=path.join(dir,'case.sqlite');
 const connections=[];
 t.after(()=>{for(const db of connections)db.close();fs.rmSync(dir,{recursive:true,force:true});});
 function open(){
  const db=new DatabaseSync(file,{timeout:0});connections.push(db);return db;
 }
 const db=open();
 await seed(db);
 const live={actor:{...actor},databaseId:scope.databaseId,cutId:scope.cutId,epoch:1};
 const port=checkpoint=>bridge({db:open(),current:()=>live,checkpoint});
 const data=()=>[snapshot(db).snapshot.originals,image(db),db.prepare('SELECT * FROM receipts').all()];
 return {db,port,live,data,open};
}
const races={
 payment:['sisventas/pagos/new',{ventaKey:'v',monto:3}],
 commission:['sisventas/comisiones_generacion/new',{ventaKey:'v',monto:4}],
 ot:['sisventas/ordenes_trabajo/new',{ventaKey:'v',clienteKey:'old'}],
 stock:['sisventas/inventario_operativo/new',{general:3,stockFlowRevision:2,asignaciones:{v:1}}]
};
for(const [kind,[key,value]] of Object.entries(races)){
 test(kind+' committed on another connection beats stale confirmation',async t=>{
  const {db,port,data}=await fixture(t),p=port(),id=ref(await p.prepare(input));
  db.exec('BEGIN IMMEDIATE');
  db.prepare('INSERT INTO originals VALUES(?,?)').run(key,JSON.stringify(value));
  await publish(db);db.exec('COMMIT');
  const before=data();
  await a.rejects(p.confirm(id),review);
  a.deepEqual(data(),before);
  a.deepEqual(await port().resolve(id),{operationId:id.operationId,status:'unknown'});
 });
 test(kind+' external writer blocked and late SQL trigger rolls back entire delete',async t=>{
  const {db,port,data}=await fixture(t);
  let excluded=false;
  const p=port(point=>{
   if(point!=='locked')return;
   a.throws(()=>db.exec('BEGIN IMMEDIATE'),{errcode:5});
   excluded=true;
  });
  const id=ref(await p.prepare(input)),before=data();
  // Literal synthetic values only. Trigger simulates a second effect inside the same writer.
  db.exec("CREATE TRIGGER late AFTER INSERT ON receipts BEGIN INSERT INTO originals VALUES('"+key+"','"+JSON.stringify(value)+"'); END");
  await a.rejects(p.confirm(id),{...review,reason:'aborted'});
  a.equal(excluded,true);a.deepEqual(data(),before);
  a.equal(db.prepare('SELECT count(*) n FROM requests').get().n,1);
 });
}
for(const target of ['pagos/p','ordenes_trabajo/ot'])test('shared visible number on '+target+' cannot authorize removal',async t=>{
 const {db,port,data}=await fixture(t);
 db.exec('BEGIN IMMEDIATE');
 db.prepare('UPDATE originals SET row=json_set(row,?,?) WHERE path=?').run('$.id','V-31','sisventas/ventas/v');
 db.prepare('INSERT INTO originals VALUES(?,?)').run('sisventas/ventas/otherSale',JSON.stringify({clienteKey:'other',id:'S-31',total:40}));
 db.prepare('UPDATE originals SET row=json_set(row,?,?) WHERE path=?').run('$.numeroVenta','V-31','sisventas/'+target);
 await publish(db);db.exec('COMMIT');
 const p=port(),id=ref(await p.prepare(input)),before=data();
 await a.rejects(p.confirm(id),{...review,reason:'aborted'});
 a.deepEqual(data(),before);
});
test('lost ACK: only current authorized original scope may resolve after restart',async t=>{
 const {port,live,data}=await fixture(t);
 const p=port(point=>{if(point==='ack')throw Error('lost');});
 const id=ref(await p.prepare(input));
 await a.rejects(p.confirm(id),{code:'SV_CLIENT_DELETE_UNCONFIRMED'});
 const committed=data(),reader=port();
 a.equal((await reader.resolve(id)).status,'committed');
 live.actor.role='administrativo';
 live.epoch++;
 a.deepEqual(await reader.resolve(id),{status:'review'});
 a.throws(()=>port(),review);
 live.actor.role='admin';live.actor.permissionRevision++;
 const restored=port();
 a.deepEqual(await restored.resolve(id),{status:'review'});
 a.deepEqual(await restored.resolve(input),{status:'review'});
 await a.rejects(restored.prepare(input),review);
 await a.rejects(restored.confirm(id),review);
 a.deepEqual(data(),committed);
});
test('change of role while resolving retires the reader before disclosing ACK',async t=>{
 const {port,live}=await fixture(t),p=port();
 const id=ref(await p.prepare(input));
 await p.confirm(id);
 const resolving=p.resolve(id);
 live.actor.role='administrativo';
 a.deepEqual(await resolving,{status:'review'});
 live.actor.role='admin';
 a.deepEqual(await p.resolve(id),{status:'review'});
});
test('altered count, legacy receipt and actor mismatch cannot prove success',async t=>{
 const {port,db,live}=await fixture(t),p=port();
 const id=ref(await p.prepare(input));
 await p.confirm(id);
 const receipt=JSON.parse(db.prepare('SELECT body FROM receipts').get().body);
 // Simulate privileged storage corruption beyond the writer's SQL guards.
 db.exec('DROP TRIGGER lock_receipts_UPDATE');
 const update=db.prepare('UPDATE receipts SET body=? WHERE id=?');
 for(const changed of [{...receipt,count:8},{...receipt,contextHash:undefined},{...receipt,contextHash:'0'.repeat(64)}]){
  update.run(JSON.stringify(changed),id.operationId);
  a.deepEqual(await port().resolve(id),{status:'review'});
 }
 update.run(JSON.stringify(receipt),id.operationId);
 live.actor.uid='secondAdmin';
 a.deepEqual(await port().resolve(id),{status:'review'});
 a.equal(db.prepare('SELECT count(*) n FROM receipts').get().n,1);
});
test('receipt corruption within transaction aborts business and projections',async t=>{
 const {port,db,data}=await fixture(t);
 db.exec('DROP TRIGGER lock_receipts_UPDATE');
 db.exec("CREATE TRIGGER invalid AFTER INSERT ON receipts BEGIN UPDATE receipts SET body=json_set(body,'$.count',9); END");
 const p=port(),before=data(),id=ref(await p.prepare(input));
 await a.rejects(p.confirm(id),{...review,reason:'aborted'});
 a.deepEqual(data(),before);
});
