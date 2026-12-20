(function(root){
 'use strict';
 let generation=0,key='';const retained=new Map(),subscriptions=new Map(),readControllers=new Set(),accessRevisions=new Map(),accessBlocked=new Set();
 const context=()=>({epoch:generation,user:root.fbAuth?.currentUser,uid:root.currentUserUid,role:root.currentRole});
 const valid=c=>c.epoch===generation&&c.user===root.fbAuth?.currentUser&&c.uid===root.currentUserUid&&c.role===root.currentRole;
 function invalidateAccess(domain){retained.delete(domain);accessRevisions.set(domain,(accessRevisions.get(domain)||0)+1);accessBlocked.add(domain);}
 const clean=r=>{const value=Object.fromEntries(Object.entries(r||{}).filter(([k])=>k!=='fbKey'&&!k.startsWith('_sv')));if(r?._svDerivedFechaOrden)delete value.fechaOrden;return value;};
 async function request(domain,path='',body,validator){
  const c=context();if(!c.user)throw Error('Sesión requerida');
  const paymentKey=typeof path==='string'?/^registro\/([A-Za-z0-9_-]{1,128})\?para=pagos$/.exec(path)?.[1]:null;
  const paymentRead=!body&&domain==='ventas'&&!!paymentKey&&!['constructor','prototype','__proto__'].includes(paymentKey);
  let paymentReader=null;
  if(paymentRead&&Object.hasOwn(root.SISVENTAS_FUNCTIONS||{},'salePaymentHistoryReader')){
   const allowed='https://sv-sale-payment-read-171899432710.us-central1.run.app';
   if(root.SISVENTAS_FUNCTIONS.salePaymentHistoryReader!==allowed)throw Error('Lector de historial de pagos no reconocido');
   paymentReader=allowed;
  }
  const needsForeground=!body&&!(validator?.presentation===true&&domain==='presupuestos'&&/^registro\/[^/]+$/.test(path));
  if(needsForeground&&root.SVForegroundSession){await root.SVForegroundSession.waitVisible();if(!valid(c))throw Error('La sesión cambió');}
  if(paymentReader&&root.SISVENTAS_FUNCTIONS?.salePaymentHistoryReader!==paymentReader)throw Error('El lector de pagos cambió');
  const tokenTask=c.user.getIdToken(),token=await(root.SVSessionRecovery?.deadline?root.SVSessionRecovery.deadline(tokenTask):tokenTask);if(!valid(c))throw Error('La sesión cambió');
  if(needsForeground&&root.SVForegroundSession){await root.SVForegroundSession.waitVisible();if(!valid(c))throw Error('La sesión cambió');}
  if(paymentReader&&root.SISVENTAS_FUNCTIONS?.salePaymentHistoryReader!==paymentReader)throw Error('El lector de pagos cambió');
  const base=paymentReader||root.SISVENTAS_FUNCTIONS?.cotizadorProveedor;if(!base)throw Error('Servicio comercial no disponible');
  const view=c.user.uid!==c.uid?'?verComo='+encodeURIComponent(c.uid):'';
  const controller=!body&&typeof AbortController==='function'&&typeof AbortSignal.any==='function'?new AbortController():null;if(controller)readControllers.add(controller);
  const signal=controller?AbortSignal.any([controller.signal,AbortSignal.timeout(60000)]):AbortSignal.timeout(60000);
  const res=await fetch(base+'/comerciales/'+domain+(path?'/'+path:'')+view,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{}),...(validator?.etag&&!body&&!path?{'If-None-Match':validator.etag}:{})},body:body?JSON.stringify(body):undefined,cache:'no-store',...(paymentReader?{redirect:'error'}:{}),signal}).catch(error=>{console.warn('[SisVentas] fallo de lectura comercial',{resource:domain,method:body?'POST':'GET',error:error.name,online:root.navigator?.onLine,time:new Date().toISOString()});throw error;}).finally(()=>{if(controller)readControllers.delete(controller);});
  if(!valid(c))throw Error('La sesión cambió');
  if(paymentReader&&root.SISVENTAS_FUNCTIONS?.salePaymentHistoryReader!==paymentReader)throw Error('El lector de pagos cambió');
  if(res.status===304){root.SVConnectionMonitor?.success(domain);if(!validator?.etag||body||path)throw Error('Validación comercial inesperada');return {_svNotModified:true};}
  const data=await res.json();if(!valid(c))throw Error('La sesión cambió');if(paymentReader&&root.SISVENTAS_FUNCTIONS?.salePaymentHistoryReader!==paymentReader)throw Error('El lector de pagos cambió');if(!res.ok||!data.ok){const error=Object.assign(Error(data.mensaje||'No se pudo confirmar la operación'),{status:res.status});if([401,403].includes(res.status)){invalidateAccess(domain);error._svAccessRevoked=true;}throw error;}root.SVConnectionMonitor?.success(domain);return {...data,_svEtag:res.headers?.get?.('etag')||''};
 }
 function forgetDetail(domain,records){
  const keys=Object.keys(records||{}),values=Object.values(records||{});let missing=false;
  if(domain==='ventas'&&root._ventaDetalleActual){missing=!keys.includes(root._ventaDetalleActual.fbKey);if(missing)root._ventaDetalleActual=null;}
  if(domain==='presupuestos'&&root.pptoActualId){missing=!keys.includes(root.pptoActualId)&&!values.some(r=>r.id===root.pptoActualId);if(missing)root.pptoActualId='';}
  if(!missing)return;const detail=document.getElementById?.(domain==='ventas'?'venta-detalle-view':'ppto-detalle-view'),list=document.getElementById?.(domain==='ventas'?'ventas-list-view':'ppto-list-view');if(detail)detail.style.display='none';if(list)list.style.display='';
 }
 // Dormant complete responses are only validators, never a source until a
 // fresh authorized response confirms them. At most two in-memory snapshots,
 // eight million characters each; no persistence and no periodic reads.
 function retain(domain,s){
  retained.delete(domain);
  if(!['ventas','presupuestos'].includes(domain)||!s?.snapshot||!s.etag||s.needsReplay||s.snapshot.length>8*1024*1024||!s.cachedContext||!valid(s.cachedContext)||accessBlocked.has(domain)||s.cachedPermissionRevision!==(root.PERMISOS_ROLES?.[root.currentRole]?.indiceRevision||0)||s.cachedDB!==root.fbDB||s.cachedBase!==root.SISVENTAS_FUNCTIONS?.cotizadorProveedor)return;
  retained.set(domain,{snapshot:s.snapshot,etag:s.etag,cachedContext:s.cachedContext,cachedPermissionRevision:s.cachedPermissionRevision,cachedDB:s.cachedDB,cachedBase:s.cachedBase});
 }
 function takeRetained(domain){
  const value=retained.get(domain);retained.delete(domain);
  if(!value||!valid(value.cachedContext)||accessBlocked.has(domain)||value.cachedPermissionRevision!==(root.PERMISOS_ROLES?.[root.currentRole]?.indiceRevision||0)||value.cachedDB!==root.fbDB||value.cachedBase!==root.SISVENTAS_FUNCTIONS?.cotizadorProveedor)return {};
  return {...value,needsReplay:true};
 }
 async function refresh(domain,{joinPending=false}={}){
  const s=subscriptions.get(domain);if(!s||root.navigator?.onLine===false)return;
  if(root.SVConnectionMonitor?.canSync()===false){await root.SVConnectionMonitor.check?.();if(subscriptions.get(domain)!==s||root.SVConnectionMonitor.canSync()===false)return;joinPending=true;}
  if(s.pending){if(!joinPending)s.again=true;return s.pending;}
  const c=context(),writeRevision=s.writeRevision||0,permissionRevision=root.PERMISOS_ROLES?.[c.role]?.indiceRevision||0;
  const current=()=>valid(c)&&subscriptions.get(domain)===s;
  const readDB=root.fbDB,readBase=root.SISVENTAS_FUNCTIONS?.cotizadorProveedor,accessRevision=accessRevisions.get(domain)||0;
  const currentRead=()=>current()&&accessRevision===(accessRevisions.get(domain)||0)&&writeRevision===(s.writeRevision||0)&&readDB===root.fbDB&&readBase===root.SISVENTAS_FUNCTIONS?.cotizadorProveedor&&permissionRevision===(root.PERMISOS_ROLES?.[c.role]?.indiceRevision||0);
  s.pending=(async()=>{try{
   const data=await request(domain,'',undefined,s.etag&&!accessBlocked.has(domain)?{etag:s.etag}:undefined);
   // Una lectura iniciada antes del acuse de escritura no puede reponer el
   // estado anterior en la lista ni restaurar su ETag.
   if(!currentRead())return;
   if(!data._svNotModified){
    accessBlocked.delete(domain);
    const snapshot=JSON.stringify(data.records||{});
    if(snapshot!==s.snapshot||s.needsReplay){await s.callback({val:()=>data.records});if(!currentRead())return;s.snapshot=snapshot;if(c.role!=='admin')forgetDetail(domain,data.records);}
    s.etag=data._svEtag;
   }else if(s.needsReplay){
    await s.callback({val:()=>JSON.parse(s.snapshot)});if(!currentRead())return;
   }
   s.needsReplay=false;s.cachedContext=c;s.cachedPermissionRevision=permissionRevision;s.cachedDB=readDB;s.cachedBase=readBase;
   if(false){
   }
   s.loading?.ready();
  }catch(e){
   // Una revocación conserva prioridad incluso si la lectura precedió al
   // guardado. Los errores tardíos de red no degradan un acuse posterior.
   if(current()&&(currentRead()||[401,403].includes(e.status))){
    s.loading?.error();root.SVConnectionMonitor?.failure(domain,e);
    if([401,403].includes(e.status)){if(!e._svAccessRevoked)invalidateAccess(domain);delete s.snapshot;delete s.etag;s.callback({val:()=>({})});forgetDetail(domain,{});}
    if(s.snapshot===undefined||s.needsReplay||[401,403].includes(e.status))s.error?.(e);
   }
  }})().finally(()=>{s.pending=null;if(s.again&&subscriptions.get(domain)===s){s.again=false;refresh(domain);}});
  return s.pending;
 }
 // Sólo la última pareja verificada. El servidor compara ambas huellas en el commit.
 let converted=null;
 function rememberConversion(saleKey,sale,budgetKey,budget,snapshots){
  converted=null;
  if(!sale?.conversionId||sale.presupuestoFbKey!==budgetKey||budget?.ventaFbKey!==saleKey||budget.ventaId!==sale.id)return;
  const sales=captureWriteContext('ventas'),budgets=captureWriteContext('presupuestos');
  if(!isWriteContext(sales)||!isWriteContext(budgets))return;
  converted={sales,budgets,db:root.fbDB,url:root.fbDB?.app?.options?.databaseURL,epoch:root._svOperacionesSesionEpoch,
   at:Date.now(),saleKey,budgetKey,id:sale.id,cycle:sale.conversionId,snapshots};
 }
 function takeConversion(row){
  const last=converted;converted=null;
  if(!last||row.fbKey!==last.saleKey||row.presupuestoFbKey!==last.budgetKey||row.conversionId!==last.cycle||
     row.id!==last.id||last.db!==root.fbDB||last.url!==root.fbDB?.app?.options?.databaseURL||
     last.epoch!==root._svOperacionesSesionEpoch||Date.now()<last.at||Date.now()-last.at>15000||
     !isWriteContext(last.sales)||!isWriteContext(last.budgets))return;
  return {['sisventas/ventas/'+last.saleKey]:last.snapshots[0].val(),['sisventas/presupuestos/'+last.budgetKey]:last.snapshots[1].val()};
 }
 function stop(){converted=null;generation++;retained.clear();for(const s of subscriptions.values())s.loading?.cancel();subscriptions.clear();accessBlocked.clear();root._ventasListenerActivo=false;root._pptoListenerActivo=false;root.ventasList=[];root.pptoData=[];root.ventasPendientesHistoricasList=[];}
 // La revocación local puede no avanzar la revisión. No retener el ETag anterior.
 function retireSales(event){
  const reload=subscriptions.has('ventas');
  stopDomain('ventas');
  retained.delete('ventas');
  accessRevisions.set('ventas',(accessRevisions.get('ventas')||0)+1);
  root.ventasList=[];root.ventasPendientesHistoricasList=[];
  if(event.type!=='sisventas:permissions-changed')return;
  const prefix=[root.fbAuth?.currentUser?.uid,root.currentUserUid,root.currentRole].join('|')+'|';
  if(!key.startsWith(prefix))return;
  key=prefix+(root.PERMISOS_ROLES?.[root.currentRole]?.indiceRevision||0);
  if(!reload)return;
  const captured=context(),db=root.fbDB,revision=accessRevisions.get('ventas');
  queueMicrotask(()=>{
   if(valid(captured)&&captured.uid&&captured.user?.uid===captured.uid&&db===root.fbDB&&
      revision===accessRevisions.get('ventas')&&!subscriptions.has('ventas')&&root.svPuedeLeerDominio?.('ventas')===true)
    root.fbCargarVentas?.();
  });
 }
 for(const name of ['permissions-changed','database-changed','session-changed'])document.addEventListener('sisventas:'+name,retireSales);
 function stopDomain(domain){converted=null;const s=subscriptions.get(domain);if(s)retain(domain,s);s?.loading?.cancel();subscriptions.delete(domain);if(domain==='ventas')root._ventasListenerActivo=false;else if(domain==='presupuestos')root._pptoListenerActivo=false;}
 function contextChanged(){const next=[root.fbAuth?.currentUser?.uid,root.currentUserUid,root.currentRole,root.PERMISOS_ROLES?.[root.currentRole]?.indiceRevision||0].join('|');if(next!==key){const reload=subscriptions.size>0;stop();key=next;if(reload)queueMicrotask(()=>{root.fbCargarVentas?.();root.fbCargarPresupuestos?.();});}}
 // Avisos del mismo regreso comparten la lectura pendiente. Las llamadas
 // explícitas a refresh conservan again para no perder un cambio real.
 function refreshVisible(deferredOnly=false){
  if(document.hidden||root.navigator?.onLine===false)return;
  // These screens do not consume the commercial lists. Preserve their last
  // projection and defer reconciliation until navigation needs it again.
  const page=document.querySelector?.('.page.active')?.id;
  const unrelated=['page-productos','page-proveedores','page-configuracion','page-novedades','page-gastospersonales'].includes(page);
  // Complete sales history belongs to these page consumers, not every screen
  // reached after one of them. Point reads and explicit write refreshes remain
  // independent. Products keeps its existing foreground deferral above.
  const salesConsumers=['page-dashboard','page-historialcliente','page-productos','page-comisiones','page-facturas','page-detalle','page-cuentacorriente','page-cobranzas','page-balancecompra'];
  for(const [domain,s]of subscriptions){
   // Navegar sólo reactiva fuentes postergadas. Visibilidad y reconexión reciben un evento.
   if(deferredOnly===true&&!s.foregroundDeferred)continue;
   if(unrelated||domain==='ventas'&&page&&!salesConsumers.includes(page)){s.foregroundDeferred=true;continue;}s.foregroundDeferred=false;refresh(domain,{joinPending:true});}
 }
 function refreshDeferred(){refreshVisible(true);}
 function onValue(domain,callback,error){contextChanged();const previous=subscriptions.get(domain);if(previous)retain(domain,previous);previous?.loading?.cancel();const s={...takeRetained(domain),callback,error,loading:root.SVDataReadiness?.beginSource(domain)};subscriptions.set(domain,s);refresh(domain);return ()=>{if(subscriptions.get(domain)===s){retain(domain,s);s.loading?.cancel();subscriptions.delete(domain);}};}
 function belongs(r){return !!r&&(r.responsableUid||r._svOwnerUid)===root.currentUserUid;}
 // Sólo devuelve la proyección ya autorizada de esta sesión. No inicia lecturas
 // ni permite que una advertencia del catálogo dependa de acceso global a ventas.
 function cachedRecords(domain){
  const s=subscriptions.get(domain);
  if(!s?.snapshot||s.needsReplay||!s.cachedContext||!valid(s.cachedContext)||accessBlocked.has(domain)||s.cachedPermissionRevision!==(root.PERMISOS_ROLES?.[root.currentRole]?.indiceRevision||0)||s.cachedDB!==root.fbDB||s.cachedBase!==root.SISVENTAS_FUNCTIONS?.cotizadorProveedor)return null;
  try{return JSON.parse(s.snapshot);}catch(_){return null;}
 }
 function author(r){return r?._svOriginalAuthor?.name||r?.creadorOriginalNombre||r?.creadaPor||r?.creadoPor||r?.usuario||'Sin registrar';}
 function stamp(r){r=root.SVCommissionGeneration?.snapshotCosts(r)||r;return {...clean(r),responsableUid:root.currentUserUid,responsableNombre:root.currentUser||root.currentUserEmail||'Usuario',responsableRol:root.currentRole,responsableRevision:1,creadorOriginalUid:root.currentUserUid,creadorOriginalNombre:root.currentUser||root.currentUserEmail||'Usuario',creadoEn:r?.ts||Date.now()};}
 function captureWriteContext(domain='presupuestos'){if(domain==='ventas')contextChanged();return Object.freeze({...context(),domain,accessRevision:accessRevisions.get(domain)||0,permissionRevision:root.PERMISOS_ROLES?.[root.currentRole]?.indiceRevision||0});}
 function isWriteContext(c){return !!c&&!!c.user&&!!c.uid&&c.user.uid===c.uid&&valid(c)&&!accessBlocked.has(c.domain)&&c.accessRevision===(accessRevisions.get(c.domain)||0)&&c.permissionRevision===(root.PERMISOS_ROLES?.[root.currentRole]?.indiceRevision||0);}
 function confirmWrite(domain,record,c){
  if(!isWriteContext(c))throw Error('La sesión cambió. El guardado confirmado pertenece a la sesión anterior.');
  if(!['presupuestos','ventas'].includes(domain)||c.domain!==domain||!record||typeof record!=='object'||Array.isArray(record))throw Error('Acuse comercial inválido');
  const id=typeof record.fbKey==='string'?record.fbKey:'';
  if(!id||/[.#$\[\]\/\x00-\x1f\x7f]/.test(id))throw Error('El acuse requiere la clave técnica del presupuesto');
  retained.delete(domain);
  const listName=domain==='ventas'?'ventasList':'pptoData';
  const saved=JSON.parse(JSON.stringify(clean(record))),list=Array.isArray(root[listName])?root[listName]:[],at=list.findIndex(r=>r&&r.fbKey===id);
  // El alta devuelve el borrador enviado. RTDB elimina las propiedades null al persistirlo.
  if(domain==='presupuestos')for(const key of Object.keys(saved))if(saved[key]===null)delete saved[key];
  const projection=Object.fromEntries(Object.entries(at<0?{}:list[at]).filter(([k])=>k.startsWith('_sv')));
  // Reemplazar con el snapshot completo permite también quitar campos que la
  // transacción eliminó. La coincidencia es únicamente por fbKey.
  const visible={...projection,...saved,fbKey:id},next=list.slice();
  if(at<0)next.unshift(visible);else next[at]=visible;
  root[listName]=next;
  if(domain==='ventas' && typeof CustomEvent==='function')document.dispatchEvent(new CustomEvent('sisventas:commercial-write-confirmed'));
  const s=subscriptions.get(domain);
  if(s){
   let records={};try{records=JSON.parse(s.snapshot||'{}');}catch(_){}
   records[id]={...projection,...saved};s.snapshot=JSON.stringify(records);
   s.writeRevision=(s.writeRevision||0)+1;delete s.etag;
   if(s.pending&&(s.needsReplay||domain==='ventas'&&!s.cachedContext))s.again=true;
  }
  return visible;
 }
 function confirmDelete(domain,id,c){
  if(!isWriteContext(c))throw Error('La sesión cambió. La eliminación confirmada pertenece a la sesión anterior.');
  if(!['presupuestos','ventas'].includes(domain)||c.domain!==domain||typeof id!=='string'||!id||/[.#$\[\]\/\x00-\x1f\x7f]/.test(id))throw Error('Acuse de eliminación comercial inválido');
  retained.delete(domain);
  // El remove ya fue confirmado. Aplicar sólo esa clave, sin descargar otra
  // vez el historial ni depender de una escucha RTDB que esta lista no usa.
  const listName=domain==='ventas'?'ventasList':'pptoData';
  root[listName]=(Array.isArray(root[listName])?root[listName]:[]).filter(record=>record?.fbKey!==id);
  const s=subscriptions.get(domain);
  if(s){
   let records={};try{records=JSON.parse(s.snapshot||'{}');}catch(_){}
   delete records[id];s.snapshot=JSON.stringify(records);
   s.writeRevision=(s.writeRevision||0)+1;delete s.etag;
   if(s.pending&&s.needsReplay)s.again=true;
  }
  if(domain==='ventas'&&typeof CustomEvent==='function')document.dispatchEvent(new CustomEvent('sisventas:commercial-write-confirmed'));
  return id;
 }
 async function prepare(domain,id,baseline,options){
  if(!['ventas','presupuestos'].includes(domain)||typeof id!=='string'||!id||/[.#$\[\]\/\x00-\x1f\x7f]/.test(id))throw Error('Registro inválido');
  const c=context(),revision=root.PERMISOS_ROLES?.[c.role]?.indiceRevision||0;
  if(!c.user||!c.uid)throw Error('Sesión requerida');
  if(c.user.uid!==c.uid)throw Error('Volvé a tu cuenta para modificar el registro');
  const rows=domain==='ventas'?root.ventasList:root.pptoData;
  // La ficha puede seguir abierta sin una lista montada. Sólo orienta la lectura SDK.
  const selected=domain==='presupuestos'&&options?.conversionOriginal===true&&options.conversionHint?.fbKey===id&&options.conversionHint.responsableUid?options.conversionHint:null;
  const hint=baseline||selected||(Array.isArray(rows)?rows.find(r=>r?.fbKey===id):null);
  // La edición protegida relee el original dentro de save y exige igualdad completa.
  // La lista sólo ahorra la preparación previa, nunca sustituye esa transacción.
  if(domain==='presupuestos'&&options?.guardedBudget===true&&baseline?.fbKey===id&&
     !root._impersonacionOriginal&&root.navigator?.onLine!==false&&root.fbDB&&
     root.tienePermiso?.('presupuestos.editar',{presupuesto:baseline})===true&&
     (c.role==='admin'||baseline.responsableUid===c.uid)&&typeof baseline.responsableUid==='string'&&
     baseline.responsableUid&&Number.isSafeInteger(baseline.responsableRevision)&&baseline.responsableRevision>0&&
     !subscriptions.get(domain)?.pending&&!accessBlocked.has(domain)){
   const record=cachedRecords(domain)?.[id];
   if(record&&!['_svListSummary','_svPagedSummary','_svPagedCollectionRecord','_svPageRow'].some(k=>record[k]||baseline[k])&&
      root.SVGuardedWrites?.equal?.(clean(record),clean(baseline)))return {record,baseline:clean(record)};
  }
  let current,original;
  // Un documento ya vinculado sólo necesita una lectura puntual bajo las
  // reglas del usuario. No toma un lease financiero ni escribe identidad.
  // El indicio local elige el camino; nunca sustituye la respuesta autorizada.
  if(typeof hint?.responsableUid==='string'&&hint.responsableUid&&root.fbDB&&typeof root.fbRef==='function'&&typeof root.fbGet==='function'){
   if(root.navigator?.onLine===false)throw Error('Sin conexión. Volvé a intentar cuando tengas Internet.');
   const db=root.fbDB,snapshot=await root.fbGet(root.fbRef(db,'sisventas/'+domain+'/'+id));
   if(!valid(c)||revision!==(root.PERMISOS_ROLES?.[c.role]?.indiceRevision||0))throw Error('La sesión cambió');
   current=snapshot.val();
   if(!current||typeof current!=='object'||Array.isArray(current))throw Error('Registro no disponible');
   if(current.responsableUid){
    if(c.role!=='admin'&&current.responsableUid!==c.uid)throw Error('Este registro no está asignado a tu cuenta');
    if(domain==='presupuestos'&&options?.conversionOriginal===true){
     let consumed=false;
     original=()=>{
      if(consumed||!valid(c)||db!==root.fbDB||revision!==(root.PERMISOS_ROLES?.[c.role]?.indiceRevision||0))throw Error('La sesión cambió');
      consumed=true;
      return snapshot.val();
     };
    }
   }else current=null; // Sólo el circuito histórico puede vincular identidad.
  }
  if(!current)current=(await request(domain,'preparar',{id})).record;
  if(!valid(c)||revision!==(root.PERMISOS_ROLES?.[c.role]?.indiceRevision||0))throw Error('La sesión cambió');
  const metadata=['responsableUid','responsableNombre','responsableRol','responsableRevision','responsableActualizadoEn','creadorOriginalUid','creadorOriginalNombre','creadoEn','audit'],base=baseline?clean(baseline):null;
  if(base)for(const k of metadata){if(current[k]!==undefined)base[k]=current[k];}
  return {record:current,baseline:base,...(original?{conversionOriginal:original}:{})};
 }
 async function assign(domain,record,uid){const result=await request(domain,'reasignar',{id:record.fbKey,uid,revision:Number(record.responsableRevision||0),owner:record.responsableUid||''});refresh(domain);return result.record;}
 document.addEventListener('sisventas:session-ended',stop);document.addEventListener('visibilitychange',refreshVisible);document.addEventListener('sisventas:page-changed',refreshDeferred);root.addEventListener?.('online',refreshVisible);root.addEventListener?.('sisventas:connection-restored',refreshVisible);root.addEventListener?.('sisventas:connection-lost',()=>{for(const controller of readControllers)controller.abort();});
 root.SVCommercialOwnership={rememberConversion,takeConversion,onValue,request,refresh,stop,stopDomain,contextChanged,belongs,cachedRecords,author,stamp,clean,prepare,assign,captureWriteContext,isWriteContext,confirmWrite,confirmDelete,options:async domain=>(await request(domain,'opciones')).users};
})(window);
