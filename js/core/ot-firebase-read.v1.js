(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SVOTFirebaseRead = api;
})(globalThis, function () {
  'use strict';
  const error = code => Object.assign(new Error('No se pudo verificar la OT y su stock en Firebase.'), {code});

  function segments(path) {
    const parts = typeof path === 'string' ? path.split('/') : [];
    const key = value => typeof value === 'string' && value.length <= 128 &&
      value.length > 0 && !/[.#$\[\]\u0000-\u001f\u007f]/.test(value);
    if (path === 'sisventas/config/stockFlow') return parts;
    if (parts[0] === 'sisventas' && key(parts[2])) {
      if (['ordenes_trabajo', 'inventario_operativo'].includes(parts[1]) &&
          (parts.length === 3 || parts.length === 4 && parts[3] === 'stockTransition')) return parts;
      if (parts[1] === 'productos' && parts.length === 3) return parts;
    }
    if (parts.length === 4 && parts[0] === 'sisventas' && parts[1] === 'compras_resumen' &&
        parts[2] === 'inventario_operativo' && key(parts[3])) return parts;
    throw error('SV_OT_READ_PATH');
  }

  function isService(material, product = {}) {
    const normalize = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
    return material.esManoDeObra === true || product.esManoDeObra === true ||
      ['SERVICIO', 'MANO DE OBRA'].includes(normalize(material.tipo || material.clase || product.tipo || product.clase)) ||
      /MANO DE OBRA|SERVICIO/.test(normalize(material.categoria || product.categoria)) ||
      /INSTALACION|CONFIGURACION/.test(normalize(product.categoria)) ||
      /^(?:\d+\s*-\s*)?(?:INSTALACION|CONFIGURACION|MANTENIMIENTO|VISITA TECNICA)\b/.test(
        normalize(material.desc || material.descripcion || product.nombre || product.descripcion));
  }

  function create(options){return scoped(segments,options);}
  function receiptSegments(path) {
    const parts = typeof path === 'string' ? path.split('/') : [];
    const point = value => typeof value === 'string' && value.length > 0 && value.length <= 160 &&
      !/[.#$\[\]\u0000-\u001f\u007f]/.test(value) && !['__proto__','prototype','constructor'].includes(value);
    const hex = value => /^[a-f0-9]{64}$/.test(value);
    if (!parts.length || !parts.every(point)) throw error('SV_OT_READ_PATH');
    if (['sisventas/config/stockFlow','sv_sale_delete_relations/config','sv_sale_delete_relations/v1/coverage',
      'sv_sale_delete_relations/v1/financial/v1/coverage','sv_commercial_pages_config','sv_commercial_pages/v1/coverage',
      'sv_client_accounts_config','sv_client_accounts/v1/ownerEvidence','sv_labor_indexes/paymentRefs_v1/coverage'].includes(path)) return parts;
    if (parts[0] === 'sisventas') {
      if (parts.length === 3 && ['ordenes','inventario_operativo','ventas','pagos','presupuestos',
        'clientes','clientes_unificados','clientes_unificados_indice'].includes(parts[1])) return parts;
      if (parts.length === 4 && parts[1] === 'compras_resumen' && ['ordenes','inventario_operativo'].includes(parts[2])) return parts;
    }
    if (parts[0] === 'sv_purchase_exterior_source_shapes' && parts.length === 2 && hex(parts[1])) return parts;
    if (/^sv_labor_indexes\/paymentRefs_v1\/(technical|businessExact|businessDigits)\/[a-f0-9]{64}$/.test(path)) return parts;
    if (/^sv_sale_delete_relations\/v1\/(records\/[a-f0-9]{64}|financial\/v1\/records\/[a-f0-9]{64})$/.test(path)) return parts;
    if (parts[0] === 'sv_sale_delete_relations' && parts[1] === 'v1' && hex(parts.at(-1)) &&
        (parts.length === 5 && ['refs','saleAliases'].includes(parts[2]) ||
         parts.length === 7 && parts[2] === 'financial' && parts[3] === 'v1' && ['aliases','references'].includes(parts[4]))) return parts;
    if (parts[0] === 'sv_commercial_pages' && parts[1] === 'v1') {
      if (parts.length === 4 && (parts[2] === 'totals' || parts[2] === 'budgetSales' && hex(parts[3]))) return parts;
      if (parts.length === 5 && (parts[2] === 'records' && ['sales','payments'].includes(parts[3]) ||
          ['saleRefs','clients'].includes(parts[2]) && hex(parts[4]))) return parts;
    }
    if (parts[0] === 'sv_client_accounts' && parts[1] === 'v1') {
      if (parts.length === 4 && (['coverage','totals','owners'].includes(parts[2]) ||
          ['accountScopes','activity','dependents'].includes(parts[2]) && hex(parts[3]))) return parts;
      if (parts.length === 5 && (parts[2] === 'records' && hex(parts[4]) ||
          parts[2] === 'sources' && ['sales','payments'].includes(parts[3]) ||
          parts[2] === 'directory' && (['clients','index','structures'].includes(parts[3]) || parts[3] === 'aliases' && hex(parts[4])))) return parts;
      if (parts.length === 6 && parts[2] === 'members' && hex(parts[4]) && ['sales','payments'].includes(parts[5])) return parts;
    }
    throw error('SV_OT_READ_PATH');
  }
  function createReceipt(options){return scoped(receiptSegments,options);}
  function createAgenda(options){
    return scoped(path=>{
      if(typeof path!=='string'||!/^sisventas\/agenda\/[-_a-zA-Z0-9]{1,160}$/.test(path))throw error('SV_OT_READ_PATH');
      return path.split('/');
    },options);
  }

  function exteriorSegments(input) {
    const key=v=>typeof v==='string'&&/^[-A-Za-z0-9_]{1,160}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v);
    if(input&&typeof input==='object'){
      const {path,orderByChild,equalTo,limitToFirst}=input;
      if(Object.keys(input).sort().join(',')!=='equalTo,limitToFirst,orderByChild,path'||limitToFirst!==1||typeof equalTo!=='string'||!equalTo||equalTo.length>160||/[\u0000-\u001f\u007f]/.test(equalTo)||!(path==='sisventas/ordenes'&&orderByChild==='listaMaterialesId'&&key(equalTo)||path==='sisventas/listas_materiales'&&['ventaFbKey','ventaId'].includes(orderByChild)))throw error('SV_OT_READ_PATH');
      const parts=path.split('/');parts.query={orderBy:JSON.stringify(orderByChild),equalTo:JSON.stringify(equalTo),limitToFirst:'1'};return parts;
    }
    if(typeof input!=='string')throw error('SV_OT_READ_PATH');
    if(['sisventas/config/stockFlow','sv_sale_delete_relations/config','sv_sale_delete_relations/v1/coverage','sv_sale_delete_relations/v1/coverage/revision'].includes(input))return input.split('/');
    const parts=input.split('/');
    if(parts.length===3&&parts[0]==='sisventas'&&['ventas','listas_materiales','productos','proveedores'].includes(parts[1])&&key(parts[2]))return parts;
    if(parts.length===4&&parts.slice(0,3).join('/')==='sisventas/compras_resumen/listas_materiales'&&key(parts[3]))return parts;
    throw error('SV_OT_READ_PATH');
  }
  function createExterior(options){return scoped(exteriorSegments,options);}
  function createEquipment(options){return scoped(path=>{
    if(typeof path!=='string'||!/^sisventas\/equipos\/eqserie_[a-f0-9]{64}$/.test(path))throw error('SV_OT_READ_PATH');
    return path.split('/');
  },options,16*1024*1024);}
  function scoped(segments,{databaseURL, capture, current, fetch: request = globalThis.fetch,
    timeoutMs = 20000, maxBytes}, limit = 4194304) {
    if(maxBytes===undefined)maxBytes=limit;
    const base = new URL(databaseURL);
    if (base.protocol !== 'https:' || base.username || base.password || base.pathname !== '/' || base.search || base.hash ||
        typeof capture !== 'function' || typeof current !== 'function' || typeof request !== 'function' ||
        !Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 20000 ||
        !Number.isInteger(maxBytes) || maxBytes < 1 || maxBytes > limit) throw TypeError('Configuración de lectura OT inválida.');

    let session;
    let refreshSequence = 0;
    function check(actor) {
      if (!actor?.uid || actor.user?.uid !== actor.uid || !current(actor)) throw error('SV_OT_READ_SESSION');
    }
    async function bounded(run) {
      const controller = new AbortController();
      let timer;
      try {
        return await Promise.race([
          new Promise((_, reject) => {
            timer = setTimeout(() => {
              const reason = error('SV_OT_READ_TIMEOUT');
              reject(reason);
              controller.abort(reason);
            }, timeoutMs);
          }),
          run(controller.signal)
        ]);
      } finally {
        clearTimeout(timer);
      }
    }
    async function tokenFor(actor, signal) {
      check(actor);
      let result;
      try { result = await actor.user.getIdTokenResult(); }
      catch { throw error('SV_OT_READ_SESSION'); }
      signal.throwIfAborted();
      check(actor);
      const version = result?.claims?.svAccessVersion ?? null;
      if (!result?.token || typeof result.token !== 'string' || result.claims?.svPasswordChangeRequired === true ||
          version !== null && !(typeof version === 'string' && /^[a-f0-9]{48}$/.test(version))) {
        throw error('SV_OT_READ_SESSION');
      }
      return {token: result.token, version};
    }
    async function refreshAccess() {
      const sequence = ++refreshSequence;
      session = undefined;
      const actor = capture();
      const {version} = await bounded(signal => tokenFor(actor, signal));
      if (sequence !== refreshSequence) throw error('SV_OT_READ_SESSION');
      check(actor);
      session = {actor, version};
      return version;
    }
    function accessVersion() {
      check(session?.actor);
      return session.version;
    }
    async function readFresh(path) {
      const parts = segments(path);
      const expected = session;
      accessVersion();
      return bounded(async signal => {
        const stillCurrent = () => {
          signal.throwIfAborted();
          if (expected !== session) throw error('SV_OT_READ_SESSION');
          check(expected.actor);
        };
        const {token, version} = await tokenFor(expected.actor, signal);
        stillCurrent();
        if (version !== expected.version) {
          session = undefined;
          throw error('SV_OT_READ_SESSION');
        }
        const url = new URL(parts.map(encodeURIComponent).join('/') + '.json', base);
        url.searchParams.set('auth', token);
        if(parts.query)for(const [name,value]of Object.entries(parts.query))url.searchParams.set(name,value);
        let response;
        try {
          response = await request(url.href, {method: 'GET', cache: 'no-store', credentials: 'omit', redirect: 'error', signal});
        } catch {
          signal.throwIfAborted();
          throw error('SV_OT_READ_REMOTE');
        }
        if (!response.ok) {
          void response.body?.cancel().catch(() => {});
          throw error([401, 403].includes(response.status) ? 'SV_OT_READ_DENIED' : 'SV_OT_READ_REMOTE');
        }
        const reader = response.body?.getReader();
        if (!reader) throw error('SV_OT_READ_REMOTE');
        const decoder = new TextDecoder('utf-8', {fatal: true});
        let bytes = 0;
        let text = '';
        try {
          stillCurrent();
          for (;;) {
            const chunk = await reader.read();
            stillCurrent();
            if (chunk.done) break;
            bytes += chunk.value.byteLength;
            if (bytes > maxBytes) throw error('SV_OT_READ_TOO_LARGE');
            text += decoder.decode(chunk.value, {stream: true});
          }
          return JSON.parse(text + decoder.decode());
        } catch (cause) {
          void reader.cancel().catch(() => {});
          if (signal.aborted) throw signal.reason;
          if (cause?.code?.startsWith?.('SV_OT_READ_')) throw cause;
          throw error('SV_OT_READ_REMOTE');
        } finally {
          reader.releaseLock();
        }
      });
    }

    return Object.freeze({refreshAccess, accessVersion, readFresh, isService});
  }

  return Object.freeze({create, createAgenda, createReceipt, createExterior, createEquipment, isService});
});
