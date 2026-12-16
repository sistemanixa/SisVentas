'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{fork}=require('node:child_process');
const Consumer=require('../../cotizador/purchase-receipt-internal-consumer-v4');
const Adapter=require('../../js/core/purchase-order-receipt-adapter.v1'),Projection=require('../../js/core/purchase-order-sale-projection.v1'),Joint=require('../../js/core/v4/receipt-joint');
const {capture}=require('../helpers/v4-oc-plan-measure.fixture.cjs');
const {fixture}=require('../helpers/purchase-order-receipt-persistence.fixture.cjs');
const {open}=require('./store.cjs');
function child(file,action,request,ready){
 return new Promise((resolve,reject)=>{
  const p=fork(path.join(__dirname,'process.cjs'),[file],{execArgv:[],serialization:'advanced',timeout:10000});
  let reply;
  p.on('message',msg=>{try{if(msg.ready)ready(()=>p.send('start'));else reply=msg;}catch(e){p.kill();p.once('exit',()=>reject(e));}});
  p.on('error',reject);
  p.on('exit',code=>{if(code===0&&reply)resolve(reply);else if(code===41||code===42)resolve({exit:code});else reject(Error('exit '+code));});
  p.send({action,request});
 });
}
async function scenario(t,{linked=false,action='commit',participants=1,beforeApply,seed}={}){
 const {before}=await capture(linked?'linked':'standalone');
 const parent=fs.realpathSync(require('node:os').tmpdir());
 const dir=fs.mkdtempSync(path.join(parent,'sv-joint-'));
 const file=path.join(dir,'receipt.sqlite');
 const initial=fs.lstatSync(dir,{bigint:true});
 let db;
 t.after(()=>{
  try{db?.close();}finally{
   const current=fs.lstatSync(dir,{bigint:true});
   a.ok(current.isDirectory()&&!current.isSymbolicLink()&&initial.dev===current.dev&&initial.ino===current.ino);
   a.equal(path.dirname(fs.realpathSync(dir)),parent);
   for(const suffix of ['','-journal','-wal','-shm','.copy','.restored']){
    const target=file+suffix;
    const item=fs.lstatSync(target,{throwIfNoEntry:false});
    if(!item)continue;
    a.ok(item.isFile()&&!item.isSymbolicLink());
    fs.unlinkSync(target);
   }
   fs.rmdirSync(dir);
   a.equal(fs.existsSync(dir),false);
   t.diagnostic('temporary-directory-removed');
  }
 });
 if(seed)await seed(before);
 db=open(file,before);
 const f=await fixture();let req=f.request;
 if(linked){const l=await require('../purchase-order-sale-projection.test.cjs').fixture();req={orderKey:l.orderKey,expectedRevision:l.order._svReadRevision||0,lines:l.lines};}
 const stamp=Date.now();
 const waiting=[],requests=[],results=[],queries=[];
 const ready=go=>{if(participants===1)return go();waiting.push(go);if(waiting.length===participants)waiting.forEach(fn=>fn());};
 const driver={
  async commit(r){
   requests.push(r);const res=await child(file,typeof action==='function'?action(r):action,r,go=>{
    if(beforeApply)beforeApply(file,r);
    ready(go);
   });results.push(res);
   if(res.code)throw Object.assign(Error(res.code),{code:res.code});
   if(res.exit)throw Error('no ACK');
   return res.ack;
  },
  async resolve(q){queries.push(q);return (await child(file,'resolve',q)).ack;}
 };
 const consumer=Consumer.create({Adapter,Projection,Joint,readFresh:db.readFresh,conditionalDriver:driver,
  authenticatedActor:async()=>({uid:'actor',claims:{uid:'actor',svAccessVersion:8}})});
 function run(id,cost,fresh=false,key=req.orderKey){
  const port=Joint.client(body=>consumer.confirm(body)).create({current:()=>true,actor:f.options.capture(),cutId:'fixture-cut'});
  const adapter=Adapter.create({...f.options,...port,readFresh:db.readFresh,operationId:()=>id,now:()=>seed?Date.now():stamp,projectSale:Projection.create()});
  const attempt=structuredClone(req);attempt.orderKey=key;
  if(fresh){const order=db.snapshot().sisventas.ordenes[key];attempt.expectedRevision=order._svReadRevision;for(const line of attempt.lines)line.expectedItem=order.items[line.index];}
  if(cost)attempt.lines[0].unitCost=cost;
  return adapter.prepare(attempt).then(handle=>adapter.commit(handle));
 }
 return {file,db,run,annul:body=>consumer.annul(body),requests,results,queries,before,orderKey:req.orderKey};
}
function verify(x){
 const tree=x.db.snapshot(),order=tree.sisventas.ordenes[x.orderKey];
 a.equal(x.db.count(),1);a.equal(order.recepciones.length,1);
 const id=order.recepciones[0].id;
 a.deepEqual(Object.keys(tree.sv_purchase_receipt_origins.v1),[id]);
 a.equal(tree.sv_purchase_receipt_origins.v1[id].orderKey,x.orderKey);
 a.equal(tree.sisventas.inventario_operativo.product.general,11);
 a.equal(tree.sisventas.compras_resumen.inventario_operativo.product.general,11);
}
for(const mode of ['different','identical','divergent'])test('two writers '+mode,async t=>{
 const x=await scenario(t,{participants:2});
 const result=await Promise.allSettled([x.run('one'),x.run(mode==='different'?'two':'one',mode==='divergent'?8:7)]);
 a.equal(x.requests.length,2);a.equal(x.results.length,2);
 a.equal(result.filter(r=>r.status==='fulfilled').length,mode==='identical'?2:1);
 a.equal(x.results.filter(r=>r.code==='SV_OC_RECEIPT_CONFLICT').length,mode==='identical'?0:1);
 if(mode==='identical'){a.equal(x.requests[0].fingerprint,x.requests[1].fingerprint);a.deepEqual(x.results[0],x.results[1]);}
 a.equal(x.queries.length,0);verify(x);
});
for(const linked of [false,true])test('restart after lost ACK linked='+linked,async t=>{
 const x=await scenario(t,{linked,action:'lost'});
 a.equal((await x.run('only')).status,'committed');
 a.deepEqual(x.results,[{exit:42}]);a.equal(x.requests.length,1);a.equal(x.queries.length,1);
 const q=x.queries[0];a.equal(x.db.count(),1);
 for(const field of ['actorUid','operationId','cutId','fingerprint'])a.equal(x.db.resolve({...q,[field]:'other'}),null);
 for(const [p,v] of Object.entries(x.requests[0].patch))a.deepEqual(await x.db.readFresh(p),v);
 if(!linked)verify(x);
});
test('exit before ACK insert rolls back entire transaction',async t=>{
 const x=await scenario(t,{action:'before-ack'});
 await a.rejects(x.run('none'),{code:'SV_OC_RECEIPT_UNCONFIRMED'});
 a.deepEqual(x.results,[{exit:41}]);a.equal(x.db.count(),0);
 a.equal(x.queries.length,1);a.deepEqual(x.db.snapshot(),x.before);
});
test('expiry at commit rolls back writes and receipt',async t=>{
 const x=await scenario(t,{action:'expired'});
 await a.rejects(x.run('late'));
 a.deepEqual(x.results,[{code:'SV_OC_RECEIPT_CONFLICT'}]);
 a.equal(x.queries.length,0);a.equal(x.db.count(),0);a.deepEqual(x.db.snapshot(),x.before);
});
test('read-only input changed after planning aborts without writes',async t=>{
 const x=await scenario(t,{action:'changed'});
 await a.rejects(x.run('stale'));
 a.deepEqual(x.results,[{code:'SV_OC_RECEIPT_CONFLICT'}]);
 const next=structuredClone(x.before);next.sisventas.config.stockFlow.cutId='changed';
 a.equal(x.queries.length,0);a.equal(x.db.count(),0);a.deepEqual(x.db.snapshot(),next);
});
const {DatabaseSync}=require('node:sqlite');
const {get,set}=require('../helpers/purchase-order-receipt-persistence.fixture.cjs');
const owner='sv_client_accounts/v1/sources/sales/sale';
const sale='sisventas/ventas/sale',page='sv_commercial_pages/v1/records/sales/sale',payment='sisventas/pagos/pay';
function paymentIndex(r){
 const keys=Object.keys(r.preconditions).filter(k=>k.startsWith('sv_labor_indexes/paymentRefs_v1/technical/'));
 a.equal(keys.length,1);a.deepEqual(r.preconditions[keys[0]],{pay:true});return keys[0];
}
test('linked: stable owner and payment preserve read-only inputs and apply exact output',async t=>{
 const x=await scenario(t,{linked:true});
 a.equal((await x.run('stable')).status,'committed');
 const [r]=x.requests,after=x.db.snapshot();
 const expected=structuredClone(x.before);
 for(const [k,v] of Object.entries(r.patch))set(expected,k,v);
 a.deepEqual(after,expected);
 for(const key of [owner,paymentIndex(r),payment]){
  a.ok(Object.hasOwn(r.preconditions,key));a.ok(!Object.hasOwn(r.patch,key));
  a.deepEqual(get(after,key),get(x.before,key));
 }
 a.equal(get(after,page).ownerUid,'actor');a.equal(get(after,sale).comisionTotal,8);
 a.equal(get(after,sale).items[0].qty,2);
 a.equal(after.sisventas.inventario_operativo.product.general,x.before.sisventas.inventario_operativo.product.general+get(after,'sisventas/ordenes/order').recepciones[0].items[0].cantidad);
 a.equal(x.db.count(),1);a.deepEqual(Object.keys(after.sv_purchase_receipt_origins.v1),['stable']);
});
for(const variant of ['account-owner','page-owner','sale-owner','payment','payment-membership','new-member']){
 test('linked: concurrent '+variant+' after final read blocks the entire receipt',async t=>{
  let concurrent,pathChanged;
  const x=await scenario(t,{linked:true,beforeApply(file,r){
   const other=new DatabaseSync(file);
   try{
    other.exec('BEGIN IMMEDIATE');
    concurrent=JSON.parse(other.prepare('SELECT body FROM fixture WHERE id=1').get().body);
    const key=Object.keys(r.preconditions).find(k=>k.startsWith('sv_labor_indexes/paymentRefs_v1/technical/'));
    pathChanged=({'account-owner':owner,'page-owner':page,'sale-owner':sale,payment,'payment-membership':key,'new-member':key})[variant];
    const v=get(concurrent,pathChanged);
    if(variant==='account-owner'){v.ownerUid='second';v.ownerEvidence.uids=['second'];}
    if(variant==='page-owner')v.ownerUid='second';
    if(variant==='sale-owner')v.responsableUid='second';
    if(variant==='payment')v.monto=90;
    if(variant==='new-member')v.second=true;
    set(concurrent,pathChanged,variant==='payment-membership'?null:v);
    other.prepare('UPDATE fixture SET body=? WHERE id=1').run(JSON.stringify(concurrent));
    other.exec('COMMIT');
   }finally{other.close();}
  }});
  await a.rejects(x.run('stale-linked'),{code:'SV_STOCK_WRITE_REJECTED'});
  a.equal(x.requests.length,1);a.equal(x.queries.length,0);
  const [r]=x.requests;paymentIndex(r);
  a.deepEqual(r.preconditions[pathChanged],get(x.before,pathChanged));
  a.notDeepEqual(get(concurrent,pathChanged),get(x.before,pathChanged));
  const expected=structuredClone(x.before);set(expected,pathChanged,get(concurrent,pathChanged));
  a.deepEqual(x.db.snapshot(),expected);
  a.deepEqual(x.results,[{code:'SV_OC_RECEIPT_CONFLICT'}]);a.equal(x.db.count(),0);
  a.equal(get(x.db.snapshot(),'sv_purchase_receipt_origins/v1/stale-linked'),null);
 });
}

const Identity=require('../../cotizador/purchase-receipt-identity-v4');
const Financial=require('../../cotizador/sale-financial-dependencies-model');
const orderPath='sisventas/ordenes/order',stockPath='sisventas/inventario_operativo/product';
const ids=['partial-a','partial-b'],slots=ids.map(Identity.path);
function checkVersions(tree,step){
 for(const [p,initial] of [[orderPath,2],[stockPath,4]]){
  const mirror=p.replace('sisventas/','sisventas/compras_resumen/');
  a.equal(get(tree,p)._svReadRevision,initial+step);
  a.equal(get(tree,mirror)._svReadRevision,initial+step);
  a.equal(get(tree,mirror)._svReadOperation,get(tree,p)._svReadOperation);
 }
 a.equal(get(tree,stockPath).stockFlowRevision,1+step);
 a.equal(get(tree,stockPath).general,[10,11,12,10][step]);
 a.equal(get(tree,'sisventas/compras_resumen/inventario_operativo/product').general,[10,11,12,10][step]);
}
async function pair(t,options={}){
 const x=await scenario(t,{linked:true,...options});
 checkVersions(x.before,0);
 for(const [i,id] of ids.entries()){
  a.equal((await x.run(id,12,true)).status,'committed');
  const tree=x.db.snapshot();
  checkVersions(tree,i+1);
  a.equal(x.db.count(),i+1);
  for(const prior of ids.slice(0,i+1))Identity.verify({orderKey:'order',order:get(tree,orderPath),operationId:prior,record:get(tree,Identity.path(prior))});
 }
 const received=x.db.snapshot(),order=get(received,orderPath);
 const body={operationId:'reverse',orderKey:'order',expectedHash:Financial.sourceDigest(order),
  declaration:{kind:'incorrect-entry',reason:'Carga duplicada ficticia',receiptIds:ids.slice(),quantities:[{index:0,quantity:2}],custody:'none-affected',priorEffect:'not-reversed'}};
 return {x,received,body};
}
test('phase3: two receipts, lost reversal ACK, restart and exact replay',async t=>{
 const {x,received,body}=await pair(t,{action:r=>r.kind==='annul'?'lost':'commit'});
 a.equal((await x.annul(body)).status,'committed');
 a.deepEqual(x.results[2],{exit:42});a.equal(x.queries.length,1);
 const after=x.db.snapshot();checkVersions(after,3);a.equal(x.db.count(),3);
 const plan=x.requests[2];
 a.equal(plan.kind,'annul');
 for(const slot of slots){
  a.deepEqual(plan.preconditions[slot],get(received,slot));
  a.deepEqual(get(after,slot),{...get(received,slot),reversedBy:'reverse'});
 }
 a.deepEqual(get(after,orderPath).recepciones,get(received,orderPath).recepciones);

 const old=get(received,sale),next=get(after,sale);
 a.equal(get(x.before,sale).costoTotal,14);
 a.equal(old.costoTotal,24);a.equal(next.costoTotal,14);
 a.equal(next.compraEstado,'preparacion');a.equal(next.margenPct,86);
 a.equal(next.items[0].sub-next.items[0].costoTotalCompra,86);
 a.equal(next.recepcionesAplicadas,undefined);
 for(const k of ['comisionados','comisionTotal','pagos','estadoPago','responsableUid','total','ordenesCompraIds'])a.deepEqual(next[k],old[k]);
 for(const p of [payment,owner,paymentIndex(plan)]){a.deepEqual(get(after,p),get(received,p));a.deepEqual(plan.preconditions[p],get(received,p));}
 for(const k of ['ownerUid','totalCents','paidCents','balanceCents'])a.equal(get(after,page)[k],get(received,page)[k]);
 const S=require('../../cotizador/purchase-exterior-source-shape'),G=require('../../cotizador/sale-delete-target-index');
 a.deepEqual(get(after,S.recordPath(sale)),S.image(sale,next));
 for(const p of [orderPath,sale])a.equal(get(after,G.recordPath(p)).sourceHash,Financial.sourceDigest(get(after,p)));
 a.deepEqual((await child(x.file,'resolve',x.queries[0])).ack,x.db.resolve(x.queries[0]));
 t.diagnostic('OLD='+Object.keys(plan.preconditions).length+' writes='+Object.keys(plan.patch).length);
 a.deepEqual(await child(x.file,'replay',body),{status:'replay',operationId:'reverse'});
 a.equal(x.requests.length,3);a.deepEqual(x.db.snapshot(),after);
});
function concurrentChange(file,path,change){
 const other=new DatabaseSync(file);
 try{
  other.exec('BEGIN IMMEDIATE');
  const t=JSON.parse(other.prepare('SELECT body FROM fixture WHERE id=1').get().body);
  set(t,path,change(get(t,path)));
  other.prepare('UPDATE fixture SET body=? WHERE id=1').run(JSON.stringify(t));
  other.exec('COMMIT');
 }finally{other.close();}
}
const bump=v=>({...v,_svReadRevision:v._svReadRevision+1});
for(const [name,path,change] of [
 ['sale correction',sale,v=>({...v,costoTotal:25})],
 ['payment changed',payment,v=>({...v,monto:10})],
 ['first origin missing',slots[0],()=>null],
 ['second origin rebound',slots[1],v=>({...v,bindingHash:'0'.repeat(64)})],
 ['already reversed',slots[1],v=>({...v,reversedBy:'other'})],
 ['order revision',orderPath,bump],
 ['inventory revision',stockPath,bump],
 ['physical revision',stockPath,v=>({...v,stockFlowRevision:v.stockFlowRevision+1})],
 ['order mirror revision','sisventas/compras_resumen/ordenes/order',bump]
]){
 test('phase3: concurrent '+name+' blocks cancellation without partial effects',async t=>{
  const {x,received,body}=await pair(t,{beforeApply(file,r){
   if(r.kind==='annul')concurrentChange(file,path,change);
  }});
  await a.rejects(x.annul(body),{code:'SV_OC_RECEIPT_CONFLICT'});
  const expected=structuredClone(received);
  set(expected,path,change(get(received,path)));
  a.notDeepEqual(expected,received);
  a.deepEqual(x.requests[2].preconditions[path],get(received,path));
  a.deepEqual(x.results[2],{code:'SV_OC_RECEIPT_CONFLICT'});
  a.equal(x.requests.length,3);a.equal(x.queries.length,0);a.equal(x.db.count(),2);
  a.deepEqual(x.db.snapshot(),expected);
 });
}
test('phase3: replay after restart needs both intact reversed origins',async t=>{
 const {x,body}=await pair(t);
 a.equal((await x.annul(body)).status,'committed');
 for(const slot of slots){
  const original=get(x.db.snapshot(),slot);
  concurrentChange(x.file,slot,()=>null);
  const before=x.db.snapshot();
  a.deepEqual(await child(x.file,'replay',body),{code:'SV_PURCHASE_ANNUL_REVIEW'});
  a.deepEqual(x.db.snapshot(),before);a.equal(x.db.count(),3);
  concurrentChange(x.file,slot,()=>original);
 }
});

for(const linked of [false,true])test('phase8 offline copy restores exact business and receipt linked='+linked,async t=>{
 const {DatabaseSync}=require('node:sqlite');
 const hash=data=>require('node:crypto').createHash('sha256').update(data).digest('hex');
 const x=await scenario(t,{linked,action:'lost'});
 a.equal((await x.run('backup')).status,'committed');
 a.deepEqual(x.results,[{exit:42}]);
 const q=x.queries[0],expected=x.db.snapshot(),receipt=x.db.resolve(q);
 a.ok(receipt);
 const copy=x.file+'.copy',dest=x.file+'.restored';
 const source=new DatabaseSync(x.file);
 try{source.prepare('VACUUM INTO ?').run(copy);}finally{source.close();}
 const bytes=fs.readFileSync(copy),pin=hash(bytes);
 function restore(data){
  if(hash(data)!==pin)throw Error('snapshot mismatch');
  fs.writeFileSync(dest,data,{flag:'wx'});
 }
 a.throws(()=>restore(bytes.subarray(0,-1)),/snapshot mismatch/);
 a.equal(fs.existsSync(dest),false);
 restore(bytes);
 a.throws(()=>restore(bytes),{code:'EEXIST'});
 const restored=open(dest);
 try{
  a.deepEqual(restored.snapshot(),expected);
  a.equal(restored.count(),1);
  a.deepEqual(restored.resolve(q),receipt);
 }finally{restored.close();}
 a.deepEqual((await child(dest,'resolve',q)).ack,receipt);
 a.equal(hash(fs.readFileSync(dest)),pin);
 a.deepEqual(x.db.snapshot(),expected);
 a.equal(x.requests.length,1);
});
async function twoOrders(tree){
 const G=require('../../cotizador/sale-delete-target-index');
 const Shape=require('../../cotizador/purchase-exterior-source-shape');
 const Operational=require('../../js/core/operational-read-model');
 const linked=get(tree,sale);
 linked.ordenesCompraIds.push('other');
 set(tree,sale,linked);
 set(tree,Shape.recordPath(sale),Shape.image(sale,linked));
 for(const key of linked.ordenesCompraIds){
  const order=get(tree,orderPath);
  order.items[0].cantidadOrdenada=1;
  if(key==='other')order.numero='OC-0002';
  set(tree,'sisventas/ordenes/'+key,order);
  set(tree,'sisventas/compras_resumen/ordenes/'+key,Operational.summary('ordenes',order));
 }
 const graph=await G.prepare(Object.fromEntries(G.roots.map(root=>[root,get(tree,root)])),{generation:'fixture-generation-1'});
 for(const [path,value] of Object.entries(graph.patch))set(tree,path,value);
}
for(const race of ['none','other-order','other-origin'])test('phase9: retain other cost and original evidence '+race,async t=>{
 const other='sisventas/ordenes/other';
 const path=race==='other-order'?other:slots[0];
 const mutate=v=>race==='other-order'?bump(v):{...v,stamp:v.stamp+1};
 const x=await scenario(t,{linked:true,seed:twoOrders,action:r=>r.kind==='annul'?'lost':'commit',
  beforeApply(file,r){if(r.kind==='annul'&&race!=='none')concurrentChange(file,path,mutate);}});
 a.equal((await x.run(ids[0],10,true,'other')).status,'committed');
 a.equal((await x.run(ids[1],14,true)).status,'committed');
 const received=x.db.snapshot(),order=get(received,orderPath);
 a.equal(get(received,sale).costoTotal,24);
 const body={operationId:'reverse',orderKey:'order',expectedHash:Financial.sourceDigest(order),
  declaration:{kind:'incorrect-entry',reason:'Ingreso incorrecto',receiptIds:[ids[1]],quantities:[{index:0,quantity:1}],custody:'none-affected',priorEffect:'not-reversed'}};
 if(race!=='none'){
  await a.rejects(x.annul(body),{code:'SV_OC_RECEIPT_CONFLICT'});
  const expected=structuredClone(received);
  set(expected,path,mutate(get(received,path)));
  a.deepEqual(x.db.snapshot(),expected);a.equal(x.db.count(),2);return;
 }
 a.equal((await x.annul(body)).status,'committed');
 const after=x.db.snapshot(),next=get(after,sale);
 a.equal(next.costoTotal,17);a.equal(next.margenPct,83);a.equal(next.compraEstado,'recepcion_parcial');
 a.equal(next.items[0].cantidadCompraReal,1);a.equal(next.items[0].costoRealCompraAcumulado,10);
 a.equal(next.items[0].sub-next.items[0].costoTotalCompra,83);
 a.deepEqual(next.recepcionesAplicadas,{[ids[0]]:get(received,slots[0]).stamp});
 a.equal(get(after,stockPath).general,11);
 for(const p of [other,slots[0],payment,owner]){
  a.deepEqual(get(after,p),get(received,p));a.equal(Object.hasOwn(x.requests[2].patch,p),false);
  a.deepEqual(x.requests[2].preconditions[p],get(received,p));
 }
 const request=x.requests[2];
 for(const tamper of [
  r=>{r.patch[slots[0]]={...r.preconditions[slots[0]],reversedBy:'reverse'};},
  r=>{delete r.preconditions[slots[0]];},
  r=>{delete r.preconditions[other];},
  r=>{delete r.patch[sale].recepcionesAplicadas;}
 ]){
  const forged=structuredClone(request);tamper(forged);
  a.throws(()=>Consumer.originSlots(forged,'order','actor',true));
 }
 a.equal(next.comisionTotal,8);a.equal(get(after,slots[1]).reversedBy,'reverse');
 a.deepEqual(x.results[2],{exit:42});
 a.deepEqual(await child(x.file,'replay',body),{status:'replay',operationId:'reverse'});
 a.deepEqual(x.db.snapshot(),after);a.equal(x.db.count(),3);
});

async function addCancelled(tree,count){
 const G=require('../../cotizador/sale-delete-target-index');
 const Shape=require('../../cotizador/purchase-exterior-source-shape');
 const Operational=require('../../js/core/operational-read-model');
 const linked=get(tree,sale);
 for(let i=0;i<count;i++){
  const key='history-'+i;
  linked.ordenesCompraIds.push(key);
  const order={...get(tree,orderPath),numero:'OC-H'+i,estado:'cancelada',anulada:true};
  set(tree,'sisventas/ordenes/'+key,order);
  set(tree,'sisventas/compras_resumen/ordenes/'+key,Operational.summary('ordenes',order));
 }
 set(tree,sale,linked);
 set(tree,Shape.recordPath(sale),Shape.image(sale,linked));
 const graph=await G.prepare(Object.fromEntries(G.roots.map(root=>[root,get(tree,root)])),{generation:'fixture-generation-1'});
 for(const [path,value] of Object.entries(graph.patch))set(tree,path,value);
}
for(const [history,receipts] of [[8,2],[9,1],[10,2]])test('phase10: cancellation OLD limit history='+history+' receipts='+receipts,async t=>{
 const x=await scenario(t,{linked:true,seed:tree=>addCancelled(tree,history),action:r=>r.kind==='annul'?'lost':'commit'});
 for(const id of ids.slice(0,receipts))a.equal((await x.run(id,12,true)).status,'committed');
 const before=x.db.snapshot(),order=get(before,orderPath);
 const body={operationId:'reverse',orderKey:'order',expectedHash:Financial.sourceDigest(order),
  declaration:{kind:'incorrect-entry',reason:'Ingreso incorrecto',receiptIds:ids.slice(0,receipts),quantities:[{index:0,quantity:receipts}],custody:'none-affected',priorEffect:'not-reversed'}};
 if(history===8){
  a.equal((await x.annul(body)).status,'committed');
  const request=x.requests.at(-1),after=x.db.snapshot();
  t.diagnostic('OLD='+Object.keys(request.preconditions).length+' writes='+Object.keys(request.patch).length);
  a.equal(Object.keys(request.preconditions).length,64);
  const graph=require('../../cotizador/sale-delete-target-index');
  for(const id of get(before,sale).ordenesCompraIds.slice(1)){
   const p='sisventas/ordenes/'+id;
   for(const key of [p,graph.recordPath(p)]){
    a.deepEqual(request.preconditions[key],get(before,key));
    a.deepEqual(get(after,key),get(before,key));
   }
  }
  a.equal(get(after,sale).costoTotal,14);a.equal(get(after,sale).margenPct,86);
  a.equal(get(after,stockPath).general,10);a.deepEqual(get(after,payment),get(before,payment));
  a.equal(get(after,sale).comisionTotal,8);
  a.deepEqual(x.results.at(-1),{exit:42});a.equal(x.queries.length,1);
  a.deepEqual(await child(x.file,'replay',body),{status:'replay',operationId:'reverse'});
  a.deepEqual(x.db.snapshot(),after);a.equal(x.db.count(),3);
 }else{
  const saved=x.requests.map(r=>x.db.resolve(r));
  await a.rejects(x.annul(body),error=>{
   t.diagnostic(error.cause?.message??error.message);
   return error.code==='SV_PURCHASE_ANNUL_REVIEW'&&error.statusCode===409;
  });
  a.equal(x.requests.length,receipts);a.equal(x.db.count(),receipts);
  a.deepEqual(x.requests.map(r=>x.db.resolve(r)),saved);
  a.deepEqual(x.db.snapshot(),before);a.equal(x.queries.length,0);
 }
});
test('phase10: sequential cancellations preserve sibling until its own reversal',async t=>{
 const x=await scenario(t,{linked:true,seed:async tree=>{await twoOrders(tree);await addCancelled(tree,7);},
  action:r=>r.kind==='annul'?'lost':'commit'});
 a.equal((await x.run(ids[0],10,true,'other')).status,'committed');
 a.equal((await x.run(ids[1],14,true)).status,'committed');
 const first=x.db.snapshot();
 for(const [i,key] of ['order','other'].entries()){
  const path='sisventas/ordenes/'+key;
  const body={operationId:'reverse-'+key,orderKey:key,expectedHash:Financial.sourceDigest(get(x.db.snapshot(),path)),
   declaration:{kind:'incorrect-entry',reason:'Ingreso incorrecto',receiptIds:[ids[1-i]],quantities:[{index:0,quantity:1}],custody:'none-affected',priorEffect:'not-reversed'}};
  a.equal((await x.annul(body)).status,'committed');
  const r=x.requests.at(-1),after=x.db.snapshot(),s=get(after,sale);
  t.diagnostic('step '+i+' OLD='+Object.keys(r.preconditions).length+' writes='+Object.keys(r.patch).length);
  a.equal(s.costoTotal,[17,14][i]);a.equal(s.margenPct,[83,86][i]);
  a.equal(s.compraEstado,['recepcion_parcial','preparacion'][i]);
  a.equal(get(after,stockPath).general,11-i);
  a.deepEqual(get(after,payment),get(first,payment));a.equal(s.comisionTotal,8);
  a.deepEqual(x.results.at(-1),{exit:42});a.equal(x.queries.length,i+1);
  a.deepEqual(await child(x.file,'replay',body),{status:'replay',operationId:body.operationId});
  a.deepEqual(x.db.snapshot(),after);a.equal(x.db.count(),3+i);
 }
});
