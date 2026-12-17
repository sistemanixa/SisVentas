'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const source = require('node:fs').readFileSync(require.resolve('../js/core/action-feedback.js'),'utf8');

for (const action of ['convertir_venta', 'editar_ppto']) {
  test('Indicador y exclusión de clic simultáneo en ' + action, async () => {
    const handlers = {}, calls = [];
    let done, stopped = 0, closes = 0, sends = 0;
    const document = {addEventListener(name, cb){ handlers[name] = cb; }};
    const carga = {iniciar(opts){ calls.push(opts); return () => closes++; }};
    const window = {document, SisVentas:{carga}, queueMicrotask};
    vm.runInNewContext(source, {window});
    const button = {
      tagName:'BUTTON', isConnected:true, disabled:false,
      getAttribute(name){ return name === 'data-ppto-accion' ? action : null; },
      closest(selector){ return selector.startsWith('button,') ? this : null; },
      onclick(){ sends++; return new Promise(resolve => { done = resolve; }); }
    };
    function click(){
      const ev = {type:'click',target:button,preventDefault(){this.blocked=true;},stopImmediatePropagation(){stopped++;}};
      handlers.click(ev);
      if (!ev.blocked) return button.onclick(ev);
    }
    const pending = click();
    click();
    assert.equal(stopped,1);
    assert.equal(sends,1);
    assert.equal(calls.length,1);
    assert.equal(calls[0].conservarIndicador,action === 'convertir_venta');
    done();
    await pending;
    assert.equal(closes,1);
    assert.equal(carga.cobertura().pendientes,0);
  });
}

test('Cierra el aviso incluso si falla la captura inicial de la sesión', async () => {
  let closed = 0;
  const c = {
    SisVentas:{carga:{mostrar:()=>()=>closed++}},
    SVCommercialOwnership:{captureWriteContext(){throw new Error('Sesión retirada');}}
  };
  c.window=c;
  require('./helpers/app-functions.cjs').load(c,['_convertirPresupuestoEnVentaAtomico']);
  await assert.rejects(c._convertirPresupuestoEnVentaAtomico({},{}),/Sesión retirada/);
  assert.equal(closed,1);
});
