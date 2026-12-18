'use strict';
// Sólo prueba en memoria y SQLite. No abre puerto ni usa credenciales de Firebase.
const {generateKeyPairSync,sign,verify}=require('node:crypto');
const {isDeepStrictEqual:same}=require('node:util');
const {createLaborRtdbStore}=require('../../cotizador/labor-rtdb-store');
const {digest,parts,child}=require('../../cotizador/labor-guard');
const {normalizeRtdb:normalize}=require('../../cotizador/payment-membership-index');
const Policy=require('../../cotizador/ot-lifecycle-policy');
const Service=require('../../cotizador/ot-coordinated-delivery-local-v4');
const {isService}=require('../../js/core/ot-firebase-read.v1');
const {open}=require('./ot-history-sqlite.cjs');
const databaseURL='http://127.0.0.1:9909/?ns=demo-ot-contract';
const message=(hash,url=databaseURL)=>Buffer.from(JSON.stringify(['demo-joint-exact-v1',url,hash]));
const must=v=>{if(!v)throw Object.assign(Error('Falta evidencia vigente de OT'),{code:'SV_OT_EXACT'});};
function inspect(frame,purpose,claims,read){
 const {frameHash,...body}=frame;
 const {lease,actorUid:uid,operationId:id,otKey,cutId,patch,preconditions:old,role,permissionRevision,accessVersion}=body;
 const p='sisventas/ordenes_trabajo/'+otKey;
 const r='sv_labor_receipts/'+id;
 must(frameHash===digest(body)&&frame.schema===1&&purpose===frame.purpose&&
  ['delivery','undoDelivery'].includes(purpose)&&claims.uid===uid&&!claims.svPasswordChangeRequired&&
  (claims.svAccessVersion??null)===accessVersion);
 must(lease.actorUid===uid&&lease.mode==='user'&&lease.opId===id&&same(lease,old.sv_labor_guard)&&
  old[r]===null&&patch.sv_labor_guard===null&&patch[r]?.actorUid===uid&&patch[r].digest===lease.digest&&
  patch[r].fence===lease.fence&&patch[r].result.operationId===id&&patch[r].result.committed===true);
 const marker=old['sisventas/config/stockFlow'],reset='sv_access_resets/'+uid;
 const auth=Policy.authority(old['sv_chat_roles/'+uid],old['sv_permisos/'+role],'delivery');
 must(marker?.schema===1&&marker.ready===true&&marker.cutId===cutId&&auth.role===role&&
  auth.permissionRevision===permissionRevision&&Object.hasOwn(old,reset)&&!old[reset]?.required&&
  (old[reset]?.version??null)===accessVersion);
 const cert=patch[p+'/stockTransition'];
 must(cert?.kind===purpose&&cert.operationId===id&&cert.otKey===otKey&&cert.cutId===cutId&&
  same(cert.authority,{uid,role,permissionRevision,accessVersion})&&old[p].stockFlowRevision===cert.beforeOTRevision);
 const sale=old[p].ventaFbKey;
 must(old['sv_client_history/v1/state']?.ready===true&&old['sv_sale_financial_dependencies/v1/sales/'+sale]?.sourceHash&&
  old['sv_sale_delete_relations/v1/coverage']&&patch['sv_sale_delete_relations/v1/coverage']);
 if(purpose==='delivery')must(patch[p+'/remitosEntrega/'+id]?.entregadoPorUid===uid);
 else{
  const last=patch[p+'/audit/'+(old[p].audit?.length??0)];
  must(role==='admin'&&last?.actorUid===uid&&last.operationId===id&&last.remito.id===cert.undoDelivery&&
   patch[p+'/remitosEntrega/'+cert.undoDelivery]===null);
 }
 for(const k of Object.keys(patch))must(parts(k).length&&Object.keys(old).some(q=>q===k||k.startsWith(q+'/')));
 for(const [q,value] of Object.entries(old))must(same(read(q),value));
 must(Number.isSafeInteger(lease.expiresAt)&&Date.now()<lease.expiresAt);
}
// El destinatario sólo conoce la clave pública fijada por el anfitrión.
// Las verificaciones se repiten dentro de la misma transacción SQLite.
function receiver({purpose,publicKey,current,read,db,lease,writer,request,url,backup,session}){
 const {frame,signature}=request.demoFrame,patch=JSON.parse(request.body);
 const identity=JSON.parse(url.searchParams.get('auth_variable_override'));
 function validate(){
  const t=identity.token;
  must(url.origin===new URL(databaseURL).origin&&url.pathname==='/.json'&&url.searchParams.get('ns')==='demo-ot-contract');
  must(verify(null,message(frame.frameHash),publicKey,Buffer.from(signature,'base64')));
  must(request.method==='PATCH'&&request.redirect==='error'&&request.headers['x-sv-demo-frame-hash']===frame.frameHash&&
   same(patch,frame.patch)&&same(lease,frame.lease)&&identity.uid===frame.actorUid&&t.actorUid===identity.uid&&
   t.mode==='commit'&&t.svLaborService===true&&t.opId===frame.operationId&&t.fence===lease.fence&&t.digest===lease.digest&&
   t.svClientHistoryWriterVersion===1&&t.svSaleDeleteRelationsWriterVersion===1&&
   t.svOTDeliveryCommitVersion===1&&t.svOTLifecycleVersion===1&&t.svOTLifecycleOTKey===frame.otKey&&
   t.svOTLifecycleKind==='delivery'&&t.svOTLifecycleRole===frame.role&&t.svOTLifecyclePermissionRevision===frame.permissionRevision&&
   t.svOTLifecycleSaleKey===frame.preconditions['sisventas/ordenes_trabajo/'+frame.otKey].ventaFbKey&&
   (t.svAccessVersion??null)===frame.accessVersion);
  must(backup.uid===frame.actorUid&&backup.operationId===lease.opId&&backup.requestHash===lease.digest&&
   digest(backup)===patch['sv_labor_receipts/'+lease.opId].result.backupHash&&backup.binding.role===frame.role&&
   backup.binding.accessVersion===frame.accessVersion&&backup.binding.permissionRevision===frame.permissionRevision);
  session();
  inspect(frame,purpose,current(),read);
 }
 validate();
 db.commitWithBackup(patch,lease,writer,backup,validate);
 return new Response(null,{status:204});
}
function demo({file,current,checkpoint,beforeSign,inspectWire,atReceiver,observe,lab,pairs}){
 const purposes=['delivery','undoDelivery'];
 const keys=new Map(purposes.map(k=>[k,lab?pairs[k]:generateKeyPairSync('ed25519')]));
 const target=lab?lab.databaseURL:databaseURL;
 const base=new URL(target);
 if(lab)must(!file&&!checkpoint&&!beforeSign&&!atReceiver&&!inspectWire&&
  typeof lab.commit==='function'&&typeof lab.read==='function'&&typeof lab.recover==='function'&&
  !pairs.delivery.publicKey.equals(pairs.undoDelivery.publicKey));
 async function run(input,resolveOnly){
  const body=structuredClone(input),purpose=body.lines[0]?.undoDelivery?'undoDelivery':'delivery';
  const {publicKey,privateKey}=keys.get(purpose);
  const claims=structuredClone(current()),actor={uid:claims.uid,claims};
  let snapshot=lab?await lab.read():null;
  // Una lectura consistente por intención. La exclusión efectiva pertenece
  // al commit de la base compartida, nunca al objeto de preparación.
  const db=lab?{
   read:p=>child(snapshot.data,parts(p)),
   readBackup:async id=>(await lab.recover(id))?.backup??null,
   acquire:g=>must(!snapshot.data.sv_labor_guard&&!snapshot.data.sv_labor_receipts?.[g.opId]),
   abort:g=>must(g.fence===lease.fence)
  }:open({file,checkpoint,normalizeCommit:true});
  let lease,pending,signed=false;
  const read=p=>p==='sv_labor_guard'?structuredClone(lease??null):db.read(p);
  const assertURL=url=>must(url.origin===base.origin&&url.searchParams.get('ns')===base.searchParams.get('ns'));
  const session=()=>{must(same(current(),claims)&&(!lab||lab.databaseURL===target));return actor;};
  const demoFrame={purpose,publicKey,current,proof(frame){
   must(!signed&&pending&&same(pending.frame,frame)&&frame.operationId===body.operationId&&frame.otKey===body.otKey);
   inspect(frame,purpose,current(),read);
   signed=true;
   return {frame,signature:sign(null,message(frame.frameHash,target),privateKey).toString('base64')};
  },backupPort:{read:db.readBackup,async commit(url,request,backup){
   assertURL(url);must(url.pathname==='/.json'&&pending&&signed);
   if(lab){
    session();
    const cfg={databaseURL:target,purpose,publicKey,current};
    let next;
    try{next=await lab.commit({revision:snapshot.revision,cfg,url,init:request,backup});}
    catch(error){
     // El receptor puede haber persistido el lote y perdido la respuesta.
     // Sólo se relee. No se vuelve a adquirir ni a transmitir.
     next=await lab.read();
     if(!same(next.data.sv_labor_receipts?.[lease.opId],pending.frame.patch['sv_labor_receipts/'+lease.opId]))throw error;
    }
    session();
    must(Number.isSafeInteger(snapshot.revision)&&next.revision===snapshot.revision+1&&same(next.data.sv_labor_receipts?.[lease.opId],
     pending.frame.patch['sv_labor_receipts/'+lease.opId]));
    for(const [p,v] of Object.entries(pending.frame.patch)){
     must(same(child(next.data,parts(p)),normalize(v)));
    }
    snapshot=next;
    lease=null;
    return new Response(null,{status:204});
   }
   const packet={request,url,backup};
   atReceiver?.(packet);
   await inspectWire?.({databaseURL,purpose,publicKey,current},packet.url,packet.request,{...db.inspect().data,sv_labor_guard:read('sv_labor_guard')},structuredClone(backup));
   const response=receiver({...packet,publicKey,purpose,current,db,read,lease,writer:pending.writer,session:pending.session});
   lease=null;
   return response;
  }}};
  const port=createLaborRtdbStore({databaseURL:target,accessToken:async()=>'synthetic',demoFrame,
   verifyOTDeliveryFence:async()=>({schema:1,verified:true,canonicalOT:true,inventory:true,rulesDigest:'f'.repeat(64)}),
   fetchImpl:async(url,init)=>{
    assertURL(url);
    const p=decodeURIComponent(url.pathname.slice(1,-5));
    const auth=JSON.parse(url.searchParams.get('auth_variable_override'));
    if(init.method==='GET'){
     if(auth)must(auth.uid===claims.uid&&same(auth.token,claims));
     return Response.json(read(p));
    }
    must(p==='sv_labor_guard'&&auth.token.svLaborService===true);
    if(init.method==='PUT'){
     const guard=JSON.parse(init.body);
     must(!lease&&auth.token.mode==='acquire'&&auth.token.fence===guard.fence&&guard.actorUid===claims.uid);
     db.acquire(guard);lease=guard;
    }else{
     must(init.method==='DELETE'&&auth.token.mode==='abort'&&auth.token.fence===lease?.fence);
     await db.abort(lease);lease=null;
    }
    return new Response(null,{status:204});
   }});
  const store={...port,kind:'v4-fictional',commitWithBackup(...args){
   const [,guard,writer,,validate,frame]=args;
   must(!pending&&same(guard,lease)&&frame&&port.commitWithBackup);
   pending={frame:structuredClone(frame),writer,session:validate};
   observe?.(structuredClone(frame));
   beforeSign?.(frame);
   return port.commitWithBackup(...args);
  }};
  try{
   const service=Service.create({mode:store.kind,store,session,isService,leafWire:true,exactTrial:true});
   return await (resolveOnly?service.resolve(body):service.execute(body));
  }finally{db.close?.();}
 }
 return {execute:body=>run(body,false),resolve:body=>run(body,true)};
}
module.exports={inspect,demo};
