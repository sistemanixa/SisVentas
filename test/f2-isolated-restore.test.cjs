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
const {DatabaseSync,backup}=require('node:sqlite');
async function setup(t,paid=100,quantity=1){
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
 function step(kind,action,overrides={},cwd=dir){
  const p=spawnSync(process.execPath,[require.resolve('./helpers/oc-integral-process.cjs')],{
   cwd,env:{...process.env,SV_TEST_OC_F8:'indexed-v2'},encoding:'utf8',
   input:JSON.stringify({uid:'u',kind,action,request,op:kind+'01',...overrides})});
  a.equal(p.status,overrides.cutAt==='after'?72:0,p.stderr+p.stdout);
  if(p.status===72)return;
  const out=JSON.parse(p.stdout);
  if(action==='resolve')a.equal(out.sends,0);
  return out;
 }
 return {step,db,client,dir,request};
}
// Stable source pair: submit process has already exited, no writers during backup.
async function reopen(t,dir){
 const copy=fs.mkdtempSync(path.join(os.tmpdir(),'f2-restored-'));
 for(const file of ['business.sqlite','client.sqlite']){
  const source=new DatabaseSync(path.join(dir,file),{readOnly:true});
  try{await backup(source,path.join(copy,file));}finally{source.close();}
 }
 const db=DB.open(path.join(copy,'business.sqlite')),client=local(copy);
 t.after(()=>{client.close();db.close();fs.rmSync(copy,{recursive:true,force:true});});
 return {db,client,copy};
}
for(const kind of ['receipt','annul'])test('F2 offline restore '+kind+' after process cut, independent data and intent',async t=>{
 const {step,db,client,dir,request}=await setup(t);
 if(kind==='annul')a.equal(step('receipt','submit').result.status,'committed');
 step(kind,'submit',{cutAt:'after'});
 const id=kind+'01',pending=client.pending(),original=db.load(),ack=db.one(id),count=db.count();
 a.equal(JSON.parse(pending).operationId,id);
 a.equal(ack.committed,true);
 const clean=await reopen(t,dir);
 const stale=await reopen(t,dir);
 const resolve=c=>step(kind,'resolve',{},c.copy);
 const result=resolve(clean);
 a.equal(result.result?.status,'committed',JSON.stringify(result));
 a.equal(result.result.operationId,id);
 a.equal(clean.client.pending(),undefined);
 a.equal(resolve(clean).result.status,'none');
 a.deepEqual(clean.db.load(),original);
 a.deepEqual(clean.db.one(id),ack);
 a.equal(clean.db.count(),count);
 if(kind==='receipt'){
  const order=stale.db.point('sisventas/ordenes/'+request.orderKey);
  const rival=step(kind,'submit',{peer:true,op:'receiptPeer02',request:{...request,expectedRevision:order._svReadRevision,
   lines:[{...request.lines[0],expectedItem:order.items[0]}]}},stale.copy);
  a.equal(rival.result?.status,'committed',JSON.stringify(rival));
  a.equal(stale.db.point('sisventas/inventario_operativo/p0/general'),2);
  a.equal(stale.db.point(sale).costoTotal,44);
  account(stale.db.load(),100);
 }else{
  // Synthetic revision conflict solely in the second restored file.
  const key='sv_client_history/v1/state';
  const prior=stale.db.point(key);
  stale.db.mutate(key,{...prior,revision:prior.revision+1});
 }
 const concurrent=stale.db.load(),n=stale.db.count();
 const attempt=resolve(stale);
 t.diagnostic(JSON.stringify({kind,restored:result.result.status,conflict:attempt.result?.status||attempt.error,sends:attempt.sends}));
 a.equal(attempt.error,'SV_OC_RECEIPT_CONFLICT');
 a.equal(stale.client.pending(),pending);
 a.deepEqual(stale.db.load(),concurrent);
 a.equal(stale.db.count(),n);
 a.deepEqual(stale.db.one(id),ack);
 a.deepEqual(db.load(),original);
 a.equal(db.count(),count);
 a.deepEqual(db.one(id),ack);
 a.equal(client.pending(),pending);
});
