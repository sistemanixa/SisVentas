'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {createBackend,copy,apply}=require('./helpers/labor-ui-flow.cjs');
const {createFiscalLaborBridge}=require('../cloud-functions/emitir-factura/labor-bridge.cjs');
const authModule=require('../cloud-functions/emitir-factura/service-auth.cjs');
const {load}=require('./helpers/app-functions.cjs');
const sale=()=>({fbKey:'v',id:'V-FICTICIA',items:[{qty:1,punit:121,precioUnitarioSinIvaFiscal:100,desc:'Producto ficticio',cod:'FICTICIO'}],totalFiscalEsperado:121,total:121,cliente:'CONSUMIDOR FINAL'});
const request=()=>({venta:sale(),condicionIvaReceptor:'CF',tipoComprobante:'FACTURA B',provincia:'Buenos Aires',puntoVenta:3,concepto:1,usuario:'Titular ficticio'});
const authorized=(CAE='12345678901234')=>({Resultado:'A',CAE,CAEFchVto:'20261231'});
const originalFiscal=()=>({cae:'CAE-ANTERIOR',numero:'00003-00000100',tipo:'FACTURA B',punto_venta:3,fecha:'01/10/2026',datos_fiscales:{cliente:{condicion_iva:'CF',documento_tipo:'OTRO',documento_nro:'0'},cae:'CAE-ANTERIOR',numero:100,tipo:'FACTURA B',punto_venta:3,fecha:'01/10/2026',total:121,detalle:[{codigo:'FICTICIO',descripcion:'Producto ficticio',cantidad:1,precio_unitario:100,precio_total:100,alicuota:21}]}});
function fixture(initial={}){
 const f=createBackend({ventas:{v:sale()},...initial});let transactionTail=Promise.resolve(),sequence=0,providerCalls=0,provider=()=>authorized(),jobFailures=0;
 const logs=[];
 const db={ref(path){return {get:async()=>({val:()=>f.get(path)}),
  transaction(update){const task=transactionTail.then(()=>{const before=f.get(path),next=update(copy(before));if(next!==undefined){if(path.startsWith('sv_fiscal_emissions/')&&next.resultado&&jobFailures>0){jobFailures--;throw Error('Error ficticio de persistencia');}apply(f.state,{[path]:next});}return {committed:next!==undefined,snapshot:{val:()=>f.get(path)}};});transactionTail=task.catch(()=>{});return task;},
  push:async value=>{assert.equal(path,'sisventas/log_actividad');apply(f.state,{[path+'/ficticio-'+(++sequence)]:value});return {key:'ficticio-'+sequence};}
 };}};
 apply(f.state,{'sisventas/config/empresa':{cuit:'20111111112',dir:'Oficina de ensayo',fiscal:{cuit:'20111111112',razon:'Ficticio',iva:'Responsable inscripto',iibb:'ensayo',inicio:'2020-01-01'}}});
 const bridge=createFiscalLaborBridge({db,guard:f.guard,now:()=>1792497600000,uuid:()=> 'claim-fixture-'+(++sequence)});
 const database=()=>db;database.ServerValue={TIMESTAMP:1792497600000};
 const admin={initializeApp(){},database,auth:()=>({verifyIdToken:async(token,revoked)=>{assert.equal(token,'fixture-token');assert.equal(revoked,true);return {uid:'u'};}})};
 const context={exports:{},process:{env:{SV_ARCA_EMITIR:'produccion'}},console:{log:(...args)=>logs.push(args),warn:(...args)=>logs.push(args),error:(...args)=>logs.push(args)},require:name=>{
  if(name==='./wsfe.cjs')return require('./helpers/arca-wsfe.cjs')(req=>{providerCalls++;return provider(req)});
  if(name==='./direct.cjs')return require('../cloud-functions/emitir-factura/direct.cjs');
  if(name==='firebase-functions/v2/https')return {onRequest:(_options,handler)=>handler};
  if(name==='firebase-functions/params')return {defineSecret:()=>({value:()=> 'secret-fixture'}),defineString:()=>({value:()=>''})};
  if(name.startsWith('firebase-functions/'))return {};
  if(name==='firebase-admin')return admin;
  if(name==='./service-auth.cjs')return authModule;
  if(name==='./fiscal-contract.cjs')return require('../cloud-functions/emitir-factura/fiscal-contract.cjs');
  if(name==='./labor-bridge.cjs')return {runtime:()=>bridge};
  if(name==='./commercial-money.cjs')return require('../cloud-functions/emitir-factura/commercial-money.cjs');return require(name);
 }};
 vm.runInNewContext(fs.readFileSync('cloud-functions/emitir-factura/index.js','utf8'),context);
 async function send(body=request()){
  const res={code:0,body:null,set(){},status(code){this.code=code;return this;},json(value){this.body=copy(value);return this;},send(){return this;}};
  await context.exports.emitirArca({method:'POST',body:copy(body),get:name=>name==='Authorization'?'Bearer fixture-token':name==='Origin'?'https://ventas.sistemanixa.com':''},res);return res;
 }
 return {...f,db,bridge,send,logs,setProvider:fn=>{provider=fn;},failResultPersistence:count=>{jobFailures=count;},get providerCalls(){return providerCalls;}};
}

test('Fiscal preflight exige coordinación lista antes del proveedor y no tiene fallback Admin',async()=>{
 const f=fixture();f.state.sv_labor_config.ready=false;const before=copy(f.state.sisventas),res=await f.send();
 assert.equal(res.code,503);assert.equal(f.providerCalls,0);assert.deepEqual(f.state.sisventas,before);assert.equal(f.get('sv_fiscal_emissions'),null);
});

test('La emisión real del handler conserva resultado durable y vincula factura mediante el guard común',async()=>{
 const f=fixture(),res=await f.send();assert.equal(res.code,200);assert.equal(res.body.cae,'12345678901234');assert.equal(res.body.persistenciaPendiente,false);assert.equal(f.providerCalls,1);
 assert.equal(f.get('sisventas/ventas/v/factura').cae,res.body.cae);assert.equal(f.get('sisventas/ventas/v/sentinel'),null);
 const job=f.get('sv_fiscal_emissions/'+res.body.emisionOperacionId);assert.equal(job.estado,'autorizada');assert.equal(job.resultado.cae,res.body.cae);assert.equal(job.uid,'u');
 assert.equal(f.get('sisventas/ventas/v/emisionesFiscales/'+res.body.emisionOperacionId).resultado,undefined);
 assert.equal(f.commits.filter(patch=>Object.keys(patch).some(path=>path.startsWith('sisventas/ventas/'))).length,1);
 assert.ok(!JSON.stringify(job).includes('secret-fixture'));assert.ok(!JSON.stringify(f.logs).includes('12345678901234'));assert.ok(!f.reads.some(([,path])=>path==='sisventas'));
 const receipts=f.get('sv_labor_receipts');assert.ok(Object.values(receipts).every(receipt=>JSON.stringify(receipt.result).length<100),'Los recibos no duplican la venta ni el comprobante');
 const repeated=await f.send();assert.equal(repeated.body.cae,res.body.cae);assert.equal(f.providerCalls,1);
});

test('Respuesta fiscal perdida queda despachada: repetir o cambiar el payload jamás vuelve al proveedor',async()=>{
 const f=fixture();f.setProvider(()=>{throw Error('Fallo ficticio luego de despachar');});
 const first=await f.send();assert.equal(first.code,409);assert.match(first.body.mensaje,/No vuelvas a emitir/);assert.equal(f.providerCalls,1);
 const modified=request();modified.venta.items[0].desc='Otro texto ficticio';
 for(const input of [request(),modified]){const result=await f.send(input);assert.equal(result.code,409);assert.match(result.body.mensaje,/pendiente de verificación/);}
 assert.equal(f.providerCalls,1);assert.equal(Object.keys(f.get('sv_fiscal_emissions')).length,1);
});

test('Una respuesta desconocida no libera la reserva; sólo el rechazo explícito permite otra acción del usuario',async()=>{
 const unknown=fixture();unknown.setProvider(()=>null);await unknown.send();await unknown.send();assert.equal(unknown.providerCalls,1);
 const rejected=fixture();rejected.setProvider(()=>({Resultado:'R'}));assert.equal((await rejected.send()).code,422);
 rejected.setProvider(()=>authorized());assert.equal((await rejected.send()).code,200);assert.equal(rejected.providerCalls,2);
});

test('CAE autorizado y guard ocupado devuelven200 pendiente; reintentar vinculación no emite otra factura',async()=>{
 const f=fixture();f.setRejectPatch(patch=>{if(Object.keys(patch).some(path=>path.startsWith('sisventas/ventas/')))throw Error('Fallo ficticio de attachment');});
 const first=await f.send();assert.equal(first.code,200);assert.equal(first.body.cae,'12345678901234');assert.equal(first.body.persistenciaPendiente,true);assert.equal(first.body.vinculacionDisponible,true);assert.equal(f.providerCalls,1);assert.equal(f.get('sisventas/ventas/v/factura'),null);
 const repeated=await f.send();assert.equal(repeated.code,200);assert.equal(repeated.body.cae,first.body.cae);assert.equal(f.providerCalls,1);
 f.setRejectPatch(null);const other=f.page();await other.context.fbUpdate(other.context.fbRef(other.context.fbDB,'sisventas/ventas/v'),{notaConcurrente:'Conservar'});
 const linked=await f.send({accion:'vincular_emision',operacionId:first.body.emisionOperacionId});assert.equal(linked.code,200);assert.equal(linked.body.persistenciaPendiente,false);assert.equal(f.providerCalls,1);assert.equal(f.get('sisventas/ventas/v/factura').cae,first.body.cae);assert.equal(f.get('sisventas/ventas/v/notaConcurrente'),'Conservar');
});

test('Si falla guardar resultado y vincular, se devuelve el original y nunca se habilita una reemisión',async()=>{
 const f=fixture();f.failResultPersistence(2);f.setRejectPatch(patch=>{if(Object.keys(patch).some(path=>path.startsWith('sisventas/ventas/')))throw Error('Fallo ficticio');});
 const first=await f.send();assert.equal(first.code,200);assert.equal(first.body.cae,'12345678901234');assert.equal(first.body.numero,'00003-00000123');assert.equal(first.body.persistenciaPendiente,true);assert.equal(first.body.vinculacionDisponible,false);
 assert.equal((await f.send()).code,409);assert.equal(f.providerCalls,1);assert.equal((await f.send({accion:'vincular_emision',operacionId:first.body.emisionOperacionId})).code,409);
});

test('Otra factura concurrente se conserva y la nueva autorización queda pendiente, nunca sobrescrita',async()=>{
 const f=fixture(),other=f.page();f.setProvider(async()=>{await other.context.fbUpdate(other.context.fbRef(other.context.fbDB,'sisventas/ventas/v'),{factura:{cae:'CAE-CONCURRENTE',numero:'1-999'}});return authorized();});
 const res=await f.send();assert.equal(res.code,200);assert.equal(res.body.persistenciaPendiente,true);assert.equal(f.get('sisventas/ventas/v/factura').cae,'CAE-CONCURRENTE');assert.equal(f.get('sv_fiscal_emissions/'+res.body.emisionOperacionId+'/resultado').cae,'12345678901234');assert.equal(f.providerCalls,1);
});

test('NC conserva factura original; refacturación autorizada conserva ambas en historial y no se duplica',async()=>{
 const original=originalFiscal(),f=fixture({ventas:{v:{...sale(),factura:original}}});
 const nc=request();nc.esNotaCredito=true;nc.tipoComprobante='NOTA DE CREDITO B';nc.comprobante_asociado={tipo:'FACTURA B',punto_venta:3,numero:100,fecha:'01/10/2026'};f.setProvider(()=>authorized('34567890123456'));
 const canceled=await f.send(nc);assert.equal(canceled.code,200);assert.equal(canceled.body.persistenciaPendiente,false);assert.deepEqual(f.get('sisventas/ventas/v/factura'),original);assert.equal(f.get('sisventas/ventas/v/notaCredito').cae,'34567890123456');assert.equal(f.get('sisventas/ventas/v/facturaAnulada'),true);
 await f.send(nc);assert.equal(f.providerCalls,1);f.setProvider(()=>authorized('23456789012345'));
 const renewed=await f.send(request());assert.equal(renewed.code,200);assert.equal(renewed.body.cae,'23456789012345');assert.equal(f.get('sisventas/ventas/v/factura').cae,'23456789012345');assert.equal(f.get('sisventas/ventas/v/notaCredito'),null);assert.equal(f.get('sisventas/ventas/v/historialFiscal')[0].factura.cae,'CAE-ANTERIOR');assert.equal(f.get('sisventas/ventas/v/historialFiscal')[0].notaCredito.cae,'34567890123456');
 await f.send(request());assert.equal(f.providerCalls,2);
});

test('La recuperación de una NC vuelve a validar el permiso específico del actor actual',async()=>{
 const original=originalFiscal(),f=fixture({ventas:{v:{...sale(),factura:original}}});
 f.setRejectPatch(patch=>{if(Object.keys(patch).some(path=>path.startsWith('sisventas/ventas/')))throw Error('Fallo ficticio');});
 const nc={...request(),esNotaCredito:true,tipoComprobante:'NOTA DE CREDITO B',comprobante_asociado:{tipo:'FACTURA B',punto_venta:3,numero:100,fecha:'01/10/2026'}};
 const first=await f.send(nc);assert.equal(first.code,200);assert.equal(first.body.persistenciaPendiente,true);
 f.state.sv_chat_roles.u.rol='administrativo';f.state.sv_permisos={administrativo:{acciones:{facturas:{notaCredito:false}}}};f.setRejectPatch(null);
 const resumed=await f.send({accion:'vincular_emision',operacionId:first.body.emisionOperacionId});assert.equal(resumed.code,403);assert.equal(f.providerCalls,1);assert.equal(f.get('sisventas/ventas/v/notaCredito'),null);
});

test('Dos requests simultáneos reservan un solo despacho fiscal',async()=>{
 const f=fixture();let release;const wait=new Promise(resolve=>{release=resolve;});let entered;const started=new Promise(resolve=>{entered=resolve;});
 f.setProvider(async()=>{entered();await wait;return authorized();});const first=f.send();await started;
 const second=await f.send();assert.equal(second.code,409);assert.equal(f.providerCalls,1);release();assert.equal((await first).code,200);
});

test('La llamada fiscal externa ocurre sin lease y la vinculación adquiere otro fence corto',async()=>{
 const f=fixture();f.setProvider(()=>{assert.equal(f.get('sv_labor_guard'),null,'El proveedor no retiene el fence global');return authorized();});
 const response=await f.send();assert.equal(response.code,200);assert.equal(f.commits.length,2);
 const receipts=f.commits.map(patch=>Object.keys(patch).find(path=>path.startsWith('sv_labor_receipts/')));assert.notEqual(receipts[0],receipts[1]);assert.equal(f.get('sv_labor_guard'),null);
});

function browser(f){
 const messages=[],dialogs=[],documents=[],requests=[],views=[];let loading=0;
 const c={window:null,console,Date,Promise,JSON,Number,Math,Object,Array,parseInt,parseFloat,URL,SISVENTAS_FUNCTIONS:{emitirFactura:'https://fiscal.invalid',frontendKey:'fixture-public'},SVServiceAuth:{headers:async value=>({...value,Authorization:'Bearer fixture-token'})},
  SisVentas:{carga:{mostrar(){loading++;return()=>{loading--;};}}},notify:message=>messages.push(message),_svCrearDialogoSistema:async options=>{dialogs.push(options);},_abrirFuentePdfFactura:(url,name)=>documents.push({url,name}),verFacturaEmitida:(...args)=>views.push(args),
  fetch:async(url,options)=>{assert.equal(url,'https://fiscal.invalid');assert.equal(options.headers.Authorization,'Bearer fixture-token');const body=JSON.parse(options.body);requests.push(body);const result=await f.send(body);return {ok:result.code>=200&&result.code<300,status:result.code,json:async()=>copy(result.body)};}
 };c.window=c;load(c,['mostrarVinculacionFiscalPendiente','vincularEmisionFiscalPendiente']);
 return {c,messages,dialogs,documents,requests,views,get loading(){return loading;}};
}

test('El aviso pendiente muestra original y vincula sólo ante el clic, conservando el resultado del servidor',async()=>{
 const f=fixture();f.setRejectPatch(patch=>{if(Object.keys(patch).some(path=>path.startsWith('sisventas/ventas/')))throw Error('Fallo ficticio');});const pending=(await f.send()).body,b=browser(f);
 await b.c.mostrarVinculacionFiscalPendiente(pending,'V-FICTICIA');assert.equal(b.requests.length,0);assert.equal(b.dialogs[0].centrado,true);assert.equal(b.dialogs[0].desplazable,true);assert.equal(b.dialogs[0].enlaces.length,1);
 assert.match(b.dialogs[0].mensaje,/12345678901234/);assert.equal(b.requests.length,0);
 await b.dialogs[0].enlaces[0].abrir();assert.equal(b.requests.length,1);assert.deepEqual(b.requests[0],{accion:'vincular_emision',operacionId:pending.emisionOperacionId});assert.equal(b.dialogs.length,2);assert.equal(f.providerCalls,1);assert.equal(b.loading,0);
 f.setRejectPatch(null);await b.dialogs[1].enlaces[0].abrir();assert.equal(b.requests.length,2);assert.equal(f.providerCalls,1);assert.equal(b.views.length,1);assert.match(b.messages.at(-1),/vinculado/);assert.equal(b.loading,0);
});

test('Sin resultado durable, el aviso conserva el PDF y no ofrece un reintento de emisión ni de vinculación',async()=>{
 const f=fixture(),b=browser(f);await b.c.mostrarVinculacionFiscalPendiente({cae:'CAE-FICTICIO',pdf_url:'https://provider.invalid/original.pdf',persistenciaPendiente:true,vinculacionDisponible:false,emisionOperacionId:'a'.repeat(64)},'V-FICTICIA');
 assert.equal(b.dialogs[0].enlaces.length,1);assert.equal(b.dialogs[0].enlaces[0].texto,'Ver comprobante original');assert.equal(b.requests.length,0);assert.match(b.dialogs[0].mensaje,/no vuelvas a emitir/i);
});

test('emitirFactura del frontend conserva200 pendiente y no lo convierte en un error de emisión',async()=>{
 const f=fixture(),b=browser(f);f.setRejectPatch(patch=>{if(Object.keys(patch).some(path=>path.startsWith('sisventas/ventas/')))throw Error('Fallo ficticio');});
 Object.assign(b.c,{svValidarSalidaComercial:()=>true,SV_PUNTO_ARCA:3,prepararVentaParaFacturacion:venta=>({venta,totalEsperado:121}),importeComprobanteVenta:String,currentUser:'Titular ficticio',currentUserEmail:''});
 load(b.c,['receptorIvaV4','receptorVentaV4','emitirFactura']);const result=await b.c.emitirFactura(sale(),'FACTURA B',{concepto:1});assert.equal(result.cae,'12345678901234');assert.equal(result.persistenciaPendiente,true);assert.match(b.messages.at(-1),/no hace falta emitirlo otra vez/);assert.equal(f.providerCalls,1);
});

test('La confirmación pendiente se detiene antes de refacturar/reescribir la venta y ofrece la vinculación',async()=>{
 const f=fixture(),b=browser(f);let writes=0;
 const pending={cae:'CAE-FICTICIO',pdf_url:'https://provider.invalid/original.pdf',persistenciaPendiente:true,vinculacionDisponible:true,emisionOperacionId:'a'.repeat(64)};
 Object.assign(b.c,{ventasList:[],_svResolverVentaRegistro:()=>sale(),_svTxtClave:value=>String(value||''),document:{},_ventaImpConDetalle:false,emitirFactura:async(_venta,_tipo,opciones)=>{assert.equal(opciones.concepto,3);return pending},_facturaEmisionPendiente:{v:{refacturar:true}},fbDB:{},fbUpdate:async()=>{writes++;throw Error('No guardar una autorización pendiente');}});
 load(b.c,['receptorIvaV4','receptorVentaV4','selloReceptorV4','_svCargaOperacion_confirmarEmisionFactura']); b.c.document.getElementById=()=>({querySelector:()=>({getAttribute:()=>'false'}),remove(){},dataset:{ventaId:'v',receptor:b.c.selloReceptorV4(sale(),b.c.receptorVentaV4(sale())),tipoFiscal:'FACTURA B'}});await b.c._svCargaOperacion_confirmarEmisionFactura('v');assert.equal(writes,0);assert.equal(b.dialogs.length,1);assert.equal(b.views.length,0);assert.equal(b.requests.length,0);
});

test('Una venta cambiada en precio, cantidad, descuento o descripción se rechaza antes de despachar',async()=>{
 const changed=[
  {...sale(),items:[{...sale().items[0],punit:242}],totalFiscalEsperado:242,total:242},
  {...sale(),items:[{...sale().items[0],qty:2,punit:60.5}]},
  {...sale(),items:[{...sale().items[0],desc:'Descripción nueva'}]},
  {...sale(),subtotal:90,iva:18.9,conIva:true,descuento:10,total:108.9}
 ];
 for(const live of changed){const f=fixture({ventas:{v:live}}),before=copy(f.state.sisventas),res=await f.send();assert.equal(res.code,409);assert.match(res.body.mensaje,/venta.*cambi/i);assert.equal(f.providerCalls,0);assert.deepEqual(f.state.sisventas,before);assert.equal(f.get('sv_fiscal_emissions'),null);}
});

test('NC usa el importe fiscal original aun si cambió la venta comercial y bloquea otra factura asociada',async()=>{
 const original=originalFiscal();original.datos_fiscales.tipo='6';
 const f=fixture({ventas:{v:{...sale(),items:[{...sale().items[0],punit:999}],total:999,factura:original}}});
 const nc={...request(),esNotaCredito:true,tipoComprobante:'NOTA DE CREDITO B',comprobante_asociado:{tipo:'FACTURA B',punto_venta:3,numero:100,fecha:'01/10/2026'}};
 const incorrect=copy(nc);incorrect.comprobante_asociado.numero=999;assert.equal((await f.send(incorrect)).code,409);assert.equal(f.providerCalls,0);
 const correct=await f.send(nc);assert.equal(correct.code,200);assert.equal(correct.body.importe_total,121);assert.equal(f.get('sisventas/ventas/v/total'),999);assert.equal(f.providerCalls,1);
});

test('El estado de rechazo con CAE tampoco habilita reemisión automática',async()=>{
 const f=fixture();f.setProvider(()=>({Resultado:'R',CAE:'12345678901234'}));
 await f.send();const repeated=await f.send();assert.equal(repeated.code,409);assert.equal(f.providerCalls,1);
});

test('Tipo fiscal y bandera contradictorios se rechazan antes del permiso, fence o proveedor',async()=>{
 const invalid=[
  {tipoComprobante:'NOTA DE CREDITO B',esNotaCredito:false},
  {tipoComprobante:'FACTURA B',esNotaCredito:true},
  {tipoComprobante:'NOTA DE CREDITO B',esNotaCredito:'true'},
  {tipoComprobante:'NOTA DE DEBITO B'},
  {tipoComprobante:'FACTURA Z'},
  {tipoComprobante:{tipo:'FACTURA B'}}
 ];
 for(const change of invalid){
  const f=fixture(),input={...request(),...change};
  f.state.sv_chat_roles.u.rol='administrativo';f.state.sv_permisos={administrativo:{acciones:{facturas:{notaCredito:false}}}};
  const business=copy(f.state.sisventas),res=await f.send(input);
  assert.equal(res.code,400);assert.equal(f.providerCalls,0);assert.deepEqual(f.state.sisventas,business);assert.equal(f.commits.length,0);assert.equal(f.get('sv_fiscal_emissions'),null);
 }
});

test('Omitir la bandera de NC no evita el permiso específico y conserva el negocio',async()=>{
 for(const tipo of ['NOTA DE CREDITO A','NOTA DE CREDITO B','NOTA DE CREDITO C',3,8,13]){
  const f=fixture(),input={...request(),tipoComprobante:tipo};
  f.state.sv_chat_roles.u.rol='administrativo';f.state.sv_permisos={administrativo:{acciones:{facturas:{notaCredito:false}}}};
  const before=copy(f.state.sisventas),res=await f.send(input);
  assert.equal(res.code,403);assert.equal(f.providerCalls,0);assert.deepEqual(f.state.sisventas,before);assert.equal(f.commits.length,0);
 }
});

test('Los seis tipos actuales y sus códigos conservan clase fiscal canónica y las facturas admitidas',async()=>{
 const fiscal=require('../cloud-functions/emitir-factura/fiscal-contract.cjs');
 const types=[[1,'FACTURA A'],[6,'FACTURA B'],[11,'FACTURA C'],[3,'NOTA DE CREDITO A'],[8,'NOTA DE CREDITO B'],[13,'NOTA DE CREDITO C']];
 for(const [code,type]of types)for(const raw of [type,code,String(code).padStart(3,'0')]){
  const normalized=fiscal.normalizarSolicitudEmisionFiscal({tipoComprobante:raw},true);
  assert.equal(normalized.tipoComprobante,type);assert.equal(normalized.esNotaCredito,type.startsWith('NOTA DE CREDITO'));
 }
 for(const type of ['FACTURA A','FACTURA B','FACTURA C']){
  const c={fbKey:'c',cuit:'20111111112',razonSocial:'Cliente fiscal ficticio',condicionImpositiva:type==='FACTURA A'?'RI':'E'};
  const f=fixture({ventas:{v:{...sale(),clienteFbKey:'c'}},clientes:{c}}),input={...request(),tipoComprobante:type,condicionIvaReceptor:c.condicionImpositiva};
  Object.assign(input.venta,{clienteFbKey:'c',clienteCuit:c.cuit,clienteRazonSocial:c.razonSocial});
  f.state.sv_chat_roles.u.rol='administrativo';
  const res=await f.send(input);if(type==='FACTURA C'){assert.equal(res.code,422);assert.equal(f.providerCalls,0);continue;}assert.equal(res.code,200);assert.equal(res.body.tipo,type);assert.equal(f.providerCalls,1);
 }
});

test('El puente fiscal también impide una clase contradictoria antes de reservar',async()=>{
 const f=fixture(),data={...request(),tipoComprobante:'NOTA DE CREDITO B',esNotaCredito:false};
 await assert.rejects(f.bridge.begin({data,provider:{comprobante:{tipo:'NOTA DE CREDITO B'}}}),error=>error.statusCode===400);
 await assert.rejects(f.bridge.begin({data:request(),provider:{comprobante:{tipo:'NOTA DE CREDITO B'}}}),error=>error.statusCode===400);
 assert.equal(f.commits.length,0);assert.equal(f.get('sv_fiscal_emissions'),null);
});

module.exports={fixture,request,sale,authorized};
for(const nc of [false,true])test('Reintento fiscal con CAE durable sin reservar otra vez '+(nc?'NC':'factura'),async t=>{
 const original=originalFiscal(),f=fixture(nc?{ventas:{v:{...sale(),factura:original}}}:{}),body=request();
 if(nc)Object.assign(body,{esNotaCredito:true,tipoComprobante:'NOTA DE CREDITO B',comprobante_asociado:{tipo:'FACTURA B',punto_venta:3,numero:100,fecha:'01/10/2026'}});
 f.setRejectPatch(patch=>{if(Object.keys(patch).some(p=>p.startsWith('sisventas/ventas/')))throw Error('Fallo ficticio');});
 const first=await f.send(body);
 assert.equal(first.code,200);assert.equal(first.body.persistenciaPendiente,true);
 const path='sv_fiscal_emissions/'+first.body.emisionOperacionId,job=f.get(path);
 assert.equal(job.estado,'autorizada');
 const ref=f.db.ref.bind(f.db);let attempts=0,snapshotBytes=0;
 f.db.ref=p=>{
  const r=ref(p);if(p!==path)return r;
  return {...r,transaction:async fn=>{
   attempts++;await new Promise(resolve=>setTimeout(resolve,30));
   const result=await r.transaction(fn);
   snapshotBytes+=Buffer.byteLength(JSON.stringify(result.snapshot.val()));return result;
  }};
 };
 f.setRejectPatch(null);
 const start=performance.now(),retry=await f.send(body);
 t.diagnostic(JSON.stringify({nc,attempts,snapshotBytes,ms:performance.now()-start}));
 assert.equal(retry.code,200);assert.equal(retry.body.persistenciaPendiente,false);
 assert.equal(retry.body.cae,first.body.cae);assert.equal(f.providerCalls,1);
 assert.deepEqual(f.get(path),job);
 assert.equal(f.get('sisventas/ventas/v/'+(nc?'notaCredito':'factura')).cae,first.body.cae);
 if(nc)assert.deepEqual(f.get('sisventas/ventas/v/factura'),original);
 assert.equal(attempts,0);
});
test('El reintento con CAE guardado no pisa otra factura entre preflight y vinculación',async()=>{
 const f=fixture();
 f.setRejectPatch(patch=>{if(Object.keys(patch).some(p=>p.startsWith('sisventas/ventas/')))throw Error('Vínculo pendiente');});
 const first=await f.send();assert.equal(first.body.persistenciaPendiente,true);
 f.setRejectPatch(null);
 const run=f.guard.run.bind(f.guard);let calls=0;
 f.guard.run=async(...args)=>{
  if(++calls===2)f.state.sisventas.ventas.v.factura={cae:'CAE-OTRO'};
  return run(...args);
 };
 const retry=await f.send();
 assert.equal(calls,2);assert.equal(retry.body.persistenciaPendiente,true);
 assert.equal(f.get('sisventas/ventas/v/factura').cae,'CAE-OTRO');
 assert.equal(f.providerCalls,1);
});
for(const [condicionImpositiva,code,letter] of [['Monotributista','M','A'],['Responsable inscripto','RI','A'],['Exento','E','B'],['No alcanzado','IVNA','B']]){
 test('IVA desde ficha vinculada '+code,async()=>{
 const c={fbKey:'c',cuit:'20111111112',razonSocial:'Empresa ficticia',condicionImpositiva};
 const v={...sale(),clienteFbKey:'c',cliente:'Empresa ficticia'};
 const f=fixture({ventas:{v},clientes:{c}});
 let sent;f.setProvider(body=>{sent=body.FeDetReq.FECAEDetRequest;return authorized();});
 const input={...request(),venta:{...v,clienteCuit:c.cuit,clienteRazonSocial:c.razonSocial},tipoComprobante:'FACTURA '+letter,condicionIvaReceptor:code};
 assert.equal((await f.send({...input,condicionIvaReceptor:'CF'})).code,409);
 assert.equal(f.providerCalls,0);
 const res=await f.send(input);if(code==='M'){assert.equal(res.code,422);assert.equal(f.providerCalls,0);return;}assert.equal(res.code,200,JSON.stringify(res.body));
 assert.equal(sent.CondicionIVAReceptorId,({RI:1,E:4,M:6,IVNA:15})[code]);
 assert.equal(res.body.datos_fiscales.cliente.condicion_iva,code);
 });
}
test('Paridad IVA entre interfaz y servicio',()=>{
 const source=file=>fs.readFileSync(file,'utf8').split('function receptorIvaV4(){')[1].split('\n}')[0];
 assert.equal(source('js/'+require('./helpers/active-app.js').readActiveApp().filename),source('cloud-functions/emitir-factura/labor-bridge.cjs'));
});

for(const code of ['M','RI'])test('NC A conserva '+code+' de la factura aunque la ficha actual cambió',async()=>{
 const original=originalFiscal();
 original.tipo=original.datos_fiscales.tipo='FACTURA A';
 original.datos_fiscales.cliente={documento_tipo:'CUIT (80)',documento_nro:'20111111112',razon_social:'Original ficticio',condicion_iva:code};
 const f=fixture({ventas:{v:{...sale(),clienteFbKey:'c',factura:original}},clientes:{c:{condicionImpositiva:'E'}}});
 let sent;f.setProvider(body=>{sent=body.FeDetReq.FECAEDetRequest;return authorized();});
 const input={...request(),venta:{...sale(),clienteCuit:'20111111112',clienteRazonSocial:'Original ficticio'},esNotaCredito:true,tipoComprobante:'NOTA DE CREDITO A',condicionIvaReceptor:code,comprobante_asociado:{tipo:'FACTURA A',punto_venta:3,numero:100,fecha:original.fecha}};
 for(const bad of [{condicionIvaReceptor:code==='M'?'RI':'M'},{tipoComprobante:'NOTA DE CREDITO B'}]){
  assert.equal((await f.send({...input,...bad})).code,409);assert.equal(f.providerCalls,0);
 }
 const r=await f.send(input);assert.equal(r.code,200,JSON.stringify(r.body));
 assert.equal(sent.CondicionIVAReceptorId,({RI:1,E:4,M:6,IVNA:15})[code]);
 assert.equal((await f.send(input)).code,200);assert.equal(f.providerCalls,1);
 assert.deepEqual(f.get('sisventas/ventas/v/factura'),original);
});
function grouped(){
 const v={...sale(),cliente:'Sucursal',clienteFbKey:'s',clienteKey:'s',domicilioFbKey:'s',clientePrincipalKey:'g'};
 const clientes={s:{fbKey:'s',dir:'Sede ficticia'},p:{fbKey:'p',cuit:'20111111112',razonSocial:'Titular ficticio',condicionImpositiva:'RI'}};
 const clientes_unificados_indice={s:{clienteKey:'g',sedeKey:'sede_s'},p:{clienteKey:'g',sedeKey:'sede_p'}};
 const clientes_unificados={g:{esquema:1,legacyFbKeys:['p','s'],principalLegacyFbKey:'p',sedes:{sede_s:{legacyFbKey:'s'},sede_p:{legacyFbKey:'p'}}}};
 const raw={ventas:{v},clientes,clientes_unificados,clientes_unificados_indice};
 const context=()=>load({clientesData:Object.values(clientes),clientesUnificadosIndice:clientes_unificados_indice,clientesUnificadosData:clientes_unificados},['receptorIvaV4','receptorVentaV4']);
 return {raw,v,context};
}
test('domicilio agrupado toma la identidad principal verificada y preserva el domicilio',async()=>{
 const {raw,v,context}=grouped(),info=context().receptorVentaV4(v);
 assert.equal(info.code,'RI');assert.equal(info.id,'p');assert.equal(info.cliente.dir,'Sede ficticia');
 const f=fixture(raw);
 const res=await f.send({...request(),venta:{...v,clienteCuit:info.cuit,clienteRazonSocial:info.nombre},tipoComprobante:info.type,condicionIvaReceptor:info.code});
 assert.equal(res.code,200,JSON.stringify(res.body));assert.equal(f.providerCalls,1);
});
for(const [name,mutate] of Object.entries({
 indice:r=>delete r.clientes_unificados_indice.s,
 sede:r=>r.clientes_unificados.g.sedes.sede_s.legacyFbKey='otra',
 inactiva:r=>r.clientes_unificados.g.sedes.sede_s.activo=false,
 documentoSede:r=>r.clientes.s.documentoFiscal='20999999999',
 documentoTitular:r=>r.clientes.p.CUIT='20999999999',
 titular:r=>delete r.clientes.p,
 conflicto:r=>r.clientes.s.condicionImpositiva='M'
}))test('grupo inconsistente '+name+' detiene interfaz y servidor',async()=>{
 const {raw,v,context}=grouped(),info=context().receptorVentaV4(v);
 mutate(raw);assert.throws(()=>context().receptorVentaV4(v));
 const f=fixture(raw);
 const res=await f.send({...request(),venta:{...v,clienteCuit:info.cuit,clienteRazonSocial:info.nombre},tipoComprobante:info.type,condicionIvaReceptor:info.code});
 assert.equal(res.code,409);assert.equal(f.providerCalls,0);assert.equal(f.get('sv_fiscal_emissions'),null);
});
test('el cliente activo prepara el cuerpo agrupado y el servicio lo contrasta sin red',async()=>{
 const {raw,v,context}=grouped(),ctx=context(),f=fixture(raw),messages=[],before=copy(v);
 Object.assign(ctx,{svValidarSalidaComercial:()=>true,SV_PUNTO_ARCA:3,
  currentUser:'Ficticio',currentUserEmail:'',SISVENTAS_FUNCTIONS:{emitirFactura:'fixture'},SVServiceAuth:{headers:async()=>({})},
  notify:m=>messages.push(m),importeComprobanteVenta:String,fetch:async(url,opts)=>{
   assert.equal(url,'fixture');
   const result=await f.send(JSON.parse(opts.body));return {ok:result.code===200,json:async()=>result.body};
  }});
 ctx.window=ctx;
 load(ctx,[...require('../cloud-functions/emitir-factura/fiscal-contract.cjs').names,'emitirFactura']);
 const result=await ctx.emitirFactura(v,'FACTURA A',{concepto:1});
 assert.equal(result?.datos_fiscales.cliente.condicion_iva,'RI',messages.join(' '));
 assert.equal(result.datos_fiscales.cliente.domicilio,'Sede ficticia');assert.equal(f.providerCalls,1);assert.deepEqual(v,before);
});
test('consulta anidada conserva el IVA de operación para NC',()=>{
 const c=load({},['_textoConsultaFiscal','_normalizarCaeFactura','_snapshotConsultaFiscal']);
 const snapshot=c._snapshotConsultaFiscal({cliente:{condicion_iva_operacion:'M',documento_nro:'20111111112'},comprobante:{cae:'12345678901',total:121,detalle:[{cantidad:1}]}});
 assert.equal(snapshot.cliente.condicion_iva_operacion,'M');assert.equal(snapshot.cliente.documento_nro,'20111111112');
});
test('la reconversión en la misma clave impide despachar el comprobante anterior',async()=>{
 const f=fixture({ventas:{v:{...sale(),conversionId:'nueva'}}});
 const res=await f.send({...request(),venta:{...sale(),conversionId:'anterior'}});
 assert.equal(res.code,409);assert.equal(f.providerCalls,0);assert.equal(f.get('sv_fiscal_emissions'),null);
});
test('productor agrupado → lector V4 → NC conserva identidad, condición y renglones',async()=>{
 const {raw,v}=grouped();
 const c=load({currentUser:'Ficticio',clientesData:Object.values(raw.clientes)},['_clienteCategoriaSede','construirActualizacionesEstructuraClientes','receptorIvaV4','receptorVentaV4']);
 const updates=c.construirActualizacionesEstructuraClientes([{clienteKey:'g',nombre:'Grupo ficticio',miembros:c.clientesData,legacyKeys:['p','s'],principalLegacyFbKey:'p'}],1);
 c.clientesUnificadosData=raw.clientes_unificados=updates['sisventas/clientes_unificados'];
 c.clientesUnificadosIndice=raw.clientes_unificados_indice=updates['sisventas/clientes_unificados_indice'];
 const f=fixture(raw);
 f.setProvider(()=>authorized('12345678901234'));
 const info=c.receptorVentaV4(v);
 const issued=await f.send({...request(),venta:{...v,clienteCuit:info.cuit,clienteRazonSocial:info.nombre},tipoComprobante:info.type,condicionIvaReceptor:info.code});
 assert.equal(issued.code,200);
 load(c,['_textoConsultaFiscal','_normalizarCaeFactura','_snapshotConsultaFiscal','_resumenSnapshotFiscal','prepararVentaParaNotaCredito']);
 const data=issued.body.datos_fiscales,before=copy(data),snapshot=c._snapshotConsultaFiscal(data);
 assert.ok(snapshot);assert.deepEqual(data,before);
 assert.equal(snapshot.numero,123);assert.equal(snapshot.cae,'12345678901234');
 assert.equal(snapshot.cliente.condicion_iva_operacion,'RI');
 assert.equal(snapshot.cliente.documento_nro,info.cuit);
 assert.equal(snapshot.detalle[0].precio_unitario,100);
 const saved=f.get('sisventas/ventas/v');
 let nc;
 const messages=[];
 saved.factura.datos_fiscales=snapshot;
 Object.assign(c,{_svResolverVentaRegistro:()=>saved,document:{getElementById:()=>({remove(){}})},
  notify:m=>messages.push(m),currentUser:'Ficticio',currentUserEmail:'',SV_PUNTO_ARCA:3,
  SISVENTAS_FUNCTIONS:{emitirFactura:'fixture'},SVServiceAuth:{headers:async()=>({})},
  verFacturaEmitida(){},setTimeout(){},fetch:async(url,opts)=>{
   assert.equal(url,'fixture');nc=await f.send(JSON.parse(opts.body));
   return {ok:nc.code===200,json:async()=>nc.body};
  }});
 c.window=c;
 load(c,['obtenerSnapshotFiscalParaNotaCredito','_svCargaOperacion_emitirNotaCredito']);
 f.setProvider(()=>authorized('98765432101234'));
 await c._svCargaOperacion_emitirNotaCredito('v');
 assert.ok(nc,messages.join(' '));
 assert.equal(nc.code,200,JSON.stringify(nc.body));
 assert.equal(nc.body.datos_fiscales.cliente.documento_nro,info.cuit);
 assert.equal(nc.body.datos_fiscales.total,121);
 assert.equal(f.providerCalls,2);
 assert.equal(c._snapshotConsultaFiscal({...data,comprobante:{...data.comprobante,cae:'98765432101234'}}),null);
});
test('una segunda condición contradictoria de sede bloquea ambos extremos',async()=>{
 const {raw,v,context}=grouped(),info=context().receptorVentaV4(v);
 Object.assign(raw.clientes.s,{condicionImpositiva:'M',condicionIVA:'RI'});
 const f=fixture(raw);
 const res=await f.send({...request(),venta:{...v,clienteCuit:info.cuit,clienteRazonSocial:info.nombre},tipoComprobante:info.type,condicionIvaReceptor:info.code});
 assert.equal(res.code,409);assert.equal(f.providerCalls,0);assert.throws(()=>context().receptorVentaV4(v));
});
function coldCache(f){
 const ref=f.db.ref.bind(f.db),listeners=new Set();
 f.db.ref=path=>{
  const r=ref(path);
  if(!path.startsWith('sv_fiscal_emissions/'))return r;
  let hot=false;
  return {...r,on(event,fn){listeners.add(fn);queueMicrotask(()=>{hot=true;fn()})},
   off(event,fn){assert.ok(listeners.delete(fn));hot=false},
   transaction(update){
    if(!hot&&update(null)===undefined)return Promise.resolve({committed:false,snapshot:{val:()=>null}});
    return r.transaction(update);
   }};
 };
 return listeners;
}
test('Caché vacía al reservar y registrar CAE conserva un solo envío y libera escuchas',async()=>{
 const f=fixture(),listeners=coldCache(f);
 const first=await f.send();assert.equal(first.code,200);assert.equal(first.body.persistenciaPendiente,false);
 assert.equal((await f.send()).body.cae,first.body.cae);assert.equal(f.providerCalls,1);assert.equal(listeners.size,0);
});
test('Caché vacía antes del envío permite recuperar sólo un intento sin reserva',async()=>{
 const f=fixture(),listeners=coldCache(f),ref=f.db.ref.bind(f.db);
 let error=true;
 f.db.ref=path=>path==='sisventas/config/empresa'&&error?{get:async()=>{throw Error('offline')}}:ref(path);
 const result=await f.send();assert.equal(result.code,409);assert.match(result.body.mensaje,/configuración/);
 assert.equal(f.providerCalls,0);assert.equal(f.get('sv_fiscal_emissions'),null);
 error=false;assert.equal((await f.send()).code,200);assert.equal(f.providerCalls,1);assert.equal(listeners.size,0);
});
test('Caché vacía no libera un envío incierto ni permite reservar dos veces',async()=>{
 const f=fixture(),listeners=coldCache(f);f.setProvider(()=>{throw Error('sin acuse')});
 await f.send();const job=Object.values(f.get('sv_fiscal_emissions'))[0];assert.ok(job.arca);
 assert.equal(await f.bridge.reserve(job,job.arca),false);
 await f.bridge.rejected({...job,arca:undefined});assert.equal((await f.send()).code,409);
 assert.equal(f.providerCalls,1);assert.equal(listeners.size,0);
});

test('Intento antiguo sin número se informa por separado y no se vuelve a emitir',async()=>{
 const f=fixture();f.setProvider(()=>{throw Error('sin respuesta')});await f.send();
 const job=Object.values(f.get('sv_fiscal_emissions'))[0];
 delete f.state.sv_fiscal_emissions[job.operationId].arca;
 const before=copy(f.state.sv_fiscal_emissions);
 const result=await f.send();assert.equal(result.code,409);assert.match(result.body.mensaje,/sin número reservado/);
 assert.equal(f.providerCalls,1);assert.deepEqual(f.state.sv_fiscal_emissions,before);
});
test('La primera escritura ya tiene número. Una carrera sólo autoriza un envío',async()=>{
 const f=fixture(),ref=f.db.ref.bind(f.db);let first;
 f.db.ref=path=>{
  const r=ref(path);if(!path.startsWith('sv_fiscal_emissions/'))return r;
  return {...r,transaction:fn=>r.transaction(old=>{const next=fn(old);if(next&&!first)first=copy(next);return next})};
 };
 const result=await f.send();assert.equal(result.code,200);
 assert.ok(first.arca.numero>0);assert.equal(first.estado,'despachada');
 const other={...first,operationId:'c'.repeat(64)};
 const winners=await Promise.all(['a','b'].map(claim=>f.bridge.reserve({...other,claim},first.arca)));
 assert.equal(winners.filter(Boolean).length,1);assert.equal(f.providerCalls,1);
});

test('Confirmar usa la venta seleccionada fuera de la página y rechaza cambios de identidad',async()=>{
 const f=fixture(),b=browser(f),v=sale(),alerta={hidden:true};
 let removed=0,envios=0;
 const modal={querySelector:q=>q==='[role="alert"]'?alerta:null,remove:()=>removed++,dataset:{ventaId:v.id,tipoFiscal:'FACTURA B'}};
 Object.assign(b.c,{ventasList:[],SVCommercialPagesHost:{activeRoute:()=>true},_svTxtClave:t=>String(t||''),document:{getElementById:()=>modal},_ventaImpConDetalle:false,emitirFactura:async selected=>{assert.equal(selected,v);envios++;return null}});
 load(b.c,['_svResolverVentaRegistro','receptorIvaV4','receptorVentaV4','selloReceptorV4','_svCargaOperacion_confirmarEmisionFactura']);
 modal.dataset.receptor=b.c.selloReceptorV4(v,b.c.receptorVentaV4(v));
 for(const selected of [null,{...v,fbKey:'otro'},{...v,conversionId:'otra'}]){
   b.c.window._svPagedCollectionSelected=selected;alerta.hidden=true;
   await b.c._svCargaOperacion_confirmarEmisionFactura(v.id);assert.equal(alerta.hidden,false);assert.equal(envios+removed,0);
 }
 b.c.window._svPagedCollectionSelected=v;
 await b.c._svCargaOperacion_confirmarEmisionFactura(v.id);assert.equal(envios,1);assert.equal(removed,1);
});
