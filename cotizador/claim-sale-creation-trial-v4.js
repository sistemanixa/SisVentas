'use strict';
// Ensayo local de alta directa. La autoridad y el almacenamiento pertenecen al anfitrión.
const {digest,createLaborGuard}=require('./labor-guard');
const {moduleAllowed}=require('./commercial-ownership');
const {isDeepStrictEqual:same}=require('node:util');
const key=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v);
const positive=v=>Number.isSafeInteger(v)&&v>0;
const hash=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
const root='sv_claim_sale_creation/v1/bySale/';
const check=v=>{if(!v)throw Object.assign(Error('Alta de reclamo no verificada.'),{code:'SV_CLAIM_SALE_CREATE_REVIEW'});};
const matches=(obj,fields,value)=>fields.every(k=>!Object.hasOwn(obj,k)||obj[k]===value);
function canonicalClaim(claim,claimKey){
 if(!claim||!matches(claim,['fbKey','reclamoKey','reclamoFbKey','reclamoFBKey'],claimKey))return null;
 const id=Object.hasOwn(claim,'id')?claim.id:Object.hasOwn(claim,'numero')?claim.numero:claimKey;
 return key(id)&&matches(claim,['numero','reclamoId'],id)?id:null;
}
function linked({sale,claim,saleKey,claimKey}){
 return sale&&claim&&sale.origen==='reclamo'&&![sale,claim].some(r=>r._svListSummary||r._svPagedSummary||r._svPageRow)&&
  !sale.eliminado&&!claim.eliminado&&key(sale.id)&&canonicalClaim(claim,claimKey)&&
  matches(sale,['fbKey'],saleKey)&&matches(claim,['fbKey'],claimKey)&&
  sale.reclamoKey===claimKey&&sale.reclamoFbKey===claimKey&&sale.reclamoId===canonicalClaim(claim,claimKey)&&
  matches(sale,['reclamoFBKey'],claimKey)&&claim.ventaKey===saleKey&&claim.ventaFbKey===saleKey&&
  claim.ventaId===sale.id&&matches(claim,['ventaFBKey','ventaGeneradaFbKey'],saleKey)&&
  matches(claim,['venta'],sale.id)&&key(claim.clienteFbKey)&&sale.clienteFbKey===claim.clienteFbKey&&
  !['conversionId','presupuestoFbKey','ventaConversionId'].some(k=>Object.hasOwn(sale,k)||Object.hasOwn(claim,k));
}
// readPoint pertenece al mismo corte autorizado que venta y reclamo. No convertir errores en ausencia.
async function verifyCreation({saleKey,claimKey,sale,claim,context,readPoint}){
 if(!key(saleKey)||!key(claimKey)||!linked({saleKey,claimKey,sale,claim}))return null;
 const id=sale._svClaimSaleCreationId;
 if(!key(id)||id.length<8||!key(context?.base))return null;
 const [event,receipt]=await Promise.all([readPoint(root+saleKey),readPoint('sv_labor_receipts/'+id)]);
 if(!event||!receipt||!key(receipt.actorUid)||!key(receipt.fence)||!positive(receipt.confirmedAt))return null;
 const proof={kind:'sale-created',actorUid:receipt.actorUid,saleKey,saleId:sale.id,claimKey,claimId:sale.reclamoId};
 if(!hash(event.requestHash)||!hash(event.originalHash)||event.schema!==1||event.operationId!==id||
  event.base!==context.base||event.clientKey!==claim.clienteFbKey||!same(proof,event.creation)||
  receipt.digest!==event.requestHash||!same(receipt.result,{ok:true,committed:true,operationId:id,
   kind:'claim-sale-create-v1',saleKey,creationHash:digest(event)}))return null;
 return proof;
}
function openTrial({kind,store,authorize,current,prepareSale}){
 check(kind==='v4-fictional'&&typeof store.commitIfCurrent==='function'&&
  [authorize,current,prepareSale].every(fn=>typeof fn==='function'));
 const readPoint=p=>store.read(p);
 async function authority(s){
  const auth=await authorize();
  check(same(current(),s)&&key(s.uid)&&s.uid===auth.uid&&auth.claims.uid===s.uid&&
   auth.claims.passwordAccessVersion===s.access&&!auth.claims.svPasswordChangeRequired&&
   key(s.base)&&key(s.session)&&key(s.role)&&positive(s.access)&&positive(s.revision)&&
   !s.impersonating&&!s.viewing&&s.active===true&&s.claimWriteAuthorized===true);
  return auth;
 }
 function rights(s,profile,reset,p){
  check(profile?.activo===true&&profile.rol===s.role&&reset?.version===s.access&&reset.required===false);
  check(p?.indiceRevision===s.revision&&p.acciones?.ventas?.crear===true);
  for(const m of ['venta','soporte'])check(moduleAllowed(s.role,m,{[s.role]:p})&&p.bloqueados?.[m]!==true);
 }
 async function execute(input,recovery){
  const cmd=structuredClone(input);
  check(Object.keys(cmd).sort().join(',')==='claimHash,claimKey,draft,id,saleKey');
  const {id,claimKey,saleKey,claimHash,draft}=cmd;
  check(key(id)&&id.length>=8&&key(claimKey)&&key(saleKey)&&hash(claimHash)&&key(draft.id));
  check(Object.keys(draft).every(k=>['id','fecha','items','conIva'].includes(k))&&Array.isArray(draft.items)&&draft.items.length>0);
  check(draft.items.every(row=>row&&Object.keys(row).every(k=>['cod','desc','qty','punit','disc','sub'].includes(k))&&
   key(row.cod)&&Number.isFinite(row.qty)&&row.qty>0&&Number.isFinite(row.punit)&&row.punit>=0));
  const s=structuredClone(current()),auth=await authority(s);
  const paths=['sv_chat_roles/'+s.uid,'sv_access_resets/'+s.uid,'sv_permisos/'+s.role,
   'sisventas/reclamos/'+claimKey,'sisventas/ventas/'+saleKey,root+saleKey,'sv_labor_receipts/'+id];
  const read=fn=>Promise.all(paths.map(p=>fn(p)));
  const initial=structuredClone(await read(readPoint));
  rights(s,...initial);
  const requestHash=digest({kind:'claim-sale-create-v1',base:s.base,uid:auth.uid,cmd});
  const original=initial[3];
  if(initial[6]||recovery){
   check(initial[6]?.digest===requestHash&&initial[6].actorUid===s.uid);
   const proof=await verifyCreation({saleKey,claimKey,sale:initial[4],claim:original,context:s,readPoint});
   check(proof?.actorUid===s.uid&&initial[4]._svClaimSaleCreationId===id);
   await authority(s);check(same(initial,await read(readPoint))&&same(current(),s));
   return structuredClone(initial[6].result);
  }
  check(original&&original.estado==='nuevo'&&digest(original)===claimHash&&canonicalClaim(original,claimKey)&&key(original.clienteFbKey)&&
   !original._svListSummary&&!original._svPagedSummary&&!original.eliminado&&matches(original,['fbKey'],claimKey));
  check(['ventaKey','ventaFbKey','ventaId','venta','ventaFBKey','ventaGeneradaFbKey','otKey','otId','otFbKey'].every(k=>!Object.hasOwn(original,k)));
  check(initial.slice(4).every(x=>x===null));
  const sale=structuredClone(await prepareSale(structuredClone(draft)));
  if(Array.isArray(sale.pagos)&&sale.pagos.length===0)delete sale.pagos;
  check(sale.id===draft.id&&!sale.fbKey&&!sale.pagos&&sale.totalPagado===0&&!sale.comisionesGeneradas&&
   matches(sale,['creadorOriginalUid','creadoPorUid','creadaPorUid','responsableUid'],auth.uid));
  Object.assign(sale,{origen:'reclamo',reclamoKey:claimKey,reclamoFbKey:claimKey,reclamoId:canonicalClaim(original,claimKey),
   clienteFbKey:original.clienteFbKey,creadorOriginalUid:auth.uid,responsableUid:auth.uid,_svClaimSaleCreationId:id});
  const links={ventaFbKey:saleKey,ventaKey:saleKey,ventaId:sale.id};
  check(linked({claim:{...original,...links},sale,claimKey,saleKey}));
  const creation={kind:'sale-created',actorUid:auth.uid,saleKey,saleId:sale.id,claimKey,claimId:sale.reclamoId};
  const event={schema:1,operationId:id,base:s.base,clientKey:sale.clienteFbKey,requestHash,originalHash:digest(sale),creation};
  const result={ok:true,committed:true,operationId:id,kind:'claim-sale-create-v1',saleKey,creationHash:digest(event)};
  // El almacén debe cotejar el corte dentro de su decisión indivisible, sin ceder entre cotejo y aplicación.
  const guarded={...store,commit:(patch,lease,actor)=>store.commitIfCurrent(patch,lease,actor,readNow=>{
   check(same(current(),s)&&same(initial,paths.map(p=>readNow(p))));
   check(digest(patch[paths[4]])===event.originalHash&&same(patch[paths[5]],event)&&same(patch[paths[6]]?.result,result));
   const receipt=patch[paths[6]];
   check(receipt.actorUid===auth.uid&&receipt.digest===requestHash&&receipt.fence===lease.fence);
   for(const [k,v] of Object.entries(links))check(patch[paths[3]+'/'+k]===v);
  })};
  const guard=createLaborGuard({store:guarded,commercialPages:true,clientAccounts:true,clientHistory:true,
   saleFinancialDependencies:true,saleDeleteRelations:true,operationalSummaries:true});
  const saved=await guard.run({...auth,mode:'user',role:s.role,operation:'claim-sale-create-v1',opId:id,transportDigest:requestHash},async scope=>{
   check(same(initial,await read(scope.get)));
   const patch={[paths[4]]:sale,[paths[5]]:event};
   for(const [k,v] of Object.entries(links))patch[paths[3]+'/'+k]=v;
   await scope.update(patch);
   scope.beforeCommit(async({readFresh})=>{
    await authority(s);check(same(initial,await read(readFresh))&&same(current(),s));
   });
   return result;
  });
  check(same(saved,result)&&same(current(),s));
  return saved;
 }
 return Object.freeze({create:cmd=>execute(cmd,false),recover:cmd=>execute(cmd,true)});
}
module.exports={openTrial,verifyCreation};
