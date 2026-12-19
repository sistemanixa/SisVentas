const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const entry = 'index.html';
const html = fs.readFileSync(path.join(root, entry), 'utf8');
const appFile = html.match(/src="\.\/js\/(app\.v[\d.]+\.js)/)[1];
const source = fs.readFileSync(path.join(root, 'js', appFile), 'utf8');
const start = source.indexOf('async function _svCargaOperacion_guardarFacturaExterna(ventaId)');
const end = source.indexOf('\nfunction ', start);

function fixture({ duplicate = false, mismatch = false } = {}) {
  let apiCalls = 0;
  const sale = { id: 'V-TEST', fbKey: 'test', total: 58080, items: [{ nombre: 'Original' }] };
  const fields = { tipo: '1', fecha: '2026-09-23', pv: '2', numero: '119', total: '58080', iva: '10080', cae: '86384383884227', 'cae-vto': '2026-10-03' };
  const elements = Object.fromEntries(Object.entries(fields).map(([k,v]) => ['factura-ext-'+k, {value:v}]));
  elements['factura-ext-archivo'] = { files: [{name:'original.pdf', type:'application/pdf', size:100}] };
  elements['factura-ext-guardar'] = {disabled:false};
  const notices = [];
  const b=require('./helpers/labor-ui-flow.cjs').createBackend({ventas:{test:sale},comprobantesVenta:duplicate?{'123_1_2_119':{ventaFbKey:'other'}}:{}});
  const page=b.page().context;
  page.SVGuardedWrites=require('../js/core/guarded-writes');
  const ctx = {
    console, Date, setTimeout, clearTimeout,
    document: { getElementById: id => elements[id] || null, body:{contains:()=>true} },
    window:page,currentUserUid:'u',svCapturarContextoOperacion:()=>()=>true,
    _svResolverVentaRegistro:()=>sale, _puedeCargarFacturaExterna:()=>true,
    getMontoRaw:el=>Number(el.value), notify:m=>notices.push(m), _estadoFacturaExterna:()=>{},
    resolverClienteDeVenta:()=>({}), obtenerCuitClienteVenta:()=> '123',
    _esperarFacturaExterna:p=>p, _leerAdjuntoFacturaExterna:async()=>({nombre:'original.pdf',data:'pdf-test'}),
    _datosFiscalesDesdeNombrePdf:()=>({tipoOriginal:1,tipo:1,puntoVenta:2,numero:mismatch?120:119}),
    _consultarFacturaExternaOficial:()=>{apiCalls++; throw Error('API no disponible');},
    fetch:()=>{apiCalls++; throw Error('API no disponible');},
    svPartialInvoices:require('../js/modules/partial-invoices'), FB_PATHS:{ventas:'sisventas/ventas'},
    currentUser:'Admin', importeComprobanteVenta:String, renderDetalleVenta:()=>{}, abrirResumenFactura:()=>{}
  };
  vm.createContext(ctx);
  vm.runInContext(source.slice(start,end),ctx);ctx.guardarFacturaExterna=ctx._svCargaOperacion_guardarFacturaExterna;
  return {b,ctx,notices,result:()=>({saved:b.commits.length?b.get('sisventas/ventas/test'):undefined,apiCalls})};
}

test('guarda PDF y datos manuales aunque la API no esté disponible',async()=>{
  const f=fixture(); await f.ctx.guardarFacturaExterna('V-TEST');
  const {saved,apiCalls}=f.result(); assert.equal(apiCalls,0);
  assert.equal(saved.factura.total,58080); assert.equal(saved.factura.iva,10080);
  assert.equal(saved.factura.cae,'86384383884227');
  assert.equal(saved.factura.fecha,'2026-09-23');
  assert.equal(saved.factura.comprobante.data,'pdf-test');
  assert.equal(saved.factura.validacionFiscal,'manual_sin_consulta_api');
  assert.equal(saved.factura.datos_fiscales,undefined);
  assert.equal(saved.items[0].nombre,'Original');
  assert.ok(f.notices.some(m=>m.includes('vinculada a la venta')));
  assert.ok(!f.notices.some(m=>m.includes('No se pudo guardar')));
});
for (const [name,options] of [['duplicados',{duplicate:true}],['datos distintos al nombre del PDF',{mismatch:true}]]) {
  test('rechaza '+name+' sin consultar la API',async()=>{
    const f=fixture(options); await f.ctx.guardarFacturaExterna('V-TEST');
    assert.equal(f.result().saved,undefined); assert.equal(f.result().apiCalls,0);
    assert.ok(f.notices.some(m=>m.includes('No se pudo guardar')));
  });
}

test('acuse perdido y relectura del PDF conservan una única auditoría',async()=>{
  const {ctx,b,notices}=fixture();
  const real=ctx.window.SVLaborWrites;
  let ts=1;
  ctx._leerAdjuntoFacturaExterna=async()=>({nombre:'original.pdf',data:'pdf-test',ts:ts++});
  ctx.window.SVLaborWrites={atomic:async o=>{await real.atomic(o);throw Error('sin acuse');}};
  await ctx.guardarFacturaExterna('V-TEST');
  assert.ok(notices.some(m=>m.includes('vinculada a la venta')));
  ctx.window.SVLaborWrites=real;
  await ctx.guardarFacturaExterna('V-TEST');
  assert.equal(notices.filter(m=>m.includes('vinculada a la venta')).length,2);
  assert.equal(b.commits.length,1);
  assert.equal(b.state.sisventas.ventas.test.audit.length,1);
  assert.equal(b.state.sisventas.comprobantesVenta['123_1_2_119'].ventaFbKey,'test');
});
for(const caso of ['registro concurrente','otra conversión','rechazo','sin coordinación','revocación']){
  test('sin éxito parcial ante '+caso,async()=>{
    const {ctx,b,notices}=fixture(),data=b.state.sisventas;
    if(caso==='registro concurrente')b.setHook(()=>{data.comprobantesVenta['123_1_2_119']={ventaFbKey:'otra'};});
    if(caso==='otra conversión')b.setHook(()=>{data.ventas.test.conversionId='nueva';});
    if(caso==='rechazo')b.setRejectPatch(()=>{throw Error('denegado');});
    if(caso==='sin coordinación')ctx.window.SVLaborWrites=null;
    if(caso==='revocación')ctx._leerAdjuntoFacturaExterna=async()=>{ctx._puedeCargarFacturaExterna=()=>false;return {};};
    await ctx.guardarFacturaExterna('V-TEST');
    assert.equal(b.commits.length,0);
    assert.equal(data.ventas.test.factura,undefined);
    assert.equal(data.comprobantesVenta['123_1_2_119']?.ventaFbKey,caso==='registro concurrente'?'otra':undefined);
    assert.ok(!notices.some(m=>m.includes('vinculada a la venta')));
  });
}
