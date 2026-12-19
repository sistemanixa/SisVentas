'use strict';
// Ensayo local de los controladores reales. El transporte, la sesión y el DOM son sintéticos.
const {test}=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {load}=require('./helpers/app-functions.cjs');
const {source}=require('./helpers/active-app').readActiveApp();
const Validation=require('../js/v3/budget-integration');
const {webcrypto}=require('node:crypto');
// Reutilizar la preparación de las dos suites sin registrar sus pruebas ni alterar sus fuentes.
function fixture(file,from,to,result){
 const code=fs.readFileSync(require.resolve(file),'utf8').replace(/\r\n/g,'\n');
 const start=code.indexOf(from),end=code.indexOf(to,start);
 a.ok(start>=0&&end>start,file);
 return vm.compileFunction(code.slice(start,end)+'\nreturn '+result+';',
  ['a','vm','fs','load','source','require','Validation'])(a,vm,fs,load,source,require,Validation);
}
const {setup,H}=fixture('./sale-payment-history-rebuild-local.test.cjs',"const {createBackend,apply}","\ntest('Registro y",'{setup,H}');
const mount=fixture('./v4-budget-sale-controller-roundtrip.test.cjs','const functions=[','async function screen(','mount');
const sp='sisventas/ventas/s';
const points=[H.ROOT+'/records/s',sp,H.ROOT+'/current/s'];
function lab(){
 const f=setup(),storage=new Map(),sent=[],responses=[],errors=[],popups=[],paths=[];
 function page(){
  const app={options:{databaseURL:'https://fixture.invalid'}};
  const c=vm.createContext({console,Date,Math,Object,Array,Set,Map,JSON,Number,String,Promise,parseFloat,URL,TextEncoder,Uint8Array,
   setTimeout,clearTimeout,CustomEvent,AbortSignal,document:new EventTarget(),location:{hash:'#/detalle'},navigator:{onLine:true},
   currentUser:'Persona ficticia',currentUserUid:'u',currentRole:'admin',fbAuth:{app,currentUser:{uid:'u'}},
   PERMISOS_ROLES:{admin:{indiceRevision:1,bloqueados:[]}},fbDB:{app},crypto:webcrypto,
   sessionStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
   SISVENTAS_FUNCTIONS:{cotizadorProveedor:'https://fixture.invalid/'},
   SVServiceAuth:{headers:async base=>({...base,Authorization:'Bearer fixture-token'})},
   SVForegroundSession:{async waitVisible(){},holdDatabase(){return ()=>{};}},
   async fetch(url,opts){
    try{
     const path=new URL(url).pathname;
     a.equal(opts.method,'POST');a.equal(opts.cache,'no-store');
     const actor=await f.gateway.authorize({method:opts.method,url:path,headers:{authorization:opts.headers.Authorization}});
     if(path==='/laboral/capacidades')return Response.json({ok:true,payments:{enabled:true,version:1},adminExpense:{enabled:false,version:1}});
     a.equal(path,'/cobranzas/operacion');
     const body=JSON.parse(opts.body);sent.push({actor,body});
     const result=await f.api.execute(actor,body);responses.push(result);
     return Response.json(result);
    }catch(error){errors.push(error);throw error;}
   },
   permisoModulo:m=>['venta','detalle','cobranzas'].includes(m),SVSalePaymentHistorySDK:true,
   fbRef:(db,p)=>{a.equal(db,c.fbDB);return p;},fbPush:()=>({key:'one'}),
   async fbGet(path){
    paths.push(path);a.ok(points.includes(path));
    // El doble sólo modela el corte de cobertura. No prueba admisión de reglas.
    if(path!==sp&&!f.current())throw Error('Proyección fuera de revisión');
    const value=f.get(path);await f.onRead?.(path);
    return {val:()=>value};
   },
   _cobroNuevaClave:()=> 'group_one',getMontoRaw:()=>30,
   _cobranzaEstadoMonto:()=>({montoARS:30,montoOriginal:30,moneda:'ARS',tipoCambio:1,saldo:180}),
   _cobroBotonGuardar(){},async _leerDocumentoGestion(){return null;},
   _svMensajeConfirmacionComisiones:t=>t,previewDocumentoCobro(){},iniciarMonedaCobranza(){},
   logoImpresionActualUrl:()=>'',_cobroAbrirRecibo:(html,title)=>popups.push({html,title}),
   ventasList:[{...f.get(sp),fbKey:'s'}],prodData:[]
  });
  c.window=c;c.document.querySelectorAll=()=>[];
  vm.runInContext(fs.readFileSync(require.resolve('../js/core/commercial-ownership'),'utf8'),c);
  vm.runInContext(fs.readFileSync(require.resolve('../js/modules/commercial-document-controls'),'utf8'),c);
  const ui=mount(c,[]);
  load(c,['_svMensajeConfirmacionOT','_cobroLimpiarIntentosSesion','_cobroReiniciarIntento','_cobroPrepararIntento',
   'registrarPago','registrarCobrosCanonicos','_svCargaOperacion_registrarCobrosCanonicos','imprimirRecibo',
   'esVentaDeReclamo','nombreClienteVigente','obtenerMedioPagoConfig','formatoMedioPago','reintentarHistorialPagosVenta']);
  c.SVLaborWriteRecovery=require('../js/core/labor-write-recovery').create(c);
  c.SVFinancialCommands=require('../js/core/financial-commands').create(c);
  for(const [id,v] of Object.entries({'cob-venta':'V-001','cob-medio':'Efectivo','cob-fecha':'2026-12-01'}))ui.node(id).value=v;
  ui.node('cob-documento').files=[];
  async function pay(){
   await c.registrarPago();
   if(errors.length)throw errors[0];
   a.match(ui.messages.join(' '),/Pago registrado correctamente/);
   a.equal(popups.length,1,ui.messages.join(' '));
  }
  function detail(retry=false){
   if(retry)c.reintentarHistorialPagosVenta();
   else c.renderDetalleVenta(c.ventasList[0]);
   return c._svVentaPaymentHistoryReader.ensure(c._ventaDetalleActual);
  }
  return {...ui,c,pay,detail,html:()=>ui.node('venta-detalle-view').innerHTML};
 }
 return {page,f,sent,responses,errors,popups,paths,storage};
}
function history(page){
 const panel=page.html().split('id="venta-detalle-pagos"')[1]?.split('id="venta-detalle-auditoria"')[0];
 a.ok(panel);return panel;
}
function indicators(page){
 const section=page.html().split('id="venta-detalle-metricas"')[1]?.split('id="venta-detalle-seguimiento"')[0];
 a.ok(section);return section;
}
function hidden(page){
 const panel=indicators(page);
 a.match(panel,/Total venta/);a.match(panel,/Pagado/);a.match(panel,/Saldo/);
 a.doesNotMatch(panel,/\$\s*(?:20|30|50|150|180),00|Ver cobros|abrirCobrosDesdeDetalleVenta|% de la venta|cancelado|pendiente de cobro/);
 a.doesNotMatch(page.html(),/>Señado<|>Pago total<|>Pendiente de pago</);
}
function unavailable(page,state){
 hidden(page);
 a.equal(state.status,'error');a.equal(state.payments,null);
 const html=history(page);
 a.match(html,/Historial no disponible/);a.match(html,/reintentarHistorialPagosVenta\(\)/);
 a.doesNotMatch(html,/data-sale-payment|Registrar pago|Saldo pendiente:|Sin pagos registrados/);
}
function visible(page,state,paid,count){
 a.equal(state.status,'ready');a.equal(state.paidAmount,paid);
 a.equal(page.c._ventaDetalleActual.totalPagado,paid);
 a.ok(indicators(page).includes('$'+paid+',00'));
 a.ok(indicators(page).includes('$'+(200-paid)+',00'));
 const html=history(page);
 a.equal((html.match(/data-sale-payment/g)||[]).length,count);
 a.ok(html.includes('Saldo pendiente: $'+(200-paid)));
 a.doesNotMatch(html,/Reintentar|Historial no disponible/);
}
function received(x,page){
 a.equal(x.sent.length,1);a.equal(x.f.commits.length,1);a.equal(x.f.state.commands,1);
 a.equal(x.f.get(sp).totalPagado,50);
 const key=page.c._ultimoPagoId;
 a.equal(key,'one');a.equal(x.f.get('sisventas/pagos/'+key).monto,30);
 a.equal(x.responses[0].committed,true);
 a.match(x.popups[0].html,/Importe de este pago <strong>\$30,00 ARS/);
 a.match(x.popups[0].html,/Total abonado acumulado <strong>\$50,00 ARS/);
 a.match(x.popups[0].html,/Saldo pendiente <strong>\$150,00 ARS/);
 a.equal(page.c.SVLaborWriteRecovery.state(),null);
 a.equal(page.node('cob-venta').value,'');
 a.doesNotMatch(page.messages.join(' '),/Error|volver a registrar|No se pudo/i);
}
test('Cobro confirmado con historial pendiente, reabrir y reintentar sólo vuelve a leer',async()=>{
 const x=lab(),p=x.page();x.f.state.fail=true;
 await p.pay();received(x,p);
 a.equal(x.responses[0].historyStatus,'pending');
 const {actor,body}=x.sent[0],receipt='sv_labor_receipts/'+body.id;
 const saved=x.f.get(receipt),business=x.f.get('sisventas');
 a.equal(saved.result.committed,true);a.equal(x.f.current(),false);
 a.equal(x.f.get(points[0]).paymentHistory.paidAmount,20);
 const d=x.page();
 a.equal(d.c.SVLaborWriteRecovery.state(),null);
 unavailable(d,await d.detail());unavailable(d,await d.detail(true));
 a.deepEqual(x.paths,[points[0],points[0]]);
 a.equal(x.f.state.writes.length,0);
 // El trabajo local conservó el cuerpo original. El botón del detalle no publica proyecciones.
 x.f.state.fail=false;
 a.equal((await x.f.open().resolve(actor,body)).historyStatus,'ready');
 a.equal(x.f.current(),true);visible(d,await d.detail(true),50,2);
 a.equal((await x.f.open().resolve(actor,body)).historyStatus,'ready');
 const reopened=x.page();visible(reopened,await reopened.detail(),50,2);
 a.deepEqual(x.paths,[points[0],points[0],...points,...points]);
 a.deepEqual(x.f.get('sisventas'),business);a.deepEqual(x.f.get(receipt),saved);
 a.equal(x.f.state.writes.length,1);a.equal(x.popups.length,1);received(x,p);
});
test('Respuesta de venta anterior al cobro descartada al avanzar la revisión en medio de la consulta',async()=>{
 const x=lab(),d=x.page(),p=x.page();
 let release,started;
 const hold=new Promise(r=>{release=r;}),reading=new Promise(r=>{started=r;});
 x.f.onRead=async path=>{if(path===sp){started();await hold;}};
 const stale=d.detail();await reading;
 try{hidden(d);await p.pay();received(x,p);a.equal(x.responses[0].historyStatus,'ready');}
 finally{release();}
 unavailable(d,await stale);a.deepEqual(x.paths,points);
 visible(d,await d.detail(true),50,2);
 a.deepEqual(x.paths,[...points,...points]);a.equal(x.sent.length,1);
});
test('Anular desde el emisor real conserva el cobro en el historial, resta sólo el importe vigente',async()=>{
 const x=lab(),p=x.page();await p.pay();received(x,p);
 const d=x.page();visible(d,await d.detail(),50,2);
 const [row]=await d.c.SVFinancialCommands.annul('one','s',{motivo:'Prueba',fecha:'2026-12-02'});
 a.equal(row.pago.anulado,true);a.equal(row.venta.totalPagado,20);
 const fresh=x.page();visible(fresh,await fresh.detail(),20,2);
 a.match(history(fresh),/Anulado/);
 a.deepEqual(x.sent.map(({body})=>body.kind),['registrar','anular']);
 a.equal(x.f.commits.length,2);a.equal(x.f.state.writes.length,2);
 a.equal(x.f.get(points[2]).revision,3);a.equal(x.popups.length,1);
});
test('Cambio de revisión de permisos después de leer la venta descarta la consulta sin mostrar pagos',async()=>{
 const x=lab(),d=x.page();
 x.f.onRead=path=>{if(path===sp)d.c.PERMISOS_ROLES.admin.indiceRevision++;};
 a.equal((await d.detail()).status,'idle');hidden(d);
 a.doesNotMatch(history(d),/data-sale-payment|Registrar pago|Saldo pendiente:/);
 a.deepEqual(x.paths,points.slice(0,2));a.equal(x.sent.length,0);
});
test('Vía regional sin indicador SDK mantiene la lectura previa durante la consulta',async()=>{
 const x=lab(),d=x.page();d.c.SVSalePaymentHistorySDK=false;
 let calls=0;
 d.c.SVCommercialOwnership.request=async()=>{calls++;throw Error('Local sin conexión');};
 const task=d.detail();
 a.match(indicators(d),/\$180,00/);
 a.equal((await task).status,'error');a.equal(calls,1);
 a.match(indicators(d),/\$20,00/);a.match(indicators(d),/\$180,00/);
 a.deepEqual(x.paths,[]);a.equal(x.sent.length,0);
});
