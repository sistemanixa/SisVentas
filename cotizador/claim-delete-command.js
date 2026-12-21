'use strict';
const {pool}=require('./payment-snapshot');
const ClaimPolicy=require('./claim-delete-policy');
const {digest}=require('./labor-guard'),Fence=require('./sale-delete-fence'),Links=require('./claim-delete-links'),Activity=require('./sale-delete-activity'),Documentary=require('./claim-child-documentary-removal');
const fail=(message,statusCode=409)=>Object.assign(Error(message),{statusCode,code:'SV_CLAIM_DELETE_BLOCKED'});
function create({guard,store,verifyActor,enabled=false,now=Date.now}){
 if(typeof verifyActor!=='function')throw TypeError('Falta verificar la identidad del administrador.');
 async function access(read,actor,action){await verifyActor(actor);if(!actor?.uid||actor.claims?.uid!==actor.uid||actor.viewing||actor.realUid&&actor.realUid!==actor.uid||actor.claims.svPasswordChangeRequired)throw fail('Volvé a tu cuenta administrativa.',403);
  const profile=await read('sv_chat_roles/'+actor.uid );
  if(!['admin','administrativo'].includes(profile?.rol))throw fail('Sin permiso de Reclamos.',403);
  const permissions=await read('sv_permisos/'+profile.rol),reset=await read('sv_access_resets/'+actor.uid);
  if(action){
   ClaimPolicy.requireSupportAction(profile,permissions,action);
   if(reset?.required===true||reset?.version!=null&&reset.version!==actor.claims.svAccessVersion)throw fail('Volvé a iniciar sesión.',403);
   return {profile,permissions};
  }
  if(profile?.activo!==true||profile.rol!=='admin'||permissions?.indiceVersion!==2||permissions.indiceModulos?.soporte!==true||permissions.indiceModulos?.venta!==true||permissions.acciones?.soporte?.eliminar===false||permissions.acciones?.ventas?.eliminar===false||['soporte','venta'].some(d=>Object.values(permissions.bloqueados||{}).includes(d))||reset?.required===true||reset?.version!=null&&reset.version!==actor.claims.svAccessVersion)throw fail('Se requiere administrador con permiso para eliminar reclamos y ventas.',403);
  return{profile,permissions};
 }
 async function execute(actor,body){if(!enabled)throw fail('La eliminación coordinada de reclamos todavía no está habilitada.',503);Fence.assertReady(guard,store);
  if(!body||Object.keys(body).some(k=>!['id','reclamoKey','expectedHash','mode','targetKey','targetHash'].includes(k))||!/^[A-Za-z0-9_-]{8,160}$/.test(body.id||'')||!/^[a-f0-9]{64}$/.test(body.expectedHash||'')||typeof body.reclamoKey!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(body.reclamoKey)||['__proto__','constructor','prototype'].includes(body.reclamoKey))throw fail('Solicitud de eliminación inválida.');
  const keep=body.mode==='close-keep-ot', closeUnresolved=keep||body.mode==='close-unresolved';
  const action=keep?'resolver':body.mode==='delete-support'?'eliminar':null;
  const detachedKind=body.mode==='detach-ot'?'ot':body.mode==='detach-sale'?'sale':null;
  if(Object.hasOwn(body,'mode')&&!action&&!closeUnresolved&&!detachedKind)throw fail('Modo de eliminación inválido.',400);
  if(detachedKind ? typeof body.targetKey!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(body.targetKey)||['__proto__','constructor','prototype'].includes(body.targetKey)||!/^[a-f0-9]{64}$/.test(body.targetHash||'') : Object.hasOwn(body,'targetKey')||Object.hasOwn(body,'targetHash'))throw fail('Falta verificar el registro seleccionado.',400);
  const undoUnperformedDelivery=!action&&!closeUnresolved&&!detachedKind;
  const captured=await access(p=>store.read(p),actor,action),receipt=await store.read('sv_labor_receipts/'+body.id);
  if(receipt){if(receipt.actorUid!==actor.uid||receipt.digest!==digest(body)||receipt.result?.reclamoKey!==body.reclamoKey)throw fail('El identificador corresponde a otra operación.');return structuredClone(receipt.result);}
  const rootClaim=await store.read('sisventas/reclamos/'+body.reclamoKey);
  if(!rootClaim)throw fail('El reclamo ya no está disponible.');
  const originalClaim=structuredClone(rootClaim);delete originalClaim.fbKey;
  if(digest(originalClaim)!==body.expectedHash)throw fail('El reclamo cambió. Volvé a abrirlo antes de eliminar.');
  const hints=ClaimPolicy.readClaimDeleteTargets(rootClaim);
  // A declared technical sale only chooses the operation's input. All inverse
  // discovery and bilateral identity checks still run under the lease twice.
  const outside=hints.saleKey?{saleKey:hints.saleKey}:await Links.resolve({read:p=>store.read(p),query:(...args)=>store.query(...args),claimKey:body.reclamoKey,expectedHash:body.expectedHash}),timestamp=now();
  const saleCommand=require('./sale-delete-command').createSaleDeleteCommand({guard,store,enabled:true,now,verifyActor});
  const input={...body,...(outside.saleKey?{ventaKey:outside.saleKey,...(undoUnperformedDelivery?{undoUnperformedDelivery:true}:{})}:{})};
  const claimChildDocumentary=detachedKind?Documentary.issue({uid:actor.uid,body,at:timestamp}):null;
  return guard.run({uid:actor.uid,claims:actor.claims,mode:'user',role:captured.profile.rol,permissionRevision:captured.permissions.indiceRevision,permissionDigest:digest(captured.permissions),opId:body.id,transportDigest:digest(body),operation:'sale-delete',financialAction:action?'soporte.'+action:'ventas.eliminar',input,...(claimChildDocumentary?{claimChildDocumentary}:{})},async scope=>{
   async function plan(read,query){
    const readPort=read,queryPort=query,reads=new Map(),queries=new Map();
    read=async path=>{if(!reads.has(path))reads.set(path,Promise.resolve().then(()=>readPort(path)));return structuredClone(await reads.get(path));};
    query=async(path,field,value)=>{const key=JSON.stringify([path,field,value]);if(!queries.has(key))queries.set(key,Promise.resolve().then(()=>queryPort(path,field,value)));return structuredClone(await queries.get(key));};
    const current=await Links.resolve({read,query,claimKey:body.reclamoKey,expectedHash:body.expectedHash});ClaimPolicy.assertClaimCascade(current);if(current.saleKey!==outside.saleKey)throw fail('Los vínculos del reclamo cambiaron.');
    const selected=detachedKind==='ot'?current.orders[body.targetKey]:
      detachedKind==='sale'&&current.saleKey===body.targetKey?current.sale:null;
    if(detachedKind&&(!selected||digest(Object.fromEntries(Object.entries(selected).filter(([k])=>k!=='fbKey')))!==body.targetHash))throw fail('El registro seleccionado ya no coincide con el vínculo del reclamo.');
    let result={patch:{},snapshot:{}};
    if(detachedKind==='ot'){
     const Targeted=require('./sale-delete-targeted-evidence');
     if(!Targeted.isProvider(store.saleDeleteTargetedEvidence))throw fail('Falta verificar la cobertura de los vínculos de la OT.');
     const evidence=await store.saleDeleteTargetedEvidence({saleKey:current.saleKey,read});
     const ids=new Set([body.targetKey,selected.id,selected.numero,selected.otId].filter(Boolean).map(String));
     const otFields=['otKey','otFbKey','otId','otNumero','ordenTrabajoId','ordenTrabajoKey','ordenTrabajoFbKey'];
     const linked=row=>row&&otFields.some(field=>row[field]!=null&&ids.has(String(row[field])));
     for(const domain of Activity.domains)for(const [id,row] of Object.entries(evidence.collections[domain]||{})){
      if(linked(row)&&!(domain==='agenda'&&Object.hasOwn(current.agenda,id)))throw fail('La OT conserva otros registros operativos vinculados.');
     }
     if([current.claim,current.sale].some(row=>['otKey','otFbKey','otId','otNumero','ordenTrabajoId','ordenTrabajoKey','ordenTrabajoFbKey','ot'].some(field=>row[field]&& !ids.has(String(row[field])))))throw fail('La venta o el reclamo apuntan a otra OT.');
     Activity.assertNoPhysicalOT(selected,{allowDocumentary:true});
     result.snapshot=evidence.snapshot;
    }else if(current.saleKey)result=await saleCommand.prepareCascade(read,query,current.saleKey,{...actor,name:captured.profile.nombre||''},timestamp,digest(Object.fromEntries(Object.entries(current.sale).filter(([k])=>k!=='fbKey'))),body.id,captured.permissions,undoUnperformedDelivery,body.reclamoKey,detachedKind==='sale'||keep,false,action);
    const patch={...result.patch,['sisventas/reclamos/'+body.reclamoKey]:null};
    if(!action&&Object.keys(current.orders).length&&(captured.permissions.indiceModulos?.ordentrabajo!==true||captured.permissions.acciones?.ot?.eliminar===false||Object.values(captured.permissions.bloqueados||{}).includes('ordentrabajo')))throw fail('La cascada requiere permiso para eliminar OT.',403);
    for(const [key,ot]of Object.entries(current.orders)){const path='sisventas/ordenes_trabajo/'+key;if(!Object.hasOwn(patch,path)){Activity.assertNoPhysicalOT(ot,{allowDocumentary:!!detachedKind||keep});patch[path]=null;}}
    for(const key of Object.keys(current.agenda))patch['sisventas/agenda/'+key]=null;
    for(const [domain,expected] of [['ordenes_trabajo',current.orders],['agenda',current.agenda]]){
     const removed=Object.entries(patch).filter(([path,value])=>path.startsWith('sisventas/'+domain+'/')&&value===null).map(([path])=>path.split('/')[2]).sort();
     if(digest(removed)!==digest(Object.keys(expected).sort()))throw fail('La venta conserva otros registros que no pertenecen al reclamo. Revisá sus vínculos.');
    }
    const visiblePaths=new Set(['sisventas/reclamos/'+body.reclamoKey,...Object.keys(patch).filter(p=>/^sisventas\/(ventas|ordenes_trabajo)\//.test(p))]);
    if(detachedKind==='ot')visiblePaths.add('sisventas/ventas/'+current.saleKey);
    await pool([...visiblePaths],async path=>{
     if(digest(await store.readAsUser(path,actor))!==digest(await read(path)))throw fail('No se pudo comprobar el acceso a un original de la cascada.',403);
    },3);
    if(detachedKind==='sale'&&Object.keys(patch).some(path=>!/^sisventas\/(reclamos|ventas|ordenes_trabajo|agenda)\//.test(path)))throw fail('La venta conserva movimientos o documentos vinculados. No se eliminó ningún registro.');
    const checklists={};if(detachedKind)for(const id of Object.keys(current.orders)){checklists[id]=await read('sv_ot_checklists/'+id);require('./ot-checklist-model').validate(checklists[id]);}
    const audit={uid:actor.uid,name:captured.profile.nombre||captured.profile.login,at:timestamp,...(detachedKind?{evidenciaOTRetirada:Documentary.evidence(current.orders,checklists)}:{})};
    if(action==='eliminar')ClaimPolicy.checkClaimOnlyScope(current,patch);
    const finalPatch=keep ? ClaimPolicy.planUnresolvedKeepingOT(current,patch,{...audit,...captured}) : closeUnresolved ? ClaimPolicy.preserveUnresolvedClaim(current,patch,audit)
      : detachedKind ? {...patch,...ClaimPolicy.detachClaimChild(current,detachedKind,audit)} : patch;
    if(detachedKind&&Object.keys(current.orders).length)Documentary.bind(claimChildDocumentary,{orders:current.orders,checklists,claimAfter:finalPatch['sisventas/reclamos/'+body.reclamoKey],patch:finalPatch});
    return{patch:finalPatch,snapshot:{root:current,linked:result.snapshot,...(detachedKind?{checklists}:{})}};
   }
   if(digest(await access(scope.get,actor,action))!==digest(captured))throw fail('Los permisos cambiaron.');
   const initial=await plan(scope.get,scope.query);scope.beforeCommit(async({readFresh,queryFresh})=>{if(digest(await access(readFresh,actor,action))!==digest(captured))throw fail('Los permisos cambiaron.');if(digest(await plan(readFresh,queryFresh))!==digest(initial))throw fail('El reclamo o sus vínculos cambiaron.');if(digest(await access(readFresh,actor,action))!==digest(captured))throw fail('Los permisos cambiaron antes de confirmar.');});await scope.update(initial.patch);
   return{ok:true,committed:true,reclamoKey:body.reclamoKey,ventaKey:outside.saleKey,...(closeUnresolved?{closedUnresolved:true}:{}),...(detachedKind?{detachedKind,targetKey:body.targetKey,...(Object.keys(initial.snapshot.root.orders).length?{evidenciaOTRetirada:Documentary.evidence(initial.snapshot.root.orders,initial.snapshot.checklists)}:{})}:{})};
  });
 }
 return{execute};
}
module.exports={create};
