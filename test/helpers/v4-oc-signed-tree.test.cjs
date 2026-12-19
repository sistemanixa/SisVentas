'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {oc,createOCKeys,createOCSession}=require('./v4-oc-signed-tree.cjs');
const {receiver}=require('./demo-frame-receiver-399.cjs');
const {wire}=require('./v4-oc-lease-local.cjs');
const {capture}=require('./v4-oc-plan-measure.fixture.cjs');
const {install}=require('./v4-oc-rtdb-lab.cjs');
const {set}=require('./purchase-order-receipt-persistence.fixture.cjs');
function host(initial,current,keys,mode){
 let data=structuredClone(initial),revision=1,attempts=0;
 const databaseURL='http://127.0.0.1:9909/?ns=demo-shared-4a';
 const lab={databaseURL,read:async()=>({data:structuredClone(data),revision}),
  async commit({revision:r,cfg,url,init}){
   attempts++;
   a.equal(cfg.databaseURL,databaseURL);a.equal(cfg.publicKey,keys[cfg.purpose].publicKey);
   const locked=structuredClone(data);locked.sv_labor_guard=init.demoFrame.frame.lease;
   if(mode==='race'){data.unrelated='winner';revision++;}
   a.equal(r,revision);
   const stats=receiver({...cfg,current})(url,init,locked);
   a.equal(stats.observed,true);
   const next=structuredClone(data);
   for(const [path,value]of Object.entries(JSON.parse(init.body)))set(next,path,wire(value));
   data=next;revision++;
   if(mode==='lost')throw Error('Acuse perdido');
   return lab.read();
  }};
 return {lab,attempts:()=>attempts};
}
async function fixture(){
 const {before}=await capture('linked');await install(before);
 before.sv_access_resets.actor.version=1;before.unrelated={preserve:true};
 const initial=wire(before),keys=createOCKeys(),claims={uid:'actor',svAccessVersion:1};
 const request={orderKey:'order',expectedRevision:2,lines:[{index:0,quantity:2,unitCost:12,providerKey:'provider',provider:'Proveedor',expectedItem:initial.sisventas.ordenes.order.items[0]}]};
 return {initial,keys,claims,current:()=>claims,request};
}
for(const mode of ['ok','lost','race'])test('OC compartida '+mode,async()=>{
 const {initial,keys,current,request}=await fixture();
 const {lab,attempts}=host(initial,current,keys,mode),untouched=structuredClone(request);
 const receive=()=>oc({purpose:'receipt',lab,current,keys:keys.receipt,request,operationId:'receipt01'});
 if(mode==='race'){
  await a.rejects(receive);a.equal(attempts(),1);
  a.deepEqual((await lab.read()).data,{...initial,unrelated:'winner'});return;
 }
 const first=await receive();
 a.equal(first.reply.status,200);a.equal(first.tree.sisventas.ventas.sale.costoTotal,24);
 const last=await oc({purpose:'annul',lab,current,keys:keys.annul,request,operationId:'annul01'});
 a.equal(last.tree.sisventas.ventas.sale.costoTotal,14);
 a.equal(last.tree.sv_purchase_receipt_origins.v1.receipt01.reversedBy,'annul01');
 a.deepEqual(last.tree.unrelated,initial.unrelated);a.deepEqual(request,untouched);
 a.equal(attempts(),2);a.equal((await lab.read()).revision,3);
 a.deepEqual(last.tree,(await lab.read()).data);
});
test('otra base, corte, identidad o clave no consumen el estado',async()=>{
 const {initial,keys,claims,current}=await fixture(),{lab,attempts}=host(initial,current,keys);
 const options={identity:{uid:claims.uid,claims},cutId:'fixture-cut',databaseURL:lab.databaseURL,keyPairs:keys};
 const session=createOCSession(options);
 a.throws(()=>createOCSession({...options,identity:{uid:claims.uid,claims:{...claims,svAccessVersion:8}}}));
 a.throws(()=>createOCSession({...options,keyPairs:{receipt:keys.receipt,annul:keys.receipt}}));
 const query={phase:'receipt',orderKey:'order',intent:{orderKey:'order'}};
 await a.rejects(session.runLab({...query,lab:{...lab,databaseURL:lab.databaseURL+'-b'}}));
 a.throws(()=>createOCSession({...options,cutId:'other'}));
 claims.uid='other';await a.rejects(session.runLab({...query,lab}));
 a.equal(attempts(),0);
});

test('árbol inyectado intacto, el segundo paso recibe exactamente la salida del primero',async()=>{
 const {initial,claims,keys}=await fixture();
 const databaseURL='http://127.0.0.1:9909/?ns=demo-shared-4a';
 const session=createOCSession({databaseURL,cutId:'fixture-cut',identity:{uid:claims.uid,claims},keyPairs:keys});
 let tree=initial;
 for(const phase of ['receipt','annul']){
  const before=structuredClone(tree),orderKey='order',order=before.sisventas.ordenes.order;
  const c=require('./v4-oc-client-flow.cjs').client();
  let packet;
  await c.clientFlow({databaseURL,order,orderKey,kind:'linked',phase,read:async p=>require('./purchase-order-receipt-persistence.fixture.cjs').get(before,p),
   observe:()=>{},handler:async(req,url,{intent})=>{
    const out=await session.run({initial:tree,phase,orderKey,intent});
    a.deepEqual(tree,before);tree=out.tree;packet=out.packet;return out.reply;
   }});
  a.equal(packet.frame.purpose,phase);
  a.deepEqual(packet.frame.patch,packet.patch);
  a.equal(tree.sisventas.ventas.sale.costoTotal,phase==='receipt'?24:14);
  a.equal(tree.sisventas.inventario_operativo.product.general,phase==='receipt'?12:10);
  a.deepEqual(tree.unrelated,initial.unrelated);
 }
 a.equal(tree.sv_purchase_receipt_origins.v1['fixture-receipt-1'].reversedBy,'annul01');
});
