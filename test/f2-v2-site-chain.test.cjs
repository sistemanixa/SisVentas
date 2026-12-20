'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {fixture}=require('./helpers/f2-point-fixture.cjs');
const {setup}=require('./helpers/f8-clients-chain.cjs');
const Controller=require('../js/core/v4/admin-delete-controller');
const Point=require('./helpers/f4-point.cjs'),Site=require('./helpers/f4-site-port.cjs'),Chain=require('./helpers/f4-site-chain.cjs');
const {arm,resume}=require('./helpers/f4-point-resume.cjs');
const R=require('./helpers/f2-v2-revision.cjs');
const {digest}=require('../cotizador/labor-guard');
const {wire}=require('./helpers/v4-oc-lease-local.cjs');
const {buckets}=require('./helpers/oc-blocks-operator.cjs');
const {set}=require('./helpers/purchase-order-receipt-persistence.fixture.cjs');
const group='sisventas/clientes_unificados/demoSites',sale='sisventas/ventas/s',stock='sisventas/inventario_operativo/p0';
const row='_local_f4/plan/demoSites';
const main={scope:'domicilio',groupKey:'demoSites',clientKey:'demoMain'};
function journal(){
 const values=new Map();
 return {getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k),empty:()=>values.size===0};
}
async function operate(x,purpose,revision){
 const {orderKey}=x,readFresh=async p=>wire(x.db.point(p)),order=await readFresh('sisventas/ordenes/'+orderKey);
 const claims=x.current(),actor={uid:claims.uid,claims},storage=journal(),id=purpose+'01';
 const common={capture:()=>actor,current:()=>digest(x.current())===digest(claims),
  databaseId:new URL(require('./helpers/oc-point-command.cjs').databaseURL).searchParams.get('ns'),
  cutId:'fixture-cut',readFresh,operationId:()=>id};
 let binding;
 async function send(input){
  a.equal(binding,undefined);
  binding=digest(input);
  const {ticket,commit}=await R.plan(x,purpose,input);
  const ack=commit(ticket);
  a.equal(ack.decisionRevision,revision);
  return ack;
 }
 if(purpose==='receipt'){
  const port=require('../js/core/v4/receipt-joint').client(send,q=>readFresh('sv_purchase_receipt_origins/v1/'+q.operationId))
   .create({current:common.current,actor,cutId:common.cutId});
  const client=require('../js/core/purchase-order-receipt-adapter.v1').create({...common,...port,canReceive:common.current,
   pendingStorage:storage,projectSale:require('../js/core/purchase-order-sale-projection.v1').create()});
  await client.commit(await client.prepare({orderKey,expectedRevision:order._svReadRevision,
   lines:[{index:0,quantity:1,expectedItem:order.items[0],unitCost:22,providerKey:'fixture',provider:'Proveedor ficticio'}]}));
 }else{
  const client=require('../js/core/v4/receipt-annul-session').create({...common,storage,sendIntent:send});
  await client.submit({orderKey,expectedHash:require('../cotizador/sale-financial-dependencies-model').sourceDigest(order),
   declaration:{kind:'incorrect-entry',reason:'Ingreso parcial incorrecto',receiptIds:['receipt01'],
    quantities:[{index:0,quantity:1}],custody:'none-affected',priorEffect:'not-reversed'}});
 }
 a.ok(binding&&storage.empty());
 return {id,purpose,orderKey,binding};
}
test('F2 V2 partial receipt, F4 site then group, annul and historical proofs share one SQLite file',async t=>{
 let opts,review;
 const x=await fixture(t,{setup:async initial=>{
  await setup(initial);
  for(const p of buckets)set(initial,p+'/foreign/k',true);
 },afterSeed:async({file,initial,current,sessionId})=>{
  R.install(file);
  opts={file,kind:'v4-fictional',session:()=>({uid:current().uid,authUid:current().uid,accessVersion:current().svAccessVersion,sessionId})};
  const init={...opts,initial:structuredClone(initial)};
  await Point.install(init);await Site.prepareSites(init);await Chain.install(init);
  review=Point.open(init);
 }});
 const publicKeys={receipt:x.keys.receipt.publicKey,annul:x.keys.annul.publicKey};
 const point=x.db.point,order='sisventas/ordenes/'+x.orderKey;
 function indexes(){
  const F=require('../cotizador/sale-financial-dependencies-model'),root=F.ROOT;
  const record=F.image(sale,point(sale)),coverage=F.validateCoverage(point(root+'/coverage'));
  a.equal(coverage.unresolved,0);
  a.deepEqual(point(root+'/records/'+F.digest(sale)),record);
  a.deepEqual(point(root+'/sales/s'),{generation:coverage.generation,sourceHash:record.sourceHash});
  for(const token of record.tokens){
   a.equal(point(root+'/aliases/'+token+'/s'),true);
   a.equal(point(root+'/references/'+token+'/'+F.digest(sale)),true);
  }
  const state=point('sv_client_history/v1/state');
  a.equal(state.ready,true);
  a.equal(state.generation,point('sv_client_history_config').generation);
  a.equal(point('sv_sale_payment_history/v1/current/s/complete'),false);
 }
 const count=n=>{a.equal(x.db.count(),n);a.equal(R.state(x.file).revision,n);};
 const view=()=>Object.fromEntries(JSON.parse(point(row)).paths.map(p=>[p,point(p)]));
 count(3);indexes();
 try{arm({...opts,publicKeys},await review.refreshPrepared());}finally{review.close();}
 const first=await operate(x,'receipt',4);
 count(4);indexes();
 a.deepEqual([point(order).items[0].cantidadOrdenada,point(order).items[0].cantidadRecibida,point(stock).general,point(stock).enCompra],[2,1,1,1]);
 a.equal(point(sale).costoTotal,42);
 const prior=resume(opts),before=view();
 const outside=()=>digest([sale,order,stock,'sisventas/clientes/c','sisventas/pagos/p','sv_sale_financial_dependencies/v1/coverage',
  'sv_client_history/v1/state','sv_sale_payment_history/v1/current/s','sv_purchase_receipt_origins/v1/receipt01'].map(point));
 const hash=outside();
 const site=Site.open({...opts,clientKey:main.clientKey,storage:journal()}),controller=Controller.create(site.port);
 let receipt;
 try{receipt=await controller.confirm(await controller.preview(controller.request(main)));}finally{controller.dispose();site.close();}
 a.equal(receipt.status,'committed');
 count(5);
 a.equal(point(group).cantidadSedes,2);
 a.equal(outside(),hash);
 const stale=Point.open(opts);
 try{a.throws(()=>stale.confirm(prior));}finally{stale.close();}
 count(5);
 await a.rejects(Chain.renew(opts,{...receipt,backupHash:'0'.repeat(64)}));
 count(5);
 const next=await Chain.renew(opts,receipt),middle=view();
 a.notEqual(next.id,prior.id);
 const writer=Chain.open({...opts,checkpoint:phase=>{if(phase==='committed')throw Error('ACK perdido');}});
 try{a.throws(()=>writer.confirm(next),/ACK perdido/);}finally{writer.close();}
 count(6);indexes();
 a.equal(outside(),hash);
 for(const p of Object.keys(before))a.equal(point(p),null,p);
 const last=await operate(x,'annul',7);
 count(7);
 indexes();
 await a.rejects(Chain.recover(opts,Controller.ticket(receipt),prior));
 const recovered=await Chain.recover(opts,Controller.ticket(receipt),next);
 a.deepEqual(recovered.beforeGroup,middle);
 a.deepEqual(recovered.beforeSite,before);
 a.deepEqual(recovered.receipt,receipt);
 for(const [input,n] of [[last,7],[first,4]]){
  const q={file:x.file,publicKeys,current:x.current,session:()=>x.sessionId,...input};
  a.deepEqual(R.recover(q),{operationId:input.id,status:'replay',committed:true,decisionRevision:n});
  a.throws(()=>R.recover({...q,binding:'0'.repeat(64)}),/binding/);
 }
 a.equal(point(group),null);
 a.equal(point('sv_purchase_receipt_origins/v1/receipt01').reversedBy,last.id);
 a.deepEqual([point(stock).general,point(stock).enCompra,point(sale).costoTotal,point(sale).totalPagado],[0,0,40,100]);
 a.equal(point(sale).total-point(sale).totalPagado,142);
 // Sólo referencias y claves públicas. No se entrega al lector ninguna imagen previa.
 const reader=`
 const {createPublicKey}=require('node:crypto');
 const x=JSON.parse(require('node:fs').readFileSync(0,'utf8'));
 const R=require(process.argv[1]),chain=require(process.argv[2]),{digest}=require(process.argv[3]);
 const publicKeys=Object.fromEntries(Object.entries(x.keys).map(([k,v])=>[k,createPublicKey(v)]));
 const revisions=x.queries.map(q=>R.recover({...q,file:x.file,current:()=>x.actor,session:()=>x.session.sessionId,publicKeys}).decisionRevision);
 chain.recover({file:x.file,kind:'v4-fictional',session:()=>x.session},x.ref,x.next).then(r=>{
  process.stdout.write(JSON.stringify({revisions,before:digest(r.beforeSite),middle:digest(r.beforeGroup),receipt:digest(r.receipt)}));
 });`;
 const keys=Object.fromEntries(Object.entries(publicKeys).map(([p,k])=>[p,k.export({type:'spki',format:'pem'})]));
 const input=JSON.stringify({file:x.file,actor:x.current(),session:opts.session(),queries:[last,first],keys,ref:Controller.ticket(receipt),next});
 const child=require('node:child_process').spawnSync(process.execPath,['-e',reader,require.resolve('./helpers/f2-v2-revision.cjs'),
  require.resolve('./helpers/f4-site-chain.cjs'),require.resolve('../cotizador/labor-guard')],{input,encoding:'utf8',windowsHide:true});
 a.equal(child.status,0,child.stderr);
 a.deepEqual(JSON.parse(child.stdout),{revisions:[7,4],before:digest(before),middle:digest(middle),receipt:digest(receipt)});
 count(7);
 t.diagnostic(JSON.stringify({decisions:7,beforeSite:Object.keys(before).length,beforeGroup:Object.keys(middle).length,history:[7,4]}));
});
