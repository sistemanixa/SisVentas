'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {source}=require('./helpers/active-app').readActiveApp();
const {load}=require('./helpers/app-functions.cjs');
const selector=source.split('\n').find(line=>line.startsWith("if(['127.0.0.1','localhost']")&&line.includes('maintenance_preview'));
const regional='https://sv-sale-payment-read-171899432710.us-central1.run.app',main='https://main.invalid';
function node(){
 return {style:{},children:[],append(...nodes){this.children.push(...nodes);},replaceChildren(){this.children=[];},setAttribute(){},removeAttribute(){}};
}
for(const preview of [false,true])for(const via of ['lista','conversión'])test('Detalle por '+via+' · preview '+preview+' · caída, nueva lectura explícita sin reenviar',async()=>{
 const calls=[],seen=[],panel=node(),events=new EventTarget(),cfg={ready:true,schema:1,generation:'g',revision:7,searchReady:true,searchSchema:1};
 const c={currentUserUid:'u',currentRole:'admin',location:{hostname:'127.0.0.1',hash:'#/detalle',search:preview?'?maintenance_preview=1':''},
  SISVENTAS_FUNCTIONS:{salePaymentHistoryReader:regional,cotizadorProveedor:main},URLSearchParams,TextEncoder,crypto:require('node:crypto').webcrypto,
  AbortController,AbortSignal,structuredClone,console:{warn(){}},fbDB:{},fbAuth:{currentUser:{uid:'u',getIdToken:async()=>'synthetic'}},
  document:Object.assign(events,{readyState:'loading',hidden:false,getElementById:id=>id==='venta-detalle-view'?panel:null,
    createElement:node,createTextNode:text=>({text})}),
  permisoModulo:k=>k==='detalle',svPuedeLeerDominio:k=>k==='ventas',svFilaTieneTextoSeleccionado:()=>false,
  fbRef:(db,path)=>path,fbGet:async path=>({val:()=>{
   if(['sv_commercial_pages_config','sv_commercial_pages/v1/coverage'].includes(path))return cfg;
   if(path.startsWith('sv_commercial_pages/v1/lookup/'))return {sale1:true};
   if(path==='sv_commercial_pages/v1/records/sales/sale1')return {key:'sale1',ownerUid:'u'};
   a.fail(path);
  }}),
  fetch:async(url,options)=>{
   calls.push([url,options.method]);
   if(calls.length===1)throw TypeError('Failed to fetch');
   return {ok:true,status:200,json:async()=>({ok:true,fbKey:'sale1',record:{id:'V-1',total:120},paymentHistory:{schema:1,source:'global',payments:[],paidAmount:0,complete:true}})};
  },ventasList:[],_ventaDetalleActual:{fbKey:'old'},notify(){},toggleImagenComprobante(){},_svResolverVentaRegistro:id=>c.ventasList.find(x=>x.id===id),
  ventasPuedeVerTodas:()=>true,fbCargarProductos(){},ventaDetalleRepararVinculoOT(){},renderDetalleVenta(v){c._ventaDetalleActual=v;seen.push(v.fbKey);}};
 c.window=c;vm.createContext(c);vm.runInContext(selector,c);
 for(const file of ['core/commercial-ownership','core/sale-payment-history.v1','core/commercial-pages-reader.v1','modules/sales-indexed-host.v1'])
   vm.runInContext(fs.readFileSync(require.resolve('../js/'+file+'.js'),'utf8'),c);
 load(c,['verVenta','verDetalleVenta']);
 await c.SVCommercialPagesHost.start(()=>true);
 const open=()=>via==='lista'?c.verVenta('V-1',{}):c.verDetalleVenta('sale1');
 const get=[(preview?main:regional)+'/comerciales/ventas/registro/sale1?para=pagos','GET'];
 await open();a.deepEqual(calls,[get]);a.equal(c._ventaDetalleActual,null);a.deepEqual(seen,[]);
 a.match(panel.children[1].children[0].text,/No se pudo abrir/);
 await open();a.deepEqual(calls,[get,get]);a.deepEqual(seen,['sale1']);
 a.equal(c._svVentaPaymentHistoryReader.state(c._ventaDetalleActual).status,'ready');
});
