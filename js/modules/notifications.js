(function initNotifications(global){
  'use strict';
  function svEsc(v){ if(typeof escapeHTML==='function') return escapeHTML(v); return String(v||'').replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];}); }
  function svLocalISO(date){
    var d=date instanceof Date?date:new Date();
    return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
  }
  function svToday(){ return svLocalISO(new Date()); }
  function sessionContext(){
    if(typeof global.obtenerContextoSesionSisVentas==='function'){
      return global.obtenerContextoSesionSisVentas()||{};
    }
    return { usuario:global.currentUserName||global.currentUser||'', rol:global.currentRole||'', email:global.currentUserEmail||'' };
  }
  function svCurrentUserName(){ var ctx=sessionContext(); return String(ctx.usuario||ctx.email||'Sistema'); }
  // Las acciones son datos, nunca código. La compatibilidad reconoce solo las
  // cinco formas que generaba el cliente anterior, sin evaluar expresiones.
  function accionNotificacion(accion){
    if(!accion||typeof accion!=='object')return null;
    if(Object.prototype.hasOwnProperty.call(accion,'tipo')){
      if(['presupuesto','ot','gasto'].includes(accion.tipo))return typeof accion.id==='string'&&accion.id.length>0&&accion.id.length<=512?{tipo:accion.tipo,id:accion.id}:null;
      return ['cuentacorriente','horas-extra'].includes(accion.tipo)?{tipo:accion.tipo}:null;
    }
    if(typeof accion.fn!=='string')return null;
    var match=/^(abrirPresupuestoDesdeNotificacion|abrirOTDesdeNotificacion|abrirGastoDesdeNotificacion)\('([^'\\\r\n]{1,512})'\)$/.exec(accion.fn);
    if(match)return {tipo:{abrirPresupuestoDesdeNotificacion:'presupuesto',abrirOTDesdeNotificacion:'ot',abrirGastoDesdeNotificacion:'gasto'}[match[1]],id:match[2]};
    if(accion.fn==='abrirPanelAprobacionHsExtra()')return {tipo:'horas-extra'};
    if(accion.fn==="showPage('cuentacorriente',document.querySelector('[onclick*=cuentacorriente]'))")return {tipo:'cuentacorriente'};
    return null;
  }
  function ejecutarAccionNotificacion(accion){
    var destino=accionNotificacion(accion);
    if(!destino){global.notify?.('La acción de esta notificación no está disponible.');return false;}
    try{
      if(destino.tipo==='cuentacorriente'){
        if(typeof global.showPage!=='function')throw Error('Destino no disponible');
        global.showPage('cuentacorriente',document.querySelector('[onclick*=cuentacorriente]'));
      }else{
        var nombre={presupuesto:'abrirPresupuestoDesdeNotificacion',ot:'abrirOTDesdeNotificacion',gasto:'abrirGastoDesdeNotificacion','horas-extra':'abrirPanelAprobacionHsExtra'}[destino.tipo];
        if(typeof global[nombre]!=='function')throw Error('Destino no disponible');
        if(destino.tipo==='horas-extra')global[nombre]();else global[nombre](destino.id);
      }
      return true;
    }catch(_){global.notify?.('No se pudo abrir el destino de la notificación.');return false;}
  }
  function notifPermitidaTecnico(n){
    var txt=[n.tipo,n.titulo,n.title,n.descripcion,n.mensaje,n.body,n.modulo,n.categoria].join(' ').toLowerCase();
    var bloqueadas=['stock','presupuesto','iva','deuda','caja','tesorer','factur','proveedor','orden de compra','compra','cliente con saldo','vencimiento presupuesto'];
    if(bloqueadas.some(function(x){return txt.indexOf(x)>=0;})) return false;
    var permitidas=['ot','orden de trabajo','reclamo','soporte','garant','pago','pagado','hora extra','hs extra','comision','comisión','asignad','tecnico','técnico'];
    return permitidas.some(function(x){return txt.indexOf(x)>=0;});
  }
  function notifSource(){
    var source=typeof global.obtenerNotificacionesSisVentas==='function'
      ? global.obtenerNotificacionesSisVentas()
      : (Array.isArray(global.todasNotifs)?global.todasNotifs:[]);
    if(!Array.isArray(source)) source=[];
    var tecnico=global.SisVentas&&global.SisVentas.Access&&global.SisVentas.Access.is('tecnico');
    return tecnico?source.filter(notifPermitidaTecnico):source;
  }
  function avisosPresupuestosPendientes(){
    if(global.SV_BUDGET_NOTICES_LOCAL!==true)return false;
    if(typeof global.permisoModulo==='function'&&global.permisoModulo('presupuesto')!==true)return false;
    try{var view=global._svBudgetNoticeConsumerHost?.peek();return !(view?.complete===true&&Array.isArray(view.rows));}catch(_){return true;}
  }
  // Notificaciones: urgent filter + estados persistidos por usuario
  function currentIdentity(){
    var ctx=sessionContext();
    var authEmail = global.fbAuth && global.fbAuth.currentUser && global.fbAuth.currentUser.email;
    var id = ctx.email || authEmail || ctx.usuario || global.currentUserName || 'local';
    return String(id || 'local').toLowerCase();
  }
  function notifStorageKey(){
    var u = currentIdentity().replace(/[^a-z0-9]+/g,'_');
    var db=global.fbDB?.app?.options?.databaseURL,uid=global.fbAuth?.currentUser?.uid;
    if(db&&uid)return 'sv_notif_state_v4_'+JSON.stringify([db,uid,currentIdentity()]);
    return 'sv_notif_state_v3_' + u;
  }
  function nKey(id){ return String(id||'').replace(/[.#$\[\]/]/g,'_'); }
  function loadState(){ try{return JSON.parse(localStorage.getItem(notifStorageKey())||'{}')||{};}catch(e){return {};} }
  function saveState(st){ try{localStorage.setItem(notifStorageKey(), JSON.stringify(st||{}));}catch(e){} }
  var notifState=loadState();
  var notifStateUnsubscribe=null;
  var notifStateUser='';
  var notifSyncEpoch=0, notifMigrationAttempts=new Set();
  var avisoCriticoTimer=null;
  var avisoCriticoGestion=null;
  var avisoCriticoLote=null;
  var avisosCriticosActuales={};
  var avisoCriticoObserver=null;
  function getN(id){
    var estado=notifState[nKey(id)]||{};
    // "Recordar mañana" deja de ser una posposición al comenzar el día
    // elegido. Antes la tarjeta volvía a la lista, pero el aviso central seguía
    // leyéndola como pospuesta y la retiraba al llegar la sincronización remota.
    if(estado.estado==='pospuesta'&&estado.reaparece&&estado.reaparece<=svToday()){
      return Object.assign({},estado,{estado:'',reaparecida:true});
    }
    return estado;
  }
  function stateTime(value){ var t=Date.parse(value&&value.updatedAt||''); return isNaN(t)?0:t; }
  function refreshNotifUI(){
    if(typeof renderNotificaciones==='function') renderNotificaciones((document.getElementById('notif-filtro')||{}).value||'');
    if(typeof actualizarBadgeNotif==='function') actualizarBadgeNotif();
    programarAvisoCriticoPresupuesto();
  }

  function avisosCriticosPendientes(){
    return notifSource().filter(function(n){ return esAvisoCriticoPresupuesto(n)&&visibleNotif(n,'')&&!getN(n.id).estado; });
  }

  function iniciarLoteAvisosCriticos(){
    if(!avisoCriticoLote){
      avisoCriticoLote={ total:avisosCriticosPendientes().length, atendidos:0 };
    }
    return avisoCriticoLote;
  }

  function avanzarLoteAvisosCriticos(){
    var lote=iniciarLoteAvisosCriticos();
    lote.atendidos=Math.min(lote.total,lote.atendidos+1);
  }

  function reanudarColaAvisosCriticos(){
    if(!avisoCriticoGestion) return;
    avisoCriticoGestion=null;
    if(!avisosCriticosPendientes().length) avisoCriticoLote=null;
    programarAvisoCriticoPresupuesto();
  }

  window.reanudarColaAvisosImportantes=reanudarColaAvisosCriticos;

  function esAvisoCriticoPresupuesto(n){
    var id=String(n&&n.id||'');
    // Toda notificación marcada como urgente debe interrumpir visualmente.
    // Los presupuestos aprobados también se anuncian aunque no sean urgentes,
    // porque requieren que el administrativo continúe el circuito comercial.
    return !!(n&&n.urgente) || id.indexOf('ppto_aprob_')===0 || id.indexOf('ppto_aprobado_int_')===0;
  }
  function programarAvisoCriticoPresupuesto(){
    clearTimeout(avisoCriticoTimer);
    avisoCriticoTimer=setTimeout(mostrarAvisoCriticoPresupuesto,450);
  }
  function avisoCriticoCardId(id){ return 'sv-important-alert-'+nKey(id); }
  function quitarTarjetaAvisoCritico(id){
    var tarjeta=document.getElementById(avisoCriticoCardId(id));
    if(tarjeta) tarjeta.remove();
    delete avisosCriticosActuales[String(id||'')];
    var stack=document.getElementById('sv-important-alert-stack');
    if(stack&&!stack.children.length) stack.remove();
  }
  function mostrarAvisoCriticoPresupuesto(){
    // Retirar el formato central legado. Los avisos importantes viven en la
    // pila del Dashboard, uno debajo del otro, sin bloquear el trabajo del usuario.
    var modalLegado=document.getElementById('modal-aviso-critico-presupuesto');
    if(modalLegado) modalLegado.remove();
    var paginaActiva=document.querySelector('.page.active');
    // La pila es un recordatorio general del Dashboard. Una vez que el usuario
    // abre la accion relacionada, no debe tapar el presupuesto, producto, OT ni
    // ningun otro espacio de trabajo. Ocultarla no cambia su estado: las alertas
    // pendientes vuelven a mostrarse cuando se regresa al Dashboard.
    if(!paginaActiva||paginaActiva.id!=='page-dashboard'){
      var stackFueraDashboard=document.getElementById('sv-important-alert-stack');
      if(stackFueraDashboard) stackFueraDashboard.remove();
      return;
    }
    var ctx=sessionContext();
    if(!ctx.usuario||!ctx.rol||document.getElementById('modal-comunicado-global')){
      if(document.getElementById('modal-comunicado-global')) programarAvisoCriticoPresupuesto();
      return;
    }
    var pendientes=avisosCriticosPendientes();
    var vigentes=new Set(pendientes.map(function(n){return String(n.id);}));
    pendientes.forEach(function(aviso){ avisosCriticosActuales[String(aviso.id)]=aviso; });
    Object.keys(avisosCriticosActuales).forEach(function(id){
      if(getN(id).estado||(/^ppto_aprob(?:ado_int)?_/.test(id)&&!vigentes.has(id))) quitarTarjetaAvisoCritico(id);
    });
    var avisos=Object.keys(avisosCriticosActuales).map(function(id){return avisosCriticosActuales[id];}).filter(Boolean);
    if(!avisos.length){ avisoCriticoLote=null; return; }
    var stack=document.getElementById('sv-important-alert-stack');
    if(!stack){
      stack=document.createElement('div');
      stack.id='sv-important-alert-stack';
      stack.className='sv-action-alert-stack sv-important-alert-stack';
      stack.setAttribute('aria-live','assertive');
      // Reservar espacio real incluso con varias urgencias. Sólo el operador
      // puede abrirlas o marcarlas como leídas.
      stack.setAttribute('role','region');
      stack.setAttribute('aria-label','Avisos importantes');
      stack.tabIndex=0;
      Object.assign(stack.style,{
        position:'static',zIndex:'auto',width:'100%',boxSizing:'border-box',
        maxHeight:'min(35vh, 320px)',overflowY:'auto',pointerEvents:'auto',
        gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,320px),1fr))',
        gridAutoRows:'max-content',marginBottom:'12px'
      });
      // Los avisos llegan después del primer render. Mantener en su lugar
      // los controles ya visibles y el par Agenda + gráficos de sales-dashboard.
      paginaActiva.appendChild(stack);
    }
    avisos.forEach(function(aviso){
      if(document.getElementById(avisoCriticoCardId(aviso.id))) return;
      var aprobado=String(aviso.id).indexOf('ppto_aprobado_int_')===0;
      var tarjeta=document.createElement('section');
      tarjeta.id=avisoCriticoCardId(aviso.id);
      tarjeta.dataset.notificacionId=String(aviso.id);
      tarjeta.className='sv-action-alert sv-important-alert '+(aprobado?'is-success':(aviso.urgente?'is-urgent':''));
      tarjeta.innerHTML=
        '<div class="sv-action-alert-icon"><i class="ti '+svEsc(aviso.icono||'ti-bell')+'"></i></div>'+
        '<div class="sv-action-alert-content">'+
          '<div class="sv-action-alert-heading"><span>'+(aviso.urgente?'Urgente':'Aviso importante')+'</span></div>'+
          '<div class="sv-action-alert-title">'+svEsc(aviso.titulo||'Notificación importante')+'</div>'+
          '<div class="sv-action-alert-meta">'+svEsc(aviso.sub||'')+'</div>'+
          (accionNotificacion(aviso.accion)?'<div class="sv-action-alert-actions"><button type="button" class="btn btn-sm btn-primary sv-important-alert-open"><i class="ti ti-external-link"></i> '+svEsc(aviso.accion.label||'Abrir')+'</button></div>':'')+
        '</div>'+
        '<button type="button" class="sv-action-alert-close" aria-label="Marcar como leída y cerrar" title="Marcar como leída"><i class="ti ti-x"></i></button>';
      var actual=capturarSesionNotif(),epoch=notifSyncEpoch;
      function vigente(){return epoch===notifSyncEpoch&&actual()&&document.getElementById(tarjeta.id)===tarjeta;}
      tarjeta.querySelector('.sv-action-alert-close').addEventListener('click',function(){ if(vigente())window.notifAvisoCriticoEntendido(aviso.id); });
      var abrir=tarjeta.querySelector('.sv-important-alert-open');
      if(abrir) abrir.addEventListener('click',function(){ if(vigente())window.notifAvisoCriticoAbrir(aviso.id); });
      stack.appendChild(tarjeta);
    });
  }
  var syncCurrent=null, limpiezaActual=null, listaVigente=null;
  function capturarSesionNotif(){
    var uid=global.currentUserUid,user=global.fbAuth?.currentUser,db=global.fbDB,key=notifStorageKey(),identity=currentIdentity(),role=sessionContext().rol;
    var revision=global.PERMISOS_ROLES?.[role]?.indiceRevision,epoch=global._svOperacionesSesionEpoch,view=global._impersonacionOriginal;
    return function(){
      return uid===global.currentUserUid&&user===global.fbAuth?.currentUser&&db===global.fbDB&&key===notifStorageKey()&&identity===currentIdentity()&&role===sessionContext().rol
        &&revision===global.PERMISOS_ROLES?.[role]?.indiceRevision&&epoch===global._svOperacionesSesionEpoch&&view===global._impersonacionOriginal;
    };
  }
  function iniciarSyncNotificaciones(){
    if(syncCurrent&&!syncCurrent())window.detenerSyncNotificaciones();
    if(global._impersonacionOriginal||global.fbAuth&&!global.fbAuth.currentUser)return;
    var identity=currentIdentity();
    if(!identity||identity==='local'||!global.fbDB||!global.fbOnValue) return;
    var userKey=nKey(identity);
    if(notifStateUser===userKey&&typeof notifStateUnsubscribe==='function') return;
    if(typeof notifStateUnsubscribe==='function') notifStateUnsubscribe();
    var current=syncCurrent=capturarSesionNotif();
    notifStateUser=userKey;
    var epoch=++notifSyncEpoch, authUser=global.fbAuth&&global.fbAuth.currentUser;
    notifMigrationAttempts=new Set();
    function vigente(){return epoch===notifSyncEpoch&&notifStateUser===userKey&&current();}
    notifState=loadState();
    var ref=global.fbRef(global.fbDB,'sisventas/notificaciones_estado/'+userKey);
    var cancelled=false;
    var unsubscribe=global.fbOnValue(ref,function(snapshot){
      if(!vigente())return;
      var remote=snapshot.val()||{}, merged={}, pending={};
      Object.keys(Object.assign({},notifState,remote)).forEach(function(key){
        var localValue=notifState[key], remoteValue=remote[key];
        if(!remoteValue||(localValue&&stateTime(localValue)>stateTime(remoteValue))){ merged[key]=localValue; if(localValue) pending[key]=localValue; }
        else merged[key]=remoteValue;
      });
      notifState=merged;
      saveState(notifState);
      var nuevos={};
      Object.keys(pending).forEach(function(key){var fingerprint=key+'|'+JSON.stringify(pending[key]);if(!notifMigrationAttempts.has(fingerprint)){notifMigrationAttempts.add(fingerprint);nuevos[key]=pending[key];}});
      // Un rollback por permisos/red no vuelve a publicar la misma versión local.
      // La transacción conserva cualquier decisión más reciente de otro dispositivo.
      if(authUser&&Object.keys(nuevos).length&&global.fbRunTransaction) global.fbRunTransaction(ref,function(actual){
        if(!vigente())return;
        var next=Object.assign({},actual||{}),changed=false;
        Object.keys(nuevos).forEach(function(key){if(!next[key]||stateTime(nuevos[key])>stateTime(next[key])){next[key]=nuevos[key];changed=true;}});
        return changed?next:undefined;
      },{applyLocally:false}).catch(function(error){if(vigente())console.warn('[Notificaciones] No se pudo migrar estado local',error);});
      refreshNotifUI();
    },function(error){cancelled=true;if(vigente()){notifSyncEpoch++;notifStateUnsubscribe=null;console.error('[Notificaciones] Error de sincronización',error);}});
    if(!cancelled&&vigente())notifStateUnsubscribe=unsubscribe;else unsubscribe?.();
  }
  window.iniciarSyncNotificaciones=iniciarSyncNotificaciones;
  window.detenerSyncNotificaciones=function(){
    global.svCloseBell?.();
    clearTimeout(avisoCriticoTimer);
    avisoCriticoTimer=null;
    var aviso=document.getElementById('modal-aviso-critico-presupuesto');
    if(aviso) aviso.remove();
    document.getElementById('notif-lista')?.replaceChildren?.();
    for(const id of ['notif-count-label','notif-badge']){var node=document.getElementById(id);if(node)node.textContent='';}
    var stack=document.getElementById('sv-important-alert-stack');
    if(stack) stack.remove();
    if(typeof notifStateUnsubscribe==='function'){
      try{ notifStateUnsubscribe(); }catch(e){}
    }
    notifStateUnsubscribe=null;
    listaVigente=()=>false;
    syncCurrent=limpiezaActual=leyendo=null;
    notifStateUser='';
    notifSyncEpoch++;notifMigrationAttempts=new Set();
    notifState={};
    avisoCriticoGestion=null;
    avisoCriticoLote=null;
    avisosCriticosActuales={};
  };

  document.addEventListener('sisventas:session-ended',window.detenerSyncNotificaciones);
  for(const event of ['session-changed','database-changed','role-changed','permissions-changed']){
    document.addEventListener('sisventas:'+event,function(){
      global.svCloseBell?.();
      if((syncCurrent&&!syncCurrent())||(listaVigente&&!listaVigente()))window.detenerSyncNotificaciones();
    });
  }
  function vigilarAvisoCriticoPersistente(){
    if(avisoCriticoObserver||!global.MutationObserver||!document.documentElement) return;
    avisoCriticoObserver=new MutationObserver(function(){
      var faltante=Object.keys(avisosCriticosActuales).some(function(id){
        return !getN(id).estado&&!document.getElementById(avisoCriticoCardId(id));
      });
      if(!faltante) return;
      var ctx=sessionContext();
      if(!ctx.usuario||!ctx.rol||avisoCriticoGestion) return;
      // Ninguna reconstruccion de pagina o grilla puede cerrar silenciosamente
      // un aviso importante. Las acciones explicitas actualizan el estado antes
      // de que este observador reciba la mutacion.
      programarAvisoCriticoPresupuesto();
    });
    avisoCriticoObserver.observe(document.documentElement,{childList:true,subtree:true});
  }
  function setN(id, patch){
    if(global._impersonacionOriginal||global.fbAuth&&!global.fbAuth.currentUser||syncCurrent&&!syncCurrent())return;
    if(!patch.papelera)patch.papelera=null;
    iniciarSyncNotificaciones();
    var k=nKey(id);
    notifState[k]=Object.assign(notifState[k]||{},patch,{updatedAt:new Date().toISOString(),usuario:svCurrentUserName()});
    saveState(notifState);
    var identity=currentIdentity();
    if (window.fbDB && identity && identity !== 'local') {
      window.fbSet(window.fbRef(window.fbDB,'sisventas/notificaciones_estado/'+nKey(identity)+'/'+k),notifState[k]).catch(function(error){console.error('[Notificaciones] Error guardando estado',error);});
    }
    programarAvisoCriticoPresupuesto();
  }
  function esNotificacionGestionable(n){
    return !!(n&&n.accion&&(accionNotificacion(n.accion)||String(n.accion.fn||'').trim()));
  }
  function notificacionesPendientesParaLimpiar(){
    return notifSource().filter(function(n){
      var estado=getN(n.id).estado||'';
      return estado===''||estado==='leida';
    });
  }
  async function guardarEstadosNotificacionesEnLote(cambios){
    if(!cambios.length)return true;
    if(global._impersonacionOriginal||global.fbAuth&&!global.fbAuth.currentUser||syncCurrent&&!syncCurrent())return false;
    iniciarSyncNotificaciones();
    var current=capturarSesionNotif(),epoch=notifSyncEpoch,identity=currentIdentity();
    var ahora=new Date().toISOString(), usuario=svCurrentUserName(), remotos={};
    cambios.forEach(function(cambio){
      var k=nKey(cambio.id);
      remotos[k]=Object.assign({},notifState[k]||{},cambio.patch,{updatedAt:ahora,usuario:usuario});
    });
    if(global.fbDB&&global.fbUpdate&&identity&&identity!=='local'){
      try{await global.fbUpdate(global.fbRef(global.fbDB,'sisventas/notificaciones_estado/'+nKey(identity)),remotos);}
      catch(_){if(current()&&epoch===notifSyncEpoch)global.notify?.('No se pudo confirmar el cambio. Revisá la sincronización.');return false;}
    }
    if(!current()||epoch!==notifSyncEpoch)return false;
    for(const [key,value] of Object.entries(remotos)){
      if(!notifState[key]||stateTime(notifState[key])<=stateTime(value))notifState[key]=value;
    }
    saveState(notifState);
    return true;
  }
  function visibleNotif(n, filtro){
    var st = getN(n.id), estado = st.estado || '';
    if (filtro === 'pospuestas') return estado === 'pospuesta';
    if (filtro === 'resueltas') return estado === 'resuelta';
    if(filtro==='papelera')return estado==='archivada'&&st.papelera===true;
    if(estado==='archivada'&&st.papelera)return false;
    if (filtro === 'archivadas') return estado === 'archivada';
    if (filtro === 'urgente' && !n.urgente) return false;
    if (filtro && !['urgente','pospuestas','resueltas','archivadas'].includes(filtro) && n.tipo !== filtro) return false;
    if (estado === 'archivada' || estado === 'resuelta') return false;
    if (estado === 'pospuesta' && st.reaparece && st.reaparece > svToday()) return false;
    return true;
  }
  window.notifResolver = function(id){ setN(id,{estado:'resuelta'}); renderNotificaciones((document.getElementById('notif-filtro')||{}).value||''); if(typeof actualizarBadgeNotif==='function') actualizarBadgeNotif(); if(typeof notify==='function') notify('Marcada como resuelta. No se modificó el presupuesto ni la OT.'); };
  window.notifArchivar = function(id){ setN(id,{estado:'archivada'}); renderNotificaciones((document.getElementById('notif-filtro')||{}).value||''); if(typeof actualizarBadgeNotif==='function') actualizarBadgeNotif(); if(typeof notify==='function') notify('Archivada. Podés encontrarla con el filtro Archivadas.'); };
  window.notifPosponer = function(id,dias){ var d=new Date(); d.setDate(d.getDate()+(dias||1)); setN(id,{estado:'pospuesta',reaparece:svLocalISO(d)}); renderNotificaciones((document.getElementById('notif-filtro')||{}).value||''); if(typeof actualizarBadgeNotif==='function') actualizarBadgeNotif(); if(typeof notify==='function') notify('Oculta hasta mañana; volverá a aparecer automáticamente.'); };
  window.marcarLeida = function(id){ setN(id,{estado:'leida'}); renderNotificaciones((document.getElementById('notif-filtro')||{}).value||''); if(typeof actualizarBadgeNotif==='function') actualizarBadgeNotif(); };
  window.marcarNoLeida = function(id){ setN(id,{estado:'',reaparece:null}); renderNotificaciones((document.getElementById('notif-filtro')||{}).value||''); if(typeof actualizarBadgeNotif==='function') actualizarBadgeNotif(); if(typeof notify==='function') notify('Notificación marcada como no leída.'); };
  var leyendo=null;
  window.marcarTodasLeidas = async function(){if(document.getElementById('notif-filtro')?.value==='papelera')return;
    if(leyendo&&leyendo())return;
    var current=capturarSesionNotif();
    leyendo=current;
    try{
      var filtro=document.getElementById('notif-filtro')?.value||'';
      var cambios=notifSource().filter(n=>visibleNotif(n,filtro)&&getN(n.id).estado!=='leida').map(n=>({id:n.id,patch:{estado:'leida'}}));
      if(!await guardarEstadosNotificacionesEnLote(cambios)||!current())return;
      refreshNotifUI();
      global.notify?.('Notificaciones visibles marcadas como leídas');
    }finally{if(leyendo===current)leyendo=null;}
  };
  window.limpiarTodasNotificaciones = async function(){
    if(limpiezaActual&&limpiezaActual())return;
    var current=capturarSesionNotif(),epoch=notifSyncEpoch;
    var vigente=function(){return current()&&epoch===notifSyncEpoch;};
    var pendientes=notificacionesPendientesParaLimpiar();
    if(!pendientes.length){ if(typeof notify==='function') notify('No hay notificaciones pendientes para limpiar.'); return; }
    var paraManana=pendientes.filter(esNotificacionGestionable);
    var paraDesestimar=pendientes.filter(function(n){ return !esNotificacionGestionable(n); });
    var mensaje='Se limpiarán '+pendientes.length+' notificaciones. '+paraManana.length+' gestión'+(paraManana.length===1?'':'es')+' volverá'+(paraManana.length===1?'':'n')+' mañana y '+paraDesestimar.length+' aviso'+(paraDesestimar.length===1?'':'s')+' informativo'+(paraDesestimar.length===1?'':'s')+' se desestimará'+(paraDesestimar.length===1?'':'n')+'.';
    if(typeof global.svConfirm!=='function'||global._impersonacionOriginal)return;
    function snapshot(list){return JSON.stringify(list.map(n=>[n.id,n.accion,getN(n.id)]));}
    var before=snapshot(pendientes);
    limpiezaActual=vigente;
    try{
      if(!await global.svConfirm(mensaje)||!vigente()||before!==snapshot(notificacionesPendientesParaLimpiar()))return;
      var manana=new Date(); manana.setDate(manana.getDate()+1);
      var reaparece=svLocalISO(manana), cambios=[];
      paraManana.forEach(function(n){ cambios.push({id:n.id,patch:{estado:'pospuesta',reaparece:reaparece}}); });
      paraDesestimar.forEach(function(n){ cambios.push({id:n.id,patch:{estado:'resuelta',reaparece:null}}); });
      if(!await guardarEstadosNotificacionesEnLote(cambios)||!current()||limpiezaActual!==vigente)return;
      pendientes.forEach(function(n){ quitarTarjetaAvisoCritico(n.id); });
      avisoCriticoLote=null;
      refreshNotifUI();
      if(typeof notify==='function') notify(paraManana.length+' para mañana · '+paraDesestimar.length+' desestimadas');
    }finally{if(limpiezaActual===vigente)limpiezaActual=null;}
  };
  window.notifAbrirAccion = function(id){
    var n=notifSource().find(function(x){return x.id===id;});
    if(!n) return;
    setN(id,{estado:'leida'});
    ejecutarAccionNotificacion(n.accion);
  };
  window.notifAvisoCriticoEntendido=function(id){
    avanzarLoteAvisosCriticos();
    setN(id,{estado:'leida'});
    quitarTarjetaAvisoCritico(id);
    refreshNotifUI();
  };
  window.notifAvisoCriticoAbrir=function(id){
    var aviso=notifSource().find(function(item){return String(item&&item.id||'')===String(id||'');});
    if(!aviso) aviso=avisosCriticosActuales[String(id||'')];
    var paginaActiva=document.querySelector('.page.active');
    avisoCriticoGestion={
      id:String(id||''),
      origen:paginaActiva?String(paginaActiva.id||'').replace(/^page-/,''):'',
      destino:'',
      esperandoDestino:true
    };
    avanzarLoteAvisosCriticos();
    setN(id,{estado:'leida'});
    quitarTarjetaAvisoCritico(id);
    var actual=capturarSesionNotif(),gestion=avisoCriticoGestion;
    if(aviso)ejecutarAccionNotificacion(aviso.accion);
    setTimeout(function(){
      if(!actual()||gestion!==avisoCriticoGestion||!avisoCriticoGestion?.esperandoDestino) return;
      var activa=document.querySelector('.page.active');
      avisoCriticoGestion.destino=activa?String(activa.id||'').replace(/^page-/,''):avisoCriticoGestion.origen;
      avisoCriticoGestion.esperandoDestino=false;
    },250);
    refreshNotifUI();
  };
  window.abrirPresupuestoDesdeNotificacion = function(id){
    if(window.SV_BUDGET_NOTICES_LOCAL===true){if(window._svBudgetNoticeDetailHost)return window._svBudgetNoticeDetailHost.open(id);global.notify?.('No está disponible la apertura puntual de presupuestos.');return false;}
    var presupuesto = typeof global.buscarPptoPorRef==='function' ? global.buscarPptoPorRef(id) : null;
    if(typeof global.buscarPptoPorRef==='function' && !presupuesto){
      if(typeof notify==='function') notify('El presupuesto relacionado ya no está disponible.');
      return;
    }
    if(typeof global.svNavegarDirecto==='function') global.svNavegarDirecto('presupuesto',null,document.querySelector('[onclick*="presupuesto"]'));
    else showPage('presupuesto',document.querySelector('[onclick*="presupuesto"]'));
    // El detalle existe permanentemente en el DOM. Abrirlo en el mismo ciclo
    // evita mostrar primero la lista y reemplazarla 180 ms después.
    if(typeof verPpto==='function') verPpto((presupuesto&&(presupuesto.fbKey||presupuesto.id))||id);
    var contenido=document.querySelector('.content');
    if(contenido) contenido.scrollTop=0;
  };
  window.abrirOTDesdeNotificacion = function(id){
    if(typeof global.svNavegarDirecto==='function'){
      global.svNavegarDirecto('ordentrabajo',function(){ if(typeof verOT==='function') verOT(id); },document.querySelector('[onclick*="ordentrabajo"]'));
    }else{
      showPage('ordentrabajo',document.querySelector('[onclick*="ordentrabajo"]'));
      if(typeof verOT==='function') verOT(id);
    }
  };
  window.renderNotificaciones = function(filtro){
    filtro=filtro||'';
    var lista=document.getElementById('notif-lista'), lbl=document.getElementById('notif-count-label');
    if(!lista) return;
    var pendiente=avisosPresupuestosPendientes();
    lista.setAttribute?.('aria-busy',String(pendiente));
    listaVigente=capturarSesionNotif();
    var source=notifSource();
    var rows=source.filter(function(n){ return visibleNotif(n,filtro); });
    var nuevas=source.filter(function(n){ var st=getN(n.id); return visibleNotif(n,'') && !st.estado; });
    if(lbl) lbl.textContent = nuevas.length ? (nuevas.length + ' nueva' + (nuevas.length!==1?'s':'') + ' / ' + rows.length + ' visible' + (rows.length!==1?'s':'')) : (pendiente?'Avisos de presupuestos pendientes':rows.length?rows.length+' visibles · Sin nuevas':'Todo al día ✓');
    if(pendiente&&lbl&&nuevas.length)lbl.textContent+=' · Avisos de presupuestos pendientes';
    if(!rows.length&&pendiente){lista.textContent='Avisos de presupuestos pendientes de actualización.';return;}
    if(!rows.length){ lista.innerHTML='<div style="text-align:center;padding:40px 20px;color:var(--text3)"><i class="ti ti-checks" style="font-size:32px;display:block;margin-bottom:10px"></i><div style="font-size:14px;font-weight:500">Sin notificaciones</div><div style="font-size:12px;margin-top:4px">No hay pendientes para este filtro</div></div>'; return; }
    var colorMap={red:'var(--red)',amber:'var(--amber)',blue:'var(--blue)',green:'var(--green)',purple:'var(--purple)'};
    lista.innerHTML=rows.map(function(n){
      var st=getN(n.id), estado=st.estado||'nueva', c=colorMap[n.color]||'var(--text2)';
      var badge=st.papelera?'<span class="badge">Papelera</span>':estado==='pospuesta'?'<span class="badge b-amber">Pospuesta '+svEsc(st.reaparece||'')+'</span>':estado==='resuelta'?'<span class="badge b-green">Resuelta</span>':estado==='archivada'?'<span class="badge">Archivada</span>':estado==='leida'?'<span class="badge b-blue">Leída</span>':'<span class="badge b-red">Nueva</span>';
      var tieneAccion=!!accionNotificacion(n.accion);
      var attrs=' data-sv-notif-id="'+svEsc(n.id)+'"';
      var act=tieneAccion?'<button class="btn btn-sm" data-sv-notif-action="abrir"'+attrs+' title="Abrir el elemento relacionado">'+svEsc(n.accion.label||'Ver')+'</button>':'';
      var noLeida=estado==='leida'?'<button class="btn btn-sm" data-sv-notif-action="no-leida"'+attrs+' title="Volver a mostrarla como pendiente"><i class="ti ti-mail"></i> Marcar no leída</button>':'';
      return '<article class="sv-slide"'+attrs+'><span aria-hidden="true"><i class="ti ti-archive"></i> Archivar</span><span aria-hidden="true"><i class="ti ti-trash"></i> Eliminar</span><div class="sv-slide-face" '+(tieneAccion?'data-sv-notif-action="abrir"'+attrs+' title="Abrir el elemento relacionado"':'')+' style="background:var(--bg2);border:0.5px solid '+(n.urgente?'var(--red)':'var(--border)')+';border-radius:var(--radius-lg);padding:14px 16px;margin-bottom:8px;display:flex;gap:12px;align-items:flex-start;opacity:'+(estado==='leida'||estado==='pospuesta'?'.75':'1')+';cursor:'+(tieneAccion?'pointer':'default')+'">'+
        '<i class="ti '+svEsc(n.icono||'ti-bell')+'" style="font-size:20px;color:'+c+';flex-shrink:0;margin-top:2px"></i>'+
        '<div style="flex:1;min-width:0"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><strong style="font-size:13px;color:'+c+'">'+svEsc(n.titulo||'Notificación')+'</strong>'+badge+(n.urgente?'<span class="badge b-red">Urgente</span>':'')+'</div><div style="font-size:12px;color:var(--text2);line-height:1.4;margin-top:4px">'+svEsc(n.sub||'')+'</div><div style="font-size:11px;color:var(--text3);margin-top:6px">'+svEsc(n.tiempo||'')+'</div></div>'+
        '<div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end">'+(estado==='archivada'?'<button class="btn btn-sm" data-sv-notif-action="no-leida"'+attrs+'>Restaurar</button>':act+noLeida+'<button class="btn btn-sm" data-sv-notif-action="posponer"'+attrs+' title="Ocultar hasta mañana y mostrarla nuevamente"><i class="ti ti-clock"></i> Recordar mañana</button><button class="btn btn-sm" data-sv-notif-action="resolver"'+attrs+' title="Quitar de pendientes sin modificar el elemento relacionado"><i class="ti ti-check"></i> Marcar resuelta</button><button type="button" class="btn btn-sm sv-hint" aria-label="Mostrar cómo deslizar" title="Deslizá a la derecha para archivar o a la izquierda para eliminar"><i class="ti ti-dots"></i></button>')+'</div></div></article>';
    }).join('');
  };
  document.addEventListener('click',function(event){
    var target=event.target?.closest?.('[data-sv-notif-action]'),list=document.getElementById('notif-lista');
    if(!target||!list?.contains(target))return;
    if(listaVigente&&!listaVigente()){list.replaceChildren?.();return;}
    var id=target.getAttribute('data-sv-notif-id'),action=target.getAttribute('data-sv-notif-action');
    if(!notifSource().some(function(n){return String(n.id)===id;}))return;
    event.stopPropagation();
    if(action==='abrir')global.notifAbrirAccion(id);
    else if(action==='no-leida')global.marcarNoLeida(id);
    else if(action==='posponer')global.notifPosponer(id,1);
    else if(action==='resolver')global.notifResolver(id);
    else if(action==='archivar')global.notifArchivar(id);
  });
  function gestures(root,current){
 if(!root?.addEventListener)return
 let drag,blocked,until=0
 const row=e=>e.target.closest('.sv-slide')
 function act(r,trash){
  const id=r.dataset.svNotifId
  if(!current()||!r?.isConnected||!r.querySelector('.sv-hint')||!notifSource().some(n=>String(n.id)===id))return
  if(!trash)return global.notifArchivar(id)
  setN(id,{estado:'archivada',papelera:true})
  refreshNotifUI()
  if(typeof notify==='function')notify('Aviso enviado a Papelera. Podés restaurarlo desde el filtro.')
 }
 root.addEventListener('click',e=>{
  const r=row(e)
  if(!r)return
  if(r===blocked&&performance.now()<until){e.preventDefault();e.stopPropagation();return}
  if(!e.target.closest('.sv-hint'))return
  e.preventDefault();e.stopPropagation()
  r.classList.remove('demo');void r.offsetWidth;r.classList.add('demo')
 },true)
 root.addEventListener('animationend',e=>row(e)?.classList.remove('demo'))
 root.addEventListener('keydown',e=>{
  if(!e.target.closest('.sv-hint')||!['ArrowRight','ArrowLeft'].includes(e.key)||e.repeat)return
  e.preventDefault();e.stopPropagation();act(row(e),e.key==='ArrowLeft')
 })
 root.addEventListener('pointerdown',e=>{
  const r=row(e)
  if(!e.isPrimary||e.button!==0||!r?.querySelector('.sv-hint')||e.target.closest('button:not([data-b=open]),a,input,select'))return
  r.classList.remove('demo')
  drag={r,face:r.querySelector('.sv-slide-face'),x:e.clientX,y:e.clientY,id:e.pointerId,user:currentIdentity(),limit:Math.min(132,Math.max(76,r.clientWidth*.26))}
 })
 root.addEventListener('pointermove',e=>{
  const d=drag;if(!d||d.id!==e.pointerId)return
  const x=e.clientX-d.x,y=e.clientY-d.y
  if(!d.active){
   if(Math.max(Math.abs(x),Math.abs(y))<10)return
   if(Math.abs(x)<Math.abs(y)*1.5){drag=null;return}
   d.face.setPointerCapture(e.pointerId);d.active=true;d.face.style.transition='none'
  }
  d.r.classList.toggle('ready',Math.abs(x)>=d.limit)
  d.face.style.transform='translateX('+Math.max(-170,Math.min(170,x))+'px)'
 })
 function finish(e){
  const d=drag;if(!d||d.id!==e.pointerId)return
  if(e.type==='lostpointercapture'&&e.target!==d.face)return;drag=null;if(!d.active)return
  blocked=d.r;until=performance.now()+360
  d.face.style.transition='';d.face.style.transform='';d.r.classList.remove('ready')
  const x=e.clientX-d.x,y=e.clientY-d.y
  if(e.type==='pointerup'&&Math.abs(x)>=d.limit&&Math.abs(x)>Math.abs(y)*1.4&&currentIdentity()===d.user)act(d.r,x<0)
 }
 for(const name of ['pointerup','pointercancel','lostpointercapture'])root.addEventListener(name,finish)
}
  gestures(document.getElementById("notif-lista"),()=>listaVigente?.());
  (function bell(bind){
 const trigger=document.getElementById('notif-badge')?.closest?.('button')
 if(!trigger)return
 const box=document.createElement('section')
 box.id='sv-bell'
 box.hidden=true
 box.setAttribute('aria-label','Centro de notificaciones')
 box.innerHTML='<header><strong>Notificaciones</strong><button aria-label="Cerrar notificaciones" data-b="close"><i class="ti ti-x"></i></button></header><nav><button data-b="alerts">Avisos</button><button data-b="news"><i class="ti ti-speakerphone"></i> Comunicados</button></nav><div class="sv-feed"></div><button data-b="all"></button>'
 document.body.append(box)
 const feed=box.querySelector('.sv-feed'),btn=k=>box.querySelector('[data-b="'+k+'"]')
 bind(feed,()=>!box.hidden&&who?.()&&allowed())
 let news=false,who,prev=''
 const allowed=()=>typeof global.permisoModulo==='function'&&global.permisoModulo('notificaciones')===true
 const admin=()=>allowed()&&!!global.tienePermiso?.('notificaciones.comunicados')
 // Tras deslizar el listado Chrome puede omitir el clic del toque siguiente.
 // Consumir sólo un toque simple completo, sin generar un segundo clic al cerrar.
 const all=btn('all')
 let tap
 all.addEventListener('touchstart',e=>{
  tap=e.touches.length===1&&!news?e.touches[0]:null
 },{passive:true})
 all.addEventListener('touchcancel',()=>{tap=null})
 all.addEventListener('touchmove',()=>{tap=null},{passive:true})
 all.addEventListener('touchend',e=>{
  const start=tap,end=e.changedTouches[0];tap=null
  if(!start||!end||start.identifier!==end.identifier||e.touches.length||!e.cancelable||
     news||box.hidden||!all.contains(document.elementFromPoint(end.clientX,end.clientY)))return
  e.preventDefault()
  all.click()
 },{passive:false})
 function close(){
  tap=null
  box.hidden=true;trigger.setAttribute('aria-expanded','false');feed.replaceChildren();prev=''
 }
 function position(){
  const rect=trigger.getBoundingClientRect()
  box.style.top=(rect.bottom+8)+'px'
  box.style.right=Math.max(8,Math.min(innerWidth-rect.right,innerWidth-box.offsetWidth-8))+'px'
 }
 function draw(){
  if(box.hidden)return
  if(!allowed()||!who()||document.getElementById('modal-comunicado-global'))return close()
  const alerts=notifSource().filter(n=>visibleNotif(n,''))
  const unread=alerts.filter(n=>!getN(n.id).estado)
  const manager=admin()
  const items=(global.COMUNICADOS_DATA||[]).filter(c=>c&&c.activo!==false&&(manager||(typeof currentRole!=='undefined'&&currentRole&&global._comunicadoAplicaUsuario(c,currentRole))))
  btn('alerts').textContent='Avisos'+(unread.length?' · '+unread.length:'')
  btn('news').textContent='Comunicados'+(items.length?' · '+items.length:'')
  btn('alerts').setAttribute('aria-pressed',String(!news))
  btn('news').setAttribute('aria-pressed',String(news))
  btn('all').hidden=news&&!manager
  btn('all').textContent=news?'Gestionar comunicados →':'Ver todas las notificaciones →'
  let html
  if(news){
   html=items.map(c=>'<details><summary>'+svEsc(c.titulo||'Comunicado interno')+'<small>'+svEsc(global._comunicadoDestinoLabel(c))+'</small></summary><p>'+svEsc(c.mensaje||'')+'</p></details>').join('')||'<p>'+(global._comunicadosCargados?'No hay comunicados activos.':'Cargando comunicados…')+'</p>'
  }else{
   html=alerts.slice(0,12).map(n=>{
    const linked=!!accionNotificacion(n.accion)
    return '<article class="sv-slide" data-sv-notif-id="'+svEsc(n.id)+'"><span aria-hidden="true">Archivar</span><span aria-hidden="true">Eliminar</span><div class="sv-slide-face"><i class="ti '+svEsc(n.icono||'ti-bell')+'" style="color:var(--'+(n.urgente?'red':getN(n.id).estado?'text3':'blue')+')"></i><button data-b="open"><strong>'+svEsc(n.titulo||'Aviso')+'</strong><span>'+svEsc(n.sub||'')+'</span><small>'+svEsc([n.urgente?'Urgente':'',n.tiempo,linked?n.accion.label:''].filter(Boolean).join(' · '))+'</small></button><button class="sv-hint" aria-label="Mostrar cómo deslizar"><i class="ti ti-dots"></i></button></div></article>'
   }).join('')||'<p>No hay avisos pendientes.</p>'
  }
  if(html!==prev){feed.innerHTML=html;prev=html}
 }
 global.svRefreshBell=draw;global.svCloseBell=close
 trigger.setAttribute('aria-controls',box.id);close()
 global.toggleNotificacionesPanel=function(){
  if(!box.hidden||!allowed())return close()
  global.closeSidebarMobile?.()
  who=capturarSesionNotif();news=false;box.hidden=false;trigger.setAttribute('aria-expanded','true')
  draw();position()
 }
 box.addEventListener('click',e=>{
  const key=e.target.closest('button')?.dataset.b
  if(!key)return
  if(!allowed()||!who())return close()
  if(key==='close'){close();trigger.focus({preventScroll:true});return}
  if(key==='news'||key==='alerts'){news=key==='news';draw();feed.scrollTop=0;return}
  if(key==='open'){
   const id=e.target.closest('article').dataset.svNotifId
   const n=notifSource().find(n=>String(n.id)===id)
   if(!n)return draw()
   if(!accionNotificacion(n.accion)){e.target.closest('button').classList.toggle('expanded');return}
   close();global.notifAbrirAccion(n.id);refreshNotifUI();return
  }
  if(key==='all'){
   const manage=news&&admin()
   close()
   if(!document.querySelector('#page-notificaciones.active'))global.showPage('notificaciones',document.querySelector('.nav-item[onclick*="notificaciones"]'))
   if(manage)global.mostrarSeccionComunicados(false)
   else {const filter=document.getElementById('notif-filtro');if(filter)filter.value='';global.filtrarNotifs('')}
   requestAnimationFrame(()=>document.getElementById(manage?'comunicados-historial-card':'notif-count-label')?.scrollIntoView({block:'nearest'}))
  }
 })
 document.addEventListener('pointerdown',e=>{if(!box.hidden&&!box.contains(e.target)&&!trigger.contains(e.target))close()},true)
 window.addEventListener('keydown',e=>{if(!box.hidden&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();close();trigger.focus({preventScroll:true})}},true)
 window.addEventListener('resize',()=>{if(!box.hidden)position()})
 window.addEventListener('hashchange',close)
 document.addEventListener('sisventas:notificaciones-actualizadas',draw)
})(gestures);
  window.filtrarNotifs = function(tipo){ renderNotificaciones(tipo || ''); };
  window.actualizarBadgeNotif = function(){global.svRefreshBell?.();
    var count=notifSource().filter(function(n){ var st=getN(n.id); return visibleNotif(n,'') && !st.estado; }).length;
    var pendiente=avisosPresupuestosPendientes(),b=document.getElementById('notif-badge');
    if(b){b.style.display=count||pendiente?'block':'none';b.setAttribute?.('aria-busy',String(pendiente));b.setAttribute?.('aria-label',pendiente?'Notificaciones: avisos de presupuestos pendientes':(count?'Notificaciones pendientes':'Sin notificaciones pendientes'));}
  };
  var ultimaActualizacionAutomatica=0;
  var actualizacionAutomaticaEnCurso=false;
  function actualizarNotificacionesAutomaticamente(forzar){
    if(document.visibilityState==='hidden'&&!forzar) return;
    if(!currentIdentity() || currentIdentity()==='local') return;
    var ahora=Date.now();
    if(!forzar&&(actualizacionAutomaticaEnCurso||ahora-ultimaActualizacionAutomatica<10000)) return;
    actualizacionAutomaticaEnCurso=true;
    ultimaActualizacionAutomatica=ahora;
    try{
      iniciarSyncNotificaciones();
      if(typeof global.generarNotificaciones==='function') global.generarNotificaciones();
      programarAvisoCriticoPresupuesto();
    }finally{
      actualizacionAutomaticaEnCurso=false;
    }
  }
  document.addEventListener('sisventas:page-changed',function(event){
    var pagina=event.detail&&event.detail.page;
    // Quitar la pila en el mismo instante de la navegacion. No esperamos al
    // temporizador de reconstruccion porque durante ese lapso taparia la ficha.
    if(pagina&&pagina!=='dashboard'){
      var stack=document.getElementById('sv-important-alert-stack');
      if(stack) stack.remove();
    }
    if(avisoCriticoGestion&&pagina){
      if(avisoCriticoGestion.esperandoDestino){
        avisoCriticoGestion.destino=pagina;
        avisoCriticoGestion.esperandoDestino=false;
      } else if(pagina!==avisoCriticoGestion.destino){
        reanudarColaAvisosCriticos();
      }
    }
    if(event.detail&&event.detail.page==='notificaciones') actualizarNotificacionesAutomaticamente(true);
    programarAvisoCriticoPresupuesto();
  });
  document.addEventListener('sisventas:accion-notificacion-cerrada',reanudarColaAvisosCriticos);
  document.addEventListener('sisventas:ot-closed',reanudarColaAvisosCriticos);
  document.addEventListener('sisventas:notificaciones-actualizadas',programarAvisoCriticoPresupuesto);
  document.addEventListener('visibilitychange',function(){
    if(document.visibilityState==='visible') actualizarNotificacionesAutomaticamente(true);
  });
  window.addEventListener('focus',actualizarNotificacionesAutomaticamente);
  vigilarAvisoCriticoPersistente();
  // Sin sondeo en reposo: navegación, foco y cambios recibidos generan la revisión.
  setTimeout(actualizarNotificacionesAutomaticamente,1000);
})(window);
