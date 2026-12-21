(function(root){
 'use strict';
 const iso=v=>{const s=String(v||'').trim(),m=s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);return m?m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0'):/^\d{4}-\d{2}-\d{2}$/.test(s)?s:'';};
 const immutable=['creadaPor','creadaPorRol','creadaPorUid','creadoPor','creadoPorUid','createdBy','usuario','ts','creadoEn','creadorOriginalUid','creadorOriginalNombre','responsableUid','responsableNombre','responsableRol','responsableRevision','responsableActualizadoEn'];
 function preserve(changes,baseline){const out=root.SVCommercialOwnership.clean(root.SVCommissionGeneration?.preserveCosts(changes,baseline)||changes);if(changes?.fbKey)out.fbKey=changes.fbKey;if(!baseline)return out;for(const k of immutable){if(Object.hasOwn(baseline,k))out[k]=baseline[k];else delete out[k];}const manual=out.fechaCambioManual&&out.fechaCambioManual.anterior===iso(baseline.fecha)&&out.fechaCambioManual.nueva===iso(out.fecha);if(!manual){out.fecha=baseline.fecha;if(baseline.fechaOrden)out.fechaOrden=baseline.fechaOrden;else delete out.fechaOrden;}if(out.audit){const current=Object.values(baseline.audit||{}),seen=new Set(current.map(a=>JSON.stringify(a)));out.audit=current.concat(Object.values(out.audit).filter(a=>!seen.has(JSON.stringify(a))));}return out;}
 const dateDecisions=new WeakMap();
 async function dateChoice(type){
  const id=type==='venta'?'venta-fecha':'pp-fecha',editor=type==='venta'?'_ventaEditandoOriginal':'_pptoEditorBase';
  const input=document.getElementById(id),base=root[editor],value=iso(input?.value)||iso(base?.fecha)||root.svFechaLocalISO();
  const previous=input&&dateDecisions.get(input);
  if(!base||value===iso(base.fecha)){if(input)dateDecisions.delete(input);return {value};}
  if(!input)return null;
  const before=iso(base.fecha),uid=root.currentUserUid,db=root.fbDB,user=root.fbAuth?.currentUser;
  const check=root.svCapturarContextoOperacion?.();
  const signature=[uid,root.currentRole,root._svOperacionesSesionEpoch,root.PERMISOS_ROLES?.[root.currentRole]?.indiceRevision,root.location?.hash,before,value];
  const matches=entry=>entry.base===base&&entry.user===user&&entry.db===db&&entry.signature.every((part,i)=>part===signature[i]);
  if(previous&&!previous.invalidated&&matches(previous))return previous.task;
  if(previous?.pending){previous.invalidated=true;return null;}
  const entry={base,user,db,signature,pending:true};
  dateDecisions.set(input,entry);
  entry.task=Promise.resolve().then(async()=>{
   const current=()=>!entry.invalidated&&dateDecisions.get(input)===entry&&document.getElementById(id)===input&&root[editor]===base&&
    iso(base.fecha)===before&&iso(input.value)===value&&root.currentUserUid===uid&&root.fbDB===db&&root.fbAuth?.currentUser===user&&
    root.currentRole===signature[1]&&root._svOperacionesSesionEpoch===signature[2]&&
    root.PERMISOS_ROLES?.[root.currentRole]?.indiceRevision===signature[3]&&root.location?.hash===signature[4]&&(!check||check());
   if(!current())return null;
   const update=await root.svConfirm('Cambiaste la fecha de '+before+' a '+value+'. ¿Querés actualizar los productos con el catálogo actual o conservar los importes?',{titulo:'Cambio de fecha',textoAceptar:'Actualizar productos',textoCancelar:'Conservar importes'});
   if(!current())return null;
   if(update){if(type==='venta')root.actualizarValoresVenta();else root.actualizarValoresPpto();}
   entry.pending=false;
   return {value,event:{anterior:before,anteriorValor:base.fecha??null,nueva:value,actualizarProductos:update,actorUid:uid||'',fecha:new Date().toISOString()}};
  }).finally(()=>{if(entry.pending&&dateDecisions.get(input)===entry)dateDecisions.delete(input);});
  return entry.task;
 }
 function auditDate(record,choice){if(!choice?.event)return;record.fecha=choice.value;record.fechaOrden=choice.value;record.fechaCambioManual=choice.event;record.audit=Object.values(record.audit||{}).concat([{fecha:choice.event.fecha,usuario:root.currentUser||'Usuario',actorUid:root.currentUserUid||'',accion:'Fecha cambiada manualmente: '+choice.event.anterior+' → '+choice.event.nueva+(choice.event.actualizarProductos?' · productos actualizados desde catálogo':' · importes conservados')}]);}
 let loadingPeople=false;
 async function assignDialog(type,id){
  if(root.currentRole!=='admin')throw Error('Solo el administrador puede reasignar');
  const record=(type==='presupuesto'?root.pptoData:root.ventasList).find(r=>String(r.fbKey||r.id)===String(id));if(!record)return;
  if(loadingPeople||document.querySelector?.('dialog.sv-commercial-assignment'))return;
  const domain=type==='presupuesto'?'presupuestos':'ventas';
  const trigger=document.activeElement,originalUrl=root.location?.href;
  const current=root.svCapturarContextoOperacion?.()||(()=>true);
  const pending=document.createElement('div');
  pending.setAttribute('role','status');
  pending.style.cssText='position:fixed;bottom:18px;right:18px;padding:10px 16px;border-radius:10px;background:var(--bg2);color:var(--text);z-index:99999';
  pending.textContent='Consultando responsables…';
  loadingPeople=true;
  document.body.append(pending);
  let users;
  try{users=await root.SVCommercialOwnership.options(domain);}
  catch(e){if(current())root.notify(e.message);return;}
  finally{pending.remove();loadingPeople=false;}
  if(!current()||root.currentRole!=='admin'||root.location?.href!==originalUrl||trigger?.isConnected===false||
     !(type==='presupuesto'?root.pptoData:root.ventasList).includes(record))return;
  const dialog=document.createElement('dialog');dialog.className='sv-dialogo-sistema sv-commercial-assignment';dialog.style.cssText='background:var(--bg2);color:var(--text);border:1px solid var(--border);border-radius:14px;padding:22px;margin:auto;position:fixed;inset:0;max-height:calc(100dvh - 40px);overflow:auto;width:min(440px,calc(100vw - 32px))';
  const title=document.createElement('h3');title.textContent='Asignar '+(type==='presupuesto'?'presupuesto':'venta');const info=document.createElement('p');info.textContent='Creado por '+root.SVCommercialOwnership.author(record)+'. El creador y las comisiones se conservan.';info.style.cssText='color:var(--text2);font-size:13px';
  const label=document.createElement('label');label.textContent='Responsable';const select=document.createElement('select');select.className='search-input';select.setAttribute('aria-label','Nuevo responsable');select.style.cssText='display:block;width:100%;margin:8px 0 18px';select.disabled=true;label.append(select);
  const status=document.createElement('p');status.setAttribute('role','status');status.textContent='Cargando personas habilitadas…';const footer=document.createElement('div');footer.style.cssText='display:flex;justify-content:flex-end;gap:10px;margin-top:20px';
  const cancel=document.createElement('button');cancel.className='btn';cancel.textContent='Cancelar';cancel.onclick=()=>dialog.close();const save=document.createElement('button');save.className='btn btn-primary';save.textContent='Asignar';save.disabled=true;footer.append(cancel,save);dialog.append(title,info,label,status,footer);document.body.append(dialog);const overflow=document.body.style.overflow;document.body.style.overflow='hidden';let released=false;const release=()=>{if(!released){document.body.style.overflow=overflow;released=true;}};cancel.onclick=()=>{release();dialog.close();dialog.remove();};dialog.addEventListener('cancel',release);dialog.addEventListener('close',()=>{release();dialog.remove();});
  try{select.append(new Option('Seleccionar persona',''));for(const u of users)select.append(new Option(u.nombre+' · '+u.rol,u.uid));select.value=record.responsableUid||record._svOwnerUid||'';select.disabled=false;const actual=record.responsableUid||'';const selectionState=()=>{const same=!!select.value&&select.value===actual;save.disabled=!select.value||same;const selected=users.find(u=>u.uid===select.value);status.textContent=!users.length?'No hay personas habilitadas':same?(selected?.nombre||record.responsableNombre||'Esta persona')+' ya es responsable. Elegí otra persona para cambiar.':!select.value?'Elegí una persona para asignar.':'Se asignará a '+(selected?.nombre||'la persona seleccionada')+'.';};select.onchange=selectionState;selectionState();dialog.showModal();select.focus();save.onclick=async()=>{if(!select.value||select.value===actual){selectionState();return;}save.disabled=true;select.disabled=true;status.textContent='Guardando…';try{const saved=await root.SVCommercialOwnership.assign(domain,record,select.value);Object.assign(record,saved);root.notify('Responsable actualizado');cancel.onclick();}catch(e){status.textContent=e.message;save.disabled=false;select.disabled=false;}};}catch(e){release();dialog.remove();root.notify(e.message);}
 }
 function transitionId(kind,key,cycle){
  const uid=root.currentUserUid,db=root.fbDB?.app?.options?.databaseURL;
  if(!db||!uid||root.fbAuth?.currentUser?.uid!==uid||!key||!['conversion','retorno'].includes(kind))throw Error('Revisá la sesión antes de continuar.');
  const slot='sv.transition.v1:'+JSON.stringify([db,uid,kind,key]);
  const scope=String(cycle||'');
  const storage=root.sessionStorage;
  if(!storage)throw Error('No se pudo conservar el intento.');
  const prior=JSON.parse(storage.getItem(slot)||'null');
  const id=prior?.cycle===scope?prior.id:root.crypto.randomUUID();
  if(typeof id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))throw Error('No se pudo identificar el intento.');
  const value=JSON.stringify({cycle:scope,id});
  storage.setItem(slot,value);
  if(storage.getItem(slot)!==value)throw Error('No se pudo conservar el intento.');
  return id;
 }
 function conversion(p,base,actor,stamp=Date.now(),intent){
  const author=root.SVCommercialOwnership.author(p),uid=p.creadorOriginalUid||p.creadaPorUid||p.creadoPorUid||p.empleadoUid||'',budgetId=p.id||base.presupuestoId||base.pptoOrigen||'Sin número';
  const event={tipo:'conversion_presupuesto_venta',fecha:new Date(stamp).toISOString(),ts:stamp,usuario:actor.nombre,actorUid:actor.uid||'',accion:'Presupuesto '+budgetId+' convertido en venta '+base.id+' · Creador original: '+author,presupuestoId:budgetId,presupuestoFbKey:base.presupuestoFbKey||'',ventaId:base.id,creadorOriginalNombre:author,creadorOriginalUid:uid};
  if(['aprobado_int','enviado','visto','aceptado'].includes(p.estado)){
   event.estadoPresupuestoAnterior=p.estado;
   event.camposConversion=['vistoEn','vistoPor','aceptadoEn','aceptadoPor'].filter(k=>!p[k]).join(',');
  }
  if(intent)Object.assign(event,{conversionId:intent.conversionId,ventaFbKey:intent.ventaFbKey});
  const venta={...base,...(intent?{conversionId:intent.conversionId}:{}),usuario:author,creadaPor:author,creadorOriginalNombre:author,creadorOriginalUid:uid,convertidaPor:actor.nombre,convertidaPorUid:actor.uid||'',convertidaEn:stamp,ts:stamp,creadoEn:stamp,audit:Object.values(base.audit||{}).concat([event])};
  for(const k of ['responsableUid','responsableNombre','responsableRol','responsableRevision']){if(Object.hasOwn(p,k))venta[k]=p[k];}
  return {venta,event};
 }
 function auditEntries(record){
  const entries=Object.values(record.audit||{}).slice();
  if(record._svConversionAudit&&!entries.some(e=>e.tipo==='conversion_presupuesto_venta'))entries.unshift(record._svConversionAudit);
  return entries;
 }
 function auditHTML(record){
  const entries=auditEntries(record),escape=root.escapeHTML;
  return entries.length?entries.map(e=>{
   const parsed=/^\d{4}-\d\d-\d\dT/.test(e.fecha||'')?new Date(e.fecha):null;
   const date=parsed&&Number.isFinite(parsed.getTime())?parsed.toLocaleString('es-AR'):e.fecha||'';
   return '<div style="font-size:12px;color:var(--text3);padding:4px 0;border-bottom:.5px solid var(--border)">'+escape(date)+' · '+escape(e.usuario||'')+' — '+escape(e.accion||'')+'</div>';
  }).join(''):'<div style="font-size:12px;color:var(--text3)">Sin modificaciones registradas</div>';
 }
 root.SVCommercialDocument={iso,preserve,dateChoice,auditDate,assignDialog,transitionId,conversion,auditEntries,auditHTML};
 root.abrirReasignacionComercial=assignDialog;
})(window);
