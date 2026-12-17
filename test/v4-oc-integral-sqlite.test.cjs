'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawnSync}=require('node:child_process');
const {open}=require('./helpers/oc-integral-sqlite.cjs'),{local}=require('./helpers/oc-durable-client.cjs');
const {capture}=require('./helpers/v4-oc-plan-measure.fixture.cjs');
const {fixture,get,set}=require('./helpers/purchase-order-receipt-persistence.fixture.cjs');
const origin='sv_purchase_receipt_origins/v1/receipt01';
async function setup(t,linked){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'oc-integral-'));
 const {before}=await capture(linked?'linked':'standalone');
 const request=(await fixture()).request;
 if(linked){
  request.orderKey='order';request.expectedRevision=2;
  request.lines[0].expectedItem=before.sisventas.ordenes.order.items[0];
  request.lines[0].quantity=2;request.lines[0].unitCost=12;
 }
 const db=open(path.join(dir,'business.sqlite'),before),client=local(dir,true);
 t.after(()=>{db.close();client.close();fs.rmSync(dir,{recursive:true,force:true});});
 function step(kind,action,opts={}){
  const p=spawnSync(process.execPath,[require.resolve('./helpers/oc-integral-process.cjs')],{
   cwd:dir,input:JSON.stringify({kind,action,request,op:kind+'01',...opts}),encoding:'utf8'});
  const out=p.stdout?JSON.parse(p.stdout):null;
  a.equal(p.status,opts.cutAt==='before'?71:opts.cutAt==='after'?72:0,p.stderr+JSON.stringify(out));
  if(action==='resolve')a.equal(out.sends,0);
  return out;
 }
 return {step,db,client,before,request};
}
for(const linked of [false,true])test('UMD → Consumer → SQLite, dos cortes después del commit, vinculada='+linked,async t=>{
 const {step,db,client,before,request}=await setup(t,linked);
 for(const kind of ['receipt','annul']){
  step(kind,'submit',{cutAt:'after'});
  const state=db.load(),pending=client.pending();
  a.equal(JSON.parse(pending).operationId,kind+'01');
  a.equal(db.count(),kind==='receipt'?1:2);
  const value=kind==='annul'?10:linked?12:11;
  for(const root of [state.sisventas,state.sisventas.compras_resumen])a.equal(root.inventario_operativo.product.general,value);
  a.equal(get(state,origin).reversedBy,kind==='annul'?'annul01':undefined);
  if(linked){
   const key=state.sisventas.ordenes[request.orderKey].ventaFbKey;
   const sale=state.sisventas.ventas[key],previous=before.sisventas.ventas[key];
   a.equal(sale.margenPct,kind==='annul'?86:76);
   a.equal(sale.costoTotal,kind==='annul'?14:24);
   for(const k of ['total','pagos','comisiones'])a.deepEqual(sale[k],previous[k]);
  }
  for(const vars of [{uid:'other'},{databaseId:'other'},{cutId:'other'}]){
   a.notEqual(step(kind,'resolve',vars).result?.status,'committed');a.equal(client.pending(),pending);
  }
  const result=step(kind,'resolve');a.equal(result.result?.status,'committed',JSON.stringify(result));
  a.equal(result.result.operationId,kind+'01');a.equal(client.pending(),undefined);
  a.equal(step(kind,'resolve').result.status,'none');a.deepEqual(db.load(),state);
 }
});
for(const kind of ['receipt','annul']){
 test('corte antes de commit '+kind+' mantiene pendiente y OLD íntegro',async t=>{
  const {step,db,client}=await setup(t,true);
  if(kind==='annul')a.equal(step('receipt','submit').result.status,'committed');
  const tree=db.load(),n=db.count();
  step(kind,'submit',{cutAt:'before'});
  const raw=client.pending();a.ok(raw);
  a.equal(db.one(kind+'01'),null);
  a.notEqual(step(kind,'resolve').result?.status,'committed');
  a.equal(client.pending(),raw);a.equal(db.count(),n);a.deepEqual(db.load(),tree);
 });
 test('acuse '+kind+' exige también proyección, origen y autoridad vigentes',async t=>{
  const {step,db,client}=await setup(t,true);
  if(kind==='annul')a.equal(step('receipt','submit').result.status,'committed');
  step(kind,'submit',{cutAt:'after'});
  const terminal=db.one(kind+'01'),raw=client.pending(),tree=db.load();
  const projection=terminal.targets.find(p=>p.startsWith('sv_commercial_pages/'));
  a.ok(projection,JSON.stringify(terminal.targets.slice(-5)));
  for(const [p,v]of [[origin,null],[projection,{changed:true}],['sv_access_resets/actor/required',true]]){
   const old=get(tree,p);db.mutate(p,v);
   a.notEqual(step(kind,'resolve').result?.status,'committed');
   a.equal(client.pending(),raw);db.mutate(p,old);
  }
  a.equal(step(kind,'resolve').result.status,'committed');a.deepEqual(db.load(),tree);
 });
}
test('dos solicitudes iguales en el proveedor usan un terminal y una alterada no comparte identidad',async t=>{
 const {step,db}=await setup(t,true);
 for(const kind of ['receipt','annul']){
  const out=step(kind,'submit',{race:'duplicate'});
  a.equal(out.result?.status,'committed',JSON.stringify(out));
  a.equal(out.sends,1);a.equal(db.count(),kind==='receipt'?1:2);
 }
});
for(const race of ['derived','session',{path:origin,value:{occupied:true}},{path:'sv_permisos/administrativo/indiceRevision',value:5},{path:'sisventas/inventario_operativo/product/general',value:9}]){
 test('cambio entre validación y commit '+(race.path||race),async t=>{
  const {step,db,before}=await setup(t,true);
  const out=step('receipt','submit',{race});
  a.equal(out.sends,1);a.notEqual(out.result?.status,'committed');
  a.equal(db.count(),0);
  if(race.path)set(before,race.path,race.value);
  if(race==='derived'){
   a.notDeepEqual(db.load(),before);a.deepEqual(db.load().sisventas,before.sisventas);
  }else a.deepEqual(db.load(),before);
 });
}
for(const kind of ['receipt','annul'])test('dos clientes y conexiones compiten por el mismo OLD '+kind,async t=>{
 const {step,db}=await setup(t,true);
 if(kind==='annul')a.equal(step('receipt','submit').result.status,'committed');
 const out=step(kind,'submit',{race:'peer'});
 a.notEqual(out.result?.status,'committed');
 a.equal(db.one(kind+'01'),null);
 a.equal(db.one('peer02')?.kind,kind,JSON.stringify(out));
 a.equal(db.count(),kind==='receipt'?1:2);
 const state=db.load();
 a.equal(state.sisventas.inventario_operativo.product.general,kind==='receipt'?12:10);
 a.equal(state.sisventas.ventas.sale.costoTotal,kind==='receipt'?24:14);
 if(kind==='annul')a.equal(get(state,origin).reversedBy,'peer02');
 else a.equal(get(state,origin),null);
});
