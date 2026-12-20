'use strict';
// No socket, no credentials, no seed. The caller owns the single demo tree.
const {generateKeyPairSync,sign}=require('node:crypto');
const {isDeepStrictEqual:same}=require('node:util');

const {createLaborRtdbStore}=require('../../cotizador/labor-rtdb-store');
const Adapter=require('../../js/core/purchase-order-receipt-adapter.v1');
const Projection=require('../../js/core/purchase-order-sale-projection.v1');
const Joint=require('../../js/core/v4/receipt-joint');
const {get,set}=require('./purchase-order-receipt-persistence.fixture.cjs');
const {receiver}=require('./demo-frame-receiver-399.cjs');
const {wire}=require('./v4-oc-lease-local.cjs');
function must(ok){if(!ok)throw Object.assign(Error('Revisar la operación y el árbol de ensayo.'),{code:'SV_OC_DEMO_REVIEW'});}
function createOCKeys(){
 return {receipt:generateKeyPairSync('ed25519'),annul:generateKeyPairSync('ed25519')};
}
function createOCSession({databaseURL,cutId,identity,keyPairs=createOCKeys(),claimsNow}){
 const pinned=structuredClone(identity);
 must(pinned?.claims?.svAccessVersion===1&&pinned.uid&&pinned.uid===pinned.claims?.uid&&cutId==='fixture-cut');
 const current=()=>{
  if(claimsNow)must(same(claimsNow(),pinned.claims));
  must(same(identity,pinned)&&!identity.viewing&&!identity.impersonating&&!identity.claims.svPasswordChangeRequired&&
   (!identity.realUid||identity.realUid===identity.uid));
  return structuredClone(pinned.claims);
 };
 current();
 const keys=Object.fromEntries(Object.entries(keyPairs).map(([k,pair])=>{must(['receipt','annul'].includes(k));return [k,{...pair}];}));
 for(const pair of Object.values(keys))must(pair.privateKey?.type==='private'&&pair.publicKey?.type==='public'&&
  pair.privateKey.asymmetricKeyType==='ed25519'&&pair.publicKey.equals(require('node:crypto').createPublicKey(pair.privateKey)));
 must(Object.keys(keys).length&&(!keys.receipt||!keys.annul||!keys.receipt.publicKey.equals(keys.annul.publicKey)));
 const publicKeys=Object.freeze(Object.fromEntries(Object.entries(keys).map(([k,pair])=>[k,pair.publicKey])));
 const config=purpose=>({databaseURL,purpose,publicKey:publicKeys[purpose],current});
 receiver(config(Object.keys(keys)[0])); // enforce the receiver's exact demo URL before any host call
 const base=new URL(databaseURL);
 must(!['24189','24204'].includes(base.port));
 async function execute({initial,phase,orderKey,intent,readPoint},host){
  current();
  must(typeof phase==='string'&&Object.hasOwn(keys,phase)&&intent?.orderKey===orderKey&&typeof orderKey==='string'&&
   initial?.sisventas?.config?.stockFlow?.cutId===cutId&&initial.sv_labor_guard==null);
  const cfg=config(phase),verify=receiver(cfg),request=structuredClone(intent);
  let tree=structuredClone(initial),packet=null,envelope=null,attempted=false;
  const read=p=>get(tree,p);
  const store=createLaborRtdbStore({databaseURL,accessToken:async()=>'synthetic',demoFrame:{...cfg,proof:()=>envelope},
   fetchImpl:async(url,init)=>{
    current();
    must(url.origin===base.origin&&url.searchParams.get('ns')===base.searchParams.get('ns'));
    const path=decodeURIComponent(url.pathname.slice(1,-5));
    if(init.method==='GET'){must(path);return Response.json(read(path));}
    const auth=JSON.parse(url.searchParams.get('auth_variable_override'));
    if(init.method==='PATCH'){
     must(!attempted&&same(init.demoFrame,envelope)&&init.headers['x-sv-demo-frame-hash']===envelope.frame.frameHash);
     const stats=verify(url,init,tree);must(stats.observed&&!stats.existsOnly);
     const patch=JSON.parse(init.body),next=structuredClone(tree);
     for(const [p,v] of Object.entries(patch))set(next,p,wire(v));
     attempted=true;
     if(host){
      // Only a verified readback may resolve a lost acknowledgement.
      let after;
      try{after=await host.commit({cfg,url,init});}catch{after=await host.read();}
      current();
      must(Number.isSafeInteger(host.revision)&&after?.revision===host.revision+1&&same(wire(after.data),wire(next)));
      tree=structuredClone(after.data);
     }else tree=next;
     packet=structuredClone({...envelope,patch,auth});
    }else{
     must(path==='sv_labor_guard'&&auth.token.svLaborService===true);
     if(init.method==='PUT'){
      const lock=JSON.parse(init.body);
      must(!read(path)&&auth.token.mode==='acquire'&&lock.fence===auth.token.fence&&lock.actorUid===pinned.uid);
      set(tree,path,lock);
     }else{
      must(init.method==='DELETE'&&auth.token.mode==='abort'&&read(path)?.fence===auth.token.fence);
      set(tree,path,null);
     }
    }
    return new Response(null,{status:204});
   }});
  let reply;
  try{
   const {actor,frame}=await require('./v4-oc-tree-plan.cjs').plan({coordinatedSession:host?.coordinatedSession,initial:tree,readPoint,databaseId:base.searchParams.get('ns'),
    cutId,identity:pinned,current,purpose:phase,intent:request,Adapter,Projection,Joint});
   if(readPoint)for(const [p,v] of Object.entries(frame.preconditions)){
    if(p!=='sv_labor_guard'&&v!==null)set(tree,p,v);
   }
   await store.acquire(frame.lease,actor);
   for(const [p,v]of Object.entries(frame.preconditions))must(same(v,read(p)));
   must(frame.lease.expiresAt>Date.now()&&current().uid===actor.uid);
   require('./v4-oc-demo-authority.cjs').inspect(frame,current(),read);
   const message=Buffer.from(JSON.stringify(['demo-joint-exact-v1',databaseURL,frame.frameHash]));
   envelope={frame,signature:sign(null,message,keys[phase].privateKey).toString('base64')};
   await store.commit(frame.patch,frame.lease,actor);
   must(packet);
   reply={status:200,body:{action:phase==='receipt'?'confirm':'annul',operationId:request.operationId,status:'committed'}};
  }catch(e){
   if(!attempted||packet)throw e;
  }
  current();
  if(attempted&&!packet)throw Object.assign(Error('Verificar comprobante sin reenviar.'),{code:'SV_OC_RECEIPT_UNCONFIRMED'});
  return {tree:packet?tree:structuredClone(initial),packet,reply};
 }
 const run=input=>execute(input,null);
 function bindLab(lab,revision){
  const live=()=>{current();must(lab.databaseURL===databaseURL);};
  return {revision,coordinatedSession:lab.coordinatedSession,read:()=>{live();return lab.read();},commit:q=>{live();return lab.commit({revision,...q});}};
 }
 async function runLab({lab,phase,orderKey,intent}){
  current();
  must(lab?.databaseURL===databaseURL);
  const request=structuredClone(intent),{revision,data}=await lab.read();
  must(revision!=null&&data);
  return execute({initial:data,phase,orderKey,intent:request},bindLab(lab,revision));
 }
 return {run,runLab,publicKeys,runRead:(args,lab,revision)=>execute(args,bindLab(lab,revision))};
}
function createSignedOC(options){
 const {phase}=options,session=createOCSession(options);
 must(Object.hasOwn(session.publicKeys,phase));
 return {publicKey:session.publicKeys[phase],run:q=>session.run({...q,phase}),runLab:q=>session.runLab({...q,phase})};
}
const runSignedOC=options=>createSignedOC(options).run(options);

// F8 orchestrator supplies the one lab, purpose key and unchanged purchase request.
async function oc({purpose,lab,current,keys,request,operationId}){
 const databaseURL=lab.databaseURL,claims=structuredClone(current()),identity={uid:claims.uid,claims};
 const cutId='fixture-cut',phase=purpose,{orderKey}=request;
 const session=createOCSession({databaseURL,cutId,identity,claimsNow:current,keyPairs:{[phase]:keys}});
 const {revision,data:initial}=await lab.read();
 const active=()=>same(current(),claims)&&lab.databaseURL===databaseURL;
 must(active()&&revision!=null&&initial?.sisventas?.config?.stockFlow?.cutId===cutId);
 const databaseId=new URL(databaseURL).searchParams.get('ns'),memory=new Map();
 const storage={getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)};
 const readFresh=async p=>get(initial,p);
 const common={capture:()=>identity,current:active,databaseId,cutId,readFresh,operationId:()=>operationId};
 let output;
 const send=async intent=>{
  must(!output&&active()&&intent.operationId===operationId);
  output=await session.runRead({initial,phase,orderKey,intent},lab,revision);
  must(active()&&output.packet&&output.reply.status===200);
  return phase==='receipt'?{committed:true,operationId}:output.reply.body;
 };
 if(phase==='receipt'){
  const port=Joint.client(send,q=>readFresh('sv_purchase_receipt_origins/v1/'+q.operationId)).create({current:active,actor:identity,cutId});
  const adapter=Adapter.create({...common,...port,canReceive:active,pendingStorage:storage,projectSale:Projection.create()});
  await adapter.commit(await adapter.prepare(structuredClone(request)));
 }else{
  const order=await readFresh('sisventas/ordenes/'+orderKey);
  const client=require('../../js/core/v4/receipt-annul-session').create({...common,storage,sendIntent:send});
  await client.submit({orderKey,expectedHash:require('../../cotizador/sale-financial-dependencies-model').sourceDigest(order),
   declaration:{kind:'incorrect-entry',reason:'Ingreso incorrecto ficticio',receiptIds:order.recepciones.map(e=>e.id),
    quantities:request.lines.map(({index,quantity})=>({index,quantity})),custody:'none-affected',priorEffect:'not-reversed'}});
 }
 must(active()&&output?.packet&&memory.size===0);
 return output;
}
module.exports={oc,createOCKeys,createOCSession,createSignedOC,runSignedOC};
