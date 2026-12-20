'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {account}=require('./helpers/f8-linked-purchase.cjs');
const DB=require('./helpers/oc-integral-sqlite.cjs'),Store=require('../cotizador/purchase-receipt-sqlite-v4');
const F=require('../cotizador/sale-financial-dependencies-model');
const {execute}=require('../cotizador/purchase-preparation-command-v4');
const sale='sisventas/ventas/s',listKey='venta_s',list='sisventas/listas_materiales/'+listKey,sessionId='demo-pagos123';
async function setup(t,paid){
 const initial=await require('./helpers/oc-preparation-seed.cjs')(t,paid,sessionId);
 const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'oc-prep-')),file=path.join(dir,'demo.sqlite');
 const db=DB.open(file,initial);
 t.after(()=>{db.close();fs.rmSync(dir,{force:true,recursive:true});});
 const current=()=>({uid:'u',role:'admin',permissionRevision:initial.sv_permisos.admin.indiceRevision,svAccessVersion:1,sessionId,cutId:'fixture-cut'});
 const run=async(command,beforeCommit)=>{
  const store=Store.open(file,DB.base);
  try{return await execute({store,current,sessionId,command,beforeCommit});}finally{store.close();}
 };
 const make=(kind,input,p)=>({kind,operationId:'oc-demo-'+kind,input:{...input,expectedHash:F.sourceDigest(db.point(p))}});
 return {file,run,db,initial,make,first:make('prepare-sale',{saleKey:'s'},sale)};
}
for(const paid of [100,242])test('F8 coordinated '+paid,async t=>{
 const {run,db,initial,make,first}=await setup(t,paid);
 for(const makeCommand of [()=>first,()=>make('save-materials',{listKey,decisions:[{index:0,include:true,existing:0,providerKey:'fixture',unitCost:20}]},list),()=>make('confirm',{listKey},list)]){
  const cmd=makeCommand(),ack=await run(cmd),state=db.load();
  a.equal(ack.committed,true);
  a.deepEqual(await run(cmd),ack);
  a.deepEqual(db.load(),state);
  account(state,paid);
  a.deepEqual(state.sisventas.pagos,initial.sisventas.pagos);
  a.deepEqual(state.sv_labor_indexes.paymentRefs_v1,initial.sv_labor_indexes.paymentRefs_v1);
  a.deepEqual(state.sv_sale_payment_history.v1.coverage,initial.sv_sale_payment_history.v1.coverage);
  a.equal(state.sv_sale_payment_history.v1.current.s.complete,false);
 }
 a.equal(db.count(),3);
 a.equal(db.point('sisventas/inventario_operativo/p0/enCompra'),2);
 a.equal(db.point(sale).ordenesCompraIds.length,1);
});
for(const [label,p,change] of [
 ['revocación','sv_chat_roles/u/activo',()=>false],
 ['secuencia','sv_labor_indexes/paymentRefs_v1/coverage/sequence',v=>v+1],
 ['índice financiero',F.ROOT+'/sales/s/sourceHash',()=> 'b'.repeat(64)],
 ['historial','sv_client_history/v1/state/revision',v=>v+1],
 ['preparación paralela','sisventas/listas_materiales/other',()=>({ventaFbKey:'s'})],
 ['protocolo','sv_purchase_protocol/config/ready',()=>false]
])test('rechazo antes del commit por '+label,async t=>{
 const {run,db,first}=await setup(t,100);
 let expected;
 await a.rejects(run(first,()=>{db.mutate(p,change(db.point(p)));expected=db.load();}),{code:'OC_REVIEW'});
 a.deepEqual(db.load(),expected);
 a.equal(db.count(),0);
});
test('cobertura previa obsoleta y doble envío',async t=>{
 const {run,db,first}=await setup(t,100);
 const p='sv_sale_payment_history/v1/coverage/sequence',v=db.point(p);
 db.mutate(p,v+1);
 await a.rejects(run(first),{code:'OC_REVIEW'});
 a.equal(db.count(),0);
 db.mutate(p,v);
 const results=await Promise.allSettled([run(first),run(first)]);
 a.equal(results.filter(r=>r.status==='fulfilled').length,1);
 const ack=await run(first);
 a.deepEqual(ack,db.one(first.operationId));
 await a.rejects(run({...first,input:{...first.input,saleKey:'otra'}}),{code:'OC_REVIEW'});
 db.mutate('sv_purchase_receipts/'+first.operationId+'/committed',false);
 await a.rejects(run(first),{code:'OC_REVIEW'});
 a.equal(db.count(),1);
});
test('no repara referencias financieras ausentes ni historial inconsistente',async t=>{
 const {run,db,first}=await setup(t,100);
 const image=F.image(sale,db.point(sale));
 for(const p of [F.ROOT+'/references/'+image.tokens[0]+'/'+F.digest(sale),'sv_client_history/v1/sources/ventas/s/row/totalCents']){
  const v=db.point(p);
  a.notEqual(v,null);
  db.mutate(p,null);
  const before=db.load();
  await a.rejects(run(first));
  a.deepEqual(db.load(),before);
  db.mutate(p,v);
 }
 a.equal(db.count(),0);
});
test('confirmación exige proveedor vigente y rollback ante corte antes de guardar acuse',async t=>{
 const {file,run,db,first,make}=await setup(t,100);
 await run(first);
 await run(make('save-materials',{listKey,decisions:[{index:0,include:true,existing:0,providerKey:'fixture',unitCost:20}]},list));
 const cmd=make('confirm',{listKey},list),path='sisventas/proveedores/fixture/activo';
 let expected;
 await a.rejects(run(cmd,()=>{db.mutate(path,false);expected=db.load();}),{code:'OC_REVIEW'});
 a.deepEqual(db.load(),expected);
 a.equal(db.count(),2);
 db.mutate(path,true);
 const prior=db.load();
 // The store is frozen. Intercept only the final SQLite statement via a trigger instead.
 const {DatabaseSync}=require('node:sqlite');
 const sql=new DatabaseSync(file);
 try{
  sql.exec("CREATE TRIGGER interrupted BEFORE INSERT ON oc_ack BEGIN SELECT RAISE(ABORT,'oc_cut'); END");
  await a.rejects(run(cmd),/oc_cut/);
  a.deepEqual(db.load(),prior);
  a.equal(db.count(),2);
  sql.exec("DROP TRIGGER interrupted");
 }finally{sql.close();}
 await run(cmd);
 a.equal(db.count(),3);
 account(db.load(),100);
});
for(const field of ['ventaFbKey','ventaId'])test('F2 detecta otra preparación indexada entre lectura y confirmación por '+field,async t=>{
 const {db,run,first}=await setup(t,100);
 const before=db.point(sale);
 const rival={ [field]:field==='ventaFbKey'?'s':before.id,active:true };
 a.equal(typeof rival[field],'string');
 const path='sisventas/listas_materiales/other';
 await a.rejects(run(first,()=>db.mutate(path,rival)),{code:'OC_REVIEW'});
 a.deepEqual(db.point(path),rival);
 a.deepEqual(db.point(sale),before);
 a.equal(db.count(),0);
});
test('F2 nunca recupera la colección de pendientes para comprobar su ausencia',async t=>{
 const {db,run,first}=await setup(t,100);
 await a.rejects(run(first,()=>db.mutate('sv_purchase_pending/other',{body:'x'.repeat(100000)})),{code:'OC_REVIEW'});
 a.equal(db.count(),0);
 a.equal(db.point('sv_purchase_pending/other/body').length,100000);
});
test('F2 bloquea preparación con índice ausente o lista codificada como array',async t=>{
 const {db,run,first,file}=await setup(t,100);
 db.mutate('sisventas/listas_materiales',[{ventaId:db.point(sale).id}]);
 await a.rejects(run(first),{code:'SV_PURCHASE_PREPARATION_READ'});
 a.equal(db.count(),0);
 db.mutate('sisventas/listas_materiales',null);
 const sql=new (require('node:sqlite').DatabaseSync)(file);
 try{sql.exec('DROP INDEX oc_material_sale');}finally{sql.close();}
 await a.rejects(run(first),{code:'SV_PURCHASE_PREPARATION_READ'});
 a.equal(db.count(),0);
});
