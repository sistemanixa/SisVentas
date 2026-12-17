'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {load}=require('./helpers/app-functions.cjs');
function fixture(){
 const calls=[],sale={fbKey:'venta_A',id:'V-42',cliente:'uno'},budget={fbKey:'p_A',id:'P-42'};
 const root={_ventaDetalleActual:{id:'V-42',fbKey:'venta_B'},tienePermiso:()=>true};
 const ctx=load({window:root,currentRole:'admin',escapeHTML:String,jsStringAttr:String,
  _svResolverVentaRegistro:()=>sale,ventaEstaAnulada:v=>!!v.anulada,ventaTieneNotaCreditoActiva:()=>false,
  ventasPuedeVerTodas:()=>true,ventaPerteneceUsuarioActual:()=>false,
  _svResolverClienteRegistro:()=>null,svValidarSalidaComercial:()=>true,_svTotalVentaCanonico:()=>121,
  imprimirComprobanteVentaActual:v=>calls.push(v?.fbKey),notify:()=>{},setTimeout:()=>calls.push('delayed'),
  pptoActualId:null,buscarPptoPorRef:()=>budget,_pptoEliminacionEnCurso:()=>false,
  pptoAccionPermitidaParaRol:()=>true,verPpto:key=>{ctx.pptoActualId=key;},pptoEnviarCliente:()=>calls.push(ctx.pptoActualId)},
  ['pdfYWhatsappVenta','renderVentasAccionesTabla','renderPptoAccionesTabla','ejecutarAccionPptoTabla']);
 return {ctx,calls,sale,budget,root};
}
test('venta comparte sólo la clave exacta sin sustituir otra ficha',()=>{
 const {ctx,calls,root,sale}=fixture();
 const prior=root._ventaDetalleActual;
 ctx.pdfYWhatsappVenta('venta_B');ctx.pdfYWhatsappVenta('42');ctx.pdfYWhatsappVenta('');
 assert.deepEqual(calls,[]);ctx.pdfYWhatsappVenta('venta_A');
 assert.deepEqual(calls,['venta_A']);assert.equal(root._ventaDetalleActual,prior);
 sale.anulada=true;ctx.pdfYWhatsappVenta('venta_A');assert.equal(calls.length,1);
});
test('revocación de titular impide preparar PDF de venta',()=>{
 const {ctx,calls}=fixture();ctx.ventasPuedeVerTodas=()=>false;
 ctx.pdfYWhatsappVenta('venta_A');assert.deepEqual(calls,[]);
});
test('presupuesto exige clave propia, permiso vigente y ausencia de conversión',()=>{
 const {ctx,calls,budget}=fixture(),run=k=>ctx.ejecutarAccionPptoTabla('enviar_cliente',k);
 run('P-42');run('p_B');assert.deepEqual(calls,[]);run('p_A');assert.deepEqual(calls,['p_A']);
 for(const field of ['ventaFbKey','ventaGeneradaId','ventaGeneradaFbKey','ventaId']){
  budget[field]='v';run('p_A');delete budget[field];
 }
 ctx.pptoAccionPermitidaParaRol=()=>false;run('p_A');assert.equal(calls.length,1);
});
test('ambas listas conservan iconos y omiten compartir referencias no válidas',()=>{
 const {ctx,sale,budget}=fixture();
 for(const [render,r] of [[ctx.renderVentasAccionesTabla,sale],[ctx.renderPptoAccionesTabla,budget]]){
  const row=render(r);for(const icon of ['ti-brand-whatsapp','ti-printer','ti-copy'])assert.ok(row.includes(icon));
  assert.ok(!render({...r,fbKey:null}).includes('ti-brand-whatsapp'));
  assert.ok(!render({...r,anulada:true,ventaFbKey:'v'}).includes('ti-brand-whatsapp'));
 }
});
