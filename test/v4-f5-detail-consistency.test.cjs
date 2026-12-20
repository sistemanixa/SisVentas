'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const read=name=>fs.readFileSync(require.resolve(name),'utf8').replace(/\r\n/g,'\n');
const prelude=read('./sale-payment-history-rebuild-ui.test.cjs').split("test('Cobro confirmado con historial pendiente")[0];
const {lab,history,indicators,visible,hidden,received}=vm.compileFunction(prelude+
 '\nreturn {lab,history,indicators,visible,hidden,received};',['require'])(require);
const Matcher=require('../cotizador/payment-membership-matcher');
const {paymentHistory}=require('../cotizador/commercial-sale-payments');
function commercial(){
 const x=lab(),p=x.page(),{c}=p,gets=[];
 delete c.SVSalePaymentHistorySDK;
 c.fbAuth.currentUser.getIdToken=async()=>'demo';
 c.structuredClone=structuredClone;
 const transport=c.fetch;
 c.SISVENTAS_FUNCTIONS.cotizadorProveedor='https://fixture.invalid';
 c.fetch=async(url,options)=>{
  if(options.method!=='GET')return transport(url,options);
  a.equal(options.cache,'no-store');a.equal(url,'https://fixture.invalid/comerciales/ventas/registro/s?para=pagos');
  const record=x.f.get('sisventas/ventas/s');
  const payments=Object.entries(x.f.get('sisventas/pagos')).map(([fbKey,row])=>({...row,fbKey}));
  const sale={...record,fbKey:'s'};
  const h=paymentHistory(record,sale,payments.filter(p=>Matcher.belongsToSale(p,sale)));
  gets.push(h.paidAmount);
  const response=Response.json({ok:true,fbKey:'s',record,paymentHistory:h});
  await x.wait?.();
  return response;
 };
 return Object.assign(x,{p,c,gets});
}
for(const [total,paid,label] of [[200,199.99,'Señado'],[200,199,'Señado'],[0.5,0,'Pendiente de pago'],[200,200,'Pago total']]){
 test('Detalle comercial · '+paid+'/'+total+' conserva estado por centavos',async()=>{
  const x=commercial(),{p}=x;
  const sale={...x.f.get('sisventas/ventas/s'),total,totalPagado:paid};
  x.f.tree.sisventas.ventas.s=sale;
  x.f.tree.sisventas.pagos.initial.monto=paid;
  p.c.ventasList=[{...sale,fbKey:'s'}];
  const state=await p.detail();
  a.equal(state.status,'ready');a.equal(state.paidAmount,paid);
  a.ok(p.html().includes('>'+label+'<'),p.html().match(/>(Pago total|Señado|Pendiente de pago)</g)?.join());
  a.equal(history(p).includes('Registrar pago'),paid<total);
  a.equal(indicators(p).includes('100% de la venta'),paid===total);
  a.deepEqual(x.gets,[paid]);a.equal(x.sent.length,0);a.deepEqual(x.paths,[]);
 });
}
test('Detalle comercial · registrar y anular retiran el saldo anterior y consultan sólo una vez por cambio',async()=>{
 const x=commercial(),{p,c}=x;
 visible(p,await p.detail(),20,1);
 const reader=c._svVentaPaymentHistoryReader,old=c._ventaDetalleActual;
 const gate=Promise.withResolvers();
 x.wait=()=>gate.promise;
 await p.pay();received(x,p);
 a.equal(reader.state(old).status,'pending');a.equal(reader.state(old).payments,null);
 hidden(p);x.wait=null;gate.resolve();
 visible(p,await reader.ensure(c._ventaDetalleActual),50,2);
 const [r]=await c.SVFinancialCommands.annul('one','s',{motivo:'Error de prueba'});
 a.equal(r.pago.anulado,true);
 visible(p,await reader.ensure(c._ventaDetalleActual),20,2);
 a.deepEqual(x.gets,[20,50,20]);a.equal(x.f.commits.length,2);
 a.deepEqual(x.sent.map(s=>s.body.kind),['registrar','anular']);a.deepEqual(x.paths,[]);
});

test('Detalle · la respuesta anterior a la confirmación no puede reinstalar el saldo anterior',async()=>{
 const x=commercial(),{p,c}=x;
 const first=Promise.withResolvers(),gate=Promise.withResolvers();
 x.wait=()=>{first.resolve();return gate.promise;};
 const previous=p.detail();
 await first.promise;x.wait=null;
 await p.pay();received(x,p);
 visible(p,await c._svVentaPaymentHistoryReader.ensure(c._ventaDetalleActual),50,2);
 gate.resolve();
 a.equal((await previous).status,'idle');
 visible(p,c._svVentaPaymentHistoryReader.state(c._ventaDetalleActual),50,2);
 a.deepEqual(x.gets,[20,50]);
});
test('Detalle · la lectura comercial fallida posterior al cobro no revive el saldo anterior ni emite otro comando',async()=>{
 const x=commercial(),{p,c}=x;
 visible(p,await p.detail(),20,1);
 const active=c.fetch;
 c.fetch=(url,options)=>options.method==='GET'?Promise.resolve(Response.json({ok:false},{status:503})):active(url,options);
 await p.pay();
 received(x,p);
 const state=await c._svVentaPaymentHistoryReader.ensure(c._ventaDetalleActual);
 a.equal(state.status,'error');hidden(p);
 a.match(history(p),/Reintentar/);
 c.fetch=active;
 visible(p,await p.detail(true),50,2);
 received(x,p);
 a.deepEqual(x.gets,[20,50]);
});
test('Detalle · un cobro en otra venta deja intacto el historial abierto',async()=>{
 const x=commercial(),{p,c}=x;
 visible(p,await p.detail(),20,1);
 const before=p.html();
 const result=await c.SVFinancialCommands.register({grupoPago:'other',montoTotal:15,solicitudes:[
  {ventaFbKey:'v0',pagoKey:'other',monto:15,pago:{fecha:'2026-12-02'}}]});
 a.equal(result[0].venta.fbKey,'v0');
 a.equal(result[0].venta.totalPagado,15);
 visible(p,c._svVentaPaymentHistoryReader.state(c._ventaDetalleActual),20,1);
 a.equal(p.html(),before);a.deepEqual(x.gets,[20]);
 a.equal(x.f.commits.length,1);
});
test('Detalle · una apertura pendiente queda retirada antes de aceptar una nueva imputación de cuenta',async()=>{
 const x=commercial(),{p,c}=x;
 const reader=c._svVentaPaymentHistoryReader=c.SVSalePaymentHistory.create(c);
 c._ventaDetalleActual=null;
 const opening=reader.opening(()=>true);
 const stale=await opening.read('s');
 const result=await c.SVFinancialCommands.register({grupoPago:'both',origen:'cuenta_corriente',montoTotal:45,solicitudes:[
  {ventaFbKey:'v0',pagoKey:'other',monto:15,pago:{fecha:'2026-12-02'}},
  {ventaFbKey:'s',pagoKey:'one',monto:30,pago:{fecha:'2026-12-02'}}]});
 a.equal(result.length,2);
 a.throws(()=>opening.commit(stale),{name:'AbortError'});
 a.equal(reader.state(stale).status,'idle');
 a.deepEqual(x.gets,[20]);a.equal(x.sent.length,1);
 visible(p,await p.detail(),50,2);
 a.deepEqual(x.gets,[20,50]);a.equal(x.f.commits.length,1);
});

test('Detalle · el escritor compatible y su reintento por grupo confirmado no duplican ingresos',async()=>{
 const x=commercial(),{p,c}=x,patches=[];
 const {apply}=require('./helpers/labor-ui-flow.cjs');
 require('./helpers/app-functions.cjs').load(c,['_cobroMetaComprobante','ventaValidaParaMetricas','_svRegistroPerteneceVenta','_svResumenPagoVentaDesdeLista','anularPago']);
 c.SVFinancialCommands=null;
 Object.assign(c,{fbGet:async path=>({val:()=>x.f.get(path)}),fbUpdate:async(path,patch)=>{
  a.equal(path.replace(/\/$/,''),'sisventas');patches.push(patch);apply(x.f.tree.sisventas,patch);
 },fbRunTransaction:async(path,fn)=>{
  a.equal(path,'sisventas/control_cobros');const v=fn(x.f.get(path));
  if(v===undefined)return {committed:false};
  apply(x.f.tree,{[path]:v});return {committed:true};
 }});
 visible(p,await p.detail(),20,1);
 const command={grupoPago:'compat',solicitudes:[{ventaFbKey:'s',pagoKey:'two',monto:30,pago:{monto:30,fecha:'2026-12-01'}}]};
 const reader=c._svVentaPaymentHistoryReader;
 for(let i=0;i<2;i++){
  const rows=await c.registrarCobrosCanonicos(command);
  a.equal(rows[0].venta.totalPagado,50);
  visible(p,await reader.ensure(c._ventaDetalleActual),50,2);
  a.equal(patches.length,1);
 }
 c._historialPagosCompleto=Object.entries(x.f.get('sisventas/pagos')).map(([fbKey,r])=>({...r,fbKey}));
 Object.assign(c,{_cobrosAnulando:new Map(),_cobroProgresoAnulacion(){},tienePermiso:k=>k==='cobranzas.anular',svConfirm:async()=>true,svPrompt:async()=>'Error de prueba',svFechaLocalISO:()=> '2026-12-02'});
 await c.anularPago('two');
 a.equal(patches.length,2,p.messages.join());
 visible(p,await reader.ensure(c._ventaDetalleActual),20,2);
 a.equal(x.f.get('sisventas/ventas/s').totalPagado,20);
 a.equal(x.sent.length,0);
});

function hide(c,value){
 c.document.hidden=value;
 c.document.dispatchEvent(new Event('visibilitychange'));
}
async function paymentWhileHidden(){
 const x=commercial(),{p,c}=x;
 visible(p,await p.detail(),20,1);
 const transport=c.fetch,sent=Promise.withResolvers(),ack=Promise.withResolvers();
 c.fetch=async(url,options)=>{
  const result=await transport(url,options);
  if(url.endsWith('/cobranzas/operacion')){
   sent.resolve();await ack.promise;
  }
  return result;
 };
 const task=p.pay();
 await sent.promise;
 hide(c,true);ack.resolve();await task;
 received(x,p);a.deepEqual(x.gets,[20]);a.deepEqual(x.paths,[]);
 return x;
}
test('Detalle · el acuse con pestaña oculta retira el cobro anterior antes de volver y no reenvía',async()=>{
 const x=await paymentWhileHidden(),{c,p}=x;
 const gate=Promise.withResolvers();x.wait=()=>gate.promise;
 hide(c,false);hide(c,false);
 hidden(p);gate.resolve();
 const current=c._svVentaPaymentHistoryReader;
 a.equal(current.state(c._ventaDetalleActual).status,'pending');
 visible(p,await current.ensure(c._ventaDetalleActual),50,2);
 a.deepEqual(x.gets,[20,50]);received(x,p);
});
for(const reason of ['session','database','permissions','selection','key','conversion','revision','otherPage','dispose']){
 test('Detalle · vuelta con '+reason+' no renueva desde el acuse de otra sesión o vista',async()=>{
  const x=await paymentWhileHidden(),{p,c}=x;
  if(reason==='session')c.document.dispatchEvent(new Event('sisventas:session-changed'));
  if(reason==='database')c.fbDB={};
  if(reason==='permissions')c.PERMISOS_ROLES.admin.indiceRevision++;
  if(reason==='selection')c._ventaDetalleActual={...c._ventaDetalleActual};
  if(reason==='key')c._ventaDetalleActual.fbKey='otra';
  if(reason==='conversion')c._ventaDetalleActual.conversionId='nueva';
  if(reason==='revision')c._ventaDetalleActual._svReadRevision=501;
  if(reason==='otherPage')c._svEsPaginaActiva=()=>false;
  if(reason==='dispose')c._svVentaPaymentHistoryReader.dispose();
  let draws=0;
  c.renderDetalleVenta=()=>draws++;
  hide(c,false);
  a.equal(draws,0);
  a.deepEqual(x.gets,[20]);a.equal(x.sent.length,1);a.equal(x.f.commits.length,1);
  if(reason==='session')a.equal(c._ultimoPagoId,'');else received(x,p);
 });
}
test('Detalle · interrumpir la relectura posterior al cobro nunca deja una espera sin consulta al regresar',async()=>{
 const x=commercial(),{p,c}=x;
 visible(p,await p.detail(),20,1);
 const gate=Promise.withResolvers(),started=Promise.withResolvers();
 x.wait=()=>{started.resolve();return gate.promise;};
 await p.pay();await started.promise;
 const reader=c._svVentaPaymentHistoryReader;
 const late=reader.ensure(c._ventaDetalleActual);
 hide(c,true);x.wait=null;hide(c,false);
 a.equal(reader.state(c._ventaDetalleActual).status,'pending');
 const active=reader.ensure(c._ventaDetalleActual);gate.resolve();
 a.equal((await late).status,'idle');
 visible(p,await active,50,2);
 a.deepEqual(x.gets,[20,50,50]);received(x,p);
});

test('Detalle · vuelta con pagos ya leídos sin cambios no vuelve a consultar',async()=>{
 const x=commercial(),{p,c}=x;
 visible(p,await p.detail(),20,1);
 hide(c,true);hide(c,true);hide(c,false);hide(c,false);
 a.deepEqual(x.gets,[20]);a.deepEqual(x.sent,[]);a.deepEqual(x.paths,[]);
});
