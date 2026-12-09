'use strict';
const { lane } = require('./lanes');
const M = require('./product-picker-search-model');

// Run one explicit page. A caller owns the durable checkpoint and verifies it
// before requesting the next page. This method never sets readiness.
async function bootstrapPage({ store, projector, generation, pass, cursor = null, limit = 50, laneId = 'internal' }) {
  const definition = lane(laneId);
  if (!M.key(generation) || !M.key(pass) || cursor !== null && !M.key(cursor) ||
      !Number.isInteger(limit) || limit < 2 || limit > 50) throw TypeError('Checkpoint inválido.');
  const check = async () => {
    const config = await store.readConfig();
    if (config?.schema !== 1 || config.generation !== generation || config.modelHash !== definition.modelHash || config.ready !== false) {
      throw Error('El índice no está en preparación para esta generación.');
    }
  };
  await check();
  const page = await store.listPage(cursor, limit);
  if (page.next !== null && (page.next === cursor || page.next !== page.keys.at(-1))) throw Error('Cursor de catálogo inválido.');
  const stats = { indexed: 0, absent: 0, review: 0, changed: 0, replayed: 0, patchBytes: 0, paths: 0 };
  for (const productKey of page.keys) {
    const result = await projector.project({ productKey, eventId: 'bootstrap:' + pass + ':' + productKey });
    if (!Object.hasOwn(stats, result.status) || !['indexed','absent','review'].includes(result.status)) throw Error('Resultado de proyección inválido.');
    stats[result.status]++;
    if (result.changed) stats.changed++;
    if (result.replayed) stats.replayed++;
    stats.patchBytes += result.bytes ?? 0;
    stats.paths += result.paths ?? 0;
  }
  await check();
  return { lane: laneId, generation, pass, next: page.next, complete: page.next === null, inputBytes: page.responseBytes, ...stats };
}

module.exports = { bootstrapPage };
