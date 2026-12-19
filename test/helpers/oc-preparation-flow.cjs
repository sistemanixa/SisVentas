'use strict';
const a=require('node:assert/strict'),crypto=require('node:crypto');
const {issue,submit}=require('./oc-preparation-shared.cjs');
const {createLab}=require('./shared-rtdb-lab.cjs');
const {account}=require('./f8-linked-purchase.cjs');
const {oc}=require('./v4-oc-signed-tree.cjs');
const F=require('../../cotizador/sale-financial-dependencies-model');
const {digest}=require('../../cotizador/labor-guard');
async function run(t,request){
 const initial=await require('./oc-preparation-seed.cjs')(t,100,'demo-pagos123');
 const actor={uid:'u',svAccessVersion:1},current=()=>({...actor});
 const keys={},publicKeys={},preparationKeys={};
 for(const k of ['receipt','annul','delivery','undoDelivery','clientAddress','clientDelete','prepare-sale','save-materials','confirm']){
  keys[k]=crypto.generateKeyPairSync('ed25519');
  (['prepare-sale','save-materials','confirm'].includes(k)?preparationKeys:publicKeys)[k]=keys[k].publicKey;
 }
 const methods=[];
 const options={request:(url,init)=>{
  methods.push(init.method??'GET');
  return request(url,init);
 },current,publicKeys};
 a.equal(createLab(options).prepare,undefined);
 a.throws(()=>createLab({...options,preparationKeys:{...preparationKeys,confirm:publicKeys.receipt}}),/reuse/);
 const lab=createLab({...options,preparationKeys});
 const baseline=await lab.seed(initial),listKey='venta_s',steps=[];
 let data=baseline.data;
 function verify(snapshot){
  a.equal(snapshot.revision,steps.length+1);
  account(snapshot.data,100);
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
  const before=await lab.read();
  a.ok(packet.frame.omitted.length);
  for(const p of packet.frame.omitted){
   a.ok(Object.hasOwn(packet.frame.old,p));
   a.ok(!Object.hasOwn(packet.frame.patch,p));
  }
  for(const mutate of [f=>delete f.old[f.omitted[0]],f=>delete f.old['sv_client_history/v1/state'],f=>delete f.patch[Object.keys(f.patch)[0]],f=>f.patch['sisventas/pagos/p/monto']=0]){
   const frame=structuredClone(packet.frame);
   mutate(frame);
   const signature=crypto.sign(null,Buffer.from(digest(frame)),key).toString('base64');
   await a.rejects(lab.prepare({frame,signature}),/contract/);
  }
  await a.rejects(lab.prepare({...packet,signature:'invalid'}),/signature/);
  actor.svAccessVersion++;
  await a.rejects(lab.prepare(packet),/session/);
  actor.svAccessVersion--;
  a.deepEqual(await lab.read(),before);
  const start=methods.length;
  const next=await submit(lab,current(),{kind,operationId,input:{...body,expectedHash}},key);
  a.deepEqual(methods.slice(start),['GET','PUT','GET']);
  t.diagnostic(JSON.stringify({kind,submit:methods.slice(start)}));
  steps.push({kind,writes:Object.keys(packet.frame.patch).length,omitted:packet.frame.omitted.length,old:Object.keys(packet.frame.old).length});
  verify(next);
  await a.rejects(lab.prepare(packet),/scope/);
  a.deepEqual((await lab.recover(operationId)).backup,before.data);
 }
 const orderKey=data.sisventas.ventas.s.ordenesCompraIds[0],order=data.sisventas.ordenes[orderKey];
 const input={orderKey,expectedRevision:order._svReadRevision,lines:[{index:0,quantity:2,expectedItem:order.items[0],unitCost:22,providerKey:'fixture',provider:'Proveedor ficticio'}]};
 for(const purpose of ['receipt','annul']){
  const operationId=purpose+'01';
  const args={purpose,operationId,lab,current,request:input,keys:keys[purpose]};
  const prior=await lab.read();
  let rejected;
  // A previous signer has a valid purpose key, but cannot prove the commercial cut.
  const previous={...lab,coordinatedSession:undefined,commit:async q=>{
   try{return await lab.commit(q);}catch(e){rejected=e.reason;throw e;}
  }};
  const oldId=purpose+'Legacy';
  await a.rejects(oc({...args,operationId:oldId,lab:previous}));
  a.equal(rejected,'missing-cut');
  a.equal(await lab.recover(oldId),null);
  a.deepEqual(await lab.read(),prior);
  const {packet:{frame}}=await oc(args);
  const old=frame.preconditions;
  for(const p of ['sv_purchase_protocol/config','sv_labor_indexes/paymentRefs_v1/coverage','sv_sale_payment_history/v1/coverage',
   'sv_purchase_commercial_active','sv_purchase_pending','sv_client_history/v1/state','sv_sale_financial_dependencies/v1/coverage']){
   a.ok(Object.hasOwn(old,p),p);
   a.deepEqual(old[p],p.split('/').reduce((v,k)=>v?.[k],prior.data)??null,p);
  }
  a.equal(frame.patch['sv_sale_payment_history/v1/current/s/complete'],false);
  steps.push({kind:purpose,rejected,old:Object.keys(old).length,writes:Object.keys(frame.patch).length});
  verify(await lab.read());
  a.deepEqual([data.sisventas.ventas.s.costoTotal,data.sisventas.inventario_operativo.p0.general],purpose==='receipt'?[44,2]:[40,0]);
  a.ok(await lab.recover(operationId));
 }
 for(const k of Object.keys(preparationKeys))a.equal((await lab.recover('oc-demo-'+k)).receipt.committed,true);
 t.diagnostic(JSON.stringify(steps));
 return {steps,revision:(await lab.read()).revision};
}
module.exports={run};
