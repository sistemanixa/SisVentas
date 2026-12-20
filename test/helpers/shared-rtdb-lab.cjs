'use strict';
// Ensayo aislado. Nunca recibe claves privadas, credenciales ni reglas.
const {createHmac,randomBytes,KeyObject}=require('node:crypto');
const same=require('node:util').isDeepStrictEqual;
const {put,parts,child,digest}=require('../../cotizador/labor-guard');
const {normalizeRtdb:normalize}=require('../../cotizador/payment-membership-index');
const {receiver}=require('./demo-frame-receiver-399.cjs');
const purposes=['receipt','annul','delivery','undoDelivery','clientAddress','clientDelete'];
const check=(ok,reason)=>{if(!ok)throw Object.assign(Error(reason),{code:'SV_SHARED_LAB',reason})};
function endpoint(){
 const host=process.env.FIREBASE_DATABASE_EMULATOR_HOST,ns=process.env.SV_JOINT_EXCLUSIVE;
 check(/^127\.0\.0\.1:[1-9]\d{3,4}$/.test(host)&&/^demo-joint-[0-9a-f]{8}-[0-9a-f]{4}$/.test(ns),'demo');
 const port=+host.split(':')[1];
 check(port>=1024&&port<=65535&&![4173,8080,8766,9046,24189,24204,24205,50861,53490,54658,60226,64314].includes(port),'port');
 return 'http://'+host+'/shared.json?ns='+ns;
}
function createLab({request,current,publicKeys,preparationKeys,durable}){
 const target=endpoint(),databaseURL=target.replace('/shared.json?','/?');
 const keys={...publicKeys},pins=new Set();
 if(durable!==undefined)check(Buffer.isBuffer(durable?.key)&&durable.key.length===32&&preparationKeys&&
  (durable.mode==='new'||durable.mode==='recover'&&Number.isSafeInteger(durable.revision)&&durable.revision>0)&&
  /^demo-[-\w]{8,80}$/.test(durable.sessionId),'archive-host');
 const secret=durable?Buffer.from(durable.key):randomBytes(32);
 const resume=durable?.mode==='recover',revisionPin=durable?.revision,sessionPin=durable?.sessionId;
 for(const purpose of purposes){
  const k=keys[purpose];
  check(k instanceof KeyObject&&k.type==='public'&&k.asymmetricKeyType==='ed25519','key');
  pins.add(k.export({format:'der',type:'spki'}).toString('hex'));
 }
 check(pins.size===purposes.length&&typeof request==='function','authority');
 const prep=preparationKeys===undefined?null:require('./oc-preparation-shared.cjs').validator(preparationKeys,pins,databaseURL);
 const actor=structuredClone(current());
 check(actor?.uid==='u'&&actor.svAccessVersion===1&&!actor.svPasswordChangeRequired,'actor');
 const session=()=>check(same(actor,current()),'session');
 // The local archive binds each purpose to its own public key. Recovery has no writer.
 const context=durable?digest([actor,sessionPin,Object.entries({...keys,...preparationKeys}).sort(([a],[b])=>a<b?-1:a>b?1:0)
  .map(([purpose,key])=>[purpose,key.export({format:'der',type:'spki'}).toString('hex')])]):'';
 const mac=o=>createHmac('sha256',secret).update(databaseURL+context+digest(o)).digest('hex');
 const call=opts=>request(target,{...opts,redirect:'error',signal:AbortSignal.timeout(15000)});
 let seeded=resume,coordinatedSession=resume?sessionPin:undefined;
 function assertCut(read){
  if(prep)require('../../cotizador/purchase-coordinated-cut-v4').requireCut(read,coordinatedSession);
 }
 function rights(data){
  session();
  const profile=data.sv_chat_roles?.[actor.uid],reset=data.sv_access_resets?.[actor.uid];
  check(profile?.activo===true&&profile.rol==='admin'&&!reset?.required&&reset?.version===actor.svAccessVersion,'profile');
  check(data.sisventas?.config?.stockFlow?.ready&&data.sisventas.config.stockFlow.cutId==='fixture-cut','cut');
  check(data.sv_client_history?.v1?.state?.ready===true&&data.sv_sale_financial_dependencies?.v1?.coverage&&data.sv_sale_delete_relations?.v1?.coverage,'indexes');
 }
 async function snapshot(empty=false){
  session();
  const res=await call({headers:{'X-Firebase-ETag':'true'}}),tag=res.headers.get('etag');
  check(res.status===200&&tag,'read');
  const value=await res.json();session();
  if(empty){check(value===null,'occupied');return {tag}}
  check(value&&seeded,'seed');
  const {seal,...state}=value;
  check(seal===mac(state),'seal');
  rights(state.data);
  if(resume){check(state.revision===revisionPin,'version');assertCut(p=>child(state.data,parts(p)));}
  return {tag,state};
 }
 async function save(tag,state,expires){
  const body=JSON.stringify({...state,seal:mac(state)});
  check(Buffer.byteLength(body)<2000000,'size');
  session();check(expires===undefined||Date.now()<expires,'expired');
  const r=await call({method:'PUT',headers:{'Content-Type':'application/json','If-Match':tag},body});
  await r.arrayBuffer();check(r.status!==412,'version');check(r.status===200,'put-'+r.status);
  const after=await snapshot();
  check(same(after.state,state),'readback');
  return view(after.state);
 }
 const view=({revision,data})=>({revision,data});
 async function seed(initial){
  check(!seeded,'duplicate-seed');
  const data=normalize(initial);rights(data);
  check(!data.sv_labor_guard,'busy');
  const sessionId=data.sv_purchase_protocol?.config?.paymentHistorySession;
  if(durable)check(sessionId===sessionPin,'archive-session');
  if(prep)require('../../cotizador/purchase-coordinated-cut-v4').requireCut(p=>child(data,parts(p)),sessionId);
  const {tag}=await snapshot(true);
  check(!seeded,'duplicate-seed');seeded=true;if(prep)coordinatedSession=sessionId;
  return save(tag,{revision:1,data});
 }
 async function read(){return view((await snapshot()).state)}
 async function commit({revision,cfg,url,init,backup}){
  const purpose=cfg.purpose,publicKey=keys[purpose];
  check(purposes.includes(purpose)&&cfg.databaseURL===databaseURL&&publicKey.equals(cfg.publicKey)&&same(cfg.current(),actor),'binding');
  const req=structuredClone(init),dest=new URL(url),copy=structuredClone(backup);
  const {tag,state}=await snapshot();
  check(revision===state.revision,'version');
  const {frame}=req.demoFrame||{};
  check(frame&&frame.purpose===purpose&&frame.actorUid===actor.uid&&frame.cutId==='fixture-cut','frame');
  const {lease,patch,operationId}=frame,slot=digest(operationId);
  check(!state.archive?.[slot]&&!state.data.sv_labor_guard,'duplicate');
  const locked={...state.data,sv_labor_guard:lease};
  receiver({purpose,databaseURL,current,publicKey,clients:true})(dest,req,locked);
  const receipt=patch['sv_labor_receipts/'+lease.opId],ot=purpose==='delivery'||purpose==='undoDelivery';
  const reader=p=>child(locked,parts(p));
  check(req.redirect==='error'&&req.headers['x-sv-demo-frame-hash']===frame.frameHash,'transport');
  if(ot){
   require('./ot-history-exact.cjs').inspect(frame,purpose,actor,reader);
   const t=JSON.parse(dest.searchParams.get('auth_variable_override')).token;
   check(t.svClientHistoryWriterVersion===1&&t.svSaleDeleteRelationsWriterVersion===1&&
    t.svOTDeliveryCommitVersion===1&&t.svOTLifecycleVersion===1&&t.svOTLifecycleOTKey===frame.otKey&&
    t.svOTLifecycleKind==='delivery'&&t.svOTLifecycleRole===frame.role&&t.svOTLifecyclePermissionRevision===frame.permissionRevision&&
    t.svOTLifecycleSaleKey===reader('sisventas/ordenes_trabajo/'+frame.otKey).ventaFbKey,'ot');
   check(copy?.uid===actor.uid&&copy.operationId===lease.opId&&copy.requestHash===lease.digest&&digest(copy)===receipt.result.backupHash,'backup');
  }else if(purpose==='clientAddress'||purpose==='clientDelete'){
   await require('./client-shared-tree.cjs').inspect(frame,actor,reader,{
    data:state.data,revision:state.revision,databaseId:new URL(databaseURL).searchParams.get('ns')});
  }else{
   require('./v4-oc-demo-authority.cjs').inspect(frame,actor,reader);
   if(prep){
    const old=p=>{
     check(Object.hasOwn(frame.preconditions,p),'missing-cut');
     return frame.preconditions[p];
    };
    assertCut(old);
    require('../../cotizador/purchase-coordinated-cut-v4').requireFreeId(old,operationId);
    for(const sale of Object.keys(patch).filter(p=>p.startsWith('sisventas/ventas/'))){
     const flag='sv_sale_payment_history/v1/current/'+sale.split('/')[2]+'/complete';
     check(patch[flag]===false&&old(flag)!==undefined,'payment-history');
    }
   }
  }
  let data=locked;
  for(const [path,value]of Object.entries(patch))data=put(data,parts(path),value);
  data=normalize(data);rights(data);
  check(!data.sv_labor_guard&&same(data.sv_labor_receipts[lease.opId],normalize(receipt)),'receipt');
  const entry={purpose,operationId,opId:lease.opId,frameHash:frame.frameHash,revision:revision+1,
   backup:JSON.stringify(ot?copy:state.data),receipt:JSON.stringify(receipt)};
  return save(tag,{revision:revision+1,data,archive:{...state.archive,[slot]:entry}},lease.expiresAt);
 }
 async function prepare(packet){
  const issue=typeof packet==='function'?packet:null;
  const submitted=issue?null:structuredClone(packet);
  const {tag,state}=await snapshot();
  // One sealed revision, one use. Never accept a caller-supplied state or ETag.
  const copy=issue?structuredClone(await issue(structuredClone(view(state)))):submitted;
  session();
  assertCut(p=>child(state.data,parts(p)));
  const frame=await prep(copy,view(state),actor);
  session();
  const {operationId,patch,purpose,expiresAt}=frame,slot=digest(operationId);
  check(!state.archive?.[slot]&&!state.data.sv_labor_guard,'duplicate');
  let data=state.data;
  for(const [path,value]of Object.entries(patch))data=put(data,parts(path),value);
  data=normalize(data);rights(data);
  const receipt=data.sv_purchase_receipts[operationId];
  check(receipt?.committed===true&&receipt.actorUid===actor.uid&&receipt.operationId===operationId,'receipt');
  const entry={purpose,operationId,revision:state.revision+1,frameHash:digest(frame),
   backup:JSON.stringify(state.data),receipt:JSON.stringify(receipt)};
  return save(tag,{revision:state.revision+1,data,archive:{...state.archive,[slot]:entry}},expiresAt);
 }
 function recoverFrom(state,id){
  const entry=state.archive?.[digest(id)];
  if(!entry)return null;
  const receipt=JSON.parse(entry.receipt),backup=JSON.parse(entry.backup);
  if(prep&&entry.purpose!=='delivery'&&entry.purpose!=='undoDelivery'&&!entry.purpose.startsWith('client'))
   assertCut(p=>child(state.data,parts(p)));
  if(prep&&entry.opId===undefined){
   check(entry.operationId===id&&receipt.actorUid===actor.uid&&same(state.data.sv_purchase_receipts?.[id],receipt),'receipt');
   return {backup,receipt};
  }
  check(entry.operationId===id&&receipt.actorUid===actor.uid&&same(state.data.sv_labor_receipts[entry.opId],normalize(receipt)),'receipt');
  return {backup,receipt};
 }
 async function recover(id){
  const {state}=await snapshot();
  return recoverFrom(state,id);
 }
 // One sealed read per connection and explicit revision. No cross-call state.
 async function recoverMany(revision,ids){
  check(Number.isSafeInteger(revision)&&revision>0,'version');
  check(Array.isArray(ids)&&ids.length>0&&ids.length<=32,'ids');
  const requested=[...ids];
  check(new Set(requested).size===requested.length&&requested.every(id=>
   typeof id==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(id)),'ids');
  const {state}=await snapshot();
  session();
  check(state.revision===revision,'version');
  const rows=requested.map(id=>{
   session();
   const row=recoverFrom(state,id);
   check(row,'receipt');
   return row;
  });
  session();
  return rows;
 }
 if(resume)return Object.freeze({databaseURL,recover,recoverMany});
 const api={databaseURL,seed,read,commit,recover,recoverMany};
 if(prep)Object.defineProperties(api,{prepare:{value:prepare,enumerable:true},coordinatedSession:{get:()=>coordinatedSession,enumerable:true}});
 return Object.freeze(api);
}
module.exports={createLab,endpoint};
