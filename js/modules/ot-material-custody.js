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
    var archivedPending=ot.eliminado===true&&(ot.materiales||[]).some(function(m){return typeof m.entregada==='number'&&typeof m.instalada==='number'&&typeof m.devuelta==='number'&&quantitySum([m.entregada,-m.instalada,-m.devuelta])>0;});
    return (!closed || correcting(ot) || archivedPending) && !(ot.materiales || []).some(function(m){return m.stockPendiente === true;});
  }
  var renditionBusy = false;
  async function persistRendition(draft, before, action) {
    if (renditionBusy || deliveryBusy || receptionBusy || additionalBusy) throw Error("Ya hay una operación de materiales en curso.");
    var original = currentOT();
    if (!original || !mayRend(original)) throw Error('No tenés permiso para corregir esta OT.');
    var confirmed=confirmedView(draft,'ot.rendirMateriales');
    renditionBusy = true;
    var finish = window.SisVentas?.carga?.mostrar?.('Guardando materiales y stock…', {persistirAlNavegar:true});
    try {
      var installationChanged = (draft.materiales || []).some(function(material,index){return n(material.instalada ?? material.cantidadInstalada) !== n((before[index] || {}).instalada ?? (before[index] || {}).cantidadInstalada);});
      var valid = captureRendition(original), capability = null;
      {
        if (!window.SVOTLifecycle) throw Error('Recargá la aplicación para guardar la rendición de forma segura.');
        capability = await window.SVOTLifecycle.prepare(original,{kind:'custody'});
      }
      if (!valid()) throw Object.assign(Error('La sesión, los permisos o los materiales cambiaron. Volvé a abrir la OT.'),{code:'SV_OT_RENDITION_CHANGED'});
      // La rendición actualiza la misma OT; instalar no descuenta inventario.
      // El puerto directo debe validar la operación completa antes de confirmar.
      if (installationChanged && capability?.atomicStock !== true) throw Error('La instalación segura está pendiente de habilitar. No se movió stock.');
      var saved = await save(draft, action, {prepared:capability});
      if (confirmed.visible() && typeof window.actualizarPanelIntegridadOT === 'function') window.actualizarPanelIntegridadOT();
      return saved;
    } finally { renditionBusy = false; if (typeof finish === 'function') finish(); }
  }

  function currentOT() {
    // verOT stores the technical key, falling back to the number only for unkeyed rows.
    var selected = null;
    for (var ot of window.otData || []) {
      if (!ot || !(ot.fbKey || ot.id) || (ot.fbKey || ot.id) !== window.otActualId) continue;
      if (selected) return null;
      selected = ot;
    }
    return selected;
  }

  // A subscription can replace this record while its own commit is awaiting a
  // response. Intent guards apply before sending; reconciliation follows stable
  // identity and revision, never the old object's reference or old fingerprint.
  function confirmedView(ot, permission) {
    var key=ot.fbKey,uid=window.currentUserUid,user=window.fbAuth?.currentUser,role=window.currentRole,db=window.fbDB;
    var epoch=window._svOperacionesSesionEpoch,revision=window.PERMISOS_ROLES?.[role]?.indiceRevision,route=window.location?.hash;
    function session(){return !window._impersonacionOriginal&&uid===window.currentUserUid&&user===window.fbAuth?.currentUser&&(!window.fbAuth||!!user&&user.uid===uid)&&role===window.currentRole&&db===window.fbDB&&epoch===window._svOperacionesSesionEpoch&&revision===window.PERMISOS_ROLES?.[role]?.indiceRevision&&(permission===null||window.tienePermiso?.(permission)===true);}
    function visible(){var selected=currentOT(),page=document.getElementById('page-ordentrabajo'),detail=document.getElementById('ot-detalle-view');return session()&&selected?.fbKey===key&&route===window.location?.hash&&(!page||page.classList.contains('active'))&&(!detail||detail.style.display!=='none');}
    return {key:key,session:session,visible:visible};
  }
  function reconcileConfirmed(ot, view) {
    if (!view.session()) return null;
    var current=(window.otData||[]).find(function(row){return row?.fbKey===view.key;});
    if (!current) return null; // Never recreate a record removed by a later update.
    var revision=function(row){return Number.isSafeInteger(row?._svListRevision)&&row._svListRevision>=0?row._svListRevision:0;};
    if (revision(current)<=revision(ot)) {
      if(ot.stockTransition?.kind==='undoDelivery' && ot.stockTransition.operationId===ot._svListOperation){
        if(!ot.remitosEntrega)delete current.remitosEntrega;
        if(!ot.custodiaTecnico)delete current.custodiaTecnico;
      }
      Object.assign(current,ot);
    }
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

  function captureRendition(ot,view) {
    view=view||confirmedView(ot,'ot.rendirMateriales');
    var stamp=function(o){return JSON.stringify([o.estado,o._svListRevision,o.stockFlowRevision,o.materiales,o.items,o.custodiaIniciada,o.custodiaRendida]);},before=stamp(ot);
    return function(){return view.visible()&&currentOT()===ot&&stamp(ot)===before&&mayRend(ot);};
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

  async function saveWithEvidence(original,draft,options,view) {
    var lifecycle=window.SVOTLifecycle;
    try { return await lifecycle.save(original,draft,options); }
    catch (error) {
      // Sólo conciliar el intento que acabamos de despachar, nunca uno anterior.
      // El puerto directo simple conserva el pendiente para la relectura explícita al reabrir.
      var returning=options.kind==='return';
      if(returning&&!lifecycle.hasJointCommit?.())throw error;
      // Al salir de la ficha, conciliar la devolución sin pintar la nueva vista.
      if(error?.code!=='SV_STOCK_WRITE_UNCONFIRMED'||!error.operationId||
         lifecycle!==window.SVOTLifecycle||!(returning?view.session():view.visible())||typeof lifecycle.resolve!=='function')throw error;
      var result;
      try {result=await lifecycle.resolve(original);} catch (_) {throw error;}
      var cert=result?.ot?.stockTransition;
      if(lifecycle!==window.SVOTLifecycle||!view.session()||!result?.confirmed||
         result.status!=='committed'||result.operationId!==error.operationId||result.ot?.fbKey!==view.key||
         cert?.operationId!==error.operationId||cert.otKey!==view.key||cert.kind!==(options.kind==='return'?'returnReceived':options.kind))throw error;
      return result;
    }
  }
  function save(ot, action, options) {
    if (!ot) return Promise.reject(new Error('OT no encontrada'));
    var view=confirmedView(ot,options?.kind==='return'?'ot.entregarMateriales':'ot.rendirMateriales');
    if (action) audit(ot, action);
    window._otGuardandoLocalHasta = Date.now() + 3000;
    var original=currentOT();
    if(!original||original.fbKey!==ot.fbKey||!view.visible())return Promise.reject(Error('La OT cambió. Volvé a abrirla.'));
    var opts={kind:options?.kind || 'custody',action:action || '',...(options?.prepared?{prepared:options.prepared}:{})};
    var promise = window.SVOTLifecycle
      ? saveWithEvidence(original,ot,opts,view).then(function(result){Object.assign(ot,result.ot);return result;})
      : Promise.reject(new Error('Recargá la aplicación para guardar la rendición de forma segura.'));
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
    var canDeliver = ot.eliminado!==true && isAdministration() && !window._impersonacionOriginal && (!closed || material.adicionalOT === true) && quantity(material) > n(material.entregada) && !materialState(ot).review;
    var deliveryAction = canDeliver ? '<button type="button" class="btn btn-sm" onclick="otCustodiaEntregar(' + index + ')">Entregar</button>' : '';
    if (!controllable(material)) return '';
    if (!closed) {
      var documents=Object.values(ot.remitosEntrega||{});
      for(var doc of documents){
        if(!Array.isArray(doc?.items)||!doc.items.some(it=>it?.index===index)||!undoTarget(ot,index,doc.id))continue;
        var working=undoWork?.key===ot.fbKey;
        if(doc.items[0].index!==index){
          deliveryAction+='<button type="button" class="btn btn-sm" data-undo-link="'+esc(doc.id)+'" data-ot-key="'+esc(ot.fbKey)+'" '+(working?'disabled ':'')+'onclick="otCustodiaIrADeshacer('+index+',this)">Ir al remito '+esc(doc.numero)+' · fila '+(doc.items[0].index+1)+'</button>';
          continue;
        }
        var label=working&&undoWork.id===doc.id?'Deshaciendo entrega…':doc.items.length>1?'Deshacer remito completo':'Deshacer entrega';
        deliveryAction += '<button type="button" class="btn btn-sm" data-ot-key="'+esc(ot.fbKey)+'" '+(working?'disabled ':'')+'data-remito="'+esc(doc.id)+'" onclick="otCustodiaDeshacerEntrega(' + index + ',this.dataset.remito,this.dataset.otKey)">'+label+(documents.length>1||doc.items.length>1?' · '+esc(doc.numero):'')+'</button>';
      }
    }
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
      deliver.style.display = ot.eliminado!==true && admin && (canDeliver || state.review) ? '' : 'none';
      // Keep the loading indicator's nodes mounted so it can release the button.
      var label = document.getElementById('ot-entregar-materiales-label');
      if (label) label.textContent = state.review ? 'Revisar entrega' : deliveryStarted ? 'Entregar materiales pendientes' : 'Entregar materiales al técnico';
    }
    if (allInstalled) allInstalled.style.display = !isClosed && mayRend(ot) && deliveryStarted && (!state.review || state.recoverable) && (!renditionDone || correcting(ot) || needsRendition(ot)) ? '' : 'none';
    if (exceptions) exceptions.style.display = !isClosed && mayRend(ot) && deliveryStarted && !state.review && (!renditionDone || correcting(ot) || needsRendition(ot)) ? '' : 'none';
    if (receive) receive.style.display = canReceive(ot, totals) ? '' : 'none';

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
      if (!state.review && admin && !renditionDone && deliveryStarted && !closedRecord && window.SVOTLifecycle?.canUndoDelivery?.() !== true)
        status.textContent += '. Para devolver material sin instalar, registrá la excepción en la rendición y confirmá su recepción en depósito.';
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

  // Delivery and its receipt are one OT transaction. Stock changes only on physical transfer.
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
  var undoWork;
  function undoTarget(ot,index,id) {
    if(typeof window.SVOTLifecycle?.prepare!=='function'||typeof window.SVOTLifecycle?.save!=='function')return;
    if (!ot || window.currentRole !== 'admin' || !deliveryAllowed(ot) || ot.eliminado || ot.custodiaRendida ||
        !['pendiente','en_curso','en_proceso','asignada'].includes(ot.estado) || !Number.isSafeInteger(index)) return;
    try {
      if(window.SVOTLifecycle?.route('delivery')==='direct'){
        if(!window.SVOTLifecycle.canUndoDelivery?.())return;
        if(id==null&&Object.keys(ot.remitosEntrega||{}).length!==1)return;
        var proof=window.SVStockCleanOTPatch?.undoTarget(ot,id??Object.keys(ot.remitosEntrega)[0],ot.fbKey);
        return proof?.selected.some(x=>x.rowKey===String(index))?proof:undefined;
      }
      if(window.SVOTLifecycle?.route('delivery')!=='service'||!ot.deshacerEntrega||window.SVOTLifecycle.canUndoDelivery?.()!==true)return;
    }catch(_){return;}
    var receipts=Object.values(ot.remitosEntrega||{}), r=receipts[0], m=ot.materiales?.[index];
    if ((id!=null&&id!==r?.id)||receipts.length!==1 || r?.items?.length!==1 || r.items[0].index!==index || !m?.custodiaActiva ||
        m.entregada!==r.items[0].cantidad || m.instalada || m.devuelta || m.devueltaPendiente || m.cantidadInstalada ||
        m.enTecnico || m.faltante || m.danada || m.stockRevision!==1 || ot._svListOperation!==r.id) return;
    return {receipt:r,transfer:ot.deshacerEntrega.transfer,adjustment:ot.deshacerEntrega.adjustment};
  }
  window.otCustodiaIrADeshacer = function(index,link){
    var ot=currentOT(),id=link.dataset.undoLink;
    if(!ot||ot.fbKey!==link.dataset.otKey||deliveryBusy||!undoTarget(ot,index,id))return;
    var buttons=document.getElementById('ot-materiales')?.querySelectorAll('[data-remito]')||[];
    for(var button of buttons){
      if(button.dataset.otKey===ot.fbKey&&button.dataset.remito===id&&!button.disabled){
        button.focus();
        return;
      }
    }
  };
  window.otCustodiaDeshacerEntrega = async function(index,id,otKey) {
    var ot=currentOT();
    if(otKey!=null&&otKey!==ot?.fbKey)return;
    var proof=undoTarget(ot,index,id),r=proof?.receipt;
    if(!r){
      if(id&&ot&&!Object.hasOwn(ot.remitosEntrega||{},id))window.notify('El remito ya no está vigente. Revisá las entregas de la OT.');
      return;
    }
    if (deliveryBusy || renditionBusy || receptionBusy || additionalBusy) return;
    var view=confirmedView(ot,'ot.entregarMateriales');
    function signature(target){
      if(!target)return null;
      return JSON.stringify([window.SVOTLifecycle.route('delivery'),ot._svListRevision,target.receipt,target.moves,ot.stockTransition,ot.deshacerEntrega,
        target.receipt.items.map(it=>ot.materiales[it.index])]);
    }
    var baseline=signature(proof), lifecycle=window.SVOTLifecycle, retired=false, dismiss, finish;
    var route=lifecycle.route('delivery'), service=window.SISVENTAS_FUNCTIONS?.cotizadorProveedor;
    function active(){return !retired&&lifecycle===window.SVOTLifecycle&&view.session()&&
      (route!=='service'||service===window.SISVENTAS_FUNCTIONS?.cotizadorProveedor);}
    function valid(){return active() && view.visible() && currentOT()===ot && signature(undoTarget(ot,index,r.id))===baseline;}
    if(!valid())return;
    function stopProgress(){
      var close=finish;finish=null;
      if(typeof close==='function')close();
    }
    function retire(){
      retired=true;
      dismiss?.();
      stopProgress();
      document.getElementById('ot-materiales')?.querySelectorAll?.('[data-remito],[data-undo-link]').forEach(function(button){
        if(button.dataset.otKey===ot.fbKey)button.remove();
      });
    }
    var events=['sisventas:session-ended','sisventas:session-changed','sisventas:role-changed','sisventas:database-changed','sisventas:permissions-changed'];
    events.forEach(name=>document.addEventListener?.(name,retire));
    deliveryBusy=true;
    try {
      var detalle=r.items.map(it=>it.cantidad+' × '+(it.codigo||it.descripcion||it.productoKey)+' (fila '+(it.index+1)+')').join('\n');
      var saldos=proof.moves?proof.moves.map(m=>m.productKey+': reintegro '+m.transfer+', ajuste anulado '+m.adjustment).join('\n'):
        'Vuelven al stock general '+proof.transfer+' unidades y se anula el ajuste de '+proof.adjustment+'.';
      var question='¿Deshacer la entrega del remito '+r.numero+'?\n'+
        (r.items.length>1?'Se deshará el remito completo, no sólo la fila seleccionada.\n':'')+detalle+'\n'+saldos;
      if (!await window.svConfirm(question,{onConfirmMounted:function(cancel){dismiss=cancel;if(!valid())cancel();}}))return;
      dismiss=null;
      if (!valid()) return;
      undoWork={key:ot.fbKey,id:r.id};
      render(ot);
      finish=window.SisVentas?.carga?.mostrar?.('Deshaciendo entrega…');
      var prepared=await window.SVOTLifecycle.prepare(ot,{kind:'delivery'});
      if (!valid() || prepared?.atomicStock!==true) throw Error('Revisá la OT antes de continuar.');
      var result=await window.SVOTLifecycle.save(ot,{undoDelivery:r.id},{kind:'delivery',action:'Deshacer entrega al técnico',prepared});
      if (!active()) return;
      reconcileConfirmed(result.ot,view);
      if (view.visible()) window.notify('Entrega deshecha. El material quedó pendiente.');
    } catch(error) {
      if(!active()||!view.visible())return;
      if(error?.code==='SV_STOCK_WRITE_UNCONFIRMED'||error?.confirmed===true){
        try{
          var recovered=await window.SVOTLifecycle.resolve(ot);
          if(!active()||!view.visible())return;
          if(recovered?.confirmed&&recovered.ot?.stockTransition?.undoDelivery===r.id){
            reconcileConfirmed(recovered.ot,view);
            window.notify('Entrega deshecha. El material quedó pendiente.');
            return;
          }
        }catch(_){}
        if(active()&&view.visible())window.notify('No se pudo verificar el remito '+r.numero+'. Revisá la operación pendiente. No vuelvas a enviarla.');
      }else window.notify('Revisá la entrega antes de reintentar. '+error.message);
    }
    finally {
      events.forEach(name=>document.removeEventListener?.(name,retire));
      deliveryBusy=false;
      var refresh=undoWork;
      undoWork=null;
      stopProgress();
      if(refresh&&active()&&view.visible())render(currentOT());
    }
  };
  async function deliver(itemIndex) {
    var ot = currentOT();
    if (deliveryBusy || renditionBusy || receptionBusy || additionalBusy || !ot || ot.eliminado===true || window._impersonacionOriginal || !isAdministration()) return;
    if (itemIndex !== undefined && (!Number.isSafeInteger(itemIndex) || itemIndex < 0)) return;
    var state=materialState(ot);
    if (state.review) { notifyReview(state); return; }
    if (!ot.tecnico) { window.notify('Asigná un técnico antes de entregar materiales'); return; }
    var closed = typeof window.otEstaCerrada === 'function' ? window.otEstaCerrada(ot) : ['completada','con_observaciones'].includes(String(ot.estado || '').toLowerCase());
    var eligible = pendingDelivery(ot).filter(function(m){return (!closed || m.adicionalOT === true) && (itemIndex === undefined || m._indice === itemIndex);});
    if (!eligible.length) { window.notify('No hay materiales pendientes de entregar.'); return; }
    if (!ot.fbKey || /[.#$\[\]\/]/.test(ot.fbKey) || !window.SVOTLifecycle) {
      window.notify('No está disponible el guardado seguro de la entrega. Actualizá SisVentas.');return;
    }
    var confirmed=confirmedView(ot,'ot.entregarMateriales');
    var baseline = JSON.parse(JSON.stringify(ot)), user = window.fbAuth?.currentUser, uid = window.currentUserUid, role = window.currentRole, db = window.fbDB;
    var epoch = window._svOperacionesSesionEpoch || 0, revision = window.PERMISOS_ROLES?.[role]?.indiceRevision, context = window.svCapturarContextoOperacion?.();
    var valid = function(){return confirmed.visible()&&!!user && user.uid === uid && user === window.fbAuth?.currentUser && uid === window.currentUserUid && role === window.currentRole && db === window.fbDB && epoch === (window._svOperacionesSesionEpoch || 0) && revision === window.PERMISOS_ROLES?.[role]?.indiceRevision && (!context || context()) && currentOT() === ot && ot._svListRevision === baseline._svListRevision && ot.stockFlowRevision === baseline.stockFlowRevision && deliveryAllowed(ot) && deliveryFingerprint(ot) === deliveryFingerprint(baseline);};
    deliveryBusy = true;
    var finish;
    try {
      if (!window.SVOTDeliverySelection?.choose) throw Error('No está listo el selector de cantidades. Actualizá SisVentas.');
      var rows = eligible.map(function(m){
        var product=productFor(m);
        return {index:m._indice,code:m.cod||m.codigo,productKey:m.productoKey||product?.fbKey,serialRequired:product?.requiereSerie===true,description:String(m.desc || m.descripcion || m.cod || 'Material'),unit:m.unidad,pending:quantitySum([quantity(m),-n(m.entregada)])};
      });
      // Capture the service stock version before the user confirms quantities.
      var lifecycle=window.SVOTLifecycle, route=lifecycle.route?.('delivery');
      if (route!=='direct' && route!=='service' && (route!==undefined || window.SISVENTAS_FUNCTIONS?.cotizadorProveedor)) throw Error('Actualizá el módulo de entrega antes de continuar.');
      var deliveryTicket = route==='service' ? Symbol() : undefined;
      var capability = route==='service' ? await lifecycle.prepare(ot,{kind:'delivery',deliveryTicket,stockIndexes:rows.map(function(row){return row.index;})}) : null;
      if (route==='service' && capability?.deliveryTicket!==deliveryTicket) throw Error('No se pudo verificar la versión de stock. Actualizá el servicio antes de entregar.');
      if (!valid()) throw Error('La sesión o los materiales cambiaron. Volvé a abrir la OT.');
      var chosen = await window.SVOTDeliverySelection.choose({rows:rows,technician:ot.tecnico,valid:valid});
      if (!chosen) return;
      if (lifecycle!==window.SVOTLifecycle || route!==lifecycle.route?.('delivery')) throw Error('Cambió el servicio. Volvé a preparar la entrega.');
      if (!valid()) throw Error('La sesión o los materiales cambiaron. Volvé a abrir la OT.');
      finish = window.SisVentas?.carga?.mostrar?.('Registrando entrega y remito…',{persistirAlNavegar:true});
      if (!capability) capability = await window.SVOTLifecycle.prepare(ot,{kind:'delivery'});
      if (!valid()) throw Error('La sesión o los permisos cambiaron. Volvé a abrir la OT.');
      if (capability?.atomicStock !== true) throw Error('La entrega segura está pendiente de habilitar. No se movió stock.');
      var result = await saveWithEvidence(ot,{entregas:chosen},{kind:'delivery',action:'Entrega de materiales al técnico',prepared:capability,...(deliveryTicket?{deliveryTicket}:{})},confirmed);
      if (!confirmed.session()) return;
      reconcileConfirmed(result.ot,confirmed);
      window._otGuardandoLocalHasta = Date.now() + 3000;
      if (confirmed.visible()) window.notify('✓ Entrega registrada y remito generado.');
    } catch(error) { if (valid()) window.notify('No se pudo confirmar la entrega: ' + error.message + ' Verificá la OT antes de reintentar.'); }
    finally { deliveryBusy = false;if (typeof finish === 'function') finish(); }
  }
  function receiptHTML(receipt) {
    return '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(receipt.numero) + '</title><style>' +
      '*{box-sizing:border-box}body{margin:0;background:#edf1f7;color:#172238;font:14px Arial,sans-serif}main{max-width:800px;margin:24px auto;padding:32px;background:white}h1{font-size:22px}header{border-bottom:2px solid #172238;padding-bottom:16px}table{width:100%;border-collapse:collapse;margin:24px 0}td,th{text-align:left;padding:10px 6px;border-bottom:1px solid #dce2eb;overflow-wrap:anywhere}.qty{text-align:right;white-space:nowrap}footer{margin-top:48px;display:flex;justify-content:space-between;gap:24px}button{display:block;margin:20px auto;padding:12px 24px}tr,header,footer{break-inside:avoid}@media(max-width:600px){main{padding:16px;margin:0}table{font-size:12px}}@media print{@page{size:A4;margin:12mm}body{background:white}main{max-width:none;margin:0;padding:0}button{display:none}thead{display:table-header-group}}</style></head><body><main><header><h1>Remito de entrega al técnico</h1><strong>' + esc(receipt.numero) + '</strong><p>OT: ' + esc(receipt.otId) + ' · ' + esc(new Date(receipt.fecha).toLocaleString('es-AR')) + '</p><p>Técnico: <strong>' + esc(receipt.tecnico) + '</strong></p><p>Cliente: ' + esc(receipt.cliente) + '</p></header><table><thead><tr><th>Código</th><th>Material</th><th class="qty">Cantidad</th></tr></thead><tbody>' +
      receipt.items.map(function(r){return '<tr><td>' + esc(r.codigo) + '</td><td>' + esc(r.descripcion) + (Array.isArray(r.series)?'<br>Serie · '+r.series.map(esc).join(', '):'') + (r.adicional ? ' · Adicional' : '') + '</td><td class="qty">' + esc(r.cantidad) + ' ' + esc(r.unidad) + '</td></tr>';}).join('') +
      '</tbody></table><p>Materiales entregados bajo custodia. Este remito no acredita su instalación.</p><footer><span>Entregó: ' + esc(receipt.entregadoPor) + '</span><span>Recibió: ____________________</span></footer></main><button onclick="window.print()">Imprimir / guardar PDF</button></body></html>';
  }
  function deliveryReceipt(ot,id) {
    if (!id || !ot?.remitosEntrega || !Object.hasOwn(ot.remitosEntrega,id)) return null;
    var r=ot.remitosEntrega[id];
    if (!r || r.id!==id || !Array.isArray(r.items) || !r.items.length ||
        (r.otId!=null && r.otId!==(ot.id||''))) return null;
    // Older receipts predate stock proofs. Never reconstruct them from current custody.
    var last=ot.stockTransition, active=last?.operationId===id;
    if (!active && !Object.hasOwn(r,'stockProof')) return r;
    var proof=active?last:r.stockProof;
    if (!proof || (active && r.stockProof) || proof.schema!==1 || proof.kind!=='delivery' ||
        proof.operationId!==id || proof.otKey!==ot.fbKey || r.otId!==ot.id ||
        !r.entregadoPorUid || proof.authority?.uid!==r.entregadoPorUid || proof.at!==r.fecha ||
        proof.lineCount!==r.items.length || proof.lines?.length!==r.items.length) return null;
    return r.items.every(function(item,i){
      var line=proof.lines[i],group=proof.groups?.[line?.group];
      return item && line && group && line.operationId===id && group.operationId===id &&
        line.index===i && line.rowKey===String(item.index) && group.productKey===item.productoKey &&
        line.qty>0 && group.denominator>0 && line.qty/group.denominator===item.cantidad;
    })?r:null;
  }
  function openDeliveryReceipt(id) {
    var ot = currentOT(), receipt = deliveryReceipt(ot,id);
    if (!receipt || window._impersonacionOriginal || !window.fbAuth?.currentUser || window.fbAuth.currentUser.uid !== window.currentUserUid) return;
    var popup = window.open('','_blank');
    if (!popup) {window.notify('Permití abrir la ventana del remito.');return;}
    popup.opener = null;popup.document.open();popup.document.write(receiptHTML(receipt));popup.document.close();
  }
  function renderDeliveryReceipts(ot) {
    var anchor = document.getElementById('ot-custodia-resumen');
    if (!anchor || !anchor.parentNode) return;
    var box = document.getElementById('ot-remitos-entrega');
    if (!box) {box = document.createElement('div');box.id = 'ot-remitos-entrega';anchor.parentNode.insertBefore(box,anchor.nextSibling);}
    var receipts = Object.keys(ot.remitosEntrega || {}).map(function(id){return deliveryReceipt(ot,id);}).filter(Boolean).sort(function(a,b){return b.fecha-a.fecha;});
    box.innerHTML = receipts.length ? '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:10px 0"><strong style="font-size:12px">Remitos de entrega</strong>' + receipts.map(function(r){return '<button type="button" class="btn btn-sm" data-delivery-receipt="' + esc(r.id) + '">' + esc(r.numero) + '</button>';}).join('') + '</div>' : '';
    box.querySelectorAll('[data-delivery-receipt]').forEach(function(button){var view=confirmedView(ot,null);
      var id=button.dataset.deliveryReceipt,receipt=deliveryReceipt(ot,id),snapshot=JSON.stringify(receipt);
      button.onclick=function(){
        if(!view.visible())return;
        if(!receipt || deliveryReceipt(currentOT(),id)!==receipt || JSON.stringify(receipt)!==snapshot){
          window.notify?.('El remito cambió. Volvé a abrir la OT para revisarlo.');return;
        }
        openDeliveryReceipt(id);
      };});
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
    var view=confirmedView(original,'ot.rendirMateriales'),valid=captureRendition(original,view);
    var prompt = '¿Confirmás instalado ' + (material.desc || material.cod) + '? Sólo se actualizará este ítem.';
    if (recovering) prompt += ' Se verificará el registro histórico y su consumo de stock.';
    if (selected._recuperado) prompt += ' Se conservará el renglón anterior, sin crear productos ni ventas.';
    if (!await window.svConfirm(prompt)) return;
    if (!valid()) {if(view.visible())window.notify('La OT cambió. Volvé a abrirla.');return;}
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
    try {await persistRendition(draft,before,'Instalación individual: ' + (isAdditional(material) ? 'adicional ' : 'original ') + (material.cod || material.desc));if(view.visible())window.notify('Instalación del ítem registrada');}
    catch(error) {if(view.visible())window.notify('No se pudo registrar la instalación: ' + error.message);}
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
    var view=confirmedView(ot,'ot.rendirMateriales'),state=available,valid=captureRendition(ot,view);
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
    return persistRendition(ot, before, 'Rendición de materiales: todo instalado').then(function () { if(view.visible())window.notify('✓ Materiales rendidos como instalados'); })
      .catch(function (error) { if(view.visible()||error.code==='SV_OT_RENDITION_CHANGED')window.notify('No se pudo guardar la rendición: ' + error.message); });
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

  var exceptionContexts=new WeakMap();
  function openExceptions() {
    if (typeof window.tienePermiso !== 'function' || !window.tienePermiso('ot.rendirMateriales')) { window.notify('No tenés permiso para rendir materiales.'); return; }
    var ot = currentOT();
    var available = renditionActionState(ot);
    if (!available) return;
    if(available.review){notifyReview(available);return;}
    var previous = document.getElementById('ot-custodia-modal');
    if (previous) previous.remove();
    var overlay = document.createElement('div');
    exceptionContexts.set(overlay,captureRendition(ot));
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
    if (!modal || renditionBusy || deliveryBusy || receptionBusy || additionalBusy) return;
    if(!ot||!exceptionContexts.get(modal)?.()){modal.remove();return;}
    if(materialState(ot).review){notifyReview(materialState(ot));return;}
    var view=confirmedView(ot,'ot.rendirMateriales');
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
      if(view.visible())window.notify('✓ Rendición guardada. Las devoluciones esperan recepción administrativa.');
    }).catch(function (error) { if(view.visible()||error.code==='SV_OT_RENDITION_CHANGED')window.notify('No se pudo guardar la rendición: ' + error.message); });
  }

  var receptionBusy = false;
  function canReceive(ot, totals) {
    return !!ot && !window._impersonacionOriginal && isAdministration() && (totals || summary(ot)).devolucionPendiente > 0;
  }
  window.otCustodiaPuedeRecibir = function(){return canReceive(currentOT());};
  async function confirmReception() {
    var ot = currentOT();
    if (!canReceive(ot) || receptionBusy || deliveryBusy || renditionBusy || additionalBusy) return;
    var source=ot,view=confirmedView(ot,'ot.entregarMateriales'),baseline=deliveryFingerprint(ot);
    var revision=ot._svListRevision,stockRevision=ot.stockFlowRevision;
    function valid(){return view.visible()&&currentOT()===source&&source._svListRevision===revision&&
      source.stockFlowRevision===stockRevision&&baseline===deliveryFingerprint(source);}
    if(!valid())return;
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
    if(!valid())return;
    if (!window.SVOTLifecycle) throw Error('No está listo el registro de la devolución. Recargá la aplicación.');
    // El mismo commit confirma la devolución física y el saldo, también en OT sin venta.
    await Promise.resolve().then(function () {
      if(!valid())return;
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
      // El puerto directo valida la rendición y conserva el estado de la OT.
      return save(ot, 'Depósito confirmó la recepción de ' + total + ' unidad(es) devueltas', {kind:'return'});
    }).then(function (saved) { if(saved&&view.visible())window.notify('✓ Devolución recibida y material reincorporado'); });
    } catch (error) { if(view.visible())window.notify(error.confirmed ? error.message : 'No se pudo confirmar la devolución: ' + error.message); }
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
        var lifecycle=window.SVOTLifecycle, route=lifecycle.route?.('delivery');
        var ticket=route==='service'?{deliveryTicket:Symbol(),stockIndexes:entregas.map(t=>t.index)}:{};
        var delivery=await lifecycle.prepare(current,{kind:'delivery',...ticket});
        valid();
        if(lifecycle!==window.SVOTLifecycle||route!==lifecycle.route?.('delivery')||delivery?.atomicStock!==true||
           (route==='service'&&delivery.deliveryTicket!==ticket.deliveryTicket))throw Error('La entrega segura no está disponible.');
        var delivered=await lifecycle.save(current,{entregas:entregas},{kind:'delivery',action:'Entrega de adicionales confirmados como instalados',prepared:delivery,...(ticket.deliveryTicket?{deliveryTicket:ticket.deliveryTicket}:{})});
        valid();current=delivered.ot;Object.assign(ot,current);reconcileConfirmed(current,view);
      }
      if(selected.some(t=>n(current.materiales[t.index].instalada)<t.quantity)){
        if(selected.some(t=>identity(current.materiales?.[t.index])!==identity(t.baseline)))throw Error('Un adicional cambió. Revisá los materiales guardados.');
        var draft=JSON.parse(JSON.stringify(current));
        selected.forEach(function(t){var m=Object.assign({},draft.materiales[t.index]);if(n(m.entregada)!==t.quantity)throw Error('Falta confirmar la entrega de un adicional.');m.instalada=t.quantity;m.enTecnico=0;m.custodiaActiva=true;m.custodiaClasificada=true;m.estadoCustodia='instalado';draft.materiales[t.index]=m;});
        draft.custodiaIniciada=true;draft.custodiaRendida=draft.materiales.filter(controllable).every(m=>m.custodiaActiva===true&&n(m.entregada)>=quantity(m)&&classified(m)>=n(m.entregada));draft.custodiaRendidaEn=Date.now();draft.custodiaRendidaPor=window.currentUser||current.tecnico||'Técnico';
        var custody=await window.SVOTLifecycle.prepare(current,{kind:'custody'});valid();if(custody?.atomicStock!==true)throw Error('La rendición segura no está disponible.');var installed=await window.SVOTLifecycle.save(current,draft,{kind:'custody',action:'Instalación confirmada de los adicionales agregados',prepared:custody});valid();current=installed.ot;Object.assign(ot,current);reconcileConfirmed(current,view);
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
        var capability = await window.SVOTLifecycle.prepare(ot,{kind:'custody'});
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
