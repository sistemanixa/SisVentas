'use strict';
const {parts}=require('./labor-guard');
const FinancialProtocol=require('./sale-financial-dependencies-protocol');
const AccountsProtocol=require('./client-account-writer-protocol');
const fail=(statusCode,message,code)=>Object.assign(Error(message),{statusCode,code});
function createLaborRtdbStore({databaseURL,accessToken,fetchImpl=fetch,otStockWireLab=false,now=Date.now,requestMs=20000,verifyOTDeliveryFence,demoFrame}){
 const demo=demoFrame===undefined?null:require('./labor-demo-frame').gate(databaseURL,fetchImpl,demoFrame);
 // Explicit constructor-only experiment. Never infer admission from hostname or claims.
 const wireTrial=otStockWireLab===true&&databaseURL==='http://127.0.0.1:9064/?ns=demo-ot-lifecycle';
 const base=new URL(databaseURL);if(base.protocol!=='https:'&&!(base.protocol==='http:'&&['127.0.0.1','localhost'].includes(base.hostname)))throw Error('Destino de datos inválido');
 const local=['127.0.0.1','localhost'].includes(base.hostname),namespace=local?base.searchParams.get('ns'):null;
 if(base.search&&(!local||[...base.searchParams.keys()].some(key=>key!=='ns')))throw Error('Configuración de datos inválida');
 const root=new URL(base);root.search='';root.pathname=root.pathname.replace(/\/?$/,'/');
 function target(path){const result=new URL(path,root);if(namespace)result.searchParams.set('ns',namespace);return result;}
 function url(path,override,query){const result=target(parts(path).map(encodeURIComponent).join('/')+'.json');if(override!==undefined)result.searchParams.set('auth_variable_override',JSON.stringify(override));if(query)for(const [key,value]of Object.entries(query))result.searchParams.set(key,JSON.stringify(value));return result;}
 async function request(method,path,body,{override,headers={},query}={}){
  const token=await accessToken();const response=await fetchImpl(url(path,override,query),{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',...headers},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(requestMs)});
  if(!response.ok){await response.body?.cancel();throw fail(response.status===401||response.status===403?403:response.status===412?409:503,'No se pudo confirmar el acceso o el guardado',response.status===412?'SV_CAS_CONFLICT':undefined);}
  return response;
 }
 const sanitizedClaims=claims=>{const clean={...(claims||{})};delete clean.svLaborWriterSchema;delete clean.svSaleDeleteRelationsWriterVersion;for(const key of Object.keys(clean))if(key.startsWith("svSaleDeleteReversal")||key.startsWith("svOTInstalledProduct")||key.startsWith("svPurchaseProjection")||key.startsWith("svPurchaseCommercial"))delete clean[key];return clean;};
 const service=(mode,lease,actor)=>({uid:actor?.mode==='user'?actor.uid:'sv-labor-service',token:{...(actor?.mode==='user'?sanitizedClaims(actor.claims):{}),svLaborService:true,...(actor?.saleDeleteRelationsWriterVersion===1||actor?.saleFinancialWriterVersion===1||actor?.clientAccountsWriterVersion===1||actor?.clientHistoryWriterVersion===1?{svLaborWriterSchema:2}:{}),...FinancialProtocol.reservedClaims(actor?.saleFinancialWriterVersion),...AccountsProtocol.reservedClaims(actor?.clientAccountsWriterVersion),svClientHistoryWriterVersion:actor?.clientHistoryWriterVersion===1?1:0,svPaymentIndexVersion:1,svSaleDeleteRelationsWriterVersion:actor?.saleDeleteRelationsWriterVersion===1?1:0,...(actor?.mode==='server'&&actor.operation==='purchase-relations-project'&&typeof actor.purchaseProjectionOperationId==='string'&&lease.opId==='purchase_projection_'+actor.purchaseProjectionOperationId?{svPurchaseProjectionOperationId:actor.purchaseProjectionOperationId}:{}),...(actor?.mode==='user'&&actor.operation==='sale-delete'&&['soporte.resolver','soporte.eliminar'].includes(actor.financialAction)?{svSupportClaim:actor.input.reclamoKey}:{}),svFinancialAction:actor?.mode==='user'?actor.financialAction||'':'',svFinancialActorRole:actor?.mode==='user'&&actor.financialAction?actor.role||'':'',svFinancialPermissionRevision:actor?.mode==='user'&&actor.financialAction?actor.permissionRevision??null:null,mode,fence:lease.fence,opId:lease.opId,digest:lease.digest,actorUid:lease.actorUid,...(actor?.mode==='command'?{actorAccessVersion:actor.claims?.svAccessVersion||'',actorPasswordChangeRequired:actor.claims?.svPasswordChangeRequired===true,actorRole:actor.role||'',actorPermissionRevision:actor.permissionRevision??null}:{})}});
 async function read(path){const r=await request('GET',path);return r.json();}
 async function readQuery(path,query){
  if(!query||!['$key','uid'].includes(query.orderBy)||!Number.isInteger(query.limitToFirst)||query.limitToFirst<1||query.limitToFirst>50||Object.keys(query).some(k=>!['orderBy','limitToFirst','equalTo','startAt'].includes(k)))throw fail(400,'Consulta de lectura inválida');
  if(query.orderBy==='uid'&&(query.limitToFirst>2||typeof query.equalTo!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(query.equalTo)||Object.hasOwn(query,'startAt'))||query.orderBy==='$key'&&(Object.hasOwn(query,'equalTo')||Object.hasOwn(query,'startAt')&&(typeof query.startAt!=='string'||query.startAt.length>769)))throw fail(400,'Límite de lectura inválido');
  const r=await request('GET',path,undefined,{query});return r.json();
 }
 async function acquire(lease,writer={}){
  // La exclusión la aplican las reglas en un PUT pequeño; no hay lectura raíz.
  let response;try{response=await request('PUT','sv_labor_guard',lease,{override:service('acquire',lease,{clientAccountsWriterVersion:writer.clientAccountsWriterVersion===1?1:0,clientHistoryWriterVersion:writer.clientHistoryWriterVersion===1?1:0,saleFinancialWriterVersion:writer.saleFinancialWriterVersion===1?1:0})});}catch(error){if(error.statusCode===403){const current=await read('sv_labor_guard');if(current?.expiresAt>now())throw fail(423,'Hay otro guardado en curso. Reintentá en unos segundos.','SV_LABOR_BUSY');}throw error;}await response.body?.cancel();
 }
 async function commit(patch,lease,actor,backup,session,frame){
  if(demo&&actor?.compoundOTDeleteStockVersion===1)throw fail(409,'Fuera del ensayo.');
  if(actor?.commercialContext===true){
   const checked=await Promise.allSettled([read('sv_chat_roles/'+actor.uid),read('sv_permisos/'+actor.role)]),failed=checked.find(result=>result.status==='rejected');if(failed)throw failed.reason;
   require('./commercial-ownership').validateCommercialActor(actor,checked[0].value,checked[1].value);
  }
  if(actor?.otLifecycle)require('./ot-lifecycle-policy').validate(actor,await read('sv_chat_roles/'+actor.uid),await read('sv_permisos/'+actor.role));
  if(actor?.otLifecycle?.kind==='delivery'){const proof=await verifyOTDeliveryFence?.({read});if(proof?.schema!==1||proof.verified!==true||proof.canonicalOT!==true||proof.inventory!==true||!/^[a-f0-9]{64}$/.test(proof.rulesDigest||''))throw fail(503,'Fence de entrega no verificado.','SV_OT_DELIVERY_NOT_READY');}
  require('./office-stock-policy').validate(actor,lease,patch);
  const override=service('commit',lease,actor);Object.assign(override.token,require('./commission-write-proof').claims(actor,lease));if(actor?.officeStock||actor.operation==='office-stock-adjustment'||Object.keys(actor?.claims||{}).some(k=>k.startsWith('svOfficeStock'))){const stockToken=require('./office-stock-policy').token(actor,lease);Object.assign(override.token,stockToken,stockToken.svOfficeStockVersion===1?{svLaborWriterSchema:2}:{});}if(actor?.otLifecycle||Object.keys(actor?.claims||{}).some(k=>k.startsWith('svOTLifecycle')))Object.assign(override.token,require('./ot-lifecycle-policy').token(actor,lease));
  Object.assign(override.token,require('./ot-delete-operational-contract').reservedClaims(actor?.claims));
  const compoundStock=actor?.compoundOTDeleteStockVersion===1;
  const stockRuntime=api.otDeleteStockRuntime;
  if(compoundStock||Object.keys(actor?.claims||{}).some(k=>k.startsWith('svOTDeleteStock')))Object.assign(override.token,require('./ot-delete-stock-commit-protocol').reservedClaims(actor?.claims));
  if(compoundStock){if(!stockRuntime?.configured||actor.otDeleteStockCommitProof)throw fail(403,'La reversión OT no está preparada.');
   const receipt=patch['sv_labor_receipts/'+lease.opId],products=[...new Set(Object.keys(patch).filter(p=>p.startsWith('sisventas/inventario_operativo/')).map(p=>p.split('/')[2]))].sort();
   if(!receipt||products.length>64||Object.hasOwn(receipt,'otDeleteStockProductCount')||Object.hasOwn(receipt,'otDeleteStockProducts'))throw fail(403,'El cierre de stock requiere revisión.');
   receipt.otDeleteStockProductCount=products.length;if(products.length)receipt.otDeleteStockProducts=products.map((key,slot)=>({key,slot}));
   patch=await require('./ot-delete-stock-wire').normalize({patch,readFresh:read,operationId:lease.opId,otKey:actor.input.otKey});actor.otDeleteStockCommitProof=await stockRuntime.protocol.prepare({actor,lease,patch,readFresh:read,existsFresh:api.exists,runtime:stockRuntime.runtime()});}
  if(actor?.otDeleteOperationalProof){if(!api.otDeleteOperationalReadiness?.configured)throw fail(503,'La eliminación OT no está preparada.');const nativePatch=compoundStock?patch:await require('./sale-delete-target-commit').prepareOTPatch({patch,actor,lease,readFresh:read,existsFresh:api.exists});Object.assign(override.token,await api.otDeleteOperationalReadiness.commitClaims({patch:nativePatch,lease,actor,readFresh:read}),{svLaborWriterSchema:2});}
  const otPath=wireTrial&&actor?.operation==='ot-lifecycle'&&actor.otLifecycle?
   'sisventas/ordenes_trabajo/'+actor.otLifecycle.otKey:null;
  let otBefore;
  const protocolRead=async path=>{
   const value=await read(path);
   if(path===otPath)otBefore=value;
   return value;
  };
  const installedCorrection=require('./ot-installed-product-policy');
  if(actor.operation===installedCorrection.OPERATION){Object.assign(override.token,await installedCorrection.commitClaims({patch,lease,actor,read}));}
  else Object.assign(override.token,await require('./ot-delivery-commit-protocol').claims({patch,lease,actor,read:protocolRead,otDeleteStockProtocol:compoundStock?stockRuntime.protocol:null,query:async(path,field,value)=>{const response=await request('GET',path,undefined,{query:{orderBy:field,equalTo:value}});return response.json();}}));
  if(actor.operation==='purchase-commercial-project'||actor.purchaseCommercialProjectionProof)Object.assign(override.token,require('./purchase-commercial-projector').commitClaims(actor.purchaseCommercialProjectionProof,actor,lease,patch));
  Object.assign(override.token,require('./purchase-exterior-source-shape-authority').claims(actor.purchaseSourceShapeProof,actor,lease,patch));
  if(actor.operation==='purchase-commercial-approve'||actor.purchaseApprovalProof)Object.assign(override.token,require('./purchase-commercial-issuer').commitClaims(actor.purchaseApprovalProof,actor,lease,patch));
  if(compoundStock)Object.assign(override.token,await stockRuntime.protocol.claims(actor.otDeleteStockCommitProof,actor,lease,patch));
  if(compoundStock){require('./ot-delete-stock-transport').assertSDKBudget({patch,override,actorClaims:actor.claims});const sent=await stockRuntime.transport.commit({patch,override,lease,readReceipt:id=>read('sv_labor_receipts/'+id)});if(sent?.confirmed!==true)throw fail(503,'No se confirmó el envío SDK. Consultá el mismo intento.','SV_LABOR_COMMIT_UNCONFIRMED');return;}
  if(otPath&&otBefore)patch=require('./ot-stock-wire-v4').compact({patch,actor,lease,before:otBefore});
  const token=await accessToken(),destination=target('.json');destination.searchParams.set('auth_variable_override',JSON.stringify(override));destination.searchParams.set('print','silent');
  const send=demo?(url,init)=>demo.send({patch,lease,actor,override,read,backup,session,frame,url,init}):fetchImpl;
  const response=await send(destination,{method:'PATCH',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(patch),signal:AbortSignal.timeout(requestMs)});
  if(response.ok){await response.body?.cancel();return;}
  await response.body?.cancel();throw fail(response.status===401||response.status===403?409:503,'No se pudo confirmar la operación. Revisá su estado antes de reintentar.','SV_LABOR_COMMIT_UNCONFIRMED');
 }
 async function abort(lease){const r=await request('DELETE','sv_labor_guard',undefined,{override:service('abort',lease)});await r.body?.cancel();}
 const api={createSaleDeletePreparationReader:()=>require('./sale-delete-preparation-reader').create({databaseURL,accessToken,fetchImpl,requestMs}),createSaleDeleteSourceReader:()=>require('./sale-delete-source-reader').create({databaseURL,accessToken,fetchImpl,requestMs}),read,readQuery,acquire,commit,abort,verifyOTDeliveryFence:async()=>verifyOTDeliveryFence?.({read})??null,exists:async(path)=>{parts(path);const response=await request('GET',path,undefined,{query:{shallow:true}});return await response.json()!==null;},query:async(path,field,value)=>{const r=await request('GET',path,undefined,{query:{orderBy:field,equalTo:value}});return r.json();},queryFrom:async(path,field,value)=>{parts(field);if(typeof value!=='string')throw fail(400,'Límite de consulta inválido');const r=await request('GET',path,undefined,{query:{orderBy:field,startAt:value}});return r.json();},readAsUser:async(path,actor)=>{const r=await request('GET',path,undefined,{override:{uid:actor.uid,token:actor.claims||{}}});return r.json();}};
 if(demo?.backupPort)Object.assign(api,{commitWithBackup:commit,readBackup:id=>demo.backupPort.read(id)});
 return api;
}
module.exports={createLaborRtdbStore};
