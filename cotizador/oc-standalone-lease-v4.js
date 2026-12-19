'use strict';
// Experimental, local transport only. Server entry point is deliberately not registered.
const {randomUUID}=require('node:crypto');
const {isDeepStrictEqual:same}=require('node:util');
const {digest}=require('./labor-guard');
const {createLaborRtdbStore}=require('./labor-rtdb-store');
const Graph=require('./sale-delete-target-index');
const Joint=require('./purchase-receipt-joint-v4');
const Transport=require('./purchase-receipt-transport-v4');
const TTL=5000,RESERVE=1000,MAX_BYTES=256*1024;
const writer={saleDeleteRelationsWriterVersion:1,saleFinancialWriterVersion:1,clientAccountsWriterVersion:1,clientHistoryWriterVersion:1};
const conflict=()=>Object.assign(Error('Precondición de recepción pendiente de revisión.'),{code:'SV_OC_RECEIPT_CONFLICT'});
const unknown=()=>Object.assign(Error('Comprobar el mismo recibo.'),{code:'SV_OC_RECEIPT_UNCONFIRMED'});
const equalKeys=(obj,keys)=>same(Object.keys(obj).sort(),[...keys].sort());
const key=v=>typeof v==='string'&&/^[-A-Za-z0-9_]{1,128}$/.test(v)&&!['constructor','__proto__','prototype'].includes(v);
function scope(plan,orderKey,uid,annul){
 const {patch,preconditions:before,operationId}=plan;
 const order='sisventas/ordenes/'+orderKey,profile='sv_chat_roles/'+uid,role=before[profile]?.rol;
 const skuPaths=Object.keys(patch).filter(p=>p.startsWith('sisventas/inventario_operativo/'));
 if(!key(uid)||!key(orderKey)||!key(operationId)||!key(role)||!skuPaths.length||skuPaths.length>100||
    skuPaths.some(p=>!key(p.split('/')[2])||p.split('/').length!==3)||
    !before[order]||(!annul&&!before[order].ventaFbKey&&before[order].ventaId))throw conflict();
 const mirror=p=>p.replace('sisventas/','sisventas/compras_resumen/');
 const slots=require('./purchase-receipt-internal-consumer-v4').originSlots(plan,orderKey,uid,annul);
 const writes=[...slots,order,mirror(order),...skuPaths.flatMap(p=>[p,mirror(p)]),Graph.recordPath(order),Graph.ROOT+'/coverage'];
 if(annul){
  for(const ref of Joint.retainedOrderRefs(order,before[order],patch[order])){
   if(before[ref]!==true||patch[ref]!==true)throw conflict();
   writes.push(ref);
  }
 }
 const reads=[...writes,profile,'sv_permisos/'+role,'sv_access_resets/'+uid,'sisventas/config/stockFlow',Graph.CONFIG];
 if(reads.length>64||Buffer.byteLength(JSON.stringify(plan))>MAX_BYTES)throw conflict();
 const link=before[order].ventaFbKey;
 if(link&&(!annul||patch[order].anulacionRecepcion?.kind==='incorrect-entry')){
  const Identity=require('./purchase-receipt-identity-v4');
  const sale='sisventas/ventas/'+link;
  const targets=Object.keys(patch),inputs=Object.keys(before);
  const related=new Set();
  if(annul){
   for(const id of before[sale].ordenesCompraIds){
    if(!key(id))throw conflict();
    related.add('sisventas/ordenes/'+id);
   }
   for(const id of Object.keys(before[sale].recepcionesAplicadas))related.add(Identity.path(id));
   for(const ref of related)if(!Object.hasOwn(before,ref))throw conflict();
  }
  const derived=p=>['sv_sale_delete_relations/v1/','sv_commercial_pages/v1/','sv_client_accounts/v1/','sv_purchase_exterior_source_shapes/'].some(prefix=>p.startsWith(prefix)&&p.length>prefix.length);
  const dependency=p=>['sv_commercial_pages_config','sv_client_accounts_config'].includes(p)||
   ['sv_client_accounts/v1/','sv_labor_indexes/paymentRefs_v1/','sisventas/pagos/'].some(prefix=>p.startsWith(prefix));
  if(!key(link)||inputs.length>64||targets.length>256||
     ![...writes,sale,Graph.recordPath(sale)].every(p=>Object.hasOwn(patch,p))||
     ![...reads,sale,Graph.recordPath(sale)].every(p=>Object.hasOwn(before,p))||
     targets.some(p=>!writes.includes(p)&&p!==sale&&!derived(p))||
     inputs.some(p=>!reads.includes(p)&&p!==sale&&!derived(p)&&!dependency(p)&&!related.has(p)))throw conflict();
  return inputs;
 }
 if(!equalKeys(patch,writes)||!equalKeys(before,reads))throw conflict();
 return reads;
}
// Laboratory only. Keep the entire verified OLD record and service actor.
function inventoryFields(patch,verified,indexed=false){
 const out={};
 function delta(path,old,value){
  if(same(old,value))return;
  if(value&&typeof value==='object'&&!Array.isArray(value)&&(old===null||old&&typeof old==='object'&&!Array.isArray(old))){
   for(const k of new Set([...Object.keys(old||{}),...Object.keys(value)])){
    if(!k||/[.#$[\]\/\x00-\x1f\x7f]/.test(k)||['__proto__','prototype','constructor'].includes(k))throw conflict();
    delta(path+'/'+k,old?.[k]??null,value[k]??null);
   }
  }else out[path]=value;
 }
 for(const [path,value] of Object.entries(patch)){
  if(indexed&&verified.has(path)){
   const old=verified.get(path);
   // Never remove operation proof, graph references or the lease release.
   if(/^sv_(commercial_pages|client_accounts)\/v1\//.test(path)&&same(old,value))continue;
   if(/^sisventas\/(compras_resumen\/)?(ventas|ordenes|inventario_operativo)\/[^/]+$/.test(path)||
      path.startsWith('sv_sale_financial_dependencies/v1/')){
    if(same(old,value))continue;
    if(!old||!value||typeof old!=='object'||typeof value!=='object'||Array.isArray(old)||Array.isArray(value))throw conflict();
    delta(path,old,value);
    continue;
   }
  }
  if(!/^sisventas\/inventario_operativo\/[^/]+$/.test(path)){out[path]=value;continue;}
  const old=verified.get(path);
  if(!old||!value||typeof old!=='object'||typeof value!=='object'||Array.isArray(old)||Array.isArray(value))throw conflict();
  delta(path,old,value);
 }
 if(Object.keys(out).length>256||Buffer.byteLength(JSON.stringify(out))>MAX_BYTES)throw conflict();
 return out;
}
function createLocalTrial({databaseURL,businessAuth,Adapter,Projection,Joint:binding,fetchImpl,accessToken,now=Date.now,allowAnnul=false,inventoryLeaves=false,verifiedOperator=false,indexedLeaves=false,demoFrame,authorizeFrame,conditionalTrial}){
 const url=new URL(databaseURL);
 if(url.protocol!=='http:'||url.hostname!=='127.0.0.1'||!url.port||url.pathname!=='/'||url.username||url.password||
   url.searchParams.size!==1||!/^demo-[a-z0-9-]+$/.test(url.searchParams.get('ns')||'')||typeof fetchImpl!=='function'||
   typeof accessToken!=='function'||typeof businessAuth?.verifyIdToken!=='function')throw Error('Sólo ensayo local.');
 if(demoFrame!==undefined&&(!indexedLeaves||!fetchImpl||fetchImpl===globalThis.fetch))throw conflict();
 if(indexedLeaves&&(!authorizeFrame||indexedLeaves!==true))throw conflict();
 if(authorizeFrame!==undefined&&(typeof authorizeFrame!=='function'||verifiedOperator!==true||inventoryLeaves!==true||conditionalTrial!==undefined))throw conflict();
 const store=createLaborRtdbStore({databaseURL,accessToken,now,demoFrame,requestMs:1500,
  fetchImpl:(url,opts)=>fetchImpl(url,{...opts,redirect:'error'})});
 return async function handle(req,pathname,input){
  const annul=allowAnnul===true&&pathname==='/v4/purchase/receipt/annul';
  const stamp=now();
  if((!annul&&pathname!=='/v4/purchase/receipt/confirm')||req.method!=='POST')return {status:404,body:{}};
  const body=structuredClone(input),intent=body?.intent;
  let identity,credential;
  const auth={verifyIdToken:async token=>{
   const claims=await businessAuth.verifyIdToken(token);
   credential=token;identity={uid:claims.uid,claims:structuredClone(claims)};return claims;
  }};
  async function atomicCommit(plan){
   const paths=scope(plan,intent.orderKey,identity.uid,annul),operationId=plan.operationId;
   const terminal=plan.patch['sisventas/ordenes/'+intent.orderKey]?.anulacionRecepcion;
   const products=Object.keys(plan.patch).filter(path=>path.startsWith('sisventas/inventario_operativo/')).map(path=>path.split('/')[2]).sort();
   if(annul&&(!terminal||!Array.isArray(terminal.products)||!same([...terminal.products].sort(),products)||terminal.actor!==identity.uid||terminal.operationId!==operationId||terminal.cutId!==body.cutId||terminal.stamp!==stamp))throw conflict();
   if((!annul&&identity.uid!==plan.actor.uid)||operationId!==intent.operationId)throw conflict();
   // Capture every otherwise write-only destination before acquiring exclusion.
   // These OLD values remain separate from the public intent and Joint digest.
   const expected=new Map(Object.entries(plan.preconditions));
   const {pool}=require('./payment-snapshot');
   const pending=new Map();
   async function capture(path){
    if(!expected.has(path)){
     if(!pending.has(path)){
      if(expected.size+pending.size>=320)throw conflict();
      pending.set(path,store.read(path));
     }
     const value=await pending.get(path);
     if(value===undefined)throw conflict();
     expected.set(path,value);pending.delete(path);
    }
    return structuredClone(expected.get(path));
   }
   await pool(Object.keys(plan.patch),capture,16);
   const financial=require('./sale-financial-dependencies-model');
   const history=require('./client-history-model').ROOT;
   const readOld=p=>p===financial.ROOT||p===history?store.exists(p).then(v=>v?true:null):store.read(p);
   async function project(patch,read,exists){
    const after=new Map(Object.entries(patch));
    const get=p=>after.has(p)?structuredClone(after.get(p)):read(p);
    await require('./purchase-commercial-projections').checkHistory({after,patch,capture:read,raw:read,get});
    const result=structuredClone(patch);
    const sale=[...after.keys()].find(p=>p.startsWith('sisventas/ventas/'));
    if(sale){
     if(indexedLeaves){
      const cfg=await read('sv_client_history_config'),state=await read(history+'/state');
      const old=await read(sale),rev=old?._svReadRevision??0,next=after.get(sale);
      if(cfg?.ready!==true||cfg.writerSchema!==1||state?.ready!==true||cfg.generation!==state.generation||
        !Number.isSafeInteger(rev)||rev<0||rev>=Number.MAX_SAFE_INTEGER||next?._svReadRevision!==rev+1||
        next._svReadOperation!==operationId)throw conflict();
     }
     if(await read('sv_client_history_config')===null && await exists(history)!==false)throw conflict();
     const coverage=await read(financial.ROOT+'/coverage');
     if(indexedLeaves&&coverage===null)throw conflict();
     if(coverage!==null){
      const key=sale.split('/')[2],source=financial.image(sale,await read(sale));
      const record=await read(financial.ROOT+'/records/'+financial.digest(sale));
      const summary=await read(financial.ROOT+'/sales/'+key);
      if(!same(source,record)||!same(summary,{generation:coverage.generation,sourceHash:source.sourceHash})||
         financial.validateCoverage(coverage).unresolved!==0)throw conflict();
     }
     await require('./sale-financial-dependencies-projections').augment({patch:result,raw:read,get,exists});
    }
    if(indexedLeaves&&!sale)throw conflict();
    return result;
   }
   // The global financial index is distinct from the embedded graph.
   const projected=await project(plan.patch,capture,async p=>{
    if(p!==financial.ROOT&&p!==history)throw conflict();
    const present=await store.exists(p);
    if(present===false)expected.set(p,null);
    return present;
   });
   const extra=Object.keys(projected).filter(p=>!Object.hasOwn(plan.patch,p));
   if(extra.some(p=>!p.startsWith(financial.ROOT+'/'))||Object.keys(projected).length>256)throw conflict();
   await pool(extra,capture,16);
   if(expected.size>320||Buffer.byteLength(JSON.stringify(projected))>MAX_BYTES)throw conflict();
   const opId='oc4_'+digest([identity.uid,intent.orderKey,operationId]);
   const hash=digest({operationId,patch:projected,preconditions:Object.fromEntries(expected)});
   const receiptPath='sv_labor_receipts/'+opId;
   const user=verifiedOperator===true;
   const profile=expected.get('sv_chat_roles/'+identity.uid);
   const revision=expected.get('sv_permisos/'+profile?.rol)?.indiceRevision;
   if(user&&(!inventoryLeaves||conditionalTrial!==undefined||profile?.activo!==true||
      identity.claims.uid!==identity.uid||!Number.isSafeInteger(revision)||revision<0))throw conflict();
   const lease={opId,fence:randomUUID(),actorUid:user?identity.uid:'sv-labor-service',mode:user?'user':'server',digest:hash,expiresAt:now()+TTL};
   const actor={uid:lease.actorUid,mode:lease.mode,operation:'oc-receipt-standalone-v4',opId,...writer};
   if(user)Object.assign(actor,{claims:identity.claims,role:profile.rol,permissionRevision:revision});
   let acquired=false,submitted=false,done=false;
   const live=()=>{if(now()+RESERVE>=lease.expiresAt)throw conflict();};
   const ack={committed:true,operationId};
   try{
    await store.acquire(lease,writer);acquired=true;live();
    if((await store.read(receiptPath))!==null)throw unknown();
    const snapshot=new Map(),verified=new Map();
    const planned=new Set(paths);
    await pool([...expected.keys()],async p=>{
     const value=await readOld(p);
     if(value===undefined||!same(value,expected.get(p)))throw conflict();
     verified.set(p,value);
     if(planned.has(p))snapshot.set(p,value);
    },16);
    live();
    const readFresh=async p=>{
     if(!snapshot.has(p))throw conflict();
     return structuredClone(snapshot.get(p));
    };
    const checked=async p=>{
     if(!verified.has(p))throw conflict();
     return structuredClone(verified.get(p));
    };
    const recompute=async patch=>{
     const result=await project(patch,checked,async p=>(await checked(p))!==null);
     if(!same(result,projected))throw conflict();
     return result;
    };
    if(conditionalTrial!==undefined){
     const Consumer=require('./purchase-receipt-internal-consumer-v4');
     const Frame=require('./oc-joint-frame-v4');
     let expectedReceipt;
     const resolve=async()=>{
      if(!submitted)return null;
      const saved=await store.read(receiptPath);
      return same(saved,expectedReceipt)?saved.result:null;
     };
     const commit=async request=>{
      if(submitted||request.kind!==(annul?'annul':'receipt')||request.orderKey!==intent.orderKey||
         request.actorUid!==identity.uid||request.cutId!==body.cutId||request.operationId!==operationId)throw conflict();
      const recomputed={operationId,patch:request.patch,preconditions:request.preconditions,actor:{uid:identity.uid}};
      if(!same(recomputed,annul?{...plan,actor:{uid:identity.uid}}:plan))throw conflict();
      const extended={...plan,actor:{uid:identity.uid},patch:projected,preconditions:Object.fromEntries(expected)};
      const final={...recomputed,patch:await recompute(recomputed.patch),preconditions:Object.fromEntries(verified)};
      const frame=Frame.prepare({plan:extended,recomputed:final,snapshot:verified,lease,now:now()});
      expectedReceipt=frame.writes[receiptPath];
      Object.assign(expectedReceipt.result,{actorUid:identity.uid,cutId:body.cutId,fingerprint:request.fingerprint});
      live();submitted=true;
      await conditionalTrial(Frame.decision(frame));
      return resolve();
     };
     const consumer=Consumer.create({readFresh,authenticatedActor:async()=>identity,Adapter,Projection,Joint:binding,
      now:annul?()=>stamp:now,conditionalDriver:{commit,resolve}});
     const result=await (annul?consumer.annul:consumer.confirm)(intent);
     if(!submitted||!(annul?result.status==='committed':result.committed)||result.operationId!==operationId)throw unknown();
     done=true;return ack;
    }
    const repeat=(annul?Joint.cancellation:Joint.create)({readFresh,Adapter,Projection,Joint:binding,now:annul?()=>stamp:now,authenticatedActor:async()=>identity,
     atomicCommit:async next=>{
      if(submitted||!same(next,plan))throw conflict();
      const receipt={fence:lease.fence,digest:hash,actorUid:lease.actorUid,result:ack,confirmedAt:now()};
      const full={...await recompute(next.patch),[receiptPath]:receipt,sv_labor_guard:null};
      const patch=inventoryLeaves===true?inventoryFields(full,verified,indexedLeaves):full;
      const Shape=require('./purchase-exterior-source-shape-authority');
      actor.purchaseSourceShapeProof=Shape.prepare(Shape.entries(plan.patch),patch,lease);
      if(authorizeFrame){
       live();
       const accessVersion=identity.claims.svAccessVersion??null;
       const frame={schema:1,purpose:annul?'annul':'receipt',actorUid:identity.uid,role:profile.rol,
        permissionRevision:revision,accessVersion,operationId,orderKey:intent.orderKey,cutId:body.cutId,
        lease,preconditions:{...Object.fromEntries(verified),[receiptPath]:null,sv_labor_guard:lease},patch:JSON.parse(JSON.stringify(patch))};
       const frameHash=digest(frame);
       const proof=await authorizeFrame(structuredClone({...frame,frameHash}));
       if(proof?.frameHash!==frameHash||proof.approved!==true)throw conflict();
       live();
       const claims=await businessAuth.verifyIdToken(credential);
       if(!same(claims,identity.claims))throw conflict();
       await pool(Object.keys(frame.preconditions),async path=>{
        const value=path===receiptPath||path==='sv_labor_guard'?await store.read(path):await readOld(path);
        if(value===undefined||!same(value,frame.preconditions[path]))throw conflict();
       },16);
       if(digest(frame)!==frameHash)throw conflict();
      }
      live();submitted=true;
      await store.commit(patch,lease,actor);
      done=true;
      return ack;
     }});
    const result=await repeat(intent);
    if(!done||!(annul?result.status==='committed':result.committed))throw unknown();
    return ack;
   }catch(e){
    if(submitted){
     const saved=await store.read(receiptPath).catch(()=>null);
     if(conditionalTrial===undefined&&saved?.digest===hash&&saved.actorUid===lease.actorUid&&saved.fence===lease.fence&&same(saved.result,ack)){
      done=true;return ack;
     }
     throw unknown();
    }
    if(!acquired||e?.code==='SV_OC_RECEIPT_UNCONFIRMED')throw unknown();
    throw conflict();
   }finally{
    if(acquired&&!done)await store.abort(lease).catch(()=>{});
   }
  }
  const serve=Transport.create({businessAuth:auth,databaseURL,Adapter,Projection,Joint:binding,now:annul?()=>stamp:now,atomicCommit,
   readFresh:p=>store.read(p)});
  return serve(req,pathname,body);
 };
}
module.exports={createLocalTrial};
