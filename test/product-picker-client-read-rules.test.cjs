'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { composeClientReads } = require('../scripts/lib/product-picker-client-read-rules.cjs');
const { compose } = require('../scripts/lib/product-picker-projector-rules.cjs');

function fixture() {
  return { rules: { '.read': false, '.write': false,
    sisventas: { productos: {
      '.read': "auth != null && root.child('sv_chat_roles').child(auth.uid).exists() && root.child('sv_permisos').exists()",
      '$producto': { '.read': false },
    } },
    sv_catalogo_publico: { '$producto': { '.read': false } },
  } };
}

test('direct reads change only query or point reads in the two new indexes', () => {
  const input = fixture();
  const before = compose(input);
  const after = composeClientReads(input);
  const stripped = structuredClone(after);
  const paths = [
    ['config'], ['rows'], ['rows', '$key'], ['grams', '$gram'], ['identities', '$identity'],
  ];
  for (const lane of ['sv_product_picker_search', 'sv_product_picker_public_search']) {
    for (const path of paths) {
      const get = rules => path.reduce((node, name) => node[name], rules.rules[lane].v1);
      const original = get(before);
      const candidate = get(stripped);
      const expression = candidate['.read'];
      assert.match(expression, /sv_access_resets/);
      assert.match(expression, /svPasswordChangeRequired !== true/);
      if (lane === 'sv_product_picker_search') {
        assert.match(expression, /rol'\)\.val\(\) === 'tecnico'/);
        assert.doesNotMatch(expression, /rol'\)\.val\(\) === 'distribuidora'/);
        assert.match(expression, /indiceVersion'\)\.val\(\) === 2/);
        assert.match(expression, /indiceRevision'\)\.isNumber\(\)/);
        assert.deepEqual(Array.from(expression.matchAll(/indiceModulos\/([a-z]+)'\)\.val\(\) === true/g), match => match[1]),
          ['productos', 'venta', 'presupuesto', 'ordentrabajo', 'kits', 'ordenes', 'balancecompra', 'actualizadorprecios']);
      } else {
        assert.match(expression, /rol'\)\.val\(\) === 'compras_paraguay'/);
        assert.match(expression, /acciones\/distribuidora\/comprobantes/);
        assert.match(expression, /indiceModulos\/distribuidora/);
      }
      if (path.length === 1 && path[0] === 'rows') assert.match(expression, /query.limitToFirst <= 25/);
      if (path[0] === 'grams') assert.match(expression, /query.limitToFirst <= 52/);
      if (path[0] === 'identities') assert.match(expression, /query.limitToFirst <= 3/);
      if (Object.hasOwn(original, '.read')) candidate['.read'] = original['.read'];
      else delete candidate['.read'];
    }
  }
  const sku = stripped.rules.sisventas.productos.$producto;
  assert.match(sku['.read'], /data.child\('categoria'\).val\(\) === 'COMPRAS PARAGUAY'/);
  assert.match(sku['.read'], /sv_access_resets/);
  sku['.read'] = before.rules.sisventas.productos.$producto['.read'];
  assert.deepEqual(stripped, before);
});

test('target shape must exist, and original record-bound read is preserved', () => {
  const input = fixture();
  const absent = structuredClone(input);
  delete absent.rules.sisventas.productos;
  assert.throws(() => composeClientReads(absent), /Base de Rules/);
  input.rules.sisventas.productos['.read'] += ' && data.exists()';
  const before = compose(input);
  assert.equal(composeClientReads(input).rules.sisventas.productos['.read'], before.rules.sisventas.productos['.read']);
});
