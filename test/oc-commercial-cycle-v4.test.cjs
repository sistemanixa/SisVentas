'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {spawnSync}=require('node:child_process'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const F=require('../cotizador/sale-financial-dependencies-model');
const DB=require('./helpers/oc-integral-sqlite.cjs');
const {local}=require('./helpers/oc-durable-client.cjs');
const {account}=require('./helpers/f8-linked-purchase.cjs');
const Store=require('../cotizador/purchase-receipt-sqlite-v4');
const {execute}=require('../cotizador/purchase-preparation-command-v4');
const sessionId='demo-pagos123',listKey='venta_s',sale='sisventas/ventas/s';
const history='sv_sale_payment_history/v1/coverage',protocol='sv_purchase_protocol/config';
async function setup(t,paid=100,quantity=2){
 const initial=await require('./helpers/oc-preparation-seed.cjs')(t,paid,sessionId);
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'oc-cycle-')),file=path.join(dir,'business.sqlite');
 const db=DB.open(file,initial),client=local(dir,true);
 t.after(()=>{client.close();db.close();fs.rmSync(dir,{recursive:true,force:true});});
 const current=()=>({uid:'u',role:'admin',permissionRevision:initial.sv_permisos.admin.indiceRevision,svAccessVersion:1,sessionId,cutId:'fixture-cut'});
 for(const [kind,body] of [['prepare-sale',{saleKey:'s'}],['save-materials',{listKey,decisions:[{index:0,include:true,existing:0,providerKey:'fixture',unitCost:20}]}],['confirm',{listKey}]]){
  const store=Store.open(file,DB.base);
  const input={...body,expectedHash:F.sourceDigest(db.point(kind==='prepare-sale'?sale:'sisventas/listas_materiales/'+listKey))};
  try{await execute({store,current,sessionId,command:{kind,operationId:'f8-fixture-'+kind,input}});}finally{store.close();}
  account(db.load(),paid);
 }
 a.equal(db.count(),3);
 const orderKey=db.point(sale).ordenesCompraIds[0],order=db.point('sisventas/ordenes/'+orderKey);
 const request={orderKey,expectedRevision:order._svReadRevision,lines:[{index:0,quantity,expectedItem:order.items[0],unitCost:22,providerKey:'fixture',provider:'Proveedor ficticio'}]};
 function step(kind,action,overrides={}){
  const p=spawnSync(process.execPath,[require.resolve('./helpers/oc-integral-process.cjs')],{
   cwd:dir,env:{...process.env,SV_TEST_OC_F8:'indexed-v2'},encoding:'utf8',
   input:JSON.stringify({uid:'u',kind,action,request,op:kind+'01',...overrides})});
  a.equal(p.status,overrides.cutAt==='after'?72:0,p.stderr+p.stdout);
  if(p.status===72)return;
  const out=JSON.parse(p.stdout);
  if(action==='resolve')a.equal(out.sends,0);
  return out;
 }
 return {step,db,client,initial};
}
for(const [paid,quantity] of [[100,2],[242,1]])test('F8 SQLite one file, two lost ACKs, paid '+paid,async t=>{
 const {step,db,client,initial}=await setup(t,paid,quantity);
 for(const kind of ['receipt','annul']){
  step(kind,'submit',{cutAt:'after'});
  const sealed=db.load(),pending=client.pending(),id=kind+'01';
  a.equal(JSON.parse(pending).operationId,id);
  a.equal(db.one(id).coordinatedSession,sessionId);
  a.equal(db.count(),kind==='receipt'?4:5);
  account(sealed,paid);
  a.deepEqual(sealed.sisventas.pagos,initial.sisventas.pagos);
  a.deepEqual(sealed.sv_labor_indexes.paymentRefs_v1,initial.sv_labor_indexes.paymentRefs_v1);
  a.deepEqual(db.point(history),initial.sv_sale_payment_history.v1.coverage);
  a.equal(db.point('sv_sale_payment_history/v1/current/s/complete'),false);
  a.equal(db.point('sv_purchase_receipt_origins/v1/receipt01').reversedBy,kind==='annul'?'annul01':undefined);
  for(const root of [sealed.sisventas,sealed.sisventas.compras_resumen])
   a.equal(root.inventario_operativo.p0.general,kind==='receipt'?quantity:0);
  a.equal(db.point(sale).costoTotal,kind==='receipt'?40+quantity*2:40);
  const original=db.point(history);
  db.mutate(history,{...original,sequence:original.sequence+1});
  a.notEqual(step(kind,'resolve').result?.status,'committed');a.equal(client.pending(),pending);
  db.mutate(history,original);
  const result=step(kind,'resolve');
  a.equal(result.result?.status,'committed',JSON.stringify(result));
  a.equal(result.result.operationId,id);a.equal(client.pending(),undefined);
  a.deepEqual(db.load(),sealed);
 }
});
for(const kind of ['receipt','annul'])test('F8 '+kind+' serializes concurrent coverage changes',async t=>{
 const {step,db}=await setup(t);
 if(kind==='annul')a.equal(step('receipt','submit').result?.status,'committed');
 const count=db.count(),prior=db.point(history),saved=db.load();
 const out=step(kind,'submit',{race:{path:history,value:{...prior,revision:prior.revision+1}}});
 a.equal(out.sends,1);a.notEqual(out.result?.status,'committed');
 a.equal(db.count(),count);a.equal(db.point(history).revision,prior.revision+1);
 saved.sv_sale_payment_history.v1.coverage.revision++;
 a.deepEqual(db.load(),saved);
});
for(const kind of ['receipt','annul'])test('F8 '+kind+' rejects other session, active lease, SDK request and foreign operation at the barrier',async t=>{
 const {step,db}=await setup(t);
 if(kind==='annul')a.equal(step('receipt','submit').result?.status,'committed');
 const n=db.count(),initial=db.load(),id=kind+'01';
 for(const [target,value] of [
  [protocol+'/paymentHistorySession','demo-different'],
  ['sv_labor_guard',{opId:'concurrent',actorUid:'u',expiresAt:Date.now()+60000}],
  ['sv_purchase_requests/'+id,{operationId:id,actorUid:'other'}],
  ['sv_purchase_pending/other',true]
 ]){
  const prior=db.point(target);
  const out=step(kind,'submit',{peer:true,race:{path:target,value}});
  a.equal(out.sends,1);
  a.notEqual(out.result?.status,'committed');
  a.equal(db.count(),n);
  a.equal(db.one(id),null);
  a.deepEqual(db.point(target),value);
  const parent=target.split('/')[0];
  db.mutate(parent,initial[parent]??null);
  a.deepEqual(db.point(target),prior);
  a.deepEqual(db.load(),initial);
 }
});
