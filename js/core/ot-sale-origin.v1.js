(function(root,factory){const create=factory();if(typeof module==='object'&&module.exports)module.exports={create};else root.SVOTSaleOrigin=create(root);})(typeof window==='object'?window:globalThis,function(){'use strict';return function create(r){
 const entries=new Map();let epoch=0;
 const key=v=>typeof v==='string'&&v.length>0&&!/[.#$\[\]\/\x00-\x1f]/.test(v);
 const signature=ot=>JSON.stringify([ot?.fbKey||ot?.id,ot?.ventaFbKey,ot?.ventaKey,ot?.ventaId,ot?.idVenta,ot?.venta,
  ot?.conversionId,ot?.presupuestoFbKey,ot?.pptoFbKey,ot?.presupuestoKey,ot?._svListRevision,ot?.stockFlowRevision,ot?.eliminado]);
 const present=v=>v!==undefined&&v!==null&&v!=='';
 function matches(ot,sale,saleKey){
  if(!sale||typeof sale!=='object'||Array.isArray(sale)||!key(saleKey))return false;
  if([sale.fbKey,ot.ventaFbKey,ot.ventaKey].some(v=>present(v)&&v!==saleKey))return false;
  if(present(ot.conversionId)&&ot.conversionId!==sale.conversionId)return false;
  const refs=row=>[row.presupuestoFbKey,row.pptoFbKey,row.presupuestoKey].filter(present);
  const source=refs(ot),target=refs(sale);
  if(source.length&&(!target.length||[...source,...target].some(v=>typeof v!=='string'||v!==source[0])))return false;
  const ids=[saleKey,sale.id,sale.numero,sale.ventaId,sale.idOriginal,sale.numeroOriginal,sale.ventaIdOriginal,sale.nro,sale.codigo].filter(present).map(String);
  return [ot.ventaId,ot.idVenta,ot.venta].filter(present).every(v=>ids.includes(String(v)));
 }
 function retire(id){
  const entry=entries.get(id);
  if(!entry)return;
  entries.delete(id);entry.signature=null;entry.record=null;entry.status='unrequested';entry.stop?.();
 }
 function refreshCart(){
  const modal=r.document?.getElementById?.('ot-selector-prod-modal');
  if(modal&&modal.style.display!=='none')r.otActualizarAccionesDestinoAdicional?.();
 }
 function repaint(ot){
  if(String(r.otActualId||'')!==String(ot.fbKey||ot.id))return;
  refreshCart();
  r.actualizarPanelIntegridadOT?.();
 }
 const materialScope=()=>r.currentRole==='administrativo'&&r.tienePermiso?.('ot.corregirMateriales')===true&&r.tienePermiso?.('ventas.editar')===true;
 const base=()=>r.fbDB?.app?.options?.databaseURL??r.fbApp?.options?.databaseURL;
 function capture(){const scope=materialScope(),url=base();const uid=r.currentUserUid,user=r.fbAuth?.currentUser,role=r.currentRole,revision=r.PERMISOS_ROLES?.[role]?.indiceRevision,db=r.fbDB,auth=r.fbAuth,session=r._svOperacionesSesionEpoch,at=epoch;return()=>scope===materialScope()&&url===base()&&auth===r.fbAuth&&session===r._svOperacionesSesionEpoch&&at===epoch&&allowed()&&r.navigator?.onLine!==false&&r.SVConnectionMonitor?.canSync?.()!==false&&user&&user.uid===uid&&r.fbAuth?.currentUser===user&&r.currentUserUid===uid&&r.currentRole===role&&r.PERMISOS_ROLES?.[role]?.indiceRevision===revision&&r.fbDB===db&&!r.document?.hidden&&!r._impersonacionOriginal;}
 function allowed(){return !r._impersonacionOriginal&&(!r.permisoModulo||r.permisoModulo('ordentrabajo')===true)&&!!r.svPuedeLeerDominio?.('ventas');}
 function state(ot){const id=signature(ot);if(entries.has(id)&&!entries.get(id).valid())retire(id);if(ot?.eliminado===true)return{status:'unrequested',record:null};if(!allowed())return{status:'restricted',record:null};if(r.navigator?.onLine===false||r.SVConnectionMonitor?.canSync?.()===false)return{status:'error',record:null,message:'Sin conexión para comprobar la venta de origen.'};const entry=entries.get(signature(ot));return entry?.valid()?entry:{status:allowed()?'unrequested':'restricted',record:null};}
 async function read(path,valid){if(r.navigator?.onLine===false||r.SVConnectionMonitor?.canSync?.()===false)throw Error('Sin conexión para comprobar el origen.');if(!valid())throw Object.assign(Error('La sesión cambió.'),{name:'AbortError'});const snap=await r.fbGet(r.fbRef(r.fbDB,path));if(!valid())throw Object.assign(Error('La sesión cambió.'),{name:'AbortError'});return snap.val();}
 function ensure(ot,fresh=false){if(ot?.eliminado===true){reset();return Promise.resolve(state(ot));}const id=signature(ot);
  for(const other of entries.keys())if(other!==id)retire(other);
  const old=state(ot);if(['ready','missing','ambiguous','restricted','error'].includes(old.status))return old.task||Promise.resolve(old);if(old.status==='loading')return old.task;
  const contextValid=capture();if(!contextValid())return Promise.resolve({status:'unrequested'});const entry={status:'loading',record:null,fresh};const valid=()=>contextValid()&&signature(ot)===id&&entries.get(id)===entry;entry.valid=valid;entries.set(id,entry);
  entry.task=(async()=>{let saleKey=ot.ventaFbKey||ot.ventaKey;if(!saleKey){const reference=String(ot.ventaId||ot.idVenta||ot.venta||'');if(!reference){entry.status='missing';return entry;}const digest=await r.crypto.subtle.digest('SHA-256',new TextEncoder().encode(reference)),hash=Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join(''),bucket=r.currentRole==='admin'?'all':'u_'+r.currentUserUid,lookup=await read('sv_commercial_pages/v1/lookup/'+bucket+'/'+hash,valid),ids=Object.keys(lookup||{}).filter(k=>lookup[k]===true);if(ids.length!==1){entry.status=ids.length?'ambiguous':'missing';return entry;}saleKey=ids[0];}
   if(!key(saleKey))throw Error('La referencia de venta no es válida.');
   const path='sisventas/ventas/'+saleKey,scoped=r.currentRole!=='admin',watchPath=scoped?'sv_commercial_pages/v1/coverage':path;
   const readSale=async()=>{if(!scoped)return read(path,valid);if(!valid()||r.navigator?.onLine===false||r.SVConnectionMonitor?.canSync?.()===false)throw Error('No se puede confirmar la venta de origen.');if(!r.SVCommercialOwnership?.request)throw Error('El acceso comercial no está disponible.');const materialAccess=materialScope()&&key(ot.fbKey);const result=await r.SVCommercialOwnership.request('ventas','registro/'+encodeURIComponent(saleKey)+(materialAccess?'?para=materiales-ot&ot='+encodeURIComponent(ot.fbKey):''));if(materialAccess&&result?.projection!=='ot-material-origin-v1')throw Error('No se pudo verificar el acceso a los materiales de esta OT.');if(!valid())throw Object.assign(Error('La sesión cambió.'),{name:'AbortError'});if(!result?.record||result.record.fbKey&&result.record.fbKey!==saleKey)throw Error('La venta de origen requiere revisión.');return result.record;};
   const stamp=value=>JSON.stringify(scoped?[value?.generation,value?.revision]:value),before=scoped?await read(watchPath,valid):null;
   const apply=record=>{
    entry.signature=JSON.stringify(record);
    if(record!=null&&!matches(ot,record,saleKey)){entry.record=null;entry.status='ambiguous';return;}
    entry.record=record?{...record,fbKey:saleKey}:null;entry.status=record?'ready':'missing';};
   const value=await readSale();if(!valid())return entry;apply(value);let observed=scoped?stamp(before):entry.signature,sequence=0;
   let stopped=false;
   function failed(error){
    if(!valid())return;
    sequence++;
    entry.record=null;
    entry.signature=null;
    entry.status=[403,404].includes(error?.status)?'restricted':'error';
    entry.message='No se pudo comprobar la venta de origen. Volvé a abrir la OT.';
    repaint(ot);
   }
   if(r.fbOnValue)entry.stop=r.fbOnValue(r.fbRef(r.fbDB,watchPath),snapshot=>{
    if(stopped||!valid())return;
    const next=snapshot.val(),nextStamp=stamp(next);
    if(nextStamp===observed)return;
    observed=nextStamp;
    if(!scoped){apply(next);repaint(ot);return;}
    const version=++sequence;
    entry.fresh=false;
    entry.record=null;
    entry.status='loading';
    entry.task=readSale().then(record=>{
     if(valid()&&version===sequence){apply(record);repaint(ot);}
    }).catch(error=>{if(version===sequence)failed(error);}).then(()=>entry);
    repaint(ot);
   },error=>{stopped=true;failed(error);});
   return entry;
  })().catch(error=>{
   entry.record=null;
   entry.status=error.name==='AbortError'?'unrequested':[403,404].includes(error.status)?'restricted':'error';
   entry.message='No se pudo comprobar la venta de origen. Volvé a abrir la OT para reintentar.';
   return entry;
  }).finally(()=>{if(valid())repaint(ot);});
  return entry.task;
 }
 function guard(ot){
  const valid=capture(),id=signature(ot);
  return ()=>valid()&&signature(ot)===id;
 }
 function refresh(ot){
  const entry=state(ot);
  if(entry.status==='loading'&&entry.fresh)return entry.task;
  retire(signature(ot));
  return open(ot,true);
 }
 function reset(){epoch++;for(const id of entries.keys())retire(id);refreshCart();}
 function open(ot,fresh=false){
  if(ot?.eliminado===true)return ensure(ot);
  const id=signature(ot);
  if(entries.get(id)?.status==='error')retire(id);
  return ensure(ot,fresh);
 }
 for(const name of ['sisventas:session-changed','sisventas:database-changed','sisventas:permissions-changed','sisventas:session-ended','sisventas:role-changed','sisventas:commercial-write-confirmed','sisventas:ot-closed'])r.document?.addEventListener?.(name,reset);
 r.document?.addEventListener?.('sisventas:ot-opened',event=>{if(event.detail?.ot)void open(event.detail.ot);});
 r.document?.addEventListener?.('visibilitychange',()=>{if(r.document.hidden)reset();else if(r.document?.getElementById?.('page-ordentrabajo')?.classList.contains('active'))r.actualizarPanelIntegridadOT?.();});
 r.document?.addEventListener?.('sisventas:page-changed',()=>{if(!r.document?.getElementById?.('page-ordentrabajo')?.classList.contains('active'))reset();});
 r.addEventListener?.('sisventas:connection-lost',reset);r.addEventListener?.('offline',reset);
 return Object.freeze({state,ensure,open,refresh,reset,matches,guard});
};});
