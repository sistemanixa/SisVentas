'use strict';
const a=require('node:assert/strict'),crypto=require('node:crypto');
const {issue}=require('./oc-preparation-shared.cjs');
const {createLab}=require('./shared-rtdb-lab.cjs');
const {account}=require('./f8-linked-purchase.cjs');
const {oc}=require('./v4-oc-signed-tree.cjs');
const F=require('../../cotizador/sale-financial-dependencies-model');
const {get,Lists,Op}=require('./qa-ot-screen.cjs');
const {demo}=require('./ot-history-exact.cjs');
const Adapter=require('../../js/core/stock-clean-ot-adapter.v1');
const Joint=require('../../js/core/v4/ot-joint-session');
const {isService}=require('../../js/core/ot-firebase-read.v1');
const ids=['receipt01','delivery-f8-01','undo-f8-01','annul01'],otPath='sisventas/ordenes_trabajo/ot';
async function move({lab,current,pairs,purpose,operationId,before}){
 const input=before.data,raw=get(input,otPath),uid=current().uid;
 const actor={uid,role:'admin',name:input.sv_chat_directorio[uid].nombre,
  permissionRevision:input.sv_permisos.admin.indiceRevision,accessVersion:current().svAccessVersion};
 const pending=new Map(),pendingStorage={getItem:k=>pending.get(k)??null,setItem:(k,v)=>pending.set(k,v),removeItem:k=>pending.delete(k)};
 let command,ack,sends=0;
 const port=demo({lab,current,pairs});
 function client(data){
  return Adapter.create({pendingStorage,databaseId:new URL(lab.databaseURL).searchParams.get('ns'),isService,
   capture:()=>actor,current:x=>x===actor&&current().uid===uid&&current().svAccessVersion===actor.accessVersion,
   operationId:()=>operationId,readFresh:p=>get(data,p),update:a.fail,joint:Joint.create(async intent=>{
    a.equal(++sends,1);
    command=structuredClone(intent);
    ack=await port.execute(intent);
    a.equal(ack.operationId,operationId);
    a.equal(ack.committed,true);
    throw Error('Respuesta perdida tras el guardado');
   })});
 }
 const session=client(input);
 const handle=await session.prepare({otKey:'ot',kind:'delivery',expectedRevision:raw.stockFlowRevision});
 await a.rejects(session.save(handle,purpose==='delivery'?[{rowKey:'0',productKey:'p0',quantity:2}]:[{undoDelivery:ids[1]}]),
  e=>e.code==='SV_STOCK_WRITE_UNCONFIRMED'&&e.cause?.message==='Respuesta perdida tras el guardado');
 a.equal(pending.size,1);
 const saved=await lab.read();
 const reopened=client(saved.data);
 a.deepEqual(await demo({lab,current,pairs}).resolve(command),ack);
 const result=await reopened.resolve({otKey:'ot'});
 a.equal(result.status,'committed');
 a.equal(result.operationId,operationId);
 a.equal((await reopened.resolve({otKey:'ot'})).status,'none');
 a.equal(pending.size,0);
 a.equal(sends,1);
 return saved;
}
async function run(t,request,second,{setup,final,archiveHost,partial=false,stopInCustody=false}={}){
 a.ok(typeof request==='function'&&typeof second==='function'&&request!==second);
 const channel=new (require('node:async_hooks').AsyncLocalStorage)();
 const other=fn=>channel.run(second,fn);
 const observer=require('./shared-rtdb-trace.cjs').trace(require('./shared-rtdb-lab.cjs').endpoint(),
  (url,init)=>(channel.getStore()||request)(url,init));
 let race;
 const initial=await require('./oc-preparation-seed.cjs')(t,100,'demo-pagos123');
 const actor={uid:'u',svAccessVersion:1},current=()=>({...actor});
 const keys={},publicKeys={},preparationKeys={};
 for(const k of ['receipt','annul','delivery','undoDelivery','clientAddress','clientDelete','prepare-sale','save-materials','confirm']){
  keys[k]=crypto.generateKeyPairSync('ed25519');
  (['prepare-sale','save-materials','confirm'].includes(k)?preparationKeys:publicKeys)[k]=keys[k].publicKey;
 }
 const options={request:async(url,init)=>{
  if(race&&init.method==='PUT'){
   const interleave=race;
   race=null;
   await other(interleave);
  }
  return observer.request(url,init);
 },current,publicKeys};
 a.equal(createLab(options).prepare,undefined);
 a.throws(()=>createLab({...options,preparationKeys:{...preparationKeys,confirm:publicKeys.receipt}}),/reuse/);
 const lab=createLab({...options,preparationKeys,durable:archiveHost?.({publicKeys,preparationKeys})});
 await setup?.(initial);
 const baseline=await lab.seed(initial),listKey='venta_s',steps=[];
 let data=baseline.data;
 function verify(snapshot){
  a.equal(snapshot.revision,steps.length+1);
  account(snapshot.data,100);
  const sale=snapshot.data.sisventas.ventas.s,index=snapshot.data.sv_sale_financial_dependencies.v1;
  a.equal(index.sales.s.sourceHash,F.sourceDigest(sale));
  a.deepEqual(index.records[F.digest('sisventas/ventas/s')],F.image('sisventas/ventas/s',sale));
  a.equal(snapshot.data.sisventas.config.stockFlow.cutId,'fixture-cut');
  a.equal(snapshot.data.sv_labor_guard,undefined);
  a.deepEqual(snapshot.data.sisventas.pagos,baseline.data.sisventas.pagos);
  a.deepEqual(snapshot.data.sv_labor_indexes.paymentRefs_v1,baseline.data.sv_labor_indexes.paymentRefs_v1);
  a.deepEqual(snapshot.data.sv_sale_payment_history.v1.coverage,baseline.data.sv_sale_payment_history.v1.coverage);
  a.equal(snapshot.data.sv_sale_payment_history.v1.current.s.complete,false);
  data=snapshot.data;
 }
 for(const [kind,body] of [['prepare-sale',{saleKey:'s'}],['save-materials',{listKey,decisions:[{index:0,include:true,existing:0,providerKey:'fixture',unitCost:20}]}],['confirm',{listKey}]]){
  const operationId='oc-demo-'+kind,key=keys[kind].privateKey;
  const expectedHash=F.sourceDigest(kind==='prepare-sale'?data.sisventas.ventas.s:data.sisventas.listas_materiales[listKey]);
  const packet=await issue(lab,current(),{kind,operationId,input:{...body,expectedHash}},key);
  let next;
  if(kind==='confirm'){
   const rival='oc-rival-confirm';
   const stale=await issue(lab,current(),{kind,operationId:rival,input:{...body,expectedHash}},key);
   a.equal(stale.frame.revision,packet.frame.revision);
   race=async()=>{next=await lab.prepare(packet);};
   await a.rejects(lab.prepare(stale),e=>e.reason==='version');
   a.ok(next);
   a.equal(await lab.recover(rival),null);
   a.deepEqual(await lab.read(),next);
   a.equal(Object.keys(next.data.sisventas.ordenes).length,1);
  }else next=await lab.prepare(packet);
  steps.push({kind,operationId});
  verify(next);
 }
 const orderKey=data.sisventas.ventas.s.ordenesCompraIds[0],order=data.sisventas.ordenes[orderKey];
 const input={orderKey,expectedRevision:order._svReadRevision,lines:[{index:0,quantity:partial?1:2,expectedItem:order.items[0],unitCost:22,providerKey:'fixture',provider:'Proveedor ficticio'}]};
 const pairs={delivery:keys.delivery,undoDelivery:keys.undoDelivery};
 for(const [i,kind] of ['receipt','delivery','undoDelivery','annul'].entries()){
  const operationId=ids[i],before=await lab.read();
  if(i===1||i===2)await move({lab,current,pairs,purpose:kind,operationId,before});
  else await oc({lab,current,keys:keys[kind],purpose:kind,operationId,request:input});
  steps.push({kind,operationId});
  verify(await lab.read());
  const stock=data.sisventas.inventario_operativo.p0,ot=data.sisventas.ordenes_trabajo.ot;
  if(partial&&i===1){
   const remito=ot.remitosEntrega[ids[1]];
   a.deepEqual(remito.ajustesStock,[{productoKey:'p0',disponible:1,regularizado:1,entregado:2,saldo:0,sinRegistro:false}]);
  }
  if(partial&&stopInCustody&&i===1){
   const prior=await lab.read();
   const operationId='annulInCustody';
   await a.rejects(oc({lab,current,keys:keys.annul,purpose:'annul',operationId,request:input}),e=>{
    t.diagnostic(JSON.stringify({inCustody:e.code,cause:e.cause?.code,message:e.message}));
    return e.code==='SV_OC_ANNUL_UNCONFIRMED'&&e.cause?.code==='SV_PURCHASE_ANNUL_REVIEW';
   });
   a.equal(await lab.recover(operationId),null);
   a.deepEqual(await lab.read(),prior);
   const rows=await other(()=>lab.recoverMany(prior.revision,steps.map(step=>step.operationId)));
   a.equal(rows.length,steps.length);
   for(const row of rows)a.ok(row?.receipt&&row.backup);
   const trace=observer.report();
   a.deepEqual([trace.seeds,trace.commits,trace.conflicts],[1,5,1]);
   t.diagnostic(JSON.stringify({steps,trace}));
   return {steps,revision:prior.revision,trace};
  }
  if(partial&&i===2)a.equal(ot.audit[0].ajusteAnulado,1);
  const s=data.sisventas;
  a.deepEqual(F.normalizeRtdb(s.listados_resumen.ordenes_trabajo.ot),F.normalizeRtdb(Lists.summary('ordenes_trabajo',ot)));
  a.deepEqual(s.compras_resumen.inventario_operativo.p0,Op.summary('inventario_operativo',stock));
  a.deepEqual(s.compras_resumen.ordenes[orderKey],Op.summary('ordenes',s.ordenes[orderKey]));
  a.deepEqual([stock.general,stock.enCompra,stock.stockFlowRevision,ot.materiales[0].entregada,data.sisventas.ventas.s.costoTotal],
    (partial?[[1,1,1,0,42],[0,1,2,2,42],[1,1,3,0,42],[0,0,4,0,40]]:[[2,0,1,0,44],[0,0,2,2,44],[2,0,3,0,44],[0,0,4,0,40]])[i]);
 }
 const saved=await lab.read();
 const requested=steps.map(step=>step.operationId);
 const peer=await other(()=>lab.recoverMany(saved.revision,requested));
 const own=await lab.recoverMany(saved.revision,requested);
 a.equal(peer.length,steps.length);
 a.equal(own.length,steps.length);
 for(const [i,ack] of peer.entries()){
  a.ok(ack?.receipt&&ack.backup);
  a.deepEqual(own[i],ack);
 }
 a.deepEqual(await other(()=>lab.read()),saved);
 a.equal(data.sisventas.ordenes_trabajo.ot.audit[0].reintegro,partial?1:2);
 a.equal(data.sisventas.ordenes_trabajo.ot.audit[0].remito.id,ids[1]);
 a.deepEqual(Object.keys(data.sisventas.ordenes_trabajo.ot.remitosEntrega||{}),[]);
 a.equal(data.sv_purchase_receipt_origins.v1.receipt01.reversedBy,'annul01');
 const trace=observer.report();
 a.deepEqual([trace.seeds,trace.commits,trace.conflicts],[1,7,1]);
 t.diagnostic(JSON.stringify({steps,trace}));
 if(final){
  const result=await final({lab,current,keys,other,saved,steps:structuredClone(steps)});
  const complete=observer.report();
  t.diagnostic(JSON.stringify({result,trace:complete}));
  return {steps,revision:result.revision,trace:complete};
 }
 return {steps,revision:saved.revision,trace};
}
module.exports={run};
