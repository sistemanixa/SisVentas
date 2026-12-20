(function(root){
 'use strict';
 function create(env){
  let entries=new WeakMap(),generation=0,disposed=false,suspended=null;
  const outdated=new WeakSet(),liveEntries=new Set(),events=['sisventas:page-changed','sisventas:session-ended','sisventas:session-ready','sisventas:role-changed','sisventas:database-changed','sisventas:session-changed','sisventas:permissions-changed'];
  const validKey=k=>typeof k==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(k)&&!['constructor','prototype','__proto__'].includes(k);
  const idle=()=>({status:'idle',payments:null,complete:false});
  const snapshot=r=>JSON.stringify([r?.id,r?.conversionId,r?.presupuestoFbKey,r?.responsableUid,r?._svReadRevision,r?._svReadOperation,r?.totalPagado]);
  // A key-only opening resolves the original. Never replace an identity already displayed.
  const sameSale=(a,b)=>['id','conversionId','presupuestoFbKey'].every(k=>!Object.hasOwn(a,k)||(a[k]??null)===(b[k]??null));
  function context(){const role=env.currentRole,detail=env.document?.getElementById?.('venta-detalle-view');const sdk=env.SVSalePaymentHistorySDK===true;return {sdk,uid:env.currentUserUid,user:env.fbAuth?.currentUser,auth:env.fbAuth,db:env.fbDB,role,permissionRevision:env.PERMISOS_ROLES?.[role]?.indiceRevision,epoch:env._svOperacionesSesionEpoch||0,route:env.location?.hash,viewAs:env._impersonacionOriginal,selected:env._ventaDetalleActual,visible:!env.document?.hidden&&!!detail&&!detail.hidden&&detail.style.display!=='none',allowed:sdk?env.navigator?.onLine!==false&&env.permisoModulo?.('detalle')===true&&Number.isSafeInteger(env.PERMISOS_ROLES?.[role]?.indiceRevision)&&env.PERMISOS_ROLES[role].indiceRevision>0:env.permisoModulo?.('venta')===true||env.permisoModulo?.('detalle')===true};}
  const sameContext=(c,s)=>['sdk','uid','user','auth','db','role','permissionRevision','epoch','route','viewAs'].every(k=>c[k]===s[k]);
  function current(e){const c=context(),s=e.context;return !e.retired&&!disposed&&e.generation===generation&&c.visible&&c.allowed&&!c.viewAs&&c.uid&&c.user?.uid===c.uid&&sameContext(c,s)&&(c.selected===s.selected||c.selected===e.fresh)&&c.selected?.fbKey===e.key&&(!c.sdk||snapshot(c.selected)===(c.selected===e.fresh?e.freshSnapshot:e.selectedSnapshot));}
  function cancel(e){e.retired=true;e.loading?.cancel();e.loading=null;liveEntries.delete(e);}
  function reset(record){suspended=null;generation++;for(const e of liveEntries)cancel(e);entries=new WeakMap();}
  // El acuse identifica las ventas afectadas, nunca sustituye su historial.
  function paymentConfirmed(rows){
   if(disposed||!Array.isArray(rows))return;
   const keys=new Set(rows.map(row=>row?.venta?.fbKey).filter(validKey));
   const selected=env._ventaDetalleActual,entry=selected&&entries.get(selected);
   const repaint=entry&&current(entry);
   for(const e of liveEntries){
    if(!keys.has(e.key))continue;
    if(e.context?.selected)outdated.add(e.context.selected);
    if(e.fresh)outdated.add(e.fresh);
    cancel(e);
   }
   if(!selected||!keys.has(selected.fbKey))return;
   outdated.add(selected);
   if(env._svPagedSaleDetail?.key===selected.fbKey)env._svPagedSaleDetail=null;
   if(suspended?.selected===selected)suspended.refresh=true;
   if(!repaint)return;
   repaintDetail(selected);
  }
  function repaintDetail(selected){
   if(typeof env._svEsPaginaActiva==='function'&&!env._svEsPaginaActiva('detalle'))return;
   if(typeof env.renderDetalleVenta==='function')env.renderDetalleVenta(selected);
  }
  function blockedCurrent(e){const c=context(),s=e.context;return !disposed&&e.generation===generation&&['sdk','uid','user','auth','db','role','permissionRevision','epoch','route','viewAs','selected'].every(k=>c[k]===s[k]);}
  function state(record){const e=record&&entries.get(record);if(e&&(current(e)||e.blocked&&blockedCurrent(e)))return structuredClone(e.state);if(e?.context.sdk&&!e.retired)cancel(e);return idle();}
  function validate(data,key){
   const h=data?.paymentHistory,r=data?.record;
   if(data?.ok!==true||!r||typeof r!=='object'||Array.isArray(r)||data.fbKey!==undefined&&data.fbKey!==key||r.fbKey!==undefined&&r.fbKey!==key||h?.schema!==1||!['global','embedded','legacy'].includes(h.source)||h.complete!==true||!Array.isArray(h.payments)||typeof h.paidAmount!=='number'||!Number.isFinite(h.paidAmount)||h.paidAmount<0)throw Error('No se pudo verificar el historial de pagos.');
   if(h.source==='legacy'&&h.payments.length)throw Error('La fuente histórica no contiene un detalle de pagos verificado.');
   const seen=new Set(),metadataId=v=>typeof v==='string'||typeof v==='number'&&Number.isFinite(v),payments=h.payments.map(p=>{
    if(!p||typeof p!=='object'||Array.isArray(p)||typeof p.monto!=='number'||!Number.isFinite(p.monto)||p.monto<0||typeof p.hasReceipt!=='boolean'||p.fecha!=null&&!['string','number'].includes(typeof p.fecha)||typeof p.fecha==='number'&&!Number.isFinite(p.fecha)||['medio','nota','estado'].some(k=>p[k]!==undefined&&typeof p[k]!=='string')||p.anulado!==undefined&&typeof p.anulado!=='boolean'||['id','fbKey'].some(k=>p[k]!==undefined&&!metadataId(p[k])))throw Error('El historial de pagos está incompleto.');
    if(h.source==='global'){if(!validKey(p.fbKey)||seen.has(p.fbKey))throw Error('Falta la identidad original del pago global.');seen.add(p.fbKey);}
    // Embedded identities are presentation metadata only. Array order preserves
    // distinct old entries even when their optional IDs are absent or repeated.
    return Object.fromEntries(['fbKey','id','monto','fecha','medio','nota','anulado','estado','hasReceipt'].filter(k=>Object.hasOwn(p,k)).map(k=>[k,p[k]]));
   });
   return {record:{...structuredClone(r),fbKey:key},state:{status:'ready',source:h.source,payments,paidAmount:h.paidAmount,complete:true}};
  }
  async function readHistory(key,valid){
   if(env.SVSalePaymentHistorySDK!==true)return env.SVCommercialOwnership.request('ventas','registro/'+encodeURIComponent(key)+'?para=pagos');
   const base='sv_sale_payment_history/v1/',db=env.fbDB,auth=env.fbAuth;
   function requireCurrent(){
    if(!valid()||env.SVSalePaymentHistorySDK!==true||env.navigator?.onLine===false||!db?.app||db.app!==auth?.app||!auth.currentUser?.uid||auth.currentUser.uid!==env.currentUserUid)throw Error('No se pudo verificar la sesión.');
   }
   async function point(path){
    requireCurrent();
    const snap=await env.fbGet(env.fbRef(db,path));
    requireCurrent();
    return snap.val();
   }
   const row=await point(base+'records/'+key);
   if(!row)throw Error('Falta el historial de cobros.');
   const record=await point('sisventas/ventas/'+key);
   const h=row?.paymentHistory;
   const fail=()=>{throw Error('El historial de cobros requiere actualización.');};
   if(typeof record?.id!=='string'||!record.id.trim()||record.conversionId!=null&&(typeof record.conversionId!=='string'||!record.conversionId.trim())||env.currentRole!=='admin'&&record.responsableUid!==env.currentUserUid||row?.schema!==1||row.saleKey!==key||row.saleId!==String(record.id)||row.complete!==true||
      (row.conversionId??null)!==(record.conversionId??null)||!Number.isSafeInteger(row.revision)||row.revision<1||
      typeof row.generation!=='string'||!row.generation||!Number.isSafeInteger(h?.count)||h.count<0)fail();
   const payments=h.payments??[];
   if(!Array.isArray(payments)||payments.length!==h.count||Object.keys(payments).length!==h.count)fail();
   if(h.source!=='legacy'){
    const amounts=payments.filter(p=>!p.anulado&&String(p.estado||'').toLowerCase()!=='anulado').map(p=>p.monto);
    const money=env.SVCommercialMoney||(typeof module==='object'&&module.exports?require('./commercial-money.v1.js'):null);
    if(!money||money.sum(amounts)!==h.paidAmount)fail();
   }
   if(h.source==='legacy'){
    const amount=record.totalPagado??record.pagado??record.montoPagado??0;
    if(typeof amount!=='number'&&!(typeof amount==='string'&&/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(amount.trim())))fail();
    if(Number(amount)!==h.paidAmount)fail();
   }
   const marker=await point(base+'current/'+key);
   if(marker?.complete!==true||marker.generation!==row.generation||marker.revision!==row.revision||marker.saleId!==row.saleId||
      (marker.conversionId??null)!==(row.conversionId??null))fail();
   return {ok:true,fbKey:key,record,paymentHistory:{...h,payments}};
  }
  function ensure(record,onReady,{retry=false}={}){
   if(!record||typeof record!=='object'||disposed)return Promise.resolve(idle());
   const old=entries.get(record);if(old?.blocked&&blockedCurrent(old)&&!retry)return old.promise;if(old&&current(old)&&(!retry||old.state.status==='pending'||old.state.status==='ready'))return old.promise;
   if(old&&current(old)&&old.state.status==='error'&&!retry)return old.promise;
   if(old)cancel(old);
   const e={key:record.fbKey,selectedSnapshot:snapshot(record),context:context(),generation,state:{status:'pending',payments:null,complete:false},fresh:null,loading:null};entries.set(record,e);
   if(!validKey(e.key)||!current(e)){e.blocked=true;e.state={status:'error',payments:null,complete:false,message:'No se pudo identificar la venta o verificar el acceso a sus pagos.'};e.promise=Promise.resolve().then(()=>{if(blockedCurrent(e)&&typeof onReady==='function')onReady(null,structuredClone(e.state));return structuredClone(e.state);});return e.promise;}
   liveEntries.add(e);e.loading=env.SVDataReadiness?.beginSource('salePaymentHistory','sale-payment-history:'+e.key);
   e.promise=(async()=>{let fresh=null;try{
    const data=await readHistory(e.key,()=>current(e));if(!current(e))return idle();
    const answer=validate(data,e.key);
    if((e.context.sdk||outdated.has(record))&&!sameSale(record,answer.record))throw Error('La venta cambió.');
    fresh=e.fresh=answer.record;e.freshSnapshot=snapshot(fresh);e.state=answer.state;entries.set(fresh,e);e.loading?.ready();
   }catch(error){if(!current(e))return idle();e.state={status:'error',payments:null,complete:false,message:'No se pudieron cargar los pagos. Volvé a intentar.'};e.loading?.error(e.state.message);
   }finally{if(!current(e))cancel(e);}
   if(current(e)&&typeof onReady==='function')onReady(fresh,structuredClone(e.state));return structuredClone(e.state);
   })();return e.promise;
  }
  // A single opening owns the request and its response. No caller-supplied
  // response/ready flag can populate the ordinary history cache.
  function opening(isCurrent){
   if(typeof isCurrent!=='function')throw TypeError('Falta el contexto de apertura.');
   reset();const captured=context(),turn=generation,owner={loading:null};let used=false,consumed=false,cancelled=false,answer=null,key=null,loading=null;
   function check(){const c=context();if(disposed||cancelled||owner.retired||turn!==generation||!isCurrent()||!c.visible||!c.allowed||c.viewAs||!c.uid||c.user?.uid!==c.uid||captured.selected!=null||c.selected!==captured.selected||!['sdk','uid','user','auth','db','role','permissionRevision','epoch','route','viewAs'].every(k=>c[k]===captured[k]))throw Object.assign(Error('La apertura de la venta cambió.'),{name:'AbortError'});}
   return Object.freeze({
    async read(id){check();if(used||!validKey(id))throw Error('La lectura de apertura no se puede reutilizar.');used=true;owner.key=key=id;loading=owner.loading=env.SVDataReadiness?.beginSource('salePaymentHistory','sale-payment-opening:'+key);liveEntries.add(owner);try{const data=await readHistory(key,()=>{check();return true;});check();answer=validate(data,key);return structuredClone(answer.record);}catch(error){if(error.name==='AbortError')cancel(owner);else loading?.error('No se pudieron cargar la venta y sus pagos.');throw error;}},
    commit(record){check();if(consumed||!answer||!record||record.fbKey!==key||JSON.stringify(Object.fromEntries(Object.keys(answer.record).map(k=>[k,record[k]])))!==JSON.stringify(answer.record))throw Error('El original no corresponde a la consulta de apertura.');consumed=true;const e={key,context:captured,generation:turn,state:answer.state,fresh:record,freshSnapshot:snapshot(record),loading,promise:Promise.resolve(structuredClone(answer.state))};entries.set(record,e);liveEntries.delete(owner);liveEntries.add(e);loading?.ready();answer=null;},
    cancel(){cancelled=true;answer=null;cancel(owner);loading=null;}
   });
  }
  function visibility(){
   if(disposed)return;
   if(env.document?.hidden){
    if(suspended)return;
    const selected=env._ventaDetalleActual,e=selected&&entries.get(selected);
    reset();
    if(e?.context&&selected.fbKey===e.key){
     const identity=selected===e.fresh?e.freshSnapshot:e.selectedSnapshot;
     if(identity===snapshot(selected))suspended={selected,key:e.key,identity,context:e.context,refresh:outdated.has(selected)};
    }
    return;
   }
   const saved=suspended;suspended=null;
   if(!saved?.refresh||saved.selected!==env._ventaDetalleActual||entries.has(saved.selected))return;
   if(saved.key!==saved.selected.fbKey||saved.identity!==snapshot(saved.selected))return;
   const c=context();
   if(!c.visible||!c.allowed||c.viewAs||!c.uid||c.user?.uid!==c.uid||
     !sameContext(c,saved.context))return;
   repaintDetail(saved.selected);
  }
  const changed=()=>reset();
  for(const name of events)env.document?.addEventListener(name,changed);
  env.document?.addEventListener('visibilitychange',visibility);
  const detail=env.document?.getElementById?.('venta-detalle-view');
  const observer=detail&&env.MutationObserver?new env.MutationObserver(()=>{if(detail.hidden||detail.style.display==='none')reset();}):null;observer?.observe(detail,{attributes:true,attributeFilter:['style','hidden','class']});
  return Object.freeze({state,ensure,opening,reset,paymentConfirmed,outdated:record=>outdated.has(record),dispose(){if(disposed)return;reset();disposed=true;observer?.disconnect();for(const name of events)env.document?.removeEventListener(name,changed);env.document?.removeEventListener('visibilitychange',visibility);}});
 }
 root.SVSalePaymentHistory=Object.freeze({create});
 if(typeof module==='object'&&module.exports)module.exports={create};
})(typeof window==='object'?window:globalThis);
