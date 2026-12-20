(function () {
  'use strict';

  var commercialSnapshots=new Map();
  var manualRowOrigins=new WeakMap(),manualEditCapture=null;
  function purchaseActionAllowed(kind,input){
    try{return window.SVPurchaseActionPolicy?.allowed({role:window.currentRole,permissions:window.PERMISOS_ROLES,kind:kind,input:input||{}})===true;}catch(_){return false;}
  }
  function purchaseActionError(kind,input){
    var policy=window.SVPurchaseActionPolicy,key=policy?.action?.(kind,input||{}),label=policy?.actions?.[key]||'realizar esta acción en Compras';
    return Object.assign(Error('No tenés permiso para '+label.charAt(0).toLowerCase()+label.slice(1)+'.'),{code:'SV_PURCHASE_DENIED'});
  }
  function requirePurchaseAction(kind,input){if(purchaseActionAllowed(kind,input))return true;window.notify?.(purchaseActionError(kind,input).message);return false;}
  function canVerifyPurchasePending(){try{return window.SVPurchaseCommercial?.hasPending?.()===true&&window.SVPurchaseCommercial?.canResolvePending?.()===true;}catch(_){return false;}}
  function uncertainPurchaseError(error){return ['SV_PURCHASE_APPROVAL_PENDING','SV_PURCHASE_REQUEST_UNCONFIRMED'].includes(error?.code)&&window.SVPurchaseCommercial?.hasPending?.()===true;}
  function applyPurchaseActionVisibility(){
    document.querySelectorAll('[data-purchase-kind]').forEach(function(button){var kind=button.dataset.purchaseKind;if(kind==='manual-form')kind=state.editingOrderKey?'edit-order':'manual-order';var input=kind==='order-status'?{status:button.dataset.purchaseStatus}:kind==='recover-journal'?{target:'order'}:{};button.hidden=kind==='resolve'?!canVerifyPurchasePending():!purchaseActionAllowed(kind,input);});
    state.refreshReceiptView?.();
  }
  async function commercialRun(kind,input,path){
    if(!purchaseActionAllowed(kind,input))throw purchaseActionError(kind,input);
    if(state.purchaseCommercialPending)throw Error('Hay una compra actualizándose. Esperá su confirmación.');
    if(!window.SVPurchaseCommercial?.execute)throw Error('Recargá para preparar el guardado de Compras.');
    var snapshot=path?commercialSnapshots.get(path):undefined;
    if(path&&!snapshot)throw Error('Volvé a abrir la compra antes de guardar.');
    state.commercialUncertain=false;try{return await window.SVPurchaseCommercial.execute(kind,input,snapshot);}catch(error){
      state.commercialUncertain=uncertainPurchaseError(error);
      applyCommercialPending();
      if(kind==='manual-order'||kind==='edit-order'){
        const rejected=['SV_PURCHASE_APPROVAL_REJECTED','SV_PURCHASE_NOT_COMMITTED'].includes(error?.code);
        if(state.commercialUncertain||rejected){
          const message=state.commercialUncertain
            ? 'Orden sin confirmar. Usá Verificar guardado para consultar el mismo intento. No vuelvas a enviarla.'
            : 'No se guardó ningún cambio de la orden. '+error.message;
          throw Object.assign(new Error(message,{cause:error}),{code:error.code});
        }
      }
      throw error;
    }
  }
  function applyCommercialPending(){
    var ownPending=!!window.SVPurchaseCommercial?.hasPending?.(),pending=state.purchaseCommercialPending===true||ownPending;
    document.querySelectorAll('#oc-order-modal button[onclick],#oc-manual-modal button[onclick],#oc-material-list-modal button[onclick]').forEach(button=>{
      if(!/oc(RegistrarRecepcion|GuardarConciliacionActual|GuardarOrdenManualV2|CambiarEstadoOrden|EliminarOrdenActual|AnularOrdenActual|GenerarOrdenesDesdeLista|GuardarListaActual)/.test(button.getAttribute('onclick')||''))return;
      if(pending&&!button.disabled){button.dataset.purchasePendingDisabled='true';button.disabled=true;}
      else if(!pending&&!button.closest?.('.modal-body')?._ocPending&&button.dataset.purchasePendingDisabled==='true'){delete button.dataset.purchasePendingDisabled;button.disabled=false;}
    });
    const selector='#oc-order-modal-body,#oc-manual-modal-body,#oc-material-list-modal-body,#balance-compra-content';
    if(pending&&!applyCommercialPending.blocked)state.detailEpoch++;
    applyCommercialPending.blocked=pending;
    const reads=new Map();
    function readOnce(path){
      if(!reads.has(path))reads.set(path,window.SVPurchaseCommercial.capture(path));
      return reads.get(path);
    }
    document.querySelectorAll(selector).forEach(body=>{
      let gate=body._ocPending;
      if(!pending&&!gate)return;
      const balance=body.id==='balance-compra-content';
      const modal=balance?null:body.closest('.modal-overlay');
      if(!gate){
        if(modal?.style.display==='none')return;
        const note=document.createElement('div');
        note.dataset.commercialPending='true';
        note.setAttribute('role','status');
        body.before(note);
        gate=body._ocPending={note,inert:body.inert,display:body.style.getPropertyValue('display'),priority:body.style.getPropertyPriority('display')};
        body.inert=true;
        body.style.setProperty('display','none','important');
      }
      const note=gate.note;
      if(gate.rendering&&!pending)return;
      if(pending){
        gate.check=null;
        note.textContent=ownPending&&state.commercialUncertain?'Guardado sin confirmar. No vuelvas a enviarlo.':'Actualizando compra…';
        if(ownPending&&state.commercialUncertain&&canVerifyPurchasePending()){
          const verify=document.createElement('button');
          verify.type='button';verify.className='btn btn-sm';verify.textContent='Verificar guardado';
          verify.dataset.purchaseKind='resolve';verify.onclick=verifyCommercialPending;
          note.append(' ',verify);
        }
        return;
      }
      const key=balance?null:body.id==='oc-manual-modal-body'?state.editingOrderKey:
        body.id==='oc-order-modal-body'?state.activeOrder?.fbKey:state.activeList?.fbKey;
      const path=key&&(body.id==='oc-material-list-modal-body'?PATH_LISTS:PATH_ORDERS)+'/'+key;
      const captured=path&&commercialSnapshots.get(path);
      const context=captureReadContext(),epoch=state.epoch;
      const check=gate.check={};
      function current(){
        return body.isConnected&&body._ocPending===gate&&gate.check===check&&epoch===state.epoch&&
          sameReadContext(context)&&!state.purchaseCommercialPending&&!window.SVPurchaseCommercial?.hasPending?.();
      }
      function release(){
        if(!current())return;
        if(gate.display)body.style.setProperty('display',gate.display,gate.priority);
        else body.style.removeProperty('display');
        body.querySelectorAll('[data-purchase-pending-disabled="true"]').forEach(button=>{
          delete button.dataset.purchasePendingDisabled;button.disabled=false;
        });
        body.inert=gate.inert;note.remove();delete body._ocPending;
        if(body.id==='oc-order-modal-body')state.refreshReceiptView?.();
      }
      async function refresh(){
        if(modal?.style.display==='none'||(!key&&body.id==='oc-manual-modal-body'))return release();
        if(balance){
          if(!window.permisoModulo?.('balancecompra'))return;
          const model=window.SVOperationalReadModel;
          const snapshot=await window.fbGet(window.fbRef(context.db,model.index+'/listas_materiales'));
          if(!current())return;
          const rows=model.parseIndex('listas_materiales',snapshot.val());
          if(!state.loaded.listas_materiales||state.errors.listas_materiales||
             Object.keys(rows).length!==state.lists.length||state.lists.some(row=>{
               const fresh=rows[row.fbKey];
               return !fresh||fresh._svReadRevision!==row._svReadRevision||fresh._svReadOperation!==row._svReadOperation;
             }))throw Error();
          // The listener may have updated state while the old card is still mounted.
          gate.rendering=true;
          try{renderBalanceCompra();}finally{gate.rendering=false;}
        }else{
          if(!captured?.expectedHash)throw Error();
          const fresh=await readOnce(path);
          if(!current())return;
          if(captured!==commercialSnapshots.get(path)||fresh.expectedHash!==captured.expectedHash){
            note.textContent='La compra cambió. Cerrá y volvé a abrir el detalle.';
            return;
          }
        }
        release();
      }
      note.textContent='Actualizando compra…';
      refresh().catch(()=>{
        if(!current())return;
        note.textContent='No se pudo confirmar la lectura. ';
        const retry=document.createElement('button');
        retry.type='button';retry.textContent='Reintentar';
        retry.onclick=()=>{if(current())applyCommercialPending();};
        note.append(retry);
      });
    });
    applyPurchaseActionVisibility();
  }
  async function verifyCommercialPending(){
    if(!canVerifyPurchasePending()){window.notify?.('No tenés permiso para verificar esta operación pendiente.');return;}
    const context=captureReadContext(),api=window.SVPurchaseCommercial,order=state.activeOrder,list=state.activeList;
    const epoch=state.epoch,opening=state.detailEpoch,editing=state.editingOrderKey;
    function current(refreshed=false){
      return api===window.SVPurchaseCommercial&&sameReadContext(context)&&epoch===state.epoch&&(refreshed||opening===state.detailEpoch)&&
        order===state.activeOrder&&list===state.activeList&&editing===state.editingOrderKey;
    }
    if(!current())return;
    try{
      await commercialBusy('verifyingPurchase','[data-commercial-pending] button',async()=>{
        const result=await api.resolvePending();
        if(!current())return;
        if(typeof result?.committed!=='boolean'){window.notify('No se pudo verificar el intento anterior. Revisá la compra.');return;}
        state.commercialUncertain=false;
        applyCommercialPending(); // Puede invalidar detailEpoch al actualizar sus propios controles.
        if(!current(true))return;
        if(result.committed){closeOrderDetail();window.notify('Guardado confirmado. Volvé a abrir la compra para ver su estado.');}
        else window.notify('No se realizó el guardado. Podés revisar los datos y guardar.');
      });
    }catch(error){if(current()){window.notify(error.message);applyCommercialPending();}}
  }
  async function commercialBusy(key,selector,task){
    if(state[key])throw Error('Ya se está guardando esta compra.');state[key]=true;var button=document.querySelector(selector),label=button&&button.innerHTML;
    if(button){button.disabled=true;button.setAttribute('aria-busy','true');button.innerHTML='<i class="ti ti-loader-2" style="display:inline-block;animation:spin 1s linear infinite" aria-hidden="true"></i> '+button.textContent;}
    try{return await task();}finally{state[key]=false;if(button&&button.isConnected){var blocked=key!=='verifyingPurchase'&&(state.purchaseCommercialPending===true||window.SVPurchaseCommercial?.hasPending?.());button.disabled=blocked||key==='manualSavePending'&&state.manualSaveCompleted===true;if(blocked)button.dataset.purchasePendingDisabled='true';button.removeAttribute('aria-busy');button.innerHTML=label;}if(key==='receiptBusy'){
      const resume=state.resumeReceiptView;
      state.resumeReceiptView=null;
      resume?.();
      state.refreshReceiptView?.();
    }}
  }
  var PATH_ORDERS = 'sisventas/ordenes';
  var PATH_LISTS = 'sisventas/listas_materiales';
  var PATH_INVENTORY = 'sisventas/inventario_operativo';
  var PATH_LEGACY = 'sisventas/ordenes_compra';
  var state = {
    orders: [],
    lists: [],
    inventory: {},
    legacy: [],
    legacyRead: null,
    legacyEpoch: 0,
    started: false,
    readContext: null,
    stops: [],
    loaded: {},
    errors: {},
    epoch: 0,
    detailEpoch: 0,
    activeList: null,
    activeOrder: null,
    manualItems: [],
    editingOrderKey: null,
    groupMaterialsByProvider: true,
    orderProductQuery: '',
    activeTab: 'orders',
    pages: {},
    metricView: ''
  };

  function esc(value) {
    if (typeof window.escapeHTML === 'function') return window.escapeHTML(String(value == null ? '' : value));
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function attr(value) {
    return esc(value).replace(/`/g, '&#96;');
  }

  function money(value) {
    return '$' + (Math.round((parseFloat(value) || 0) * 100) / 100).toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  }

  function safeProviderUrl(value) {
    var url = String(value || '').trim();
    return /^https?:\/\//i.test(url) ? url : '';
  }

  function today() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function fmtDate(value) {
    var text = String(value || '');
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text.split('-').reverse().join('/');
    return text || '—';
  }

  function safeKey(value) {
    return String(value || 'sin_referencia').replace(/[.#$\[\]\/]/g, '_').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  }

  function productList() {
    return Object.values(window.prodData || {});
  }

  function salesList() {
    if (typeof window.obtenerVentasSisVentas === 'function') return window.obtenerVentasSisVentas() || [];
    return window.ventasList || [];
  }

  function findProduct(item) {
    item = item || {};
    if (typeof window.obtenerProductoPorCodigoVenta === 'function') {
      var found = window.obtenerProductoPorCodigoVenta(item.cod || item.codigo, item);
      if (found) return found;
    }
    var key = item.productoKey || item.productoId || item.pid || item.fbKeyProducto;
    var code = String(item.cod || item.codigo || '').trim().toUpperCase();
    return productList().find(function (p) {
      return (key && (p.fbKey === key || p.id === key)) || String(p.codigo || p.cod || '').trim().toUpperCase() === code;
    }) || null;
  }

  function productThumbnail(item, product) {
    item = item || {};
    product = product || findProduct(item);
    if (typeof window.imagenProductoItemHTML === 'function') {
      var resolved = window.imagenProductoItemHTML({
        pid: (product && (product.fbKey || product.id)) || item.productoKey || item.productoId || '',
        productoFbKey: (product && product.fbKey) || item.productoKey || item.productoFbKey || '',
        cod: (product && (product.codigo || product.cod)) || item.codigo || item.cod || '',
        codigo: (product && (product.codigo || product.cod)) || item.codigo || item.cod || '',
        imagenUrl: (product && product.imagenUrl) || item.imagenUrl || item.productoImagenUrl || ''
      }, 'oc-product-thumb-image');
      return '<span class="oc-product-thumb" style="width:48px;height:48px;flex:0 0 48px;border-radius:9px;overflow:hidden;background:#fff;border:0.5px solid var(--border2);display:grid;place-items:center">' + resolved + '</span>';
    }
    var imageUrl = (product && (product.imagenUrl || product.imagen || product.imageUrl || product.foto)) || item.imagenUrl || item.imagen || item.imageUrl || item.foto || '';
    var fallback = '<span class="oc-product-thumb-fallback" style="display:' + (imageUrl ? 'none' : 'grid') + ';width:100%;height:100%;place-items:center;color:var(--text3)"><i class="ti ti-photo"></i></span>';
    return '<span class="oc-product-thumb" style="width:48px;height:48px;flex:0 0 48px;border-radius:9px;overflow:hidden;background:var(--bg3);border:0.5px solid var(--border2);display:grid;place-items:center">' +
      (imageUrl ? '<img src="' + attr(imageUrl) + '" alt="" loading="lazy" style="width:100%;height:100%;object-fit:contain;background:#fff" onerror="this.style.display=\'none\';this.nextElementSibling.style.display=\'grid\'">' : '') + fallback + '</span>';
  }

  function isLabor(product, item) {
    if (product && typeof window.esProductoManoDeObra === 'function' && window.esProductoManoDeObra(product)) return true;
    var text = String((product && (product.categoria || product.nombre)) || (item && (item.desc || item.nombre || item.descripcion)) || '')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    return text.indexOf('mano de obra') >= 0 || text.indexOf('instalacion') >= 0 || text.indexOf('configuracion') >= 0 || text.indexOf('mantenimiento tecnico') >= 0;
  }

  function providerMaster(name, key) {
    var list = window.proveedoresData || [];
    return list.find(function (p) {
      return (key && (p.fbKey === key || p.id === key)) || String(p.nombre || '').trim().toLowerCase() === String(name || '').trim().toLowerCase();
    }) || null;
  }

  function providerSelectOptions(selectedKey, selectedName) {
    var selectedText = String(selectedName || '').trim().toLowerCase();
    return (window.proveedoresData || []).filter(function (p) {
      return p && p.nombre && p.activo !== false;
    }).sort(function (a, b) {
      return String(a.nombre).localeCompare(String(b.nombre));
    }).map(function (p) {
      var key = String(p.fbKey || p.id || p.nombre);
      var selected = String(selectedKey || '') === key || (!selectedKey && String(p.nombre).trim().toLowerCase() === selectedText);
      return '<option value="' + attr(key) + '" data-name="' + attr(p.nombre) + '" ' + (selected ? 'selected' : '') + '>' + esc(p.nombre) + '</option>';
    }).join('');
  }

  function selectedProviderForItem(item) {
    item = item || {};
    var key = String(item.proveedorKey || '');
    var name = String(item.proveedor || '').trim().toLowerCase();
    return (item.proveedores || []).find(function (provider) {
      return (key && String(provider.proveedorKey || provider.nombre) === key) ||
        (!key && name && String(provider.nombre || '').trim().toLowerCase() === name);
    }) || null;
  }

  function providerUrlForItem(item) {
    var selected = selectedProviderForItem(item);
    return safeProviderUrl(item && Object.hasOwn(item, 'proveedorUrl') ? item.proveedorUrl : selected?.url);
  }

  function providerGroupKey(item) {
    item = item || {};
    return String(item.proveedorKey || item.proveedor || '').trim().toLowerCase();
  }

  function orderProviderSummary(order) {
    order = order || {};
    var finals = Array.from(new Set((order.items || []).map(function(item) {
      return String(item.proveedorFinal || '').trim();
    }).filter(Boolean)));
    if (!finals.length && Array.isArray(order.proveedoresFinales)) {
      finals = Array.from(new Set(order.proveedoresFinales.map(function(name){ return String(name || '').trim(); }).filter(Boolean)));
    }
    if (finals.length === 1) return finals[0];
    if (finals.length > 1) return 'Varios proveedores';
    return String(order.proveedorFinalResumen || order.proveedor || 'Sin proveedor');
  }

  function purchaseDifferenceLabel(estimated, actual) {
    estimated = parseFloat(estimated) || 0;
    actual = parseFloat(actual) || 0;
    if (!estimated || !actual) return '<span style="color:var(--text3)">—</span>';
    var difference = estimated - actual;
    if (Math.abs(difference) < 0.01) return '<span style="color:var(--text3)">Sin diferencia</span>';
    return '<span style="color:var(--' + (difference > 0 ? 'green' : 'red') + ');font-weight:600">' + (difference > 0 ? 'Mejoró ' : 'Empeoró ') + money(Math.abs(difference)) + '</span>';
  }

  function updatePurchaseDifference(input) {
    var row = input && input.closest ? input.closest('tr[data-order-index]') : null;
    if (!row) return;
    var target = row.querySelector('.oc-purchase-difference');
    if (target) target.innerHTML = purchaseDifferenceLabel(parseFloat(row.dataset.budgetUnit) || 0, parseFloat(input.value) || 0);
  }

  function catalogProduct(p){return {key:String(p.fbKey||p.codigo),code:p.codigo||'',description:p.nombre||'',detail:p.descripcion||'',stock:typeof window.stockOperativoProducto==='function'?Number(window.stockOperativoProducto(p).general)||0:0,providers:providersFor(p).map(function(v){var raw=(typeof window.proveedoresVinculadosProducto==='function'?window.proveedoresVinculadosProducto(p):p.proveedores||[]).find(function(x){return x.proveedorKey===v.proveedorKey||String(x.nombre||x.proveedor)===v.nombre;})||{};var units=typeof window.metrosPorPresentacionProducto==='function'?Number(window.metrosPorPresentacionProducto(p))||1:1;return Object.assign({},v,{costo:v.costo/units,usd:v.usd/units});})};}
  function providersFor(product) {
    if (!product) return [];
    var raw = typeof window.proveedoresVinculadosProducto === 'function'
      ? window.proveedoresVinculadosProducto(product)
      : (Array.isArray(product.proveedores) ? product.proveedores : []);
    var seen = {};
    return raw.map(function (pv) {
      pv = Object.assign({}, pv || {});
      var name = String(pv.nombre || pv.proveedor || '').trim();
      var master = providerMaster(name, pv.proveedorKey);
      var cost = parseFloat(pv.costoRealArs) || ((parseFloat(pv.precioArsPublicado || pv.precio) || 0) * (pv.sinIva ? 1.21 : 1));
      var status = String(pv.disponibilidadProveedor || pv.disponibilidad || pv.estadoStock || '').toLowerCase();
      var statusText = String(pv.disponibilidadProveedorTexto || pv.disponibilidadTexto || 'No verificado');
      var unavailable = status === 'sin_stock' || status === 'no_disponible' || /sin stock|agotado|no disponible/i.test(statusText);
      return {
        nombre: (master && master.nombre) || name,
        proveedorKey: (master && (master.fbKey || master.id)) || pv.proveedorKey || '',
        proveedorRegistrado: !!master,
        costo: Math.round(cost * 100) / 100,
        disponible: !unavailable,
        estado: statusText,
        url: pv.url || '',
        codigoProveedor: String(pv.codigoProveedor||pv.codigoProductoProveedor||pv.skuProveedor||pv.codigo||pv.sku||'').trim(),
        actualizado: pv.actualizado || '',
        exterior: typeof window.origenProveedorProducto==='function' ? !!window.origenProveedorProducto(Object.assign({},master||{},pv)).exterior : /paraguay|flytec|nissei/i.test(name),
        activo: !master || master.activo!==false,
        usd: String(pv.monedaOriginal||'').toUpperCase()==='USD'&&Number(pv.precioOriginal)>0?Number(pv.precioOriginal):Number(pv.dolarUsado)>0&&Number(pv.precioArsPublicado||pv.precio)>0?Number(pv.precioArsPublicado||pv.precio)/Number(pv.dolarUsado):0,
        usdConverted: !(String(pv.monedaOriginal||'').toUpperCase()==='USD'&&Number(pv.precioOriginal)>0)
      };
    }).filter(function (pv) {
      var k = String(pv.proveedorKey || pv.nombre).toLowerCase();
      if (!pv.nombre || !pv.proveedorRegistrado || seen[k]) return false;
      seen[k] = true;
      return true;
    }).sort(function (a, b) {
      if (a.disponible !== b.disponible) return a.disponible ? -1 : 1;
      if (!a.costo) return 1;
      if (!b.costo) return -1;
      return a.costo - b.costo;
    });
  }

  function materialStockKey(product, item) {
    return (product && product.fbKey) || (item && item.productoKey) || safeKey((item && (item.codigo || item.cod)) || '');
  }

  function materialStockText(key) {
    if (!state.loaded.inventario_operativo) return 'Operativo: sin datos';
    var op = state.inventory[key];
    if (!op || op.general == null || !Number.isFinite(Number(op.general))) return 'Operativo: sin datos';
    return 'Operativo: ' + (parseFloat(op.general) || 0) + ' general · ' + (parseFloat(op.reservado) || 0) + ' reservado';
  }

  function refreshMaterialStock() {
    if (document.hidden || !state.activeList) return;
    var modal = document.getElementById('oc-material-list-modal');
    if (modal?.style.display !== 'flex' || modal.hidden) return;
    var body = document.getElementById('oc-material-list-modal-body');
    body?.querySelectorAll?.('[data-oc-stock-key]').forEach(function(node) {
      var next = materialStockText(node.getAttribute('data-oc-stock-key'));
      if (node.textContent !== next) node.textContent = next;
    });
  }

  function recommendedProviderForItem(item) {
    var currentProviders = providersFor(findProduct(item));
    if (currentProviders.length) item.proveedores = currentProviders;
    var providers = item.proveedores || [];
    return providers.find(function (provider) { return provider.disponible && provider.costo > 0; }) ||
      providers.find(function (provider) { return provider.costo > 0; }) || null;
  }

  function applyRecommendedProviders(list) {
    var result = { reviewed: 0, applied: 0, changed: 0, unavailable: 0 };
    ((list && list.items) || []).forEach(function (item) {
      if (!isPurchasableMaterialItem(item)) return;
      result.reviewed++;
      var recommended = recommendedProviderForItem(item);
      if (!recommended) {
        result.unavailable++;
        return;
      }
      var previousKey = String(item.proveedorKey || item.proveedor || '');
      var nextKey = String(recommended.proveedorKey || recommended.nombre || '');
      item.proveedor = recommended.nombre;
      item.proveedorKey = recommended.proveedorKey;
      item.proveedorUrl = safeProviderUrl(recommended.url);
      item.costoUnitario = recommended.costo;
      result.applied++;
      if (previousKey !== nextKey) result.changed++;
    });
    return result;
  }

  function buildMaterialItem(item, index) {
    var product = findProduct(item);
    var providers = providersFor(product);
    var sourceProvider=item.proveedorCompraKey||item.proveedorKey||item.proveedorCompraRealKey;
    var sourceName=item.proveedorCompra||item.proveedor||'';
    var recommended = providers.find(function(p){return sourceProvider&&p.proveedorKey===sourceProvider||sourceName&&p.nombre===sourceName;}) || providers.find(function(p){return item.origenCompra&&!/^(argentina|local|nacional)$/i.test(item.origenCompra)&&p.exterior&&p.disponible;}) || providers.find(function (p) { return p.disponible && p.costo > 0; }) || providers.find(function (p) { return p.costo > 0; }) || null;
    var qty = parseFloat(item.qty || item.cantidad || item.cant || 1) || 1;
    var labor = isLabor(product, item);
    var code = item.cod || item.codigo || (product && product.codigo) || '';
    return {
      linea: index,
      productoKey: (product && product.fbKey) || item.productoKey || item.pid || '',
      codigo: code,
      descripcion: item.desc || item.nombre || item.descripcion || (product && product.nombre) || '',
      unidad: item.unidad || (product && product.unidad) || 'Unidad',
      cantidadNecesaria: qty,
      usarExistente: 0,
      cantidadComprar: labor ? 0 : qty,
      incluir: !labor,
      esManoDeObra: labor,
      proveedor: recommended ? recommended.nombre : '',
      proveedorKey: recommended ? recommended.proveedorKey : '',
      proveedorUrl: recommended ? safeProviderUrl(recommended.url) : '',
      costoUnitario: recommended ? recommended.costo : 0,
      proveedores: providers,
      localReference: (function(){var p=providers.filter(p=>p.exterior===false&&p.activo!==false&&p.costo>0).sort((a,b)=>Number(b.disponible)-Number(a.disponible)||a.costo-b.costo)[0];return p?{amount:p.costo,currency:'ARS',basis:'current',capturedAt:Date.now(),capturedBy:window.currentUserUid||'',providerKey:p.proveedorKey,provider:p.nombre,priceDate:p.actualizado||''}:null;})(),
      referenciaCompra: recommended?{amount:recommended.exterior?recommended.usd:recommended.costo,currency:recommended.exterior?'USD':'ARS',provider:recommended.nombre,providerKey:recommended.proveedorKey,date:recommended.actualizado||''}:null,
      origenVentaItem: item
    };
  }

  function isPurchasableMaterialItem(item) {
    return !!item && !item.esManoDeObra && !isLabor(findProduct(item), item);
  }

  function materialRowsForDisplay(list) {
    var rows = ((list && list.items) || []).map(function (item, index) {
      return { item: item, index: index };
    }).filter(function (display) {
      return isPurchasableMaterialItem(display.item);
    });
    if (state.groupMaterialsByProvider) {
      rows.sort(function (a, b) {
        var providerA = String(a.item.proveedor || 'ZZZ Sin proveedor');
        var providerB = String(b.item.proveedor || 'ZZZ Sin proveedor');
        return providerA.localeCompare(providerB) || a.index - b.index;
      });
    }
    return rows;
  }

  function purchaseSummaryForProvider(list, providerKey) {
    var key = String(providerKey || '').trim().toLowerCase();
    var items = ((list && list.items) || []).filter(function (item) {
      return isPurchasableMaterialItem(item) && item.incluir && (parseFloat(item.cantidadComprar) || 0) > 0 && providerGroupKey(item) === key;
    });
    return {
      items: items.length,
      units: items.reduce(function (sum, item) { return sum + (parseFloat(item.cantidadComprar) || 0); }, 0),
      total: items.reduce(function (sum, item) { return sum + (parseFloat(item.cantidadComprar) || 0) * (parseFloat(item.costoUnitario) || 0); }, 0)
    };
  }

  // Los extras pertenecen al pedido, pero no se mezclan con list.items:
  // esas filas conservan la asignación y los costos propios de cada venta.
  function extraMaterialItems(list) {
    var sim = (list && list.simuladorParaguay) || {};
    var parameters = sim.parameters || {};
    var extras = sim.extras || [];
    var goods = extras.reduce(function(sum, row) { return sum + (Number(row.qty) || 0) * (Number(row.usd) || 0); }, 0);
    var rate = Number(sim.chosen === 'remote' ? parameters.usdt : parameters.usd) || 0;
    var logistics = (Number(parameters.extraLogisticsUSD) || 0) * (Number(parameters.usd) || 0);
    return extras.map(function(row) {
      var capturedUrl = safeProviderUrl(row.providerUrl);
      var item = {
        productoKey: row.productKey || '', codigo: row.code || '', descripcion: row.description || '',
        cantidadNecesaria: Number(row.qty) || 0, usarExistente: 0, cantidadComprar: Number(row.qty) || 0,
        incluir: true, esExtra: true, destino: 'stock',
        proveedor: row.provider || '', proveedorKey: row.providerKey || '',
        precioOrigenUSD: Number(row.usd) || 0,
        costoUnitario: (Number(row.usd) || 0) * rate + (goods ? logistics * (Number(row.usd) || 0) / goods : 0)
      };
      // La vista del simulador puede consultar el catálogo si el extra no capturó un enlace.
      if (capturedUrl) item.proveedorUrl = capturedUrl;
      else item.proveedores = providersFor(findProduct(item));
      return item;
    });
  }

  function extraMaterialRowsHTML(list) {
    var extras = extraMaterialItems(list);
    if (!extras.length) return '';
    var total = extras.reduce(function(sum, item) { return sum + item.cantidadComprar * item.costoUnitario; }, 0);
    return '<tr class="oc-provider-group"><td colspan="10"><div class="oc-provider-group-head"><strong>Extras · stock general</strong><span>' + extras.length + ' productos · Total ' + money(total) + '</span></div><small>Incluidos en el pedido. El stock ingresa al registrar la recepción.</small></td></tr>' + extras.map(function(item, index) {
      var url = providerUrlForItem(item), amount = item.cantidadComprar * item.costoUnitario;
      return '<tr data-index="extra-' + index + '"><td class="oc-material-check"><span class="badge b-green">Extra</span></td>' +
        '<td class="oc-material-product" data-label="Material"><div class="oc-material-product-content">' + productThumbnail(item) + '<div class="oc-material-product-copy"><strong>' + esc(item.codigo) + '</strong><div class="oc-material-description">' + esc(item.descripcion) + '</div></div></div></td>' +
        '<td data-label="Necesario">' + formatOrderQuantity(item.cantidadNecesaria) + '</td><td data-label="Ya tenemos">—</td><td data-label="A comprar">' + formatOrderQuantity(item.cantidadComprar) + '</td>' +
        '<td class="oc-material-provider" data-label="Proveedor">' + esc(item.proveedor) + (url ? '<div><a href="' + attr(url) + '" target="_blank" rel="noopener">Abrir link de compra</a></div>' : '') + '</td>' +
        '<td data-label="Costo estimado">' + money(amount) + '</td><td data-label="USD equivalente">' + materialEquivalent(amount, 'USD') + '</td><td data-label="USDT equivalente">' + materialEquivalent(amount, 'USDT') + '</td><td class="oc-material-reference">Stock general · USD ' + item.precioOrigenUSD.toLocaleString('es-AR') + ' por unidad</td></tr>';
    }).join('');
  }

  function saleRef(value) {
    if (value && typeof value === 'object') return value;
    var ref = String(value || '');
    return salesList().find(function (v) { return String(v.fbKey) === ref || String(v.id) === ref || String(v.numero) === ref; }) || null;
  }

  function existingListForSale(sale) {
    if (!sale) return null;
    var ids = [sale.fbKey, sale.id, sale.numero].filter(Boolean).map(String);
    return state.lists.find(function (list) {
      return ids.indexOf(String(list.ventaFbKey || '')) >= 0 || ids.indexOf(String(list.ventaId || '')) >= 0;
    }) || null;
  }

  function materialListLocked(list) {
    return !!(list && (list.cancelacionExteriorPendiente || list.cancelacionExteriorBloqueo || list.compraConjuntaId || list.desagrupada || list.compraConfirmacion || (Array.isArray(list.ordenesIds) && list.ordenesIds.length) || ['reservada', 'recibida', 'cerrada'].indexOf(list.estado) >= 0));
  }

  function itemMaterialKey(item) {
    item = item || {};
    var productKey = String(item.productoKey || item.productoId || item.pid || '').trim();
    var code = String(item.codigo || item.cod || '').trim().toUpperCase();
    return productKey ? 'P:' + productKey : 'C:' + code;
  }

  function syncListItemsWithSale(list, sale) {
    if (!list || !sale || materialListLocked(list) || !Array.isArray(sale.items)) return false;
    var previous = Array.isArray(list.items) ? list.items : [];
    var used = {};
    var refreshed = sale.items.map(buildMaterialItem).filter(function (item) { return item.descripcion && isPurchasableMaterialItem(item); }).map(function (base) {
      var key = itemMaterialKey(base);
      var matchIndex = -1;
      for (var index = 0; index < previous.length; index++) {
        if (!used[index] && itemMaterialKey(previous[index]) === key) { matchIndex = index; break; }
      }
      if (matchIndex < 0) return base;
      used[matchIndex] = true;
      var saved = previous[matchIndex] || {};
      base.referenciaCompra=saved.referenciaCompra||base.referenciaCompra;
      base.incluir = saved.incluir !== false && !base.esManoDeObra;
      base.usarExistente = Math.max(0, Math.min(base.cantidadNecesaria, parseFloat(saved.usarExistente) || 0));
      base.cantidadComprar = base.incluir ? Math.max(0, base.cantidadNecesaria - base.usarExistente) : 0;
      base.proveedorKey = saved.proveedorKey || base.proveedorKey;
      base.proveedor = saved.proveedor || base.proveedor;
      if (saved.costoUnitario !== undefined && saved.costoUnitario !== null && saved.costoUnitario !== '') {
        base.costoUnitario = Math.max(0, parseFloat(saved.costoUnitario) || 0);
      }
      var currentProvider = selectedProviderForItem(base);
      if (currentProvider) {
        base.proveedor = currentProvider.nombre;
        base.proveedorKey = currentProvider.proveedorKey;
        base.proveedorUrl = saved.proveedorKey === currentProvider.proveedorKey && Object.hasOwn(saved, 'proveedorUrl') ? saved.proveedorUrl : safeProviderUrl(currentProvider.url);
      } else {
        base.proveedorUrl = saved.proveedorKey === base.proveedorKey && Object.hasOwn(saved, 'proveedorUrl') ? saved.proveedorUrl : '';
      }
      return base;
    });
    var before = previous.map(function (item) { return [itemMaterialKey(item), parseFloat(item.cantidadNecesaria) || 0].join('|'); }).join('>');
    var after = refreshed.map(function (item) { return [itemMaterialKey(item), parseFloat(item.cantidadNecesaria) || 0].join('|'); }).join('>');
    list.items = refreshed;
    return before !== after;
  }

  function push(path, value) {
    return window.fbPush(window.fbRef(window.fbDB, path), value);
  }

  function update(path, value) {
    return window.fbUpdate(window.fbRef(window.fbDB, path), value);
  }

  function remove(path) {
    return window.fbRemove(window.fbRef(window.fbDB, path));
  }

  function reviewExteriorPreparation(saleKey) {
    if(!window.SVExteriorPreparationHostV4?.bind||typeof window.crypto?.randomUUID!=='function')return Promise.reject(Error('La revisión local de Exterior todavía no está disponible.'));
    return window.SVExteriorPreparationHostV4.bind(window).reviewPreparation({saleKey:saleKey,operationId:window.crypto.randomUUID(),at:Date.now()});
  }
  function reviewExteriorCancellation(listKey) {
    if(!window.SVExteriorPreparationHostV4?.bind||typeof window.crypto?.randomUUID!=='function')return Promise.reject(Error('La revisión local de Exterior todavía no está disponible.'));
    return window.SVExteriorPreparationHostV4.bind(window).reviewCancellation({listKey:listKey,operationId:window.crypto.randomUUID(),at:Date.now()});
  }

  function createListFromSale(saleValue, options) {
    options=options||{};
    var saleKey=typeof saleValue==='string'?saleValue:saleValue&&saleValue.fbKey;
    if(typeof saleKey!=='string'||!/^[-A-Za-z0-9_]{1,114}$/.test(saleKey)||['__proto__','constructor','prototype'].indexOf(saleKey)>=0)return Promise.reject(Error('Volvé a abrir la venta antes de preparar la compra.'));
    var user=window.fbAuth&&window.fbAuth.currentUser,uid=window.currentUserUid,role=window.currentRole,epoch=state.epoch,sessionEpoch=window._svOperacionesSesionEpoch||0,permissionRevision=window.PERMISOS_ROLES?.[role]?.indiceRevision;
    var current=function(){return !!user&&user.uid===uid&&user===window.fbAuth?.currentUser&&uid===window.currentUserUid&&role===window.currentRole&&epoch===state.epoch&&sessionEpoch===(window._svOperacionesSesionEpoch||0)&&permissionRevision===window.PERMISOS_ROLES?.[role]?.indiceRevision&&!window._impersonacionOriginal;};
    if(!current())return Promise.reject(Error('La sesión cambió. Volvé a abrir la venta.'));
    var tasks=createListFromSale.pendingTasks||(createListFromSale.pendingTasks=new Map()),prior=tasks.get(saleKey);
    if(prior&&prior.current())return prior.task;
    var entry={current:current},api=window.SVPurchaseCommercial;
    entry.task=(async function(){
      function fresh(){if(!current())throw Error('La sesión cambió. Volvé a abrir la venta.');}
      try{
        if(!api?.capture||!api?.execute)throw Error('Recargá para preparar el guardado de Compras.');
        var ticket=await api.capture('sisventas/ventas/'+saleKey);fresh();
        var sale=ticket.value,listKey=sale.listaMaterialesId,created=!listKey;
        if(!created&&(typeof listKey!=='string'||!/^[-A-Za-z0-9_]{1,160}$/.test(listKey)||['__proto__','constructor','prototype'].indexOf(listKey)>=0))throw Error('El vínculo de la compra requiere revisión.');
        if(!created&&(state.purchaseCommercialPending||api.hasPending?.()))throw Error('La compra sigue actualizándose. Verificá el guardado antes de continuar.');
        if(created){
          if(state.purchaseCommercialPending)throw Error('Hay una compra actualizándose. Esperá su confirmación.');
          await api.execute('prepare-sale',{saleKey:saleKey},ticket);fresh();listKey='venta_'+saleKey;
        }
        var captured=await api.capture(PATH_LISTS+'/'+listKey);fresh();
        if(captured.value.ventaFbKey!==saleKey)throw Error('La lista de compra no corresponde a esta venta. Revisá su vínculo.');
        var stored=Object.assign({},captured.value,{fbKey:listKey});commercialSnapshots.set(PATH_LISTS+'/'+listKey,captured);
        var index=state.lists.findIndex(function(row){return row.fbKey===listKey;});if(index<0)state.lists.push(stored);else state.lists[index]=stored;
        if(!options.silent){await openMaterialList(stored);fresh();if(created&&typeof window.notify==='function')window.notify('Lista de materiales preparada para '+(sale.id||sale.cliente||'la venta'));}
        return stored;
      }catch(error){if(current()){state.commercialUncertain=!!api?.hasPending?.();applyCommercialPending();if(!options.silent&&typeof window.notify==='function')window.notify(error.message);}throw error;}
    })().finally(function(){if(tasks.get(saleKey)===entry)tasks.delete(saleKey);});
    tasks.set(saleKey,entry);return entry.task;
  }

  function ensureModal(id, maxWidth) {
    var current = document.getElementById(id);
    if (current) return current;
    var modal = document.createElement('div');
    modal.id = id;
    modal.className = 'modal-overlay';
    modal.style.display = 'none';
    modal.innerHTML = '<div class="modal" style="max-width:' + (maxWidth || '980px') + ';width:min(96vw,' + (maxWidth || '980px') + ');max-height:92vh;overflow:auto"><div class="modal-head"><span id="' + id + '-title"></span><button class="btn btn-sm btn-icon" onclick="document.getElementById(\'' + id + '\').style.display=\'none\'"><i class="ti ti-x"></i></button></div><div class="modal-body" id="' + id + '-body"></div></div>';
    document.body.appendChild(modal);
    return modal;
  }

  async function detail(path,key,snapshots=commercialSnapshots){
    var uid=window.currentUserUid,user=window.fbAuth?.currentUser,epoch=state.epoch,value;
    var sourcePath=path+'/'+key;snapshots.delete(sourcePath);
    if(window.SVPurchaseCommercial?.capture){try{var captured=await window.SVPurchaseCommercial.capture(sourcePath);snapshots.set(sourcePath,captured);value=captured.value;}catch(error){if(!['SV_PURCHASE_SESSION','SV_PURCHASE_NOT_READY'].includes(error?.code))throw error;value=(await window.fbGet(window.fbRef(window.fbDB,sourcePath))).val();}}
    else value=(await window.fbGet(window.fbRef(window.fbDB,sourcePath))).val();
    if(epoch!==state.epoch||uid!==window.currentUserUid||user!==window.fbAuth?.currentUser)throw Error('La sesión cambió. Volvé a abrir el detalle.');
    if(!value)throw Error('El registro ya no está disponible.');return Object.assign({fbKey:key},value);
  }

  async function openMaterialList(key) {
    state.materialVisit={};
    var list = typeof key === 'object' ? key : state.lists.find(function (x) { return x.fbKey === key || x.numero === key; });
    if (!list) {
      var sale = saleRef(key);
      if (sale) return createListFromSale(sale);
      if (typeof window.notify === 'function') window.notify('Lista de materiales no encontrada');
      return;
    }
    var opening=++state.detailEpoch;
    try{list=await detail(PATH_LISTS,list.fbKey);}catch(error){window.notify(error.message);return;}
    if(opening!==state.detailEpoch)return;
    if(list.splitBase){
      if(!await window.svConfirm('Esta preparación fue separada de una compra conjunta. ¿Preparar sus productos para editarla?'))return;
      try{await commercialRun('materialize-split',{listKey:list.fbKey,sourceRevision:list.splitBase.revision,sourceOperation:list.splitBase.operationId},PATH_LISTS+'/'+list.fbKey);list=await detail(PATH_LISTS,list.fbKey);}catch(error){window.notify(error.message);return;}
      if(opening!==state.detailEpoch)return;
    }
    if(list.aplicacionExteriorPendiente||list.cancelacionExteriorPendiente||list.compraConfirmacion?.estado==='pendiente'){
      if(!await window.svConfirm('Hay un guardado anterior sin terminar. ¿Verificarlo antes de continuar? No se volverán a cargar productos ni stock.'))return;
      try{await commercialRun('recover-journal',{target:'list',key:list.fbKey},PATH_LISTS+'/'+list.fbKey);list=await detail(PATH_LISTS,list.fbKey);}catch(error){window.notify(error.message);return;}
      if(opening!==state.detailEpoch)return;
    }
    state.lists=state.lists.map(function(row){return row.fbKey===list.fbKey?list:row;});
    if(list.compraConjuntaId)return openMaterialList(list.compraConjuntaId);
    state.groupMaterialsByProvider = true;
    state.activeList = JSON.parse(JSON.stringify(list));
    // Una lista nacional nueva puede confirmar por proveedor sin iniciar Exterior.
    var rows=Array.isArray(list.items)?list.items.filter(row=>row&&row.esManoDeObra!==true):[];
    var localSale=list.origen==='venta'&&list.estado==='preparacion'&&list.ventaFbKey&&
      !list.simuladorParaguay&&!list.compraConfirmacion&&!list.ordenesIds?.length&&!list.gatherAdditions?.length&&
      window.permisoModulo?.('ordenes')&&rows.length>0&&rows.every(function(row){
        var selected=Array.isArray(row.proveedores)?row.proveedores.filter(p=>p&&p.proveedorKey&&p.proveedorKey===row.proveedorKey):[];
        return selected.length===1&&selected[0].exterior===false;
      });
    if (!localSale && window.permisoModulo && window.permisoModulo('balancecompra')) { var prior=document.getElementById('oc-material-list-modal');if(prior)prior.style.display='none';return window.ocAbrirSimuladorParaguay(); }
    var modal = ensureModal('oc-material-list-modal', '1120px');
    document.getElementById('oc-material-list-modal-title').innerHTML = '<i class="ti ti-list-check" style="margin-right:7px"></i>' + esc(list.numero || 'Lista de materiales') + ' · ' + esc(list.cliente || '');
    renderMaterialListBody();
    modal.style.display = 'flex';applyCommercialPending();
    setTimeout(function () {
      if (window.SisVentas && typeof window.SisVentas.prepareResizablePage === 'function') window.SisVentas.prepareResizablePage(modal);
    }, 0);
  }

  var materialUsdtQuote=null,materialQuoteLoading=false;
  function materialRates(){var list=state.activeList||{},p=(exteriorDraftView(list)?.draft?.simulator||list.simuladorParaguay||{}).parameters||{},closed=balanceFinalizado(list),d=typeof window.obtenerDolarReferenciaProducto==='function'?window.obtenerDolarReferenciaProducto():{};return {usd:Number(closed||p.usdMode==='manual'?p.usd:d.valor)||0,usdt:Number(closed||p.usdtExchange==='manual'?p.usdt:materialUsdtQuote&&materialUsdtQuote.exchange===(p.usdtExchange||'belo')?materialUsdtQuote.value:p.usdt)||0};}
  function materialEquivalent(value,currency){var rates=materialRates(),rate=currency==='USD'?rates.usd:rates.usdt;return rate>0?currency+' '+(value/rate).toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2}):'—';}
  function loadMaterialQuote(){var list=state.activeList,p=list&&(exteriorDraftView(list)?.draft?.simulator||list.simuladorParaguay||{}).parameters||{},exchange=p.usdtExchange||'belo';if(!list||balanceFinalizado(list)||exchange==='manual'||materialQuoteLoading||materialUsdtQuote&&materialUsdtQuote.exchange===exchange&&Date.now()-materialUsdtQuote.loaded<300000)return;materialQuoteLoading=true;var controller=new AbortController(),timer=setTimeout(function(){controller.abort();},10000);fetch('https://criptoya.com/api/usdt/ars/1',{signal:controller.signal}).then(function(r){if(!r.ok)throw new Error('Cotización no disponible');return r.json();}).then(function(data){var q=data[exchange];if(!q||!(Number(q.totalAsk)>0)||Math.abs(Date.now()/1000-Number(q.time))>1800)return;materialUsdtQuote={exchange:exchange,value:Number(q.totalAsk),loaded:Date.now()};document.dispatchEvent(new CustomEvent('sisventas:usdt-quote'));if(state.activeList&&state.activeList.fbKey===list.fbKey)renderMaterialListBody();}).catch(function(){}).finally(function(){clearTimeout(timer);materialQuoteLoading=false;});}
  function providerCurrencyLabel(item,pv){var product=findProduct(item)||{},raw=typeof window.proveedoresVinculadosProducto==='function'?window.proveedoresVinculadosProducto(product):(product.proveedores||[]);var source=raw.find(function(v){return pv.proveedorKey&&v.proveedorKey===pv.proveedorKey||String(v.nombre||v.proveedor||'')===pv.nombre;})||pv;var foreign=String(source.monedaOriginal||'').toUpperCase()==='USD'||/paraguay|flytec|nissei/i.test(pv.nombre)||/\.com\.py/i.test(pv.url||'');var dollars=String(source.monedaOriginal||'').toUpperCase()==='USD'&&Number(source.precioOriginal)>0?'USD '+Number(source.precioOriginal).toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2})+' origen':materialEquivalent(pv.costo,'USD')+' equiv.';var ars=money(pv.costo)+' ARS';return foreign?dollars+' · '+ars:ars+' · '+dollars;}

  function providerOptions(item) {
    var options = (item.proveedores || []).map(function (pv, index) {
      var selected = (item.proveedorKey && item.proveedorKey === pv.proveedorKey) || (!item.proveedorKey && item.proveedor === pv.nombre);
      var label = pv.nombre + (pv.costo ? ' · ' + providerCurrencyLabel(item,pv) : ' · sin precio') + (!pv.disponible ? ' · SIN STOCK' : '') + (index === 0 && pv.costo ? ' · recomendado' : '');
      return '<option value="' + attr(pv.proveedorKey || pv.nombre) + '" data-name="' + attr(pv.nombre) + '" data-cost="' + pv.costo + '" data-url="' + attr(safeProviderUrl(pv.url)) + '" ' + (selected ? 'selected' : '') + '>' + esc(label) + '</option>';
    }).join('');
    return '<option value="">— Elegir proveedor —</option>' + options;
  }

  function renderMaterialListBody() {
    var list = state.activeList;
    if (!list) return;
    var body = document.getElementById('oc-material-list-modal-body');
    var generated = Array.isArray(list.ordenesIds) && list.ordenesIds.length;
    var locked = !!generated || list.estado === 'reservada' || list.estado === 'recibida' || list.estado === 'cerrada';
    var displayItems = materialRowsForDisplay(list);
    var lastProviderGroup = '';
    body.innerHTML =
      '<style>#oc-material-list-modal>.modal{width:98vw!important;max-width:1800px!important}#oc-material-list-modal .oc-material-table-wrap{overflow-x:auto}#oc-material-list-modal .oc-material-table{width:100%!important;min-width:0!important;table-layout:fixed!important}#oc-material-list-modal .oc-material-table th,#oc-material-list-modal .oc-material-table td{padding:10px 6px!important;min-width:0!important;max-width:none!important;font-size:11px;vertical-align:middle}#oc-material-list-modal .oc-material-table th{white-space:normal!important}#oc-material-list-modal .oc-material-product-content{gap:8px!important}#oc-material-list-modal .oc-material-product-copy{min-width:0;flex:1}#oc-material-list-modal .oc-material-description{white-space:normal!important;overflow-wrap:break-word;line-height:1.4;max-width:none!important}#oc-material-list-modal .oc-material-product img{width:38px!important;height:38px!important;object-fit:contain}#oc-material-list-modal .oc-li-provider{width:100%!important;min-width:0!important;font-size:11px;padding:7px 5px}#oc-material-list-modal .oc-li-existing{width:100%!important;min-width:0!important;padding:6px 3px}#oc-material-list-modal .oc-material-reference{font-size:10px!important;overflow-wrap:anywhere}#oc-material-list-modal .oc-li-usd,#oc-material-list-modal .oc-li-usdt,#oc-material-list-modal .oc-li-cost{white-space:normal!important;font-variant-numeric:tabular-nums}#oc-material-list-modal .oc-provider-group-head{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}#oc-material-list-modal .oc-provider-group>td{padding:9px!important}#oc-material-list-modal .oc-material-table col:nth-child(1),#oc-material-list-modal .oc-material-table th:nth-child(1){width:3%!important}#oc-material-list-modal .oc-material-table col:nth-child(2),#oc-material-list-modal .oc-material-table th:nth-child(2){width:23%!important}#oc-material-list-modal .oc-material-table col:nth-child(3),#oc-material-list-modal .oc-material-table th:nth-child(3){width:5%!important}#oc-material-list-modal .oc-material-table col:nth-child(4),#oc-material-list-modal .oc-material-table th:nth-child(4){width:6%!important}#oc-material-list-modal .oc-material-table col:nth-child(5),#oc-material-list-modal .oc-material-table th:nth-child(5){width:5%!important}#oc-material-list-modal .oc-material-table col:nth-child(6),#oc-material-list-modal .oc-material-table th:nth-child(6){width:25%!important}#oc-material-list-modal .oc-material-table col:nth-child(7),#oc-material-list-modal .oc-material-table th:nth-child(7){width:9%!important}#oc-material-list-modal .oc-material-table col:nth-child(8),#oc-material-list-modal .oc-material-table th:nth-child(8){width:8%!important}#oc-material-list-modal .oc-material-table col:nth-child(9),#oc-material-list-modal .oc-material-table th:nth-child(9){width:8%!important}#oc-material-list-modal .oc-material-table col:nth-child(10),#oc-material-list-modal .oc-material-table th:nth-child(10){width:8%!important}@media(max-width:760px){#oc-material-list-modal .oc-material-table-wrap{overflow-x:hidden}#oc-material-list-modal .oc-material-table{display:block;width:100%!important;min-width:0!important;table-layout:auto!important}#oc-material-list-modal .oc-material-table colgroup,#oc-material-list-modal .oc-material-table thead{display:none!important}#oc-material-list-modal .oc-material-table tbody{display:block;width:100%}#oc-material-list-modal .oc-material-table tr[data-index]{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:12px;padding:16px;margin:10px 0;border:1px solid var(--border2);border-radius:12px;background:var(--bg3)}#oc-material-list-modal .oc-material-table tr[data-index]>td{display:block!important;width:auto!important;min-width:0!important;max-width:none!important;padding:0!important;border:0!important;overflow:visible!important;text-align:left!important;white-space:normal;grid-column:span 2}#oc-material-list-modal .oc-material-table .oc-material-check{grid-column:span 1!important}#oc-material-list-modal .oc-material-table .oc-material-product{grid-column:span 5!important}#oc-material-list-modal .oc-material-table .oc-material-provider,#oc-material-list-modal .oc-material-table .oc-material-reference{grid-column:1/-1!important}#oc-material-list-modal .oc-material-description{white-space:normal!important;overflow:visible!important;max-width:none!important}#oc-material-list-modal .oc-material-product-copy{min-width:0;flex:1}#oc-material-list-modal .oc-li-provider{min-width:0!important;width:100%!important;max-width:100%!important}#oc-material-list-modal .oc-material-table tr[data-index]>td[data-label]:not(.oc-material-product):before{content:attr(data-label);display:block;font-size:11px;color:var(--text3);margin-bottom:5px}#oc-material-list-modal .oc-material-existing input{max-width:100%}#oc-material-list-modal .oc-provider-group{display:block;margin-top:18px}#oc-material-list-modal .oc-provider-group>td{display:block;width:100%!important;box-sizing:border-box}#oc-material-list-modal .oc-provider-group-head{flex-wrap:wrap;gap:10px}#oc-material-list-modal .oc-material-cost,#oc-material-list-modal .oc-li-usd,#oc-material-list-modal .oc-li-usdt{font-weight:600;font-size:13px}}</style>'+
      '<div class="oc-material-toolbar"><div class="oc-material-context">' +
        '<span class="badge b-blue">Venta ' + esc(list.ventaId || 'manual') + '</span>' +
        '<span class="badge ' + (generated ? 'b-green' : 'b-amber') + '">' + (generated ? 'Órdenes generadas' : 'En preparación') + '</span>' +
        '<span style="font-size:12px;color:var(--text3);align-self:center">El stock anterior es sólo informativo. Indicá manualmente qué cantidad ya tienen.</span></div>' +
        '<div class="oc-material-actions"><button class="btn btn-sm ' + (state.groupMaterialsByProvider ? 'btn-primary' : '') + '" onclick="ocAlternarAgrupacionProveedores()"><i class="ti ti-category-2"></i> ' + (state.groupMaterialsByProvider ? 'Desagrupar' : 'Agrupar por proveedor') + '</button><button class="btn btn-sm" onclick="ocCopiarPedidoWhatsApp()"><i class="ti ti-brand-whatsapp"></i> Copiar pedido para WhatsApp</button>' + (!locked ? '<button class="btn btn-sm" id="oc-apply-recommended-btn" onclick="ocAplicarProveedoresRecomendados()" title="Elegir y guardar el proveedor conveniente actual para todos los materiales"><i class="ti ti-sparkles"></i> Poner todos en recomendado</button>' : '') + '<button class="btn btn-sm" onclick="ocExportarListaExcel()"><i class="ti ti-file-spreadsheet"></i> Exportar Excel</button></div>' +
      '</div>' +
      '<div class="table-wrap oc-material-table-wrap"><table class="oc-material-table" data-sv-mobile-cards="off"><thead><tr><th style="width:34px">Comprar</th><th>Material</th><th class="tr">Necesario</th><th class="tr">Ya tenemos</th><th class="tr">A comprar</th><th>Proveedor conveniente</th><th class="tr">Costo ARS</th><th class="tr">USD equivalente</th><th class="tr">USDT equivalente</th><th>Referencia</th></tr></thead><tbody>' +
      displayItems.map(function (display) {
        var item = display.item;
        var index = display.index;
        var product = findProduct(item);
        var thumbnail = productThumbnail(item, product);
        var stockKey = materialStockKey(product, item);
        var legacy = product ? parseFloat(product.stockReal || product.stock || 0) || 0 : 0;
        var disabled = (item.esManoDeObra || locked) ? 'disabled' : '';
        var estimated = (parseFloat(item.cantidadComprar) || 0) * (parseFloat(item.costoUnitario) || 0);
        var providerUrl = providerUrlForItem(item);
        var providerGroup = item.proveedor || 'Sin proveedor';
        var groupHeader = '';
        if (state.groupMaterialsByProvider && providerGroup !== lastProviderGroup) {
          lastProviderGroup = providerGroup;
          var groupSummary = purchaseSummaryForProvider(list, providerGroupKey(item));
          groupHeader = '<tr class="oc-provider-group"><td colspan="10"><div class="oc-provider-group-head"><div class="oc-provider-group-info"><strong><i class="ti ti-building-store"></i> ' + esc(providerGroup) + '</strong><span>' + groupSummary.items + ' productos · ' + formatOrderQuantity(groupSummary.units) + ' unidades · Total ' + money(groupSummary.total) + ' · '+materialEquivalent(groupSummary.total,'USD')+' · '+materialEquivalent(groupSummary.total,'USDT')+'</span></div>' + (item.proveedor ? '<button class="btn btn-sm" type="button" onclick="event.stopPropagation();ocCopiarPedidoWhatsAppProveedor(' + index + ')"><i class="ti ti-brand-whatsapp"></i> Copiar para WhatsApp</button>' : '') + '</div></td></tr>';
        }
        return groupHeader + '<tr data-index="' + index + '">' +
          '<td class="oc-material-check" data-label="Comprar"><input type="checkbox" class="oc-li-include" ' + (item.incluir ? 'checked' : '') + ' ' + disabled + ' onchange="ocMaterialChanged(' + index + ')"></td>' +
          '<td class="oc-material-product" data-label="Material"><div class="oc-material-product-content">' + thumbnail + '<div class="oc-material-product-copy"><div class="oc-material-code">' + esc(item.codigo || '') + '</div><div class="oc-material-description">' + esc(item.descripcion || '') + '</div>' + (item.esManoDeObra ? '<span class="badge b-blue">Servicio: no se compra</span>' : '') + '</div></div></td>' +
          '<td class="tr oc-material-qty" data-label="Necesario">' + (parseFloat(item.cantidadNecesaria) || 0) + '</td>' +
          '<td class="tr oc-material-existing" data-label="Ya tenemos"><input class="search-input oc-li-existing" type="number" min="0" max="' + (parseFloat(item.cantidadNecesaria) || 0) + '" step="1" value="' + (parseFloat(item.usarExistente) || 0) + '" ' + disabled + ' oninput="ocMaterialChanged(' + index + ')"></td>' +
          '<td class="tr oc-material-buy" data-label="A comprar"><strong class="oc-li-buy">' + (parseFloat(item.cantidadComprar) || 0) + '</strong></td>' +
          '<td class="oc-material-provider" data-label="Proveedor"><select class="search-input oc-li-provider" ' + disabled + ' onchange="ocMaterialChanged(' + index + ')">' + providerOptions(item) + '</select><div class="oc-li-provider-link">' + (providerUrl ? '<a href="' + attr(providerUrl) + '" target="_blank" rel="noopener"><i class="ti ti-external-link"></i> Abrir link de compra</a>' : '<span>Proveedor sin link cargado</span>') + '</div>' + (!(item.proveedores || []).length && !item.esManoDeObra ? '<button class="btn btn-sm" style="margin-top:5px" onclick="ocIrAProveedores()"><i class="ti ti-building-store"></i> Cargar proveedor</button>' : '') + '</td>' +
          '<td class="tr oc-li-cost oc-material-cost" data-label="Costo estimado">' + money(estimated) + '</td>' +
          '<td class="tr oc-li-usd" data-label="USD equivalente">'+materialEquivalent(estimated,'USD')+'</td><td class="tr oc-li-usdt" data-label="USDT equivalente">'+materialEquivalent(estimated,'USDT')+'</td>' +
          '<td class="oc-material-reference" data-label="Referencia"><span data-oc-stock-key="' + attr(stockKey) + '">' + materialStockText(stockKey) + '</span><br>Catálogo viejo: ' + legacy + ' (no verificado)' + (product ? '<br><button class="btn btn-sm" onclick="navegarAProducto(\'' + attr(product.fbKey || product.codigo) + '\')">Ver producto</button>' : '') + '</td>' +
        '</tr>';
      }).join('') +
      extraMaterialRowsHTML(list) + '</tbody></table></div>' +
      (list.compraConfirmacion && list.compraConfirmacion.estado==='pendiente' ? '<button class="btn btn-primary" onclick="ocGenerarOrdenesDesdeLista()">Reanudar confirmación de compra</button>' : '') +
      (window.permisoModulo && window.permisoModulo('balancecompra') ? '<button class="btn" onclick="ocAbrirSimuladorParaguay()">Simular compra Paraguay</button>' : '') +
      '<p style="font-size:12px;color:var(--text3)">Columnas USD y USDT: equivalentes del costo en pesos. Dólar: '+money(materialRates().usd)+' · USDT: '+(materialRates().usdt?money(materialRates().usdt):'sin cotización disponible')+'. El selector muestra el USD de origen cuando está informado; el costo en pesos conserva el valor registrado.</p>' +
      '<div id="oc-material-summary" style="margin-top:12px"></div>' +
      '<div class="oc-material-footer-actions">' +
        (!locked ? '<button class="btn" onclick="ocGuardarListaActual()"><i class="ti ti-device-floppy"></i> Guardar decisiones</button>' + (window.permisoModulo?.('balancecompra') && window.permisoModulo?.('ordenes') ? '<button class="btn btn-primary" data-confirm onclick="ocGenerarOrdenesDesdeLista()"><i class="ti ti-shopping-cart"></i> Generar órdenes por proveedor</button>' : '') : (generated ? '<button class="btn btn-primary" onclick="document.getElementById(\'oc-material-list-modal\').style.display=\'none\';ocShowTab(\'orders\')"><i class="ti ti-shopping-cart"></i> Ver órdenes generadas</button>' : '<span class="badge b-green">Lista cerrada sin compras</span>')) +
      '</div>';
    updateMaterialSummary();
    setTimeout(function () {
      if (window.SisVentas && typeof window.SisVentas.prepareResizablePage === 'function') window.SisVentas.prepareResizablePage(body);
    }, 0);
  }

  var exteriorDraftViews=new Map(),exteriorCardSimulators=new Map();
  var exteriorTab='current',exteriorPageEntered=false,exteriorRequestsReturn=null;
  var exteriorDraftStatusViews=new Map(),exteriorDraftStatusWatches=new Map(),exteriorStatusEpoch=0,exteriorStatusFrame=null;
  function exteriorCurrentVisible(){return exteriorTab==='current'&&document.hidden!==true&&purchasePageVisible('balancecompra')&&!!window.permisoModulo?.('balancecompra');}
  function exteriorDraftStatus(list){var entry=exteriorDraftStatusViews.get(list.fbKey);if(entry&&sameReadContext(entry.context))return entry.known?entry.status:undefined;return exteriorDraftView(list)?.draft?.status;}
  function stopExteriorDraftStatuses(preserveDisplay){
    exteriorStatusEpoch++;if(exteriorStatusFrame!==null){(window.cancelAnimationFrame||clearTimeout)(exteriorStatusFrame);exteriorStatusFrame=null;}
    for(var entry of exteriorDraftStatusWatches.values())entry.stop?.();exteriorDraftStatusWatches.clear();if(!preserveDisplay)exteriorDraftStatusViews.clear();
  }
  function queueExteriorStatusRender(){
    if(exteriorStatusFrame!==null)return;var epoch=exteriorStatusEpoch;
    exteriorStatusFrame=(window.requestAnimationFrame||function(fn){return setTimeout(fn,0);})(function(){exteriorStatusFrame=null;if(epoch===exteriorStatusEpoch&&exteriorCurrentVisible())renderBalanceCompra();});
  }
  function exteriorStatusCandidates(){return state.lists.filter(function(list){return !list.compraConjuntaId&&!list.desagrupada&&['preparacion','borrador'].includes(list.estado)&&/^[A-Za-z0-9_-]{1,160}$/.test(list.fbKey||'')&&!['__proto__','constructor','prototype'].includes(list.fbKey);});}
  function watchExteriorDraftStatuses(){
    if(!exteriorCurrentVisible()){stopExteriorDraftStatuses();return;}
    var keys=new Set(exteriorStatusCandidates().map(function(list){return list.fbKey;})),context=captureReadContext();
    for(var pair of exteriorDraftStatusWatches)if(!keys.has(pair[0])||!sameReadContext(pair[1].context)){pair[1].stop?.();exteriorDraftStatusWatches.delete(pair[0]);exteriorDraftStatusViews.delete(pair[0]);exteriorCardSimulators.delete(pair[0]);exteriorDraftViews.delete(pair[0]);}
    for(var pair of exteriorDraftStatusViews)if(!keys.has(pair[0])||!sameReadContext(pair[1].context)){exteriorDraftStatusViews.delete(pair[0]);exteriorDraftViews.delete(pair[0]);exteriorCardSimulators.delete(pair[0]);}
    if(!sameReadContext(context))return;
    keys.forEach(function(key){
      if(exteriorDraftStatusWatches.has(key))return;
      var entry={context,stop:null},epoch=exteriorStatusEpoch,retained=exteriorDraftStatusViews.get(key);exteriorDraftStatusWatches.set(key,entry);if(!retained||!sameReadContext(retained.context)){exteriorDraftViews.delete(key);exteriorCardSimulators.delete(key);exteriorDraftStatusViews.set(key,{context,known:false,error:false});}
      function current(){return epoch===exteriorStatusEpoch&&exteriorDraftStatusWatches.get(key)===entry&&sameReadContext(context)&&exteriorCurrentVisible();}
      function changed(value){
        if(!current())return;
        var valid=!!value&&!value.error&&Object.hasOwn(value,'status')&&(value.status===null||['draft','discarded','committed'].includes(value.status)),previous=exteriorDraftStatusViews.get(key),next={context,known:valid,error:!valid,status:valid?value.status:undefined};
        exteriorDraftStatusViews.set(key,next);
        if(!valid){entry.stop?.();exteriorDraftViews.delete(key);exteriorCardSimulators.delete(key);}else if(value.status===null){exteriorDraftViews.delete(key);exteriorCardSimulators.delete(key);}
        if(!previous||previous.known!==next.known||previous.error!==next.error||previous.status!==next.status)queueExteriorStatusRender();
      }
      try{if(typeof window.SVPurchaseExteriorDirect?.watchDraftStatus!=='function')throw Error('Estado no disponible');var stop=window.SVPurchaseExteriorDirect.watchDraftStatus({listKey:key},changed);if(typeof stop!=='function')throw Error('Estado no disponible');entry.stop=stop;if(!current()||exteriorDraftStatusViews.get(key)?.error)stop();}catch(error){changed({error});}
    });
  }
  function exteriorStatusNotice(target){
    var pending=0,errors=0;for(var entry of exteriorDraftStatusViews.values())if(sameReadContext(entry.context)){if(entry.error)errors++;else if(!entry.known)pending++;}
    if(!pending&&!errors)return;
    var notice=document.createElement('p');notice.className='bc-discovery-status';notice.setAttribute('role','status');notice.textContent=errors?'No se pudo verificar '+errors+' listas. Volvé a abrir Compras para consultar sus preparaciones.':'Buscando preparaciones guardadas…';target.prepend(notice);
    var empty=target.querySelector('.bc-fold-active > p');if(empty)empty.textContent=errors?'Hay preparaciones que no pudieron verificarse.':'Verificando las preparaciones guardadas.';
  }
  function exteriorRequestsVisible(){return exteriorTab==='requests'&&document.hidden!==true&&purchasePageVisible('balancecompra')&&!!window.permisoModulo?.('balancecompra');}
  function suspendExteriorRequests(){var panel=document.getElementById('bc-panel-requests');if(panel){window.SVExteriorLists?.suspend?.(panel);window.SVCatalogRequests?.suspend?.(panel);}}
  function ensureExteriorTabs(){
    var page=document.getElementById('page-balancecompra'),target=document.getElementById('balance-compra-content');if(!page||!target)return;
    var shell=page.querySelector('[data-exterior-tabs]');
    if(!shell){shell=document.createElement('div');shell.className='bc-exterior-shell';shell.setAttribute('data-exterior-tabs','');shell.innerHTML='<div class="bc-exterior-tabs" role="tablist" aria-label="Comprar en el exterior"><button type="button" id="bc-tab-current" role="tab" data-exterior-tab="current" aria-controls="bc-panel-current">Compras en curso</button><button type="button" id="bc-tab-requests" role="tab" data-exterior-tab="requests" aria-controls="bc-panel-requests">Solicitudes y listas</button></div><section id="bc-panel-current" class="bc-exterior-panel" role="tabpanel" aria-labelledby="bc-tab-current"></section><section id="bc-panel-requests" class="bc-exterior-panel" role="tabpanel" aria-labelledby="bc-tab-requests" hidden></section>';page.prepend(shell);shell.querySelector('#bc-panel-current').appendChild(target);
      shell.addEventListener('click',function(event){var button=event.target.closest('[data-exterior-tab]');if(button)selectExteriorTab(button.dataset.exteriorTab,true);});
      shell.addEventListener('keydown',function(event){var button=event.target.closest('[data-exterior-tab]');if(!button||!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();var next=event.key==='Home'?'current':event.key==='End'?'requests':button.dataset.exteriorTab==='current'?'requests':'current';selectExteriorTab(next,true);});
    }
    shell.querySelectorAll('[data-exterior-tab]').forEach(function(button){var active=button.dataset.exteriorTab===exteriorTab;button.setAttribute('aria-selected',String(active));button.tabIndex=active?0:-1;});
    shell.querySelector('#bc-panel-current').hidden=exteriorTab!=='current';shell.querySelector('#bc-panel-requests').hidden=exteriorTab!=='requests';
    if(exteriorRequestsVisible()){var panel=shell.querySelector('#bc-panel-requests');window.SVCatalogRequests?.mount(panel);window.SVExteriorLists?.mount(panel);}else suspendExteriorRequests();
    return shell;
  }
  function selectExteriorTab(tab,focus){
    if(!['current','requests'].includes(tab)||!window.permisoModulo?.('balancecompra'))return;
    exteriorTab=tab;if(tab!=='current'){stopExteriorDraftStatuses(true);stopExteriorDraftCards(true);}
    var shell=ensureExteriorTabs();if(tab==='current')renderBalanceCompra();if(focus)shell?.querySelector('[data-exterior-tab="'+tab+'"]').focus({preventScroll:true});
  }
  window.SVExteriorPurchaseTabs=Object.freeze({requestsVisible:exteriorRequestsVisible});
  function exteriorDraftView(list){var entry=exteriorDraftViews.get(list.fbKey);return entry&&sameReadContext(entry.context)?entry.value:null;}
  function exteriorCardSimulator(list){var entry=exteriorCardSimulators.get(list.fbKey);return entry&&sameReadContext(entry.context)?entry.simulator:null;}
  var exteriorDraftCardObserver=null,exteriorDraftCardWatches=new Map();
  function validExteriorDraftCapture(value){return !!value&&Object.hasOwn(value,'draft')&&Number.isSafeInteger(value.revision)&&value.revision>=0&&(value.draft===null?(value.revision===0||value.discarded===true&&value.counter?.schema===1&&value.counter.status==='discarded'&&value.counter.revision===value.revision):typeof value.draft==='object'&&!Array.isArray(value.draft)&&value.draft.schema===1&&value.draft.flow==='exterior-direct'&&value.draft.revision===value.revision&&value.revision>0&&['draft','discarded','committed'].includes(value.draft.status));}
  function stopExteriorDraftCard(key,preserveDisplay){var entry=exteriorDraftCardWatches.get(key);if(!entry)return;exteriorDraftCardWatches.delete(key);entry.stop?.();if(!preserveDisplay)exteriorCardSimulators.delete(key);}
  function stopExteriorDraftCards(preserveDisplay){exteriorDraftCardObserver?.disconnect();exteriorDraftCardObserver=null;for(var key of [...exteriorDraftCardWatches.keys()])stopExteriorDraftCard(key,preserveDisplay);}
  function watchExteriorDraftCards(target){
    exteriorDraftCardObserver?.disconnect();exteriorDraftCardObserver=null;
    if(!exteriorCurrentVisible()||typeof window.SVPurchaseExteriorDirect?.watchDraftCard!=='function'||typeof window.IntersectionObserver!=='function'){stopExteriorDraftCards();return;}
    var cards=new Map([...target.querySelectorAll('[data-exterior-draft-key]')].map(function(card){return[card.dataset.exteriorDraftKey,card];}));
    for(var pair of exteriorDraftCardWatches){if(!cards.has(pair[0])||!sameReadContext(pair[1].context))stopExteriorDraftCard(pair[0]);else pair[1].card=cards.get(pair[0]);}
    function observe(card){
      var key=card.dataset.exteriorDraftKey;if(!['draft','discarded','committed'].includes(exteriorDraftStatus({fbKey:key}))||exteriorDraftCardWatches.has(key)||exteriorDraftCardWatches.size>=15)return;
      var context=captureReadContext(),entry={context,card,stop:null};if(!sameReadContext(context))return;exteriorDraftCardWatches.set(key,entry);
      function current(){return exteriorDraftCardWatches.get(key)===entry&&sameReadContext(context)&&exteriorCurrentVisible();}
      function notify(value){
        if(!current()){if(exteriorDraftCardWatches.get(key)===entry)stopExteriorDraftCard(key);return;}
        if(!value||value.error||!Object.hasOwn(value,'simulator')){exteriorCardSimulators.set(key,{context,error:true,simulator:null});var node=entry.card;if(node.isConnected&&!node.querySelector('[data-exterior-draft-error]')){var note=document.createElement('p');note.dataset.exteriorDraftError='';note.setAttribute('role','status');note.textContent='No se pudo verificar el borrador. Volvé a abrir la preparación antes de continuar.';node.appendChild(note);}renderBalanceCompra();return;}
        entry.card.querySelector('[data-exterior-draft-error]')?.remove();
        var previous=exteriorCardSimulators.get(key),changed=!previous||JSON.stringify(previous.simulator)!==JSON.stringify(value.simulator);
        exteriorCardSimulators.set(key,{context,simulator:structuredClone(value.simulator)});if(changed)renderBalanceCompra();
      }
      try{var stop=window.SVPurchaseExteriorDirect.watchDraftCard({listKey:key},notify);if(typeof stop!=='function')throw Error('Observador no disponible.');entry.stop=stop;if(!current())stop();}catch(error){notify({error:true});stopExteriorDraftCard(key);}
    }
    var observer=new window.IntersectionObserver(function(entries){if(exteriorDraftCardObserver!==observer)return;for(var entry of entries){if(entry.isIntersecting)observe(entry.target);else stopExteriorDraftCard(entry.target.dataset.exteriorDraftKey,true);}});exteriorDraftCardObserver=observer;
    cards.forEach(function(card){observer.observe(card);});
  }
  async function captureExteriorDraft(listKey){
    var context=captureReadContext(),api=window.SVPurchaseExteriorDirect;
    function check(){if(!sameReadContext(context)||!window.permisoModulo?.('balancecompra'))throw Error('La sesión o los permisos cambiaron. Volvé a abrir la preparación.');}
    check();if(typeof api?.captureDraft!=='function')throw Error('La lectura del borrador directo todavía no está disponible.');
    var value=await api.captureDraft({listKey});check();
    if(!validExteriorDraftCapture(value))throw Error('No se pudo verificar la revisión del borrador.');
    exteriorDraftViews.set(listKey,{context,value:structuredClone(value)});exteriorDraftStatusViews.set(listKey,{context,known:true,error:false,status:value.draft?.status??null});return structuredClone(value);
  }
  async function runExteriorDirect(action,list,snapshot,reviewRevision,documents,expectedSourceRevision){
    var context=captureReadContext(),api=window.SVPurchaseExteriorDirect;
    function check(){if(!sameReadContext(context)||window.currentRole!=='admin'||!window.permisoModulo?.('balancecompra'))throw Error('La sesión o los permisos cambiaron. Volvé a abrir la preparación.');}
    check();if(!api||typeof api[action]!=='function')throw Error('El circuito directo de compra exterior todavía no está disponible. No se aplicaron valores.');
    if(typeof api.hasPending!=='function'||typeof api.resolvePending!=='function')throw Error('Falta verificar los guardados pendientes. No se inició otra operación.');
    if(api.hasPending())throw Error('Hay un guardado pendiente. Usá Verificar guardado antes de iniciar otra operación.');
    if(!Number.isSafeInteger(reviewRevision)||reviewRevision<0)throw Error('La revisión de la preparación necesita revisión.');
    if(expectedSourceRevision!==undefined&&(!Number.isSafeInteger(expectedSourceRevision)||expectedSourceRevision<0))throw Error('La revisión de los orígenes necesita revisión. Volvé a abrir la preparación.');
    var captured=exteriorDraftView(list);
    if(action==='closeExteriorPurchase'&&expectedSourceRevision!==undefined&&(expectedSourceRevision!==(list._svReadRevision??0)||captured?.draft&&captured.draft.sourceReadRevision!==expectedSourceRevision))throw Error('Los orígenes y el borrador no tienen la misma revisión. Volvé a abrir la preparación; no se finalizó ni se guardó otro borrador.');
    if(['discarded','committed'].includes(captured?.draft?.status)||list.simuladorParaguay?.exteriorAppliedAt!=null||list.compraConfirmacion||materialListLocked(list))throw Error('Esta compra tiene valores registrados. Se conserva para consulta.');
    var input={listKey:list.fbKey,expectedRevision:reviewRevision};if(expectedSourceRevision!==undefined)input.expectedSourceRevision=expectedSourceRevision;if(snapshot!==undefined)input.snapshot=structuredClone(snapshot);if(documents)input.documents=structuredClone(documents);
    var result=await api[action](input);check();
    if(result?.committed!==true||typeof result.operationId!=='string'||!/^[A-Za-z0-9_-]{8,160}$/.test(result.operationId)||result.projected!==true)throw Error('No se confirmó la operación. Conservá la preparación y verificá el mismo intento.');
    var capturedAfter=await captureExteriorDraft(list.fbKey);check();
    var expectedStatus=action==='closeExteriorPurchase'?'committed':action==='discardDraft'?'discarded':'draft';
    if(result.draftRevision!==reviewRevision+1||capturedAfter.revision!==result.draftRevision||(action==='discardDraft'?capturedAfter.draft!==null||capturedAfter.counter?.operationId!==result.operationId||capturedAfter.discarded!==true:capturedAfter.draft?.operationId!==result.operationId||capturedAfter.draft?.status!==expectedStatus))throw Error('El borrador cambió después del guardado. Volvé a abrirlo para revisar su estado.');
    if(action==='closeExteriorPurchase'){
      var fresh=await detail(PATH_LISTS,list.fbKey);check();
      for(var field of Object.keys(list))if(field!=='fbKey')delete list[field];Object.assign(list,fresh);
      state.lists=state.lists.map(function(row){return row.fbKey===list.fbKey?list:row;});
    }
    if(action==='discardDraft'){if(list.origen==='conjunta')await restoreDiscardedJointSources(list,context);await deleteDiscardedPreparation(list,context);}
    renderBalanceCompra();return result;
  }
  async function resolveExteriorPending(list){
    var context=captureReadContext(),api=window.SVPurchaseExteriorDirect;
    function check(){if(!sameReadContext(context)||window.currentRole!=='admin'||!window.permisoModulo?.('balancecompra')||state.activeList!==list)throw Error('La sesión o la preparación cambiaron. Volvé a abrirla.');}
    check();if(typeof api?.resolvePending!=='function'||typeof api?.hasPending!=='function')throw Error('No está disponible la verificación del guardado. La preparación se conserva.');
    var result=await api.resolvePending({listKey:list.fbKey});check();
    if(result?.pending===false)return result;
    var expectedStatus={'exterior-draft-save':'draft','exterior-draft-discard':'discarded','exterior-close':'committed'}[result?.kind];
    if(!expectedStatus||result.listKey!==list.fbKey||result.committed!==true||result.projected!==true||typeof result.operationId!=='string'||!/^[A-Za-z0-9_-]{8,160}$/.test(result.operationId)||!Number.isSafeInteger(result.draftRevision))throw Error('No se pudo confirmar este intento y sus vínculos. La preparación se conserva.');
    var captured=await captureExteriorDraft(list.fbKey);check();
    if(captured.revision!==result.draftRevision||(result.kind==='exterior-draft-discard'?captured.draft!==null||captured.counter?.operationId!==result.operationId||captured.discarded!==true:captured.draft?.operationId!==result.operationId||captured.draft?.status!==expectedStatus))throw Error('El borrador cambió después del intento. Volvé a abrirlo para verificar su estado.');
    if(result.kind==='exterior-close'){
      var fresh=await detail(PATH_LISTS,list.fbKey);check();
      for(var field of Object.keys(list))if(field!=='fbKey')delete list[field];Object.assign(list,fresh);
      state.lists=state.lists.map(function(row){return row.fbKey===list.fbKey?list:row;});
    }
    if(result.kind==='exterior-draft-discard'){if(list.origen==='conjunta')await restoreDiscardedJointSources(list,context);await deleteDiscardedPreparation(list,context);}
    renderBalanceCompra();
    if(result.kind==='exterior-draft-discard')return result;
    return {...result,simulator:structuredClone(captured.draft.simulator),documents:structuredClone(captured.draft.documents||{})};
  }
  async function saveExteriorPreparationDraft(list,snapshot,reviewRevision,expectedSourceRevision){
    if(snapshot?.version!==6)throw Error('Reabrí la preparación para guardar con el circuito actualizado.');
    if(snapshot.exteriorAppliedAt!=null)throw Error('Un borrador no puede aplicar valores a la venta.');
    var clean=structuredClone(snapshot),imported=clean.pdfImport,documents;delete clean.pdfImport;
    if(imported){
      if(!/^[a-f0-9]{64}$/.test(imported.id)||!Number.isSafeInteger(imported.size)||imported.size<=0||imported.size>2*1024*1024||!/^data:(application\/pdf|image\/(jpeg|png|webp));base64,/.test(imported.data))throw Error('El comprobante no tiene un formato válido.');
      documents={[imported.id]:imported};
    }
    await runExteriorDirect('saveDraft',list,clean,reviewRevision,documents,expectedSourceRevision);
    var persisted=exteriorDraftView(list)?.draft?.simulator;
    if(!persisted||persisted.version!==6)throw Error('El borrador se guardó pero falta confirmar su revisión. Volvé a abrirlo antes de continuar.');
    return structuredClone(persisted);
  }

  function watchMaterialProjection(list,callback){
    var context=captureReadContext(),epoch=state.epoch,db=window.fbDB,active=true,sourceStop=function(){},pendingStop=function(){},generation=0,operation=null;
    var watchCommercial=context.role==='admin'&&typeof window.SVPurchaseCommercial?.watchActive==='function';
    var notify=callback,jointStatus={pending:true,error:false},commercialStatus={pending:watchCommercial,error:false},commercialStop=function(){};
    function emit(){if(active)notify({pending:jointStatus.pending===true||commercialStatus.pending===true,error:jointStatus.error===true||commercialStatus.error===true});}
    callback=function(status){jointStatus=status;emit();};
    function current(){return active&&epoch===state.epoch&&sameReadContext(context)&&state.activeList===list&&window.permisoModulo?.('balancecompra');}
    function retire(){if(!active)return;active=false;generation++;sourceStop();pendingStop();commercialStop();}
    function observe(next){
      if(context.role!=='admin'){if(!current())return retire();callback({pending:false,error:false});return;}
      if(!current())return retire();
      if(next!==null&&(typeof next!=='string'||!/^[A-Za-z0-9_-]{8,160}$/.test(next))){generation++;pendingStop();pendingStop=function(){};operation=null;callback({pending:true,error:true});return;}
      var selected=next||list.purchaseOperationId||'';
      if(selected===operation)return;
      generation++;pendingStop();pendingStop=function(){};operation=selected;
      if(!selected){callback({pending:false,error:false});return;}
      if(!/^[A-Za-z0-9_-]{8,160}$/.test(selected)){callback({pending:true,error:true});return;}
      var ticket=generation;callback({pending:true,error:false});
      try{pendingStop=window.fbOnValue(window.fbRef(db,'sv_purchase_pending/'+selected),function(snap){if(!current())return retire();if(ticket!==generation)return;var value=snap.val();callback({pending:value!==null,error:value!==null&&value!==true});},function(){if(!current())return retire();if(ticket===generation)callback({pending:true,error:true});});if(!active)pendingStop();}
      catch(e){if(current()&&ticket===generation)callback({pending:true,error:true});}
    }
    if(!current())return retire;
    if(watchCommercial){commercialStop=window.SVPurchaseCommercial.watchActive(status=>{if(!current())return retire();commercialStatus=status;emit();});if(!active)commercialStop();}
    if(!current()){retire();return retire;}
    if(!/^[A-Za-z0-9_-]{1,160}$/.test(list.fbKey||'')||!window.fbOnValue){callback({pending:true,error:true});return retire;}
    try{sourceStop=window.fbOnValue(window.fbRef(db,'sisventas/listas_materiales/'+list.fbKey+'/purchaseProjectionOperationId'),function(snap){if(!current())return retire();observe(snap.val());},function(){if(current()){generation++;pendingStop();pendingStop=function(){};operation=null;callback({pending:true,error:true});}else retire();});if(!active)sourceStop();}
    catch(e){if(current())callback({pending:true,error:true});}
    return retire;
  }

  window.ocAbrirSimuladorParaguay = async function () {
    if (!window.permisoModulo || !window.permisoModulo('balancecompra')) return;
    if (!state.activeList) return;
    var list=state.activeList;
    var draftCapture;try{draftCapture=await captureExteriorDraft(list.fbKey);}catch(error){window.notify(window.SVGuardedWrites?.errorMessage(error)||error.message);return;}if(state.activeList!==list)return;
    var gatheredView;
    if(Array.isArray(list.gatherAdditions)&&list.gatherAdditions.length&&(!draftCapture.draft||draftCapture.draft.status==='draft')){
      try{
        if(typeof window.SVPurchaseGatherDraftView?.view!=='function')throw Error('Actualizá SisVentas antes de revisar los orígenes agregados.');
        gatheredView=window.SVPurchaseGatherDraftView.view({list,draft:draftCapture.draft??null});
        if(gatheredView.expectedDraftRevision!==draftCapture.revision)throw Error('El borrador cambió. Volvé a abrirlo.');
      }catch(error){window.notify(error.message);return;}
    }
    var reviewDraftRevision=draftCapture.revision,reviewSourceRevision=gatheredView?.expectedSourceRevision??list._svReadRevision;
    var useLegacyPlanner=(materialListLocked(list)||list.compraConfirmacion)&&!(list.simuladorParaguay&&list.simuladorParaguay.version>=6);
    function simulatorCurrent(){return state.activeList===list && window.permisoModulo('balancecompra') && !!useLegacyPlanner===!!((materialListLocked(list)||list.compraConfirmacion)&&!(list.simuladorParaguay&&list.simuladorParaguay.version>=6));}
    if (useLegacyPlanner && !window.SVParaguayPlanner) {
      try { if(window.SVSessionAssets) await window.SVSessionAssets.load('planner'); else await new Promise(function(resolve,reject){var script=document.createElement('script');script.src='./js/modules/paraguay-planner.js?v=4.0.0';script.onload=resolve;script.onerror=reject;document.head.appendChild(script);}); }
      catch(e) { if(window.notify) window.notify('No se pudo cargar el simulador'); return; }
    }
    if(!simulatorCurrent())return;
    loadMaterialQuote();
    if((!materialListLocked(list)&&!list.compraConfirmacion||list.simuladorParaguay&&list.simuladorParaguay.version>=6)&&!window.SVExteriorPreparation){
      try{if(window.SVSessionAssets)await window.SVSessionAssets.load('preparation');else await new Promise(function(resolve,reject){var script=document.createElement('script');script.src='./js/modules/exterior-preparation.js?v=3.24.8';script.onload=resolve;script.onerror=reject;document.head.appendChild(script);});}
      catch(e){window.notify('No se pudo cargar la preparación de compra. Reintentá.');return;}
    }
    if(!simulatorCurrent())return;
    var sale=saleRef(list.ventaFbKey||list.ventaId)||{};
    var materialRows=gatheredView?.materials??list.items??[];
    var rows=materialRows.filter(function(i){return isPurchasableMaterialItem(i)&&i.incluir&&i.cantidadNecesaria>0;}).map(function(i){
      var product=findProduct(i)||{};
      var raw=typeof window.proveedoresVinculadosProducto==='function'?window.proveedoresVinculadosProducto(product):(product.proveedores||[]);
      var pv=raw.find(function(p){return (i.proveedorKey&&p.proveedorKey===i.proveedorKey)||String(p.nombre||p.proveedor||'')===i.proveedor;})||{};
      var py=typeof window.origenProveedorProducto==='function'?!!window.origenProveedorProducto(Object.assign({},providerMaster(i.proveedor,i.proveedorKey)||{},pv)).exterior:/paraguay|flytec|nissei/i.test(i.proveedor||'')||/\.com\.py/i.test(i.proveedorUrl||'');
      var original=i.origenVentaItem||{}; var originalQty=Number(original.qty||original.cantidad||original.cant)||1;
      var baselinePart=typeof window.obtenerCostoItemVenta==='function'?Number(original.costoUnitarioAntesPreparacion??(window.obtenerCostoItemVenta(original)/originalQty))*Number(i.cantidadNecesaria):null;
      return {localReference:i.localReference||null,sourceLine:i.linea,reference:i.referenciaCompra||null,localUnitARS:Number(i.costoUnitario)||0,referenceDate:pv.actualizado||'',sourceListId:i.sourceListId||'',saleLabel:i.saleLabel||'',expenseExcluded:!!i.expenseExcluded,needed:Number(i.cantidadNecesaria)||0,existing:Number(i.usarExistente)||0,sourceQty:Number(i.cantidadComprar)||0,productKey:String(i.productoKey||i.codigo),providerKey:i.proveedorKey||'',baselinePart:baselinePart,key:[i.productoKey||i.codigo,i.linea,i.proveedorKey||i.proveedor].join('|'),code:i.codigo,description:i.descripcion,provider:i.proveedor,qty:Number(i.cantidadComprar),include:py,usd:String(pv.monedaOriginal||'').toUpperCase()==='USD'?Number(pv.precioOriginal)||'':'',weight:1};
    });
    if(!window.SVPurchasePDF){try{if(window.SVSessionAssets)await window.SVSessionAssets.load('purchasePDF');else await new Promise(function(resolve,reject){var script=document.createElement('script');script.src='./js/modules/purchase-pdf-import.js?v=3.23.9';script.onload=resolve;script.onerror=reject;document.head.appendChild(script);});}catch(e){if(window.notify)window.notify('No se pudo cargar la importación PDF. Reintentá.');return;}}
    if(!simulatorCurrent())return;
    var savedSimulator=gatheredView?.simulator||draftCapture.draft?.simulator||list.simuladorParaguay;
    var usedProducts=new Set(Object.values(window.prodData||{}).filter(function(p){return !isLabor(p);}));
    [rows,savedSimulator?.rows||[],savedSimulator?.extras||[]].forEach(function(group){
      group.forEach(function(row){
        var product=window.prodData?.[row.productKey]||window.obtenerProductoPorCodigoVenta?.(row.code,{productoKey:row.productKey});
        if(product&&!isLabor(product))usedProducts.add(product);
      });
    });
    (useLegacyPlanner?window.SVParaguayPlanner:window.SVExteriorPreparation).open({direct:true,documentId:list.fbKey,gatherSources:window.SVPurchaseGatherSourceClient?.available()===true?function(onSaved){return openGatherSources(list.fbKey,onSaved);}:null,readOnly:window.currentRole!=='admin',localSavings:purchaseLocalSavings,previousExpenses:window.SVExteriorPreparation?.previousExpenses?.(list,state.lists),rates:materialRates,openOrders:function(){window.showPage('ordenes');showOrdersTab('orders');},customer:balancePurchaseTitle(list),available:function(row){return Number((state.inventory[row.productKey||row.code]||{}).general)||0;},providers:(window.proveedoresData||[]).filter(function(p){return p.activo!==false;}).map(function(p){return {proveedorKey:String(p.fbKey||p.id||''),nombre:p.nombre,web:p.web||p.url||p.portal||p.sitio||'',activo:p.activo,exterior:typeof window.origenProveedorProducto==='function'?!!window.origenProveedorProducto(p).exterior:/paraguay|flytec|nissei/i.test(p.nombre||'')};}),saleId:list.ventaId||list.numero,stockOnly:list.origen==='stock_paraguay',rows:rows,saved:savedSimulator,gatherReview:gatheredView?.message,closedLabel:draftCapture.draft?.status==='discarded'?'Preparación descartada · venta y stock conservados':draftCapture.draft?.status==='committed'?'Compra cerrada · valores registrados':materialListLocked(list)||list.simuladorParaguay?.exteriorAppliedAt!=null?'Histórico de compra · valores conservados':'Lista para preparar · vista previa sin aplicar',closed:materialListLocked(list)||!!list.compraConfirmacion||list.simuladorParaguay?.exteriorAppliedAt!=null||['discarded','committed'].includes(draftCapture.draft?.status),isClosed:function(){return materialListLocked(state.lists.find(function(x){return x.fbKey===list.fbKey;})||list);},
      catalog:Array.from(usedProducts).map(catalogProduct),
      readCatalogProduct:async function(key){
        if(!/^[A-Za-z0-9_-]{1,128}$/.test(key)||!simulatorCurrent())throw Error('La preparación cambió.');
        var captured=captureReadContext(),controller=new AbortController(),timer=setTimeout(function(){controller.abort();},10000);
        try{
          var reader=window.SVProductPickerFirebaseREST.create({databaseURL:window.fbApp.options.databaseURL,getUser:function(){return window.fbAuth?.currentUser;}});
          var reply=await reader.get('sisventas/productos/'+key,{signal:controller.signal});
          if(!sameReadContext(captured)||!simulatorCurrent())throw Error('La sesión o la preparación cambió.');
          var product=reply.value;
          if(!product||typeof product!=='object'||Array.isArray(product)||product.fbKey&&product.fbKey!==key||isLabor(product)||!window.productoEstaActivo?.(product))throw Error('El producto ya no está disponible para comprar.');
          return catalogProduct(Object.assign({},product,{fbKey:key}));
        }finally{clearTimeout(timer);controller.abort();}
      },
      discardDraft:function(){
        if(!simulatorCurrent()||(list._svReadRevision??0)!==(reviewSourceRevision??0))throw Error('La preparación cambió. Volvé a abrirla antes de descartarla.');
        return runExteriorDirect('discardDraft',list,undefined,reviewDraftRevision,undefined,reviewSourceRevision??0);
      },
      reviewClose:function(snapshot){var model=window.SVPurchaseExteriorClosePlan;if(typeof model?.countBusinessRecords!=='function')throw Error('Falta revisar el alcance del cierre.');return model.countBusinessRecords({listKey:list.fbKey,list,simulator:snapshot});},
      closeExteriorPurchase:function(snapshot){if(!simulatorCurrent())throw Error('La preparación cambió. Volvé a abrirla.');return runExteriorDirect('closeExteriorPurchase',list,snapshot,reviewDraftRevision,undefined,reviewSourceRevision);},
      recoveryState:function(){var api=window.SVPurchaseExteriorDirect;if(typeof api?.hasPending!=='function'||typeof api?.resolvePending!=='function')return{pending:false,unavailable:true};try{return{pending:api.hasPending()};}catch(error){return{pending:false,unavailable:true};}},
      resolvePending:async function(){var result=await resolveExteriorPending(list);if(result.committed){reviewDraftRevision=result.draftRevision;}return result;},
      thumbnail:function(row){if(row.destination==='stock')return productThumbnail({productoKey:row.productKey,codigo:row.code});var item=(list.items||[]).find(function(i){return [i.productoKey||i.codigo,i.linea,i.proveedorKey||i.proveedor].join('|')===row.key;});return productThumbnail(item||{productoKey:row.productKey,codigo:row.code});},
      documents:Object.assign({},list.comprobantesCompra||{},draftCapture.draft?.documents||{}),
      sources:list.sources||[],joint:list.origen==='conjunta',
      initial:{revenue:list.origen==='conjunta'?list.sources.reduce(function(a,x){return a+x.revenue;},0):list.origen==='stock_paraguay'?0:typeof window._rentIngresoNetoVenta==='function'?window._rentIngresoNetoVenta(sale):'',baseline:draftCapture.draft?.simulator?.parameters?.baseline??list.simuladorParaguay?.parameters?.baseline??(list.origen==='conjunta'?list.sources.reduce(function(a,x){return a+x.baseline;},0):list.origen==='stock_paraguay'?0:typeof window._rentCostoVenta==='function'?window._rentCostoVenta(sale):'')},
      saveDraft:async function(data){if(!simulatorCurrent())throw Error('La preparación cambió. Volvé a abrirla.');var persisted=await saveExteriorPreparationDraft(list,data,reviewDraftRevision,gatheredView?.expectedSourceRevision);if(!simulatorCurrent())throw Error('La preparación cambió. Volvé a abrirla.');reviewDraftRevision=exteriorDraftView(list).revision;return persisted;}
    });
  };

  function materialChanged(index) {
    var list = state.activeList;
    var row = document.querySelector('#oc-material-list-modal-body tr[data-index="' + index + '"]');
    if (!list || !row || !list.items[index]) return;
    var item = list.items[index];
    var previousProviderKey = String(item.proveedorKey || '');
    item.incluir = !!row.querySelector('.oc-li-include').checked;
    item.usarExistente = Math.max(0, Math.min(parseFloat(item.cantidadNecesaria) || 0, parseFloat(row.querySelector('.oc-li-existing').value) || 0));
    item.cantidadComprar = item.incluir ? Math.max(0, (parseFloat(item.cantidadNecesaria) || 0) - item.usarExistente) : 0;
    var select = row.querySelector('.oc-li-provider');
    var option = select && select.options[select.selectedIndex];
    item.proveedorKey = select ? select.value : '';
    item.proveedor = option ? option.dataset.name || option.textContent : '';
    item.costoUnitario = option ? parseFloat(option.dataset.cost) || 0 : 0;
    if (item.proveedorKey !== previousProviderKey || !Object.hasOwn(item, 'proveedorUrl')) {
      item.proveedorUrl = option ? safeProviderUrl(option.dataset.url) : '';
    }
    row.querySelector('.oc-li-buy').textContent = item.cantidadComprar;
    row.querySelector('.oc-li-cost').textContent = money(item.cantidadComprar * item.costoUnitario);row.querySelector('.oc-li-usd').textContent=materialEquivalent(item.cantidadComprar*item.costoUnitario,'USD');row.querySelector('.oc-li-usdt').textContent=materialEquivalent(item.cantidadComprar*item.costoUnitario,'USDT');
    var linkBox = row.querySelector('.oc-li-provider-link');
    if (linkBox) linkBox.innerHTML = item.proveedorUrl ? '<a href="' + attr(item.proveedorUrl) + '" target="_blank" rel="noopener" style="font-size:11px;color:var(--blue)"><i class="ti ti-external-link"></i> Abrir link de compra</a>' : '<span style="font-size:11px;color:var(--text3)">Proveedor sin link cargado</span>';
    updateMaterialSummary();
    if (state.groupMaterialsByProvider && previousProviderKey !== String(item.proveedorKey || '')) renderMaterialListBody();
  }

  function updateMaterialSummary() {
    var el = document.getElementById('oc-material-summary');
    var list = state.activeList;
    if (!el || !list) return;
    var purchase = (list.items || []).filter(function (i) { return isPurchasableMaterialItem(i) && i.incluir && i.cantidadComprar > 0; }).concat(extraMaterialItems(list));
    var groups = {};
    var missing = 0;
    purchase.forEach(function (i) {
      if (!i.proveedor) missing++;
      var key = i.proveedor || 'Sin proveedor';
      groups[key] = (groups[key] || 0) + i.cantidadComprar * i.costoUnitario;
    });
    var total = Object.values(groups).reduce(function (sum, value) { return sum + value; }, 0);
    el.innerHTML = '<div class="card" style="margin:0;background:var(--bg3)"><strong>' + purchase.length + ' materiales a comprar</strong> · ' + Object.keys(groups).length + ' proveedores · estimado ' + money(total) + (missing ? '<div style="color:var(--red);margin-top:5px">Falta elegir proveedor en ' + missing + ' material(es).</div>' : '') + '</div>';
  }

  function toggleProviderGrouping() {
    state.groupMaterialsByProvider = !state.groupMaterialsByProvider;
    renderMaterialListBody();
  }

  function applyRecommendedProvidersToCurrentList() {
    var list = state.activeList;
    if (!list || materialListLocked(list)) return Promise.resolve(null);
    var result = applyRecommendedProviders(list);
    renderMaterialListBody();
    if (!result.reviewed) {
      if (typeof window.notify === 'function') window.notify('No hay materiales para revisar');
      return Promise.resolve(result);
    }
    if (!result.applied) {
      if (typeof window.notify === 'function') window.notify('Ningún material tiene un proveedor recomendado disponible');
      return Promise.resolve(result);
    }
    var button = document.getElementById('oc-apply-recommended-btn');
    if (button) {
      button.disabled = true;
      button.innerHTML = '<i class="ti ti-loader-2 spin"></i> Guardando recomendados...';
    }
    return saveCurrentList(true).then(function () {
      var message = 'Proveedor recomendado aplicado y guardado en ' + result.applied + ' material' + (result.applied === 1 ? '' : 'es');
      if (result.changed) message += ' · ' + result.changed + ' cambiaron de proveedor';
      if (result.unavailable) message += ' · ' + result.unavailable + ' sin recomendación';
      if (typeof window.notify === 'function') window.notify(message);
      renderMaterialListBody();
      return result;
    }).catch(function (error) {
      renderMaterialListBody();
      if (typeof window.notify === 'function') window.notify('Se aplicaron los recomendados, pero no se pudieron guardar: ' + error.message);
      throw error;
    });
  }

  function buildMaterialExportRows(list) {
    var rows = [['Orden venta', 'Comprar', 'Código', 'Material', 'Necesario', 'Ya tenemos', 'A comprar', 'Proveedor seleccionado', 'Costo unitario', 'Costo estimado', 'Link de compra']];
    var groupRows = [];
    var lastProvider = '';
    materialRowsForDisplay(list).forEach(function (display) {
      var item = display.item;
      var provider = item.proveedor || 'Sin proveedor';
      if (state.groupMaterialsByProvider && provider !== lastProvider) {
        lastProvider = provider;
        rows.push(['Proveedor: ' + provider, '', '', '', '', '', '', '', '', '', '']);
        groupRows.push(rows.length);
      }
      var buy = parseFloat(item.cantidadComprar) || 0;
      var unitCost = parseFloat(item.costoUnitario) || 0;
      rows.push([
        parseFloat(item.linea) >= 0 ? parseFloat(item.linea) + 1 : '', item.incluir ? 'Sí' : 'No', item.codigo || '', item.descripcion || '',
        parseFloat(item.cantidadNecesaria) || 0, parseFloat(item.usarExistente) || 0, buy, provider, unitCost,
        Math.round(buy * unitCost * 100) / 100, providerUrlForItem(item)
      ]);
    });
    var extras = extraMaterialItems(list);
    if (extras.length) {
      rows.push(['Extras · stock general', '', '', '', '', '', '', '', '', '', '']);
      groupRows.push(rows.length);
      extras.forEach(function(item) {
        rows.push(['Extra', 'Sí', item.codigo, item.descripcion, item.cantidadNecesaria, 0, item.cantidadComprar, item.proveedor,
          item.costoUnitario, Math.round(item.cantidadComprar * item.costoUnitario * 100) / 100, providerUrlForItem(item)]);
      });
    }
    return { rows: rows, groupRows: groupRows };
  }

  function formatOrderQuantity(value) {
    var quantity = parseFloat(value) || 0;
    return Number.isInteger(quantity) ? String(quantity) : String(quantity).replace('.', ',');
  }

  function buildWhatsAppOrderText(list, providerFilter) {
    var filterKey = String(providerFilter || '').trim().toLowerCase();
    var items = ((list && list.items) || []).concat(extraMaterialItems(list)).filter(function (item) {
      return isPurchasableMaterialItem(item) && item.incluir && (parseFloat(item.cantidadComprar) || 0) > 0 && (!filterKey || providerGroupKey(item) === filterKey);
    });
    if (!items.length) throw new Error('No hay materiales seleccionados para copiar');
    var missingProvider = items.find(function (item) { return !String(item.proveedor || '').trim(); });
    if (missingProvider) throw new Error('Elegí un proveedor para todos los materiales antes de copiar el pedido');
    var missingUrl = items.find(function (item) { return !providerUrlForItem(item); });
    if (missingUrl) throw new Error('Falta el link de compra de ' + (missingUrl.codigo || missingUrl.descripcion || 'un material'));
    var groups = [];
    var groupByProvider = {};
    items.forEach(function (item) {
      var provider = String(item.proveedor || '').trim();
      var key = providerGroupKey(item);
      if (!groupByProvider[key]) {
        groupByProvider[key] = { provider: provider, items: [] };
        groups.push(groupByProvider[key]);
      }
      groupByProvider[key].items.push(item);
    });
    return groups.map(function (group) {
      var productText = function (item) {
        return '*' + formatOrderQuantity(item.cantidadComprar) + ' x ' + String(item.codigo || '').trim() + '*\n' +
          String(item.descripcion || '').trim() + '\n' + providerUrlForItem(item);
      };
      var products = group.items.filter(function(item) { return !item.esExtra; }).map(productText).join('\n\n');
      var extras = group.items.filter(function(item) { return item.esExtra; });
      if (extras.length) products += (products ? '\n\n' : '') + '*Extras · stock general*\n\n' + extras.map(productText).join('\n\n');
      return '*PEDIDO – ' + group.provider.toLocaleUpperCase('es') + '*\n\n' + products;
    }).join('\n\n\n');
  }

  function writeClipboardText(text) {
    if (window.navigator && window.navigator.clipboard && typeof window.navigator.clipboard.writeText === 'function') {
      return window.navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      var textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        if (!document.execCommand('copy')) throw new Error('El navegador no permitió copiar');
        resolve();
      } catch (error) {
        reject(error);
      } finally {
        textarea.remove();
      }
    });
  }

  function copyWhatsAppOrder(providerFilter) {
    try {
      var text = buildWhatsAppOrderText(state.activeList, providerFilter);
      return writeClipboardText(text).then(function () {
        if (typeof window.notify === 'function') window.notify('Pedido para WhatsApp copiado');
        return text;
      }).catch(function (error) {
        if (typeof window.notify === 'function') window.notify('No se pudo copiar el pedido: ' + (error.message || error));
        return '';
      });
    } catch (error) {
      if (typeof window.notify === 'function') window.notify(error.message || 'No se pudo preparar el pedido');
      return Promise.resolve('');
    }
  }

  function copyWhatsAppOrderForItem(index) {
    var item = state.activeList && state.activeList.items && state.activeList.items[index];
    if (!item || !item.proveedor) {
      if (typeof window.notify === 'function') window.notify('Elegí un proveedor antes de copiar el pedido');
      return Promise.resolve('');
    }
    return copyWhatsAppOrder(providerGroupKey(item));
  }

  function exportMaterialListExcel() {
    var list = state.activeList;
    if (!list) return;
    materialRowsForDisplay(list).forEach(function (display) { materialChanged(display.index); });
    var loader = window.cargarSheetJS;
    if (typeof loader !== 'function') {
      if (typeof window.notify === 'function') window.notify('No se pudo iniciar la exportación a Excel');
      return;
    }
    loader(function () {
      try {
        var exportData = buildMaterialExportRows(list);
        var rows = exportData.rows;
        var workbook = window.XLSX.utils.book_new();
        var sheet = window.XLSX.utils.aoa_to_sheet(rows);
        sheet['!cols'] = [{wch:12},{wch:10},{wch:15},{wch:48},{wch:12},{wch:14},{wch:12},{wch:28},{wch:16},{wch:17},{wch:55}];
        if (exportData.groupRows.length) {
          sheet['!merges'] = exportData.groupRows.map(function (rowNumber) {
            return { s: { r: rowNumber - 1, c: 0 }, e: { r: rowNumber - 1, c: 10 } };
          });
        }
        for (var rowIndex = 2; rowIndex <= rows.length; rowIndex++) {
          ['I', 'J'].forEach(function (column) { if (sheet[column + rowIndex]) sheet[column + rowIndex].z = '$ #,##0.00'; });
          var linkCell = sheet['K' + rowIndex];
          if (linkCell && safeProviderUrl(linkCell.v)) linkCell.l = { Target: linkCell.v, Tooltip: 'Abrir producto en el proveedor seleccionado' };
        }
        sheet['!autofilter'] = { ref: 'A1:K' + rows.length };
        window.XLSX.utils.book_append_sheet(workbook, sheet, 'Lista de compras');
        var filename = String(list.numero || list.ventaId || 'lista-compras').replace(/[^a-zA-Z0-9_-]+/g, '-') + '.xlsx';
        window.XLSX.writeFile(workbook, filename);
        if (typeof window.notify === 'function') window.notify('Lista exportada a Excel');
      } catch (error) {
        if (typeof window.notify === 'function') window.notify('No se pudo exportar: ' + error.message);
      }
    }, function () {
      if (typeof window.notify === 'function') window.notify('No se pudo cargar el exportador de Excel');
    });
  }

  async function saveCurrentList(silent){
    var list=state.activeList;if(!list?.fbKey)throw Error('Lista no disponible.');materialRowsForDisplay(list).forEach(display=>materialChanged(display.index));
    var decisions=(list.items||[]).map((row,index)=>({row,index})).filter(x=>x.row.esManoDeObra!==true).map(x=>({index:x.index,include:!!x.row.incluir,existing:Number(x.row.usarExistente||0),providerKey:x.row.proveedorKey||'',unitCost:Number(x.row.costoUnitario)}));
    await commercialRun('save-materials',{listKey:list.fbKey,decisions},PATH_LISTS+'/'+list.fbKey);var fresh=await detail(PATH_LISTS,list.fbKey);Object.assign(list,fresh);
    if(!silent&&state.activeList===list){
      renderMaterialListBody();
      applyCommercialPending();
      window.notify('Decisiones de compra guardadas.');
    }
    return list;
  }

  function nextOrderNumber(offset) {
    var max = state.orders.reduce(function (value, order) {
      var match = String(order.numero || '').match(/(\d+)$/);
      return Math.max(value, match ? parseInt(match[1], 10) : 0);
    }, 0);
    return 'OC-' + String(max + 1 + (offset || 0)).padStart(4, '0');
  }

  function buildPlannedOrders(list,sim) {
    if(list.origen==='conjunta'){
      var combined=[],active=(sim.rows||[]).filter(function(r){return r.include&&Number(r.qty)>0;});
      (list.sources||[]).forEach(function(source){var rows=(sim.rows||[]).filter(function(r){return r.sourceListId===source.listId;}),result=Object.assign({},sim.result);['remoteAllocation','onsiteAllocation'].forEach(function(k){result[k]=rows.filter(function(r){return r.include&&Number(r.qty)>0;}).map(function(r){return Number((sim.result[k]||[])[active.indexOf(r)])||0;});});
        var child=Object.assign({},source,{fbKey:list.fbKey+'_'+safeKey(source.listId),numero:list.numero,items:(list.items||[]).filter(function(i){return i.sourceListId===source.listId;})});
        if(rows.some(function(r){return Number(r.qty)>0||Number(r.existing)>0;}))combined=combined.concat(buildPlannedOrders(child,Object.assign({},sim,{rows:rows,result:result,extras:[]})).map(function(order){order.listaMaterialesId=list.fbKey;order.listaOrigenId=source.listId;return order;}));
      });
      if((sim.extras||[]).length)combined=combined.concat(buildPlannedOrders({fbKey:list.fbKey,numero:list.numero,items:[]},Object.assign({},sim,{rows:[]})));
      if(!combined.length&&!(sim.version>=6&&(sim.rows||[]).some(function(r){return Number(r.existing)>0;})))throw Error('No hay productos pendientes de compra.');return combined;
    }
    if(!sim||!sim.chosen||!sim.complete)throw new Error('Guardá una simulación completa y elegí envío o viaje antes de confirmar.');
    var p=sim.parameters||{},r=sim.result||{},selected=(sim.rows||[]).filter(function(x){return x.include&&Number(x.qty)>0;}),groups={};
    function add(row,destination,unit){if(!(Number(row.qty)>0)||!(unit>0)||!row.providerKey)throw new Error('Faltan proveedor registrado, cantidad o precio: '+row.code);var key=safeKey(row.providerKey)+'_'+destination;if(!groups[key])groups[key]={provider:row.provider,providerKey:row.providerKey,destination:destination,items:[]};groups[key].items.push({productoKey:row.productKey||'',codigo:row.code,descripcion:row.description,unidad:'Unidad',cantidadOrdenada:Number(row.qty),cantidadRecibida:0,costoUnitario:unit,costoUnitarioPresupuestado:unit,precioOrigenUSD:Number(row.usd),destino:destination,sourceLine:destination==='venta'?(row.sourceLine??String(row.key||'').split('|')[1]??null):null,sourceSaleQty:destination==='venta'?Number(row.needed??(Number(row.qty)+Number(row.existing||0))):null,sourceOriginalUnit:destination==='venta'&&row.baselineUnit!=null?Number(row.baselineUnit):null,subtotal:Number(row.qty)*unit});}
    selected.forEach(function(row,i){var item=(list.items||[]).find(function(x){return [x.productoKey||x.codigo,x.linea,x.proveedorKey||x.proveedor].join('|')===row.key;});if(!item||Number(row.qty)+Number(row.existing||0)>Number(item.cantidadNecesaria)||!item.incluir)throw new Error('La selección cambió. Reabrí y guardá la simulación antes de confirmar.');var alloc=(sim.chosen==='remote'?r.remoteAllocation:r.onsiteAllocation)||[];add(Object.assign({},row,{productKey:item.productoKey,providerKey:row.providerKey||item.proveedorKey}), 'venta',Number(row.usd)*Number(p.usd)+(Number(alloc[i])||0)/Number(row.qty));});
    (sim.rows||[]).filter(function(row){return !row.include&&Number(row.qty)>0;}).forEach(function(row){var item=(list.items||[]).find(function(x){return [x.productoKey||x.codigo,x.linea,x.proveedorKey||x.proveedor].join('|')===row.key;});if(!item||Number(row.qty)+Number(row.existing||0)>Number(item.cantidadNecesaria))throw new Error('Las cantidades de la venta cambiaron. Reabrí la compra.');add(Object.assign({},row,{productKey:item.productoKey,providerKey:row.providerKey||item.proveedorKey}),'venta',row.providerOverride?Number(row.localUnitARS):Number(row.baselineUnit));});
    var extras=sim.extras||[],goods=extras.reduce(function(a,x){return a+Number(x.qty)*Number(x.usd);},0),extraCost=Number(p.extraLogisticsUSD||0)*Number(p.usd);
    extras.forEach(function(row){add(row,'stock',(sim.version>=6?Number(row.unitCostARS):Number(row.usd)*Number(sim.chosen==='remote'?p.usdt:p.usd))+(goods?extraCost*Number(row.usd)/goods:0));});
    if(!Object.keys(groups).length&&!(sim.version>=6&&(sim.rows||[]).some(function(r){return Number(r.existing)>0;})))throw new Error('No hay productos pendientes de compra.');
    return Object.keys(groups).sort().map(function(key,index){var g=groups[key],total=g.items.reduce(function(a,x){return a+x.subtotal;},0);return {fbKey:'plan_'+safeKey(list.fbKey)+'_'+key,generacionPendiente:true,numero:'OC-'+safeKey(list.numero||list.fbKey)+'-'+(index+1),origen:g.destination==='stock'?'extra_stock':'venta',listaMaterialesId:list.fbKey,ventaId:g.destination==='venta'?list.ventaId||'':'',ventaFbKey:g.destination==='venta'?list.ventaFbKey||'':'',cliente:g.destination==='venta'?list.cliente||'':'',compraVentaReferencia:list.ventaId||'',proveedor:g.provider,proveedorKey:g.providerKey,fecha:today(),estado:'borrador',items:g.items,total:total,monto:total,moneda:'ARS',recepciones:[],ts:Date.now(),usuario:window.currentUser||'Sistema'};});
  }

  async function confirmPlannedPurchase(list,sim,options){
    if(!window.permisoModulo?.('balancecompra')||!window.permisoModulo?.('ordenes'))throw Error('No tenés permiso para confirmar compras.');
    if(!options?.authorized&&!await window.svConfirm('¿Confirmar la compra? Se conservarán los precios y el stock ingresará al registrar la recepción.'))return false;
    await commercialBusy('confirmationBusy','[data-confirm]',()=>commercialRun('confirm',{listKey:list.fbKey},PATH_LISTS+'/'+list.fbKey));Object.assign(list,await detail(PATH_LISTS,list.fbKey));window.notify('Compra confirmada. El disponible aumenta al recibir los productos.');renderBalanceCompra();return true;
  }

  async function reconcilePlannedPurchase(list){
    await commercialBusy('closePurchaseBusy','[data-reconcile]',()=>commercialRun('close-purchase',{listKey:list.fbKey},PATH_LISTS+'/'+list.fbKey));Object.assign(list,await detail(PATH_LISTS,list.fbKey));renderBalanceCompra();return 'Compra cerrada: recepción terminada y valores conservados.';
  }

  async function generateOrdersFromList(){
    var list=state.activeList,context=captureReadContext(),visit=state.materialVisit,owner=document.getElementById('oc-material-list-modal');
    if(!list||state.confirmationBusy||state.preparingConfirmation)return;
    function current(){
      var modal=document.getElementById('oc-material-list-modal');
      return state.activeList===list&&state.materialVisit===visit&&owner===modal&&sameReadContext(context)&&
        modal&&modal.style.display!=='none'&&window.permisoModulo?.('balancecompra')&&window.permisoModulo?.('ordenes');
    }
    if(!current())return;
    state.preparingConfirmation=true;
    try{
      if(!await window.svConfirm('¿Confirmar la compra? Se conservarán los precios y el stock ingresará al recibir.')||!current())return;
      if(!list.simuladorParaguay)await saveCurrentList(true);
      if(!current())return;
      await confirmPlannedPurchase(list,list.simuladorParaguay,{authorized:true});
      if(current()){
        renderMaterialListBody();
        applyCommercialPending();
      }
    }catch(error){if(current())window.notify(error.message);}
    finally{state.preparingConfirmation=false;}
  }

  function statusBadge(status,annulled) {
    var map = {
      borrador: ['b-blue', 'Borrador'], enviada: ['b-amber', 'Enviada'], recepcion_parcial: ['b-amber', 'Recepción parcial'],
      recibida: ['b-green', 'Recibida'], cancelada: ['b-red', 'Cancelada'], preparacion: ['b-blue', 'Preparación'], ordenada: ['b-amber', 'Ordenada'], reservada: ['b-green', 'Reservada sin compra'], cerrada: ['b-green', 'Cerrada']
    };
    var data = annulled ? ['b-red','Anulada'] : map[status] || ['b-blue', status || '—'];
    return '<span class="badge ' + data[0] + '">' + esc(data[1]) + '</span>';
  }

  function purchasePageVisible(id) {
    var page = document.getElementById('page-' + id);
    return !!(page && page.classList && page.classList.contains('active'));
  }

  function renderPageShell() {
    if (!purchasePageVisible('ordenes')) return;
    var page = document.getElementById('page-ordenes');
    if (!page) return;if(page.dataset.purchaseV2 === '1'){applyPurchaseActionVisibility();return;}
    page.dataset.purchaseV2 = '1';
    page.innerHTML =
      '<div class="metrics" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,190px),1fr));margin-bottom:12px"><button type="button" class="metric" data-order-metric="month" onclick="ocVerTarjetaCompra(\'month\')" style="text-align:left;color:inherit;cursor:pointer;min-width:0;font:inherit"><div class="m-label">Compras del mes</div><div class="m-value" id="oc2-total">$0</div><div class="m-sub">importe de órdenes no canceladas</div></button><button type="button" class="metric" data-order-metric="enCompra" onclick="ocVerTarjetaCompra(\'enCompra\')" style="text-align:left;color:inherit;cursor:pointer;min-width:0;font:inherit"><div class="m-label">En compra</div><div class="m-value" id="oc2-buy" style="color:var(--amber)">0</div><div class="m-sub">unidades pendientes</div></button><button type="button" class="metric" data-order-metric="general" onclick="ocVerTarjetaCompra(\'general\')" style="text-align:left;color:inherit;cursor:pointer;min-width:0;font:inherit"><div class="m-label">Stock general operativo</div><div class="m-value" id="oc2-general" style="color:var(--green)">0</div><div class="m-sub">controlado desde ahora</div></button></div>' +
      '<div class="card"><div class="card-head"><div style="display:flex;gap:7px"><button class="btn btn-sm oc2-tab active" data-tab="orders" onclick="ocShowTab(\'orders\')"><i class="ti ti-shopping-cart"></i> Órdenes por proveedor</button><button class="btn btn-sm oc2-tab" data-tab="lists" onclick="ocShowTab(\'lists\')"><i class="ti ti-list-check"></i> Listas de materiales</button></div><div style="display:flex;gap:7px;flex-wrap:wrap"><select id="oc2-filter" class="search-input btn-sm" onchange="renderOrdenesFiltradas()"><option value="">Todos los estados</option><option value="borrador">Borrador</option><option value="enviada">Enviada</option><option value="recepcion_parcial">Recepción parcial</option><option value="recibida">Recibida</option><option value="cancelada">Cancelada</option></select><button class="btn btn-sm" onclick="iniciarRecorridoNovedad(\'compras\')" title="Conocer el circuito de compras"><i class="ti ti-route"></i> Recorrido</button><button class="btn btn-sm btn-primary" data-tour="orden-manual" data-purchase-kind="manual-order" onclick="abrirNuevaOrden()"><i class="ti ti-plus"></i> Orden manual</button></div></div><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:0 16px 12px" id="oc2-product-searchbar"><input class="search-input" id="oc2-product-search" type="search" aria-label="Buscar proveedor, producto o número de orden" placeholder="Buscar proveedor, producto o N° de orden…" oninput="renderOrdenesFiltradas()" style="flex:1;min-width:0;width:100%"></div><div id="oc2-orders"></div><div id="oc2-lists" style="display:none"></div></div>';
    applyPurchaseActionVisibility();
  }

  function purchasePage(rows, scope, signature) {
    var entry = state.pages[scope];
    if (!entry || entry.signature !== signature) entry = state.pages[scope] = {index:0,signature:signature};
    entry.index = Math.min(Math.max(0,entry.index),Math.max(0,Math.ceil(rows.length / 50)-1));
    var offset = entry.index * 50;
    return {rows:rows.slice(offset,offset+50),html:rows.length ? '<nav aria-label="Páginas de '+scope+'" style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;padding:12px 16px"><span role="status">'+(offset+1)+'–'+Math.min(offset+50,rows.length)+' de '+rows.length+'</span>'+(rows.length>50?'<div style="display:flex;gap:8px"><button type="button" class="btn btn-sm" onclick="ocPaginaCompras(\''+scope+'\',-1)" '+(entry.index===0?'disabled':'')+'>Anterior</button><button type="button" class="btn btn-sm" onclick="ocPaginaCompras(\''+scope+'\',1)" '+(offset+50>=rows.length?'disabled':'')+'>Siguiente</button></div>':'')+'</nav>':''};
  }
  function changePurchasePage(scope, delta) {
    if (!state.pages[scope] || !purchasePageVisible('ordenes')) return;
    state.pages[scope].index += delta === 1 ? 1 : -1;
    if (scope === 'listas') renderLists();else renderOrders();
  }

  var purchaseScreenLoaders=new Map();
  function clearPurchaseScreenLoaders(){for(var entry of purchaseScreenLoaders.values())window.SVScreenLoading?.setPending?.(entry.host,entry.name,entry.owner,false);purchaseScreenLoaders.clear();}
  function readStatus(domain){
    var pageName=purchasePageVisible('balancecompra')?'balancecompra':purchasePageVisible('ordenes')?'ordenes':null,screen=false;
    var error=state.errors[domain],pending=!!state.started&&!state.loaded[domain]&&!error;
    if(pageName){var host=document.getElementById('page-'+pageName),owner=state.readContext||state,entry=purchaseScreenLoaders.get(pageName);if(entry&&entry.owner!==owner){window.SVScreenLoading?.setPending?.(entry.host,entry.name,entry.owner,false);purchaseScreenLoaders.delete(pageName);entry=null;}if(host&&window.SVScreenLoading?.setPending){entry=entry||{host,name:pageName,owner,pending:new Set()};pending?entry.pending.add(domain):entry.pending.delete(domain);purchaseScreenLoaders.set(pageName,entry);screen=window.SVScreenLoading.setPending(host,pageName,owner,entry.pending.size>0)===true;}}
    if(!state.started||state.loaded[domain])return '';
    if(pending&&screen)return '<span hidden data-purchase-screen-loading></span>';
    return '<div role="'+(error?'alert':'status')+'" aria-busy="'+(!error)+'" style="display:flex;align-items:center;justify-content:center;gap:8px;padding:24px;color:var(--text3)">'+(error?'No se pudo cargar la información. <button class="btn btn-sm" onclick="SisVentasCompras.retry()">Reintentar</button>':'<i class="ti ti-loader-2" aria-hidden="true" style="animation:spin 1s linear infinite"></i>Cargando compras…')+'</div>';
  }
  function refreshInventoryView() {
    if (!state.started) return;
    if (!sameReadContext(state.readContext) || !canReadPurchases()) {retireExpiredRead();return;}
    if (document.hidden) {state.inventoryDeferred=true;return;}
    state.inventoryDeferred=false;
    if (!purchasePageVisible('ordenes')) return;
    renderMetrics();
    if (state.activeTab === 'orders' && ['general','enCompra'].includes(state.metricView)) renderOrders(true);
  }
  function renderOrders(inventoryUpdate) {
    if (document.hidden && ['general','enCompra'].includes(state.metricView)) {state.inventoryDeferred=true;return;}
    if (!purchasePageVisible('ordenes') || state.activeTab !== 'orders') return;
    renderPageShell();
    var target = document.getElementById('oc2-orders');
    if (!target) return;
    var waiting=readStatus('ordenes')||((state.metricView&&state.metricView!=='month')?readStatus('inventario_operativo'):'');if(waiting){if(state.pages.inventario)delete state.pages.inventario.visible;target.innerHTML=waiting;return;}
    var filter = (document.getElementById('oc2-filter') || {}).value || '';
    var input = document.getElementById('oc2-product-search');
    var inventoryView = state.metricView && state.metricView !== 'month';
    var statusControl = document.getElementById('oc2-filter');
    if (statusControl) statusControl.disabled = !!inventoryView;
    if (input) {input.placeholder = inventoryView ? 'Buscar producto en inventario…' : 'Buscar proveedor, producto o N° de orden…';input.ariaLabel = inventoryView ? 'Buscar producto en inventario' : 'Buscar proveedor, producto o número de orden';}
    syncMetricButtons();
    var query = input ? String(input.value || '').trim() : state.orderProductQuery;
    state.orderProductQuery = query;
    var list = filter ? state.orders.filter(function (o) { return o.estado === filter; }) : state.orders;
    if (state.metricView && state.metricView !== 'month') {renderInventoryMetric(target,state.metricView,query,inventoryUpdate===true);return;}
    if(state.pages.inventario)delete state.pages.inventario.visible;
    if (state.metricView === 'month') list = list.filter(function(o){return o.estado !== 'cancelada' && String(o.fecha || '').slice(0,7) === today().slice(0,7);});
    if (query) {
      var byHeader = window.SVPurchaseOrderSearch?.matchesOrder ? list.filter(function(order){return window.SVPurchaseOrderSearch.matchesOrder(order,query);}) : [];
      if (!byHeader.length) { renderProductSearch(target,list,query); return; }
      list = byHeader;
    }
    var page = purchasePage(list,'órdenes',filter+'|'+state.metricView+'|'+query);
    target.innerHTML = metricBanner() + (query ? '<div role="status" style="padding:10px 14px">Búsqueda: «'+esc(query)+'» · '+list.length+' órdenes <button class="btn btn-sm" type="button" onclick="ocLimpiarBusquedaProducto()">Quitar búsqueda</button></div>' : '') + '<div class="table-wrap"><table id="oc2-orders-table" data-sv-column-key="ordenes-compra-principal" style="min-width:880px"><thead><tr><th>N°</th><th>Proveedor</th><th>Destino</th><th>Materiales</th><th class="tr">Total</th><th>Fecha</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>' +
      (list.length ? page.rows.map(function (o) {
        var qty = Array.isArray(o.items) ? o.items.reduce(function (s, i) { return s + (parseFloat(i.cantidadOrdenada || i.cantidad) || 0); }, 0) : (parseFloat(o.cantidad) || 0);
        var itemCount = (o.items && o.items.length) || 1;
        return '<tr onclick="ocAbrirOrden(\'' + attr(o.fbKey) + '\')" style="cursor:pointer"><td><strong>' + esc(o.numero || '—') + '</strong></td><td>' + esc(orderProviderSummary(o)) + '</td><td>' + (o.ventaId ? '<span class="badge b-blue">' + esc(o.ventaId) + '</span><div style="font-size:11px;color:var(--text3)">' + esc(o.cliente || '') + '</div>' : 'Stock general') + '</td><td>' + qty + ' un. · ' + itemCount + ' ' + (itemCount === 1 ? 'ítem' : 'ítems') + '</td><td class="tr"><strong>' + money(o.total || o.monto) + '</strong></td><td>' + fmtDate(o.fecha) + '</td><td>' + statusBadge(o.estado,o.anulada) + '</td><td><button type="button" class="btn btn-sm btn-icon" title="Ver detalle" aria-label="Ver detalle"><i class="ti ti-eye"></i><span class="sv-mobile-action-label">Ver detalle</span></button></td></tr>';
      }).join('') : '<tr><td colspan="8" style="text-align:center;padding:28px;color:var(--text3)">Todavía no hay órdenes en este estado</td></tr>') +
      '</tbody></table></div>' + page.html;
  }

  function renderProductSearch(target, orders, query) {
    if (!window.SVPurchaseOrderSearch) {target.innerHTML='<div style="padding:16px">Actualizá la página para buscar productos.</div>';return;}
    var rows=window.SVPurchaseOrderSearch.search(orders,query),orderKeys=new Set(rows.map(function(r){return r.order.fbKey || r.order.numero;}));
    var page=purchasePage(rows,'productos',query+'|'+String((document.getElementById('oc2-filter')||{}).value||'')+'|'+state.metricView);
    function amount(value,unit){return value == null ? '—' : Number(value).toLocaleString('es-AR',{maximumFractionDigits:6}) + ' ' + esc(unit);}
    target.innerHTML=metricBanner()+'<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 14px;margin:0 14px 12px;border:1px solid var(--amber);border-radius:8px;flex-wrap:wrap"><span>Producto: «'+esc(query)+'» · '+rows.length+' coincidencias en '+orderKeys.size+' órdenes</span><button class="btn btn-sm" type="button" onclick="ocLimpiarBusquedaProducto()">Quitar búsqueda</button></div>'+
      '<div class="table-wrap"><table id="oc2-product-history-table" data-sv-column-key="ordenes-compra-producto" style="min-width:1160px!important"><thead><tr><th>Orden</th><th>Producto</th><th>Proveedor</th><th class="tr">Pedida</th><th class="tr">Recibida</th><th>Fecha compra</th><th>Últ. recepción</th><th>Destino</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>'+
      (rows.length ? page.rows.map(function(r){var o=r.order;return '<tr data-order-key="'+attr(o.fbKey)+'" onclick="ocAbrirOrden(this.dataset.orderKey)" style="cursor:pointer"><td><strong>'+esc(o.numero||'—')+'</strong></td><td style="white-space:normal!important;overflow-wrap:anywhere;line-height:1.45"><strong>'+esc(r.code)+'</strong><div>'+esc(r.name)+'</div></td><td>'+esc(r.item.proveedorFinal || orderProviderSummary(o))+'</td><td class="tr">'+amount(r.ordered,r.unit)+'</td><td class="tr">'+amount(r.received,r.unit)+'</td><td>'+esc(fmtDate(r.orderedDate))+'</td><td>'+esc(fmtDate(r.receivedDate))+'</td><td>'+esc(o.ventaId || (o.ventaFbKey ? 'Compra vinculada a venta' : 'Stock general'))+'</td><td>'+statusBadge(o.estado,o.anulada)+'</td><td><button class="btn btn-sm btn-icon" type="button" aria-label="Ver detalle" title="Ver detalle"><i class="ti ti-eye"></i></button></td></tr>';}).join(''):'<tr><td colspan="10" style="text-align:center;padding:24px;color:var(--text3)">No hay productos que coincidan con esta búsqueda y estado.</td></tr>')+'</tbody></table></div>'+page.html;
  }

  function metricBanner() {
    var labels = {month:'Compras de ' + today().slice(0,7),enCompra:'Productos en compra',general:'Stock general operativo'};
    return state.metricView ? '<div role="status" style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin:0 16px 12px;padding:10px;border:1px solid var(--amber);border-radius:8px"><strong>' + labels[state.metricView] + '</strong><button class="btn btn-sm" type="button" onclick="ocQuitarFiltroTarjeta()">Ver todas las órdenes</button></div>' : '';
  }
  function renderInventoryMetric(target, field, query, updating) {
    var normalize = function(v){return String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();};
    var tokens = normalize(query).split(/\s+/).filter(Boolean);
    // Keep the first matching product for either alias without a catalog scan per row.
    var products = new Map();
    productList().forEach(function(p){
      [String(p.fbKey || p.codigo), String(p.codigo || '')].forEach(function(key){
        if (!products.has(key)) products.set(key,p);
      });
    });
    var rows = Object.entries(state.inventory || {}).map(function(entry) {
      var key = entry[0], inv = entry[1] || {}, product = products.get(key) || {};
      return {productKey:key,imagenUrl:inv.imagenUrl||product.imagenUrl||'',code:String(inv.codigo || product.codigo || key),name:String(inv.descripcion || product.nombre || product.descripcion || 'Producto sin descripción'),quantity:parseFloat(inv[field]) || 0,unit:String(inv.unidad || product.unidad || 'unidades')};
    }).filter(function(r){var text=normalize(r.code+' '+r.name);return r.quantity > 0 && tokens.every(function(t){return text.includes(t);});}).sort(function(a,b){return a.name.localeCompare(b.name,'es');});
    var page=purchasePage(rows,'inventario',field+'|'+query);
    var view=state.pages.inventario, visible=JSON.stringify([page.rows,page.html]);
    if (updating && view.visible===visible) return;
    var focused=updating && document.activeElement;
    var focusInside=focused && target.contains?.(focused);
    var focusKey=focusInside && focused.dataset?.inventoryKey;
    var action=focusInside && focused.getAttribute?.('onclick');
    target.innerHTML = metricBanner() + (field === 'general' && window.currentRole === 'admin' && !window._impersonacionOriginal ? '<div style="padding:0 16px 12px"><button class="btn btn-primary" type="button" onclick="ocAuditarInventario()">Auditar existencias</button></div>' : '') + '<div class="table-wrap"><table style="min-width:550px"><thead><tr><th>Código</th><th>Producto</th><th class="tr">Cantidad</th><th>Acciones</th></tr></thead><tbody>' +
      (rows.length ? page.rows.map(function(r){return '<tr><td>' + esc(r.code) + '</td><td style="white-space:normal"><div style="display:flex;align-items:center;gap:10px;min-width:0">' + productThumbnail({productoKey:r.productKey,codigo:r.code,descripcion:r.name,imagenUrl:r.imagenUrl}) + '<span>' + esc(r.name) + '</span></div></td><td class="tr">' + r.quantity.toLocaleString('es-AR',{maximumFractionDigits:6}) + ' ' + esc(r.unit) + '</td><td><button class="btn btn-sm" type="button" data-inventory-key="' + attr(r.productKey) + '" data-purchase-product="' + attr(r.code) + '">Ver compras</button></td></tr>';}).join('') : '<tr><td colspan="4" style="text-align:center;padding:24px">No hay productos para este filtro.</td></tr>') + '</tbody></table></div>'+page.html;
    view.visible=visible;
    target.querySelectorAll('[data-purchase-product]').forEach(function(button){
      button.onclick=function(){clearMetricFilter(button.dataset.purchaseProduct);};
      if (focusKey && button.dataset.inventoryKey===focusKey) button.focus?.({preventScroll:true});
    });
    if (action) {
      var replacement=Array.from(target.querySelectorAll('button[onclick]')).find(function(b){return b.getAttribute('onclick')===action;});
      if (replacement && !replacement.disabled) replacement.focus({preventScroll:true});
    }
  }
  function syncMetricButtons() {
    document.querySelectorAll('[data-order-metric]').forEach(function(button){var active=button.dataset.orderMetric===state.metricView;button.setAttribute('aria-pressed',String(active));button.style.outline=active?'2px solid var(--blue)':'';});
  }
  function openMetricView(view) {
    if (!['month','enCompra','general'].includes(view)) return;
    state.metricView = view;state.orderProductQuery = '';
    var search = document.getElementById('oc2-product-search'),filter = document.getElementById('oc2-filter');
    if(search)search.value='';if(filter)filter.value='';
    showOrdersTab('orders');syncMetricButtons();
    document.getElementById('oc2-orders')?.scrollIntoView?.({block:'nearest'});
  }
  function clearMetricFilter(query) {
    state.metricView = '';state.orderProductQuery = typeof query === 'string' ? query : '';
    var search=document.getElementById('oc2-product-search');if(search)search.value=state.orderProductQuery;
    syncMetricButtons();showOrdersTab('orders');
  }

  function clearProductSearch(){state.orderProductQuery='';var input=document.getElementById('oc2-product-search');if(input)input.value='';renderOrders();if(input)input.focus();}

  function renderLists() {
    renderBalanceCompra();
    if (!purchasePageVisible('ordenes') || state.activeTab !== 'lists') return;
    renderPageShell();
    var target = document.getElementById('oc2-lists');
    if (!target) return;
    var waiting=readStatus('listas_materiales');if(waiting){target.innerHTML=waiting;return;}
    var page=purchasePage(state.lists,'listas','all');
    target.innerHTML = '<div class="table-wrap"><table id="oc2-lists-table" data-sv-column-key="ordenes-compra-listas"><thead><tr><th>Lista</th><th>Venta</th><th>Cliente</th><th>Materiales</th><th>Órdenes</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>' +
      (state.lists.length ? page.rows.map(function (list) {
        var pending = (list.items || []).filter(function (i) { return i.incluir && i.cantidadComprar > 0; }).length;
        return '<tr onclick="ocAbrirListaMateriales(\'' + attr(list.fbKey) + '\')" style="cursor:pointer"><td><strong>' + esc(list.numero || '—') + '</strong></td><td>' + esc(list.ventaId || 'Manual') + '</td><td>' + esc(list.cliente || '—') + '</td><td>' + pending + ' a comprar</td><td>' + ((list.ordenesIds || []).length) + '</td><td>' + statusBadge(list.estado) + '</td><td><button type="button" class="btn btn-sm btn-icon" title="Ver detalle" aria-label="Ver detalle"><i class="ti ti-eye"></i><span class="sv-mobile-action-label">Ver detalle</span></button></td></tr>';
      }).join('') : '<tr><td colspan="7" style="text-align:center;padding:28px;color:var(--text3)">Las listas se crean desde el detalle de una venta</td></tr>') +
      '</tbody></table></div>'+page.html;
  }

  function balanceFinalizado(list) {
    if(['committed','discarded'].includes(exteriorDraftStatus(list)))return true;
    return ['recibida','cerrada','cancelada','anulada'].includes(String(list.estado || '').toLowerCase());
  }

  function balancePendingCosts(list){
    const sim=exteriorDraftView(list)?.draft?.simulator||list.simuladorParaguay;
    if(!sim)return '<p>Todavía no hay una preparación guardada. Abrí Preparar compra para cargar los productos y sus costos.</p>';
    const pending=[],rows=[...(sim.rows||[]),...(sim.extras||[])];
    const lines=rows.map(row=>{
      const source=(list.items||[]).find(i=>[i.productoKey||i.codigo,i.linea,i.proveedorKey||i.proveedor].join('|')===row.key);
      const qty=Number(row.qty)||0,needed=Number(source?.cantidadNecesaria??row.needed??qty),stock=row.method==='stock'?needed:Number(row.existing)||0,missing=needed-qty-stock;
      if(source&&missing>0)pending.push((row.code||source.codigo)+': falta resolver '+missing.toLocaleString('es-AR')+' de '+needed.toLocaleString('es-AR')+' unidades.');
      const foreign=row.method?row.method==='exterior':row.include===true,currency=foreign?'USD':'ARS';
      const unit=Number(row.agreed??(foreign?row.usd:row.localUnitARS??row.baselineUnit));
      if(qty>0&&!(unit>0))pending.push((row.code||row.description)+': falta el precio acordado.');
      return '<tr><td>'+esc(row.code||'')+' · '+esc(row.description||'Producto')+'</td><td>'+esc(row.provider||'Sin proveedor')+'</td><td>'+qty.toLocaleString('es-AR')+'</td><td>'+(unit>0?currency+' '+money(unit*qty):'Sin precio cargado')+'</td></tr>';
    }).join('');
    const messages=[...new Set([...pending,...(sim.pending||[])])];
    return '<p>Costos guardados · preparación '+(sim.complete?'por verificar':'incompleta')+'. Los importes pueden cambiar al resolver los pendientes.</p>'+(messages.length?'<div class="bc-alert"><strong>Falta completar</strong><ul>'+messages.map(t=>'<li>'+esc(t)+'</li>').join('')+'</ul></div>':'<p>Revisá el resumen de Preparar compra para validar cantidades, entrega y pago.</p>')+'<div style="overflow-x:auto"><table style="width:100%"><thead><tr><th>Producto</th><th>Proveedor</th><th>A comprar</th><th>Total de productos · sin logística</th></tr></thead><tbody>'+lines+'</tbody></table></div><p>Ganancia y margen se mostrarán al completar y verificar la preparación.</p>';
  }

  function balanceIndicadores(list) {
    var sim = list.simuladorParaguay;
    if (!sim || !sim.result || !sim.parameters || sim.complete!==true) return null;
    var p = sim.parameters, r = sim.result;
    var current = (list.items || []).filter(function(i){return !i.esManoDeObra && i.incluir && Number(i.cantidadNecesaria)>0;});
    var stale = current.length !== (sim.rows || []).length || current.some(function(i){
      var key=[i.productoKey||i.codigo,i.linea,i.proveedorKey||i.proveedor].join('|');
      return !(sim.rows||[]).some(function(row){return row.key===key && Number(row.sourceQty===undefined?(row.maxQty===undefined?row.qty:row.maxQty):row.sourceQty)===Number(i.cantidadComprar);});
    });
    var selected = (sim.rows || []).filter(function(row){return row.include;});
    var retained = p.retained === '' ? Math.max(0,Number(p.baseline||0)-selected.reduce(function(sum,row){return sum+Number(row.baselinePart||0);},0)) : Number(p.retained||0);
    retained += Number(r.localCostAdjustment||0);
    var chosen = sim.previewChoice || sim.chosen || (Number(r.remote)<=Number(r.onsite)?'remote':'onsite');
    var total = Number(r[chosen]);
    var saving = Number(p.baseline||0)-retained-total;
    var originCost = Number(p.baseline||0)-retained;
    return { revenue:Number(p.revenue)||0, baseline:Number(p.baseline)||0, retained:retained, products:Number(r.goods||0)*Number(p.usd||0), operating:total-Number(r.goods||0)*Number(p.usd||0), currentProfit:Number(p.revenue||0)-Number(p.baseline||0), projectedProfit:Number(p.revenue||0)-retained-total, currentMargin:Number(p.revenue)>0?(Number(p.revenue)-Number(p.baseline||0))/Number(p.revenue)*100:null, usdt:Number(p.usdt)||0, chosen:chosen, applied:!!sim.chosen, total:total, saving:saving,
      percent:originCost>0?saving/originCost*100:null,
      points:Number(p.revenue)>0?saving/Number(p.revenue)*100:null,
      margin:Number(p.revenue)>0?(Number(p.revenue)-retained-total)/Number(p.revenue)*100:null,
      incomplete:sim.complete!==true, stale:stale,
      usd:Number(p.usd)||0 };
  }

  function cancelExteriorPreparation(data,id,actor,stamp){
    const list=data?.listas_materiales?.[id];
    if(!list||materialListLocked(list)||balanceFinalizado(list))throw Error('La preparación cambió o ya tiene órdenes. Revisala antes de eliminar.');
    const sources=list.origen==='conjunta'?list.sources||[]:list.ventaFbKey?[{listId:id,ventaFbKey:list.ventaFbKey}]:[];
    const ids=[id,...sources.map(s=>s.listId)];
    if(Object.values(data.ordenes||{}).some(o=>ids.includes(o.listaMaterialesId)))throw Error('La compra tiene órdenes registradas. Deben resolverse desde Órdenes de compra.');
    const audit={fecha:new Date(stamp).toLocaleString('es-AR'),usuario:actor,accion:'Preparación exterior eliminada; productos devueltos a proveedores locales',ts:stamp};
    sources.forEach(source=>{
      const child=data.listas_materiales[source.listId],sale=data.ventas?.[source.ventaFbKey];
      if(!child||!sale||child.compraConfirmacion||child.stockExistenteReservado||(child.ordenesIds||[]).length)throw Error('Una venta tiene órdenes o stock reservado. No se modificó la compra.');
      if(source.listId!==id&&child.compraConjuntaId!==id)throw Error('Cambió la agrupación de ventas. Volvé a abrir la compra.');
      const replacements=[];
      (child.items||[]).filter(m=>!m.esManoDeObra).forEach(m=>{
        const candidates=(sale.items||[]).filter(i=>String(i.cod||i.codigo||'')===String(m.codigo));
        let item=sale.items?.[Number(m.linea)];
        if(!item||String(item.cod||item.codigo||'')!==String(m.codigo)){if(candidates.length!==1)throw Error('Revisá la línea '+m.codigo+' de la venta.');item=candidates[0];}
        const qty=Number(item.qty??item.cantidad??item.cant)||0;
        if(qty!==Number(m.cantidadNecesaria)||Number(item.cantidadCompraReal)>0)throw Error('Cambió la cantidad o hay recepciones de '+m.codigo+'.');
        const product=data.productos?.[m.productoKey]||Object.values(data.productos||{}).find(p=>p.codigo===m.codigo);
        const choices=providersFor(product).filter(p=>!p.exterior&&p.activo!==false&&p.disponible&&p.costo>0);
        const pv=choices.find(p=>p.url&&p.url===(product.codWeb||product.urlProveedor))||choices[0];
        if(!pv)throw Error(m.codigo+': falta un proveedor local disponible con precio. Asignalo antes de eliminar la preparación.');
        const units=typeof window.metrosPorPresentacionProducto==='function'?Number(window.metrosPorPresentacionProducto(product))||1:1;
        const cost=Math.round(pv.costo/units*100)/100;
        if(item.costoUnitarioAntesPreparacion==null)item.costoUnitarioAntesPreparacion=qty?Number(window.obtenerCostoItemVenta(item))/qty:0;
        Object.assign(item,{origenCompra:'Local',proveedorCompra:pv.nombre,proveedorCompraKey:pv.proveedorKey,costoUnitarioCompra:cost,costoTotalCompra:Math.round(cost*qty*100)/100,precioAcordadoCompra:cost,monedaCompra:'ARS',cotizacionCompra:1});
        delete item.costoUnitarioUSD;
        delete item.compraExteriorAplicada;
        Object.assign(m,{proveedor:pv.nombre,proveedorKey:pv.proveedorKey,proveedorUrl:pv.url,costoUnitario:cost,origenVentaItem:JSON.parse(JSON.stringify(item))});
        replacements.push({codigo:m.codigo,proveedor:pv.nombre,costoUnitario:cost});
      });
      sale.costoTotal=(sale.items||[]).reduce((sum,item)=>sum+(Number(window.obtenerCostoItemVenta(item))||0),0);
      const revenue=Number(window._rentIngresoNetoVenta(sale))||0;sale.margenPct=revenue?(revenue-sale.costoTotal)/revenue*100:0;
      sale.audit=(Array.isArray(sale.audit)?sale.audit:Object.values(sale.audit||{})).concat([Object.assign({},audit,{productos:replacements})]);
      child.preparacionExteriorEliminada={simulador:child.simuladorParaguay||null,fecha:stamp,usuario:actor};delete child.simuladorParaguay;delete child.compraConjuntaId;
      child.estado='cancelada';child.audit=(Array.isArray(child.audit)?child.audit:Object.values(child.audit||{})).concat([audit]);child.exteriorCanceladoEn=stamp;
    });
    list.preparacionExteriorEliminada=list.preparacionExteriorEliminada||{simulador:list.simuladorParaguay||null,fecha:stamp,usuario:actor};delete list.simuladorParaguay;
    list.estado='cancelada';list.exteriorCanceladoEn=stamp;if(!sources.some(source=>source.listId===id))list.audit=(Array.isArray(list.audit)?list.audit:Object.values(list.audit||{})).concat([audit]);
    return data;
  }
  async function cancelExteriorPreparationScoped(id,uid,actor,stamp,progress,reviewRevision,sourceRevision){
    if(uid!==window.currentUserUid)throw Error('La sesión cambió.');
    var list=state.lists.find(function(row){return row.fbKey===id;});if(!list)throw Error('La preparación ya no está disponible.');
    var preview=window.SVExteriorCancelPreview===true&&['localhost','127.0.0.1'].includes(window.location?.hostname);
    if(!preview){
      progress('Actualizando preparación…');
      return runExteriorDirect('discardDraft',list,undefined,reviewRevision,undefined,sourceRevision);
    }
    var local=window.SVPurchaseExteriorCancellation;
    if(typeof local?.cancel!=='function')throw Error('La cancelación local todavía no está habilitada. No se modificó la preparación.');
    progress('Verificando órdenes y preparación…');
    return local.cancel({listKey:id});
  }
  const cancellationsInFlight=new Set();
  window.ocEliminarPreparacionExterior=async function(id,button){
    if(!window.permisoModulo?.('balancecompra')||cancellationsInFlight.has(id)||state.releasingDiscardedSales)return;
    const list=state.lists.find(l=>l.fbKey===id);if(!list)return;
    cancellationsInFlight.add(id);
    let message,origin;
    function current(){return sameReadContext(origin)&&window.permisoModulo?.('balancecompra');}
    const progress=text=>{if(message)message.textContent=text;};
    try{
      if(window.SVExteriorCancelPreview===true&&['localhost','127.0.0.1'].includes(window.location?.hostname)){
        const review=window.SVExteriorCancelReview;
        if(typeof review?.review!=='function')throw Error('La revisión de Exterior no está disponible.');
        const result=await review.review(window,id);
        if(result?.reviewed!==true||result.committed!==false)throw Error('No se pudo verificar la preparación.');
        window.notify('Preparación revisada. La cancelación sigue deshabilitada. No se modificaron datos.');
        return;
      }
      origin=captureReadContext();
      if(!current())return;
      const original=await detail(PATH_LISTS,id);
      if(!current()||original.fbKey!==id)return;
      const sourceRevision=original._svReadRevision??0;
      if(!Number.isSafeInteger(sourceRevision)||sourceRevision<0)throw Error('Volvé a abrir la preparación para verificar su estado.');
      Object.assign(list,original);
      var reviewedDraft=await captureExteriorDraft(id);
      if(!current())return;
      if(!await window.svConfirm('¿Eliminar la preparación de '+balancePurchaseTitle(list)+'? Sus ventas volverán a estar disponibles para reunir. La venta y el stock no cambiarán.'))return;
      if(!current())return;
      const visible=state.lists.find(row=>row.fbKey===id);
      if(!visible||(visible._svReadRevision??0)!==sourceRevision)throw Error('La preparación cambió. Volvé a abrirla antes de descartarla.');
      if(button){button.disabled=true;button.setAttribute('aria-busy','true');message=document.createElement('p');message.setAttribute('role','status');message.style.cssText='color:var(--text2);font-size:12px';button.closest('article')?.appendChild(message);}
      progress('Revisando preparación…');
      await cancelExteriorPreparationScoped(id,window.currentUserUid,window.currentUser||window.currentUserUid,Date.now(),progress,reviewedDraft.revision,sourceRevision);
      if(!current())return;
      window.notify('Preparación descartada. La venta y el stock se conservaron.');renderBalanceCompra();
    }catch(e){if(origin&&!current())return;const text=window.SVGuardedWrites.errorMessage(e);progress(text+' La preparación se conserva hasta confirmar el resultado.');window.notify(text);}
    finally{cancellationsInFlight.delete(id);if(button){button.disabled=false;button.removeAttribute('aria-busy');}}
  };

  function balanceExplicitExteriorList(list) {
    if(!list||!['preparacion','borrador'].includes(list.estado)||list.compraConjuntaId||list.desagrupada||list.ventaFbKey||list.ventaId)return false;
    if(typeof list.numero!=='string'||!list.numero.trim()||typeof list.usuario!=='string'||!list.usuario.trim()||!Number.isFinite(Number(list.ts))||!(Number(list.ts)>0)||!/^\d{4}-\d{2}-\d{2}$/.test(list.fecha||''))return false;
    if(list.origen==='stock_paraguay')return list.sources==null||Array.isArray(list.sources)&&list.sources.length===0;
    if(list.origen!=='conjunta'||!Array.isArray(list.sources)||list.sources.length<2||list.sources.length>20)return false;
    var key=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(value)&&!['__proto__','constructor','prototype'].includes(value);
    return list.sources.every(source=>source&&key(source.listId)&&key(source.ventaFbKey))&&new Set(list.sources.map(source=>source.listId)).size===list.sources.length&&new Set(list.sources.map(source=>source.ventaFbKey)).size===list.sources.length;
  }
  function balanceLegacyExteriorEvidence(list) {
    if(list.aplicacionExteriorId||list.simuladorParaguay?.exteriorAppliedAt)return true;
    const sim=list.simuladorParaguay;
    // A persisted exterior selection belongs to this preparation; product origin
    // or a purchase cost copied from a sale does not prove a purchase was started.
    if(sim&&Number(sim.version)>0&&Number(sim.version)<6&&[...(sim.rows||[]),...(sim.extras||[])].some(r=>r.include===true&&Number(r.qty)>0&&!!r.providerKey&&Number(r.usd)>0))return true;
    return !!(sim&&Number(sim.version)>=6&&[...(sim.rows||[]),...(sim.extras||[])].some(r=>r.method==='exterior'&&Number(r.qty)>0&&!!r.providerKey&&Number(r.agreed)>0));
  }
  function balanceTieneCompraExterior(list) {
    if(['draft','discarded','committed'].includes(exteriorDraftStatus(list)))return true;
    return !!(list.exteriorCloseOperationId||list.aplicacionExteriorPendiente||list.cancelacionExteriorPendiente||list.exteriorCanceladoEn||balanceExplicitExteriorList(list)||balanceLegacyExteriorEvidence(list));
  }
  function balancePurchaseBucket(list) {
    var status=exteriorDraftStatus(list);
    if(status==='discarded')return 'excluded';
    if(!balanceTieneCompraExterior(list))return 'excluded';
    var state=String(list.estado||'').toLowerCase();
    if(list.exteriorCanceladoEn||['cancelada','anulada'].includes(state))return 'excluded';
    if(status==='committed'||list.exteriorCloseOperationId||['recibida','cerrada'].includes(state)&&balanceLegacyExteriorEvidence(list))return 'completed';
    return 'active';
  }

  window.ocRenombrarCompra=async function(id){
    if(!window.permisoModulo?.('balancecompra'))return;
    const list=state.lists.find(function(l){return l.fbKey===id;});if(!list)return;
    const previous=String(list.nombreLista||''),owner=window.currentUserUid;
    const value=await window.svPrompt('Nombre de la lista',balancePurchaseTitle(list));if(value===null||value===undefined)return;
    const name=String(value).trim();if(!name||name.length>160){window.notify('Ingresá un nombre de hasta 160 caracteres.');return;}
    if(owner!==window.currentUserUid||!window.permisoModulo?.('balancecompra'))return;
    try{if(!window.SVOperationalWrites?.purchaseTransaction)throw Error('Recargá para guardar el nombre de la compra.');await window.SVOperationalWrites.purchaseTransaction(window.fbRef(window.fbDB,PATH_LISTS+'/'+id),function(current){if(!current)throw Error('La lista ya no existe.');if(String(current.nombreLista||'')!==previous)throw Error('Otro usuario cambió el nombre. Volvé a abrir la lista.');return Object.assign({},current,{nombreLista:name});});list.nombreLista=name;renderBalanceCompra();window.notify('Nombre de la lista guardado.');}catch(e){window.notify(window.SVGuardedWrites.errorMessage(e));}
  };

  function purchaseSavingsBreakdown(sim){
    const rate=Number(sim?.parameters?.usd),items=[...(sim?.rows||[]),...(sim?.extras||[])].filter(r=>r.method!=='stock'&&Number(r.qty)>0),lines=sim?.result?.purchaseBreakdown||[];
    if(!(rate>0))return null;
    const rows=items.map(r=>{const matches=lines.filter(l=>String(l.productKey||l.code)===String(r.productKey||r.code)),line=matches.length===1?matches[0]:null,ref=r.localReference||(r.method==='local'?r.reference:null),quantity=Number(r.qty),finalARS=line&&Number.isFinite(line.total)?line.total:null,refARS=ref?.currency==='ARS'&&Number.isFinite(Number(ref.amount))?Number(ref.amount)*quantity:null;return {code:r.code||r.productKey,name:r.description||'',quantity,reference:refARS===null?null:refARS/rate,final:finalARS===null?null:finalARS/rate,saving:ref?.basis==='purchase_final_zero_savings'?0:refARS===null||finalARS===null?null:(refARS-finalARS)/rate};});
    const complete=rows.length>0&&rows.every(r=>r.saving!==null),sum=complete?rows.reduce((n,r)=>n+r.saving,0):null,total=complete?Math.round(sum*100)/100:null,displaySum=complete?rows.reduce((n,r)=>n+Math.round(r.saving*100),0)/100:null;
    return {rows,total,rounding:complete?Math.round((total-displaySum)*100)/100:0};
  }
  function purchaseSavingsInfo(sim){
    const data=purchaseSavingsBreakdown(sim);if(!data)return '';
    const fmt=n=>n===null?'Sin referencia':Number(n).toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2});
    const rows=data.rows.map(r=>'<div class="bc-saving-row" role="row"><div role="cell"><strong>'+esc(r.code)+'</strong><small style="display:block">'+esc(r.name)+'</small><small>Cant. '+r.quantity+'</small></div><div role="cell">'+fmt(r.reference)+'</div><div role="cell">'+fmt(r.final)+'</div><div role="cell">'+fmt(r.saving)+'</div></div>').join('');
    return '<span class="bc-savings-info"><button type="button" class="btn btn-sm btn-icon" aria-label="Ver cálculo del ahorro" title="Ver cálculo del ahorro"><i class="ti ti-info-circle" aria-hidden="true"></i></button><span class="bc-savings-tip" role="tooltip" popover="manual"><strong>Comparación de los '+data.rows.length+' ítems · USD</strong><div role="table" class="bc-saving-grid"><div class="bc-saving-row" role="row"><b>Producto</b><b>Referencia</b><b>Costo final</b><b>Ahorro</b></div>'+rows+(data.rounding?'<div class="bc-saving-row" role="row"><div>Redondeo</div><div></div><div></div><div>'+fmt(data.rounding)+'</div></div>':'')+'<div class="bc-saving-row bc-saving-total" role="row"><strong>Ahorro total</strong><span></span><span></span><strong>'+fmt(data.total)+'</strong></div></div></span></span>';
  }

  function wirePurchaseSavingsInfo(root){
    root.querySelectorAll('.bc-savings-info').forEach(holder=>{const button=holder.querySelector('button'),tip=holder.querySelector('.bc-savings-tip');if(!button||!tip||!tip.showPopover)return;if(holder._svSavingsBinding?.button===button&&holder._svSavingsBinding?.tip===tip)return;holder._svSavingsBinding={button,tip};
      const hide=()=>{if(tip.matches(':popover-open'))tip.hidePopover();};
      const show=()=>{if(!tip.matches(':popover-open'))tip.showPopover();const width=Math.min(650,window.innerWidth-24);tip.style.width=width+'px';const box=button.getBoundingClientRect(),height=tip.getBoundingClientRect().height;tip.style.left=Math.max(12,Math.min(box.right-width,window.innerWidth-width-12))+'px';tip.style.top=Math.max(12,Math.min(box.top-height-8,window.innerHeight-height-12))+'px';};
      button.addEventListener('mouseenter',show);button.addEventListener('focus',show);button.addEventListener('click',show);button.addEventListener('blur',hide);holder.addEventListener('mouseleave',hide);tip.addEventListener('mouseleave',hide);button.addEventListener('keydown',e=>{if(e.key==='Escape'&&tip.matches(':popover-open')){e.preventDefault();e.stopPropagation();hide();}});
    });
  }

  function liveSavingsPreview(sim){
    if(!sim)return sim;
    if(sim.version===6&&sim.result?.orderTotal==null&&sim.parameters&&(sim.rows==null||Array.isArray(sim.rows))&&(sim.extras==null||Array.isArray(sim.extras))&&window.SVExteriorPreparation?.calculateDraft){
      try{
        const rows=(sim.rows??[]).map(r=>({...r,requestedQty:window.SVExteriorPreparation.savedQuantity(r)}));
        const review=window.SVExteriorPreparation.calculateDraft({...sim,rows,extras:sim.extras??[]});
        if(review.complete){
          const exact=window.SVExteriorPreparation.canonicalClosePreview(review,window.SVPurchaseExteriorCloseMoney);
          if(Number.isFinite(exact.result?.orderTotal))sim={...sim,...exact};
        }
      }catch{
        // Un borrador incompleto conserva sus valores hasta corregirlo en la preparación.
      }
    }
    function resolve(row){
      if(row.localReference||row.method!=='exterior'||row.include===false||!(Number(row.qty)>0))return row;
      var product=window.prodData?.[row.productKey]||window.obtenerProductoPorCodigoVenta?.(row.code,{productoKey:row.productKey});
      if(!product||isLabor(product))return row;
      var item=catalogProduct(product);
      if(row.productKey?item.key!==row.productKey:item.code!==row.code)return row;
      var providers=item.providers.filter((p,i,a)=>p.proveedorKey&&p.activo!==false&&a.findIndex(v=>v.proveedorKey===p.proveedorKey)===i);
      var selected=providers.filter(p=>p.exterior===false&&Number.isFinite(p.costo)&&p.costo>0).sort((a,b)=>Number(b.disponible!==false)-Number(a.disponible!==false)||a.costo-b.costo)[0];
      return selected?{...row,localReference:{amount:selected.costo,currency:'ARS',basis:'current'}}:row;
    }
    return {...sim,rows:(sim.rows||[]).map(resolve),extras:(sim.extras||[]).map(resolve)};
  }
  function purchaseLocalSavings(sim){
    const rows=[...(sim?.rows||[]),...(sim?.extras||[])].filter(r=>r.method!=='stock'&&Number(r.qty)>0),lines=sim?.result?.purchaseBreakdown||[];let excludedTotal=0;const excluded=[];let base=0,missing=0,currentReferences=0;
    rows.forEach(r=>{const ref=r.localReference||(r.method==='local'&&r.reference?.currency==='ARS'?r.reference:null),value=ref?.amount;if(!ref||ref.currency!=='ARS'||value===null||value===undefined||value===''||!Number.isFinite(Number(value))||Number(value)<0){missing++;return;}
      if(ref.basis==='purchase_final_zero_savings'){const matches=lines.filter(l=>String(l.productKey||l.code)===String(r.productKey||r.code)),final=matches.length===1?matches[0].total:null;if(final===null||final===undefined||!Number.isFinite(Number(final))||Number(final)<0){missing++;return;}excludedTotal+=Number(final);excluded.push(r.code||r.productKey);return;}
      if(ref.basis==='current')currentReferences++;base+=Number(value)*Number(r.qty);
    });
    const total=sim?.result?.orderTotal==null?null:Number(sim.result.orderTotal)-excludedTotal,complete=rows.length>0&&missing===0&&sim?.complete===true&&total!==null&&total!==undefined&&Number.isFinite(Number(total));
    return {excluded,compared:rows.length-excluded.length,missing,currentReferences,localTotalARS:base,finalTotalARS:complete?Number(total):null,savingARS:complete?Math.round((base-Number(total))*100)/100:null};
  }

  function purchaseListDates(list){
    function format(value){if(typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value))return fmtDate(value);const n=Number(value);if(!(n>0)||!Number.isFinite(n))return '';const date=new Date(n);return Number.isNaN(date.getTime())?'':date.toLocaleDateString('es-AR',{timeZone:'America/Argentina/Buenos_Aires'});}
    return {start:format(list.fecha)||format(list.ts)||'Sin fecha registrada',ordered:format(list.ordenadaEn)||format(list.compraConfirmacion?.fecha)||format(list.compraConfirmacionFecha)};
  }

  function balancePurchaseTitle(list) {
    if(String(list.nombreLista||'').trim())return String(list.nombreLista).trim();
    if(list.origen==='stock_paraguay')return 'Stock general';
    var sources=list.origen==='conjunta'?(list.sources||[]):[list];
    var names=sources.map(function(source){
      var sale=saleRef(source.ventaFbKey)||{};
      return String(sale.cliente||source.cliente||'Cliente sin nombre').trim();
    });
    return Array.from(new Set(names)).join(' · ')||'Compra conjunta';
  }

  function collapseExteriorSections(target, opened, active, finished) {
    function fold(key, title, extraClass) {
      var details=document.createElement(key==='active'?'section':'details');details.className='card bc-fold '+(extraClass||'');details.dataset.bcFold=key;details.open=opened.has(key)||(key==='active'&&!target.dataset.bcInitialized);
      var summary=document.createElement(key==='active'?'h3':'summary');summary.className='bc-section-title';summary.textContent=key==='active'?'Compras en curso · '+active:title;details.appendChild(summary);return details;
    }
    var style=document.createElement('style');style.textContent='#balance-compra-content .bc-fold{padding:14px 18px;margin:12px 0;border-left:3px solid var(--blue)}#balance-compra-content .bc-fold>summary{cursor:pointer;font-weight:700;font-size:15px;overflow-wrap:anywhere}#balance-compra-content .bc-fold[open]>summary{margin-bottom:14px}#balance-compra-content .bc-fold-active{background:transparent;border:0;border-radius:0;box-shadow:none;padding:24px 0 16px;margin:28px 0 0;border-top:1px solid var(--border2)}#balance-compra-content .bc-fold-active>.bc-section-title{font-size:18px;margin:0 0 20px}#balance-compra-content .bc-fold-active>.bc-toolbar-actions{margin-bottom:22px}#balance-compra-content .bc-fold-finished{border-left-color:var(--green)}#balance-compra-content .bc-fold .bc-card{margin:10px 0}#balance-compra-content .bc-card-title{font-weight:700;font-size:14px;overflow-wrap:anywhere;margin:0 0 12px}#balance-compra-content .bc-brief{display:flex;gap:18px;align-items:center;flex-wrap:wrap;font-size:12px;color:var(--text3)}#balance-compra-content .bc-brief strong{color:var(--text);margin-left:5px}#balance-compra-content .bc-cost-detail{margin-top:12px}#balance-compra-content .bc-cost-detail>summary{cursor:pointer;font-size:12px;color:var(--text3)}#balance-compra-content .bc-cost-detail[open]>summary{margin-bottom:12px}';style.textContent+="#balance-compra-content .bc-card{padding:16px!important}#balance-compra-content .bc-card-title{font-size:16px;margin:0 0 12px}#balance-compra-content .bc-head{padding-right:0!important;min-height:0!important}#balance-compra-content .bc-overview{gap:20px;align-items:center}#balance-compra-content .bc-brief{display:grid!important;gap:8px!important;font-size:13px!important;line-height:1.4}#balance-compra-content .bc-meta-dates{display:flex!important;font-size:13px!important;gap:20px;flex-wrap:wrap;color:var(--text2,var(--text))}#balance-compra-content .bc-meta-dates strong{font-size:15px;margin-left:5px;color:var(--text);font-weight:600}#balance-compra-content .bc-meta-products{font-size:15px!important;color:var(--text)!important;font-weight:600}#balance-compra-content .bc-meta-products small{font-size:12px;color:var(--text3);font-weight:400;margin-left:8px}#balance-compra-content .bc-brief>span{margin:0!important}.bc-brief>.badge{justify-self:start}.bc-brief>strong{margin:2px 0!important;font-size:24px!important}#balance-compra-content .bc-benefit{gap:5px;padding:8px 0 8px 18px}#balance-compra-content .bc-progress{font-size:12px;margin-top:10px}#balance-compra-content .bc-cost-detail{margin-top:8px}#balance-compra-content .bc-prepare-action{margin-top:4px!important}@media(max-width:650px){#balance-compra-content .bc-card{padding:14px!important}#balance-compra-content .bc-overview{grid-template-columns:1fr;gap:12px}#balance-compra-content .bc-benefit{text-align:left;border-left:0;border-top:1px solid var(--border2);padding:12px 0 0}#balance-compra-content .bc-meta-dates{gap:6px 16px}#balance-compra-content .bc-meta-products small{display:block;margin-left:0}#balance-compra-content .bc-savings-info{align-self:flex-start}}";target.appendChild(style);
    var toolbar=target.querySelector('.bc-toolbar'), actions=toolbar.querySelector('.bc-toolbar-actions');
    var grid=toolbar.nextElementSibling, group;
    if(!grid)return;
    Array.from(grid.children).forEach(function(child){
      if(child.tagName==='H3'){
        var key=child.textContent==='Activas sin finalizar'||child.textContent==='Compras en curso'?'active':'finished',count=key==='active'?active:finished;group=fold(key,child.textContent+' · '+count,key==='active'?'bc-fold-active':'bc-fold-finished');grid.insertBefore(group,child);child.remove();
      } else if(group){
        var card=document.createElement('article');card.className=child.className;
        if(child.dataset.exteriorDraftKey)card.dataset.exteriorDraftKey=child.dataset.exteriorDraftKey;
        var head=child.querySelector('.bc-head');
        var title=document.createElement('h3');title.className='bc-card-title';title.textContent=head?head.querySelector('h2').textContent:child.textContent;if(head){var rename=head.querySelector('[data-rename-list]');if(rename){title.style.cssText='display:flex;align-items:center;gap:8px;flex-wrap:wrap';title.appendChild(rename);}}card.appendChild(title);
        if(head){var repeated=head.querySelector('div');if(repeated)repeated.remove();var brief=child.querySelector('.bc-overview')||child.querySelector('.bc-brief');if(brief)head.prepend(brief);}
        while(child.firstChild)card.appendChild(child.firstChild);group.appendChild(card);child.remove();
      }
    });
    var activeGroup=grid.querySelector('.bc-fold-active');
    if(!activeGroup){
      activeGroup=fold('active','Activas sin finalizar · '+active,'bc-fold-active');
      grid.prepend(activeGroup);
      var empty=document.createElement('p');empty.textContent='No hay compras activas sin finalizar.';activeGroup.appendChild(empty);
    }
    activeGroup.querySelector('.bc-section-title').after(actions);
    toolbar.remove();
    target.dataset.bcInitialized='1';
  }

  function commitExteriorBalance(target, next) {
    var focused=document.activeElement,focusCard=focused&&target.contains(focused)?focused.closest('[data-exterior-draft-key]'):null,focusKey=focusCard?.dataset.exteriorDraftKey,focusId=focused?.id,focusAction=focused?.getAttribute?.('onclick'),focusLabel=focused?.getAttribute?.('aria-label'),focusTag=focused?.tagName,focusText=focused?.textContent;
    var scroll=target.parentElement;while(scroll&&(!window.getComputedStyle||!/(auto|scroll)/.test(window.getComputedStyle(scroll).overflowY)||scroll.scrollHeight<=scroll.clientHeight))scroll=scroll.parentElement;
    scroll=scroll||document.scrollingElement;var scrollBefore=scroll?.scrollTop||0,viewTop=scroll&&scroll!==document.scrollingElement?scroll.getBoundingClientRect().top:0,viewBottom=scroll&&scroll!==document.scrollingElement?scroll.getBoundingClientRect().bottom:window.innerHeight||Infinity;
    var anchor=[...target.querySelectorAll('[data-exterior-draft-key]')].find(card=>{var r=card.getBoundingClientRect?.();return r&&r.height>0&&r.bottom>viewTop&&r.top<viewBottom;}),anchorKey=anchor?.dataset.exteriorDraftKey,anchorTop=anchor?.getBoundingClientRect().top;
    for(var card of next.querySelectorAll('[data-exterior-draft-key]'))card._svExteriorCardMarkup=card.innerHTML;
    var oldGroups=[...target.querySelectorAll('[data-bc-fold]')],freshGroups=[...next.querySelectorAll('[data-bc-fold]')],oldGrid=oldGroups[0]?.parentElement,newGrid=freshGroups[0]?.parentElement;
    if(!oldGrid||!newGrid){target.innerHTML='';while(next.firstChild)target.appendChild(next.firstChild);}
    else{
      var cards=new Map([...target.querySelectorAll('[data-exterior-draft-key]')].map(card=>[card.dataset.exteriorDraftKey,card]));
      function syncChildren(parent,fresh,pool){
        var kept=new Set(),cursor=parent.children[0]||null;
        for(var child of [...fresh.children]){
          var key=child.dataset.exteriorDraftKey,node=key&&pool?pool.get(key):cursor&&cursor.tagName===child.tagName&&cursor.className===child.className&&!cursor.dataset.exteriorDraftKey?cursor:null;
          if(!node)node=child;else if(key&&pool){var cardMarkup=child._svExteriorCardMarkup??child.innerHTML;if(node._svExteriorCardMarkup!==cardMarkup){syncChildren(node,child,null);node._svExteriorCardMarkup=cardMarkup;}}else if(node.innerHTML!==child.innerHTML)node.innerHTML=child.innerHTML;
          if(node!==cursor)parent.insertBefore(node,cursor);kept.add(node);cursor=node.nextElementSibling;
        }
        for(var child of [...parent.children])if(!kept.has(child))child.remove();
      }
      var kept=new Set(),cursor=oldGrid.children[0]||null;
      for(var fresh of freshGroups){var group=oldGroups.find(item=>item.dataset.bcFold===fresh.dataset.bcFold);if(group)syncChildren(group,fresh,cards);else{group=fresh;for(var card of [...group.querySelectorAll('[data-exterior-draft-key]')]){var old=cards.get(card.dataset.exteriorDraftKey);if(old){var cardMarkup=card._svExteriorCardMarkup??card.innerHTML;if(old._svExteriorCardMarkup!==cardMarkup){syncChildren(old,card,null);old._svExteriorCardMarkup=cardMarkup;}card.parentElement.insertBefore(old,card);card.remove();}}}if(group!==cursor)oldGrid.insertBefore(group,cursor);kept.add(group);cursor=group.nextElementSibling;}
      for(var group of [...oldGrid.children])if(!kept.has(group))group.remove();
      target.querySelector('.bc-discovery-status')?.remove();var notice=next.querySelector('.bc-discovery-status');if(notice)target.prepend(notice);
    }
    if(focusKey&&focused&&document.activeElement!==focused){if(focused.isConnected)focused.focus({preventScroll:true});var card=[...target.querySelectorAll('[data-exterior-draft-key]')].find(item=>item.dataset.exteriorDraftKey===focusKey),replacement=card&&[...card.querySelectorAll('button,input,select,textarea,summary,[tabindex]')].find(item=>focusId?item.id===focusId:focusAction?item.getAttribute('onclick')===focusAction:focusLabel?item.getAttribute('aria-label')===focusLabel:item.tagName===focusTag&&item.textContent===focusText);if(!focused.isConnected)replacement?.focus({preventScroll:true});}
    if(scroll){var current=anchorKey&&[...target.querySelectorAll('[data-exterior-draft-key]')].find(item=>item.dataset.exteriorDraftKey===anchorKey);if(current&&current.getBoundingClientRect?.().height>0)scroll.scrollTop+=current.getBoundingClientRect().top-anchorTop;else scroll.scrollTop=scrollBefore;}
  }
  function renderBalanceCompra() {
    if (!purchasePageVisible('balancecompra')||document.hidden) return;
    if(!window.permisoModulo?.('balancecompra')){stopExteriorDraftStatuses();stopExteriorDraftCards();suspendExteriorRequests();return;}
    ensureExteriorTabs();if(exteriorTab!=='current')return;
    var target=document.getElementById('balance-compra-content');
    if(!target)return;
    if(!window.permisoModulo || !window.permisoModulo('balancecompra')){target.innerHTML='';return;}
    var waiting=readStatus('listas_materiales');if(waiting){stopExteriorDraftStatuses();stopExteriorDraftCards();exteriorCardSimulators.clear();target.innerHTML=waiting;delete target._svExteriorMarkup;return;}
    watchExteriorDraftStatuses();
    var ranks={active:0,completed:1},lists=state.lists.filter(function(l){return !l.compraConjuntaId&&!l.desagrupada&&balancePurchaseBucket(l)!=='excluded';}).sort(function(a,b){return ranks[balancePurchaseBucket(a)]-ranks[balancePurchaseBucket(b)]||Number(b.ts||0)-Number(a.ts||0);});
    var active=lists.filter(function(l){return balancePurchaseBucket(l)==='active';}).length,finished=lists.filter(function(l){return balancePurchaseBucket(l)==='completed';}).length;
    var lastSection='';
    var opened=new Set(Array.from(target.querySelectorAll('details[data-bc-fold][open]')).map(function(el){return el.dataset.bcFold;}));
    var markup='<style>.bc-saving-row{display:grid;grid-template-columns:minmax(110px,1fr) repeat(3,minmax(56px,80px));gap:8px;padding:8px 0;border-bottom:1px solid var(--border2,#34425a);font-size:12px}.bc-saving-row>div:not(:first-child),.bc-saving-row>b:not(:first-child),.bc-saving-row>strong:last-child{text-align:right}.bc-savings-tip>strong,.bc-saving-row strong{font-size:13px!important;color:var(--text,#eef)}.bc-saving-grid{margin-top:10px}.bc-saving-total{font-weight:700}.bc-savings-tip small{display:block;max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.bc-savings-tip[popover]{position:fixed;inset:auto;margin:0}.bc-savings-tip:popover-open{display:block}.bc-savings-info{position:relative;display:inline-flex;align-self:flex-end}.bc-savings-tip{display:none;position:absolute;right:0;bottom:100%;z-index:80;width:min(650px,82vw);max-height:65vh;overflow:auto;background:var(--bg2,#111b2d);border:1px solid var(--border2,#34425a);border-radius:12px;padding:14px;color:var(--text,#eef);text-align:left;box-shadow:0 10px 30px #0008}.bc-savings-info:hover .bc-savings-tip:not([popover]),.bc-savings-info:focus-within .bc-savings-tip:not([popover]){display:block}.bc-savings-tip table{width:100%;margin-top:10px;border-collapse:collapse;font-size:12px}.bc-savings-tip td,.bc-savings-tip th{padding:8px;border-bottom:1px solid var(--border2,#34425a);text-align:right}.bc-savings-tip td:first-child,.bc-savings-tip th:first-child{text-align:left}.bc-savings-tip td:first-child small{max-width:240px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.bc-savings-tip small{color:var(--text3,#9caec4);font-size:11px}#balance-compra-content .bc-fold-active{margin-top:28px;padding-top:22px;border-top:1px solid var(--border2)}#balance-compra-content .bc-section-title{margin:0 0 18px;font-size:18px}#balance-compra-content .bc-fold-active>.bc-toolbar-actions{margin-bottom:20px}#balance-compra-content .bc-overview{display:grid;grid-template-columns:minmax(0,1fr) minmax(230px,.6fr);gap:24px;align-items:center;width:100%}#balance-compra-content .bc-benefit{display:flex;flex-direction:column;text-align:right;gap:8px;padding:14px 0 14px 20px;border-left:2px solid currentColor}#balance-compra-content .bc-benefit strong{font-size:28px}#balance-compra-content .bc-benefit small{font-size:11px}#balance-compra-content .bc-benefit small:last-child{color:var(--text3)}@media(max-width:650px){#balance-compra-content .bc-overview{grid-template-columns:1fr;gap:12px}#balance-compra-content .bc-benefit{text-align:left;border-left:0;border-top:1px solid var(--border);padding:14px 0}}#balance-compra-content .bc-progress{display:flex;flex-wrap:wrap;gap:8px;font-size:12px;margin:14px 0}#balance-compra-content .bc-compact-costs{display:flex;flex-wrap:wrap;gap:12px 28px;padding:12px 0}#balance-compra-content .bc-compact-costs span{display:flex;gap:8px;flex-wrap:wrap}#balance-compra-content .bc-brief{display:block!important}#balance-compra-content .bc-brief>span{display:block;margin:5px 0}#balance-compra-content .bc-brief>.badge{display:inline-block;width:auto}#balance-compra-content .bc-card{padding:24px;margin:0}#balance-compra-content .bc-head{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap}#balance-compra-content .bc-head h2{font-size:20px;margin:0 0 8px}#balance-compra-content .bc-alert{padding:12px 16px;background:#e5b83b18;border-left:3px solid #e5b83b;color:var(--amber,#e5b83b);margin:18px 0;border-radius:6px}#balance-compra-content .bc-meta{margin:16px 0;color:var(--text2)}#balance-compra-content .bc-comparison{display:grid;grid-template-columns:1fr 1fr;gap:18px}#balance-compra-content .bc-comparison section{padding:22px;border-radius:14px;border:1px solid var(--border2);background:var(--bg3)}#balance-compra-content .bc-comparison .bc-after{border-color:#46b78c;background:#46b78c10}#balance-compra-content .bc-comparison h3{margin:0;font-size:18px}#balance-compra-content .bc-comparison p{color:var(--text3);margin:7px 0 22px}#balance-compra-content .bc-amount{display:flex;flex-direction:column;gap:7px;min-width:0}#balance-compra-content .bc-amount>span{color:var(--text2);font-size:13px}#balance-compra-content .bc-amount>strong{font-size:clamp(21px,2.5vw,32px);font-variant-numeric:tabular-nums;overflow-wrap:anywhere}#balance-compra-content .bc-amount>small{color:var(--text3);line-height:1.5}#balance-compra-content .bc-margin{display:flex;justify-content:space-between;align-items:center;margin:20px 0;font-size:16px}#balance-compra-content .bc-margin strong{font-size:28px}#balance-compra-content .bc-improvement{display:grid;grid-template-columns:1fr 1fr;gap:20px;padding:22px;background:#36b87818;border:1px solid #36b87866;border-radius:14px;margin-top:18px;color:#64dba1}#balance-compra-content .bc-improvement>div:last-child{display:flex;flex-direction:column;gap:6px;justify-content:center}#balance-compra-content .bc-improvement>div:last-child>strong{font-size:30px}#balance-compra-content .bc-loss{background:#df565618;color:#ff9292;border-color:#df5656}#balance-compra-content .bc-cost-title{margin:26px 0 14px}#balance-compra-content .bc-costs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}#balance-compra-content .bc-costs .bc-amount{padding:18px;background:var(--bg3);border-radius:12px;border-top:3px solid var(--blue,#6f9fea)}#balance-compra-content .bc-costs .bc-amount>strong{font-size:23px}#balance-compra-content .bc-footnote{font-size:12px;line-height:1.6;color:var(--text3);margin-bottom:0}@media(max-width:650px){#balance-compra-content .bc-comparison,#balance-compra-content .bc-costs,#balance-compra-content .bc-improvement{grid-template-columns:1fr}#balance-compra-content .bc-card{padding:16px}}#page-balancecompra .btn-primary{background:var(--green-bg);color:var(--green);border:1px solid var(--green);box-shadow:none}#page-balancecompra .btn-primary:hover{filter:brightness(1.15)}#page-balancecompra .btn:focus-visible{outline:2px solid var(--blue);outline-offset:3px}#balance-compra-content .bc-toolbar{display:flex;justify-content:space-between;align-items:center;gap:16px;flex-wrap:wrap;padding:16px 18px;border-left:3px solid var(--blue)}#balance-compra-content .bc-toolbar h2{font-size:17px;margin:0 0 6px}#balance-compra-content .bc-toolbar p{margin:4px 0;font-size:12px;color:var(--text3)}#balance-compra-content .bc-toolbar-actions{display:flex;gap:8px;flex-wrap:wrap}#balance-compra-content .bc-toolbar-actions .btn{font-size:12px;padding:8px 12px}#balance-compra-content .bc-toolbar-actions .bc-joint{background:var(--blue-bg,var(--bg3));color:var(--blue);border-color:var(--blue)}#balance-compra-content .bc-card{padding:14px}#balance-compra-content .bc-head{gap:8px}#balance-compra-content .bc-head h2{font-size:16px;margin:0 0 3px;overflow-wrap:anywhere}#balance-compra-content .bc-head span{font-size:11px;color:var(--text3)}#balance-compra-content .bc-head .btn{padding:7px 11px;font-size:12px}#balance-compra-content .bc-alert{padding:6px 10px;margin:9px 0;font-size:11px}#balance-compra-content .bc-meta{margin:7px 0;font-size:11px}#balance-compra-content .bc-comparison{gap:10px}#balance-compra-content .bc-comparison section{padding:10px 12px;border-radius:9px}#balance-compra-content .bc-comparison h3{font-size:13px}#balance-compra-content .bc-comparison p{font-size:11px;margin:3px 0 8px}#balance-compra-content .bc-amount{gap:2px}#balance-compra-content .bc-amount>span{font-size:11px}#balance-compra-content .bc-amount>strong{font-size:20px}#balance-compra-content .bc-amount>small,#balance-compra-content .bc-comparison section>small{font-size:10px}#balance-compra-content .bc-margin{margin:7px 0;font-size:11px}#balance-compra-content .bc-margin strong{font-size:16px}#balance-compra-content .bc-improvement{padding:9px 12px;gap:10px;margin-top:9px;border-radius:9px}#balance-compra-content .bc-improvement>div:last-child{gap:2px;font-size:11px}#balance-compra-content .bc-improvement>div:last-child>strong{font-size:18px}#balance-compra-content .bc-cost-title{margin:11px 0 7px;font-size:13px}#balance-compra-content .bc-costs{gap:8px}#balance-compra-content .bc-costs .bc-amount{padding:8px 10px;border-radius:8px;border-top-width:2px}#balance-compra-content .bc-costs .bc-amount>strong{font-size:16px}#balance-compra-content .bc-footnote{font-size:10px;line-height:1.4;margin:8px 0 0}#exterior-user-lists{padding:16px 18px;border-left:3px solid var(--green)}#exterior-user-lists .card-head{display:flex;gap:10px;flex-wrap:wrap;margin-bottom:8px}#exterior-user-lists .card-title{font-size:15px;text-transform:none;letter-spacing:0;font-weight:700;color:var(--text);margin-right:auto}#exterior-user-lists>p{margin:5px 0 10px;line-height:1.4}@media(max-width:650px){#balance-compra-content .bc-toolbar-actions{width:100%}#balance-compra-content .bc-toolbar-actions .btn{flex:1}#balance-compra-content .bc-amount>strong{font-size:18px}}</style><div class="card bc-toolbar"><div><h2>Compras · preparar y seguir</h2><p>'+active+' en curso · '+finished+' completadas · '+lists.filter(function(l){return !!l.simuladorParaguay;}).length+' con simulación</p><p>Cada pedido reúne productos y gastos, conservando su destino.</p></div><div class="bc-toolbar-actions"><button class="btn btn-primary bc-joint" onclick="ocNuevaCompraConjunta()"><i class="ti ti-files" aria-hidden="true"></i> Reunir ventas</button><button class="btn btn-primary" onclick="ocNuevaCompraStock()"><i class="ti ti-plus" aria-hidden="true"></i> Compra para stock</button></div></div><div style="display:grid;grid-template-columns:minmax(0,1fr);gap:18px">'+(lists.length?lists.map(function(list){
      var bucket=balancePurchaseBucket(list),section=bucket==='completed'?'Compras completadas':'Compras en curso';
      var header=section!==lastSection?'<h3 style="grid-column:1/-1;margin:10px 0 0">'+section+'</h3>':'';lastSection=section;
      var m=balanceIndicadores(list), pct=function(v){return v===null?'—':v.toLocaleString('es-AR',{maximumFractionDigits:2})+'%';};
      var content;
      var statusOnly=exteriorDraftStatus(list),cardSimulator=exteriorCardSimulator(list),needsDraftDetail=['draft','discarded','committed'].includes(statusOnly)&&!(exteriorCardSimulators.has(list.fbKey)&&sameReadContext(exteriorCardSimulators.get(list.fbKey).context)&&!exteriorCardSimulators.get(list.fbKey).error);
      var sim=cardSimulator||list.simuladorParaguay, rows=[...(sim?.rows||[]),...(sim?.extras||[])].filter(function(r){return Number(r.qty)>0;});
      var confirmed=!!list.compraConfirmacion || !!list.ordenesIds?.length || list.estado==='reservada', received=bucket==='completed', interrupted=list.compraConfirmacion?.estado==='pendiente';
      var stage=received?2:confirmed&&!interrupted?1:0, status=bucket==='discarded'?'Preparación descartada':bucket==='active'&&balanceFinalizado(list)?'Preparación por revisar':received?'Compra cerrada':interrupted?'Confirmación pendiente':confirmed?'Pedido confirmado':'En preparación';
      var preview=bucket==='active'&&!confirmed&&statusOnly!=='committed'&&statusOnly!=='discarded'?liveSavingsPreview(sim):sim;
      var saved=preview?.result;
      var total=saved?.orderTotal!=null&&Number.isFinite(Number(saved.orderTotal))?Number(saved.orderTotal):null, expenses=saved?.logistics!=null&&Number.isFinite(Number(saved.logistics))?Number(saved.logistics):null;
      var providers=[...new Set(rows.map(function(r){return r.provider;}).filter(Boolean))];
      var progress='<div class="bc-progress" aria-label="Estado de la compra">'+['Preparación','Compra cerrada'].map(function(label,index){var step=received?1:0;return '<span style="color:var(--'+(index<=step?'green':'text3')+')">'+(index<step?'✓ ':index===step?'● ':'')+label+'</span>';}).join('<span aria-hidden="true"> → </span>')+'</div>';
      if(bucket==='discarded')progress='<p class="bc-progress">Preparación descartada · historial conservado</p>';
      var dates=purchaseListDates(list);
      var brief='<div class="bc-brief"><span class="badge '+(stage?'b-green':'b-amber')+'">'+status+'</span><span class="bc-meta-dates"><span>Inicio <strong>'+esc(dates.start)+'</strong></span>'+(dates.ordered&&!interrupted?'<span>Confirmado <strong>'+esc(dates.ordered)+'</strong></span>':'')+'</span><span class="bc-meta-products">'+rows.length+' productos'+(providers.length?'<small>'+esc(providers.join(' · '))+'</small>':'')+'</span><strong style="display:block;color:var(--green);font-size:22px;margin:8px 0">'+(total===null?'Total por completar':(preview.complete?'Total del pedido: ':'Total parcial: ')+money(total))+'</strong><span>Entrega: '+(sim?(sim.chosen==='onsite'?'Ir a buscar':'Recibir con envío'):'Por definir')+'</span></div>';
      var savings={USD:0,ARS:0,missing:0};rows.forEach(function(r){if(r.method==='stock')return;var c=r.method==='exterior'?'USD':'ARS',initial=r.reference;if(!initial||initial.currency!==c||!Number.isFinite(Number(initial.amount))){savings.missing++;return;}savings[c]+=((Number(initial.amount)||0)-(Number(r.agreed)||0))*Number(r.qty);});
      var detail=total===null?'<p>Continuá la preparación para completar productos y gastos.</p>':'<div class="bc-compact-costs"><span>Productos <strong>'+money(total-(expenses||0))+'</strong></span><span>Gastos <strong>'+(expenses===null?'Por completar':money(expenses))+'</strong></span>'+(savings?'<span>'+(savings.USD<0||savings.ARS<0?'Diferencia del proveedor':'Ahorro del proveedor')+' <strong>'+['USD','ARS'].filter(function(c){return savings[c]!==0;}).map(function(c){return c+' '+Number(savings[c]).toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2});}).join(' · ')+(savings.USD===0&&savings.ARS===0?'Sin diferencia':'')+'</strong>'+(savings.missing?' · comparación parcial':'')+'</span>':'')+(list.origen!=='stock_paraguay'&&m?'<span>Margen proyectado <strong>'+pct(m.margin)+'</strong></span>':'')+'</div>';
      var localSaving=purchaseLocalSavings(preview),benefitRate=Number(sim?.parameters?.usd)||0,benefitNegative=localSaving.savingARS!==null&&localSaving.savingARS<0;
      var benefit='<aside class="bc-benefit" style="color:var(--'+(localSaving.savingARS===null?'amber':benefitNegative?'red':'green')+')"><small>'+(benefitNegative?'MAYOR COSTO FRENTE A COMPRA LOCAL':'AHORRO TOTAL FRENTE A COMPRA LOCAL')+'</small><strong>'+(localSaving.savingARS===null?'Por completar':benefitRate?'USD '+(localSaving.savingARS/benefitRate).toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2}):money(localSaving.savingARS))+'</strong>'+(localSaving.savingARS!==null&&benefitRate?'<span>≈ '+money(localSaving.savingARS)+'</span>':'')+'<small>'+(localSaving.missing?'Falta la referencia local de '+localSaving.missing+' productos':localSaving.savingARS===null?(sim?.pending?.length?'Revisá las cantidades pendientes':'Completá los costos del pedido'):'Costo local de referencia menos costo final con gastos')+'</small>'+purchaseSavingsInfo(preview)+'</aside>';
      content='<div class="bc-overview">'+brief+benefit+'</div>'+progress+'<details class="bc-cost-detail"><summary>Ver detalle de costos</summary>'+detail+'</details>';
      if(needsDraftDetail)content='<p role="status">'+(exteriorCardSimulators.get(list.fbKey)?.error?'No se pudo verificar la preparación. Volvé a abrirla antes de continuar.':'Preparación guardada · cargando detalle…')+'</p>';
      const trash=(list.cancelacionExteriorPendiente||!materialListLocked(list)&&bucket==='active')?'<button class="btn btn-sm" style="position:absolute;top:4px;right:4px;color:var(--red);width:36px;height:36px;padding:0;display:flex;align-items:center;justify-content:center;flex-shrink:0" title="Eliminar preparación" aria-label="Eliminar preparación" onclick="ocEliminarPreparacionExterior(\''+attr(list.fbKey)+'\',this)"><i class="ti ti-trash" aria-hidden="true" style="font-size:18px;line-height:1;margin:0;display:block"></i></button>':'';
      return header+'<article class="card bc-card" data-exterior-draft-key="'+esc(list.fbKey)+'" style="position:relative"><div class="bc-head" style="display:grid;grid-template-columns:minmax(0,1fr);align-items:start;padding-right:32px;min-height:30px"><div><h2>'+esc(balancePurchaseTitle(list))+'<button type="button" data-rename-list class="btn btn-sm btn-icon" title="Editar nombre de la lista" aria-label="Editar nombre de la lista" onclick="ocRenombrarCompra(\''+attr(list.fbKey)+'\')"><i class="ti ti-pencil" aria-hidden="true"></i></button></h2><span>'+esc(list.numero)+' · '+esc(list.estado||'preparacion')+'</span></div>'+trash+'</div>'+content+'<div class="bc-prepare-action" style="display:flex;justify-content:flex-end;margin-top:8px"><button class="btn btn-primary" onclick="abrirBalanceCompra(\''+attr(list.fbKey)+'\')">'+(bucket==='discarded'?'Ver preparación descartada':bucket==='active'&&balanceFinalizado(list)?'Revisar preparación':received?'Ver compra':interrupted?'Revisar confirmación':confirmed?'Ver pedido y recepción':'Continuar preparación')+' →</button></div></article>';

    }).join(''):'<p>No hay listas de compra con origen exterior aplicado. Las compras locales quedan fuera de este balance por ahora.</p>')+'</div>';
    var discovery=[...exteriorDraftStatusViews.values()].filter(entry=>sameReadContext(entry.context)).map(entry=>[entry.known,entry.error,entry.status]),signature=markup+JSON.stringify(discovery);
    if(target._svExteriorMarkup===signature&&sameReadContext(target._svExteriorContext)&&target.querySelector('.bc-fold-active')){watchExteriorDraftCards(target);return;}
    var next=document.createElement('div');next.innerHTML=markup;collapseExteriorSections(next,opened,active,finished);exteriorStatusNotice(next);
    commitExteriorBalance(target,next);target._svExteriorMarkup=signature;target._svExteriorContext=captureReadContext();wirePurchaseSavingsInfo(target);watchExteriorDraftCards(target);applyCommercialPending();
  }

  function jointEligible(list){
    var discardedPending=!!list&&exteriorDraftStatus(list)==='discarded'&&['preparacion','borrador'].includes(list.estado);
    if(!list||list.splitBase||list.splitManifest||list.compraConjuntaId||list.origen==='conjunta'||list.stockExistenteReservado||!list.ventaFbKey||materialListLocked(list)||balanceFinalizado(list)&&!discardedPending)return false;
    var sale=saleRef(list.ventaFbKey);
    return !!sale&&!['instalado','con_garantia'].includes(String(sale.estadoInst||'').trim().toLowerCase());
  }
  function jointSaleFingerprint(sale){return JSON.stringify({items:sale&&sale.items||[],total:sale&&sale.total||0,descuento:sale&&sale.descuento||0});}
  function openGatherSources(preparationKey,onSaved){
    var source=window.SVPurchaseGatherSourceClient, gather=window.SVPurchaseGatherSources;
    if(source?.available()!==true||!gather)return false;
    var context=captureReadContext();
    function current(){return sameReadContext(context)&&window.currentRole==='admin'&&!!window.permisoModulo?.('balancecompra');}
    if(!current())return false;
    gather.open({source,current,preparationKey,onSaved:async function(result){
      if(!current())return;
      onSaved?.();
      await openMaterialList({fbKey:result.preparationKey});
    }});
    return true;
  }
  window.ocNuevaCompraConjunta=async function(){
    if(openGatherSources(null))return;
    if(!window.permisoModulo||!window.permisoModulo('balancecompra')||state.releasingDiscardedSales||cancellationsInFlight.size)return;
    var candidates=state.lists.filter(jointEligible),modal=ensureModal('oc-joint','900px'),body=document.getElementById('oc-joint-body');
    document.getElementById('oc-joint-title').textContent='Una compra · varias ventas';
    body.innerHTML='<p>Elegí qué ventas vas a comprar juntas. Podés sumar extras para stock dentro de la compra.</p><p>Los precios negociados se conservan. Los gastos del viaje o envío se cargan una sola vez en la compra conjunta.</p>'+candidates.map(function(l,i){return '<label style="display:flex;align-items:center;gap:14px;padding:16px;border-bottom:1px solid var(--border)"><input type="checkbox" data-joint="'+i+'"><span><strong>'+esc(l.ventaId)+' · '+esc(l.cliente)+'</strong><br><small>'+esc(l.numero)+' · '+(l.items||[]).filter(function(x){return x.incluir&&x.cantidadComprar>0;}).length+' productos pendientes</small></span></label>';}).join('')+'<p role="status" data-joint-status></p><button class="btn btn-primary" data-joint-create>Preparar compra conjunta</button>';
    modal.style.display='flex';
    body.querySelector('[data-joint-create]').onclick=async function(){var button=this;button.disabled=true;try{var ids=Array.from(body.querySelectorAll('[data-joint]:checked')).map(function(el){return candidates[Number(el.dataset.joint)].fbKey;});if(ids.length<2)throw Error('Elegí al menos dos ventas para reunir.');var key='CJ_'+Date.now()+'_'+Math.random().toString(36).slice(2,8),error='';
      var claim=await window.SVOperationalWrites.multi('listas_materiales',ids.concat(key),function(all){var selected=ids.map(function(id){return all[id];});if(selected.some(function(l){return !jointEligible(l);})||new Set(selected.map(function(l){return l&&l.ventaFbKey;})).size!==selected.length){error='Una preparación cambió, fue agrupada o su venta ya está instalada. Reabrí la selección.';return;}
        var sources=[],items=[],savedRows=[],extras=[],documents={};selected.forEach(function(l,index){l=JSON.parse(JSON.stringify(l));var id=ids[index],sale=saleRef(l.ventaFbKey)||{};syncListItemsWithSale(l,sale);var source={listId:id,ventaId:l.ventaId||'',ventaFbKey:l.ventaFbKey,cliente:l.cliente||'',revenue:Number(window._rentIngresoNetoVenta(sale))||0,baseline:Number(window._rentCostoVenta(sale))||0,saleFingerprint:jointSaleFingerprint(sale)};sources.push(source);
          (l.items||[]).forEach(function(item){var copy=JSON.parse(JSON.stringify(item)),oldKey=[item.productoKey||item.codigo,item.linea,item.proveedorKey||item.proveedor].join('|');copy.linea=id+':'+item.linea;copy.sourceListId=id;copy.saleLabel=source.ventaId+' · '+source.cliente;items.push(copy);var saved=(l.simuladorParaguay&&l.simuladorParaguay.rows||[]).find(function(r){return r.key===oldKey;});if(saved)savedRows.push(Object.assign({},saved,{key:[copy.productoKey||copy.codigo,copy.linea,copy.proveedorKey||copy.proveedor].join('|'),sourceListId:id,saleLabel:copy.saleLabel}));});
          extras=extras.concat(l.simuladorParaguay&&l.simuladorParaguay.extras||[]);Object.assign(documents,l.comprobantesCompra||{});
        });
        all[key]={numero:key,origen:'conjunta',cliente:sources.length+' ventas',estado:'preparacion',sources:sources,items:items,ordenesIds:[],fecha:today(),ts:Date.now(),usuario:window.currentUser||'Sistema',comprobantesCompra:documents,simuladorParaguay:{version:5,rows:savedRows,extras:extras,parameters:{revenue:sources.reduce(function(a,x){return a+x.revenue;},0),baseline:sources.reduce(function(a,x){return a+x.baseline;},0),retained:''},complete:false}};
        ids.forEach(function(id){all[id].compraConjuntaId=key;});return all;
      },{purchaseChange:{kind:'joint-create',jointKey:key}});if(!claim.committed)throw Error(error||'No se pudo reunir las ventas.');var all=claim.snapshot.val();ids.forEach(function(id){var l=state.lists.find(function(x){return x.fbKey===id;});if(l)l.compraConjuntaId=key;});var joint=Object.assign({fbKey:key},all[key]);if(!state.lists.some(function(l){return l.fbKey===key;}))state.lists.push(joint);modal.style.display='none';renderBalanceCompra();await openMaterialList(joint);
    }catch(e){var message=e.svOperationalPhase==='read'?'No se pudo consultar una preparación. Revisá tu acceso a Compras.':e.svOperationalPhase==='verification'?'No se pudo confirmar el resultado. Conservá la selección y volvé a comprobar antes de crear otra compra.':e.svOperationalPhase==='write'&&e.svOperationalOutcome==='rejected'?'No se pudo reunir las preparaciones. No se guardaron cambios; conservá la selección y revisá tu acceso.':e.svOperationalPhase==='write'?'No se pudo confirmar el guardado. Conservá la selección y verificá el resultado antes de repetir.':e.message;body.querySelector('[data-joint-status]').textContent=message;}finally{button.disabled=false;}};
  };
  async function deleteDiscardedPreparation(list,context){
    if(!sameReadContext(context)||window.currentRole!=='admin')throw Error('La sesión cambió. Volvé a abrir Compras.');
    await detail(PATH_LISTS,list.fbKey);if(!sameReadContext(context))throw Error('La sesión cambió.');
    await commercialRun('discard-preparation',{listKey:list.fbKey},PATH_LISTS+'/'+list.fbKey);
    if(!sameReadContext(context))throw Error('La sesión cambió.');
    if(list.origen==='venta'){var fresh=await detail(PATH_LISTS,list.fbKey);if(!sameReadContext(context))throw Error('La sesión cambió.');Object.assign(list,fresh);for(var field of ['simuladorParaguay','comprobantesCompra','preparacionExteriorEliminada','nombreLista'])if(!Object.hasOwn(fresh,field))delete list[field];state.lists=state.lists.map(row=>row.fbKey===list.fbKey?list:row);}
    else state.lists=state.lists.filter(row=>row.fbKey!==list.fbKey);
  }
  async function restoreDiscardedJointSources(list,context){
    function check(){if(!sameReadContext(context)||window.currentRole!=='admin'||!window.permisoModulo?.('balancecompra'))throw Error('La sesión cambió. Volvé a abrir Reunir ventas.');}
    function keep(value){var at=state.lists.findIndex(row=>row.fbKey===value.fbKey);if(at<0)state.lists.push(value);else state.lists[at]=value;return value;}
    check();var parent=await detail(PATH_LISTS,list.fbKey);check();
    var discarded=await captureExteriorDraft(parent.fbKey);check();
    if(!(discarded.discarded===true||discarded.draft?.status==='discarded')||parent.origen!=='conjunta')throw Error('La preparación no está descartada. No se liberaron ventas.');
    if(!parent.splitManifest){await commercialRun('joint-split',{listKey:parent.fbKey},PATH_LISTS+'/'+parent.fbKey);check();parent=await detail(PATH_LISTS,parent.fbKey);check();}
    if(!parent.desagrupada||!parent.splitManifest||!Array.isArray(parent.sources))throw Error('No se confirmó la separación. Volvé a abrir Reunir ventas para verificarla.');
    keep(parent);
    var ids=parent.sources.map(source=>source.listId),stockKey=parent.splitManifest.stockKey;
    if(stockKey)ids.push(stockKey);
    for(var id of ids){
      var child=await detail(PATH_LISTS,id);check();
      if(child.compraConjuntaId)throw Error('La venta sigue agrupada. Volvé a abrir Reunir ventas.');
      if(child.splitBase){
        if(child.splitBase.jointKey!==parent.fbKey)throw Error('Cambió la agrupación de la venta. No se modificó.');
        await commercialRun('materialize-split',{listKey:id,sourceRevision:child.splitBase.revision,sourceOperation:child.splitBase.operationId},PATH_LISTS+'/'+id);check();
        child=await detail(PATH_LISTS,id);check();
      }
      if(child.compraConjuntaId||child.splitBase)throw Error('La venta sigue pendiente de liberar. Volvé a abrir Reunir ventas.');
      keep(child);
      if(id===stockKey){var draft=await captureExteriorDraft(id);check();if(!draft.discarded&&draft.draft?.status!=='discarded')await runExteriorDirect('discardDraft',child,undefined,draft.revision);check();}
    }
    Object.assign(list,parent);return parent;
  }
  window.ocNuevaCompraStock=async function(){
    if(!window.permisoModulo||!window.permisoModulo('balancecompra'))return;
    var uid=window.currentUserUid,role=window.currentRole,route=window.location?.hash,activeBefore=state.activeList,finish=window.SisVentas?.carga?.mostrar?.('Creando preparación…');
    try{
      if(!window.SVOperationalWrites?.purchaseCreateStock)throw Error('Recargá para crear la preparación de compra.');
      var created=await window.SVOperationalWrites.purchaseCreateStock({fecha:today(),usuario:window.currentUser||'Sistema'});
      if(uid!==window.currentUserUid||role!==window.currentRole||route!==window.location?.hash||!window.permisoModulo('balancecompra')||state.activeList!==activeBefore||document.querySelector('.modal-overlay.open, .modal-overlay[style*="display: flex"], .modal-overlay[style*="display:flex"]'))return;
      var list=Object.assign({},created.value,{fbKey:created.key}),index=state.lists.findIndex(x=>x.fbKey===list.fbKey);if(index<0)state.lists.push(list);else state.lists[index]=list;
      renderBalanceCompra();await openMaterialList(list);
    }catch(error){if(uid===window.currentUserUid&&role===window.currentRole&&route===window.location?.hash)window.notify?.(window.SVGuardedWrites?.errorMessage(error)||error.message);}
    finally{if(typeof finish==='function')finish();}
  };
  window.renderBalanceCompra=renderBalanceCompra;
  window.abrirBalanceCompra=async function(key){
    if(!window.permisoModulo || !window.permisoModulo('balancecompra'))return;
    await openMaterialList(key);
    if(state.activeList && state.activeList.fbKey===key && !document.getElementById('py-planner')) await window.ocAbrirSimuladorParaguay();
  };

  function renderMetrics() {
    if (!purchasePageVisible('ordenes')) return;
    renderPageShell();
    var month = today().slice(0, 7);
    var orders = state.orders.filter(function (o) { return o.estado !== 'cancelada' && String(o.fecha || '').slice(0, 7) === month; });
    var total = orders.reduce(function (s, o) { return s + (parseFloat(o.total ?? o.monto) || 0); }, 0);
    var inv = Object.values(state.inventory || {});
    var set = function (id, value) { var el = document.getElementById(id); if (el) el.textContent = value; };
    set('oc2-total', state.started&&!state.loaded.ordenes?(state.errors.ordenes?'—':'…'):money(total));
    set('oc2-buy', state.started&&!state.loaded.inventario_operativo?(state.errors.inventario_operativo?'—':'…'):inv.reduce(function (s, i) { return s + (parseFloat(i.enCompra) || 0); }, 0));
    set('oc2-general', state.started&&!state.loaded.inventario_operativo?(state.errors.inventario_operativo?'—':'…'):inv.reduce(function (s, i) { return s + (parseFloat(i.general) || 0); }, 0));
    // El procedimiento anterior se conserva solamente como respaldo de datos.
    // Ya no aparece ni interviene en las métricas del circuito operativo.
  }

  function syncOrdersTab(tab) {
    document.querySelectorAll('.oc2-tab').forEach(function (button) { button.classList.toggle('active', button.dataset.tab === tab); });
    var orders = document.getElementById('oc2-orders');
    var lists = document.getElementById('oc2-lists');
    var searchbar = document.getElementById('oc2-product-searchbar');
    if (searchbar) searchbar.style.display = tab === 'orders' ? 'flex' : 'none';
    if (orders) orders.style.display = tab === 'orders' ? '' : 'none';
    if (lists) lists.style.display = tab === 'lists' ? '' : 'none';
  }

  function showOrdersTab(tab) {
    state.activeTab = tab === 'lists' ? 'lists' : 'orders';
    renderPageShell();
    syncOrdersTab(state.activeTab);
    if (tab === 'lists') renderLists(); else renderOrders();
  }

  function renderAll() {
    renderPageShell();
    renderMetrics();
    renderOrders();
    renderLists();
  }

  var orderDetailOrigin = null;
  var orderDetailHistory = false;
  function closeOrderDetail(fromHistory) {
    var modal = document.getElementById('oc-order-modal');
    if (!modal || modal.style.display === 'none' || !modal.getClientRects().length) return false;
    modal.style.display = 'none';
    if(cancellationDialog?.order===state.activeOrder)closeCancellationDeclaration(true);
    state.refreshReceiptView=null;
    state.activeOrder=null;
    var ownsEntry=orderDetailHistory;orderDetailHistory=false;
    if (ownsEntry && fromHistory !== true && window.history && window.history.state && window.history.state.svPurchaseOrderDetail) window.history.back();
    if (typeof window.svSincronizarPilaModales === 'function') window.svSincronizarPilaModales();
    var origin = orderDetailOrigin;
    if (origin && origin.isConnected && typeof origin.focus === 'function') origin.focus({preventScroll:true});
    return true;
  }

  function receiptAmounts(order) {
    function amount(value){
      return (typeof value==='number'||(typeof value==='string'&&/^\d+(?:\.\d+)?$/.test(value)))&&Number.isFinite(Number(value))&&Number(value)>=0?money(Number(value)):'—';
    }
    var html='<strong>Importe de la orden: '+amount(order.total??order.monto)+'</strong>';
    if(order.totalRealRecibido!=null){
      var label=order.estado==='cancelada'?'Recepción histórica':'Total recibido a costo real';
      html+='<div>'+label+': <strong>'+amount(order.totalRealRecibido)+'</strong></div>';
    }
    return html;
  }
  async function openOrder(key) {
    var order = state.orders.find(function (o) { return o.fbKey === key || o.numero === key; });
    if (!order && !/^[A-Za-z0-9_-]{1,128}$/.test(String(key||''))) return;
    const opening=++state.detailEpoch,context=captureReadContext(),captures=new Map();
    const orderKey=order?order.fbKey:key,path=PATH_ORDERS+'/'+orderKey;
    state.resumeReceiptView=null;
    window.SVReceiptBootstrapV4?.bind(window)?.observeConditional?.();
    try{order=await detail(PATH_ORDERS,orderKey,captures);}catch(error){
      if(opening===state.detailEpoch&&sameReadContext(context))window.notify(error.message);
      return;
    }
    if(opening!==state.detailEpoch||!sameReadContext(context)||order.fbKey!==orderKey)return;
    // Publish only the snapshot belonging to the winning detail, even for two reads of the same key.
    const snapshot=captures.get(path);
    if(snapshot)commercialSnapshots.set(path,snapshot);
    else commercialSnapshots.delete(path);
    state.orders=state.orders.map(function(row){return row.fbKey===order.fbKey?order:row;});window.ordenesData=state.orders;
    state.activeOrder = JSON.parse(JSON.stringify(order));
    const bootstrap=window.SVReceiptBootstrapV4?.bind(window),display=state.activeOrder;
    if(state.receiptBusy&&bootstrap?.openHistorical){
      // Retire the previous handle now. Only remount the view when the earlier action has settled.
      bootstrap.openHistorical(null);
      state.resumeReceiptView=()=>{
        if(state.activeOrder===display&&opening===state.detailEpoch&&sameReadContext(context)&&
           commercialSnapshots.get(path)===snapshot)bootstrap.openHistorical(snapshot);
      };
    }else bootstrap?.openHistorical?.(snapshot);
    var modal = ensureModal('oc-order-modal', '980px');
    if(!orderDetailHistory)orderDetailOrigin = document.activeElement;
    var panel = modal.querySelector('.modal'), close = modal.querySelector('.modal-head button');
    panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-labelledby','oc-order-modal-title');
    close.setAttribute('aria-label','Cerrar detalle de orden');close.removeAttribute('onclick');close.onclick=function(){closeOrderDetail();};
    if (window.history && typeof window.history.pushState === 'function' && !orderDetailHistory) {
      window.history.pushState(Object.assign({},window.history.state||{},{svPurchaseOrderDetail:String(order.fbKey||order.numero)}),'');
      orderDetailHistory=true;
    }
    modal.onkeydown=function(event){
      if(event.key!=='Tab')return;
      var controls=Array.from(modal.querySelectorAll('button:not([disabled]),input:not([disabled]),select:not([disabled]),a[href],[tabindex="0"]')).filter(function(el){return el.getClientRects().length;});
      var first=controls[0],last=controls[controls.length-1];
      if(event.shiftKey && (document.activeElement===first || !modal.contains(document.activeElement))){event.preventDefault();last?.focus();}
      else if(!event.shiftKey && (document.activeElement===last || !modal.contains(document.activeElement))){event.preventDefault();first?.focus();}
    };
    document.getElementById('oc-order-modal-title').innerHTML = '<i class="ti ti-shopping-cart" style="margin-right:7px"></i>' + esc(order.numero || 'Orden') + ' · ' + esc(orderProviderSummary(order));
    var body = document.getElementById('oc-order-modal-body');
    var legacyPending=!!(order.recepcionPendiente||order.cancelacionPendiente||order.generacionPendiente);
    var editableReceipt = !legacyPending && order.estado !== 'recibida' && order.estado !== 'cancelada' && purchaseActionAllowed('receipt',{orderKey:order.fbKey});
    var hasReceipts = (order.items || []).some(function (item) { return (parseFloat(item.cantidadRecibida) || 0) > 0; });
    var editableReconciliation = !legacyPending && hasReceipts && order.estado !== 'cancelada' && purchaseActionAllowed('order-reconcile',{orderKey:order.fbKey});
    var editableOrder = !legacyPending && !hasReceipts && order.estado !== 'recibida' && order.estado !== 'cancelada' && purchaseActionAllowed('edit-order',{orderKey:order.fbKey});
    body.innerHTML = '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">' + statusBadge(order.estado,order.anulada) + (order.ventaId ? '<span class="badge b-blue">Destino: ' + esc(order.ventaId) + ' · ' + esc(order.cliente || '') + '</span>' : '<span class="badge b-green">Destino: stock general</span>') + '</div>' +
      (editableReceipt?'<div role="status" data-receipt-unavailable hidden>La recepción no está disponible en esta sesión. Podés consultar la orden.</div>':'') +
      '<div data-receipt-help style="font-size:11px;color:var(--text3);margin-bottom:10px">En cada material indicá el proveedor efectivo, el costo real y la cantidad recibida. La diferencia se calcula mientras escribís.</div>' +
      '<div class="table-wrap"><table id="oc-order-items-table" data-sv-column-key="ordenes:detalle-conciliacion"><thead><tr><th>Material</th><th class="tr">Ordenado</th><th class="tr">Recibido</th><th class="tr">Pendiente</th><th>Proveedor real</th><th class="tr">Compra presup.</th><th class="tr">Compra real</th><th class="tr">Resultado</th>' + (editableReceipt ? '<th class="tr">Recibir ahora</th>' : '') + '</tr></thead><tbody>' +
      (order.items || []).map(function (item, index) {
        var product = findProduct(item);
        var thumbnail = productThumbnail(item, product);
        var ordered = parseFloat(item.cantidadOrdenada || item.cantidad) || 0;
        var received = parseFloat(item.cantidadRecibida) || 0;
        var pending = Math.max(0, window.SVCommercialMoney ? window.SVCommercialMoney.quantitySum([ordered, -received]) : ordered - received);
        var budgetUnit = parseFloat(item.costoUnitarioPresupuestado || item.costoUnitario) || 0;
        var actualUnit = parseFloat(item.ultimoCostoReal || item.costoUnitarioReal) || 0;
        var itemProviderKey = item.proveedorFinalKey || order.proveedorFinalKey || order.proveedorKey || '';
        var itemProviderName = item.proveedorFinal || order.proveedorFinal || order.proveedor || '';
        var providerCell = (editableReceipt || editableReconciliation) ? '<select class="search-input oc-item-provider" style="min-width:170px"><option value="">— Elegir proveedor —</option>' + providerSelectOptions(itemProviderKey, itemProviderName) + '</select>' : esc(itemProviderName || 'Sin informar');
        var purchaseUrl = safeProviderUrl(item.proveedorUrl);
        return '<tr data-order-index="' + index + '" data-budget-unit="' + budgetUnit + '"><td><div style="display:flex;align-items:center;gap:10px;min-width:0">' + thumbnail + '<div style="min-width:0"><strong>' + esc(item.codigo || '') + '</strong><div style="font-size:12px">' + esc(item.descripcion || '') + '</div>' + (purchaseUrl ? '<a href="' + attr(purchaseUrl) + '" target="_blank" rel="noopener" style="display:inline-block;margin-top:4px;font-size:11px;color:var(--blue)"><i class="ti ti-external-link"></i> Abrir link de compra</a>' : '') + '</div></div></td><td class="tr">' + ordered + '</td><td class="tr" style="color:var(--green)">' + received + '</td><td class="tr" style="color:var(--amber)">' + pending + '</td><td>' + providerCell + '</td><td class="tr">' + money(budgetUnit) + '<small style="display:block;color:var(--text3)">por unidad</small></td><td class="tr">' + ((editableReceipt || editableReconciliation) ? '<input class="search-input oc-real-cost" type="number" min="0" step="0.01" value="' + (actualUnit || budgetUnit) + '" oninput="ocActualizarResultadoCompra(this)" style="width:110px;text-align:right">' : (actualUnit ? money(actualUnit) : '—')) + '</td><td class="tr oc-purchase-difference">' + purchaseDifferenceLabel(budgetUnit, actualUnit) + '</td>' + (editableReceipt ? '<td class="tr"><input class="search-input oc-receive-now" type="text" inputmode="' + (/^unidad(?:es)?$/i.test(String(item.unidad || 'Unidad').trim()) ? 'numeric' : 'decimal') + '" value="0" style="width:82px;text-align:right"></td>' : '') + '</tr>';
      }).join('') + '</tbody></table></div>' +
      '<div style="display:flex;justify-content:space-between;gap:8px;margin-top:14px;flex-wrap:wrap"><div>' + receiptAmounts(order) + '<div style="font-size:11px;color:var(--text3)">Los productos recibidos ingresan al disponible. La entrega a una OT descuenta la cantidad entregada.</div></div><div style="display:flex;gap:7px;flex-wrap:wrap">' +
        (hasReceipts ? '<button class="btn" onclick="ocImprimirOrdenActual()"><i class="ti ti-file-description"></i> Ver comprobante</button>' : '') +
        (editableReconciliation ? '<button class="btn btn-primary" data-purchase-kind="order-reconcile" onclick="ocGuardarConciliacionActual()"><i class="ti ti-device-floppy"></i> Guardar cambios</button>' : '') +
        (editableOrder ? '<button class="btn" data-purchase-kind="edit-order" onclick="ocEditarOrdenActual()"><i class="ti ti-edit"></i> Editar</button>' : '') +
        (order.cancelacionPendiente ? '<button class="btn" data-purchase-kind="order-status" data-purchase-status="cancelada" onclick="ocCambiarEstadoOrden(\'cancelada\')">Reintentar cancelación pendiente</button>' : '') +
        (order.estado === 'borrador' ? '<button class="btn" data-purchase-kind="order-status" data-purchase-status="enviada" onclick="ocCambiarEstadoOrden(\'enviada\')"><i class="ti ti-send"></i> Marcar enviada</button>' : '') +
        (editableReceipt ? '<button class="btn btn-primary" data-purchase-kind="receipt" onclick="ocRegistrarRecepcion()"><i class="ti ti-package-import"></i> Registrar recepción</button>' : '') +
        (!legacyPending&&purchaseActionAllowed('receipt',{orderKey:order.fbKey})?'<button hidden style="display:none" class="btn" data-receipt-verify="true" data-purchase-kind="receipt" onclick="ocVerificarRecepcion()">Verificar recepción</button>':'') +
        (order.estado !== 'cancelada' && order.estado !== 'recibida' ? '<button class="btn" style="color:var(--red)" data-purchase-kind="order-status" data-purchase-status="cancelada" onclick="ocCambiarEstadoOrden(\'cancelada\')">Cancelar</button>' : '') +
        (order.estado==='borrador'?'<button class="btn" style="color:var(--red)" data-purchase-kind="order-delete" onclick="ocEliminarOrdenActual()"><i class="ti ti-trash"></i> Eliminar borrador</button>':'') +
        (['recibida','recepcion_parcial'].includes(order.estado)?'<button class="btn" style="color:var(--red)" '+(cancellationAvailable()?'':'disabled title="La anulación todavía no está disponible en esta sesión"')+' data-purchase-kind="order-cancel-received" onclick="ocAnularOrdenActual()">Anular compra</button>':'') +
      (hasReceipts&&cancellationAvailable()?'<button class="btn" data-purchase-kind="order-cancel-received" onclick="ocVerificarAnulacionRecepcion()">Verificar anulación</button>':'')+
      '</div></div>';
    const displayedOrder=state.activeOrder;
    state.refreshReceiptView=function(){
      if(state.activeOrder!==displayedOrder||legacyPending)return;
      const ready=!!receiptSession&&receiptSessionDatabase===window.fbDB;
      const allowed=purchaseActionAllowed('receipt',{orderKey:order.fbKey});
      const verify=body.querySelector('[data-receipt-verify]');
      if(verify){
        verify.hidden=!ready||!allowed;
        // La clase btn fija display aun cuando el control tiene hidden.
        verify.style.display=verify.hidden?'none':'';
      }
      if(!editableReceipt)return;
      const unavailable=!ready||!allowed;
      const notice=body.querySelector('[data-receipt-unavailable]');
      if(notice)notice.hidden=ready||!allowed;
      const help=body.querySelector('[data-receipt-help]');
      if(help)help.hidden=unavailable;
      const exclusive='.oc-receive-now, [onclick="ocRegistrarRecepcion()"]'+(editableReconciliation?'':', .oc-real-cost, .oc-item-provider');
      body.querySelectorAll(exclusive).forEach(control=>{
        if(unavailable&&!control.disabled){
          control.dataset.receiptUnavailable='true';control.disabled=true;
        }else if(!unavailable&&control.dataset.receiptUnavailable==='true'&&!state.receiptBusy&&!body._ocPending&&!control.dataset.purchasePendingDisabled){
          delete control.dataset.receiptUnavailable;control.disabled=false;
        }
      });
    };
    body.querySelectorAll('.oc-receive-now').forEach(function(input){
      window.SVInventoryBalance?.limitInput(input, input.getAttribute('inputmode') === 'numeric');
    });
    if(legacyPending){body.querySelectorAll('button[onclick]').forEach(button=>{if(!/ocImprimirOrdenActual/.test(button.getAttribute('onclick')||''))button.disabled=true;});var recovery=document.createElement('p');recovery.setAttribute('role','status');recovery.textContent='Hay una operación anterior sin terminar. ';var verify=document.createElement('button');verify.type='button';verify.className='btn btn-primary';verify.dataset.purchaseJournal='true';verify.dataset.purchaseKind='recover-journal';verify.textContent='Verificar operación pendiente';verify.onclick=recoverLegacyOrder;recovery.appendChild(verify);body.prepend(recovery);}
    modal.style.display = 'flex';applyCommercialPending();
    close.focus({preventScroll:true});
    setTimeout(function () {
      if (window.SisVentas && typeof window.SisVentas.prepareResizablePage === 'function') window.SisVentas.prepareResizablePage(modal);
    }, 0);
  }

  async function recoverLegacyOrder(){
    var order=state.activeOrder;if(!order||!requirePurchaseAction('recover-journal',{target:'order',key:order.fbKey}))return;
    try{await commercialBusy('journalRecoveryBusy','[data-purchase-journal]',()=>commercialRun('recover-journal',{target:'order',key:order.fbKey},PATH_ORDERS+'/'+order.fbKey));if(state.activeOrder===order)await openOrder(order.fbKey);window.notify('Operación anterior verificada.');}catch(error){window.notify(error.message);}
  }
  async function changeOrderStatus(status){
    var order=state.activeOrder;if(!order||!requirePurchaseAction('order-status',{orderKey:order.fbKey,status:status}))return;if(status==='cancelada'&&!await window.svConfirm('¿Cancelar cantidades pendientes? Lo recibido conserva su destino.'))return;
    if(!requirePurchaseAction('order-status',{orderKey:order.fbKey,status:status})||state.activeOrder!==order)return;
    try{await commercialBusy('orderStatusBusy','#oc-order-modal [onclick*="ocCambiarEstadoOrden"]',()=>commercialRun('order-status',{orderKey:order.fbKey,status},PATH_ORDERS+'/'+order.fbKey));if(state.activeOrder===order)await openOrder(order.fbKey);}catch(error){window.notify(error.message);}
  }

  function syncSalePurchaseCosts(order, movements, complete) {
    if (!order.ventaFbKey || !window.fbDB || typeof window.fbRunTransaction !== 'function') return Promise.resolve();
    return window.fbRunTransaction(window.fbRef(window.fbDB, 'sisventas/ventas/' + order.ventaFbKey), function (sale) {
      if (!sale || sale.eliminado || sale.anulada || sale.anulado) throw new Error('La venta no está disponible. La recepción queda pendiente para revisar su destino.');
      if(order.receiptOperation){sale.recepcionesAplicadas=sale.recepcionesAplicadas||{};if(sale.recepcionesAplicadas[order.receiptOperation])return sale;sale.recepcionesAplicadas[order.receiptOperation]=Date.now();}
      var items = Array.isArray(sale.items) ? sale.items : [];
      movements.forEach(function (movement) {
        var orderItem = movement.item || {};
        var code = String(orderItem.codigo || '').trim().toUpperCase();
        var index=window.SVPurchaseReceiptCosts.resolve(items,orderItem);
        items[index]=window.SVPurchaseReceiptCosts.apply(items[index],orderItem,movement,window.obtenerCostoItemVenta);

      });
      sale.items = items;
      sale.costoTotal = items.reduce(function (sum, item) {
        var qty = parseFloat(item.qty || item.cantidad) || 1;
        return sum + (parseFloat(item.costoTotalCompra) || (parseFloat(item.costoUnitarioCompra) || 0) * qty);
      }, 0);
      var base = typeof window._rentIngresoNetoVenta==='function'?Number(window._rentIngresoNetoVenta(sale))||0:parseFloat(sale.subtotal)||parseFloat(sale.total)||0;
      sale.margenPct = base > 0 ? ((base - sale.costoTotal) / base) * 100 : 0;
      sale.compraEstado = complete ? 'recibida_parcial_o_total' : 'recepcion_parcial';
      sale.conciliacionCompraActualizadaEn = Date.now();
      sale.conciliacionCompraActualizadaPor = window.currentUser || 'Sistema';
      return sale;
    }).then(function(result){if(!result||!result.committed)throw new Error('No se confirmó la actualización de la venta. Reintentá la recepción pendiente.');return result;});
  }

  async function saveActiveReconciliation(){
    var order=state.activeOrder;if(!order||!requirePurchaseAction('order-reconcile',{orderKey:order.fbKey}))return;
    try{var changes=Array.from(document.querySelectorAll('#oc-order-modal-body tr[data-order-index]')).filter(row=>Number(order.items[Number(row.dataset.orderIndex)]?.cantidadRecibida)>0).map(row=>({index:Number(row.dataset.orderIndex),unitCost:Number(row.querySelector('.oc-real-cost')?.value),providerKey:row.querySelector('.oc-item-provider')?.value||''}));
      if(!changes.length)throw Error('No hay productos recibidos para conciliar.');
      await commercialBusy('reconciliationBusy','#oc-order-modal [onclick*="ocGuardarConciliacionActual"]',()=>commercialRun('order-reconcile',{orderKey:order.fbKey,changes},PATH_ORDERS+'/'+order.fbKey));if(state.activeOrder===order)await openOrder(order.fbKey);window.notify('Costos conciliados.');
    }catch(error){window.notify(error.message);}
  }

  function printActiveOrder() {
    var order = state.activeOrder;
    if (!order) return;
    var hasReconciliation = (order.items || []).some(function (item) { return (parseFloat(item.cantidadCostoReal) || 0) > 0; });
    if (!hasReconciliation) { if (typeof window.notify === 'function') window.notify('Primero registrá la conciliación de la compra'); return; }
    var rows = (order.items || []).map(function (item) {
      var qty = parseFloat(item.cantidadCostoReal || item.cantidadRecibida) || 0;
      var budgetUnit = parseFloat(item.costoUnitarioPresupuestado || item.costoUnitario) || 0;
      var realUnit = parseFloat(item.costoUnitarioReal || item.ultimoCostoReal) || 0;
      return '<tr><td><strong>' + esc(item.codigo || '—') + '</strong></td><td>' + esc(item.descripcion || '') + '</td><td>' + esc(item.proveedorFinal || 'Sin informar') + '</td><td class="num">' + qty + '</td><td class="num">' + money(budgetUnit) + '</td><td class="num">' + money(realUnit) + '</td><td class="num"><strong>' + money(qty * realUnit) + '</strong></td><td class="result">' + purchaseDifferenceLabel(budgetUnit * qty, realUnit * qty).replace(/(\$[\d.,]+)/g,'<span class="amount">$1</span>') + '</td></tr>';
    }).join('');
    var logoUrl = typeof window.logoImpresionActualUrl === 'function' ? window.logoImpresionActualUrl() : '';
    var logo = logoUrl ? '<img src="' + attr(logoUrl) + '" alt="Nixa">' : '<strong class="brand">NIXA</strong>';
    var fileName = String(order.numero || 'orden-compra').replace(/[^a-z0-9_-]+/gi, '-') + '-conciliacion.pdf';
    var printLayout = window.SVPrintLayout;
    var printLayoutMarkup = printLayout ? '<style>' + printLayout.css() + '</style><script>' + printLayout.source() + '</script>' : '';
    var html = '<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(order.numero || 'Orden de compra') + '</title><style>*{box-sizing:border-box}body{font-family:Arial,sans-serif;color:#202938;margin:0;background:#eef2f7}.sheet{width:794px;min-height:1123px;margin:24px auto;padding:32px;background:#fff;box-shadow:0 8px 28px rgba(15,23,42,.14)}header{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:3px solid #202938;padding-bottom:18px;margin-bottom:24px}header img{max-width:150px;max-height:70px;object-fit:contain}.brand{font-size:26px}.doc{text-align:right}.doc h1{font-size:22px;margin:0 0 5px}.meta{display:grid;grid-template-columns:1fr;gap:12px;margin-bottom:22px}.box{border:1px solid #d7dde7;border-radius:8px;padding:12px}.box small{display:block;color:#708097;text-transform:uppercase;font-size:10px;margin-bottom:5px}table{width:100%;border-collapse:collapse;font-size:10px;table-layout:auto}th{background:#202938;color:#fff;text-align:left;padding:8px 6px}td{padding:9px 6px;border-bottom:1px solid #e3e7ee;overflow-wrap:break-word;word-break:break-word}.num{text-align:right;white-space:nowrap;overflow-wrap:normal;word-break:normal;font-variant-numeric:tabular-nums}.amount,.total strong{display:inline-block;white-space:nowrap;overflow-wrap:normal;word-break:normal}.result{text-align:right}.total{text-align:right;margin-top:16px;font-size:14px}.foot{margin-top:44px;border-top:1px solid #d7dde7;padding-top:10px;color:#708097;font-size:10px}.actions{position:sticky;bottom:0;display:flex;justify-content:center;gap:8px;padding:14px;background:rgba(238,242,247,.96)}button{border:0;border-radius:7px;padding:9px 16px;color:#fff;font-weight:600;cursor:pointer}.print{background:#1e293b}.download{background:#2563eb}.share{background:#16a34a}@media(max-width:840px){.sheet{margin:0;box-shadow:none;transform-origin:top left}}header,.meta,.total,.foot{break-inside:avoid;page-break-inside:avoid}header>*,.box{min-width:0;overflow-wrap:break-word;word-break:break-word}h1{break-after:avoid-page}thead{display:table-header-group}tfoot{display:table-row-group}tr{break-inside:avoid;page-break-inside:avoid}@media print{@page{size:A4 portrait;margin:8mm}body{background:#fff}.sheet{width:100%;min-height:0;margin:0;padding:0;box-shadow:none}.actions{display:none}}</style><script src="https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js"><\/script>' + printLayoutMarkup + '</head><body><main class="sheet" id="oc-comprobante"><header>' + logo + '<div class="doc"><h1>CONCILIACIÓN DE COMPRA</h1><strong>' + esc(order.numero || '—') + '</strong><div>' + fmtDate(order.fecha) + '</div></div></header><div class="meta"><div class="box"><small>Destino</small><strong>' + esc(order.ventaId ? (order.ventaId + ' · ' + (order.cliente || '')) : 'Stock general') + '</strong></div></div><table><colgroup><col style="width:9%"><col style="width:24%"><col style="width:13%"><col style="width:6%"><col style="width:12%"><col style="width:12%"><col style="width:13%"><col style="width:11%"></colgroup><thead><tr><th>Código</th><th>Producto / material</th><th>Proveedor final</th><th class="num">Cantidad</th><th class="num">Presup.</th><th class="num">Real</th><th class="num">Subtotal real</th><th class="num">Resultado</th></tr></thead><tbody>' + rows + '</tbody></table><div class="total">Presupuestado recibido: <strong>' + money(order.totalPresupuestadoRecibido) + '</strong> · Compra real: <strong>' + money(order.totalRealRecibido) + '</strong></div><div class="foot">Comprobante interno de conciliación · Generado por SisVentas</div></main><div class="actions"><button class="print" onclick="imprimirOrden(this)">Imprimir</button><button class="download" onclick="crearPdf(false,this)">Descargar PDF</button><button class="share" onclick="crearPdf(true,this)">Compartir PDF</button></div><script>async function imprimirOrden(boton){boton.disabled=true;try{if(window.SVPrintLayout)await window.SVPrintLayout.ready(document);window.focus();window.print()}catch(error){alert(error.message||error)}finally{boton.disabled=false}}async function crearPdf(compartir,boton){var original=boton.textContent;try{boton.disabled=true;boton.textContent="Generando PDF...";if(typeof html2pdf!=="function")throw new Error("No se pudo cargar el generador de PDF");if(!window.SVPrintLayout)throw new Error("Actualizá la página para generar el PDF");var contenido=document.getElementById("oc-comprobante").cloneNode(true);contenido.style.minHeight="0";contenido.style.height="auto";contenido.style.margin="0";contenido.style.boxShadow="none";var blob=await window.SVPrintLayout.pdf(contenido,{margin:[6,6,6,6],widthPx:794,atomicSelectors:"tr,thead,img,svg,canvas,header,.meta,.total,.foot",filename:' + JSON.stringify(fileName) + ',image:{type:"jpeg",quality:.98},html2canvas:{scale:2,useCORS:true,backgroundColor:"#fff",windowWidth:794},jsPDF:{unit:"mm",format:"a4",orientation:"portrait"}});if(compartir&&navigator.share){var archivo=new File([blob],' + JSON.stringify(fileName) + ',{type:"application/pdf"});if(!navigator.canShare||navigator.canShare({files:[archivo]})){await navigator.share({files:[archivo],title:"Conciliación de compra"});return}}var url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=' + JSON.stringify(fileName) + ';a.click();setTimeout(function(){URL.revokeObjectURL(url)},60000)}catch(e){if(e&&e.name!=="AbortError")alert(e.message||e)}finally{boton.disabled=false;boton.textContent=original}}<\/script></body></html>';
    var printWindow = window.open('', '_blank');
    if (!printWindow) { if (typeof window.notify === 'function') window.notify('El navegador bloqueó la ventana de impresión'); return; }
    printWindow.document.open(); printWindow.document.write(html); printWindow.document.close();
  }

  function registerReceipt() {
    var order = state.activeOrder;
    if (!order || !order.fbKey) return;
    if(!requirePurchaseAction('receipt',{orderKey:order.fbKey}))return;
    if(order.recepcionPendiente){finishReceipt(order,[]).catch(function(e){window.notify(e.message);});return;}
    var rows = Array.from(document.querySelectorAll('#oc-order-modal-body tr[data-order-index]'));
    var movements = [], issues = [];
    rows.forEach(function (row) {
      var index = parseInt(row.dataset.orderIndex, 10);
      var input = row.querySelector('.oc-receive-now');
      var costInput = row.querySelector('.oc-real-cost');
      var providerSelect = row.querySelector('.oc-item-provider');
      var providerOption = providerSelect && providerSelect.options[providerSelect.selectedIndex];
      var raw = String(input?.value ?? '').trim();
      var whole = /^unidad(?:es)?$/i.test(String(order.items[index].unidad || 'Unidad').trim());
      var qty = Number(raw.replace(',', '.'));
      var invalidQuantity = !(whole ? /^\d*$/ : /^\d*(?:[,.]\d{0,2})?$/).test(raw) || !Number.isFinite(qty);
      var realUnitCost = costInput ? parseFloat(costInput.value) || 0 : 0;
      var providerName = providerOption ? (providerOption.dataset.name || providerOption.textContent || '').trim() : '';
      var providerKey = providerSelect ? providerSelect.value : '';
      var item = order.items[index];
      var ordered = parseFloat(item.cantidadOrdenada || item.cantidad) || 0;
      var pending = Math.max(0, ordered - (parseFloat(item.cantidadRecibida) || 0));
      var received = parseFloat(item.cantidadRecibida) || 0;
      if (Number.isFinite(qty) && qty > 0 && (window.SVCommercialMoney ? window.SVCommercialMoney.quantitySum([received, qty]) > ordered : qty > pending)) invalidQuantity = true;
      var reason = invalidQuantity ? 'Revisá la cantidad recibida y el saldo pendiente.'
        : qty > 0 && !providerKey ? 'Elegí el proveedor real del material recibido.'
        : qty > 0 && !(realUnitCost > 0) ? 'Indicá el costo unitario real del material recibido.' : '';
      if (reason) {
        var product = [item.codigo, item.descripcion || item.nombre].filter(Boolean).join(' · ');
        issues.push('Ítem '+(index+1)+(product?' ('+product+')':'')+': '+reason);
      }
      if (qty > 0) movements.push({ index: index, item: item, qty: qty, costoUnitarioReal: realUnitCost, proveedor: providerName, proveedorKey: providerKey });
    });
    if (issues.length) { window.notify('No se guardó la recepción. '+issues.join(' ')); return; }
    if (!movements.length) { if (typeof window.notify === 'function') window.notify('Indicá qué cantidades llegaron'); return; }
    var context=captureReadContext(),session=receiptSession;
    finishReceipt(order,movements).catch(function(error){
      if(state.activeOrder!==order||!sameReadContext(context)||session!==receiptSession||!purchaseActionAllowed('receipt',{orderKey:order.fbKey}))return;
      if(error?.committed===true&&error.code==='SV_OC_RECEIPT_CLEANUP_REQUIRED'){
        window.notify('Recepción confirmada. Falta limpiar el pendiente local. Usá Verificar recepción sin volver a registrar.');
        return;
      }
      var uncertain=['SV_OC_RECEIPT_UNCONFIRMED','SV_OC_RECEIPT_CLEANUP_REQUIRED'].includes(error?.code)||(approvedReceiptInstalled&&['SV_PURCHASE_APPROVAL_PENDING','SV_PURCHASE_REQUEST_UNCONFIRMED'].includes(error?.code));
      var verifyLabel='Verificar recepción';
      if(approvedReceiptInstalled&&uncertain&&window.SVPurchaseCommercial?.hasPending?.()){
        state.commercialUncertain=true;applyCommercialPending();
        verifyLabel='Verificar guardado';
      }
      if(typeof window.notify==='function')window.notify(uncertain?'Recepción sin confirmar. Usá '+verifyLabel+' para revisar esta misma operación. No se reenvió.':error.message);
    });
  }

  var receiptSession=null,receiptSessionDatabase=null,approvedReceiptInstalled=false;
  function installReceiptSession(ports){
    if(approvedReceiptInstalled||state.receiptBusy)throw Error('No se puede sustituir el servicio de recepción activo.');
    if(typeof window.SVPurchaseOrderReceiptSession?.create!=='function'||typeof ports?.readFresh!=='function'||typeof ports?.compareAndUpdate!=='function')throw Error('Faltan los puertos de recepción condicional.');
    var database=window.fbDB;
    var installed=window.SVPurchaseOrderReceiptSession.create(Object.assign({},ports,{database:database,activeDatabase:()=>window.fbDB,sessionStorage:window.sessionStorage,
      capture:function(){var context=captureReadContext();if(!sameReadContext(context))throw Error('La sesión cambió.');return Object.assign({},context,{epoch:context.sessionEpoch,name:window.currentUser||context.uid});},
      current:context=>sameReadContext(context)&&(!ports.sessionCurrent||ports.sessionCurrent()),canReceive:()=>purchaseActionAllowed('receipt')}));
    receiptSession=installed;receiptSessionDatabase=database;state.refreshReceiptView?.();return installed;
  }
  function installApprovedReceiptSession(historical,localCurrent){
    if(state.receiptBusy||receiptSession)throw Error('Ya hay un servicio de recepción instalado.');
    var commercial=window.SVPurchaseCommercial,database=window.fbDB;
    if(!database||typeof commercial?.capture!=='function'||typeof commercial.execute!=='function'||typeof commercial.resolveReceipt!=='function')throw Error('Falta el escritor comercial de recepción.');
    var handles=new WeakMap(),installed;
    function check(context){
      localCurrent?.();
      if(receiptSession!==installed||database!==window.fbDB||!sameReadContext(context))throw Error('La sesión cambió.');
    }
    installed=Object.freeze({
      async prepare({orderKey,expectedRevision,lines}){
        var context=captureReadContext();check(context);
        if(historical){
          historical.guard(orderKey);
          lines=lines.map(({index,quantity,unitCost,providerKey})=>({index,quantity,unitCost,providerKey}));
        }
        var path='sisventas/ordenes/'+orderKey;
        var snapshot=historical?commercialSnapshots.get(path):await commercial.capture(path);check(context);
        if(!snapshot||historical&&state.purchaseCommercialPending)throw Error('Volvé a abrir la orden antes de recibir.');
        if((snapshot.value._svReadRevision??0)!==expectedRevision)throw Error('La orden cambió. Volvé a abrirla.');
        var handle=Object.freeze({});
        handles.set(handle,{context,snapshot,input:{orderKey,lines:structuredClone(lines)},
          view:historical?state.activeOrder:null,opening:historical?state.detailEpoch:null});
        return handle;
      },
      async commit(handle){
        var saved=handles.get(handle);
        if(!saved)throw Error('Volvé a revisar la recepción.');
        handles.delete(handle);check(saved.context);
        if(historical){
          check(saved.context);
          historical.guard(saved.input.orderKey);
          if(state.purchaseCommercialPending||saved.snapshot!==commercialSnapshots.get(PATH_ORDERS+'/'+saved.input.orderKey))
            throw Error('La orden cambió. Volvé a abrirla.');
        }
        var receipt;
        try{
          receipt=await commercial.execute('receipt',saved.input,saved.snapshot,historical?()=>{
            check(saved.context);historical.guard(saved.input.orderKey);
            if(saved.view!==state.activeOrder||saved.opening!==state.detailEpoch||
               state.purchaseCommercialPending||saved.snapshot!==commercialSnapshots.get(PATH_ORDERS+'/'+saved.input.orderKey))
              throw Error('La orden cambió. Volvé a abrirla.');
          }:undefined,localCurrent);
        }catch(error){
          if(historical&&['SV_OC_EXCLUSION_UNAVAILABLE','SV_PURCHASE_NOT_READY'].includes(error?.code))historical.unavailable();
          throw error;
        }
        check(saved.context);
        if(receipt?.committed!==true)throw Error('La recepción sigue sin confirmarse.');
        return {status:'committed'};
      },
      async resolve(orderKey){
        var context=captureReadContext();check(context);
        if(historical)historical.guard(orderKey);
        var result=await commercial.resolveReceipt(orderKey);check(context);return result;
      }
    });
    receiptSession=installed;receiptSessionDatabase=database;approvedReceiptInstalled=true;state.refreshReceiptView?.();return installed;
  }
  function uninstallReceiptSession(installed){
    if(!installed||installed!==receiptSession)return false;
    receiptSession=null;receiptSessionDatabase=null;approvedReceiptInstalled=false;
    state.refreshReceiptView?.();return true;
  }
  function currentReceiptSession(){
    if(!receiptSession||receiptSessionDatabase!==window.fbDB)throw Object.assign(Error('La recepción directa todavía no está habilitada. Falta la escritura condicional.'),{code:'SV_OC_RECEIPT_NOT_READY'});
    return receiptSession;
  }
  async function resolveReceiptForOrder(order,context){
    if(!purchaseActionAllowed('receipt',{orderKey:order?.fbKey}))throw purchaseActionError('receipt');
    var result=await currentReceiptSession().resolve(order.fbKey);
    if(!sameReadContext(context)||!purchaseActionAllowed('receipt',{orderKey:order.fbKey}))throw Object.assign(Error('La sesión o el permiso cambió.'),{code:'SV_OC_RECEIPT_SESSION'});
    if(result.status==='unknown'&&result.reason==='origin')throw Object.assign(Error('No se pudo verificar el origen de la recepción. Conservamos el intento. Volvé a verificar sin reenviar.'),{code:'SV_OC_RECEIPT_UNCONFIRMED'});
    if(result.status==='unknown')throw Object.assign(Error('La recepción sigue sin confirmarse. Verificá esta misma operación; no se reenvió.'),{code:'SV_OC_RECEIPT_UNCONFIRMED'});
    if(result.status!=='none'&&result.status!=='committed'&&result.status!=='rejected')throw Error('El resultado de recepción necesita revisión.');
    return result;
  }
  async function verifyOrderReceipt(){
    var order=state.activeOrder;
    if(!order||!requirePurchaseAction('receipt',{orderKey:order.fbKey}))return;
    var context=captureReadContext(),session=receiptSession;
    function current(){
      return state.activeOrder===order&&session===receiptSession&&sameReadContext(context)&&purchaseActionAllowed('receipt',{orderKey:order.fbKey});
    }
    try{
      return await commercialBusy('receiptBusy','[data-receipt-verify]',async()=>{
        var result=await resolveReceiptForOrder(order,context);
        if(!current())return;
        if(result.status==='committed'){
          closeOrderDetail();
          window.notify(result.reversed===true?'La recepción se registró y después se anuló. No se reenvió.':'Recepción confirmada. Volvé a abrir la orden para ver su estado.');
        }else window.notify(result.status==='rejected'?'La recepción no se guardó. Revisá los datos antes de confirmar otra vez.':'No hay una recepción pendiente de esta cuenta.');
        return result;
      });
    }catch(error){if(current())window.notify(error.message);throw error;}
  }
  async function finishReceipt(order,movements){
    if(!purchaseActionAllowed('receipt',{orderKey:order?.fbKey}))throw purchaseActionError('receipt');
    if(state.orderDeletePending||state.orderAnnulSending||state.orderAnnulUnconfirmed&&state.orderAnnulPendingOrder===order?.fbKey)throw Error('Esperá a que termine o se verifique la anulación de la compra.');
    if(order.recepcionPendiente)throw Error('Hay una recepción histórica pendiente. Conservá esta orden para revisar esa misma operación.');
    var context=captureReadContext();if(!sameReadContext(context))throw Error('La sesión cambió.');
    var api=currentReceiptSession(),opening=state.detailEpoch;
    // La operación ya enviada puede cambiar detailEpoch al publicar su propio estado pendiente.
    function current(sent){
      return state.activeOrder===order&&(sent||opening===state.detailEpoch)&&api===receiptSession&&sameReadContext(context)&&purchaseActionAllowed('receipt',{orderKey:order.fbKey});
    }
    return commercialBusy('receiptBusy','#oc-order-modal [onclick*="ocRegistrarRecepcion"]',async()=>{
      var previous=await resolveReceiptForOrder(order,context);
      if(!current())return;
      if(previous.status==='committed'){closeOrderDetail();window.notify(previous.reversed===true?'La recepción se registró y después se anuló. No se reenvió.':'Recepción anterior confirmada. No se reenvió.');return previous;}
      if(previous.status==='rejected'){window.notify('La recepción no se guardó. Revisá los datos antes de confirmar otra vez.');return previous;}
      var lines=movements.map(m=>({index:m.index,quantity:m.qty,unitCost:m.costoUnitarioReal,providerKey:m.proveedorKey,provider:m.proveedor,expectedItem:structuredClone(m.item)}));
      var prepared=await api.prepare({orderKey:order.fbKey,expectedRevision:order._svReadRevision??0,lines:lines});
      if(!current())return;
      // One commit only. Unknown ACK stays in Session storage for resolve; no fallback.
      var result=await api.commit(prepared);
      if(result?.status!=='committed')throw Object.assign(Error('La recepción no se confirmó. Usá Verificar recepción; no repitas el envío.'),{code:'SV_OC_RECEIPT_UNCONFIRMED'});
      if(current(true)){closeOrderDetail();window.notify('Recepción registrada. Stock y costos actualizados.');}
      return result;
    });
  }

  function syncManualInputsV2() {
    document.querySelectorAll('.oc-manual-qty').forEach(function (input) {
      var item = state.manualItems[parseInt(input.dataset.index, 10)];
      if (item) item.cantidadOrdenada = Number(input.value);
    });
    document.querySelectorAll('.oc-manual-cost').forEach(function (input) {
      var item = state.manualItems[parseInt(input.dataset.index, 10)];
      if (item) item.costoUnitario = String(input.value??'').trim()==='' ? null : Number(input.value);
    });
  }

  function validateManualCostsV2() {
    var invalid=state.manualItems.findIndex(function(row){return row.costoUnitario==null||String(row.costoUnitario).trim()===''||!Number.isFinite(Number(row.costoUnitario))||Number(row.costoUnitario)<0;});
    if(invalid<0)return;
    document.querySelector('.oc-manual-cost[data-index="'+invalid+'"]')?.focus({preventScroll:true});
    var row=state.manualItems[invalid];
    var product=[row.codigo,row.descripcion||row.nombre].filter(Boolean).join(' · ');
    throw Error('No se guardó la orden. Ítem '+(invalid+1)+(product?' ('+product+')':'')+': ingresá un costo unitario válido. Puede ser cero si lo indicás expresamente.');
  }

  function renderManualItemsV2() {
    var target = document.getElementById('oc-manual-items');
    if (!target) return;
    target.innerHTML = state.manualItems.length ? state.manualItems.map(function (item, index) {
      var product = productList().find(function (entry) {
        return String(entry.fbKey || entry.codigo || '') === String(item.productoKey || item.codigo || '') ||
          (!!item.codigo && entry.codigo === item.codigo);
      });
      var imageUrl = (product && product.imagenUrl) || item.imagenUrl || '';
      var imageHtml = imageUrl
        ? '<span style="width:44px;height:44px;flex:0 0 44px;border-radius:9px;overflow:hidden;background:var(--bg3);border:0.5px solid var(--border2);display:grid;place-items:center"><img src="' + attr(imageUrl) + '" alt="" style="width:100%;height:100%;object-fit:cover" onerror="this.style.display=\'none\';this.nextElementSibling.style.display=\'grid\'"><span style="display:none;width:100%;height:100%;place-items:center;color:var(--text3)"><i class="ti ti-photo"></i></span></span>'
        : '<span style="width:44px;height:44px;flex:0 0 44px;border-radius:9px;background:var(--bg3);border:0.5px solid var(--border2);display:grid;place-items:center;color:var(--text3)"><i class="ti ti-photo"></i></span>';
      return '<div style="display:grid;grid-template-columns:minmax(180px,1fr) 82px 126px 36px;gap:9px;align-items:center;padding:10px 4px;border-bottom:0.5px solid var(--border)">' +
        '<div style="min-width:0;display:flex;align-items:center;gap:10px">' + imageHtml + '<span style="min-width:0"><strong style="font-size:12px;color:var(--blue)">' + esc(item.codigo) + '</strong><span style="display:block;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis" title="' + attr(item.descripcion) + '">' + esc(item.descripcion) + '</span></span></div>' +
        '<div><label style="font-size:9px;color:var(--text3)">CANT.</label><input class="search-input oc-manual-qty" data-index="' + index + '" type="number" min="1" value="' + item.cantidadOrdenada + '" style="width:100%;text-align:right"></div>' +
        '<div><label style="font-size:9px;color:var(--text3)">COSTO UNIT.</label><input class="search-input oc-manual-cost" data-index="' + index + '" type="number" min="0" step="0.01" placeholder="Ingresá el costo" value="' + (item.costoUnitario==null?'':attr(item.costoUnitario)) + '" style="width:100%;text-align:right"></div>' +
        '<button class="btn btn-sm btn-icon" onclick="ocQuitarItemManualV2(' + index + ')" title="Quitar"><i class="ti ti-trash"></i></button></div>';
    }).join('') : '<div style="padding:28px;text-align:center;color:var(--text3)"><i class="ti ti-package" style="display:block;font-size:26px;margin-bottom:7px"></i>Buscá arriba los materiales que necesitás comprar.</div>';
    var count = document.getElementById('oc-manual-items-count');
    if (count) count.textContent = state.manualItems.length + ' material' + (state.manualItems.length === 1 ? '' : 'es');
  }

  function openManualProductPicker(opener) {
    if(!requirePurchaseAction(state.editingOrderKey?'edit-order':'manual-order'))return;
    var provider = document.getElementById('oc-manual-provider');
    if(!provider?.value){window.notify?.('Elegí un proveedor antes de buscar.');provider?.focus();return;}
    if(typeof window.abrirSelectorProductoManual!=='function'){window.notify?.('No se pudo abrir el buscador de productos.');return;}
    var context=captureReadContext(),turn=state.epoch,rows=state.manualItems,providerKey=provider.value;
    var documentId=state.editingOrderKey||'new';
    function sameContext(){return opener.isConnected&&provider.isConnected&&provider.value===providerKey&&
      turn===state.epoch&&rows===state.manualItems&&sameReadContext(context)&&!state.manualSaveTask&&(state.editingOrderKey||'new')===documentId&&purchaseActionAllowed(state.editingOrderKey?'edit-order':'manual-order');}
    function current(){return sameContext()&&opener.getClientRects().length>0;}
    window.abrirSelectorProductoManual({opener,
      captureContext:()=>({allowed:current(),epoch:turn,uid:context.uid,role:context.role,revision:context.revision??null}),
      getContext:()=>({documentId,providerKey}),
      onEditProduct:function(productKey){
        if(!current())return false;
        if(typeof window._svOpenManualProductEditor!=='function'){window.notify?.('No se pudo abrir la edición del producto.');return false;}
        syncManualInputsV2();
        var modal=document.getElementById('oc-manual-modal');if(!modal?.isConnected)return false;
        var scrolls=[modal,...Array.from(modal.querySelectorAll?.('*')||[])].map(function(node){return {node:node,top:node.scrollTop||0,left:node.scrollLeft||0};}),returned=false;
        function restore(){
          if(returned||!sameContext()||document.getElementById('oc-manual-modal')!==modal)return false;
          returned=true;modal.style.display='flex';window.svSincronizarPilaModales?.();
          scrolls.forEach(function(saved){if(saved.node.isConnected){saved.node.scrollTop=saved.top;saved.node.scrollLeft=saved.left;}});
          opener.focus({preventScroll:true});return true;
        }
        modal.style.display='none';window.svSincronizarPilaModales?.();
        try{if(window._svOpenManualProductEditor(productKey,restore)!==true){restore();return false;}return true;}catch(error){restore();window.notify?.('No se pudo abrir la edición del producto.');return false;}
      },
      onAdd:(_item,line)=>{
        if(!current()||!line)throw Error('La orden cambió.');
        syncManualInputsV2();
        var existing=rows.find(row=>row.productoKey?row.productoKey===line.productoKey:row.codigo===line.codigo);
        if(existing)existing.cantidadOrdenada=(parseFloat(existing.cantidadOrdenada)||0)+1;
        else rows.push(line);
        renderManualItemsV2();
        if(!existing&&line.costoUnitario==null)window.requestAnimationFrame?.(function(){if(!current())return;var index=rows.indexOf(line);if(index>=0)document.querySelector('.oc-manual-cost[data-index="'+index+'"]')?.focus({preventScroll:true});});
      }
    });
  }

  function removeManualItemV2(index) {
    syncManualInputsV2();
    state.manualItems.splice(index, 1);
    renderManualItemsV2();
  }

  function openManualOrderV2() {
    if(!requirePurchaseAction('manual-order'))return;
    return renderManualOrderFormV2();
  }

  function renderManualOrderFormV2() {
    if (state.manualSavePending) { window.notify('Esperá a que termine el guardado de la orden.'); return; }
    state.manualSaveCompleted = false;
    state.editingOrderKey = null;
    state.manualItems = [];
    manualRowOrigins=new WeakMap();manualEditCapture=null;
    var modal = ensureModal('oc-manual-modal', '900px'),origin=document.activeElement;
    document.body.appendChild(modal);
    var closeManual=function(){if(state.manualSavePending)return;modal.style.display='none';window.svSincronizarPilaModales?.();if(origin?.isConnected)origin.focus({preventScroll:true});};
    var manualClose=modal.querySelector('.modal-head button');manualClose.removeAttribute('onclick');manualClose.setAttribute('aria-label','Cerrar orden manual');manualClose.onclick=closeManual;
    modal.onkeydown=function(event){if(event.key==='Escape'){event.preventDefault();event.stopPropagation();closeManual();return;}if(event.key!=='Tab')return;var controls=Array.from(modal.querySelectorAll('button:not([disabled]),input:not([disabled]),select:not([disabled]),a[href],[tabindex="0"]')).filter(node=>node.getClientRects().length),first=controls[0],last=controls[controls.length-1];if(event.shiftKey&&(document.activeElement===first||!modal.contains(document.activeElement))){event.preventDefault();last?.focus();}else if(!event.shiftKey&&(document.activeElement===last||!modal.contains(document.activeElement))){event.preventDefault();first?.focus();}};
    var shell = modal.querySelector('.modal');
    if(shell){shell.setAttribute('role','dialog');shell.setAttribute('aria-modal','true');shell.setAttribute('aria-labelledby','oc-manual-modal-title');}
    if (shell) shell.style.cssText += ';overflow:hidden;display:flex;flex-direction:column';
    var body = document.getElementById('oc-manual-modal-body');
    if (body) body.style.cssText = 'display:flex;flex-direction:column;min-height:0;height:min(68vh,620px);overflow:hidden';
    document.getElementById('oc-manual-modal-title').innerHTML = '<i class="ti ti-plus" style="margin-right:7px"></i>Nueva orden manual';
    var providerOptionsHtml = (window.proveedoresData || []).filter(function (p) { return p && p.nombre && p.activo !== false; }).sort(function (a, b) { return String(a.nombre).localeCompare(String(b.nombre)); }).map(function (p) { return '<option value="' + attr(p.fbKey || p.id || p.nombre) + '" data-name="' + attr(p.nombre) + '">' + esc(p.nombre) + '</option>'; }).join('');
    body.innerHTML = '<div style="flex:0 0 auto"><div class="form-grid"><div class="fg"><label>Proveedor</label><select class="search-input" id="oc-manual-provider"><option value="">— Seleccionar proveedor cargado —</option>' + providerOptionsHtml + '</select></div><div class="fg"><label>Fecha</label><input class="search-input" type="date" id="oc-manual-date" value="' + today() + '"></div></div>' +
      '<button type="button" class="btn" id="oc-manual-product-search" onclick="ocAbrirSelectorManual(this)">Buscar y agregar producto</button>' +
      '<div id="oc-manual-items" style="flex:1 1 auto;min-height:0;overflow:auto;padding-right:3px"></div>' +
      '<div style="flex:0 0 auto;display:flex;align-items:center;justify-content:space-between;gap:10px;padding-top:12px;margin-top:10px;border-top:0.5px solid var(--border);background:var(--bg2)"><span id="oc-manual-items-count" style="font-size:12px;color:var(--text3)">0 materiales</span><button class="btn btn-primary" id="oc-manual-save" data-purchase-kind="manual-form" onclick="ocGuardarOrdenManualV2()"><i class="ti ti-device-floppy"></i> Guardar borrador</button></div>';
    renderManualItemsV2();
    modal.style.display = 'flex';applyCommercialPending();
    setTimeout(function () { var input = document.getElementById('oc-manual-product-search'); if (input) input.focus(); }, 120);
  }

  function saveManualOrderV2(){
    if(!requirePurchaseAction(state.editingOrderKey?'edit-order':'manual-order'))return Promise.resolve();
    if(state.manualSaveCompleted)return Promise.resolve();if(state.manualSaveTask)return state.manualSaveTask;
    state.manualSaveTask=(async()=>{var uid=window.currentUserUid,epoch=state.epoch;try{syncManualInputsV2();var provider=document.getElementById('oc-manual-provider'),date=document.getElementById('oc-manual-date')?.value||today(),key=state.editingOrderKey;
      if(!provider?.value||!state.manualItems.length)throw Error('Elegí un proveedor y los productos.');
      validateManualCostsV2();
      var input={providerKey:provider.value,date,items:state.manualItems.map(row=>({productKey:row.productoKey||row.codigo,quantity:Number(row.cantidadOrdenada),unitCost:Number(row.costoUnitario)}))};
      if(key)input.orderKey=key;else input.number=nextOrderNumber();
      var rows=state.manualItems.slice(),captured=manualEditCapture;
      await commercialBusy('manualSavePending','#oc-manual-save',async()=>{
        if(key){
          if(!captured||commercialSnapshots.get(PATH_ORDERS+'/'+key)!==captured||!window.SVPurchaseSourceSnapshot?.digest)throw Error('Volvé a abrir la orden antes de editarla.');
          await Promise.all(rows.map(async(row,index)=>{var origin=manualRowOrigins.get(row);if(origin){if(origin.capture!==captured)throw Error('Volvé a abrir la orden antes de editarla.');input.items[index].sourceIndex=origin.index;input.items[index].sourceHash=await window.SVPurchaseSourceSnapshot.digest(captured.value.items[origin.index]);}else input.items[index].newRow=true;}));
          syncManualInputsV2();
          validateManualCostsV2();
          if(uid!==window.currentUserUid||epoch!==state.epoch||state.editingOrderKey!==key||manualEditCapture!==captured||commercialSnapshots.get(PATH_ORDERS+'/'+key)!==captured)throw Error('La sesión o la orden cambió. Volvé a abrirla.');
          if(state.manualItems.length!==rows.length||rows.some((row,index)=>state.manualItems[index]!==row||Number(row.cantidadOrdenada)!==input.items[index].quantity||Number(row.costoUnitario)!==input.items[index].unitCost)||provider.value!==input.providerKey||(document.getElementById('oc-manual-date')?.value||today())!==input.date)throw Error('Los datos cambiaron durante la preparación. Revisalos antes de guardar.');
        }
        await commercialRun(key?'edit-order':'manual-order',input,key?PATH_ORDERS+'/'+key:null);state.manualSaveCompleted=true;
      });if(uid!==window.currentUserUid||epoch!==state.epoch)return;document.getElementById('oc-manual-modal').style.display='none';if(key&&state.activeOrder?.fbKey===key)await openOrder(key);window.notify(key?'Orden actualizada.':'Orden creada.');
    }catch(error){window.notify(error.message);}})().finally(()=>{state.manualSaveTask=null;});return state.manualSaveTask;
  }

  function editActiveOrder() {
    if(!requirePurchaseAction('edit-order',{orderKey:state.activeOrder?.fbKey}))return;
    var order = state.activeOrder;
    if (!order || !order.fbKey) return;
    var captured=commercialSnapshots.get(PATH_ORDERS+'/'+order.fbKey);
    if(!captured||!Array.isArray(captured.value?.items)){window.notify('Volvé a abrir la orden antes de editarla.');return;}
    if ((order.items || []).some(function (item) { return (parseFloat(item.cantidadRecibida) || 0) > 0; })) {
      if (typeof window.notify === 'function') window.notify('No se puede editar una orden que ya tiene recepciones');
      return;
    }
    renderManualOrderFormV2();
    state.editingOrderKey = order.fbKey;
    manualEditCapture=captured;
    state.manualItems = JSON.parse(JSON.stringify(captured.value.items));
    state.manualItems.forEach(function(row,index){manualRowOrigins.set(row,{capture:captured,index:index});});
    document.getElementById('oc-manual-modal-title').innerHTML = '<i class="ti ti-edit" style="margin-right:7px"></i>Editar ' + esc(order.numero || 'orden de compra');
    var providerSelect = document.getElementById('oc-manual-provider');
    if (providerSelect) {
      providerSelect.value = order.proveedorKey || '';
      if (!providerSelect.value && order.proveedor) {
        var matchingOption = Array.prototype.find.call(providerSelect.options, function (option) {
          return String(option.dataset.name || option.textContent || '').trim().toLowerCase() === String(order.proveedor).trim().toLowerCase();
        });
        if (matchingOption) providerSelect.value = matchingOption.value;
      }
    }
    var dateInput = document.getElementById('oc-manual-date');
    if (dateInput) dateInput.value = order.fecha || today();
    var saveButton = document.getElementById('oc-manual-save');
    if (saveButton) saveButton.innerHTML = '<i class="ti ti-device-floppy"></i> Guardar cambios';
    renderManualItemsV2();
    applyPurchaseActionVisibility();
  }

  function unlinkDeletedOrder(order) {
    if(!window.SVPurchaseOrderLinks) return Promise.reject(new Error('No está listo el guardado seguro de vínculos. Actualizá SisVentas.'));
    return window.SVPurchaseOrderLinks.remove(window,order);
  }

  async function deleteActiveOrder() {
    var order = state.activeOrder;
    if (!order || !order.fbKey || state.orderDeletePending) return;
    if(!requirePurchaseAction('order-delete',{orderKey:order.fbKey}))return;
    if (order.recepcionPendiente || order.cancelacionPendiente || order.generacionPendiente || String(order.fbKey).startsWith('plan_')) { window.notify('Completá la recepción pendiente o cancelá la orden; conserva su trazabilidad.'); return; }
    var valid = window.svCapturarContextoOperacion ? window.svCapturarContextoOperacion() : function(){ return true; };
    if (!await window.svConfirm('¿Eliminar definitivamente '+(order.numero || 'esta orden')+' y sus vínculos? Se comprobarán juntos el stock y los costos antes de guardar.')) return;
    if (!valid() || state.activeOrder !== order) { window.notify('La pantalla o la sesión cambió. Volvé a abrir la orden.'); return; }
    if(!requirePurchaseAction('order-delete',{orderKey:order.fbKey}))return;
    var modal = document.getElementById('oc-order-modal'), button = modal && modal.querySelector && modal.querySelector('[onclick="ocEliminarOrdenActual()"]');
    var label = button && button.innerHTML;
    state.orderDeletePending = true;
    if (button) { button.disabled=true; button.textContent='Eliminando…'; }
    var confirmed = false;
    try {
      var result = await commercialRun('order-delete',{orderKey:order.fbKey},PATH_ORDERS+'/'+order.fbKey);
      if (result?.committed!==true) throw Error('No se confirmó la eliminación. La orden se conserva.');
      confirmed = true;
      if (valid() && state.activeOrder === order) {
        state.refreshReceiptView=null;state.activeOrder = null;
        if (modal) modal.style.display='none';
        window.notify('Orden eliminada. Stock, costos y vínculos actualizados juntos.');
      }
    } catch(error) {
      if (valid()) window.notify(confirmed ? 'La orden quedó eliminada. Actualizá el listado; no repitas la operación.' : 'No se pudo confirmar la eliminación: '+error.message);
    } finally {
      state.orderDeletePending = false;
      if (button && state.activeOrder === order) { button.disabled=false; button.innerHTML=label; }
    }
  }

  var cancellationPort=null,cancellationContext=null,cancellationDialog=null;
  function installCancellation(port){
    if(!port||typeof port.submit!=='function'||typeof port.resolve!=='function')throw Error('Faltan los puertos de anulación.');
    if(state.orderAnnulSending)throw Error('Hay una anulación en curso.');
    var context=captureReadContext();if(!sameReadContext(context))throw Error('La sesión cambió.');
    closeCancellationDeclaration();cancellationPort=port;cancellationContext=context;return port;
  }
  function uninstallCancellation(port){
    if(port!==cancellationPort)return false;
    closeCancellationDeclaration(true);cancellationPort=null;cancellationContext=null;if(!state.orderAnnulSending){state.orderAnnulUnconfirmed=false;state.orderAnnulPendingOrder=null;}return true;
  }
  function cancellationAvailable(){return !!cancellationPort&&sameReadContext(cancellationContext);}
  function closeCancellationDeclaration(force){
    var view=cancellationDialog;if(!view||state.orderAnnulSending&&!force)return;
    cancellationDialog=null;view.modal.style.display='none';
    if(!force&&sameReadContext(view.context)&&state.activeOrder===view.order&&view.opener?.isConnected)view.opener.focus({preventScroll:true});
  }
  function cancellationCurrent(view){return !!view&&cancellationDialog===view&&state.activeOrder===view.order&&cancellationPort===view.port&&sameReadContext(view.context)&&cancellationAvailable()&&purchaseActionAllowed('order-cancel-received',{orderKey:view.order.fbKey});}
  function cancellationResult(result){return result?.status==='committed'&&typeof result.operationId==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(result.operationId);}
  async function verifyOrderCancellation(){
    var order=state.activeOrder;if(!order||state.receiptBusy||state.orderDeletePending||state.orderAnnulSending||!requirePurchaseAction('order-cancel-received',{orderKey:order.fbKey}))return;
    if(!cancellationAvailable()){window.notify('La anulación todavía no está disponible en esta sesión.');return;}
    var context=captureReadContext(),port=cancellationPort;state.orderAnnulPendingOrder=order.fbKey;state.orderDeletePending=true;
    function current(){
      return sameReadContext(context)&&state.activeOrder===order&&port===cancellationPort&&purchaseActionAllowed('order-cancel-received',{orderKey:order.fbKey});
    }
    try{
      var result=await port.resolve(order.fbKey);
      if(!current())return;
      if(cancellationResult(result)){state.orderAnnulUnconfirmed=false;closeCancellationDeclaration();closeOrderDetail();window.notify('Anulación confirmada. Se conservó la orden y su historial.');}
      else if(result?.status==='none'){state.orderAnnulUnconfirmed=false;window.notify('No hay una anulación pendiente de esta cuenta.');}
      else{state.orderAnnulUnconfirmed=true;window.notify('Anulación sin confirmar. Verificá esta misma operación; no se reenvió.');}
      return result;
    }catch(error){if(current()){state.orderAnnulUnconfirmed=true;window.notify(error?.committed===true?'Anulación confirmada. Falta limpiar el pendiente local; no se reenvió.':'No se pudo verificar la anulación. No se reenvió. '+error.message);}}
    finally{state.orderDeletePending=false;}
  }
  function collectCancellationDeclaration(view){
    var body=view.body,kind=body.querySelector('[data-annul-kind]').value,reason=body.querySelector('[data-annul-reason]').value.trim();
    if(!['incorrect-entry','supplier-return'].includes(kind))throw Error('Elegí el motivo de la anulación.');
    if(reason.length<5||reason.length>1000)throw Error('Describí el motivo de la anulación (entre 5 y 1000 caracteres).');
    var receiptIds=Array.from(body.querySelectorAll('[data-annul-receipt]')).filter(el=>el.checked).map(el=>el.value),expectedIds=view.order.recepciones.map(r=>r.id);
    if(receiptIds.length!==expectedIds.length||receiptIds.some((id,i)=>id!==expectedIds[i]))throw Error('Revisá y seleccioná todos los comprobantes afectados.');
    var quantities=Array.from(body.querySelectorAll('[data-annul-quantity]')).map(el=>{
      var raw=String(el.value).trim().replace(',','.'),quantity=Number(raw),decimal;try{decimal=window.SVCommercialMoney.decimal(raw);}catch(_){throw Error('Ingresá cada cantidad recibida sin redondear.');}
      var index=Number(el.dataset.annulQuantity),item=view.order.items[index],expected=item?.cantidadRecibida,unit=String(item?.unidad||'Unidad').trim().toLowerCase(),whole=unit==='unidad'||unit==='unidades';
      if(!raw||!Number.isFinite(quantity)||quantity<=0||quantity!==expected||decimal.n*100n%decimal.d!==0n||whole&&decimal.n%decimal.d!==0n)throw Error('Ingresá la cantidad recibida exacta de cada material (hasta 2 decimales).');
      return {index:index,quantity:quantity};
    });
    if(!quantities.length||body.querySelector('[data-annul-custody]').checked!==true||body.querySelector('[data-annul-prior]').checked!==true)throw Error('Confirmá expresamente la custodia y que esta recepción no fue revertida.');
    return {kind:kind,reason:reason,receiptIds:receiptIds,quantities:quantities,custody:'none-affected',priorEffect:'not-reversed'};
  }
  async function submitCancellationDeclaration(){
    var view=cancellationDialog;if(state.orderAnnulSending||state.orderAnnulUnconfirmed||!cancellationCurrent(view)||state.receiptBusy||state.orderDeletePending)return;
    var declaration;try{declaration=collectCancellationDeclaration(view);}catch(error){view.status.textContent=error.message;return;}
    state.orderAnnulSending=true;state.orderDeletePending=true;state.orderAnnulPendingOrder=view.order.fbKey;view.submit.disabled=true;view.cancel.disabled=true;view.status.textContent='Enviando declaración de anulación…';
    try{
      var result=await view.port.submit({orderKey:view.order.fbKey,expectedHash:view.expectedHash,declaration:declaration});
      if(!cancellationCurrent(view))return;
      if(!cancellationResult(result))throw Error('No llegó una confirmación verificable.');
      state.orderAnnulUnconfirmed=false;closeCancellationDeclaration(true);closeOrderDetail();window.notify('Anulación confirmada. Se conservó la orden y su historial.');
      return result;
    }catch(error){
      if(cancellationCurrent(view)){
        state.orderAnnulUnconfirmed=error?.code!=='SV_OC_RECEIPT_CONFLICT';
        var incorrect=declaration.kind==='incorrect-entry';
        var originReview=incorrect && [error?.code,error?.cause?.code].includes('SV_OC_RECEIPT_ORIGIN_REVIEW');
        if(error?.committed===true)view.status.textContent='Anulación confirmada. Falta limpiar el pendiente local; usá Verificar anulación. No se reenviará.';
        else if(state.orderAnnulUnconfirmed){
          view.status.textContent=(originReview?'Revisá el ingreso, las demás recepciones y los costos de cada renglón de venta. ':'')+
            'Anulación sin confirmar. Usá Verificar anulación; no se reenviará.';
        }else{
          view.status.textContent=error.message+(incorrect?' Revisá la orden, las recepciones y los costos por renglón antes de volver a confirmar.':'');
        }
        view.verify.hidden=!state.orderAnnulUnconfirmed;
      }
    }finally{
      state.orderAnnulSending=false;state.orderDeletePending=false;
      if(cancellationDialog===view){view.submit.disabled=state.orderAnnulUnconfirmed===true;view.cancel.disabled=false;}
    }
  }
  function openCancellationDeclaration(order,captured,port,context){
    closeCancellationDeclaration();
    if(typeof window.SVInventoryBalance?.limitInput!=='function')throw Error('Recargá para completar las cantidades de la declaración.');
    if(!Array.isArray(order.items)||!Array.isArray(order.recepciones)||!order.recepciones.length||order.recepciones.some(r=>typeof r?.id!=='string')||!order.items.some(r=>r.cantidadRecibida>0))throw Error('La recepción necesita revisión antes de declarar su anulación.');
    var modal=ensureModal('oc-annul-receipt-modal','680px'),body=document.getElementById('oc-annul-receipt-modal-body'),panel=modal.querySelector('.modal'),close=modal.querySelector('.modal-head button');
    modal.setAttribute('data-sv-modal-behavior','compact');modal.setAttribute('data-sv-escape-owner','true');panel.setAttribute('data-sv-modal-behavior','compact');panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-labelledby','oc-annul-receipt-modal-title');
    document.getElementById('oc-annul-receipt-modal-title').textContent='Declarar anulación de recepción';
    body.innerHTML='<p>Revisá los comprobantes y escribí cuánto recibiste de cada producto. La anulación descontará esas cantidades del stock.</p>'+
      '<label>Motivo<select data-annul-kind><option value="">Elegí un motivo</option><option value="incorrect-entry">Ingreso registrado por error</option><option value="supplier-return">Devolución al proveedor</option></select></label>'+
      '<label>Descripción<textarea data-annul-reason maxlength="1000"></textarea></label><fieldset><legend>Comprobantes afectados</legend>'+order.recepciones.map(r=>'<label><input type="checkbox" data-annul-receipt value="'+attr(r.id)+'"> '+esc(r.id)+'</label>').join('')+'</fieldset>'+
      '<fieldset><legend>Cantidades recibidas a anular</legend>'+order.items.map((row,index)=>row.cantidadRecibida>0?'<label>'+esc(row.codigo||row.descripcion||('Material '+(index+1)))+' · recibida: '+esc(row.cantidadRecibida)+'<input type="text" inputmode="decimal" data-annul-quantity="'+index+'" value=""></label>':'').join('')+'</fieldset>'+
      '<label><input type="checkbox" data-annul-custody> Confirmo que no afecta material entregado, instalado ni en custodia.</label>'+
      '<label><input type="checkbox" data-annul-prior> Confirmo que esta recepción no fue revertida anteriormente.</label>'+
      '<p role="status" data-annul-status></p><div class="form-actions"><button type="button" class="btn" data-annul-cancel>Cancelar</button><button type="button" class="btn" data-annul-verify hidden>Verificar anulación</button><button type="button" class="btn btn-primary" data-annul-submit>Confirmar anulación</button></div>';
    for(var input of body.querySelectorAll('[data-annul-quantity]')){var row=order.items[Number(input.dataset.annulQuantity)],unit=String(row?.unidad||'Unidad').trim().toLowerCase(),whole=unit==='unidad'||unit==='unidades';input.setAttribute('inputmode',whole?'numeric':'decimal');window.SVInventoryBalance.limitInput(input,whole);}
    var view={modal:modal,body:body,order:order,port:port,context:context,expectedHash:captured.expectedHash,opener:document.activeElement,status:body.querySelector('[data-annul-status]'),submit:body.querySelector('[data-annul-submit]'),cancel:body.querySelector('[data-annul-cancel]'),verify:body.querySelector('[data-annul-verify]')};cancellationDialog=view;
    body.oninput=body.onchange=function(){
      if(!state.orderAnnulSending&&!state.orderAnnulUnconfirmed&&!view.submit.disabled)view.status.textContent='';
    };
    view.cancel.onclick=()=>closeCancellationDeclaration();view.submit.onclick=submitCancellationDeclaration;view.verify.onclick=verifyOrderCancellation;close.removeAttribute('onclick');close.onclick=()=>closeCancellationDeclaration();close.setAttribute('aria-label','Cerrar declaración de anulación');
    modal.onkeydown=function(event){
      if(event.key==='Escape'){event.preventDefault();event.stopPropagation();closeCancellationDeclaration();return;}
      if(event.key!=='Tab')return;var controls=Array.from(modal.querySelectorAll('button,input,select,textarea')).filter(el=>!el.disabled&&!el.hidden&&el.getClientRects().length),first=controls[0],last=controls[controls.length-1];
      if(event.shiftKey&&(document.activeElement===first||!modal.contains(document.activeElement))){event.preventDefault();last?.focus();}else if(!event.shiftKey&&(document.activeElement===last||!modal.contains(document.activeElement))){event.preventDefault();first?.focus();}
    };
    modal.style.display='flex';body.querySelector('[data-annul-kind]').focus({preventScroll:true});return view;
  }
  async function cancelReceivedOrder(){
    var order=state.activeOrder;if(!order||!order.fbKey||state.orderDeletePending||state.orderAnnulSending||state.receiptBusy)return;
    if(!requirePurchaseAction('order-cancel-received',{orderKey:order.fbKey}))return;
    if(!cancellationAvailable()){window.notify('La anulación todavía no está disponible en esta sesión.');return;}
    var captured=commercialSnapshots.get(PATH_ORDERS+'/'+order.fbKey);if(!captured?.value||!/^[a-f0-9]{64}$/.test(captured.expectedHash||'')){window.notify('Volvé a abrir la orden para revisar su versión antes de declarar la anulación.');return;}
    var context=captureReadContext(),port=cancellationPort;state.orderAnnulPendingOrder=order.fbKey;state.orderDeletePending=true;
    function current(){
      return sameReadContext(context)&&state.activeOrder===order&&port===cancellationPort&&purchaseActionAllowed('order-cancel-received',{orderKey:order.fbKey});
    }
    try{
      var pending=await port.resolve(order.fbKey);if(state.receiptBusy||state.orderAnnulSending||!current())return;
      if(cancellationResult(pending)){state.orderAnnulUnconfirmed=false;closeOrderDetail();window.notify('Anulación anterior confirmada. No se reenvió.');return;}
      if(pending?.status!=='none'){state.orderAnnulUnconfirmed=true;window.notify('Hay una anulación sin confirmar. Usá Verificar anulación; no se reenvió.');return;}
      state.orderAnnulUnconfirmed=false;return openCancellationDeclaration(order,captured,port,context);
    }catch(error){if(current())window.notify(error.message);}
    finally{state.orderDeletePending=false;}
  }

  function loadLegacyOrders() {
    if (typeof window.svPuedeLeerDominio === 'function' && !window.svPuedeLeerDominio('ordenes_compra')) return Promise.reject(new Error('Sin permiso para consultar órdenes anteriores.'));
    if (!window.fbDB || document.hidden === true) return Promise.reject(new Error('Volvé a abrir Compras para consultar.'));
    if (state.legacyRead) return state.legacyRead;
    var epoch = state.legacyEpoch, db = window.fbDB;
    if (typeof window.svCapturarContextoOperacion !== 'function') return Promise.reject(new Error('Actualizá SisVentas antes de consultar.'));
    var valid = window.svCapturarContextoOperacion();
    function check() {
      if (epoch !== state.legacyEpoch || db !== window.fbDB || document.hidden === true || !valid() || (typeof window.svPuedeLeerDominio === 'function' && !window.svPuedeLeerDominio('ordenes_compra'))) throw new Error('La consulta fue cancelada. Volvé a abrir Compras.');
    }
    var loading = window.SVDataReadiness && window.SVDataReadiness.beginSource('ordenes_compra');
    var pending = Promise.resolve().then(function () {
      check();return window.fbGet(window.fbRef(db, PATH_LEGACY));
    }).then(function (snap) {
      check();var data = snap.val() || {};check();
      state.legacy = Object.entries(data).map(function (entry) { return Object.assign({ fbKey: entry[0] }, entry[1] || {}); });
      if (loading) loading.ready();return state.legacy;
    }).catch(function (error) {
      if (loading) { if (epoch !== state.legacyEpoch || document.hidden === true || !valid()) loading.cancel();else loading.error(); }
      throw error;
    }).finally(function () { if (state.legacyRead === pending) state.legacyRead = null; });
    state.legacyRead = pending;return pending;
  }

  async function migrateLegacy() {
    var valid = typeof window.svCapturarContextoOperacion === 'function' && window.svCapturarContextoOperacion();
    await loadLegacyOrders();
    if (!valid || !valid()) throw new Error('La operación fue cancelada.');
    var pending = state.legacy.filter(function (o) { return !o.migradaA; });
    if (!pending.length || !await window.svConfirm('Se incorporarán ' + pending.length + ' órdenes anteriores al historial unificado. No se duplicarán en el futuro. ¿Continuar?')) return;
    if (!valid() || document.hidden === true || (typeof window.svPuedeLeerDominio === 'function' && !window.svPuedeLeerDominio('ordenes_compra'))) throw new Error('La operación fue cancelada.');
    throw Object.assign(new Error('Las órdenes del circuito anterior necesitan revisión antes de incorporarlas. No se modificó ninguna orden ni su stock.'),{code:'SV_PURCHASE_LEGACY_MIGRATION_REVIEW'});
  }

  function captureReadContext(){
    var role=window.currentRole;
    return {user:window.fbAuth?.currentUser,uid:window.currentUserUid,db:window.fbDB,role:role,sessionEpoch:window._svOperacionesSesionEpoch||0,revision:window.PERMISOS_ROLES?.[role]?.indiceRevision,valid:window.svCapturarContextoOperacion?.()};
  }
  function sameReadContext(context){
    return !!context&&!!context.user&&!!context.db&&context.user.uid===context.uid&&context.user===window.fbAuth?.currentUser&&context.uid===window.currentUserUid&&context.db===window.fbDB&&context.role===window.currentRole&&context.sessionEpoch===(window._svOperacionesSesionEpoch||0)&&context.revision===window.PERMISOS_ROLES?.[context.role]?.indiceRevision&&!window._impersonacionOriginal&&(!context.valid||context.valid());
  }
  function canReadPurchases(){return typeof window.svPuedeLeerDominio!=='function'||window.svPuedeLeerDominio('ordenes');}
  function start() {
    if(state.started){if(sameReadContext(state.readContext)&&canReadPurchases())return;retireExpiredRead();}
    var context=captureReadContext();if(!sameReadContext(context)||!canReadPurchases())return;
    state.readContext=context;state.started=true;state.commercialUncertain=!!window.SVPurchaseCommercial?.hasPending?.();var epoch=state.epoch;
    function current(){if(epoch!==state.epoch)return false;if(!sameReadContext(context)||!canReadPurchases()){retireExpiredRead();return false;}return true;}
    // Register cleanup before SDK subscription: callbacks may run synchronously.
    function attach(install,readiness){var closed=false,dispose=null;function stop(){if(closed)return;closed=true;dispose?.();readiness?.cancel();}state.stops.push(stop);try{dispose=install();if(closed)dispose?.();}catch(error){stop();throw error;}}
    if(window.SVPurchaseCommercial?.watchActive&&window.currentRole==='admin'){state.purchaseCommercialPending=true;attach(()=>window.SVPurchaseCommercial.watchActive(status=>{if(!current())return;state.purchaseCommercialPending=status.pending===true||status.error===true;applyCommercialPending();}));}
    if(!current())return;
    function failed(domain, readiness, message) {
      state.loaded[domain] = false;
      state.errors[domain] = message;
      readiness?.error();
      if (domain === 'inventario_operativo') {
        if (document.hidden) state.inventoryDeferred = true;
        refreshMaterialStock();
        window.refrescarStockOperativoCatalogo?.();
      }
      renderAll();
    }
    function subscribe(domain,receive){
      var readiness=window.SVDataReadiness?.beginSource(domain,'compras-resumen/'+domain);
      attach(()=>window.fbOnValue(window.fbRef(context.db,window.SVOperationalReadModel.index+'/'+domain),function(snapshot){
        if(!current())return;
        try{var data=window.SVOperationalReadModel.parseIndex(domain,snapshot.val());state.loaded[domain]=true;delete state.errors[domain];receive(data);if(current() && domain==='inventario_operativo')refreshMaterialStock();if(current())readiness?.ready();}
        catch(error){if(!current())return;failed(domain, readiness, error.message);}
      },function(error){if(!current())return;failed(domain, readiness, 'No se pudo cargar Compras.');}),readiness);
    }
    function records(data,previous){return Object.entries(data).map(function(entry){var prior=previous.find(function(row){return row.fbKey===entry[0];});return prior&&!prior._svSummary&&prior._svReadRevision===entry[1]._svReadRevision?prior:Object.assign({fbKey:entry[0]},entry[1]);}).sort(function(a,b){return (b.ts||0)-(a.ts||0);});}
    subscribe('ordenes',function(data){state.orders=records(data,state.orders);window.ordenesData=state.orders;renderAll();});
    if(!current())return;
    subscribe('listas_materiales',function(data){state.lists=records(data,state.lists);renderLists();});
    if(!current())return;
    subscribe('inventario_operativo',function(data){
      const valid = window.SVOTOfficeCount?.reconcileInventory?.(context,data);
      state.inventory=data;
      if (valid === false) throw Error('El stock recibido no coincide con el conteo de OT. Volvé a consultar.');
      refreshInventoryView();if(typeof window.refrescarStockOperativoCatalogo==='function')window.refrescarStockOperativoCatalogo();if(typeof window.actualizarStatProductos==='function')window.actualizarStatProductos();});
  }

  function retireExpiredRead() {
    reset();
    window._svRetirarStockDocumento?.();
  }

  function reset() {
    state.resumeReceiptView=null;
    if(cancellationPort)uninstallCancellation(cancellationPort);
    var balanceView=document.getElementById('balance-compra-content');if(balanceView){balanceView.innerHTML='';delete balanceView._svExteriorMarkup;delete balanceView._svExteriorContext;}clearPurchaseScreenLoaders();exteriorDraftViews.clear();exteriorCardSimulators.clear();stopExteriorDraftStatuses();stopExteriorDraftCards();suspendExteriorRequests();exteriorTab='current';exteriorPageEntered=false;exteriorRequestsReturn=null;
    commercialSnapshots.clear();state.purchaseCommercialPending=false;
    state.epoch++;state.detailEpoch++;state.stops.forEach(function(stop){stop();});state.stops=[];state.loaded={};state.errors={};
    state.started = false;
    state.readContext = null;
    state.legacyEpoch++;
    state.legacyRead = null;
    state.orders = [];window.ordenesData=[];
    // Una suscripción vencida también puede provocar el retiro sin evento de sesión.
    var materialModal = document.getElementById('oc-material-list-modal');
    if (materialModal) materialModal.style.display = 'none';
    ['oc2-orders','oc2-lists','oc-material-list-modal-title','oc-material-list-modal-body'].forEach(function(id) {
      var node = document.getElementById(id);
      if (node) node.innerHTML = '';
    });
    ['oc2-total','oc2-buy','oc2-general'].forEach(function(id) {
      var node = document.getElementById(id);
      if (node) node.textContent = '';
    });
    if (state.activeTab === 'lists') syncOrdersTab('orders');
    state.materialVisit = null;
    state.lists = [];
    state.inventoryDeferred=false;
    state.inventory = {};
    state.metricView = '';
    state.activeTab = 'orders';
    state.pages = {};
    state.legacy = [];
    state.activeList = null;
    state.refreshReceiptView=null;state.activeOrder = null;
    state.manualItems = [];
    state.editingOrderKey = null;
    state.groupMaterialsByProvider = true;
    state.orderProductQuery = '';
    var queryInput = document.getElementById('oc2-product-search');if(queryInput)queryInput.value='';
  }

  window.SisVentasCompras = {
    start: start,
    retry: function(){state.epoch++;state.detailEpoch++;state.stops.forEach(function(stop){stop();});state.stops=[];state.started=false;state.loaded={};state.errors={};return start();},
    reset: reset,
    renderAll: renderAll,
    renderOrders: renderOrders,
    productThumbnail: productThumbnail,
    createListFromSale: createListFromSale,
    openMaterialList: openMaterialList,
    openOrder: openOrder,
    reviewExteriorPreparation: reviewExteriorPreparation,
    reviewExteriorCancellation: reviewExteriorCancellation,
    installCancellation: installCancellation,
    uninstallCancellation: uninstallCancellation,
    verifyOrderCancellation: verifyOrderCancellation,
    installReceiptSession: installReceiptSession,
    installHistoricalReceiptSession: installApprovedReceiptSession,
    installApprovedReceiptSession: installApprovedReceiptSession,
    uninstallReceiptSession: uninstallReceiptSession,
    verifyOrderReceipt: verifyOrderReceipt,
    closeOrderDetail: closeOrderDetail,
    openManualOrder: openManualOrderV2,
    syncListItemsWithSale: syncListItemsWithSale,
    isPurchasableMaterialItem: isPurchasableMaterialItem,
    materialRowsForDisplay: materialRowsForDisplay,
    purchaseSummaryForProvider: purchaseSummaryForProvider,
    applyRecommendedProviders: applyRecommendedProviders,
    buildMaterialExportRows: buildMaterialExportRows,
    extraMaterialItems: extraMaterialItems,
    buildWhatsAppOrderText: buildWhatsAppOrderText,
    state: state
  };
  if (typeof window.addEventListener === 'function') window.addEventListener('popstate',function(){if(orderDetailHistory){closeOrderDetail(true);orderDetailHistory=false;}});
  window.fbCargarOrdenes = start;
  window.renderDashOrdenes = renderAll;
  window.renderOrdenesFiltradas = renderOrders;
  window.ocLimpiarBusquedaProducto = clearProductSearch;
  window.abrirNuevaOrden = openManualOrderV2;
  window.editarOrden = openOrder;
  window.crearListaMaterialesDesdeVenta = createListFromSale;
  window.abrirListaMaterialesDesdeVenta = function (sale) { return createListFromSale(sale || window.ventaDetalleActual || window._ventaDetalleActual || '', { silent: false }); };
  window.ocAbrirListaMateriales = openMaterialList;
  window.ocMaterialChanged = materialChanged;
  window.ocGuardarListaActual = function () { return saveCurrentList(false); };
  window.ocAlternarAgrupacionProveedores = toggleProviderGrouping;
  window.ocExportarListaExcel = exportMaterialListExcel;
  window.ocCopiarPedidoWhatsApp = copyWhatsAppOrder;
  window.ocCopiarPedidoWhatsAppProveedor = copyWhatsAppOrderForItem;
  window.ocAplicarProveedoresRecomendados = applyRecommendedProvidersToCurrentList;
  window.ocGenerarOrdenesDesdeLista = generateOrdersFromList;
  window.ocVerTarjetaCompra = openMetricView;
  window.ocQuitarFiltroTarjeta = clearMetricFilter;
  window.ocShowTab = showOrdersTab;
  window.ocAbrirOrden = openOrder;
  window.ocCambiarEstadoOrden = changeOrderStatus;
  window.ocRegistrarRecepcion = registerReceipt;
  window.ocVerificarRecepcion = function(){return verifyOrderReceipt().catch(function(){});};
  window.ocActualizarResultadoCompra = updatePurchaseDifference;
  window.ocImprimirOrdenActual = printActiveOrder;
  window.ocGuardarConciliacionActual = saveActiveReconciliation;
  window.ocEditarOrdenActual = editActiveOrder;
  window.ocEliminarOrdenActual = deleteActiveOrder;
  window.ocAnularOrdenActual = cancelReceivedOrder;
  window.ocVerificarAnulacionRecepcion = verifyOrderCancellation;
  window.ocAbrirSelectorManual = openManualProductPicker;
  window.ocQuitarItemManualV2 = removeManualItemV2;
  window.ocGuardarOrdenManualV2 = saveManualOrderV2;
  window.ocMigrarLegacy = migrateLegacy;
  window.ocPaginaCompras = changePurchasePage;
  window.ocIrAProveedores = function () {
    saveCurrentList(true).catch(function () {}).then(function () {
      var modal = document.getElementById('oc-material-list-modal');
      if (modal) modal.style.display = 'none';
      if (typeof window.showPage === 'function') window.showPage('proveedores', document.querySelector('[onclick*="proveedores"]'));
    });
  };

  document.addEventListener('sisventas:session-ready', function () {
    var context=captureReadContext(),epoch=state.epoch;
    function run(){if(epoch===state.epoch&&sameReadContext(context))start();}
    if (typeof window.svProgramarTrabajoFondo === 'function') window.svProgramarTrabajoFondo(run, 1800);
    else setTimeout(run, 600);
  });
  document.addEventListener('sisventas:page-changed', function (event) {
    if (event.detail && event.detail.page === 'ordenes') { start(); renderAll(); }
    var next=event.detail&&event.detail.page;
    if ((next==='venta'||next==='presupuesto') && state.started && state.loaded.inventario_operativo &&
        sameReadContext(state.readContext) && canReadPurchases()) {
      if (document.hidden) state.inventoryDeferred=true;
      else window.refrescarStockOperativoCatalogo?.();
    }
    if(next==='balancecompra'){
      start();
      if(!exteriorPageEntered){exteriorTab=exteriorRequestsReturn&&sameReadContext(exteriorRequestsReturn)?'requests':'current';exteriorRequestsReturn=null;exteriorPageEntered=true;}
      renderBalanceCompra();
    }else{
      if(exteriorPageEntered&&exteriorTab==='requests'&&next==='productos')exteriorRequestsReturn=captureReadContext();else if(next!=='productos')exteriorRequestsReturn=null;
      exteriorPageEntered=false;clearPurchaseScreenLoaders();stopExteriorDraftStatuses(true);stopExteriorDraftCards(true);suspendExteriorRequests();
    }
  });
  document.addEventListener('visibilitychange',function(){if(document.hidden){stopExteriorDraftStatuses(true);stopExteriorDraftCards(true);suspendExteriorRequests();}else {
      if (state.started && (!sameReadContext(state.readContext) || !canReadPurchases())) {retireExpiredRead();return;}
      if(state.inventoryDeferred){
      refreshInventoryView();
      if(state.started && sameReadContext(state.readContext) && canReadPurchases()){
        refreshMaterialStock();
        window.refrescarStockOperativoCatalogo?.();
      }
    }if(purchasePageVisible('balancecompra'))renderBalanceCompra();}});
  document.addEventListener('sisventas:purchase-write-status',applyCommercialPending);
  document.addEventListener('sisventas:session-ended', reset);
  ['sisventas:session-changed','sisventas:role-changed','sisventas:permissions-changed'].forEach(function(name){document.addEventListener(name,function(){if(state.started&&sameReadContext(state.readContext)&&canReadPurchases())return;reset();start();});});
  window.SVReceiptBootstrapV4?.bind(window).refresh();
})();
