'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { createProductPicker } = require('../js/core/product-picker');

const selection = { productKey: 'product-fixture', offerKey: 'offer-fixture' };
const item = { ...selection, code: 'P', name: 'Producto ficticio', unit: 'unidad' };
const price = (amount, currency = 'USD') => ({ amount, currency, basis: 'origin' });
const record = quote => ({ selection, code: item.code, name: item.name, unit: item.unit, quote, checkedAt: 101 });

function fixture({ search, verify, onAdd } = {}) {
  const added = [], searchCalls = [];
  const source = {
    search(request) {
      searchCalls.push(request);
      return search ? search(request) : { items: [{ ...item, indicativeQuote: price(139) }] };
    },
    verify: verify || (() => record(price(139)))
  };
  const picker = createProductPicker({ source, pageSize: 50, quotePolicyByConsumer: {
    fixture: { quotePolicy: 'required', currencies: ['USD'], bases: ['origin'] }
  }}).openProductPicker({
    consumer: 'fixture', captureContext: () => ({ allowed: true, epoch: 1 }),
    getContext: () => ({ displayCurrency: 'ARS' }), onAdd: onAdd || (value => { added.push(value); })
  });
  return { picker, added, searchCalls };
}
const first = async f => (await f.picker.search('P')).items[0];

test('suggestion cap rejects an overlong reply before exposing choices; text search still allows 50', async () => {
  const f = fixture({ search: ({ query }) => ({
    items: Array.from({ length: query ? 50 : 26 }, (_, i) => ({ ...item, productKey: 'fixture-' + i }))
  }) });
  assert.equal(f.searchCalls.length, 0);
  await assert.rejects(f.picker.search('   '), /página/);
  assert.equal((await f.picker.loadMore()).status, 'ignored');
  assert.equal((await f.picker.search('P')).items.length, 50);
  assert.deepEqual(f.searchCalls.map(request => request.limit), [25, 50]);
});

test('origin currency may differ from display; a revoked currency at confirmation cannot add', async () => {
  const amounts = [price(129), price(129, 'MONEDA_FICTICIA'), price(129)];
  const f = fixture({ verify: () => record(amounts.shift()) });
  const ref = (await first(f)).resultRef;
  const review = await f.picker.select(ref);
  assert.equal(review.status, 'review');
  assert.equal(review.review.current.currency, 'USD');
  await assert.rejects(f.picker.acceptReview(review.reviewRef), /cotización/);
  assert.equal(f.added.length, 0);
  assert.equal((await f.picker.acceptReview(review.reviewRef)).status, 'ignored');
  const fresh = await f.picker.select(ref);
  assert.equal(fresh.status, 'review');
  assert.equal(fresh.review.current.amount, 129);
});

test('bad indicative amount is hidden and cannot be used to skip a review', async () => {
  const f = fixture({
    search: () => ({ items: [{ ...item, indicativeQuote: { ...price(139), rate: 1600 } }] }),
    verify: () => record(price(139))
  });
  const option = await first(f);
  assert.equal(option.indicativeQuote, null);
  const review = await f.picker.select(option.resultRef);
  assert.equal(review.status, 'review');
  assert.equal(review.review.prior, null);
  assert.equal(review.review.current.amount, 139);
  assert.equal(f.added.length, 0);
});

test('closing the selector from a callback preserves an ambiguous local add and cannot replay', async () => {
  let effects = 0;
  const f = fixture({ onAdd() { effects++; f.picker.close(); throw Error('fixture'); } });
  const ref = (await first(f)).resultRef;
  await assert.rejects(f.picker.select(ref), { code: 'PRODUCT_ADD_UNCONFIRMED' });
  assert.equal((await f.picker.select(ref)).status, 'discarded');
  assert.equal(effects, 1);
});
