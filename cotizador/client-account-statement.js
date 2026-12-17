'use strict';

const {setTimeout: delay} = require('node:timers/promises');
const {page} = require('./client-account-ledger');
const businessYear = new Intl.DateTimeFormat('en', {
  timeZone:'America/Argentina/Buenos_Aires', year:'numeric'
});

function forbidden() {
  return Object.assign(Error('No tenés permiso para consultar ese período de Cuenta corriente.'), {
    statusCode:403, code:'SV_ACCOUNT_STATEMENT_PERIOD'
  });
}

// The actor and role grant are resolved from the authenticated server session.
// ledger is the complete projection for this client, never the personal scope.
function statementPage(ledger, {actor, allowHistory = false, from = null, to = null, cursor = null, now = Date.now()} = {}) {
  if (!actor?.uid || actor.viewing || actor.canReadAccounts !== true ||
      !['admin', 'administrativo'].includes(actor.role)) throw forbidden();

  const fullHistory = actor.role === 'admin' || allowHistory === true;
  if (!fullHistory) {
    const year = businessYear.format(new Date(now));
    const first = year + '-01-01';
    const last = year + '-12-31';
    from = from ?? first;
    to = to ?? last;
    if (from < first || from > last || to < first || to > last) throw forbidden();
  }

  const result = page(ledger, {from, to});
  const ordered = ledger.movements.filter(row => (!from || row.date >= from) && (!to || row.date <= to)).reverse();
  const offset = cursor === null ? 0 : ordered.findIndex(row => row.sort === cursor) + 1;
  if (cursor !== null && offset === 0) throw Object.assign(Error('Página de extracto inválida.'), {statusCode:400});
  result.rows = ordered.slice(offset, offset + 50);
  result.cursor = result.rows.at(-1)?.sort || null;
  result.hasMore = offset + result.rows.length < ordered.length;
  const rows = result.rows.map(({paymentKeys, ...row}) => row);
  return {...result, rows, from, to, fullHistory};
}

function create({auth, db, enabled = false}) {
  const {assertAccessReady} = require('./user-access');
  const {moduleAllowed} = require('./commercial-ownership');
  const {ROOT} = require('./client-account-projection');
  const read = async path => (await db.ref(path).get()).val();

  async function verifySession(idToken) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await auth.verifyIdToken(idToken, true);
      } catch (error) {
        const code = error?.code;
        if (code === 'auth/id-token-expired') {
          throw Object.assign(Error('La sesión venció. Volvé a iniciar sesión.'), {statusCode:401});
        }
        if (['auth/id-token-revoked', 'auth/user-disabled', 'auth/user-not-found', 'auth/invalid-id-token', 'auth/argument-error'].includes(code)) {
          throw Object.assign(Error('La sesión ya no es válida. Volvé a iniciar sesión.'), {statusCode:401});
        }
        if (attempt === 0) await delay(250);
      }
    }
    throw Object.assign(Error('No se pudo validar la sesión en este momento. Volvé a intentar.'), {statusCode:503});
  }

  async function scope(req) {
    const match = String(req.headers?.authorization || '').match(/^Bearer\s+(\S+)$/i);
    if (!match) throw Object.assign(Error('Sesión requerida.'), {statusCode:401});
    const token = await verifySession(match[1]);
    // Independent metadata only. Recheck both on exit before releasing any rows.
    const [reset, roleRead] = await Promise.allSettled([
      assertAccessReady(db, token), read('sv_chat_roles/' + token.uid)
    ]);
    if (reset.status === 'rejected') throw reset.reason;
    if (roleRead.status === 'rejected') throw roleRead.reason;
    const profile = roleRead.value;
    const role = profile?.rol;
    if (profile?.activo !== true || !['admin','administrativo'].includes(role)) throw forbidden();
    const roles = await read('sv_permisos/' + role);
    if (!moduleAllowed(role, 'cuentacorriente', roles ? {[role]:roles} : {})) throw forbidden();
    return {uid:token.uid, role, canReadAccounts:true, permissions:roles,
      allowHistory:roles?.acciones?.cuentacorriente?.verHistorialCompleto === true};
  }

  async function load(req, {accountId, from, to, cursor, revision} = {}) {
    if (!enabled) throw Object.assign(Error('El extracto por período todavía no está habilitado.'), {statusCode:503});
    if (req.method !== 'GET' || new URL(req.url, 'http://localhost').searchParams.has('verComo')) throw forbidden();
    if (!/^[0-9a-f]{64}$/.test(accountId || '')) throw Object.assign(Error('Cuenta inválida.'), {statusCode:400});
    const actor = await scope(req);
    const ownerScope = actor.role === 'admin' ? 'all' : 'u_' + actor.uid;
    const accountBase = ROOT + '/ledgers/all/' + accountId;
    const [config, coverage, allowed, meta] = await Promise.all([
      read('sv_client_accounts_config'), read(ROOT + '/coverage/all'),
      read(ROOT + '/records/' + ownerScope + '/' + accountId), read(accountBase + '/meta')
    ]);
    if (!allowed || allowed.generation !== config?.generation) throw forbidden();
    const unavailable = () => Object.assign(Error('El extracto cambió o todavía no tiene cobertura vigente.'), {statusCode:409});
    if (config?.schema !== 1 || config.ready !== true || coverage?.ready !== true ||
        coverage.generation !== config.generation || meta?.accountId !== accountId ||
        meta.generation !== config.generation || !meta.days ||
        (revision != null && String(meta.revision) !== revision)) throw unavailable();
    const records = await read(accountBase + '/rows');
    const movements = Object.entries(records || {}).sort(([a],[b]) => a.localeCompare(b)).map(([key,row]) => {
      if (key !== row?.sort || !['openingCents','balanceCents','debitCents','creditCents'].every(field => Number.isSafeInteger(row[field])) ||
          row.openingCents + row.debitCents - row.creditCents !== row.balanceCents) throw unavailable();
      return row;
    });
    const expected = Object.values(meta.days).reduce((count, day) => count + day.count, 0);
    if (expected !== movements.length || movements.at(-1)?.balanceCents !== meta.balanceCents && movements.length) throw unavailable();
    const [current, verified] = await Promise.all([read(accountBase + '/meta'), scope(req)]);
    if (current?.revision !== meta.revision || current.generation !== meta.generation ||
        JSON.stringify(verified) !== JSON.stringify(actor)) throw unavailable();
    const result = statementPage({schema:1,movements,generation:meta.generation,revision:meta.revision,unknownDates:meta.unknownDates}, {
      actor, allowHistory:actor.allowHistory, from:from || null, to:to || null, cursor:cursor || null
    });
    return {...result, rows:result.rows.map(row => ({
      kind:row.kind, date:row.date, saleNumber:row.saleNumber, saleKey:row.saleKey,
      debitCents:row.debitCents, creditCents:row.creditCents, balanceCents:row.balanceCents, sort:row.sort
    }))};
  }
  return {load};
}
module.exports = {statementPage, create};
