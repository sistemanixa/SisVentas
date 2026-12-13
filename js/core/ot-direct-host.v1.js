(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SVOTDirectHost = api;
})(globalThis, function () {
  'use strict';
  const unavailable = () => Object.assign(Error('El circuito directo de OT no está listo.'), {code:'SV_OT_DIRECT_HOST'});

  async function install(root, {signal, confirmCut, expectedCutId, joint} = {}) {
    signal?.throwIfAborted();
    if (joint !== undefined && (typeof joint !== 'function' || expectedCutId === undefined)) throw unavailable();
    if (confirmCut !== undefined && typeof confirmCut !== 'function') throw unavailable();
    if (expectedCutId !== undefined &&
        (typeof expectedCutId !== 'string' || !/^[-A-Za-z0-9_]{1,128}$/.test(expectedCutId) ||
        ['__proto__','prototype','constructor'].includes(expectedCutId))) throw unavailable();
    const app = root?.fbApp;
    const db = root?.fbDB;
    const auth = root?.fbAuth;
    const lifecycle = root?.SVOTLifecycle;
    const reader = root?.SVOTFirebaseRead;
    const databaseURL = app?.options?.databaseURL;
    const storage = root?.sessionStorage;
    if (!app || db?.app !== app || auth?.app !== app || typeof databaseURL !== 'string' ||
        !storage || !['getItem','setItem','removeItem'].every(key => typeof storage[key] === 'function') ||
        typeof lifecycle?.installDirect !== 'function' || typeof reader?.create !== 'function' ||
        typeof root.SVStockCleanOTSession?.create !== 'function' || typeof root.fetch !== 'function' ||
        typeof root.fbRef !== 'function' || typeof root.fbUpdate !== 'function' ||
        typeof root.crypto?.randomUUID !== 'function') throw unavailable();

    const capture = () => ({
      uid:root.currentUserUid, user:auth.currentUser, role:root.currentRole,
      epoch:root._svOperacionesSesionEpoch || 0,
      permissionRevision:root.PERMISOS_ROLES?.[root.currentRole]?.indiceRevision
    });
    const current = actor => {
      if (!actor.uid || actor.user?.uid !== actor.uid || typeof actor.user.getIdTokenResult !== 'function' ||
          !actor.role || !Number.isSafeInteger(actor.permissionRevision) || actor.permissionRevision < 0 ||
          root._impersonacionOriginal || root.navigator?.onLine === false || root.fbApp !== app ||
          root.fbDB !== db || root.fbAuth !== auth || db.app !== app || auth.app !== app ||
          root.SVOTLifecycle !== lifecycle || root.SVOTFirebaseRead !== reader ||
          root.sessionStorage !== storage || app.options.databaseURL !== databaseURL) return false;
      const latest = capture();
      return Object.keys(actor).every(key => actor[key] === latest[key]);
    };
    const actor = capture();
    if (!current(actor)) throw unavailable();
    const readerPort = reader.create({databaseURL, capture, current, fetch:root.fetch.bind(root)});
    const port = expectedCutId === undefined ? readerPort : Object.freeze({
      ...readerPort,
      async readFresh(path) {
        const value = await readerPort.readFresh(path);
        if (path === 'sisventas/config/stockFlow' &&
            (value?.schema !== 1 || value.ready !== true || value.cutId !== expectedCutId)) {
          throw Object.assign(Error('Cambió el circuito de stock. Volvé a abrir la OT.'), {code:'SV_OT_DIRECT_CUT'});
        }
        return value;
      }
    });
    try {
      await port.refreshAccess();
      signal?.throwIfAborted();
      if (confirmCut && await confirmCut(port) !== true) throw unavailable();
    } catch (error) {
      signal?.throwIfAborted();
      throw error;
    }
    signal?.throwIfAborted();
    if (!current(actor)) throw unavailable();
    lifecycle.installDirect(joint === undefined ? port : {...port, joint});
  }

  return Object.freeze({install});
});
