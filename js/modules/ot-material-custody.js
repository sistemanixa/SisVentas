(function () {
  'use strict';

  function n(value) {
    var number = parseFloat(value);
    return Number.isFinite(number) && number > 0 ? number : 0;
  }

  function quantitySum(values) { return window.SVCommercialMoney.quantitySum(values); }
  function quantityDescription(value) {
    var decimal=window.SVCommercialMoney.decimal(value),scale=decimal.d.toString().length-1;
    var digits=decimal.n.toString().padStart(scale+1,'0');
    var integer=scale?digits.slice(0,-scale):digits;
    return integer.replace(/\B(?=(\d{3})+(?!\d))/g,'.')+(scale?','+digits.slice(-scale):'');
  }

  function esc(value) {
    if (typeof window.escapeHTML === 'function') return window.escapeHTML(String(value == null ? '' : value));
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (char) {
      return ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[char];
    });
  }

  function isAdministration() {
    return ['admin','administrativo'].includes(window.currentRole) && typeof window.tienePermiso === 'function' && window.tienePermiso('ot.entregarMateriales');
  }

  function correcting(ot) {
    return window.currentRole === 'admin' && typeof window.tienePermiso === 'function' && window.tienePermiso('ot.corregirMateriales') && window.tienePermiso('ot.rendirMateriales') && correctionKey === String(ot.fbKey || ot.id);
  }
  function mayRend(ot) {
    if (!ot || window._impersonacionOriginal || !window.tienePermiso?.('ot.rendirMateriales')) return false;
    if (window.fbAuth && (!window.fbAuth.currentUser || window.fbAuth.currentUser.uid !== window.currentUserUid)) return false;
    var closed = typeof window.otEstaCerrada === 'function' ? window.otEstaCerrada(ot) : ['completada','con_observaciones'].includes(String(ot.estado || '').toLowerCase());
    return (!closed || correcting(ot)) && !(ot.materiales || []).some(function(m){return m.stockPendiente === true;});
  }
  var renditionBusy = false;
  async function persistRendition(draft, before, action) {
    if (renditionBusy || deliveryBusy) return;
    var original = currentOT();
    if (!original || !mayRend(original)) throw Error('No tenés permiso para corregir esta OT.');
    var confirmed=confirmedView(draft,'ot.rendirMateriales');
    renditionBusy = true;
    var finish = window.SisVentas?.carga?.mostrar?.('Guardando materiales y stock…', {persistirAlNavegar:true});
    try {
      var installationChanged = (draft.materiales || []).some(function(material,index){return n(material.instalada ?? material.cantidadInstalada) !== n((before[index] || {}).instalada ?? (before[index] || {}).cantidadInstalada);});
      var valid = captureRendition(original), capability = null;
      if (draft.ventaFbKey || draft.ventaId || draft.venta) {
        if (!window.SVOTLifecycle) throw Error('Recargá la aplicación para guardar la rendición de forma segura.');
        capability = await window.SVOTLifecycle.prepare(original,{kind:'custody'});
      }
      if (!valid()) throw Error('La sesión, los permisos o los materiales cambiaron. Volvé a abrir la OT.');
      // Installation and its inventory effects must commit together on the server.
      // Older servers are read-only for this action; never move stock first.
      if (installationChanged && capability?.atomicStock !== true) throw Error('La instalación segura está pendiente de habilitar. No se movió stock.');
      var saved = await save(draft, action, {prepared:capability});
      if (confirmed.visible() && typeof window.actualizarPanelIntegridadOT === 'function') window.actualizarPanelIntegridadOT();
      return saved;
    } finally { renditionBusy = false; if (typeof finish === 'function') finish(); }
  }

  function currentOT() {
    return (window.otData || []).find(function (ot) {
      return ot && (ot.fbKey === window.otActualId || ot.id === window.otActualId);
    }) || null;
  }

  // A subscription can replace this record while its own commit is awaiting a
  // response. Intent guards apply before sending; reconciliation follows stable
  // identity and revision, never the old object's reference or old fingerprint.
  function confirmedView(ot, permission) {
    var key=ot.fbKey,uid=window.currentUserUid,user=window.fbAuth?.currentUser,role=window.currentRole,db=window.fbDB;
    var epoch=window._svOperacionesSesionEpoch,revision=window.PERMISOS_ROLES?.[role]?.indiceRevision,route=window.location?.hash;
    function session(){return !window._impersonacionOriginal&&uid===window.currentUserUid&&user===window.fbAuth?.currentUser&&(!window.fbAuth||!!user&&user.uid===uid)&&role===window.currentRole&&db===window.fbDB&&epoch===window._svOperacionesSesionEpoch&&revision===window.PERMISOS_ROLES?.[role]?.indiceRevision&&window.tienePermiso?.(permission)===true;}
    function visible(){var selected=currentOT(),page=document.getElementById('page-ordentrabajo'),detail=document.getElementById('ot-detalle-view');return session()&&selected?.fbKey===key&&route===window.location?.hash&&(!page||page.classList.contains('active'))&&(!detail||detail.style.display!=='none');}
    return {key:key,session:session,visible:visible};
  }
  function reconcileConfirmed(ot, view) {
    if (!view.session()) return null;
    var current=(window.otData||[]).find(function(row){return row?.fbKey===view.key;});
    if (!current) return null; // Never recreate a record removed by a later update.
    var revision=function(row){return Number.isSafeInteger(row?._svListRevision)&&row._svListRevision>=0?row._svListRevision:0;};
    if (revision(current)<=revision(ot)) {if(!ot.custodiaTecnico)delete current.custodiaTecnico;Object.assign(current,ot);}
    updateGlobal();
    if (view.visible()) render(current,controllableMaterials(current));
    return current;
  }

  function productFor(material) {
    var products = window.prodData || window.productosData || {};
    var list = Array.isArray(products) ? products : Object.values(products);
    var code = String((material && (material.cod || material.codigo)) || '').trim().toLowerCase();
    return list.find(function (product) {
      return String((product && (product.codigo || product.cod)) || '').trim().toLowerCase() === code;
    }) || null;
  }

  function serviceMaterial(material, product) {
    material = material || {};
    product = product || {};
    if (material.esManoDeObra === true || product.esManoDeObra === true) return true;
    var type = String(material.tipo || material.clase || product.tipo || product.clase || '').toUpperCase();
    if (type === 'SERVICIO' || type === 'MANO DE OBRA') return true;
    var category = String(material.categoria || product.categoria || '').toUpperCase();
    if (category.includes('MANO DE OBRA') || category.includes('SERVICIO')) return true;
    var description = String(material.desc || material.descripcion || product.nombre || product.descripcion || '')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim();
    return /^(?:\d+\s*-\s*)?(?:INSTALACION|CONFIGURACION|MANTENIMIENTO|VISITA TECNICA)\b/.test(description);
  }

  function materialRows(ot) {
    return window.SVOTMaterialRows ? window.SVOTMaterialRows.view(ot) : (ot.materiales || []).map(function(m,i){return Object.assign({_indice:i},normalizeMaterial(m));});
  }
  function persistedRows(rows) {
    return window.SVOTMaterialRows ? window.SVOTMaterialRows.persisted(rows) : rows.map(function(m){var copy=Object.assign({},m);delete copy._indice;delete copy._recuperado;return copy;});
  }
  function needsRendition(ot) {return materialRows(ot).filter(controllable).some(function(m){return m._recuperado || !m.custodiaActiva || n(m.entregada) < quantity(m) || n(m.instalada) < installationTarget(m);});}
  function isAdditional(material) {return material.adicionalOT === true || material.origen === 'adicional_ot';}
  function historicalRecoveryCandidate(ot, material) {
    if (!isAdditional(material) || !window.tienePermiso?.('ot.corregirMateriales')) return false;
    var match = /^items:(0|[1-9][0-9]*)$/.exec(material.origenMaterialHistorico || '');
    var source = match && ot.items?.[Number(match[1])];
    if (!source || !isAdditional(source)) return false;
    var code = function(m){return String(m.cod || m.codigo || m.sku || '').trim().toUpperCase();};
    var group = function(m){return [code(m),String(m.destinoVenta || 'original'),String(m.destinoVenta === 'nueva' ? m.ventaDestinoFbKey || m.ventaDestinoId || '' : '')].join('|');};
    return code(source) !== '' && group(source) === group(material) && quantity(source) === quantity(material) &&
      Object.values(ot.items || {}).filter(function(item){return item && isAdditional(item) && group(item) === group(source);}).length === 1;
  }
  function quantity(material) {return window.SVOTMaterialRows ? window.SVOTMaterialRows.quantity(material) : n(material.vendida ?? material.qty ?? material.cantidad ?? material.cant);}
  function installationTarget(material) {return Math.max(0,quantitySum([n(material.entregada),-n(material.devuelta),-n(material.devueltaPendiente),-n(material.danada),-n(material.faltante)]));}
  function controllable(material) {
    if (!material || quantity(material) <= 0) return false;
    var product = productFor(material);
    if (serviceMaterial(material, product)) return false;
    if (!product) return true;
    var category = String(product.categoria || '').toUpperCase();
    return !category.includes('INSTALACION') && !category.includes('CONFIGURACION');
  }

  function controllableMaterials(ot) {
    return (ot && ot.materiales || []).filter(controllable);
  }

  // Older summaries may omit the global flags after an office count. Recognize
  // only fully installed physical rows with confirmed stock receipts; never infer
  // delivery merely from an installation label or from a service row.
  function verifiedInstalledCustody(ot) {
    if (!ot || ot.custodiaIniciada === false || ot.custodiaRendida === false) return false;
    if ((ot.materiales || []).some(function(m){return m.stockPendiente === true;})) return false;
    var rows = materialRows(ot).filter(controllable);
    return rows.length > 0 && rows.every(function(m) {
      var delivered = n(m.entregada);
      return !m._recuperado && m.custodiaActiva === true && delivered >= quantity(m) &&
        /^[a-f0-9]{64}$/.test(String(m.stockRegistro || '')) &&
        Number.isSafeInteger(m.stockRevision) && m.stockRevision > 0 &&
        n(m.instalada) === delivered && quantitySum([classified(m),-delivered]) === 0;
    });
  }

  function pendingDelivery(ot) {
    return materialState(ot).pending;
  }

  var lastReviewNotice='';
  function notifyReview(state){lastReviewNotice=state.message;window.notify(state.message);}

  // Read-only classification shared by rows, actions and close readiness.
  // Quantities never prove a missing custody flag or recover a historical row.
  function materialState(ot) {
    var rows = materialRows(ot).filter(controllable), verified = verifiedInstalledCustody(ot);
    var started = ot.custodiaIniciada === true || verified;
    var problems = rows.filter(function(m) {
      var q=quantity(m),d=n(m.entregada),values=['entregada','instalada','devueltaPendiente','devuelta','enTecnico','danada','faltante'];
      return m._recuperado || values.some(function(k){return m[k]!=null&&(!Number.isFinite(Number(m[k]))||Number(m[k])<0);}) ||
        d>q || classified(m)>d || (!m.custodiaActiva && (d>0||classified(m)>0)) ||
        // Legacy incremental delivery can omit the aggregate flag. Its explicit
        // row custody permits delivering the remainder, not inferring that the
        // aggregate installation/rendition gate has been confirmed.
        (m.custodiaActiva===true && (d===0||(!started&&ot.custodiaIniciada!=null)));
    });
    var historical=problems.some(function(m){return m._recuperado;});
    var recoverable=problems.length>0&&correcting(ot)&&problems.every(function(m){return m._recuperado&&historicalRecoveryCandidate(ot,m);});
    return {rows:rows,verified:verified,started:started,review:problems.length>0,recoverable:recoverable,
      problems:problems,pending:rows.filter(function(m){return problems.indexOf(m)<0&&quantity(m)>n(m.entregada);}),
      message:historical?'Hay materiales anteriores pendientes de confirmar. Revisalos en Materiales antes de continuar.':'Los datos de entrega no coinciden. Revisá los materiales y el remito antes de continuar.'};
  }

  function captureRendition(ot) {
    var uid=window.currentUserUid,role=window.currentRole,user=window.fbAuth?.currentUser,db=window.fbDB,epoch=window._svOperacionesSesionEpoch;
    var revision=window.PERMISOS_ROLES?.[role]?.indiceRevision;
    var stamp=function(o){return JSON.stringify([o.estado,o._svListRevision,o.materiales,o.items,o.custodiaIniciada,o.custodiaRendida]);},before=stamp(ot);
    return function(){return currentOT()===ot&&uid===window.currentUserUid&&role===window.currentRole&&user===window.fbAuth?.currentUser&&db===window.fbDB&&epoch===window._svOperacionesSesionEpoch&&revision===window.PERMISOS_ROLES?.[role]?.indiceRevision&&stamp(ot)===before&&mayRend(ot);};
  }

  function deliveryDescription(materials) {
    var groups = {};
    materials.forEach(function(material) {
      var product = productFor(material) || {};
      var unit = String(material.unidad || product.unidad || 'unidades').trim().toLowerCase();
      if (/^(u|un|uni|unidad|unidades|uds|ud)$/.test(unit)) unit = 'unidades';
      if (/^(m|mt|mts|metro|metros)$/.test(unit)) unit = 'metros';
      groups[unit] = quantitySum([groups[unit] || 0,n(material.vendida)]);
    });
    return Object.keys(groups).map(function(unit) {
      return quantityDescription(groups[unit]) + ' ' + unit;
    }).join(' + ') + ' en ' + materials.length + (materials.length === 1 ? ' renglón' : ' renglones');
  }

  function normalizeMaterial(material) {
    material = material || {};
    return Object.assign({}, material, {
      cod:material.cod || material.codigo || material.sku || '',
      desc:material.desc || material.nombre || material.descripcion || material.producto || '',
      vendida:quantity(material),
      custodiaActiva: material.custodiaActiva === true,
      entregada: n(material.entregada),
      instalada: n(material.instalada ?? material.cantidadInstalada),
      devueltaPendiente: n(material.devueltaPendiente),
      devuelta: n(material.devuelta),
      enTecnico: n(material.enTecnico),
      danada: n(material.danada),
      faltante: n(material.faltante),
      custodiaClasificada: material.custodiaClasificada === true
    });
  }

  function classified(material) {
    material = normalizeMaterial(material);
    return quantitySum([material.instalada,material.devueltaPendiente,material.devuelta,material.enTecnico,material.danada,material.faltante]);
  }

  function summary(ot) {
    var result = { controlados:0, entregados:0, instalados:0, sinClasificar:0, devolucionPendiente:0, devueltos:0, enTecnico:0, danados:0, faltantes:0 };
    (ot && ot.materiales || []).forEach(function (raw) {
      var material = normalizeMaterial(raw);
      if (!material.custodiaActiva) return;
      result.controlados += 1;
      result.entregados = quantitySum([result.entregados,material.entregada]);
      result.instalados = quantitySum([result.instalados,material.instalada]);
      result.devolucionPendiente = quantitySum([result.devolucionPendiente,material.devueltaPendiente]);
      result.devueltos = quantitySum([result.devueltos,material.devuelta]);
      result.enTecnico = quantitySum([result.enTecnico,material.enTecnico]);
      result.danados = quantitySum([result.danados,material.danada]);
      result.faltantes = quantitySum([result.faltantes,material.faltante]);
      result.sinClasificar = quantitySum([result.sinClasificar,Math.max(0,quantitySum([material.entregada,-classified(material)]))]);
    });
    result.conObservaciones = quantitySum([result.sinClasificar,result.devolucionPendiente,result.enTecnico,result.danados,result.faltantes]) > 0;
    return result;
  }

  function audit(ot, action) {
    var now = new Date();
    ot.audit = Array.isArray(ot.audit) ? ot.audit : [];
    ot.audit.push({
      fecha: now.toLocaleDateString('es-AR') + ' ' + now.toLocaleTimeString('es-AR', { hour:'2-digit', minute:'2-digit' }),
      usuario: window.currentUser || 'Sistema',
      accion: action
    });
  }

  function save(ot, action, options) {
    if (!ot) return Promise.reject(new Error('OT no encontrada'));
    var view=confirmedView(ot,options?.kind==='return'?'ot.entregarMateriales':'ot.rendirMateriales');
    if (action) audit(ot, action);
    window._otGuardandoLocalHasta = Date.now() + 3000;
    var linked = !!(ot.ventaFbKey || ot.ventaId || ot.venta);
    var promise = linked
      ? (window.SVOTLifecycle
        ? window.SVOTLifecycle.save(currentOT() || ot, ot, {kind:options && options.kind || 'custody',action:action || '',...(options?.prepared?{prepared:options.prepared}:{})}).then(function(result){Object.assign(ot,result.ot);return result;})
        : Promise.reject(new Error('Recargá la aplicación para guardar la rendición de forma segura.')))
      : (typeof window.fbGuardarOT === 'function' ? window.fbGuardarOT(ot) : Promise.reject(new Error('Firebase no está disponible')));
    var materialCard = document.getElementById('ot-materiales-card');
    var scrollContainer = materialCard;
    while (scrollContainer && scrollContainer !== document.body) {
      var style = window.getComputedStyle(scrollContainer);
      if (/(auto|scroll)/.test(style.overflowY || '') && scrollContainer.scrollHeight > scrollContainer.clientHeight) break;
      scrollContainer = scrollContainer.parentElement;
    }
    var usesWindow = !scrollContainer || scrollContainer === document.body;
    var scrollTop = usesWindow ? (window.scrollY || document.documentElement.scrollTop || 0) : scrollContainer.scrollTop;
    var cardTop = materialCard ? materialCard.getBoundingClientRect().top : 0;
    return Promise.resolve(promise).then(function () {
      var selected=reconcileConfirmed(ot,view);
      if (selected && view.visible()) requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          if (!view.visible()) return;
          var refreshedCard = document.getElementById('ot-materiales-card');
          var correction = refreshedCard ? refreshedCard.getBoundingClientRect().top - cardTop : 0;
          if (usesWindow) window.scrollTo(0, Math.max(0, scrollTop + correction));
          else if (scrollContainer && scrollContainer.isConnected) scrollContainer.scrollTop = Math.max(0, scrollTop + correction);
        });
      });
      return selected || ot;
    });
  }

  function stateBadge(material) {
    material = normalizeMaterial(material);
    if (!material.custodiaActiva) return '<span class="badge">No entregado</span>';
    var parts = [];
    var pending = Math.max(0, quantitySum([material.entregada,-classified(material)]));
    if (pending) parts.push('<span class="badge b-amber">Con técnico: ' + pending + '</span>');
    if (material.stockPendiente) parts.push('<span class="badge b-amber">Stock pendiente · completar registro</span>');
    if (material.instalada && !material.stockPendiente) parts.push('<span class="badge b-green">Instalado: ' + material.instalada + '</span>');
    if (material.devueltaPendiente) parts.push('<span class="badge b-amber">Devolución pendiente: ' + material.devueltaPendiente + '</span>');
    if (material.devuelta) parts.push('<span class="badge b-blue">Devuelto: ' + material.devuelta + '</span>');
    if (material.enTecnico) parts.push('<span class="badge b-amber">Sigue con técnico: ' + material.enTecnico + '</span>');
    if (material.danada) parts.push('<span class="badge b-red">Dañado: ' + material.danada + '</span>');
    if (material.faltante) parts.push('<span class="badge b-red">Faltante: ' + material.faltante + '</span>');
    return parts.join(' ') || '<span class="badge b-amber">Pendiente de rendición</span>';
  }

  function itemAction(ot, material, view, index) {
    var closed = typeof window.otEstaCerrada === 'function' ? window.otEstaCerrada(ot) : ['completada','con_observaciones'].includes(String(ot.estado || '').toLowerCase());
    var canDeliver = isAdministration() && !window._impersonacionOriginal && (!closed || material.adicionalOT === true) && quantity(material) > n(material.entregada) && !materialState(ot).review;
    var deliveryAction = canDeliver ? '<button type="button" class="btn btn-sm" onclick="otCustodiaEntregar(' + index + ')">Entregar</button>' : '';
    var move=!closed&&reversibleLine(ot,index);
    if(move)deliveryAction+='<button type="button" class="btn btn-sm" data-key="'+esc(ot.fbKey)+'" data-rev="'+(ot._svListRevision||0)+'" data-move="'+esc(move.op.id)+'" onclick="otMovimientoFila(this,'+index+')">Deshacer entrega</button>';
    if (!controllable(material)) return '';
    if (!mayRend(ot) || (ot.custodiaRendida && !correcting(ot) && !needsRendition(ot))) return deliveryAction;
    if ((!material.custodiaActiva || n(material.entregada) === 0) && historicalRecoveryCandidate(ot, material)) return '<button type="button" class="btn btn-sm" data-material-index="' + index + '" onclick="otCustodiaInstalarItem(' + index + ')">Revisar instalación</button>';
    if (materialState(ot).problems.some(function(m){return m._indice===view._indice;})) return '<button type="button" class="btn btn-sm" disabled>Revisar registro</button>';
    if (deliveryAction && (!material.custodiaActiva || n(material.entregada) === 0)) return deliveryAction;
    var available = material.custodiaActiva ? installationTarget(material) : 0;
    var done = material.instalada >= available && !view._recuperado;
    var label = !material.custodiaActiva ? 'Pendiente de entrega' : available === 0 ? 'Sin unidades por instalar' : (done ? 'Instalado' : 'Marcar instalado');
    return deliveryAction + '<button type="button" class="btn btn-sm" data-material-index="' + index + '" onclick="otCustodiaInstalarItem(' + index + ')" ' + ((done || available === 0) ? 'disabled' : '') + '>' + label + '</button>';
  }

  // Presentation only: a newly added commercial row is not a missing historical delivery.
  // Read its persisted zero-custody form rather than the display normalizer's defaults.
  function pendingCommercialCorrection(ot, view) {
    if (view._recuperado || !/^mfix_[a-f0-9]{32}$/.test(String(view.correccionMaterialId || ''))) return false;
    var matching = (ot.materiales || []).filter(function(m){return m && m.correccionMaterialId === view.correccionMaterialId && m.correccionMaterialOTKey === ot.fbKey;});
    if (matching.length !== 1) return false;
    var row = matching[0];
    if (row.adicionalOT !== true || row.origen !== 'adicional_ot' || row.destinoVenta !== 'original' || typeof ot.ventaFbKey !== 'string' || !ot.ventaFbKey || row.ventaDestinoFbKey !== ot.ventaFbKey || typeof row.productoKey !== 'string' || !row.productoKey || !(row.qty > 0) || row.qty !== row.vendida || row.qty !== row.cantidad) return false;
    var zero = ['entregada','instalada','devueltaPendiente','devuelta','enTecnico','danada','faltante'];
    var flags = ['custodiaActiva','custodiaClasificada'];
    if (!zero.every(function(k){return row[k] === 0;}) || !flags.every(function(k){return row[k] === false;})) return false;
    var allowed = ['correccionMaterialId','correccionMaterialOTKey','adicionalOT','origen','destinoVenta','ventaDestinoFbKey','ventaDestinoId','productoKey','cod','desc','qty','vendida','cantidad','punit','sub','disc','agregadoEn','agregadoPor','esManoDeObra'].concat(zero, flags);
    return Object.keys(row).every(function(k){return allowed.indexOf(k) >= 0 || ['cantidadInstalada','stockBaseInstalada'].indexOf(k) >= 0 && row[k] === 0 || k === 'stockPendiente' && row[k] === false;});
  }

  function materialOrigin(material, view) {
    if (!isAdditional(material)) return '<div style="font-size:10px;color:var(--text3)">Original' + (view._recuperado ? ' · registro anterior' : '') + '</div>';
    var destination = material.destinoVenta === 'nueva' ? 'Venta nueva ' + String(material.ventaDestinoId || '').trim() : material.destinoVenta === 'original' ? 'Venta original' : 'Destino anterior sin registrar';
    return '<details style="font-size:11px;color:var(--text3);margin-top:4px"><summary style="cursor:pointer;color:var(--red)">Adicional' + (view._recuperado ? ' · registro anterior' : '') + '</summary><div style="margin-top:4px">Agregado por ' + esc(material.agregadoPor || 'usuario no registrado') + ' · ' + esc(material.agregadoEn || 'fecha no registrada') + ' · ' + esc(destination) + '</div></details>';
  }

  function render(ot, visibleMaterials) {
    var state = materialState(ot), verified = state.verified;
    if(!state.review&&lastReviewNotice){var notice=document.getElementById('notif');if(notice?.textContent.trim()===lastReviewNotice)notice.classList.remove('show');lastReviewNotice='';}
    var deliveryStarted = state.started;
    var renditionDone = ot.custodiaRendida || verified;
    renderDeliveryReceipts(ot);
    var tbody = document.getElementById('ot-materiales');
    if (!tbody) return;
    var effective = materialRows(ot);
    var materials = effective.length ? effective.filter(controllable) : (visibleMaterials || []);
    tbody.innerHTML = materials.length ? materials.map(function (view) {
      var index = typeof view._indice === 'number' ? view._indice : (ot.materiales || []).indexOf(view);
      var material = normalizeMaterial(view);
      return '<tr>' +
        '<td style="font-size:12px;color:var(--text3)">' + esc(material.cod || material.codigo || '') + '</td>' +
        '<td>' + esc(material.desc || material.descripcion || '') + materialOrigin(material, view) + '</td>' +
        '<td class="tr">' + n(material.vendida) + '</td>' +
        '<td class="tr">' + (material.custodiaActiva ? material.entregada : '—') + '</td>' +
        '<td><div style="display:flex;gap:5px;flex-wrap:wrap">' + (state.problems.some(function(m){return m._indice===view._indice;}) ? '<span class="badge b-amber">Revisar registro</span>' : stateBadge(material)) + '</div></td><td class="tr"><div style="display:flex;gap:6px;justify-content:flex-end;flex-wrap:wrap">' +
        itemAction(ot, material, view, index) + (window.SVOTOfficeCount?.button(ot, material, index) || '') +
        (!view._recuperado && window.SVOTOriginalProductCorrection?.canEdit(ot, view, index) ? '<button type="button" class="btn btn-sm btn-icon" title="Cambiar producto o cantidad y corregir stock" aria-label="Cambiar producto" onclick="otCorregirProductoOriginal(' + index + ')"><i class="ti ti-pencil"></i></button>' : '') +
        (!view._recuperado && typeof window.otEsCorreccionProductoEditable === 'function' && window.otEsCorreccionProductoEditable(ot, view) && typeof window.otEstaCerrada === 'function' && window.otEstaCerrada(ot) ? '<button type="button" class="btn btn-sm btn-icon" title="Corregir cantidad o precio" aria-label="Corregir producto" onclick="otCorregirProductoMaterial(' + index + ')"><i class="ti ti-pencil"></i></button>' : '') +
        (!view._recuperado && typeof window.otPuedeCorregirProductos === 'function' && window.otPuedeCorregirProductos(ot) && (typeof window.otEsCorreccionProductoEditable !== 'function' || window.otEsCorreccionProductoEditable(ot,view)) ? '<button type="button" class="btn btn-sm btn-icon" title="Quitar producto y actualizar venta" aria-label="Quitar producto" onclick="otEliminarProductoMaterial(' + index + ')" style="color:var(--red)">×</button>' : '') + '</div></td>' +
      '</tr>';
    }).join('') : '<tr><td colspan="6" style="text-align:center;color:var(--text3);padding:12px">Sin materiales controlables</td></tr>';

    var retry = document.getElementById('ot-stock-pendiente');
    if (retry) retry.remove();
    if ((ot.materiales || []).some(function(m){return m.stockPendiente === true;}) && window.tienePermiso?.('ot.corregirMateriales')) {
      retry = document.createElement('button');retry.id = 'ot-stock-pendiente';retry.type = 'button';retry.className = 'btn btn-sm';retry.textContent = 'Completar stock del adicional';
      retry.onclick = function(){ completeAdditionalStock(ot).then(function(){render(ot, controllableMaterials(ot));window.notify('Stock del adicional registrado');}).catch(function(e){window.notify(e.message);}); };
      var host = document.getElementById('ot-custodia-estado');if(host)host.parentNode.insertBefore(retry,host.nextSibling);
    }
    var totals = summary(ot);
    var closedRecord = typeof window.otEstaCerrada === 'function' ? window.otEstaCerrada(ot) : ['completada','con_observaciones'].indexOf(String(ot.estado || '').toLowerCase()) >= 0;
    var isClosed = closedRecord && !correcting(ot);
    var eligible = materialRows(ot).filter(controllable);
    var admin = isAdministration();
    var deliver = document.getElementById('ot-btn-entregar-materiales');
    var allInstalled = document.getElementById('ot-btn-todo-instalado');
    var exceptions = document.getElementById('ot-btn-excepciones');
    var receive = document.getElementById('ot-btn-recibir-devolucion');
    var pending = state.pending;
    var canDeliver = pending.some(function (material) { return !closedRecord || material.adicionalOT === true; });
    if (deliver) {
      deliver.style.display = admin && (canDeliver || state.review) ? '' : 'none';
      // Keep the loading indicator's nodes mounted so it can release the button.
      var label = document.getElementById('ot-entregar-materiales-label');
      if (label) label.textContent = state.review ? 'Revisar entrega' : deliveryStarted ? 'Entregar materiales pendientes' : 'Entregar materiales al técnico';
    }
    if (allInstalled) allInstalled.style.display = !isClosed && mayRend(ot) && deliveryStarted && (!state.review || state.recoverable) && (!renditionDone || correcting(ot) || needsRendition(ot)) ? '' : 'none';
    if (exceptions) exceptions.style.display = !isClosed && mayRend(ot) && deliveryStarted && !state.review && (!renditionDone || correcting(ot) || needsRendition(ot)) ? '' : 'none';
    if (receive) receive.style.display = admin && totals.devolucionPendiente > 0 ? '' : 'none';

    var status = document.getElementById('ot-custodia-estado');
    var correction = document.getElementById('ot-corregir-materiales');
    if (correction) correction.remove();
    if (status && closedRecord && window.currentRole === 'admin' && window.tienePermiso?.('ot.corregirMateriales') && window.tienePermiso?.('ot.rendirMateriales') && eligible.length && isClosed) {
      correction = document.createElement('button');
      correction.id = 'ot-corregir-materiales';
      correction.className = 'btn btn-sm';
      correction.textContent = 'Corregir rendición';
      correction.onclick = async function () {
        if (!await window.svConfirm('Se habilitará la corrección de rendición de esta OT cerrada. Cada operación quedará en el historial. No se modificarán los cobros.')) return;
        correctionKey = String(ot.fbKey || ot.id);
        render(ot, visibleMaterials);
      };
      status.parentNode.insertBefore(correction, status.nextSibling);
    }
    if (status) {
      var newPending = isClosed ? state.pending.filter(function(m){return pendingCommercialCorrection(ot,m);}).length : 0;
      var historicalEligible = eligible.filter(function(m){return !pendingCommercialCorrection(ot,m);});
      var historicalWarning = isClosed && historicalEligible.length > 0 && !deliveryStarted;
      var pendingText = 'Adicionales pendientes de entrega: ' + newPending;
      status.textContent = state.review ? state.message : historicalWarning
        ? 'Atención histórica: esta OT se completó con ' + historicalEligible.length + ' producto' + (historicalEligible.length === 1 ? '' : 's') + ' sin entrega ni rendición registradas' + (newPending ? '. ' + pendingText : '')
        : newPending ? pendingText : !deliveryStarted ? 'El administrativo todavía no registró una entrega' :
        (!renditionDone ? 'Material bajo responsabilidad de ' + (ot.custodiaTecnico || ot.tecnico || 'técnico') + ' · falta rendición' :
          (totals.devolucionPendiente ? 'Rendición realizada · falta confirmar la devolución en depósito' :
            (totals.enTecnico || totals.danados || totals.faltantes ? 'Rendición realizada con materiales pendientes' : 'Rendición completa')));
      status.style.color = state.review ? 'var(--amber)' : historicalWarning ? 'var(--red)' : '';
      status.style.fontWeight = state.review ? '600' : historicalWarning ? '700' : '';
    }
    var box = document.getElementById('ot-custodia-resumen');
    if (box) {
      box.style.display = deliveryStarted ? '' : 'none';
      box.innerHTML = '<div style="display:flex;gap:8px;flex-wrap:wrap;padding:10px 12px;background:var(--bg3);border:0.5px solid var(--border);border-radius:var(--radius);font-size:12px">' +
        '<span><strong>' + totals.entregados + '</strong> entregados</span><span style="color:var(--green)"><strong>' + totals.instalados + '</strong> instalados</span>' +
        (totals.sinClasificar ? '<span style="color:var(--amber)"><strong>' + totals.sinClasificar + '</strong> sin clasificar</span>' : '') +
        (totals.devolucionPendiente ? '<span style="color:var(--amber)"><strong>' + totals.devolucionPendiente + '</strong> esperando recepción</span>' : '') +
        (totals.enTecnico ? '<span style="color:var(--amber)"><strong>' + totals.enTecnico + '</strong> continúan con técnico</span>' : '') +
        (totals.danados ? '<span style="color:var(--red)"><strong>' + totals.danados + '</strong> dañados</span>' : '') +
        (totals.faltantes ? '<span style="color:var(--red)"><strong>' + totals.faltantes + '</strong> faltantes</span>' : '') +
      '</div>';
    }
    lastRenderSignature = renderSignature(ot);
    return materials.map(function(view){return typeof view._indice === 'number' ? view._indice : (ot.materiales || []).indexOf(view);}).filter(function(index){return Number.isSafeInteger(index) && index >= 0;});
  }

  var lastRenderSignature='';
  function renderSignature(ot){return JSON.stringify([ot.fbKey||ot.id,ot._svListRevision,ot.estado,ot.custodiaIniciada,ot.custodiaRendida,materialRows(ot).map(function(m){return [m,controllable(m)];}),window.currentRole,window.currentUserUid,window._impersonacionOriginal?true:false,window.tienePermiso?.('ot.rendirMateriales'),window.tienePermiso?.('ot.entregarMateriales')]);}
  if(typeof document!=='undefined'&&document.addEventListener)document.addEventListener('sisventas:data-state-changed',function(){
    var ot=currentOT(),page=document.getElementById('page-ordentrabajo'),detail=document.getElementById('ot-detalle-view');
    if(!ot||!page?.classList.contains('active')||!detail||detail.style.display==='none'||renditionBusy||deliveryBusy)return;
    if(renderSignature(ot)===lastRenderSignature)return;
    render(ot);
    var badge=document.getElementById('ot-det-estado-badge');if(badge&&typeof window.otBadge==='function')badge.innerHTML=window.otBadge(ot);
    window.otWizardRefrescar?.();
  });

  // Delivery and its receipt are one OT transaction. Neither operation consumes stock.
  var deliveryBusy = false;
  function deliveryFingerprint(ot) {
    return JSON.stringify({id:ot.id || '',venta:ot.ventaFbKey || ot.ventaId || '',tecnico:ot.tecnico || '',estado:ot.estado || '',materiales:(ot.materiales || []).map(function(raw) {
      var m = normalizeMaterial(raw);
      return [m.cod,m.desc,m.vendida,m.entregada,m.instalada,m.devuelta,m.devueltaPendiente,m.enTecnico,m.danada,m.faltante,
        m.custodiaActiva,m.custodiaClasificada,isAdditional(m),m.productoKey || '',m.destinoVenta || '',m.ventaDestinoFbKey || '',m.stockRegistro || '',m.stockRevision || 0];
    })});
  }
  function deliveryAllowed(ot) {
    if (!ot || window._impersonacionOriginal || !isAdministration()) return false;
    var closed = typeof window.otEstaCerrada === 'function' ? window.otEstaCerrada(ot) : ['completada','con_observaciones'].includes(String(ot.estado || '').toLowerCase());
    return !closed || pendingDelivery(ot).some(function(material){return material.adicionalOT === true;});
  }
  function prepareDelivery(current, baseline, command) {
    if (!current) throw Error('La OT ya no existe. Volvé al listado.');
    if (current.remitosEntrega && current.remitosEntrega[command.id]) return current;
    if (deliveryFingerprint(current) !== deliveryFingerprint(baseline)) throw Error('Los materiales o el técnico cambiaron. Volvé a abrir la OT antes de entregar.');
    var next = JSON.parse(JSON.stringify(current)), rows = [];
    next.materiales = (current.materiales || []).map(function(raw) {
      var m = normalizeMaterial(raw), delta = quantitySum([m.vendida,-m.entregada]);
      if (!controllable(m) || delta <= 0 || (command.onlyAdditional && !isAdditional(m))) return raw;
      var product = productFor(m) || {};
      rows.push({codigo:m.cod,descripcion:m.desc,cantidad:delta,unidad:String(m.unidad || product.unidad || 'unidades'),adicional:isAdditional(m)});
      m.custodiaActiva = true;m.entregada = m.vendida;m.custodiaClasificada = false;
      m.entregadoEn = command.ts;m.entregadoPor = command.usuario;m.entregadoA = current.tecnico;
      return m;
    });
    if (!rows.length) throw Error('No hay materiales pendientes de entregar.');
    var documents = next.remitosEntrega || {};
    var receipt = {id:command.id,numero:'RE-' + String(current.id || 'OT') + '-' + (Object.keys(documents).length + 1),
      otId:current.id || '',tecnico:current.tecnico,cliente:current.cliente || '',fecha:command.ts,
      entregadoPor:command.usuario,entregadoPorUid:command.uid,items:rows};
    documents[command.id] = receipt;next.remitosEntrega = documents;
    next.custodiaIniciada = true;next.custodiaRendida = false;next.custodiaTecnico = current.tecnico;next.custodiaEntregadaEn = command.ts;
    // Append to the current audit, never replace a concurrent note/photo/signature.
    if (next.audit && !Array.isArray(next.audit)) next.audit = Object.values(next.audit);
    audit(next, 'Entrega ' + receipt.numero + ' a ' + current.tecnico + ' · ' + deliveryDescription(rows.map(function(r){return {vendida:r.cantidad,unidad:r.unidad};})));
    return next;
  }
  async function deliver(itemIndex) {
    var ot = currentOT();
    if (deliveryBusy || renditionBusy || additionalBusy || !ot || window._impersonacionOriginal || !isAdministration()) return;
    if (itemIndex !== undefined && (!Number.isSafeInteger(itemIndex) || itemIndex < 0)) return;
    var state=materialState(ot);
    if (state.review) { notifyReview(state); return; }
    if (!ot.tecnico) { window.notify('Asigná un técnico antes de entregar materiales'); return; }
    var closed = typeof window.otEstaCerrada === 'function' ? window.otEstaCerrada(ot) : ['completada','con_observaciones'].includes(String(ot.estado || '').toLowerCase());
    var eligible = pendingDelivery(ot).filter(function(m){return (!closed || m.adicionalOT === true) && (itemIndex === undefined || m._indice === itemIndex);});
    if (!eligible.length) { window.notify('No hay materiales pendientes de entregar.'); return; }
    if (!ot.fbKey || /[.#$\[\]\/]/.test(ot.fbKey) || !(ot.ventaFbKey || ot.ventaId || ot.venta) || !window.SVOTLifecycle) {
      window.notify('No está disponible el guardado seguro de la entrega. Actualizá SisVentas.');return;
    }
    var confirmed=confirmedView(ot,'ot.entregarMateriales');
    var baseline = JSON.parse(JSON.stringify(ot)), user = window.fbAuth?.currentUser, uid = window.currentUserUid, role = window.currentRole, db = window.fbDB;
    var epoch = window._svOperacionesSesionEpoch || 0, revision = window.PERMISOS_ROLES?.[role]?.indiceRevision, context = window.svCapturarContextoOperacion?.();
    var valid = function(){return !!user && user.uid === uid && user === window.fbAuth?.currentUser && uid === window.currentUserUid && role === window.currentRole && db === window.fbDB && epoch === (window._svOperacionesSesionEpoch || 0) && revision === window.PERMISOS_ROLES?.[role]?.indiceRevision && (!context || context()) && currentOT() === ot && deliveryAllowed(ot) && deliveryFingerprint(ot) === deliveryFingerprint(baseline);};
    deliveryBusy = true;
    var finish;
    try {
      if (!window.SVOTDeliverySelection?.choose) throw Error('No está listo el selector de cantidades. Actualizá SisVentas.');
      var rows = eligible.map(function(m){
        var product=productFor(m);
        return {index:m._indice,code:m.cod||m.codigo,productKey:m.productoKey||product?.fbKey,serialRequired:product?.requiereSerie===true,description:String(m.desc || m.descripcion || m.cod || 'Material'),unit:m.unidad,pending:quantitySum([quantity(m),-n(m.entregada)])};
      });
      var preparing = window.SVOTLifecycle.prepare(ot,{kind:'delivery',manual:true}).then(value=>({value}),error=>({error}));
      var chosen = rows.map(function(r){return {index:r.index,cantidad:r.pending};});
      var serialized=rows.filter(function(r){return r.serialRequired;});
      if(serialized.length){
        var entered=await window.SVOTDeliverySelection.choose({rows:serialized,technician:ot.tecnico,valid:valid,fixed:true});
        if(!entered)return;
        for(var sel of chosen)if(serialized.some(r=>r.index===sel.index)){
          var entry=entered.find(r=>r.index===sel.index);
          if(!entry||entry.cantidad!==sel.cantidad)throw Error('Revisá los números de serie.');
          sel.series=entry.series;
        }
      }
      if (!chosen) return;
      if (!valid()) throw Error('La sesión o los materiales cambiaron. Volvé a abrir la OT.');
      finish = window.SisVentas?.carga?.mostrar?.('Registrando entrega…',{persistirAlNavegar:true});
      var ready = await preparing;
      if(ready.error)throw ready.error;
      var capability = ready.value;
      if (!valid()) throw Error('La sesión o los permisos cambiaron. Volvé a abrir la OT.');
      if (capability?.atomicStock !== true) throw Error('La entrega segura está pendiente de habilitar. No se movió stock.');
      var result = await window.SVOTLifecycle.save(ot,{entregas:chosen,...(window.SVOTLifecycle.route?.('delivery')==='direct'?{}:{manual:true})},{kind:'delivery',action:'Entrega de materiales al técnico',prepared:capability});
      if (!confirmed.session()) return;
      reconcileConfirmed(result.ot,confirmed);
      window._otGuardandoLocalHasta = Date.now() + 3000;
      if (confirmed.visible()) window.notify('✓ Entrega registrada.');
    } catch(error) { if (valid()) window.notify('No se pudo confirmar la entrega: ' + error.message + ' Verificá la OT antes de reintentar.'); }
    finally { deliveryBusy = false;if (typeof finish === 'function') finish(); }
  }
  function receiptHTML(receipt) {
    return '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(receipt.numero) + '</title><style>' +
      '*{box-sizing:border-box}body{margin:0;background:#edf1f7;color:#172238;font:14px Arial,sans-serif}main{max-width:800px;margin:24px auto;padding:32px;background:white}h1{font-size:22px}header{border-bottom:2px solid #172238;padding-bottom:16px}table{width:100%;border-collapse:collapse;margin:24px 0}td,th{text-align:left;padding:10px 6px;border-bottom:1px solid #dce2eb;overflow-wrap:anywhere}.qty{text-align:right;white-space:nowrap}footer{margin-top:48px;display:flex;justify-content:space-between;gap:24px}button{display:block;margin:20px auto;padding:12px 24px}tr,header,footer{break-inside:avoid}@media(max-width:600px){main{padding:16px;margin:0}table{font-size:12px}}@media print{@page{size:A4;margin:12mm}body{background:white}main{max-width:none;margin:0;padding:0}button{display:none}thead{display:table-header-group}}</style></head><body><main><header><h1>Remito de entrega al técnico</h1><strong>' + esc(receipt.numero) + '</strong><p>OT: ' + esc(receipt.otId) + ' · ' + esc(new Date(receipt.fecha).toLocaleString('es-AR')) + '</p><p>Técnico: <strong>' + esc(receipt.tecnico) + '</strong></p><p>Cliente: ' + esc(receipt.cliente) + '</p></header><table><thead><tr><th>Código</th><th>Material</th><th class="qty">Cantidad</th></tr></thead><tbody>' +
      receipt.items.map(function(r){return '<tr><td>' + (r.anulada?'ANULADO · ':'') + esc(r.codigo) + '</td><td>' + esc(r.descripcion) + (Array.isArray(r.series)?'<br>Serie · '+r.series.map(esc).join(', '):'') + (r.adicional ? ' · Adicional' : '') + '</td><td class="qty">' + (r.anulada?'0':esc(r.cantidad)) + ' ' + esc(r.unidad) + '</td></tr>';}).join('') +
      '</tbody></table><p>Materiales entregados bajo custodia. Este remito no acredita su instalación.</p><footer><span>Entregó: ' + esc(receipt.entregadoPor) + '</span><span>Recibió: ____________________</span></footer></main><button onclick="window.print()">Imprimir / guardar PDF</button></body></html>';
  }
  function openDeliveryReceipt(id) {
    var ot = currentOT(), receipt = ot && (ot.remitosEntrega?.[id]||window.SVOTMovements?.history(ot).issued.find(r=>r.id===id));
    if(receipt&&ot.remitosEntrega?.[id]&&window.SVOTMovements)receipt=window.SVOTMovements.decorate(ot,receipt);
    if (!receipt || window._impersonacionOriginal || !window.fbAuth?.currentUser || window.fbAuth.currentUser.uid !== window.currentUserUid) return;
    var popup = window.open('','_blank');
    if (!popup) {window.notify('Permití abrir la ventana del remito.');return;}
    popup.opener = null;popup.document.open();popup.document.write(receiptHTML(receipt));popup.document.close();
  }
  function reversibleLine(ot,index){
    var row=ot?.materiales?.[index];
    if(!row||ot.custodiaRendida||ot.eliminado||row.instalada||row.devuelta||!row.entregada||!isAdministration()||window._impersonacionOriginal)return;
    if(window.SVOTMovements?.active())return window.SVOTMovements.target(ot,index);
    for(var op of Object.values(ot.entregasFisicas||{})){
      var item=op.items?.find(i=>i.index===index&&!i.anulada&&i.proof?.revision===row.stockRevision);
      if(item&&op.tecnico===ot.tecnico&&item.productoKey===row.productoKey&&!item.proof.review)return {op,item};
    }
  }
  function pendingSlip(ot){
    if(window.SVOTMovements?.active())return window.SVOTMovements.history(ot).pending;
    return Object.values(ot.entregasFisicas||{}).flatMap(op=>op.items.filter(i=>!i.anulada&&!i.remitoId));
  }
  async function handleMovement(button,index,remove){
    var ot=currentOT(),issuing=index===undefined;
    if(!ot||ot.fbKey!==button.dataset.key||deliveryBusy||renditionBusy||additionalBusy||!isAdministration())return;
    var view=confirmedView(ot,'ot.entregarMateriales'),rev=ot._svListRevision||0,finish;
    var valid=()=>view.visible()&&currentOT()===ot&&(ot._svListRevision||0)===rev&&isAdministration()&&!window._impersonacionOriginal;
    if(!valid()||String(rev)!==button.dataset.rev)return;
    var draft,label;
    deliveryBusy=true;
    try{
      if(remove){
        if(!await window.svConfirm('¿Eliminar este remito? No cambia el stock ni la entrega. Podés volver a generar el remito.')||!valid())return;
        draft={quitarRemito:remove};label='Eliminar remito';
      }else if(issuing){
        if(!pendingSlip(ot).length)return;
        draft={emitirRemito:true};label='Generar remito';
      }else{
        var target=reversibleLine(ot,index);
        if(!target||target.op.id!==button.dataset.move)return;
        var item=target.item,p=item.proof;
        var message=target.legacy?'¿Deshacer la entrega anterior de '+item.cantidad+' × '+item.descripcion+'? Se revierte el movimiento de stock y se anula el renglón del remito.':'¿Deshacer la entrega de '+item.cantidad+' × '+item.descripcion+'?\n'+
          'Vuelven al stock general '+p.transfer+'. Se anula el ingreso por faltante de '+p.adjustment+'.'+
          (item.remitoId?'\nEl renglón quedará anulado en el remito.':'');
        if(!await window.svConfirm(message)||!valid())return;
        draft={revertirFila:{id:target.op.id,index}};label='Deshacer entrega';
      }
      if(window.SVOTLifecycle.route?.('delivery')==='direct')throw Error('Este circuito de stock aún no admite esta operación.');
      finish=window.SisVentas?.carga?.mostrar?.(remove?'Eliminando remito…':issuing?'Generando remito…':'Deshaciendo entrega…');
      var result=await window.SVOTLifecycle.save(ot,draft,{kind:'delivery',action:label});
      if(!view.session())return;
      reconcileConfirmed(result.ot,view);
      if(view.visible())window.notify(remove?'Remito eliminado. Entrega conservada.':issuing?'Remito generado.':'Entrega deshecha. Stock actualizado.');
    }catch(error){if(view.visible())window.notify(error.message);}
    finally{deliveryBusy=false;if(typeof finish==='function')finish();}
  }
  window.otMovimientoFila=handleMovement;


  function renderDeliveryReceipts(ot) {
    var anchor = document.getElementById('ot-custodia-resumen');
    if (!anchor || !anchor.parentNode) return;
    var box = document.getElementById('ot-remitos-entrega');
    if (!box) {box = document.createElement('div');box.id = 'ot-remitos-entrega';anchor.parentNode.insertBefore(box,anchor.nextSibling);}
    var receipts = Object.values(ot.remitosEntrega || {}).sort(function(a,b){return b.fecha-a.fecha;});
    if(window.SVOTMovements)receipts=receipts.map(r=>window.SVOTMovements.decorate(ot,r)).filter(Boolean);
    if(window.SVOTMovements)receipts=window.SVOTMovements.history(ot).issued.reverse().concat(receipts);
    box.innerHTML = receipts.length ? '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:10px 0"><strong style="font-size:12px">Remitos de entrega</strong>' + receipts.map(function(r){return '<button type="button" class="btn btn-sm" data-delivery-receipt="' + esc(r.id) + '">' + esc(r.numero) + '</button>';}).join('') + '</div>' : '';
    if(window.SVOTMovements?.active()&&isAdministration()&&!window._impersonacionOriginal){
      box.querySelectorAll('[data-delivery-receipt]').forEach(function(open){
        var group=document.createElement('span'),x=document.createElement('button');
        group.style.cssText='display:inline-flex;gap:3px;align-items:center';
        x.type='button';x.className='btn btn-sm';x.textContent='×';
        x.style.cssText='color:var(--red,#ef6464);min-width:32px;font-size:18px;line-height:1';
        x.title='Eliminar '+open.textContent;x.setAttribute('aria-label',x.title);
        x.dataset.key=ot.fbKey;x.dataset.rev=String(ot._svListRevision||0);
        x.onclick=function(){handleMovement(x,undefined,open.dataset.deliveryReceipt);};
        open.before(group);group.append(open,x);
      });
    }
    var pending=pendingSlip(ot);
    if(pending.length&&isAdministration()&&!window._impersonacionOriginal){
      var issue=document.createElement('button');
      issue.type='button';issue.className='btn btn-sm btn-primary';issue.dataset.key=ot.fbKey;issue.dataset.rev=String(ot._svListRevision||0);
      issue.textContent='Generar remito ('+pending.length+')';
      issue.onclick=function(){handleMovement(issue);};box.appendChild(issue);
    }
    box.querySelectorAll('[data-delivery-receipt]').forEach(function(button){button.onclick=function(){openDeliveryReceipt(button.dataset.deliveryReceipt);};});
  }

  async function installOne(index) {
    var original = currentOT();
    if (!original || !mayRend(original) || renditionBusy || additionalBusy || deliveryBusy) return;
    var rows = materialRows(original), selected = rows[index];
    if (!selected || !controllable(selected)) { window.notify('No se encontró el material. Volvé a abrir la OT.'); return; }
    var material = normalizeMaterial(selected);
    var needsDelivery = !material.custodiaActiva || n(material.entregada) <= 0;
    var recovering = needsDelivery && historicalRecoveryCandidate(original, material);
    var state=materialState(original);
    if(!recovering&&state.problems.some(function(m){return m._indice===selected._indice;})){notifyReview(state);return;}
    if (needsDelivery && !recovering) { window.notify('Confirmá primero la entrega de este material al técnico.'); return; }
    if (material.stockPendiente) { window.notify('Completá primero el stock pendiente.'); return; }
    if (!needsDelivery && material.instalada >= installationTarget(material) && !selected._recuperado) return;
    var stamp = JSON.stringify(original.materiales || []), id = original.fbKey || original.id;
    var prompt = '¿Confirmás instalado ' + (material.desc || material.cod) + '? Sólo se actualizará este ítem.';
    if (recovering) prompt += ' Se verificará el registro histórico y su consumo de stock.';
    if (selected._recuperado) prompt += ' Se conservará el renglón anterior, sin crear productos ni ventas.';
    if (!await window.svConfirm(prompt)) return;
    if (!currentOT() || (currentOT().fbKey || currentOT().id) !== id || JSON.stringify(currentOT().materiales || []) !== stamp) {window.notify('La OT cambió. Volvé a abrirla.');return;}
    var draft = JSON.parse(JSON.stringify(original));
    draft.materiales = persistedRows(rows);
    var before = draft.materiales.map(function(m){return Object.assign({},m);});
    material = normalizeMaterial(draft.materiales[index]);
    if (recovering) {material.custodiaActiva = true;material.entregada = quantity(material);material.entregadoPor = window.currentUser || 'Administración';material.entregadoA = original.tecnico || '';material.entregadoEn = Date.now();}
    material.instalada = installationTarget(material);
    material.enTecnico = 0;material.custodiaClasificada = true;material.estadoCustodia = material.devueltaPendiente ? 'devolucion_pendiente' : ((material.danada || material.faltante) ? 'incidencia' : 'instalado');
    draft.materiales[index] = material;draft.custodiaIniciada = true;
    draft.custodiaRendida = draft.materiales.filter(controllable).every(function(m){return m.custodiaActiva === true && n(m.entregada) >= quantity(m) && classified(m) >= n(m.entregada);});
    draft.custodiaRendidaPor = window.currentUser || original.tecnico || 'Técnico';draft.custodiaRendidaEn = Date.now();
    try {await persistRendition(draft,before,'Instalación individual: ' + (isAdditional(material) ? 'adicional ' : 'original ') + (material.cod || material.desc));window.notify('Instalación del ítem registrada');}
    catch(error) {window.notify('No se pudo registrar la instalación: ' + error.message);}
  }
  window.otCustodiaInstalarItem = installOne;

  function renditionActionState(ot) {
    if (!ot) {window.notify('Volvé a abrir la OT antes de rendir materiales.');return null;}
    if (renditionBusy || deliveryBusy) {window.notify('Se están guardando los materiales. Esperá a que termine.');return null;}
    if (!mayRend(ot)) {window.notify('Esta OT no permite rendir materiales. Revisá su estado y los permisos.');return null;}
    var state = materialState(ot);
    if (!state.started) {if(state.review)notifyReview(state);else window.notify('Registrá primero la entrega de materiales al técnico.');return null;}
    if ((ot.custodiaRendida || state.verified) && !correcting(ot) && !needsRendition(ot)) {window.notify('Los materiales ya están rendidos.');return null;}
    return state;
  }

  async function allInstalled() {
    if (typeof window.tienePermiso !== 'function' || !window.tienePermiso('ot.rendirMateriales')) { window.notify('No tenés permiso para rendir materiales.'); return; }
    var ot = currentOT();
    var available = renditionActionState(ot);
    if (!available) return;
    var state=available,valid=captureRendition(ot);
    if(state.review&&!state.recoverable){notifyReview(state);return;}
    if (!await window.svConfirm('¿Confirmás que todo el material entregado quedó instalado?')) return;
    if(!valid()){window.notify('La sesión, los permisos o los materiales cambiaron. Volvé a abrir la OT.');return;}
    var effectiveRows = materialRows(ot);
    ot = JSON.parse(JSON.stringify(ot));
    ot.materiales = persistedRows(effectiveRows);
    var before = (ot.materiales || []).map(function (material) { return Object.assign({}, material); });
    ot.materiales = (ot.materiales || []).map(function (raw, index) {
      if (!controllable(raw) || raw.custodiaActiva !== true && !historicalRecoveryCandidate(ot,raw)) return raw;
      var material = normalizeMaterial(raw);
      if (!material.custodiaActiva && historicalRecoveryCandidate(ot, material)) {material.custodiaActiva=true;material.entregada=quantity(material);material.entregadoPor=window.currentUser||'Administración';material.entregadoA=ot.tecnico||'';material.entregadoEn=Date.now();}
      if (!material.custodiaActiva) return material;
      material.instalada = Math.max(0, quantitySum([material.entregada,-material.devuelta]));
      material.devueltaPendiente = 0;
      material.enTecnico = 0;
      material.danada = 0;
      material.faltante = 0;
      material.custodiaClasificada = true;
      material.estadoCustodia = 'instalado';
      return material;
    });
    ot.custodiaRendida = ot.materiales.filter(controllable).every(function(m){return m.custodiaActiva === true && n(m.entregada) >= quantity(m) && classified(m) >= n(m.entregada);});
    ot.custodiaRendidaEn = Date.now();
    ot.custodiaRendidaPor = window.currentUser || ot.tecnico || 'Técnico';
    return persistRendition(ot, before, 'Rendición de materiales: todo instalado').then(function () { window.notify('✓ Materiales rendidos como instalados'); })
      .catch(function (error) { window.notify('No se pudo guardar la rendición: ' + error.message); });
  }

  function exceptionRow(material, index) {
    material = normalizeMaterial(material);
    if (!material.custodiaActiva) return '';
    return '<div class="ot-custodia-ex-row" data-index="' + index + '" data-entregada="' + Math.max(0, quantitySum([material.entregada,-material.devuelta])) + '" style="padding:12px;background:var(--bg3);border:0.5px solid var(--border);border-radius:var(--radius)">' +
      '<div style="display:flex;justify-content:space-between;gap:8px;margin-bottom:9px"><div><strong>' + esc(material.cod || '') + '</strong> · ' + esc(material.desc || '') + '</div><span class="badge b-blue">Entregado: ' + material.entregada + '</span></div>' +
      '<div style="font-size:11px;color:var(--text3);margin-bottom:7px">Indicá solamente las excepciones. El resto se calculará automáticamente como instalado.</div>' +
      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:7px">' +
        '<label style="font-size:10px;color:var(--text3)">Vuelve al depósito<input class="search-input ot-ex-return" type="number" min="0" step="1" value="' + material.devueltaPendiente + '" oninput="otCustodiaRecalcularFila(this)" style="margin-top:3px;width:100%"></label>' +
        '<label style="font-size:10px;color:var(--text3)">Sigue con técnico<input class="search-input ot-ex-tech" type="number" min="0" step="1" value="' + material.enTecnico + '" oninput="otCustodiaRecalcularFila(this)" style="margin-top:3px;width:100%"></label>' +
        '<label style="font-size:10px;color:var(--text3)">Dañado<input class="search-input ot-ex-damaged" type="number" min="0" step="1" value="' + material.danada + '" oninput="otCustodiaRecalcularFila(this)" style="margin-top:3px;width:100%"></label>' +
        '<label style="font-size:10px;color:var(--text3)">Faltante<input class="search-input ot-ex-missing" type="number" min="0" step="1" value="' + material.faltante + '" oninput="otCustodiaRecalcularFila(this)" style="margin-top:3px;width:100%"></label>' +
      '</div><div class="ot-ex-installed" style="font-size:11px;color:var(--green);margin-top:8px;font-weight:700">Se instalaron: ' + material.entregada + '</div>' +
    '</div>';
  }

  function openExceptions() {
    if (typeof window.tienePermiso !== 'function' || !window.tienePermiso('ot.rendirMateriales')) { window.notify('No tenés permiso para rendir materiales.'); return; }
    var ot = currentOT();
    var available = renditionActionState(ot);
    if (!available) return;
    if(available.review){notifyReview(available);return;}
    var previous = document.getElementById('ot-custodia-modal');
    if (previous) previous.remove();
    var overlay = document.createElement('div');
    overlay.id = 'ot-custodia-modal';
    overlay.className = 'modal-overlay';
    overlay.style.display = 'flex';
    overlay.innerHTML = '<div class="modal" style="max-width:820px;width:min(820px,96vw)">' +
      '<div class="modal-head"><div><strong>Rendición de materiales</strong><div style="font-size:11px;color:var(--text3);margin-top:2px">Sólo completá lo que no quedó instalado</div></div><button class="btn btn-sm btn-icon" onclick="document.getElementById(\'ot-custodia-modal\').remove()"><i class="ti ti-x"></i></button></div>' +
      '<div class="modal-body"><div style="display:flex;flex-direction:column;gap:9px;max-height:60vh;overflow:auto">' + (ot.materiales || []).map(exceptionRow).join('') + '</div>' +
      '<div id="ot-custodia-error" style="display:none;color:var(--red);font-size:12px;margin-top:10px"></div>' +
      '<div class="flex-end" style="margin-top:14px"><button class="btn" onclick="document.getElementById(\'ot-custodia-modal\').remove()">Cancelar</button><button class="btn btn-primary" onclick="otCustodiaGuardarExcepciones()"><i class="ti ti-device-floppy"></i> Guardar rendición</button></div></div></div>';
    document.body.appendChild(overlay);
    overlay.querySelectorAll('.ot-custodia-ex-row').forEach(function (row) { recalcRow(row); });
  }

  function recalcRow(element) {
    var row = element && element.closest ? element.closest('.ot-custodia-ex-row') : element;
    if (!row) return;
    var delivered = n(row.dataset.entregada);
    var exceptions = quantitySum([n((row.querySelector('.ot-ex-return') || {}).value),n((row.querySelector('.ot-ex-tech') || {}).value),n((row.querySelector('.ot-ex-damaged') || {}).value),n((row.querySelector('.ot-ex-missing') || {}).value)]);
    var installed = quantitySum([delivered,-exceptions]);
    var label = row.querySelector('.ot-ex-installed');
    if (label) {
      label.textContent = installed >= 0 ? 'Se instalaron: ' + installed : 'Las excepciones superan lo entregado';
      label.style.color = installed >= 0 ? 'var(--green)' : 'var(--red)';
    }
  }

  function saveExceptions() {
    var ot = currentOT();
    var modal = document.getElementById('ot-custodia-modal');
    if (!ot || !modal || !mayRend(ot) || renditionBusy || deliveryBusy) return;
    if(materialState(ot).review){notifyReview(materialState(ot));return;}
    ot = JSON.parse(JSON.stringify(ot));
    var before = (ot.materiales || []).map(function (material) { return Object.assign({}, material); });
    var invalid = '';
    modal.querySelectorAll('.ot-custodia-ex-row').forEach(function (row) {
      var index = parseInt(row.dataset.index, 10);
      var material = normalizeMaterial(ot.materiales[index]);
      var returned = n((row.querySelector('.ot-ex-return') || {}).value);
      var technician = n((row.querySelector('.ot-ex-tech') || {}).value);
      var damaged = n((row.querySelector('.ot-ex-damaged') || {}).value);
      var missing = n((row.querySelector('.ot-ex-missing') || {}).value);
      var exceptionTotal = quantitySum([returned,technician,damaged,missing]);
      if (exceptionTotal > Math.max(0, quantitySum([material.entregada,-material.devuelta]))) invalid = (material.cod || material.desc || 'Un material') + ': las excepciones superan lo entregado.';
      material.devueltaPendiente = returned;
      material.enTecnico = technician;
      material.danada = damaged;
      material.faltante = missing;
      material.instalada = Math.max(0, quantitySum([material.entregada,-material.devuelta,-exceptionTotal]));
      material.custodiaClasificada = exceptionTotal <= Math.max(0, quantitySum([material.entregada,-material.devuelta]));
      material.estadoCustodia = technician ? 'en_tecnico' : (returned ? 'devolucion_pendiente' : (damaged || missing ? 'incidencia' : 'instalado'));
      ot.materiales[index] = material;
    });
    if (invalid) {
      var error = document.getElementById('ot-custodia-error');
      if (error) { error.style.display = ''; error.textContent = invalid; }
      return;
    }
    ot.custodiaRendida = true;
    ot.custodiaRendidaEn = Date.now();
    ot.custodiaRendidaPor = window.currentUser || ot.tecnico || 'Técnico';
    return persistRendition(ot, before, 'Rendición de materiales registrada con excepciones').then(function () {
      modal.remove();
      window.notify('✓ Rendición guardada. Las devoluciones esperan recepción administrativa.');
    }).catch(function (error) { window.notify('No se pudo guardar la rendición: ' + error.message); });
  }

  var receptionBusy = false;
  async function confirmReception() {
    var ot = currentOT();
    if (!ot || !isAdministration() || receptionBusy) return;
    ot = JSON.parse(JSON.stringify(ot));
    var receptions = [];
    (ot.materiales || []).forEach(function (material) {
      var quantity = n(material.devueltaPendiente);
      if (quantity) receptions.push({ material:Object.assign({}, material), cantidad:quantity });
    });
    if (!receptions.length) { window.notify('No hay devoluciones pendientes en esta OT'); return; }
    var total = receptions.reduce(function (sum, entry) { return quantitySum([sum,entry.cantidad]); }, 0);
    receptionBusy = true;
    try {
    if (!await window.svConfirm('¿Confirmás que depósito recibió ' + total + ' unidad(es)?')) return;
    var linked = !!(ot.ventaFbKey || ot.ventaId || ot.venta);
    if (!linked && (!window.SisVentasCompras || typeof window.SisVentasCompras.receiveOTReturns !== 'function')) throw Error('No está listo el registro de la devolución. Recargá la aplicación.');
    // Para OT con venta, depósito, rendición y estados forman un único PATCH.
    // No liberar primero una reserva desde el navegador y guardar la OT después.
    var inventoryJob = linked ? Promise.resolve() : window.SisVentasCompras.receiveOTReturns(ot, receptions);
    await Promise.resolve(inventoryJob).then(function () {
      ot.materiales = (ot.materiales || []).map(function (raw) {
        var material = normalizeMaterial(raw);
        if (!material.devueltaPendiente) return material;
        material.devuelta = quantitySum([material.devuelta,material.devueltaPendiente]);
        material.devueltaPendiente = 0;
        material.recibidoEn = Date.now();
        material.recibidoPor = window.currentUser || 'Administración';
        material.estadoCustodia = material.enTecnico ? 'en_tecnico' : (material.danada || material.faltante ? 'incidencia' : (material.instalada ? 'rendido' : 'devuelto'));
        return material;
      });
      // El servidor decide el cierre usando la rendición actual y las otras OT.
      return save(ot, 'Depósito confirmó la recepción de ' + total + ' unidad(es) devueltas', {kind:'return'});
    }).then(function () { window.notify('✓ Devolución recibida y material reincorporado'); });
    } catch (error) { window.notify(error.confirmed ? error.message : 'No se pudo confirmar la devolución: ' + error.message); }
    finally { receptionBusy = false; }
  }

  var additionalBusy = false;
  async function registerAdditionalInstallation(ot, targets) {
    if(additionalBusy||deliveryBusy||renditionBusy)throw Error('Ya se están registrando materiales.');
    if(!isAdministration()||!mayRend(ot)||!window.SVOTLifecycle)throw Error('No tenés permiso para entregar y rendir estos materiales.');
    if(!ot?.fbKey||!Array.isArray(targets)||!targets.length||new Set(targets.map(t=>t.index)).size!==targets.length)throw Error('Falta identificar los adicionales guardados.');
    var identity=function(row){return JSON.stringify(['cod','productoKey','qty','vendida','cantidad','punit','sub','desc','agregadoEn','agregadoPor','ventaDestinoFbKey','ventaDestinoId','destinoVenta','origen','adicionalOT'].map(k=>row?.[k]));};
    var view=confirmedView(ot,'ot.rendirMateriales'),key=ot.fbKey;
    var valid=function(){if(!view.session()||!window.tienePermiso?.('ot.entregarMateriales'))throw Error('La sesión o los permisos cambiaron.');};
    additionalBusy=true;
    try {
      valid();var fresh=(await window.fbGet(window.fbRef(window.fbDB,'sisventas/ordenes_trabajo/'+key))).val();valid();
      if(!fresh||fresh.id!==ot.id)throw Error('La OT cambió. Volvé a abrir los materiales.');
      var current=Object.assign({},fresh,{fbKey:key});
      var selected=targets.filter(function(t){var m=current.materiales?.[t.index];if(!t.baseline||identity(m)!==identity(t.baseline)||!Number.isSafeInteger(t.index)||t.index<0||!Number.isFinite(t.quantity)||t.quantity<=0||!m||m.adicionalOT!==true||m.destinoVenta!=='original'||m.ventaDestinoFbKey!==current.ventaFbKey||String(m.cod)!==String(t.cod)||quantity(m)!==t.quantity)throw Error('Un adicional cambió. Revisá los materiales guardados.');if(['devuelta','devueltaPendiente','danada','faltante'].some(k=>n(m[k])>0)||m.stockPendiente===true||n(m.entregada)>t.quantity||n(m.instalada)>n(m.entregada))throw Error('El adicional tiene una rendición que necesita revisión.');return controllable(m);});
      if(!selected.length)return current;
      var entregas=selected.map(function(t){return {index:t.index,cantidad:quantitySum([t.quantity,-n(current.materiales[t.index].entregada)])};}).filter(t=>t.cantidad>0);
      if(entregas.length){
        var direct=window.SVOTMovements?.active?.()===true&&entregas.every(t=>!!current.materiales[t.index].productoKey&&!current.materiales[t.index].stockPendiente)&&!current.custodiaRendida;var delivery=await window.SVOTLifecycle.prepare(current,{kind:'delivery',...(direct?{manual:true}:{})});valid();if(delivery?.atomicStock!==true)throw Error('La entrega segura no está disponible.');var delivered=await window.SVOTLifecycle.save(current,{entregas:entregas,...(direct?{manual:true}:{})},{kind:'delivery',action:'Entrega de adicionales confirmados como instalados',prepared:delivery});valid();current=delivered.ot;Object.assign(ot,current);reconcileConfirmed(current,view);}
      if(selected.some(t=>n(current.materiales[t.index].instalada)<t.quantity)){
        if(selected.some(t=>identity(current.materiales?.[t.index])!==identity(t.baseline)))throw Error('Un adicional cambió. Revisá los materiales guardados.');
        var draft=JSON.parse(JSON.stringify(current));
        selected.forEach(function(t){var m=Object.assign({},draft.materiales[t.index]);if(n(m.entregada)!==t.quantity)throw Error('Falta confirmar la entrega de un adicional.');m.instalada=t.quantity;m.enTecnico=0;m.custodiaActiva=true;m.custodiaClasificada=true;m.estadoCustodia='instalado';draft.materiales[t.index]=m;});
        draft.custodiaIniciada=true;draft.custodiaRendida=draft.materiales.filter(controllable).every(m=>m.custodiaActiva===true&&n(m.entregada)>=quantity(m)&&classified(m)>=n(m.entregada));draft.custodiaRendidaEn=Date.now();draft.custodiaRendidaPor=window.currentUser||current.tecnico||'Técnico';
        var custody=await window.SVOTLifecycle.prepare(current,{kind:'custody',additional:true});valid();if(custody?.atomicStock!==true)throw Error('La rendición segura no está disponible.');var installed=await window.SVOTLifecycle.save(current,draft,{kind:'custody',action:'Instalación confirmada de los adicionales agregados',prepared:custody});valid();current=installed.ot;Object.assign(ot,current);reconcileConfirmed(current,view);
      }
      return current;
    } finally {additionalBusy=false;}
  }
  window.otCustodiaRegistrarAdicionalesInstalados=registerAdditionalInstallation;

  async function completeAdditionalStock(ot) {
    if (additionalBusy || deliveryBusy) throw Error('Ya se está registrando el stock.');
    if (!window.tienePermiso?.('ot.corregirMateriales')) throw Error('No tenés permiso para corregir materiales.');
    ot = ot || currentOT();if (!ot) throw Error('OT no encontrada');
    if (!window.SVOTLifecycle || !(ot.ventaFbKey || ot.ventaId || ot.venta)) throw Error('El registro seguro de stock está pendiente de habilitar. No se movió stock.');
    additionalBusy = true;
    var finish = window.SisVentas?.carga?.mostrar?.('Registrando stock del adicional…', {persistirAlNavegar:true});
    try {
      var originalStamp = JSON.stringify(ot), originalUser = window.fbAuth?.currentUser, originalUid = window.currentUserUid, originalRole = window.currentRole;
      var draft = JSON.parse(JSON.stringify(ot));
      if (ot.ventaFbKey || ot.ventaId || ot.venta) {
        if (!window.SVOTLifecycle) throw Error('Recargá la aplicación para guardar la rendición de forma segura.');
        var capability = await window.SVOTLifecycle.prepare(ot,{kind:'custody',additional:true});
        if (capability?.atomicStock !== true) throw Error('El registro seguro de stock está pendiente de habilitar. No se movió stock.');
      }
      if (window._impersonacionOriginal || originalUser !== window.fbAuth?.currentUser || originalUid !== window.currentUserUid || originalRole !== window.currentRole || originalStamp !== JSON.stringify(ot)) throw Error('La sesión o los materiales cambiaron. Volvé a abrir la OT.');
      for (var i=0;i<draft.materiales.length;i++) {
        var material = draft.materiales[i];if (!material.stockPendiente) continue;
        if (material.adicionalOT !== true || material.stockBaseInstalada == null) throw Error('El adicional requiere revisar su registro de instalación.');
        // The server reads stockBaseInstalada from the original row and commits
        // its consumption with this OT update, including uncertain prior receipts.
        material.stockPendiente = false;delete material.stockBaseInstalada;
      }
      draft.custodiaIniciada = true;
      var totals = summary(draft);
      draft.custodiaRendida = totals.sinClasificar === 0;
      var auditRows = (draft.audit || []).concat([{fecha:new Date().toLocaleString('es-AR'),usuario:window.currentUser||'Sistema',accion:'Stock de adicionales instalados registrado sin duplicar consumos'}]);
      if (ot.ventaFbKey || ot.ventaId || ot.venta) {
        if (!window.SVOTLifecycle) throw Error('Recargá la aplicación para guardar la rendición de forma segura.');
        var result = await window.SVOTLifecycle.save(ot, draft, {kind:'custody',action:'Stock de adicionales instalados registrado sin duplicar consumos',prepared:capability});
        Object.assign(draft,result.ot);
      } else await window.otPersistirActualizar(ot.fbKey, {materiales:draft.materiales,custodiaIniciada:true,custodiaRendida:draft.custodiaRendida,audit:auditRows});
      if (ot.ventaFbKey || ot.ventaId || ot.venta) Object.assign(ot,draft);
      else Object.assign(ot,{materiales:draft.materiales,custodiaIniciada:true,custodiaRendida:draft.custodiaRendida,audit:auditRows});
      updateGlobal();return ot;
    } finally {additionalBusy=false;if(typeof finish==='function')finish();}
  }
  window.otCustodiaCompletarStock = completeAdditionalStock;

  var correctionKey = '';
  function validateClose(ot) {
    if (!ot) return { ok:true, conObservaciones:false };
    if ((ot.materiales || []).some(function(m){return m.stockPendiente === true;})) return {ok:false,message:'Hay un adicional instalado con stock pendiente. Completá su registro en Materiales.'};
    var state=materialState(ot);
    if(state.review)return {ok:false,requiereRevision:true,message:state.message};
    var eligible = state.rows;
    if (!eligible.length) return { ok:true, conObservaciones:false };
    var verified = state.verified;
    if ((!state.started || state.pending.length) && !verified) {
      return {
        ok:false,
        requiereEntrega:true,
        materiales:eligible.length,
        message:'Hay ' + eligible.length + ' producto' + (eligible.length === 1 ? '' : 's') + ' sin entrega registrada. Administración debe registrar la entrega en Materiales antes de finalizar.'
      };
    }
    var totals = summary(ot);
    if ((!ot.custodiaRendida && !verified) || totals.sinClasificar > 0) {
      return { ok:false, message:'Falta rendir ' + (totals.sinClasificar || totals.entregados) + ' unidad(es) entregadas. Confirmá “Todo instalado” o informá las excepciones.' };
    }
    return { ok:true, conObservaciones:totals.conObservaciones, resumen:totals };
  }

  function updateGlobal() {
    var custodyUnits = 0;
    var returns = 0;
    var incidents = 0;
    (window.otData || []).forEach(function (ot) {
      var totals = summary(ot);
      custodyUnits = quantitySum([custodyUnits,totals.sinClasificar,totals.enTecnico]);
      returns = quantitySum([returns,totals.devolucionPendiente]);
      incidents = quantitySum([incidents,totals.danados,totals.faltantes]);
    });
    var metric = document.getElementById('ot-met-custodia');
    var sub = document.getElementById('ot-met-custodia-sub');
    if (metric) metric.textContent = quantitySum([custodyUnits,returns,incidents]);
    if (sub) sub.textContent = returns ? returns + ' esperando recepción' : (incidents ? incidents + ' con incidencia' : (custodyUnits ? custodyUnits + ' en técnicos' : 'sin pendientes'));
  }

  function openOT(key) {
    var modal = document.getElementById('ot-custodia-panel');
    if (modal) modal.remove();
    if (typeof window.verOT === 'function') window.verOT(key);
  }

  function openPanel() {
    if (!isAdministration()) return;
    var rows = [];
    (window.otData || []).forEach(function (ot) {
      var totals = summary(ot);
      var pending = quantitySum([totals.sinClasificar,totals.devolucionPendiente,totals.enTecnico,totals.danados,totals.faltantes]);
      if (!pending) return;
      var materiales = controllableMaterials(ot).map(function (raw) {
        var material = normalizeMaterial(raw);
        if (!material.custodiaActiva) return '';
        var sinClasificar = Math.max(0, quantitySum([material.entregada,-classified(material)]));
        var estados = [];
        if (sinClasificar) estados.push('sin rendir: ' + sinClasificar);
        if (material.devueltaPendiente) estados.push('por recibir: ' + material.devueltaPendiente);
        if (material.enTecnico) estados.push('con técnico: ' + material.enTecnico);
        if (material.danada) estados.push('dañado: ' + material.danada);
        if (material.faltante) estados.push('faltante: ' + material.faltante);
        if (!estados.length) return '';
        var codigo = material.cod || material.codigo || '';
        var descripcion = material.desc || material.descripcion || (productFor(material) || {}).nombre || 'Producto sin descripción';
        return '<div style="margin-bottom:5px"><strong>' + esc(descripcion) + '</strong>' +
          (codigo ? '<div style="font-size:10px;color:var(--text3)">' + esc(codigo) + '</div>' : '') +
          '<div style="font-size:11px;color:var(--text2)">' + esc(estados.join(' · ')) + '</div></div>';
      }).filter(Boolean).join('');
      rows.push('<tr><td><strong>' + esc(ot.id || 'OT') + '</strong><div style="font-size:10px;color:var(--text3)">' + esc(ot.cliente || '') + '</div></td><td>' + esc(ot.custodiaTecnico || ot.tecnico || 'Sin asignar') + '</td><td>' + (materiales || '<span style="color:var(--text3)">Sin detalle disponible</span>') + '</td><td>' +
        (totals.sinClasificar ? '<span class="badge b-amber">Sin rendir ' + totals.sinClasificar + '</span> ' : '') +
        (totals.devolucionPendiente ? '<span class="badge b-amber">Por recibir ' + totals.devolucionPendiente + '</span> ' : '') +
        (totals.enTecnico ? '<span class="badge b-blue">Con técnico ' + totals.enTecnico + '</span> ' : '') +
        (totals.danados ? '<span class="badge b-red">Dañado ' + totals.danados + '</span> ' : '') +
        (totals.faltantes ? '<span class="badge b-red">Faltante ' + totals.faltantes + '</span>' : '') +
        '</td><td class="tr"><button class="btn btn-sm" onclick="otCustodiaAbrirOT(\'' + esc(ot.fbKey || ot.id || '') + '\')">Ver OT</button></td></tr>');
    });
    var previous = document.getElementById('ot-custodia-panel');
    if (previous) previous.remove();
    var overlay = document.createElement('div');
    overlay.id = 'ot-custodia-panel';
    overlay.className = 'modal-overlay';
    overlay.style.display = 'flex';
    overlay.innerHTML = '<div class="modal" style="max-width:1080px;width:min(1080px,96vw)"><div class="modal-head"><div><strong>Material en custodia</strong><div style="font-size:11px;color:var(--text3);margin-top:2px">Equipos que requieren rendición, recepción o seguimiento</div></div><button class="btn btn-sm btn-icon" onclick="document.getElementById(\'ot-custodia-panel\').remove()"><i class="ti ti-x"></i></button></div><div class="modal-body"><div class="table-wrap"><table><thead><tr><th>OT</th><th>Técnico</th><th>Material y cantidad</th><th>Situación</th><th></th></tr></thead><tbody>' + (rows.join('') || '<tr><td colspan="5" style="padding:28px;text-align:center;color:var(--text3)">No hay materiales pendientes de rendición.</td></tr>') + '</tbody></table></div></div></div>';
    document.body.appendChild(overlay);
  }

  window.SVOTDeliveryReceipt = Object.freeze({prepare:prepareDelivery,html:receiptHTML});
  window.otCustodiaVerRemito = openDeliveryReceipt;
  window.otCustodiaEsMaterialControlable = controllable;
  window.otCustodiaNormalizarMaterial = normalizeMaterial;
  window.otCustodiaDescripcionEntrega = deliveryDescription;
  window.otCustodiaRenderMateriales = render;
  window.otCustodiaEntregar = deliver;
  window.otCustodiaTodoInstalado = allInstalled;
  window.otCustodiaAbrirExcepciones = openExceptions;
  window.otCustodiaRecalcularFila = recalcRow;
  window.otCustodiaGuardarExcepciones = saveExceptions;
  window.otCustodiaConfirmarRecepcion = confirmReception;
  window.otCustodiaValidarCierre = validateClose;
  window.otCustodiaResumen = summary;
  window.otCustodiaActualizarResumenGlobal = updateGlobal;
  window.otCustodiaAbrirPanel = openPanel;
  window.otCustodiaAbrirOT = openOT;
})();
