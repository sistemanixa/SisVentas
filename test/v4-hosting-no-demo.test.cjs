'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { readActiveApp } = require('./helpers/active-app');

test('Configuración conserva sincronización y excluye la carga de demostración', () => {
  const {index, source} = readActiveApp();
  const modules = ['action-permissions', 'roles-help'].map(name =>
    fs.readFileSync(path.join(__dirname, '../js/modules', name + '.js'), 'utf8'));
  for (const text of [index, source, ...modules]) {
    assert.equal(text.match(/fbSeedDatos|seedDemo|cargar datos demo|datos demo cargados/i)?.[0], undefined);
  }
  assert.match(index, /onclick="fbSincronizarAhora\(\)"/);
  assert.match(source, /async function fbSincronizarAhora\(\)/);
  assert.match(source, /function fbMostrarEstadoConexion\(\)/);
});
