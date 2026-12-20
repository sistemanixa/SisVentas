'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const F=require('../cotizador/sale-financial-dependencies-model');
const DB=require('./helpers/oc-integral-sqlite.cjs');
const {local}=require('./helpers/oc-durable-client.cjs');
const {account}=require('./helpers/f8-linked-purchase.cjs');
const Store=require('../cotizador/purchase-receipt-sqlite-v4');
const {execute}=require('../cotizador/purchase-preparation-command-v4');
const sessionId='demo-pagos123',listKey='venta_s',sale='sisventas/ventas/s';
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
 return {db,file,client,request,dir};
}
const Provider=require('../cotizador/purchase-receipt-conditional-provider-v4');
const Adapter=require('../js/core/purchase-order-receipt-adapter.v1');
const Projection=require('../js/core/purchase-order-sale-projection.v1');
const Joint=require('../js/core/v4/receipt-joint');
const identity={uid:'u',claims:{uid:'u',svAccessVersion:1}},databaseId=DB.base,cutId='fixture-cut';
async function submit(kind,{db,client,request},send){
 const common={capture:()=>identity,current:()=>true,databaseId,cutId,readFresh:async p=>db.point(p),operationId:()=>kind+'01'};
 const {orderKey}=request;
 if(kind==='receipt'){
  const joint=Joint.client(send,q=>common.readFresh('sv_purchase_receipt_origins/v1/'+q.operationId)).create({current:common.current,actor:identity,cutId});
  const api=Adapter.create({...common,...joint,canReceive:common.current,pendingStorage:client.pendingStorage,projectSale:Projection.create()});
  return api.commit(await api.prepare(request));
 }
 const order=db.point('sisventas/ordenes/'+orderKey);
 const api=require('../js/core/v4/receipt-annul-session').create({...common,storage:client.pendingStorage,sendIntent:send});
 return api.submit({orderKey,expectedHash:F.sourceDigest(order),declaration:{
  kind:'incorrect-entry',reason:'Ingreso incorrecto ficticio',receiptIds:order.recepciones.map(e=>e.id),
  quantities:[{index:0,quantity:1}],custody:'none-affected',priorEffect:'not-reversed'}});
}
function observe(file,beforeApply,events,onWrite){
 const base=Store.open(file,databaseId);
 const trace=(scope,phase)=>({...scope,read(p){
  const v=scope.read(p);
  events.push([phase,p,structuredClone(v)]);
  return v;
 }});
 const store={databaseId,snapshot:()=>trace(base.snapshot(),'old'),atomic:fn=>{try{return base.atomic(tx=>fn({
  ...trace(tx,'check'),one(id){events.push(['one',id]);return tx.one(id);},
  write(p,v){events.push(['write',p]);tx.write(p,v);onWrite?.();},insert(v){events.push(['ack',v.operationId]);tx.insert(v);}
 }));}catch(e){events.push(['abort',e.code,e.statusCode]);throw e;}}};
 const provider=Provider.create({store,Adapter,Projection,Joint,current:()=>true,authenticatedActor:async()=>identity,
  databaseId,cutId,coordinatedSession:sessionId,beforeApply});
 return {provider,close:base.close};
}
const {DatabaseSync,backup}=require('node:sqlite');
async function checkpoint(file,target){
 const db=new DatabaseSync(file,{readOnly:true});
 try{await backup(db,target);}finally{db.close();}
}
function casesFor(kind,old){
 const families={
  role:'sv_chat_roles/u',access:'sv_access_resets/u',permission:'sv_permisos/admin',
  order:'sisventas/ordenes/',orderMirror:'sisventas/compras_resumen/ordenes/',
  sku:'sisventas/inventario_operativo/',skuMirror:'sisventas/compras_resumen/inventario_operativo/',
  origin:'sv_purchase_receipt_origins/v1/',sale:'sisventas/ventas/s',payment:'sisventas/pagos/p',
  membership:'sv_labor_indexes/paymentRefs_v1/technical/',account:'sv_client_accounts/v1/sources/',
  directory:'sv_client_accounts/v1/directory/',commercial:'sv_commercial_pages/v1/records/',
  graph:'sv_sale_delete_relations/v1/records/',financial:'sv_sale_financial_dependencies/v1/records/',
  alias:'sv_sale_financial_dependencies/v1/aliases/',history:'sv_client_history/v1/sources/ventas/s',
  paidHistory:'sv_client_history/v1/sources/pagos/p',shape:'sv_purchase_exterior_source_shapes/',
  claim:'sv_purchase_approvals/',cut:'sisventas/config/stockFlow',
  search:kind==='receipt'?'sv_client_accounts/v1/search/':'sv_commercial_pages/v1/search/',
  related:kind==='receipt'?'sisventas/ordenes_trabajo/':'sv_sale_delete_relations/v1/refs/'
 };
 return Object.entries(families).map(([label,prefix])=>{
  const p=[...old.keys()].find(p=>p===prefix||p.startsWith(prefix));
  a.ok(p,label);
  const prior=old.get(p);
  if(label==='claim')a.equal(prior,null);
  const value=prior===null?{operationId:'competing'}:typeof prior==='object'&&!Array.isArray(prior)?
    {...prior,concurrentRevision:92}:prior===true?false:true;
  return {label,p,value};
 });
}
async function race(dir,source,kind,intent,{label,p,value}){
 const copy=path.join(dir,kind+'-'+label+'.sqlite');
 fs.copyFileSync(source,copy);
 const peer=DB.open(copy),events=[];
 let winner;
 const {provider,close}=observe(copy,()=>{
  peer.mutate(p,value);
  winner=peer.load();
 },events);
 try{
  const n=peer.count();
  await a.rejects(provider.send(kind,structuredClone(intent)),{code:'SV_OC_RECEIPT_CONFLICT'},label);
  a.deepEqual(events.at(-1),['abort','SV_OC_RECEIPT_CONFLICT',409],label);
  a.ok(winner,label);
  a.deepEqual(peer.point(p),value,label);
  a.deepEqual(peer.load(),winner,label);
  a.equal(peer.one(intent.operationId),null);
  a.equal(peer.count(),n);
  a.ok(events.some(([op,k])=>op==='check'&&k===p),label);
  a.ok(events.every(([op])=>op!=='write'&&op!=='ack'),label);
 }finally{close();peer.close();}
}
test('F2 indexed SQLite: all OLD, two writers per family and no partial effects',async t=>{
 const ctx=await setup(t),{file,db,dir}=ctx;
 for(const kind of ['receipt','annul']){
  const source=path.join(dir,kind+'-before.sqlite');
  await checkpoint(file,source);
  const events=[];
  let intent;
  const rival=new DatabaseSync(file);
  rival.exec('PRAGMA busy_timeout=0');
  let excluded=false;
  const {provider,close}=observe(file,undefined,events,()=>{
   if(excluded)return;
   a.throws(()=>rival.exec('BEGIN IMMEDIATE'),e=>e.errcode===5);
   excluded=true;
  });
  try{
   await submit(kind,ctx,body=>{
    intent=JSON.parse(JSON.stringify(body));
    return provider.send(kind,intent);
   });
   a.equal(excluded,true);
   rival.exec('BEGIN IMMEDIATE;ROLLBACK');
  }finally{close();rival.close();}
  const at=events.findIndex(([op])=>op==='write');
  a.ok(at>0);
  const points=op=>new Map(events.slice(0,at).filter(e=>e[0]===op).map(([,p,v])=>[p,v]));
  const old=points('old'),check=points('check');
  a.ok(old.size>100);
  a.deepEqual(check,old);
  a.ok([...old.values()].every(v=>v!==undefined));
  const missing=[...old.values()].filter(v=>v===null).length;
  a.ok(missing>0);
  a.ok(events.slice(0,at).some(([op,id])=>op==='one'&&id===intent.operationId));
  a.equal(events.at(-1)[0],'ack');
  const ack=db.one(intent.operationId);
  a.equal(ack.committed,true);
  a.deepEqual(events.filter(([op])=>op==='write').map(([,p])=>p),ack.targets);
  a.deepEqual(ack.targets.filter(p=>!old.has(p)),['sv_sale_payment_history/v1/current/s/complete']);
  a.equal(db.point('sv_sale_payment_history/v1/current/s/complete'),false);
  const sealed=db.load(),cases=casesFor(kind,old);
  for(const row of cases)await race(dir,source,kind,intent,row);
  a.deepEqual(db.load(),sealed);
  account(sealed,100);
  t.diagnostic(JSON.stringify({kind,old:old.size,missing,writes:ack.targets.length,categories:cases.map(x=>x.label)}));
 }
});
for(const kind of ['receipt','annul'])test('F2 '+kind+' cut after COMMIT: change between evidence and clear, independent clean restart',async t=>{
 const {dir,file,request,db,client}=await setup(t);
 const id=kind+'01';
 function processStep(purpose,action,cutAt){
  const res=require('node:child_process').spawnSync(process.execPath,[require.resolve('./helpers/oc-integral-process.cjs')],{
   cwd:dir,encoding:'utf8',env:{...process.env,SV_TEST_OC_F8:'indexed-v2'},
   input:JSON.stringify({uid:'u',kind:purpose,action,request,op:purpose+'01',cutAt})});
  a.equal(res.status,cutAt?72:0,res.stderr+res.stdout);
  if(!cutAt)return JSON.parse(res.stdout);
 }
 if(kind==='annul')a.equal(processStep('receipt','submit').result.status,'committed');
 processStep(kind,'submit','after');
 const pending=client.pending(),record=db.one(id),n=db.count(),original=db.load();
 a.equal(JSON.parse(pending).operationId,id);
 a.equal(record.committed,true);
 const copy=path.join(dir,'isolated.sqlite');
 await checkpoint(file,copy);
 const peer=DB.open(copy),events=[],{provider,close}=observe(copy,undefined,events);
 try{
  const proof=await provider.evidence(kind,request.orderKey,id);
  const origin='sv_purchase_receipt_origins/v1/receipt01';
  a.deepEqual(await proof.readFresh(origin),peer.point(origin));
  const key=record.retained?.[0]||'sv_client_history/v1/state';
  const value=peer.point(key);
  peer.mutate(key,key==='sv_client_history/v1/state'?{...value,revision:value.revision+1}:{concurrent:true});
  const newer=peer.load();
  let cleared=false;
  a.throws(()=>proof.clear(()=>{cleared=true;}),{code:'SV_OC_RECEIPT_CONFLICT'});
  a.equal(cleared,false);
  a.deepEqual(peer.load(),newer);
  a.deepEqual(peer.one(id),record);
  a.equal(peer.count(),n);
  a.equal(client.pending(),pending);
  t.diagnostic(JSON.stringify({kind,changed:key.split('/').slice(0,3),cleared}));
 }finally{peer.close();close();}
 const result=processStep(kind,'resolve');
 a.equal(result.sends,0);a.equal(result.result.status,'committed');a.equal(result.result.operationId,id);
 a.equal(client.pending(),undefined);
 const again=processStep(kind,'resolve');
 a.equal(again.sends,0);a.equal(again.result.status,'none');
 a.deepEqual(db.load(),original);a.deepEqual(db.one(id),record);a.equal(db.count(),n);
});
