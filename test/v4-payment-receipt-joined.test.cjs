'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {create}=require('./helpers/purchase-receipt-interleave.cjs');
const {createLaborWriteGateway}=require('../cotizador/labor-write-gateway');
const {createPaymentCommands}=require('../cotizador/payment-commands');
const {digest}=require('../cotizador/labor-guard');
const Financial=require('../cotizador/sale-financial-dependencies-model');
const Graph=require('../cotizador/sale-delete-target-index');
const nativeProfile={indiceRevision:1,indiceVersion:2,
 indiceModulos:{venta:true,detalle:true,ordenes:true,balancecompra:true,cuentacorriente:true,cobranzas:true},
 acciones:{ordenes:{registrarRecepcion:true},cobranzas:{registrar:true,anular:true}}};
const body={kind:'registrar',id:'f5-site-receipt-1',opciones:{grupoPago:'group',origen:'cuenta_corriente',montoTotal:20,
 solicitudes:[{ventaFbKey:'s',ventaId:'V-0001',pagoKey:'pay',monto:20,pago:{clienteFbKey:'c',monto:20,fecha:'2026-12-20',medio:'Efectivo'}}]}};
function open(f){
 const db={ref:path=>({get:async()=>({val:()=>f.get(path)})})};
 const {store,guard}=f.runtime;
 const gateway=createLaborWriteGateway({db,guard,store,enabled:true,auth:{verifyIdToken:async(t,revoked)=>{
  a.equal(t,'fixture');a.equal(revoked,true);return {uid:'u',svAccessVersion:1};
 }}});
 const service=createPaymentCommands({authorize:gateway.authorize,db,guard,store,enabled:true,paymentView:true});
 const actor=url=>gateway.authorize({method:'POST',url,headers:{authorization:'Bearer fixture'}});
 return {
  execute:async input=>service.execute(await actor('/cobranzas/operacion'),structuredClone(input)),
  resolve:async input=>gateway.resolve(await actor('/laboral/operacion'),{id:input.id,digest:digest(input),paymentView:1},service.recoverView)
 };
}
function active(f,cents){
 a.equal(f.get(Financial.ROOT),null);
 a.equal(f.get(Graph.CONFIG+'/ready'),true);
 for(const key of ['sv_commercial_pages_config','sv_client_accounts_config'])a.equal(f.get(key+'/ready'),true);
 a.equal(f.get('sv_client_accounts/v1/sources/sales/s/public/balanceCents'),cents);
 a.equal(f.get('sv_commercial_pages/v1/records/sales/s/balanceCents'),cents);
}
test('F5 · acuse perdido, recepción vinculada, consulta actual y anulación sin segundo movimiento',async()=>{
 const f=await create({aligned:true,nativeProfile});let send;
 try{
  active(f,10000);await open(f).execute(body);active(f,8000);
  const original=f.get('sv_labor_receipts/'+body.id),payment=f.get('sisventas/pagos/pay');
  send=f.receive();await Promise.race([send,f.reached]);a.equal(f.get('sv_client_accounts_config/ready'),false);
  await f.project();await send;active(f,8000);
  a.equal(f.get('sisventas/ventas/s/items/0/costoUnitarioCompra'),20);
  a.deepEqual(f.get('sv_labor_receipts/'+body.id),original);a.deepEqual(f.get('sisventas/pagos/pay'),payment);
  const count=f.serverWrites.length;
  const restored=await open(f).resolve(body);
  a.equal(restored.paymentView.resultados[0].venta.totalPagado,20);a.equal(f.serverWrites.length,count);
  const cancel={kind:'anular',id:'f5-site-cancel-1',ventaKey:'s',pagoKey:'pay',motivo:'Revisión'};
  await open(f).execute(cancel);active(f,10000);
  const verified=await open(f).resolve(cancel);
  a.equal(verified.paymentView.resultados[0].pago.anulado,true);a.equal(f.serverWrites.length,count+1);
  a.equal(f.get('sv_labor_indexes/paymentRefs_v1/coverage/sequence'),2);
  a.equal((await open(f).resolve(body)).paymentView,undefined);
  a.equal(f.serverWrites.length,count+1);
 }finally{await f.close();await send?.catch(()=>{});}
});
for(const point of [1,2])test('F5 · aparición financiera antes del control '+point+' veta el cobro',async()=>{
 const f=await create({aligned:true,nativeProfile});
 try{
  const initial=f.state(),{store}=f.runtime,exists=store.exists;let seen=0;
  store.exists=async key=>key===Financial.ROOT&&++seen===point?true:exists(key);
  await a.rejects(open(f).execute(body),{code:'SV_PAYMENT_INDEX_INVALID'});
  a.equal(seen,point);a.equal(f.serverWrites.length,0);a.deepEqual(f.state(),initial);
 }finally{await f.close();}
});
