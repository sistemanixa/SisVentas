'use strict';
// Business-flow regression. Only fixture records and in-memory requests.
// No HTTP server, local browser, real credentials or simulated timing.
const {test}=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {createCoordinatedBackend}=require('./helpers/coordinated-backend.cjs');
const Port=require('./helpers/commercial-budget-port.cjs');
const Chain=require('./helpers/historical-reference-chain.cjs');
const {load}=require('./helpers/app-functions.cjs');
const {source}=require('./helpers/active-app').readActiveApp();
const {digest}=require('../cotizador/labor-guard');
const Return=require('../cotizador/sale-return-to-budget');
const {normalizeRtdb}=require('../cotizador/payment-membership-index');
const Validation=require('../js/v3/budget-integration');
const {webcrypto}=require('node:crypto');
const Recovery=require('../js/core/labor-write-recovery.js');
function session(c){
 // Use the actual fixture session installed by historical-reference-chain.
 a.equal(c.crypto,webcrypto);
 a.ok(c.sessionStorage);a.ok(c.fbDB.app.options.databaseURL);
 const auth=c.SVServiceAuth.headers;
 c.SVServiceAuth.headers=async(base,...rest)=>({...base,...await auth(base,...rest)});
}
const functions=[
 'esVentaDeReclamo','_svAplicarHistorialPagosVenta',
 '_svPagoValido','ventasPagosV3Activo',
 '_svModeloVentasCanonico',
 'precioGremioARSDesdeProducto','_svClienteClaves','_svResumenVentaCanonico','ventasPagosV3Invocar',
 'descripcionVisibleItemDocumento','ventaTieneDescuentoItem','ventaEsTecnica','totalPagadoGasto',
 'itemVentaEsManoDeObraReporte','normalizarCodigoProducto','productoCoincideItemVenta',
 'normalizarNumeroExcel','pptoPuedeEditar','obtenerCostoUnitarioVenta','_codigoProductoComparable',
 'urlImagenProductoVisual','_costoItemVentaAuditado','_svVariantesClaveCliente','_svResolverClienteRegistro',
 '_svTxtNombre','_svPagosGlobalesRelacionadosVenta','_svPagosEmbebidosVenta','_svPagosCanonicosVenta',
 '_svTotalVentaCanonico','pptoNormalizarItemGuardado','ventaNormalizarDescuentoParaVista','ventaComisionadoPrincipalIdentidad',
 '_ventaIdentidadesCoinciden','normalizarEstadoGasto','_fechaModificacionVentaLegible','ventaTienePagoTotal',
 'comparacionMargenExteriorVenta','obtenerProductoPorCodigoVenta','productoEstaActivo',
 '_svDireccionClienteDocumento','_mostrarFecha','pptoNumeroGuardado','pptoModeloEconomicoCanonico',
 'importeComprobanteVenta','botonImagenComprobante','puedeEditarPresupuestoPermiso','puedeVerMargenPresupuesto',
 'checkDepreciacionPpto','_redondearPrecioActual','obtenerCostoUnitarioDetalleVenta','productoRefDesdeItem',
 'jsStringAttr','productoDesdeItem','imagenProductoItemHTML','obtenerCostoItemVenta','obtenerDolarReferenciaProducto',
 '_margenCostoGananciaHTML','pptoEstadoVisible','_svVentaClaves','_svResolverClienteDocumento','ventaTieneNotaCreditoActiva',
 'ventaDetalleResolverOT','estadoPagoEfectivoVenta','resumenEconomicoComprobanteVenta','_svResumenPagoLegacyVenta',
 'ventaDetalleVinculoOT','puedeVerMargenVenta','ventaEstaAnulada','_puedeCargarFacturaExterna','_comisionadosVentaTarjeta',
 'ultimaModificacionVentaVisible','puedeEditarVentaPermiso','ventaCreadorBadge','precioUnitarioConDescuentoHTML',
 'comparacionMargenExteriorVentaHTML','productosInactivosDocumento','ventaDetalleOTFinalizada','ventaDetalleOTEnCurso','svTextoLegible',
 'verPpto','renderTimeline','renderAudit','renderAcciones','buscarPptoPorRef','pptoAccion','pptoAccionPermitidaParaRol',
 'pptoEstaVencidoParaActualizar','_pptoFechaISO','_convertirPresupuestoEnVentaAtomico','svCapturarContextoOperacion',
 'svNavegarDirecto','verDetalleVenta','_svResolverVentaRegistro','_svRegistroPerteneceVenta','ventasPuedeVerTodas',
 'moverVentaAPresupuesto','_svCargaOperacion_moverVentaAPresupuesto','renderDetalleVenta','pptoDatosParaVenta',
 'pptoV3Invocar','validarProductosActivosDocumento','ventaPorcentajeDescuentoEfectivo','ventaEsSinCargo','ventaSubtotalBruto',
 'ventaDetalleRepararVinculoOT','_ventaResolverIdentidadEmpleado','ventaComisionadoSecundarioIdentidad',
 '_set','_style','_hide','_block','pptoStateBadge','escapeHTML','_svTxtClave'
];
function mount(root,events){
 const elements=new Map(),prompt=[],pages=[],messages=[];
 function node(id){
  if(!elements.has(id)){
   const names=new Set();
   elements.set(id,{id,disabled:false,isConnected:true,style:{},dataset:{},innerHTML:'',textContent:'',value:'',
    classList:{contains:n=>names.has(n),add:n=>names.add(n),remove:n=>names.delete(n)},closest:()=>null,
    setAttribute(){},removeAttribute(){},querySelector:()=>null,querySelectorAll:()=>[]});
  }
  return elements.get(id);
 }
 root.document.getElementById=node;
 root.document.querySelector=q=>q==='[data-ppto-accion="convertir_venta"]'?node('convert'):null;
 Object.assign(root,{_svOperacionesSesionEpoch:1,APROBACION_CONFIG:{},pptoData:[],clientesData:[],pagosData:[],pagosList:[],otData:[],
  structuredClone,empData:{},stockData:{},gastosData:[],clientesUnificadosData:{},clientesUnificadosIndice:{},
  _comprobanteConImagen:{venta:false,ppto:false},_ventaImpConDetalle:false,_svModeloVentasV3Cache:null,_historialPagosCompleto:[],
  showPage(id){for(const n of pages)node('page-'+n).classList.remove('active');pages.push(id);node('page-'+id).classList.add('active');},
  svConfirm:msg=>new Promise(resolve=>prompt.push({msg,resolve})),notify:msg=>messages.push(msg),
  toggleImagenComprobante(){},fbCargarProductos(){},montarCreadorComercial(){},
  SVSaleBudgetTransition:require('../js/core/sale-budget-transition.v1'),
  SVSaleReturnCapability:require('../js/core/sale-return-capability.v1'),
  SisVentas:{carga:{mostrar(){events.push('busy');return ()=>events.push('idle');}},
   V3Bridge:{status:name=>({active:name==='ventasPagos'}),invoke(domain,method,args){a.ok(['presupuestos','ventasPagos'].includes(domain));return (domain==='presupuestos'?Validation:require('../js/v3/sales-integration'))[method](...args);}}}
 });
 for(const name of ['PPTO_ESTADOS','PPTO_ACCIONES','ACCIONES_CONFIG']){
  const decl=source.match(new RegExp('^var '+name+' = \\{[\\s\\S]*?^\\};','m'));
  a.ok(decl,name);vm.runInContext(decl[0],root);
 }
 load(root,functions);
 vm.runInContext(fs.readFileSync(require.resolve('../js/core/sale-payment-history.v1'),'utf8'),root);
 for(const file of ['commercial-approval','action-permissions']){
  const run=vm.runInContext('(function(setTimeout){\n'+fs.readFileSync(require.resolve('../js/modules/'+file),'utf8')+'\n})',root);
  run((fn,ms)=>setTimeout(fn,ms).unref());
 }
 return {node,prompt,pages,messages};
}
async function screen(estado,paired=false){
 const data={clientes:{other:{nombre:'Testigo'}},ventas:{},pagos:{},presupuestos:{},productos:{},ordenes:{},ordenes_trabajo:{}};
 const backend=await createCoordinatedBackend(data);
 Port.coordinate(backend);
 const who='Integrante sintético 0';
 backend.state.sv_usuarios={u:{uid:'u',nombre:who,rol:'admin',activo:true}};
 // Every screen gets independent globals. Bootstrap only while there are no business records.
 const make=()=>Chain.create({}, {...backend,synthetic:{data}});
 const f=await make(),other=paired?await make():null,k=f.keys;
 const bp='sisventas/presupuestos/'+k.budget,sp='sisventas/ventas/'+k.sale;
 const commit=f.store.commit;
 f.store.commit=async(...args)=>{
  await commit(...args);
  for(const [bucket,key] of [['presupuestos',k.budget],['ventas',k.sale]]){
   const rows=f.state.sisventas[bucket];
   if(Object.hasOwn(rows,key))rows[key]=normalizeRtdb(rows[key]);
  }
 };
 await f.createBudget();
 const when=f.root.svFechaLocalISO?f.root.svFechaLocalISO():new Date().toISOString().slice(0,10);
 const original={...f.get(bp),estado,fecha:when,aprobadoPor:who,aprobadoUid:'u',aprobadoEn:when,
  audit:[{usuario:who,fecha:when,accion:'Aprobado internamente'}]};
 if(estado!=='aprobado_int')original.enviadoEn=when;
 if(['visto','aceptado'].includes(estado))Object.assign(original,{vistoPor:'Testigo',vistoEn:when});
 if(estado==='aceptado')Object.assign(original,{aceptadoPor:'Testigo',aceptadoEn:when});
 await f.atomic('fixture-approval',{[bp]:original});
 return paired?[view(f),view(other)]:view(f);
 function view(f){
 const c=f.root;
 session(c);
 const events=[],ui=mount(c,events),commands=[];
 const send=c.fetch;
 const db={ref:p=>({get:async()=>({val:()=>f.get(p)})})};
 const ownership=require('../cotizador/commercial-ownership').createCommercialOwnership({
  db,enabled:true,auth:{verifyIdToken:async(token,revoked)=>{
   a.equal(token,'fixture-token');a.equal(revoked,true);return {uid:'u'};
  }},readAsUser:(p,actor)=>f.store.readAsUser(p,actor)
 });
 const history=require('../cotizador/commercial-sale-payments').create({ownership,store:f.store});
 c.fetch=async(url,opts)=>{
  a.equal(new URL(url).origin,'https://fixture.invalid');
  if(url.endsWith('/comerciales/ventas/registro/'+k.sale+'?para=pagos')){
   const req={method:'GET',url:new URL(url).pathname+'?para=pagos',headers:{authorization:opts.headers.Authorization}};
   const actor=await ownership.authorize(req,'ventas');
   const record=(await ownership.readAuthorizedRecordsByIds(actor,'ventas',[k.sale]))[k.sale];
   const result=await history.load({req,actor,saleKey:k.sale,record});
   return {ok:true,status:200,json:async()=>({ok:true,...result,record:{...result.record,fbKey:k.sale}})};
  }
  if(url.endsWith('/laboral/capacidades')){
   a.equal(opts.headers.Accept,'application/vnd.sisventas.sale-return.v1+json, application/json');
   await f.gateway.authorize({method:'POST',url:'/laboral/capacidades',headers:{authorization:opts.headers.Authorization}});
   return {ok:true,json:async()=>({ok:true,revision:'fixture-only',saleReturn:Return.capability({
    enabled:true,coordinated:true,originalBudget:true,rulesDigest:digest('synthetic-only')})})};
  }
  if(url.endsWith('/laboral/operacion')){
   const actor=await f.gateway.authorize({method:'POST',url:'/laboral/operacion',headers:{authorization:opts.headers.Authorization}});
   const data=await f.gateway.resolve(actor,JSON.parse(opts.body));
   return {ok:true,status:200,json:async()=>data};
  }
  if(url.endsWith('/laboral/escritura'))commands.push(JSON.parse(opts.body));
  return send(url,opts);
 };
 c.pptoData=[{...f.get(bp),fbKey:k.budget}];
 c.prodData=[{...f.get('sisventas/productos/'+k.product),fbKey:k.product}];
 c.clientesData=[{...f.get('sisventas/clientes/'+k.client),fbKey:k.client}];
 c.showPage('presupuesto');c.verPpto(k.budget);
 async function pay(){
  const payments=require('../cotizador/payment-commands').createPaymentCommands({authorize:f.gateway.authorize,
    db,store:f.store,guard:f.guard,enabled:true});
  await payments.execute(f.actor,{id:'fixture-payment-one',kind:'registrar',opciones:{grupoPago:'group-one',
    solicitudes:[{ventaFbKey:k.sale,ventaId:f.get(sp).id,presupuestoFbKey:f.get(sp).presupuestoFbKey,conversionId:f.get(sp).conversionId,pagoKey:'payment-one',monto:100,pago:{fecha:when,usuario:who,ts:Date.now()}}],montoTotal:100}});
  a.equal(f.get('sisventas/pagos/payment-one').monto,100);
  a.equal(f.get(sp).totalPagado,100);
 }
 return {...ui,c,commands,events,f,k,sp,bp,original,pay};
 }
}
async function clickTwice(x,act){
 const {prompt,messages}=x;
 const n=prompt.length,first=act(),second=act();
 a.equal(prompt.length,n+1,messages.join('\n'));
 prompt[n].resolve(true);await Promise.all([first,second]);
 a.equal(prompt.length,n+1);
}
function budgetReady({node,c,k,original}){
 a.equal(c.pptoActualId,k.budget);
 a.equal(node('ppto-det-numero').textContent,original.id);
 a.match(node('ppto-det-total').value,/300/);
 a.match(node('ppto-det-items').innerHTML,/SYN-CHAIN-P/);
 const html=node('ppto-acciones-lista').innerHTML;
 a.equal((html.match(/data-ppto-accion="convertir_venta"/g)||[]).length,1);
 a.match(html,/onclick="pptoAccion\(&quot;convertir_venta&quot;\)"/);
 a.doesNotMatch(html,/data-ppto-accion="ver_venta"/);
 a.equal(node('convert').disabled,false);
}
async function checkSale(x,paid=0){
 const {c,node,f,k,sp,bp,messages,pages}=x,sale=f.get(sp);
 a.ok(sale,messages.join('\n'));
 a.equal(pages.at(-1),'detalle',messages.join('\n'));a.equal(node('venta-detalle-view').style.display,'block');
 a.equal(c._ventaDetalleActual.fbKey,k.sale);a.equal(c._ventaDetalleActual.id,sale.id);
 a.equal(c.ventasList.length,1);
 const history=await c._svVentaPaymentHistoryReader.ensure(c._ventaDetalleActual);
 a.equal(history.status,'ready',JSON.stringify(history));a.equal(history.complete,true);
 a.equal(history.paidAmount,paid);
 const html=node('venta-detalle-view').innerHTML;
 a.match(html,/SYN-CHAIN-P/);a.match(html,/300/);
 a.match(html,/venta-detalle-auditoria/);
 a.equal((html.match(/onclick="moverVentaAPresupuesto\('/g)||[]).length,1,messages.join('\n'));
 a.ok(html.includes("moverVentaAPresupuesto('"+sale.id+"')"));
 a.equal(sale.presupuestoFbKey,k.budget);a.equal(sale.total,300);
 a.equal(sale.items[0].qty,3);a.equal(sale.items[0].costoTotalCompra,30);
 a.equal(f.get(bp).estado,'convertido');a.equal(f.get(bp).ventaGeneradaFbKey,k.sale);
 a.equal(f.get(bp).ventaId,sale.id);a.equal(f.get(bp).conversionEnCurso,undefined);
 a.deepEqual(sale,normalizeRtdb(sale));a.deepEqual(f.get(bp),normalizeRtdb(f.get(bp)));
 a.deepEqual(Object.keys(f.get('sisventas/ventas')),[k.sale]);
 a.deepEqual(Object.keys(f.get('sisventas/presupuestos')),[k.budget]);
 a.doesNotMatch(messages.join('\n'),/Error:|no encontrada|no encontrado/i);
}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function cycle(x,sale){
 const {f,bp,k}=x,conversionId=sale.conversionId;
 a.match(conversionId,uuid);
 const events=Object.values(f.get(bp).audit).filter(e=>e.conversionId===conversionId);
 const saleEvents=Object.values(sale.audit).filter(e=>e.conversionId===conversionId);
 a.equal(saleEvents.length,1);a.equal(events.length,2);
 const main=events.find(e=>e.tipo==='conversion_presupuesto_venta');
 a.deepEqual(saleEvents[0],main);
 const contact=events.find(e=>e.accion==='Cliente considerado visto y aceptado al convertir a venta');
 a.ok(contact);a.notEqual(contact,main);
 for(const e of [main,contact]){
  a.equal(e.ventaFbKey,k.sale);a.equal(e.presupuestoFbKey,k.budget);a.equal(e.ventaId,sale.id);
 }
 a.equal(main.actorUid,f.actor.uid);a.equal(main.estadoPresupuestoAnterior,x.original.estado);
}
async function convert(x){
 const {c,node,f,sp,commands,events}=x;
 budgetReady(x);
 const before=f.commits.length,counter=f.get('sisventas/contadores/venta'),sent=commands.length;
 await clickTwice(x,()=>c.pptoAccion('convertir_venta'));
 await checkSale(x);
 cycle(x,f.get(sp));
 a.equal(f.get('sisventas/contadores/venta'),counter+1);
 a.equal(commands.slice(sent).filter(Port.isConversion).length,1);
 const lock=x.bp+'/conversionEnCurso';
 a.deepEqual(commands.slice(sent).map(q=>[q.kind,q.path]),[['compare',lock],['atomic','']]);
 a.equal(f.commits.length,before+2);
 a.deepEqual(Object.keys(f.commits[before]).filter(p=>p.startsWith('sisventas/')),[lock]);
 a.equal(f.commits[before+1][lock],null);a.equal(f.commits[before+1][sp].id,f.get(sp).id);
 a.equal(node('convert').disabled,false);
 a.deepEqual(events.slice(-2),['busy','idle']);
 return f.get(sp);
}
async function back(x){
 const {c,f,k,sp,bp,messages,original,pages,events,commands}=x;
 const sale=f.get(sp),converted=f.get(bp),before=f.commits.length,sent=commands.length;
 await clickTwice(x,()=>c.moverVentaAPresupuesto(f.get(sp).id));
 a.equal(f.get(sp),null,messages.join('\n'));
 a.equal(f.commits.length,before+1);a.equal(commands.length,sent+1);
 a.equal(commands.at(-1).purpose,'sale-return-to-budget');
 a.deepEqual(commands.at(-1).expectedHashes,{[sp]:digest(sale),[bp]:digest(converted)});
 a.equal(pages.at(-1),'presupuesto');a.match(messages.at(-1),/reabierto/);
 a.equal(c.ventasList.length,0);a.equal(c.pptoData.length,1);
 a.deepEqual(events.slice(-2),['busy','idle']);
 const reopened=f.get(bp);
 for(const key of ['ventaId','ventaFbKey','ventaGeneradaId','ventaGeneradaFbKey','conversionEnCurso'])a.equal(Object.hasOwn(reopened,key),false);
 for(const key of ['id','estado','clienteFbKey','responsableUid','items','subtotal','total','conIva','iva','aprobadoPor','enviadoEn','vistoEn','vistoPor','aceptadoEn','aceptadoPor']){
  a.deepEqual(reopened[key],original[key],key);
  a.deepEqual(structuredClone(c.pptoData[0][key]),original[key],'ack '+key);
 }
 const last=Array.isArray(reopened.audit)?reopened.audit.at(-1):reopened.audit['retorno_'+reopened.retornoId];
 if(Array.isArray(converted.audit))a.deepEqual(reopened.audit.slice(0,-1),converted.audit);
 else a.deepEqual(reopened.audit,{...converted.audit,['retorno_'+reopened.retornoId]:last});
 a.match(reopened.retornoId,uuid);
 a.equal(last.retornoId,reopened.retornoId);a.notEqual(last.retornoId,sale.conversionId);
 a.equal(last.conversionId,sale.conversionId);
 a.equal(last.ventaFbKey,k.sale);a.equal(last.presupuestoFbKey,k.budget);
 a.equal(reopened.ventaOrigenId,sale.id);a.equal(reopened.ventaOrigenFbKey,k.sale);
 a.deepEqual(Object.keys(f.get('sisventas/presupuestos')),[k.budget]);
 c.verPpto(k.budget);
 budgetReady(x);
}
for(const estado of ['aprobado_int','enviado','visto','aceptado'])test('PP a venta y vuelta dos veces · '+estado,async()=>{
 const x=await screen(estado),{f,bp}=x;
 const sale=await convert(x);await back(x);
 const audit=f.get(bp).audit,previousCommands=structuredClone(x.commands);
 const second=await convert(x);a.notEqual(second.id,sale.id);
 a.notEqual(second.conversionId,sale.conversionId);
 const before=structuredClone(f.state.sisventas),n=f.commits.length;
 // Even if the previous command arrives late, the original receipt wins.
 for(const attempt of previousCommands.filter(cmd=>cmd.kind==='atomic')){
  const result=await f.gateway.write(f.actor,attempt);
  a.equal(result.committed,true);
 }
 a.equal(f.commits.length,n);a.deepEqual(f.state.sisventas,before);
 await back(x);
 a.equal(new Set([sale.conversionId,second.conversionId,audit.at(-1).retornoId,f.get(bp).retornoId]).size,4);
 a.deepEqual(f.get(bp).audit.slice(0,audit.length),audit);
 a.equal(f.get(bp).audit.filter(e=>e.tipo==='conversion_presupuesto_venta').length,2);
});
test('Cobro ingresado mientras se confirma el retorno deja venta y presupuesto íntegros',async()=>{
 const x=await screen('enviado'),{c,f,sp,bp,prompt,messages,pages}=x;
 const sale=await convert(x);
 const attempt=c.moverVentaAPresupuesto(sale.id);
 a.equal(prompt.length,2);
 await x.pay();
 const before=structuredClone(f.state.sisventas),commits=f.commits.length;
 prompt.at(-1).resolve(true);await attempt;
 a.match(messages.at(-1),/cobros/);a.equal(pages.at(-1),'detalle');
 a.equal(f.commits.length,commits);a.deepEqual(f.state.sisventas,before);
 a.equal(f.get(bp).estado,'convertido');a.equal(f.get(sp).totalPagado,100);
 c._svVentaPaymentHistoryReader.reset();
 c.verDetalleVenta(sale.id);await checkSale(x,100);
});

// Drop *only* the response after the actual gateway has acknowledged the write.
// The pending event, not a sleep or a fabricated receipt, signals when to check.
async function recover(x,action,match){
 const {c,f,commands}=x;
 const send=c.fetch,oldDispatch=c.document.dispatchEvent,oldEvent=c.CustomEvent;
 const recovery=c.SVLaborWriteRecovery=Recovery.create(c);
 const pending=Promise.withResolvers();
 c.CustomEvent=CustomEvent;
 c.document.dispatchEvent=event=>{
  if(event.type==='sisventas:labor-write-recovery'&&event.detail?.status==='unknown')pending.resolve(event.detail);
 };
 let dropped,checked;
 c.fetch=async(url,opts)=>{
  const response=await send(url,opts);
  if(url.endsWith('/laboral/operacion'))checked=JSON.parse(opts.body);
  if(response.ok&&url.endsWith('/laboral/escritura')&&match(JSON.parse(opts.body))){
   a.equal(dropped,undefined);
   dropped=JSON.parse(opts.body);
   throw Error('Respuesta perdida después de guardar');
  }
  return response;
 };
 const running=action();
 try{
  const info=await Promise.race([pending.promise,running.then(()=>a.fail('No hubo solicitud de comprobación'))]);
  a.equal(info.id,dropped.id);a.equal(info.count,1);
  const before=structuredClone(f.state.sisventas),n=f.commits.length,requests=commands.length;
  a.throws(()=>recovery.assertAvailable(),{code:'SV_LABOR_PENDING_OPERATION'});
  a.deepEqual(await recovery.check(),{status:'confirmed'});
  a.deepEqual(checked,{id:info.id,digest:info.digest});
  a.equal(recovery.state(),null);
  a.deepEqual(await recovery.check(),{status:'none'});
  const result=await running;
  a.equal(f.commits.length,n);a.equal(commands.length,requests);a.deepEqual(f.state.sisventas,before);
  return result;
 }finally{
  c.fetch=send;c.document.dispatchEvent=oldDispatch;c.CustomEvent=oldEvent;
 }
}
test('Conversión y retorno con ambos acuses perdidos recuperan el mismo intento sin reenvío',async()=>{
 const x=await screen('aprobado_int'),{c,f,k,sp,bp,commands}=x;
 const reviewed={...f.get(bp),fbKey:k.budget};
 const sale=await recover(x,()=>convert(x),Port.isConversion);
 const n=commands.length,commits=f.commits.length,before=structuredClone(f.state.sisventas);
 const existing=await c._convertirPresupuestoEnVentaAtomico(reviewed,x.original,{fecha:reviewed.fecha,usuario:c.currentUser});
 a.equal(existing.reutilizada,true);
 a.equal(existing.ventaFbKey,k.sale);a.equal(existing.venta.id,sale.id);
 a.equal(existing.venta.conversionId,sale.conversionId);
 a.equal(commands.length,n);a.equal(f.commits.length,commits);a.deepEqual(f.state.sisventas,before);
 await recover(x,()=>back(x),cmd=>cmd.purpose==='sale-return-to-budget');
 a.equal(f.get(sp),null);
 a.equal(f.get(bp).audit.filter(e=>e.tipo==='conversion_presupuesto_venta').length,1);
 a.equal(f.get(bp).audit.filter(e=>e.accion?.startsWith('Reabierto desde venta')).length,1);
});
for(const at of ['pregunta','envío'])test('Retorno pendiente durante '+at+' no puede devolver la nueva venta con la misma clave',async()=>{
 const [x,y]=await screen('aprobado_int',true),{c,f,bp,sp,commands,messages}=x;
 const first=await convert(y);
 c.ventasList=[{...f.get(sp),fbKey:x.k.sale}];
 c.showPage('detalle');c.verDetalleVenta(first.id);await checkSale(x);
 a.equal(c._svResolverVentaRegistro(first.id).fbKey,x.k.sale);
 const reached=Promise.withResolvers(),resume=Promise.withResolvers(),send=c.fetch;
 c.fetch=async(url,opts)=>{
  if(at==='envío'&&url.endsWith('/laboral/escritura')&&!commands.length){reached.resolve();await resume.promise;}
  return send(url,opts);
 };
 const pending=c.moverVentaAPresupuesto(first.id);
 a.equal(x.prompt.length,1);
 if(at==='envío'){
  x.prompt[0].resolve(true);
  await Promise.race([reached.promise,pending.then(()=>a.fail(messages.join('\n')))]);
 }
 await back(y);
 const current=await convert(y);
 a.notEqual(current.id,first.id);
 const before=structuredClone(f.state.sisventas),n=f.commits.length;
 if(at==='envío')resume.resolve();else x.prompt[0].resolve(true);
 await pending;
 a.equal(f.get(sp)?.id,current.id,'La venta nueva debe conservarse. '+messages.at(-1));
 a.equal(f.get(bp).estado,'convertido');
 a.equal(commands.length,at==='envío'?1:0);a.equal(f.commits.length,n);a.deepEqual(f.state.sisventas,before);
});
test('Historial con claves numéricas y de texto preserva el ciclo al volver y reconvertir',async()=>{
 const x=await screen('visto'),{f,bp}=x;
 const sale=await convert(x),original=f.get(bp);
 const [approval,contact,event]=original.audit;
 a.equal(event.conversionId,sale.conversionId);a.equal(contact.conversionId,sale.conversionId);
 const audit={0:event,contacto:contact,anterior:approval};
 await f.atomic('fixture-mixed-keys',{[bp]:{...original,audit}});
 a.deepEqual(f.get(bp).audit,audit);
 await back(x);
 const returned=f.get(bp);
 a.match(x.node('ppto-audit-log').innerHTML,/Reabierto desde venta/);
 a.match(x.node('ppto-audit-log').innerHTML,/Aprobado internamente/);
 a.deepEqual(returned.audit.contacto,contact);
 a.deepEqual(returned.audit.anterior,approval);
 const next=await convert(x);
 a.notEqual(next.conversionId,sale.conversionId);
 const rows=Object.values(f.get(bp).audit);
 for(const row of Object.values(returned.audit)){
  a.equal(rows.filter(r=>digest(row)===digest(r)).length,1);
 }
 await back(x);
});
test('renderAudit conserva la colección recibida y tolera entradas vacías de Firebase',async()=>{
 const {c,node}=await screen('visto');
 const row=Object.freeze({accion:'<Documento>',usuario:'Uno',fecha:'Día uno'});
 const last=Object.freeze({accion:'Final',usuario:'Dos',fecha:'Día dos'});
 for(const audit of [Object.freeze([row,null,last]),Object.freeze({0:row,hueco:null,retorno:last})]){
  const original=structuredClone(audit);
  c.renderAudit(Object.freeze({audit}));
  const html=node('ppto-audit-log').innerHTML;
  a.match(html,/Final[\s\S]*&lt;Documento&gt;/);a.doesNotMatch(html,/<Documento>/);
  a.deepEqual(audit,original);
 }
});
test('La evidencia de otra conversión no autoriza la devolución actual',async()=>{
 const x=await screen('visto'),{f,sp,bp,commands,c,messages}=x;
 await convert(x);
 const original=f.get(bp);
 const audit=structuredClone(original.audit);
 audit[1].conversionId=webcrypto.randomUUID();
 await f.atomic('fixture-inconsistent-events',{[bp]:{...original,audit}});
 const before=structuredClone(f.state.sisventas),sent=commands.length,n=f.commits.length;
 await clickTwice(x,()=>c.moverVentaAPresupuesto(f.get(sp).id));
 a.match(messages.at(-1),/auditoría|revisá/i);
 a.equal(commands.length,sent);a.equal(f.commits.length,n);a.deepEqual(f.state.sisventas,before);
});

test('F5 pago y edición en conversión identificada sin reenvío',async()=>{
 const x=await screen('aceptado'),{c,f,k,sp,bp,commands}=x;
 const reviewed={...f.get(bp),fbKey:k.budget};
 const sale=await recover(x,()=>convert(x),Port.isConversion);
 await x.pay();
 const before=f.get(sp),budget=f.get(bp),payment=f.get('sisventas/pagos/payment-one');
 a.equal(payment.conversionId,sale.conversionId);
 a.equal(payment.presupuestoFbKey,k.budget);
 a.equal(payment.ventaFbKey,k.sale);
 a.equal(payment.ventaId,sale.id);
 const count=commands.length,n=f.commits.length;
 const existing=await c._convertirPresupuestoEnVentaAtomico(reviewed,x.original,{fecha:reviewed.fecha,usuario:c.currentUser});
 a.equal(existing.reutilizada,true);a.equal(existing.venta.conversionId,sale.conversionId);
 a.equal(f.commits.length,n);a.equal(commands.length,count);
 a.deepEqual(f.get(sp),before);
 vm.runInContext(fs.readFileSync(require.resolve('../js/core/guarded-writes'),'utf8'),c);
 load(c,['ventasPagosPersistirGuardarVenta','fbGuardarVenta','fechaVentaOrdenISO']);
 c.SVV4CommercialObservationController=require('../js/core/v4/commercial-observation-controller');
 c.SVV4SaleObservationEdit=require('../js/core/v4/sale-observation-edit');
 const baseline={...before,fbKey:k.sale};
 const save=base=>c.fbGuardarVenta({...base,observaciones:'Nota posterior',obs:'Nota posterior'},base);
 const physical=f.get('sisventas/inventario_operativo');
 await a.rejects(save({...sale,fbKey:k.sale}),{code:'SV_V4_SALE_EDIT_CONFLICT'});
 a.equal(f.commits.length,n);
 const allowed=c.tienePermiso;c.tienePermiso=()=>false;
 await a.rejects(save(baseline),{code:'SV_V4_SALE_EDIT_DENIED'});
 c.tienePermiso=allowed;
 a.equal(f.commits.length,n);
 a.equal(await save(baseline),k.sale);
 a.equal(f.commits.length,n+1);
 a.equal(commands.length,count+1);
 a.deepEqual(Object.keys(commands.at(-1).value).sort(),[sp+'/obs',sp+'/observaciones']);
 a.deepEqual(f.get(sp),{...before,obs:'Nota posterior',observaciones:'Nota posterior'});
 a.deepEqual(f.get('sisventas/inventario_operativo'),physical);
 cycle(x,f.get(sp));
 a.equal(f.get(sp).observaciones,'Nota posterior');
 a.deepEqual(f.get(bp),budget);a.deepEqual(f.get('sisventas/pagos/payment-one'),payment);
});

for(const field of ['omit','conversionId','presupuestoFbKey','id','clear','stale','headers','fbKey'])test('F5 vínculo comercial '+field,async()=>{
 const x=await screen('aceptado'),{c,f,k,sp,bp,commands}=x;
 await convert(x);
 await x.pay();
 const before=f.get(sp),baseline={...before,fbKey:k.sale};
 vm.runInContext(fs.readFileSync(require.resolve('../js/core/guarded-writes'),'utf8'),c);
 load(c,['ventasPagosPersistirGuardarVenta','fbGuardarVenta','fechaVentaOrdenISO']);
 c.SVV4CommercialObservationController=require('../js/core/v4/commercial-observation-controller');
 c.SVV4SaleObservationEdit=require('../js/core/v4/sale-observation-edit');
 const draft={...baseline,observaciones:'Nota',obs:'Nota'};
 if(field==='omit'){
  delete draft.presupuestoFbKey;delete draft.conversionId;
  draft.ventaEditada=true;draft.editadaPor=c.currentUser;
  draft.audit=[...before.audit,{accion:'Venta editada',usuario:c.currentUser,fecha:before.fecha}];
 }
 const count=commands.length,n=f.commits.length;

 if(field==='omit'){
  await c.fbGuardarVenta(draft,baseline);
  const current=f.get(sp);
  a.equal(current.conversionId,before.conversionId);
  a.equal(current.presupuestoFbKey,k.budget);
  a.equal(current.id,before.id);a.equal(current.totalPagado,100);
  a.deepEqual(current.items,before.items);
  a.equal(current.observaciones,'Nota');
  a.equal(f.commits.length,n+1);a.equal(commands.length,count+1);
  cycle(x,current);
  return;
 }
 const budget=f.get(bp),payment=f.get('sisventas/pagos/payment-one');
 if(field==='headers'){
  draft.ventaEditada=true;
  const auth=c.SVServiceAuth.headers;
  c.SVServiceAuth.headers=async(...args)=>{
   const result=await auth(...args);
   draft.conversionId='otro';
   return result;
  };
 }else if(field==='stale'){
  baseline.conversionId=draft.conversionId='previo';draft.ventaEditada=true;
 }else if(field==='clear')draft.conversionId=null;
 else draft[field]='otro';
 await a.rejects(c.fbGuardarVenta(draft,baseline),{code:'SV_SALE_EDIT_IDENTITY',...(field==='headers'?{svLaborAttempted:false}:{})});
 a.equal(commands.length,count);a.equal(f.commits.length,n);
 a.deepEqual(f.get(sp),before);a.deepEqual(f.get(bp),budget);
 a.deepEqual(f.get('sisventas/pagos/payment-one'),payment);
});

test('Retorno inmediato consume una sola vez la pareja verificada del ciclo',async()=>{
 const x=await screen('aceptado'),sale=await convert(x),row={...sale,fbKey:x.k.sale};
 const take=x.c.SVCommercialOwnership.takeConversion;
 const first=take(row);
 a.deepEqual(structuredClone(first),{[x.bp]:x.f.get(x.bp),[x.sp]:x.f.get(x.sp)});
 a.equal(take(row),undefined);
 await back(x);
});
