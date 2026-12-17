'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const {source} = require('./helpers/active-app').readActiveApp();
function extract(name) {
  const start = source.search(new RegExp('^(async )?function ' + name + '\\(', 'm'));
  assert.ok(start >= 0, name);
  return source.slice(start, source.indexOf('\n}', start) + 2);
}
function setup() {
  const url = 'https://example.invalid/a';
  const fields = {'pf-cod-web':{value:url}, 'pf-codigo':{value:'P1'}, 'pf-nombre':{value:'Cable'}, 'prod-form-view':{}};
  const pending = [], applied = [], notices = [];
  const row = {nombre:'Proveedor', proveedorKey:'A', url, precio:10};
  const c = {
    URL, console, document:{getElementById:id=>fields[id]}, getComputedStyle:()=>({display:'block'}),
    tienePermiso:()=>true, notify:m=>notices.push(m), editingProdId:'P1', prodProveedoresActuales:[row],
    proveedoresData:[{nombre:'Proveedor',fbKey:'A'}], _cotizacionProductoActiva:null, _cotizacionProductoSecuencia:0,
    sincronizarUrlGeneralProveedorProducto(){}, proveedorVisibleEnProducto:()=>true, normalizarUrlProveedorProducto:x=>x,
    proveedorAutomaticoDeFila:()=>true, urlAutomaticaValida:()=>true, esProveedorReferenciaValor:()=>false,
    parsePrecioProveedorARS:Number, actualizarBloqueoControlesCotizacionProducto(){}, restaurarBotonCotizacionProveedores(){},
    cotizarProveedoresCloudRun:()=>new Promise((resolve,reject)=>pending.push({resolve,reject})),
    procesarResultadoCotizacionProveedores:r=>applied.push(r)
  };
  c.window = c;
  vm.runInNewContext(['firmaEstadoCotizacionProducto','cotizacionProductoSigueActiva','cancelarCotizacionProductoEditor',
    'cotizarPreciosProveedores'].map(extract).join('\n'), c);
  return {c,pending,applied,notices,row,fields};
}
for (const change of ['url','principal','proveedor','precio','producto','sin cambios']) {
  test('V4-17 cotización en curso y cambio de ' + change, async () => {
    const {c,pending,applied,row,fields} = setup();
    const operation = c.cotizarPreciosProveedores(0);
    await c.cotizarPreciosProveedores(0);
    assert.equal(pending.length,1);
    if (change==='url') row.url += 'b';
    if (change==='principal') fields['pf-cod-web'].value += 'b';
    if (change==='proveedor') row.proveedorKey = 'B';
    if (change==='precio') row.precio = 20;
    if (change==='producto') c.editingProdId = 'P2';
    pending[0].resolve(99);
    await operation;
    assert.deepEqual(applied,change==='sin cambios'?[99]:[]);
    assert.equal(c._cotizacionProductoActiva,null);
  });
}
for (const failed of [false,true]) {
  test('V4-17 una respuesta anterior no retira la cotización nueva, error=' + failed, async () => {
    const {c,pending,applied,row,notices} = setup();
    const first = c.cotizarPreciosProveedores(0);
    c.cancelarCotizacionProductoEditor();
    row.url += 'b';
    const second = c.cotizarPreciosProveedores(0);
    const owner = c._cotizacionProductoActiva;
    assert.ok(owner);
    if (failed) pending[0].reject(new Error('anterior'));
    else pending[0].resolve(55);
    await first;
    assert.equal(c._cotizacionProductoActiva,owner);
    pending[1].resolve(88);
    await second;
    assert.deepEqual(applied,[88]);
    assert.deepEqual(notices,[]);
  });
}
