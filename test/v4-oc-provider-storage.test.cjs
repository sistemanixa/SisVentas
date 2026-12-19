'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const {open,base}=require('./helpers/oc-integral-sqlite.cjs');
const {fixture,get}=require('./helpers/purchase-order-receipt-persistence.fixture.cjs');
const {capture}=require('./helpers/v4-oc-plan-measure.fixture.cjs');
const Adapter=require('../js/core/purchase-order-receipt-adapter.v1');
const Projection=require('../js/core/purchase-order-sale-projection.v1');
const Joint=require('../js/core/v4/receipt-joint');
const Store=require('../cotizador/purchase-receipt-sqlite-v4');
const actor={uid:'actor',claims:{uid:'actor',svAccessVersion:8}},cutId='fixture-cut';
async function setup(t,linked=true){
 const {before}=await capture(linked?'linked':'standalone');
 const {request}=await fixture();
 if(linked){
  request.orderKey='order';request.expectedRevision=2;
  Object.assign(request.lines[0],{expectedItem:before.sisventas.ordenes.order.items[0],quantity:2,unitCost:12});
 }
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v4-oc-private-'));
 const file=path.join(dir,'trial.sqlite');
 before.sisventas.ordenes.unrelated={note:'x'.repeat(1024*1024)};
 const db=open(file,before);
 t.after(()=>{db.close();fs.rmSync(dir,{recursive:true,force:true});});
 const options={identity:actor,current:()=>true,databaseId:base,cutId};
 const port=o=>db.connect({...options,...o});
 let intent;
 const adapter=Adapter.create({...Joint.client(async body=>{
  intent=JSON.parse(JSON.stringify(body));
  return {committed:true,operationId:body.operationId};
 }).create({actor,current:options.current,cutId}),databaseId:base,cutId,current:options.current,capture:()=>actor,
  readFresh:async p=>get(before,p),operationId:()=>'new01',canReceive:options.current,projectSale:Projection.create()});
 await adapter.commit(await adapter.prepare(request));
 assert.ok(intent);
 return {file,db,port,intent,before};
}
for(const linked of [false,true])test('bounded point reads and exact rollback when receipt cannot persist, linked='+linked,async t=>{
 const {file,db,port,intent,before}=await setup(t,linked);
 const conn=new DatabaseSync(file);
 try{
  conn.exec("CREATE TRIGGER blocked BEFORE INSERT ON oc_ack BEGIN SELECT RAISE(ABORT,'test'); END");
  await assert.rejects(port().send('receipt',intent));
  assert.deepEqual(db.load(),before);assert.equal(db.count(),0);
  conn.exec('DROP TRIGGER blocked');
 }finally{conn.close();}
 const rows={snapshot:[],atomic:[]};
 const service=port({observe:(phase,p,v)=>rows[phase].push({p,n:Buffer.byteLength(JSON.stringify(v))})});
 await service.send('receipt',intent);
 assert.equal(db.count(),1);
 const payment='sv_sale_payment_history/v1/current/sale/complete';
 assert.equal(db.point(payment),linked?false:null);
 assert.equal(db.one(intent.operationId).targets.includes(payment),linked);
 for(const phase of Object.values(rows))assert.ok(phase.every(({p})=>!p.startsWith('sv_sale_payment_history')));
 const stats={linked,sourceBytes:Buffer.byteLength(JSON.stringify(before)),targets:db.one(intent.operationId).targets.length};
 for(const [k,r] of Object.entries(rows)){
  assert.equal(new Set(r.map(s=>s.p)).size,r.length);
  const bytes=r.reduce((n,s)=>n+s.n,0);
  assert.ok(bytes<stats.sourceBytes/2);
  stats[k]={points:r.length,bytes};
 }
 assert.deepEqual(rows.snapshot.map(r=>r.p).sort(),rows.atomic.map(r=>r.p).sort());
 t.diagnostic(JSON.stringify(stats));
});
test('base bound and recovery cannot read unrelated data, clear after withdrawal or accept altered terminal',async t=>{
 const {file,db,port,intent}=await setup(t);
 assert.throws(()=>Store.open(file,'other'));
 const service=port();
 await service.send('receipt',intent);
 const args=['receipt',intent.orderKey,intent.operationId],e=await service.evidence(...args);
 await assert.rejects(e.readFresh('sisventas/ordenes/unrelated'));
 await assert.rejects(e.readFresh('sv_permisos/administrativo'));
 let cleared=false;
 db.mutate('sv_chat_roles/actor/activo',false);
 assert.throws(()=>e.clear(()=>{cleared=true;}));assert.equal(cleared,false);
 db.mutate('sv_chat_roles/actor/activo',true);
 const conn=new DatabaseSync(file);
 try{conn.prepare("UPDATE oc_ack SET body='{}'").run();}finally{conn.close();}
 await assert.rejects(service.evidence(...args));
 await assert.rejects(service.send('receipt',intent));
 assert.equal(db.count(),1);
});
test('unknown after synchronous commit resolves by verified terminal without resubmission',async t=>{
 const {db,port,intent}=await setup(t);
 let n=0;
 const result=await port({cut:phase=>{if(phase==='after'){n++;throw Error('lost ack');}}}).send('receipt',intent);
 assert.equal(result.committed,true);assert.equal(n,1);assert.equal(db.count(),1);
 assert.equal(db.load().sisventas.inventario_operativo.product.general,12);
});
test('un comprobante omitido sin excepción no deja una compra huérfana',async t=>{
 const {file,db,port,intent,before}=await setup(t,false);
 const conn=new DatabaseSync(file);
 try{
  conn.exec("CREATE TRIGGER omitted BEFORE INSERT ON oc_ack BEGIN SELECT RAISE(IGNORE); END");
  await assert.rejects(port().send('receipt',intent));
  assert.deepEqual(db.load(),before);assert.equal(db.count(),0);
 }finally{conn.close();}
});
test('lectura ausente no confunde ancestro inválido, y la transacción no se reutiliza',async t=>{
 const {file,db}=await setup(t,false);
 const store=Store.open(file,base);
 try{
  let escaped;
  store.atomic(tx=>{escaped=tx;tx.write('test/leaf',true);tx.write('test/empty',{});});
  assert.throws(()=>escaped.write('test/leaf',false));
  assert.throws(()=>db.point('test/leaf/sub'));
  assert.equal(db.point('test/missing'),null);
  assert.deepEqual(db.point('test/empty'),{});
  store.atomic(tx=>tx.write('test/leaf',null));
  assert.deepEqual(db.point('test'),{empty:{}});
 }finally{store.close();}
});
test('cambio de pago de sólo lectura o del espejo sin alterar la orden impide confirmar',async t=>{
 for(const p of ['sisventas/pagos/pay','sisventas/compras_resumen/inventario_operativo/product']){
  const {db,port,intent,before}=await setup(t);
  const next={...get(before,p),concurrent:true};
  const service=port({beforeApply({readPaths}){assert.ok(readPaths.includes(p));db.mutate(p,next);}});
  await assert.rejects(service.send('receipt',intent));
  assert.deepEqual(db.point(p),next);
  assert.deepEqual(db.point('sisventas/ordenes/order'),before.sisventas.ordenes.order);
  assert.deepEqual(db.point('sisventas/inventario_operativo/product'),before.sisventas.inventario_operativo.product);
  assert.equal(db.count(),0);
 }
});
