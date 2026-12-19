'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawnSync}=require('node:child_process');
const {open}=require('./helpers/oc-integral-sqlite.cjs'),{local}=require('./helpers/oc-durable-client.cjs');
const {capture}=require('./helpers/v4-oc-plan-measure.fixture.cjs');
const {fixture,get,set}=require('./helpers/purchase-order-receipt-persistence.fixture.cjs');
const origin='sv_purchase_receipt_origins/v1/receipt01';
async function setup(t,linked,indexed=false){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'oc-integral-'));
 const {before}=await capture(linked?'linked':'standalone');
 const request=(await fixture()).request;
 if(linked){
  request.orderKey='order';request.expectedRevision=2;
  request.lines[0].expectedItem=before.sisventas.ordenes.order.items[0];
  request.lines[0].quantity=2;request.lines[0].unitCost=12;
 }
 if(indexed)await require("./helpers/v4-oc-rtdb-lab.cjs").install(before);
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
const Finance=require('../cotizador/sale-financial-dependencies-model');
test('V4 vinculada con historial y finanzas activos conserva ambos índices tras corte',async t=>{
 const {step,db,client}=await setup(t,true,true);
 for(const kind of ['receipt','annul']){
  const prev=db.load();
  step(kind,'submit',{cutAt:'after'});
  const state=db.load(),sale=state.sisventas.ventas.sale;
  a.equal(sale._svReadRevision,(prev.sisventas.ventas.sale._svReadRevision??0)+1);
  a.equal(sale._svReadOperation,kind+'01');
  const rebuilt={sisventas:structuredClone(state.sisventas)};
  await require('./helpers/v4-oc-rtdb-lab.cjs').install(rebuilt);
  for(const key of ['sales','records'])a.deepEqual(get(state,Finance.ROOT+'/'+key),get(rebuilt,Finance.ROOT+'/'+key));
  a.deepEqual(get(state,Finance.ROOT+'/coverage/sources'),get(rebuilt,Finance.ROOT+'/coverage/sources'));
  a.deepEqual(state.sv_client_history.v1.sources,rebuilt.sv_client_history.v1.sources);
  const pending=client.pending();
  for(const path of ['sv_client_history_config/ready',Finance.ROOT+'/sales/sale/sourceHash']){
   const old=get(state,path);
   db.mutate(path,path.endsWith('ready')?false:'changed');
   a.notEqual(step(kind,'resolve').result?.status,'committed');
   a.equal(client.pending(),pending);
   db.mutate(path,old);
  }
  a.equal(step(kind,'resolve').result.status,'committed');
  a.deepEqual(db.load(),state);
 }
 a.equal(db.count(),2);
});
for(const path of ['sv_client_history_config/generation','sv_client_history/v1/state/revision',
 Finance.ROOT+'/coverage/revision',Finance.ROOT+'/sales/sale/sourceHash',
 'sisventas/ventas/sale/_svReadRevision','sisventas/ventas/sale/_svReadOperation']){
 test('carrera antes de confirmar, sin efectos parciales '+path,async t=>{
  const {step,db,before}=await setup(t,true,true);
  const value=path.toLowerCase().endsWith('revision')?93:'otro';
  const result=step('receipt','submit',{race:{path,value}});
  a.notEqual(result.result?.status,'committed');
  set(before,path,value);a.deepEqual(db.load(),before);a.equal(db.count(),0);
 });
}
for(const p of ['sv_client_history_config',Finance.ROOT+'/coverage']){
 test('índice incompleto impide la recepción vinculada '+p,async t=>{
  const {step,db}=await setup(t,true,true);
  db.mutate(p,null);
  const before=db.load();
  a.notEqual(step('receipt','submit').result?.status,'committed');
  a.equal(db.count(),0);a.deepEqual(db.load(),before);
 });
}

test('invalidación de cobros indivisible con rechazo y pérdida de ACK en ambas fases',async t=>{
 const {step,db,client,before}=await setup(t,true,true);
 const path='sv_sale_payment_history/v1/current/'+before.sisventas.ordenes.order.ventaFbKey+'/complete';
 for(const kind of ['receipt','annul']){
  db.mutate(path,true);
  const old=db.load();
  step(kind,'submit',{cutAt:'before',peer:true});
  a.deepEqual(db.load(),old);a.equal(db.one(kind+'01'),null);
  step(kind,'submit',{cutAt:'after'});
  a.equal(db.point(path),false);
  a.ok(db.one(kind+'01').targets.includes(path));
  const committed=db.load(),pending=client.pending();
  db.mutate(path,true);
  a.notEqual(step(kind,'resolve').result?.status,'committed');
  a.equal(client.pending(),pending);
  db.mutate(path,false);
  a.equal(step(kind,'resolve').result.status,'committed');
  a.deepEqual(db.load(),committed);
 }
});
