'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const {DatabaseSync}=require('node:sqlite');
const {create}=require('../cotizador/legacy-client-delete-service-v4');
const {COVERAGE_PATH}=require('../cotizador/payment-membership-index');
const Graph=require('../cotizador/sale-delete-target-index');
const {provider,seed,image,derive,publish,snapshot,scope,byID}=require('./helpers/client-delete-sqlite.cjs');
const Pages=require('../cotizador/commercial-pages-model').ROOT;
const Accounts=require('../cotizador/client-account-projection').ROOT;
const input={clientKey:scope.clientKey},review={code:'SV_CLIENT_DELETE_REVIEW'};
const state=db=>({originals:snapshot(db).snapshot.originals,indexes:image(db),receipts:db.prepare('SELECT * FROM receipts').all()});

// Independent connection and process. A writer must check ownership AFTER locking.
async function sale(file){
 const db=new DatabaseSync(file,{timeout:0});
 try{
  try{db.exec('BEGIN IMMEDIATE');}catch(e){if(e.errcode===5)return 'busy';throw e;}
  if(!snapshot(db).snapshot.originals['sisventas/clientes'].old)return 'missing';
  assert.deepEqual(image(db),await derive(db));
  db.prepare('INSERT INTO originals VALUES(?,?)').run('sisventas/ventas/concurrent',JSON.stringify({clienteKey:'old',total:41}));
  await publish(db);
  db.exec('COMMIT');
  return 'created';
 }finally{
  if(db.isTransaction)db.exec('ROLLBACK');
  db.close();
 }
}
if(process.argv[2]==='--sale'){
 sale(process.argv[3]).then(result=>process.stdout.write(result));
}else{
 const test=require('node:test');
 async function setup(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sv-delete-synthetic-'));
  const file=path.join(dir,'case.sqlite'),db=new DatabaseSync(file);
  t.after(()=>{db.close();fs.rmSync(dir,{recursive:true,force:true});});
  await seed(db);
  function concurrent(){
   const p=spawnSync(process.execPath,[__filename,'--sale',file],{timeout:10000,encoding:'utf8'});
   assert.equal(p.status,0,p.stderr);
   return p.stdout;
  }
  return {db,file,concurrent};
 }
 test('sale wins after reservation, stale confirmation keeps complete new cut',async t=>{
  const {db,concurrent}=await setup(t);
  const base=provider(db);
  let expected;
  const service=create({provider:{...base,reserve(request){
   const stored=base.reserve(request);
   assert.equal(concurrent(),'created');
   expected=state(db);
   return stored;
  }}});
  const h=await service.prepare(input);
  await assert.rejects(service.commit(h),review);
  assert.equal(expected.originals['sisventas/ventas'].concurrent.total,41);
  assert.deepEqual(state(db),expected);
  assert.deepEqual(image(db),await derive(db));
  assert.equal(byID(db,h.operationId).receipt,null);
 });
 test('delete wins, second writer excluded, reader sees only original cut until commit',async t=>{
  const {db,file,concurrent}=await setup(t);
  const prior=state(db);
  let observed=false;
  const service=create({provider:provider(db,point=>{
   if(point!=='staged')return;
   assert.equal(concurrent(),'busy');
   const reader=new DatabaseSync(file,{readOnly:true});
   try{assert.deepEqual(state(reader),prior);}finally{reader.close();}
   observed=true;
  })});
  const h=await service.prepare(input);
  assert.equal((await service.commit(h)).committed,true);
  assert.equal(observed,true);
  const after=state(db);
  assert.equal(after.receipts.length,1);
  assert.equal(prior.indexes[Pages+'/collectionTotals'].days['0000-00-00'].paidCents,2500);
  assert.equal(after.indexes[Pages+'/collectionTotals'].sales,0);
  assert.equal(after.indexes[Pages+'/collectionTotals'].payments,0);
  assert.equal(after.indexes[Pages+'/collectionTotals'].debtCents,0);
  assert.equal(after.indexes[Accounts+'/sources/payments/p'],undefined);
  assert.equal(after.indexes[Accounts+'/sources/sales/v'],undefined);
  assert.equal(after.indexes[Accounts+'/ledgers/all/'+prior.indexes[Accounts+'/sources/sales/v'].accountId],undefined);
  assert.equal(after.indexes[COVERAGE_PATH].paymentCount,0);
  assert.equal(prior.indexes[COVERAGE_PATH].paymentCount,1);
  assert.equal(after.indexes[Graph.ROOT+'/coverage'].records,0);
  assert.equal(prior.indexes[Graph.ROOT+'/coverage'].records,4);
  assert.deepEqual(image(db),await derive(db));
  assert.equal(concurrent(),'missing');
  assert.deepEqual(state(db),after);
 });
 test('incomplete derived coverage blocks publication without silent repair',async t=>{
  const {db}=await setup(t);
  const service=create({provider:provider(db)}),h=await service.prepare(input);
  assert.equal(db.prepare('DELETE FROM derived WHERE path=?').run(COVERAGE_PATH).changes,1);
  const before=state(db);
  await assert.rejects(service.commit(h),review);
  assert.deepEqual(state(db),before);
 });
 test('ambiguous client association stays in review before reservation',async t=>{
  const {db}=await setup(t);
  db.exec('BEGIN IMMEDIATE');
  db.prepare('UPDATE originals SET row=? WHERE path=?').run(JSON.stringify({clienteKey:'old',clienteFbKey:'other',total:25}),'sisventas/ventas/v');
  // Simulate inconsistent external data. A valid rebuild must refuse this row.
  db.exec('COMMIT');
  await assert.rejects(derive(db),{code:'ERR_ASSERTION',actual:'ambiguous'});
  const before=state(db);
  await assert.rejects(create({provider:provider(db)}).prepare(input),review);
  assert.deepEqual(state(db),before);
  assert.equal(db.prepare('SELECT count(*) n FROM requests').get().n,0);
 });

 test('other client keeps sale, partial payment and net debt on both projections',async t=>{
  const {db}=await setup(t);
  db.exec('BEGIN IMMEDIATE');
  const put=db.prepare('INSERT INTO originals VALUES(?,?)');
  put.run('sisventas/ventas/keep',JSON.stringify({clienteKey:'other',total:51}));
  put.run('sisventas/pagos/part',JSON.stringify({ventaKey:'keep',monto:11}));
  await publish(db);
  db.exec('COMMIT');
  const before=image(db),service=create({provider:provider(db)});
  const handle=await service.prepare(input);
  assert.equal((await service.commit(handle)).committed,true);
  const after=image(db),sale=after[Accounts+'/sources/sales/keep'];
  assert.equal(sale.public.balanceCents,4000);
  assert.equal(after[Pages+'/collectionTotals'].debtCents,4000);
  assert.equal(after[Pages+'/collectionTotals'].payments,1);
  assert.equal(after[Pages+'/collectionTotals'].sales,1);
  assert.ok(after[Accounts+'/ledgers/all/'+sale.accountId]);
  for(const key of [Accounts+'/sources/sales/keep',Accounts+'/sources/payments/part',
   Pages+'/records/sales/keep',Pages+'/records/payments/part']){
   assert.deepEqual(after[key],before[key]);
  }
 });
 for(const target of [Accounts+'/sources/payments/p',Pages+'/collectionTotals',Pages+'/records/sales/v','ledger']){
  test('concurrent loss of '+target+' blocks without repair',async t=>{
   const {db}=await setup(t);
   const service=create({provider:provider(db)}),h=await service.prepare(input);
   const key=target==='ledger'?Accounts+'/ledgers/all/'+image(db)[Accounts+'/sources/sales/v'].accountId:target;
   assert.equal(db.prepare('DELETE FROM derived WHERE path=?').run(key).changes,1);
   const before=state(db);
   await assert.rejects(service.commit(h),review);
   assert.deepEqual(state(db),before);
   assert.equal(byID(db,h.operationId).receipt,null);
  });
 }
 test('unresolved unrelated legacy owner blocks complete rebuild before publication',async t=>{
  const {db}=await setup(t);
  db.prepare('INSERT INTO originals VALUES(?,?)').run('sisventas/ventas/unresolved',JSON.stringify({
   clienteKey:'other',total:20,creadaPor:'Sin directorio'}));
  const before=state(db),service=create({provider:provider(db)});
  const h=await service.prepare(input);
  await assert.rejects(service.commit(h),review);
  assert.deepEqual(state(db),before);
 });
}
