(function(root,factory){const create=factory();if(typeof module==='object'&&module.exports)module.exports={create};else root.SVOTSaleOrigin=create(root);})(typeof window==='object'?window:globalThis,function(){'use strict';return function create(r){
 const entries=new Map();let epoch=0;
 const key=v=>typeof v==='string'&&v.length>0&&!/[.#$\[\]\/\x00-\x1f]/.test(v);
 const signature=ot=>JSON.stringify([ot?.fbKey||ot?.id,ot?.ventaFbKey,ot?.ventaKey,ot?.ventaId,ot?.idVenta,ot?.venta]);
 function capture(){const uid=r.currentUserUid,user=r.fbAuth?.currentUser,role=r.currentRole,revision=r.PERMISOS_ROLES?.[role]?.indiceRevision,db=r.fbDB,at=epoch;return()=>at===epoch&&allowed()&&r.navigator?.onLine!==false&&r.SVConnectionMonitor?.canSync?.()!==false&&user&&user.uid===uid&&r.fbAuth?.currentUser===user&&r.currentUserUid===uid&&r.currentRole===role&&r.PERMISOS_ROLES?.[role]?.indiceRevision===revision&&r.fbDB===db&&!r.document?.hidden&&!r._impersonacionOriginal;}
 function allowed(){return !!r.svPuedeLeerDominio?.('ventas');}
 function state(ot){if(!allowed())return{status:'restricted',record:null};if(r.navigator?.onLine===false||r.SVConnectionMonitor?.canSync?.()===false)return{status:'error',record:null,message:'Sin conexión para comprobar la venta de origen.'};const entry=entries.get(signature(ot));return entry?.valid()?entry:{status:allowed()?'unrequested':'restricted',record:null};}
 async function read(path,valid){if(r.navigator?.onLine===false||r.SVConnectionMonitor?.canSync?.()===false)throw Error('Sin conexión para comprobar el origen.');if(!valid())throw Object.assign(Error('La sesión cambió.'),{name:'AbortError'});const snap=await r.fbGet(r.fbRef(r.fbDB,path));if(!valid())throw Object.assign(Error('La sesión cambió.'),{name:'AbortError'});return snap.val();}
 function ensure(ot){const id=signature(ot),old=state(ot);if(['ready','missing','ambiguous','restricted','error'].includes(old.status))return old.task||Promise.resolve(old);if(old.status==='loading')return old.task;
  const contextValid=capture();if(!contextValid())return Promise.resolve({status:'unrequested'});const entry={status:'loading',record:null};const valid=()=>contextValid()&&entries.get(id)===entry;entry.valid=valid;entries.set(id,entry);
  entry.task=(async()=>{let saleKey=ot.ventaFbKey||ot.ventaKey;if(!saleKey){const reference=String(ot.ventaId||ot.idVenta||ot.venta||'');if(!reference){entry.status='missing';return entry;}const digest=await r.crypto.subtle.digest('SHA-256',new TextEncoder().encode(reference)),hash=Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join(''),bucket=r.currentRole==='admin'?'all':'u_'+r.currentUserUid,lookup=await read('sv_commercial_pages/v1/lookup/'+bucket+'/'+hash,valid),ids=Object.keys(lookup||{}).filter(k=>lookup[k]===true);if(ids.length!==1){entry.status=ids.length?'ambiguous':'missing';return entry;}saleKey=ids[0];}
   if(!key(saleKey))throw Error('La referencia de venta no es válida.');
   const path='sisventas/ventas/'+saleKey,
    tryDirect=r.SVOTMovements?.active?.()===true&&r.currentRole==='administrativo'&&r.tienePermiso?.('ot.corregirMateriales')===true&&r.tienePermiso?.('ventas.editar')===true&&key(ot.fbKey)&&ot.ventaFbKey===saleKey;
   let scoped=r.currentRole!=='admin',initial;
   if(tryDirect){ if(/^(completad[ao]|finalizad[ao]|con_observaciones|cerrad[ao]|terminad[ao])$/i.test(ot.estado||''))throw Error('La OT ya está cerrada.');
    try{
     initial=await read(path,valid);
     if(!initial||initial.fbKey&&initial.fbKey!==saleKey||ot.ventaId&&ot.ventaId!==initial.id||ot.ventaKey&&ot.ventaKey!==saleKey)throw Error('La venta vinculada cambió.');
     const claim=ot.reclamoKey||ot.reclamoFbKey;
     if(claim||ot.origen==='reclamo'){
      if(!key(claim))throw Error('Falta el reclamo de origen.');
      const source=await read('sisventas/reclamos/'+claim,valid);
      if(!source||source.otKey!==ot.fbKey||source.otFbKey&&source.otFbKey!==ot.fbKey||source.fbKey&&source.fbKey!==claim||
       (source.ventaFbKey||source.ventaKey)!==saleKey||[source.ventaFbKey,source.ventaKey].some(x=>x&&x!==saleKey)||
       (initial.reclamoKey||initial.reclamoFbKey)!==claim||[initial.reclamoFbKey,initial.reclamoKey,ot.reclamoKey,ot.reclamoFbKey].some(x=>x&&x!==claim))throw Error('El reclamo y la venta requieren revisión.');
     }else{
      const refs=[initial.otKey,initial.otFbKey,initial.ordenTrabajoKey,initial.ordenTrabajoFbKey].filter(Boolean);
      const primary=refs.length?refs.every(x=>x===ot.fbKey):ot.origen==='venta'&&initial.otId===ot.fbKey&&ot.ventaId===initial.id;
      if(!primary||initial.reclamoKey||initial.reclamoFbKey)throw Error('La venta no corresponde a esta OT.');
     }
     scoped=false;
    }catch(e){
     if(!valid()||!/permission[ _-]denied/i.test(String(e.code||'')+' '+e.message))throw e;
     initial=undefined;
    }
   }
   const watchPath=scoped?'sv_commercial_pages/v1/coverage':path;
   const readSale=async()=>{if(!scoped)return initial===undefined?read(path,valid):initial;if(!valid()||r.navigator?.onLine===false||r.SVConnectionMonitor?.canSync?.()===false)throw Error('No se puede confirmar la venta de origen.');if(!r.SVCommercialOwnership?.request)throw Error('El acceso comercial no está disponible.');const materialAccess=r.currentRole==='administrativo'&&r.tienePermiso?.('ot.corregirMateriales')===true&&r.tienePermiso?.('ventas.editar')===true&&key(ot.fbKey);const result=await r.SVCommercialOwnership.request('ventas','registro/'+encodeURIComponent(saleKey)+(materialAccess?'?para=materiales-ot&ot='+encodeURIComponent(ot.fbKey):''));if(materialAccess&&result?.projection!=='ot-material-origin-v1')throw Error('No se pudo verificar el acceso a los materiales de esta OT.');if(!valid())throw Object.assign(Error('La sesión cambió.'),{name:'AbortError'});if(!result?.record||result.record.fbKey&&result.record.fbKey!==saleKey)throw Error('La venta de origen requiere revisión.');return result.record;};
   const stamp=value=>JSON.stringify(scoped?[value?.generation,value?.revision]:value),before=scoped?await read(watchPath,valid):null;
   const apply=record=>{entry.record=record?{...record,fbKey:saleKey}:null;entry.signature=JSON.stringify(record);entry.status=record?'ready':'missing';};
   apply(await readSale());let observed=scoped?stamp(before):entry.signature,sequence=0;
   const failed=error=>{if(valid()){entry.record=null;entry.status=[403,404].includes(error?.status)?'restricted':'error';entry.message='No se pudo comprobar la venta de origen. Volvé a abrir la OT.';r.actualizarPanelIntegridadOT?.();}};
   if(r.fbOnValue)entry.stop=r.fbOnValue(r.fbRef(r.fbDB,watchPath),snapshot=>{if(!valid())return;const next=snapshot.val(),signature=stamp(next);if(signature===observed)return;observed=signature;if(!scoped){if(tryDirect){entry.stop?.();entries.delete(id);void open(ot);return;}apply(next);if(String(r.otActualId||'')===String(ot.fbKey||ot.id))r.actualizarPanelIntegridadOT?.();return;}
    const version=++sequence;entry.record=null;entry.status='loading';r.actualizarPanelIntegridadOT?.();readSale().then(record=>{if(valid()&&version===sequence){apply(record);r.actualizarPanelIntegridadOT?.();}}).catch(error=>{if(version===sequence)failed(error);});
   },failed);return entry;
  })().catch(error=>{entry.record=null;entry.status=error.name==='AbortError'?'unrequested':[403,404].includes(error.status)?'restricted':'error';entry.message='No se pudo comprobar la venta de origen. Volvé a abrir la OT para reintentar.';return entry;}).finally(()=>{if(valid()&&entries.get(id)===entry&&String(r.otActualId||'')===String(ot.fbKey||ot.id))r.actualizarPanelIntegridadOT?.();});return entry.task;
 }
 function refresh(ot){const id=signature(ot),entry=entries.get(id);entry?.stop?.();entries.delete(id);return open(ot);}
 function reset(){epoch++;for(const entry of entries.values())entry.stop?.();entries.clear();}
 function open(ot){const id=signature(ot);for(const [other,entry]of entries)if(other!==id){entry.stop?.();entries.delete(other);}const entry=entries.get(id);if(entry?.status==='error'){entry.stop?.();entries.delete(id);}return ensure(ot);}
 for(const name of ['sisventas:session-ended','sisventas:role-changed','sisventas:commercial-write-confirmed','sisventas:ot-closed'])r.document?.addEventListener?.(name,reset);
 r.document?.addEventListener?.('sisventas:ot-opened',event=>{if(event.detail?.ot)void open(event.detail.ot);});
 r.document?.addEventListener?.('visibilitychange',()=>{if(r.document.hidden)reset();else if(r.document?.getElementById?.('page-ordentrabajo')?.classList.contains('active'))r.actualizarPanelIntegridadOT?.();});
 r.document?.addEventListener?.('sisventas:page-changed',()=>{if(!r.document?.getElementById?.('page-ordentrabajo')?.classList.contains('active'))reset();});
 r.addEventListener?.('sisventas:connection-lost',reset);r.addEventListener?.('offline',reset);
 return Object.freeze({state,ensure,open,refresh,reset});
};});
