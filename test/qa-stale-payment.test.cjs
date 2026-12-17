'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs');
const fixture=fs.readFileSync(require.resolve('./v4-budget-sale-controller-roundtrip.test.cjs'),'utf8');
const {screen,convert,back}=Function('require',fixture.slice(0,fixture.indexOf('for(const estado of'))+';return {screen,convert,back};')(require);
for(const direct of [false,true])for(const stale of [false,true])test((direct?'Directo':'Servicio')+' tras reconversion - ficha '+(stale?'anterior':'actual'),async()=>{
 const x=await screen('visto'),{f,k,sp}=x;
 await convert(x);const first=structuredClone(x.c._ventaDetalleActual);
 await back(x);
 await convert(x);const current=structuredClone(x.c._ventaDetalleActual);
 a.notEqual(first.id,current.id);
 a.notEqual(first.conversionId,current.conversionId);
 const sale=stale?first:current;
 const db={ref:p=>({get:async()=>({val:()=>f.get(p)})})};
 const payments=require('../cotizador/payment-commands').createPaymentCommands({authorize:f.gateway.authorize,db,store:f.store,guard:f.guard,enabled:true});
 const command={id:'fixture-payment-one',kind:'registrar',opciones:{grupoPago:'group-one',solicitudes:[{ventaFbKey:k.sale,ventaId:sale.id,conversionId:sale.conversionId,presupuestoFbKey:sale.presupuestoFbKey,pagoKey:'payment-one',monto:100,pago:{fbKey:'payment-one',venta:sale.id,ventaId:sale.id,ventaFbKey:k.sale,monto:100,fecha:x.original.fecha,usuario:x.c.currentUser,ts:Date.now()}}],montoTotal:100}};
 const before=structuredClone(f.state.sisventas);
 let error;
 try{if(direct)await local(f,command.opciones);else await payments.execute(f.actor,command)}catch(e){error=e}
 const payment=f.get('sisventas/pagos/payment-one');
 if(stale){
  a.equal(payment,null,JSON.stringify({requested:sale.id,applied:payment?.ventaId,paid:f.get(sp).totalPagado}));
  a.deepEqual(f.state.sisventas,before);
  if(direct)a.match(error?.message||'',/venta|identidad|cambi/i);else a.equal(error?.status||error?.statusCode,409);
 }else{
  if(error)throw error;
  a.equal(payment.ventaId,current.id);
  a.equal(f.get(sp).totalPagado,100);
 }
});
async function local(f,opts){
 const c={fbDB:{},fbRef:(_,path)=>path,fbGet:async path=>({val:()=>f.get(path)}),
  fbRunTransaction:async(path,fn)=>{
   a.equal(path,'sisventas/control_cobros');
   const value=fn(f.get(path));
   if(value===undefined)return {committed:false};
   if(value===null)delete f.state.sisventas.control_cobros;
   else f.state.sisventas.control_cobros=structuredClone(value);
   return {committed:true};
  },
  fbUpdate:async(root,updates)=>{
   a.equal(root,'sisventas/');
   const copy=structuredClone(f.state.sisventas);
   for(const [path,value] of Object.entries(updates)){
    const parts=path.split('/'),last=parts.pop();
    parts.reduce((r,p)=>r[p]??={},copy)[last]=structuredClone(value);
   }
   Object.assign(f.state.sisventas,copy);
  }};
 require('./helpers/app-functions.cjs').load(c,['_svCargaOperacion_registrarCobrosCanonicos','_cobroMetaComprobante','ventaValidaParaMetricas','_svResumenPagoLegacyVenta','_svTotalVentaCanonico','_svResumenVentaCanonico','_svModeloVentasCanonico','ventasPagosV3Activo','ventasPagosV3Invocar']);
 return c._svCargaOperacion_registrarCobrosCanonicos(opts);
}
