const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm');
const html=fs.readFileSync('index.html','utf8');
const app=fs.readFileSync(html.match(/js\/app\.v[\d.]+js/)[0],'utf8');
const script=app.slice(app.indexOf('function svAf('),app.indexOf('function cargarConfigGeneral()'));
function setup(){
 const fields={};const db={cuit:'20-11111111-2',nombre:'Comercial',dir:'Local 1'};
 const ctx={SISVENTAS_FUNCTIONS:{emitirFactura:'/api/emitirArca'},document:{getElementById(id){return fields[id]??={value:'',style:{}}}},window:{SVServiceAuth:{headers:async h=>h},fbDB:{},fbAuth:{currentUser:{uid:'a'}},fbRef:()=>1,fbGet:async()=>({val:()=>db}),fbUpdate:async(_,d)=>Object.assign(db,d)},AbortSignal};
 vm.runInNewContext(script,ctx);ctx.svAfCargar(db);
 return {ctx,db,f:ctx.svAf};
}
test('La consulta no pisa datos sin revisión y preserva IIBB y fecha',async()=>{
 const {ctx,db,f}=setup();
 ctx.fetch=async()=>({ok:true,json:()=>({fecha:'01/01/2026',datos:{razonSocial:'EMISOR',condicionImpositiva:'Responsable inscripto'}})});
 f('iibb').value='inscripción';f('inicio').value='2020-01-01';
 await ctx.svConsultaEmisor({});assert.equal(f('razon').value,'');ctx.svAplicarEmisor();
 await ctx.svGuardarEmisor({});assert.equal(db.nombre,'Comercial');assert.equal(db.fiscal.iibb,'inscripción');assert.equal(db.fiscal.inicio,'2020-01-01');
 ctx.svAfCargar(db);assert.equal(f('razon').value,'EMISOR');
 ctx.svAfCargar({...db,cuit:'otro'});assert.equal(f('razon').value,'');
});
test('Un cambio de CUIT bloquea guardar y las respuestas tardías',async()=>{
 const {ctx,f,db}=setup();
 ctx.fetch=async()=>{f('cuit').value='20222222222';return {ok:true,json:()=>({datos:{razonSocial:'Otra',condicionImpositiva:'Exento'}})}};
 await ctx.svConsultaEmisor({});ctx.svAplicarEmisor();assert.equal(f('razon').value,'');
 f('razon').value='OTRA';f('iva').value='Exento';await ctx.svGuardarEmisor({});assert.equal(db.fiscal,undefined);
});
test('No se confunde producción con homologación',async()=>{
 const {ctx,f}=setup();ctx.fetch=async()=>({ok:true,json:()=>({ambiente:'produccion',conectado:true,cuit:ctx.svAfId(),vencimiento:'2030',puntos:['3']})});
 await ctx.svConexionEmisor({});assert.match(f('estado').textContent,/no disponible/);
});
test('No se imprime un domicilio de ejemplo ni se borra el bloque fiscal al editar General',()=>{
 assert.doesNotMatch(html,/Patagones 390|30-71234567-8/);assert.match(app,/fbUpdate\(window.fbRef\(window.fbDB,'sisventas\/config\/empresa'\), datos\)/);
});

test('Domicilio fiscal editable y persistente sin alterar General',async()=>{
 const {ctx,f,db}=setup();f('dir').value='Local 2';f('razon').value='Empresa';f('iva').value='Responsable inscripto';
 await ctx.svGuardarEmisor({});assert.equal(db.dir,'Local 1');assert.equal(db.fiscal.domicilio,'Local 2');
 ctx.svAfCargar(db);assert.equal(f('dir').value,'Local 2');
});

test('Las facturas nuevas informan concepto mixto sin selector y las notas conservan el original',()=>{
 assert.doesNotMatch(app,/sv-concepto/);assert.match(app,/opcionesEmision.concepto=3;/);
 assert.match(app,/venta: ventaFiscalNC, concepto:snapshot.concepto/);
 assert.match(app,/<\/strong> · Productos y servicios/);
});

test('La elección de impresión separa el resumen comercial del comprobante con CAE',()=>{
 const src=app.slice(app.indexOf('function verFacturaEmitida('),app.indexOf('function _normalizarTipoComprobanteFiscal('));
 const venta={factura:{fuente:'arca',cae:'123'}};
 const llamadas=[];
 const c={_svResolverVentaRegistro:()=>venta,ventaTieneNotaCreditoActiva:()=>false,imprimirVentaActual:(...a)=>llamadas.push(a),verComprobanteFacturaVenta:id=>llamadas.push(id)};
 vm.runInNewContext(src,c);
 c.verFacturaEmitida('', '123', 'venta',false);assert.deepEqual(llamadas.pop(),[true,null,venta,true]);
 c.verFacturaEmitida('', '123','venta',true);assert.equal(llamadas.pop(),'venta');
 assert.equal(venta.factura.cae,'123');
});

test('Vista de ARCA con CAE guardado no necesita popup ni consulta',async()=>{
 const v={factura:{fuente:'arca',cae:'123',datos_fiscales:{cae:'123',detalle:[{}]}}};
 const calls=[],c={_svResolverVentaRegistro:()=>v,imprimirVentaActual:(...args)=>calls.push(args)};
 require('./helpers/app-functions.cjs').load(c,['verComprobanteFacturaVenta']);
 await c.verComprobanteFacturaVenta('venta');assert.deepEqual(calls,[[true,null,v,false]]);
});
