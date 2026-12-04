const assert = require('node:assert/strict');
const { test } = require('node:test');
const vm = require('node:vm');
const { readActiveApp } = require('./helpers/active-app');

const { source } = readActiveApp();
const assignment = source.match(/comisionHabilitada: (Boolean\(comisionadoPrincipalPpto\.fbKey\)[\s\S]+?),\n\s+observaciones: 'Generado desde presupuesto/);
assert.ok(assignment, 'La conversión tiene que aplicar la regla de comisión');

function enabled(p, fbKey = '') {
  return vm.runInNewContext(assignment[1], { p, comisionadoPrincipalPpto: { fbKey } });
}

test('un presupuesto de admin requiere habilitación expresa y una ficha comisionada', () => {
  assert.equal(enabled({ responsableRol: 'admin' }), false);
  assert.equal(enabled({ responsableRol: 'admin' }, 'empleado'), false);
  assert.equal(enabled({ responsableRol: 'admin', comisionHabilitada: true }), false);
  assert.equal(enabled({ responsableRol: 'admin', comisionHabilitada: true }, 'empleado'), true);
});

test('la conversión conserva la comisión automática del vendedor y respeta la deshabilitación', () => {
  assert.equal(enabled({ responsableRol: 'vendedor' }, 'empleado'), true);
  assert.equal(enabled({}, 'empleado'), true);
  assert.equal(enabled({}), false);
  assert.equal(enabled({ responsableRol: 'vendedor', comisionHabilitada: false }, 'empleado'), false);
});
