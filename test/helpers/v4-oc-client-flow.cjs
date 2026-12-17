'use strict';
// Lab only. No socket. Use the actual Joint handler and both browser clients.
const assert=require('node:assert/strict');
const {fixture}=require('./purchase-order-receipt-persistence.fixture.cjs');
const Adapter=require('../../js/core/purchase-order-receipt-adapter.v1');
const Projection=require('../../js/core/purchase-order-sale-projection.v1');
const Joint=require('../../js/core/v4/receipt-joint');
const Session=require('../../js/core/v4/receipt-annul-session');
const F=require('../../cotizador/sale-financial-dependencies-model');

function client({drop=false,filterResponse=r=>r,filterRead=(p,v)=>v}={}){
 const pending=new Map(),posts=[],reads=[];
 const storage={setItem:(k,v)=>pending.set(k,v),getItem:k=>pending.get(k)??null,removeItem:k=>pending.delete(k)};
 let reopen,orderId,error,result;
 async function clientFlow({handler,databaseURL,order,orderKey,kind,phase,read,observe}){
  const f=await fixture(),cutId='fixture-cut',databaseId=new URL(databaseURL).searchParams.get('ns');
  const action=phase==='annul'?'annul':'confirm';
  const readFresh=async path=>{reads.push(path);return filterRead(path,await read(path));};
  async function send(intent){
   const request=new Request('https://fixture.invalid/v4/purchase/receipt/'+action,{
    method:'POST',headers:{authorization:'Bearer synthetic','content-type':'application/json'},
    body:JSON.stringify({databaseURL,cutId,intent})});
   const body=await request.json();
   posts.push({action,id:intent.operationId});
   const reply=await handler({method:request.method,headers:Object.fromEntries(request.headers)},new URL(request.url).pathname,body);
   observe(body.intent,reply);
   if(drop&&reply.status===200)throw Error('ACK perdido al cliente');
   const response=Response.json(filterResponse(reply.body),{status:reply.status});
   const ack=await response.json();
   if(!response.ok||ack.action!==action||ack.operationId!==intent.operationId||
    !(ack.status==='committed'||(action==='annul'&&ack.status==='replay')))
    throw Error('Sin confirmación verificable');
   return action==='annul'?ack:{committed:true,operationId:ack.operationId};
  }
  const {capture,current}=f.options;
  orderId=orderKey;
  reopen=()=>{
   if(action==='annul')return Session.create({capture,current,storage,databaseId,cutId,readFresh,operationId:()=>'annul01',sendIntent:send});
   const actor=capture();
   const port=Joint.client(send,({operationId})=>readFresh('sv_purchase_receipt_origins/v1/'+operationId))
    .create({actor,cutId,current:()=>current(actor)});
   return Adapter.create({...f.options,...port,now:Date.now,databaseId,pendingStorage:storage,readFresh,projectSale:Projection.create()});
  };
  const session=reopen();
  try{
   if(action==='annul'){
    result=await session.submit({orderKey,expectedHash:F.sourceDigest(order),declaration:{
     kind:'incorrect-entry',reason:'Ingreso incorrecto ficticio',receiptIds:order.recepciones.map(e=>e.id),
     quantities:order.items.map((it,index)=>({index,quantity:it.cantidadRecibida})).filter(q=>q.quantity>0),
     custody:'none-affected',priorEffect:'not-reversed'}});
   }else{
    const line={...f.request.lines[0],expectedItem:order.items[0]};
    if(kind==='linked')Object.assign(line,{quantity:2,unitCost:12});
    const handle=await session.prepare({orderKey,expectedRevision:order._svReadRevision,lines:[line]});
    result=await session.commit(handle);
   }
  }catch(e){if(!posts.length)throw e;error=e.code||e.message;}
  assert.equal(posts.length,1);
 }
 return {clientFlow,pending,posts,reads,resolve:()=>reopen().resolve(orderId),get error(){return error;},get result(){return result;}};
}
module.exports={client};

// Client recovery is read-only. The separate adversarial service replay in
// probe runs afterwards and does not use the client's send port.
async function probeClient(options){
 const c=client({drop:true});
 let recovered=false;
 const verifyClient=async()=>{
  assert.equal(c.pending.size,1);
  const ack=await c.resolve();
  assert.equal(ack.status,'committed');
  assert.equal(ack.operationId,c.posts[0].id);
  assert.equal(c.pending.size,0);
  assert.equal((await c.resolve()).status,'none');
  assert.equal(c.posts.length,1);
  recovered=true;
 };
 const r=await require('./v4-oc-rtdb-lab.cjs').probe({...options,clientFlow:c.clientFlow,verifyClient});
 assert.equal(recovered,r.checked);
 return {...r,recovered,posts:c.posts.length,pending:c.pending.size};
}
module.exports.probeClient=probeClient;
