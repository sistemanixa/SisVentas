'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),crypto=require('node:crypto');
const {createBackend,apply}=require('./labor-ui-flow.cjs'),Permission=require('../../js/core/permission-index'),Writer=require('../../js/core/sale-writer.v1'),Costs=require('../../js/core/sale-costs.v1'),Recovery=require('../../js/core/labor-write-recovery'),Commands=require('../../js/core/financial-commands'),{createPaymentCommands}=require('../../cotizador/payment-commands');
const {functionSource}=require('./app-functions.cjs');
async function fixture(){
 const historic={id:'V-OLD',responsableUid:'u',total:10.001,items:[{cod:'H',qty:1,punit:10.001,costoUnitarioCompra:3.3333,costoVersion:1}],pagos:[],totalPagado:0},physical={general:7.25,enCompra:2,stockFlowRevision:3,costoReferenciaStock:{unit:37}},backend=createBackend({ventas:{historic},pagos:{},inventario_operativo:{product:physical},comisiones:{old:{monto:7.77}}}),storage=new Map(),calls=[];let sequence=0,lost=null;
 apply(backend.state,require('../../cotizador/payment-membership-index').buildIndex({},{generation:'sale-advance-fixture',ready:true}).patch);
 backend.state.sv_permisos=Permission.build({admin:{acciones:{ventas:{crear:true,editar:true},cobranzas:{registrar:true}}}});
 const pointHandler=require('../fixtures/commercial-full-app.cjs').createPaymentHistoryHandler(backend);
 const payment=createPaymentCommands({authorize:backend.gateway.authorize,db:{ref:p=>({get:async()=>({val:()=>backend.get(p)})})},guard:backend.guard,store:backend.store,enabled:true,now:()=>1234});
 function host(){const page=backend.page(),root=page.context;root.sessionStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};root.crypto={subtle:crypto.webcrypto.subtle,randomUUID:()=> 'sale-advance-operation-'+(++sequence)};root.fbApp={options:{databaseURL:'https://sale-advance.fixture.invalid'}};root.fbDB.app=root.fbApp;root.fbAuth.app=root.fbApp;root.fbAuth.currentUser.getIdToken=async()=>'FICTICIO-SIN-VALIDEZ';root.fbPush=(_ref)=>({key:'sale-'+(++sequence)});
  root.fetch=async(url,opts)=>{if(opts.method==='GET'){let status=200,body;const handled=await pointHandler({method:'GET',url:new URL(url).pathname,headers:{authorization:opts.headers.Authorization}},{setHeader(){},writeHead(n){status=n;},end(raw){body=JSON.parse(raw);}});assert(handled);calls.push({url,method:'GET'});return{ok:status<300,status,json:async()=>structuredClone(body)};}const body=JSON.parse(opts.body);calls.push({url,body:structuredClone(body)});const actor=await backend.gateway.authorize({method:'POST',url:new URL(url).pathname,headers:{authorization:opts.headers.Authorization}});let data;if(url.endsWith('/laboral/operacion'))data={ok:true,...await backend.gateway.resolve(actor,body)};else if(url.endsWith('/laboral/capacidades'))data={ok:true,payments:{enabled:true,version:1},adminExpense:{enabled:false,version:1}};else if(url.endsWith('/laboral/escritura'))data=await backend.gateway.write(actor,body);else if(url.endsWith('/cobranzas/operacion'))data=await payment.execute(actor,body);else throw Error('Unexpected route '+url);if(lost&&url.endsWith(lost)){lost=null;throw Error('Synthetic lost ACK after commit');}return{ok:true,status:200,json:async()=>structuredClone(data)};};
  // Canonical recovery replaces the simplified helper.page recovery; storage persists across hosts.
  const events=new EventTarget();
  root.CustomEvent=CustomEvent;
  const dispatch=root.document?.dispatchEvent?.bind(root.document);
  root.document??={};
  root.document.dispatchEvent=event=>{
   if(event.type==='sisventas:labor-write-recovery')events.dispatchEvent(event);
   return dispatch?.(event)??true;
  };
  root.addEventListener=events.addEventListener.bind(events);root.removeEventListener=events.removeEventListener.bind(events);root.SVForegroundSession=require('../../js/core/foreground-session').create(root);root.SVLaborWriteRecovery=Recovery.create(root);root.SVFinancialCommands=Commands.create(root);root.SVSaleCosts=Costs.create(root);root.SVSaleWriter=Writer.create(root);vm.runInContext(fs.readFileSync(require.resolve('../../js/core/commercial-ownership.js'),'utf8'),root);for(const name of ['ventasPagosPersistirGuardarVenta','fbGuardarVenta'])vm.runInContext(functionSource(name),root);root.fechaVentaOrdenISO=v=>v;return {root,page};
 }
 const sale=()=>({id:'V-FIXTURE',fecha:'2026-12-13',fechaOrden:'2026-12-13',ts:1000,cliente:'Cliente ficticio',clienteFbKey:'customer',responsableUid:'u',conIva:false,total:274,items:[{productoFbKey:'product',cod:'P',desc:'Producto ficticio',qty:2,punit:137,sub:274,costoUnitarioCompra:40,costoTotalCompra:80,costoUnitarioPresupuestado:40,costoVersion:1,costoOrigen:'catalogo_verificado',costoCapturadoEn:1000}]});
 const advance=key=>({grupoPago:'advance-form-1',montoTotal:100.25,solicitudes:[{ventaFbKey:key,pagoKey:'advance-1',monto:100.25,pago:{fecha:'2026-12-13',usuario:'Ficticio',ts:1234}}]});
 return{backend,storage,calls,host,sale,advance,lose:route=>lost=route};
}
// Observe the recovery event rather than racing a fixed number of event-loop turns.
function until(root,check){
 return new Promise((resolve,reject)=>{
  const name='sisventas:labor-write-recovery';
  const stop=()=>{clearTimeout(timer);root.removeEventListener(name,observe);};
  const timer=setTimeout(()=>{stop();reject(Error('Expected recovery state did not arrive'));},3000);
  function observe(){
   try{const value=check();if(value){stop();resolve(value);}}
   catch(error){stop();reject(error);}
  }
  root.addEventListener(name,observe);
  observe();
 });
}
module.exports={fixture,until};