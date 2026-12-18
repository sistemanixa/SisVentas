'use strict';
// No listener, outbound fetch, custom claims or Firebase grant. The issuer owns
// its planner and private key. Its public API accepts operator requests only.
const {generateKeyPairSync,sign,verify}=require('node:crypto');
const {isDeepStrictEqual:same}=require('node:util');
const {digest}=require('../../cotizador/labor-guard');
const {createLocalTrial}=require('../../cotizador/oc-standalone-lease-v4');
const Adapter=require('../../js/core/purchase-order-receipt-adapter.v1');
const Projection=require('../../js/core/purchase-order-sale-projection.v1');
const Joint=require('../../js/core/v4/receipt-joint');
const {get,set}=require('./purchase-order-receipt-persistence.fixture.cjs');
const {wire}=require('./v4-oc-lease-local.cjs');
const databaseURL='http://127.0.0.1:9909/?ns=demo-oc-contract';
const must=ok=>{if(!ok)throw Error('Lote sin autoridad vigente');};
const message=hash=>Buffer.from(JSON.stringify(['demo-joint-exact-v1',databaseURL,hash]));
function inspect(frame,actor,read){
 const {frameHash,...body}=frame,{lease,preconditions:old,patch}=body;
 const action=body.purpose==='annul'?'anularRecepcion':body.purpose==='receipt'?'registrarRecepcion':null;
 must(action&&frameHash===digest(body)&&body.schema===1&&body.cutId==='fixture-cut');
 must(actor.uid===body.actorUid&&actor.uid===lease.actorUid&&actor.svAccessVersion===body.accessVersion);
 must(lease.mode==='user'&&lease.fence&&lease.opId==='oc4_'+digest([actor.uid,body.orderKey,body.operationId]));
 const profile=old['sv_chat_roles/'+actor.uid],role=old['sv_permisos/'+body.role];
 must(profile?.activo===true&&profile.rol===body.role&&role?.indiceRevision===body.permissionRevision&&
  role.indiceModulos?.ordenes===true&&role.acciones?.ordenes?.[action]===true&&
  old['sv_access_resets/'+actor.uid]?.version===actor.svAccessVersion);
 const path='sv_labor_receipts/'+lease.opId,r=patch[path];
 must(old[path]===null&&same(old.sv_labor_guard,lease)&&patch.sv_labor_guard===null&&
  r?.actorUid===actor.uid&&r.fence===lease.fence&&r.digest===lease.digest&&r.result.operationId===body.operationId);
 must(old['sv_client_history/v1/state']?.ready===true&&old['sv_sale_financial_dependencies/v1/coverage']&&
  Object.keys(patch).some(k=>k.startsWith('sv_purchase_receipt_origins/v1/')));
 for(const p of Object.keys(patch))must(Object.keys(old).some(q=>p===q||p.startsWith(q+'/')));
 for(const [p,v]of Object.entries(old))must(same(read(p),v));
 must(Number.isSafeInteger(lease.expiresAt)&&Date.now()<lease.expiresAt);
}
// Receiver has only the pinned public key. All verification and state swap are
// synchronous. There is no delegate between checking the OLD set and commit.
function receiver(publicKey,initial,current){
 let tree=wire(initial),writes=0;
 const read=p=>get(tree,p);
 function commit({frame,signature,patch,auth}){
  const {lease,frameHash}=frame,t=auth.token;
  must(verify(null,message(frameHash),publicKey,Buffer.from(signature,'base64')));
  must(same(frame.patch,patch)&&auth.uid===frame.actorUid&&t.actorUid===auth.uid&&
   t.mode==='commit'&&t.svLaborService===true&&t.svAccessVersion===frame.accessVersion&&
   t.opId===lease.opId&&t.fence===lease.fence&&t.digest===lease.digest);
  inspect(frame,current(),read);
  const next=structuredClone(tree);
  for(const [p,v]of Object.entries(patch))set(next,p,wire(v));
  must(Date.now()<lease.expiresAt);
  tree=next;writes++;
 }
 function guard(mode,token,value){
  must(token.svLaborService===true&&token.mode===mode);
  const prior=read('sv_labor_guard');
  if(mode==='acquire')must(!prior&&token.fence===value.fence&&token.opId===value.opId);
  else must(mode==='abort'&&token.fence===prior?.fence&&token.opId===prior.opId&&value===null);
  set(tree,'sv_labor_guard',value);
 }
 return {read,commit,guard,tree:()=>structuredClone(tree),writes:()=>writes,
  race:(p,v)=>set(tree,p,v)};
}
function demo({initial,current,inspectWire,beforeCommit,loseAck=false}){
 const {publicKey,privateKey}=generateKeyPairSync('ed25519');
 const db=receiver(publicKey,initial,current);
 const verifyIdToken=async token=>{must(token==='synthetic');return structuredClone(current());};
 async function handle(req,route,body){
  let envelope;
  const purpose=route==='/v4/purchase/receipt/annul'?'annul':'receipt';
  const {operationId,orderKey}=body.intent;
  const run=createLocalTrial({databaseURL,Adapter,Projection,Joint,businessAuth:{verifyIdToken},
   demoFrame:{purpose,publicKey,proof:()=>envelope,current},accessToken:async()=>'synthetic',allowAnnul:true,verifiedOperator:true,inventoryLeaves:true,indexedLeaves:true,
   authorizeFrame:async frame=>{
    must(!envelope&&frame.purpose===purpose&&frame.operationId===operationId&&frame.orderKey===orderKey);
    inspect(frame,current(),db.read);
    envelope={frame,signature:sign(null,message(frame.frameHash),privateKey).toString('base64')};
    return {approved:true,frameHash:frame.frameHash};
   },
   fetchImpl:async(u,o)=>{
    must(u.origin===new URL(databaseURL).origin&&u.searchParams.get('ns')==='demo-oc-contract');
    const path=decodeURIComponent(u.pathname.slice(1,-5));
    if(o.method==='GET')return Response.json(db.read(path));
    const auth=JSON.parse(u.searchParams.get('auth_variable_override'));
    if(o.method==='PATCH'){
     must(!path&&same(o.demoFrame,envelope)&&o.headers['x-sv-demo-frame-hash']===envelope.frame.frameHash);
     const packet=structuredClone({...o.demoFrame,patch:JSON.parse(o.body),auth});
     if(beforeCommit)await beforeCommit(packet,db.race);
     if(inspectWire)await inspectWire({databaseURL,purpose,publicKey,current},u,o,db.tree());
     db.commit(packet);
     if(loseAck)throw Error('ACK perdido');
    }else{
     must(path==='sv_labor_guard'&&['PUT','DELETE'].includes(o.method));
     db.guard(o.method==='PUT'?'acquire':'abort',auth.token,o.body?JSON.parse(o.body):null);
    }
    return new Response(null,{status:204});
   }});
  return run(req,route,body);
 }
 return {handle,read:db.read,tree:db.tree,writes:db.writes,replay:db.commit};
}
module.exports={inspect,demo,databaseURL};
