'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {load}=require('./helpers/app-functions.cjs');
const copy=value=>value==null?value:structuredClone(value),flush=()=>new Promise(setImmediate);
function deferred(){let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};}
function fixture(kind){
 const calls=[],notices=[],timers=[],nodes={},listeners=new Map();let sequence=0,monto=40,doc=null,fileGate=null,sendGate=null,sendError=Object.assign(Error('Acuse incierto ficticio'),{code:'SV_LABOR_COMMIT_UNCONFIRMED',svLaborAttempted:true});
 const button={tagName:'BUTTON',disabled:false,innerHTML:'Registrar'},page={id:'page-fixture'};
 const node=id=>nodes[id]??={value:'',dataset:{},files:[],innerHTML:'',isConnected:true,focus(){}};
 const sale={fbKey:'v1',id:'V-1',total:100,cliente:'Cliente ficticio',clienteFbKey:'c1',estadoPago:'seniado',totalPagado:40};
 const c={console,Date,Math,Object,Array,Set,Map,JSON,Number,String,Promise,parseFloat,currentUser:'Persona ficticia',currentUserUid:'u',currentRole:'admin',fbAuth:{currentUser:{uid:'u'}},PERMISOS_ROLES:{admin:{indiceRevision:1}},
  fbDB:{},fbRef:(_,p)=>p,fbGet(){},fbUpdate(){},fbRunTransaction(){},fbOnDisconnect(){},fbPush:()=>({key:'payment-'+(++sequence)}),_cobroNuevaClave:()=> 'group-'+(++sequence),
  document:{getElementById:node,querySelector:selector=>selector.includes('button')?button:page,addEventListener(name,fn){if(!listeners.has(name))listeners.set(name,new Set());listeners.get(name).add(fn);},dispatchEvent(event){for(const fn of listeners.get(event.type)||[])fn(event);}},notify:value=>notices.push(value),_ccNombreActual:'Cliente ficticio',_ccClienteKeyActual:'c1',
  _svTotalVentaCanonico:v=>v.total,getMontoRaw:()=>monto,_cobranzaEstadoMonto:()=>({montoARS:monto,montoOriginal:monto,moneda:'ARS',tipoCambio:1,saldo:100}),_svResolverVentaRegistro:()=>sale,_cobroBotonGuardar:value=>button.disabled=value,
  async _leerDocumentoGestion(){if(fileGate)await fileGate;return copy(doc);},async _ccLeerComprobante(){if(fileGate)await fileGate;return copy(doc);},_ccPlanImputacion:()=>({plan:[{venta:sale,monto,saldoAnterior:100,saldoRestante:100-monto}],sinImputar:0}),
  async registrarCobrosCanonicos(options){calls.push(copy(options));if(sendGate)await sendGate;if(sendError)throw sendError;return[{pago:{...copy(options.solicitudes[0].pago)},venta:{...sale}}];},
  asegurarOTVentaConPago(){},_svMensajeConfirmacionComisiones:text=>text,registrarActividad(){},cerrarPagoCuentaCorriente(){},previewDocumentoCobro(){},iniciarMonedaCobranza(){},imprimirRecibo(){c.printed=(c.printed||0)+1;},setTimeout(fn,delay){timers.push({fn,delay});return timers.length;}
 };c.window=c;
 for(const[id,value]of Object.entries({'cob-venta':'V-1','cob-medio':'Efectivo','cob-fecha':'2026-10-22','ccp-fecha':'2026-10-22','ccp-medio':'Efectivo'}))node(id).value=value;
 nodes['ccp-guardar']=button;node('ccp-monto');
 load(c,['_svMensajeConfirmacionOT','svCapturarContextoOperacion','_cobroLimpiarIntentosSesion','_cobroReiniciarIntento','_cobroPrepararIntento','_ccGuardarPagoAcotado',kind==='cobranzas'?'registrarPago':'confirmarPagoCuentaCorriente']);
 return{c,calls,notices,timers,nodes,button,start:()=>kind==='cobranzas'?c.registrarPago():c.confirmarPagoCuentaCorriente(),setMonto:value=>monto=value,setDoc:value=>doc=value,setFileGate:value=>fileGate=value,setSendGate:value=>sendGate=value,setError:value=>sendError=value,get keysReserved(){return sequence;}};
}

for(const kind of ['cobranzas','cuenta']){
 test(kind+': retry incierto conserva cuerpo completo, claves y fechas, aunque vuelva a leerse el PDF',async()=>{
  const f=fixture(kind);f.setDoc({nombre:'ficticio.pdf',tipo:'application/pdf',data:'data:application/pdf;base64,AA==',ts:1});await f.start();
  const first=copy(f.calls[0]),keys=f.keysReserved;
  f.setDoc({nombre:'ficticio.pdf',tipo:'application/pdf',data:'data:application/pdf;base64,AA==',ts:999});await f.start();
  assert.equal(f.calls.length,2);assert.deepEqual(f.calls[1],first);assert.equal(f.keysReserved,keys);assert.equal(f.button.disabled,false);assert.ok(f.notices.every(x=>!x.startsWith('✓')));
 });

 test(kind+': cambiar importe tras ambiguo bloquea un nuevo grupo y permite restaurar el intento original',async()=>{
  const f=fixture(kind);await f.start();const first=copy(f.calls[0]),keys=f.keysReserved;f.setMonto(45);await f.start();
  assert.equal(f.calls.length,1);assert.equal(f.keysReserved,keys);assert.match(f.notices.at(-1),/cobro anterior sin confirmar/);
  f.setMonto(40);await f.start();assert.equal(f.calls.length,2);assert.deepEqual(f.calls[1],first);
 });

 test(kind+': mismo nombre/tamaño con otro contenido de comprobante no reutiliza silenciosamente el intento',async()=>{
  const f=fixture(kind);f.setDoc({nombre:'ficticio.pdf',tipo:'application/pdf',data:'data:application/pdf;base64,AA==',ts:1});await f.start();const keys=f.keysReserved;
  f.setDoc({nombre:'ficticio.pdf',tipo:'application/pdf',data:'data:application/pdf;base64,AQ==',ts:1});await f.start();
  assert.equal(f.calls.length,1);assert.equal(f.keysReserved,keys);assert.match(f.notices.at(-1),/cobro anterior sin confirmar/);
 });

 test(kind+': doble clic durante el guardado mantiene una sola solicitud y su indicador ocupado',async()=>{
  const f=fixture(kind),gate=deferred();f.setSendGate(gate.promise);const running=f.start();await flush();await f.start();
  assert.equal(f.calls.length,1);assert.equal(f.button.disabled,true);gate.resolve();await running;assert.equal(f.button.disabled,false);
 });

 test(kind+': rechazo definitivo permite otra carga con nueva identidad y datos corregidos',async()=>{
  const f=fixture(kind);f.setError(Object.assign(Error('No se guardó'),{code:'SV_LABOR_REJECTED'}));await f.start();const old=f.calls[0].grupoPago;
  f.setMonto(45);await f.start();assert.equal(f.calls.length,2);assert.notEqual(f.calls[1].grupoPago,old);assert.equal(f.calls[1].solicitudes[0].monto,45);
 });

 for(const change of [c=>{c.currentUserUid='otro';c.fbAuth.currentUser={uid:'otro'};},c=>{c.currentRole='administrativo';},c=>{c.PERMISOS_ROLES.admin.indiceRevision=2;},c=>{c._svOperacionesSesionEpoch=1;},c=>{c._impersonacionOriginal={uid:'u'};}])test(kind+': un intento retenido no se reutiliza con otra identidad, rol, revisión o vista',async()=>{
  const f=fixture(kind);await f.start();change(f.c);await f.start();assert.equal(f.calls.length,1);assert.ok(!f.notices.some(x=>x.startsWith('✓')));
 });

 test(kind+': sesión cambiada mientras se lee el adjunto no envía un cobro ni limpia el formulario siguiente',async()=>{
  const f=fixture(kind),gate=deferred();f.setFileGate(gate.promise);const running=f.start();await flush();f.c.currentUserUid='otro';f.c.fbAuth.currentUser={uid:'otro'};f.nodes['cob-venta'].value='Otra sesión';gate.resolve();await running;
  assert.equal(f.calls.length,0);assert.equal(f.nodes['cob-venta'].value,'Otra sesión');assert.equal(f.notices.length,0);
 });

 test(kind+': un acuse viejo no libera el botón ni el busy de una operación posterior',async()=>{
  const f=fixture(kind),gate=deferred();f.setSendGate(gate.promise);f.setError(null);const running=f.start();await flush();
  const token={};if(kind==='cobranzas'){f.c._cobroOperacionGuardado=token;f.c._cobroGuardadoEnCurso=true;}else{f.c._pagoCuentaOperacion=token;f.c._pagoCuentaGuardando=true;}
  f.button.innerHTML='Guardando otra operación';f.button.disabled=true;gate.resolve();await running;
  assert.equal(f.button.disabled,true);assert.equal(f.button.innerHTML,'Guardando otra operación');assert.equal(kind==='cobranzas'?f.c._cobroGuardadoEnCurso:f.c._pagoCuentaGuardando,true);assert.equal(f.notices.length,0);
 });

 test(kind+': logout/relogin en el mismo DOM descarta el payload antiguo y una reapertura explícita puede preparar otro',async()=>{
  const f=fixture(kind);await f.start();const first=f.calls[0].grupoPago;f.c.fbAuth.currentUser=null;f.c.currentUserUid='';f.c.document.dispatchEvent({type:'sisventas:session-ended'});
  assert.equal(f.c._cobroIntento,null);assert.equal(f.c._ccPagoIntento,null);
  f.c.fbAuth.currentUser={uid:'u'};f.c.currentUserUid='u';f.c._cobroReiniciarIntento(kind==='cuenta'?'cuenta':'cobranzas');f.setMonto(45);await f.start();
  assert.equal(f.calls.length,2);assert.notEqual(f.calls[1].grupoPago,first);assert.equal(f.calls[1].solicitudes[0].monto,45);
 });

 test(kind+': abrir otra ficha no descarta el intento cuando recovery sigue pendiente',async()=>{
  const f=fixture(kind);await f.start();const slot=kind==='cuenta'?'_ccPagoIntento':'_cobroIntento',saved=f.c[slot],keys=f.keysReserved;
  f.c.SVLaborWriteRecovery={assertAvailable(){throw Object.assign(Error('Consultar operación'),{code:'SV_LABOR_PENDING_OPERATION'});}};
  assert.throws(()=>f.c._cobroReiniciarIntento(kind==='cuenta'?'cuenta':'cobranzas'),{code:'SV_LABOR_PENDING_OPERATION'});assert.equal(f.c[slot],saved);assert.equal(f.keysReserved,keys);assert.equal(f.calls.length,1);
 });

 test(kind+': falla secundaria después del acuse conserva cobro confirmado y bloquea un segundo pago',async()=>{
  const f=fixture(kind);f.setError(null);f.c.registrarActividad=()=>{throw Error('Fallo de actividad ficticio');};await f.start();
  const slot=kind==='cuenta'?'_ccPagoIntento':'_cobroIntento';assert.equal(f.c[slot].confirmado,true);assert.match(f.notices.at(-1),/se guardó.*paso posterior/);assert.ok(!f.notices.at(-1).startsWith('Error al guardar:'));assert.equal(f.button.disabled,false);
  const keys=f.keysReserved;await f.start();assert.equal(f.calls.length,1);assert.equal(f.keysReserved,keys);assert.match(f.notices.at(-1),/ya está guardado/);
  f.c._cobroReiniciarIntento(kind==='cuenta'?'cuenta':'cobranzas');assert.equal(f.c[slot],null);
 });
}

test('el recibo se abre al recibir el acuse y sin temporizador',async()=>{
 const f=fixture('cobranzas');f.setError(null);await f.start();assert.equal(f.button.disabled,false);assert.equal(f.c.printed,1);assert.equal(f.timers.some(timer=>timer.delay===400),false);
});

test('cerrar y abrir la ventana real de Cuenta corriente descarta sólo un intento ya retirado',async()=>{
 const f=fixture('cuenta');await f.start();const previous=f.c._ccPagoIntento;
 const baseGet=f.c.document.getElementById;let modal={id:'modal-pago-cuenta',isConnected:true,remove(){this.isConnected=false;modal=null;}};
 f.c.document.getElementById=id=>id==='modal-pago-cuenta'?modal:baseGet(id);
 f.c.document.createElement=()=>({isConnected:true,style:{},remove(){this.isConnected=false;modal=null;}});
 f.c.document.body={appendChild(node){modal=node;}};f.c.document.activeElement=f.button;
 Object.assign(f.c,{clearTimeout(){},_ccVentasPendientesActuales:()=>[{total:100}],_svSaldoPendienteVenta:()=>100,svFechaLocalISO:()=> '2026-10-22',MEDIOS_PAGO_CONFIG:[],escapeHTML:String,formatoMedioPago:String,prepararVentanaPagoCuentaCorriente(){},initMoneyInputsEn(){},actualizarVistaPagoCuentaCorriente(){},svSincronizarPilaModales(){}});
 load(f.c,['cerrarPagoCuentaCorriente','abrirPagoCuentaCorriente']);
 f.c.cerrarPagoCuentaCorriente();assert.equal(f.c._ccPagoIntento,null);assert.equal(modal,null);
 f.c.abrirPagoCuentaCorriente();assert.ok(modal);assert.equal(f.c._ccPagoIntento,null);assert.ok(previous);
 const count=f.calls.length;
 f.c._ccClienteKeyActual='c2';await f.start();assert.equal(f.calls.length,count);
 assert.match(f.notices.at(-1),/cuenta cambió/);
 f.c._ccClienteKeyActual='c1';
 const current=modal;f.c._ccPagoIntento=previous;f.c.SVLaborWriteRecovery={assertAvailable(){throw Error('Consultar operación');}};f.c.abrirPagoCuentaCorriente();assert.equal(modal,current);assert.equal(f.c._ccPagoIntento,previous);
});

function linkedSale(){
 const f=fixture('cobranzas'),c=f.c;
 const old={fbKey:'old42',id:'VF-42',cliente:'Anterior',total:500,totalPagado:20};
 const selected={fbKey:'ppto_42',id:'V-42',cliente:'Elegido',total:100,totalPagado:10};
 const opened=[];
 Object.assign(c,{ventasList:[old,selected],showPage(){},_svEsPaginaActiva:id=>id==='cobranzas',_hide(){},
  _setMontoInput(){},_svMontoPagadoVenta:v=>v.totalPagado,svNavegarDirecto:(_,fn)=>fn(),verVenta:key=>opened.push(key)});
 c.document.getElementById('cob-volver-venta').style={};
 load(c,['irACobranzasConVenta','abrirCobroRapido','selVentaCob','volverADetalleVenta']);
 return {...f,opened};
}
for(const ref of ['V-42','ppto_42'])test('cobro y retorno usan una sola clave exacta '+ref,async()=>{
 const f=linkedSale();f.c.abrirCobroRapido(ref);
 assert.equal(f.nodes['cob-cliente'].value,'Elegido');assert.equal(f.nodes['cob-saldo'].value,'$90,00');
 await Promise.all([f.start(),f.start()]);assert.equal(f.calls.length,1);
 assert.equal(f.calls[0].solicitudes[0].ventaFbKey,'ppto_42');
 f.c.volverADetalleVenta();assert.deepEqual(f.opened,['ppto_42']);
});
test('número ambiguo y retorno de otra base no eligen una venta',()=>{
 const f=linkedSale();f.c.abrirCobroRapido('42');assert.match(f.notices.at(-1),/única/);
 f.c.abrirCobroRapido('V-42');f.c.fbDB={};f.c.volverADetalleVenta();assert.deepEqual(f.opened,[]);
});
test('cambiar base al preparar el comprobante no envía ni reserva pago',async()=>{
 const f=linkedSale();f.c.abrirCobroRapido('V-42');const pending=f.start();f.c.fbDB={};await pending;
 assert.equal(f.calls.length,0);assert.equal(f.keysReserved,0);
});
test('otro acceso no descarta un intento de cobro incierto',async()=>{
 const f=linkedSale();f.c.abrirCobroRapido('V-42');await f.start();
 const pending=f.c._cobroIntento;assert.ok(pending?.datos);f.c.abrirCobroRapido('VF-42');
 assert.equal(f.c._cobroIntento,pending);assert.equal(f.nodes['cob-venta'].value,'V-42');
});
for(const kind of ['cobranzas','cuenta'])test(kind+' conserva la venta capturada mientras lee el comprobante',async()=>{
 const f=fixture(kind),sale=f.c._svResolverVentaRegistro(),gate=deferred();
 Object.assign(sale,{presupuestoFbKey:'pp',conversionId:'cycle1'});
 f.setFileGate(gate.promise);
 const pending=f.start();await flush();
 sale.conversionId='cycle2';sale.id='V-2';gate.resolve();await pending;
 assert.equal(f.calls.length,1);
 const row=f.calls[0].solicitudes[0];
 assert.equal(row.ventaId,'V-1');assert.equal(row.conversionId,'cycle1');assert.equal(row.presupuestoFbKey,'pp');
});
test('Ficha reconvertida con mismo número y otra conversión no inicia cobro',async()=>{
 const f=fixture('cobranzas'),sale=f.c._svResolverVentaRegistro();
 Object.assign(sale,{presupuestoFbKey:'pp',conversionId:'cycle2'});
 f.c.ventasList=[sale];
 f.nodes['cob-venta']._svCobroOrigen={key:sale.fbKey,id:sale.id,presupuestoFbKey:'pp',conversionId:'cycle1',vigente:()=>true};
 await f.start();assert.equal(f.calls.length,0);assert.equal(f.keysReserved,0);assert.match(f.notices[0],/selección cambió/);
});
for(const route of ['cuenta','historial'])for(const stage of ['adjunto','acuse'])test('F5 · dos ventas, misma pantalla y cambio de sede en '+route+' durante '+stage,async()=>{
 const f=fixture('cuenta'),c=f.c,gate=deferred(),sale=c._svResolverVentaRegistro();
 c._ccCuentaKeyActual='cuenta-A';c._histDomicilioRaiz='c0';c._histDomicilioSeleccionado='c1';
 c._ccPlanImputacion=()=>({plan:[sale,{...sale,fbKey:'v2',id:'V-2'}].map(venta=>({venta,monto:20,saldoAnterior:60,saldoRestante:40})),sinImputar:0});
 let closes=0;c.cerrarPagoCuentaCorriente=()=>closes++;
 f.setError(null);
 if(stage==='adjunto')f.setFileGate(gate.promise);else f.setSendGate(gate.promise);
 const job=f.start();await flush();
 if(route==='historial')c._histDomicilioSeleccionado='c2';
 else {c._ccClienteKeyActual='c2';c._ccCuentaKeyActual='cuenta-B';}
 gate.resolve();await job;
 assert.equal(f.calls.length,stage==='adjunto'?0:1);
 if(f.calls.length){
  assert.equal(f.calls[0].cabecera.clienteFbKey,'c1');
  assert.deepEqual(f.calls[0].solicitudes.map(x=>x.ventaFbKey),['v1','v2']);
 }
 assert.equal(closes,0);assert.deepEqual(f.notices,[]);
 assert.equal(c._pagoCuentaGuardando,false);
});
test('F5 · dos ventas, el mismo pendiente bloquea otra ficha, el retorno y la recarga',async()=>{
 const {create}=require('../js/core/labor-write-recovery');
 const f=fixture('cuenta'),c=f.c,mem=new Map(),sale=c._svResolverVentaRegistro(),sends=[];
 c.sessionStorage={getItem:k=>mem.get(k)??null,setItem:(k,v)=>mem.set(k,v),removeItem:k=>mem.delete(k)};
 c._ccPlanImputacion=()=>({plan:[sale,{...sale,fbKey:'v2',id:'V-2'}].map(venta=>({venta,monto:20,saldoAnterior:60,saldoRestante:40})),sinImputar:0});
 const recovery=c.SVLaborWriteRecovery=create(c);
 c.registrarCobrosCanonicos=options=>recovery.execute({uid:'u',id:options.grupoPago,digest:'b'.repeat(64)},async()=>{
  sends.push(copy(options));throw Error('acuse perdido');
 },()=>{});
 const pending=f.start();await flush();
 assert.equal(sends.length,1);assert.equal(sends[0].solicitudes.length,2);
 for(const key of ['c2','c1']){
  c._ccClienteKeyActual=key;
  assert.throws(()=>c._cobroReiniciarIntento('cuenta'),{code:'SV_LABOR_PENDING_OPERATION'});
  await f.start();
 }
 assert.equal(sends.length,1);
 recovery.clear();await pending;c._cobroLimpiarIntentosSesion();
 const restored=c.SVLaborWriteRecovery=create(c);
 assert.throws(()=>c._cobroReiniciarIntento('cuenta'),{code:'SV_LABOR_PENDING_OPERATION'});
 assert.equal(restored.state().id,sends[0].grupoPago);
 assert.equal(sends.length,1);
});
for(const stage of ['adjunto','acuse'])for(const change of ['venta','sede','usuario','revisión'])test('F5 Cobranzas · '+stage+' con otra selección · '+change,async()=>{
 const f=fixture('cobranzas'),gate=deferred(),c=f.c;
 c._histDomicilioSeleccionado='a';
 f.setDoc({nombre:'ficticio.pdf',tipo:'application/pdf',data:'data:application/pdf;base64,AA=='});
 f.setError(null);
 if(stage==='adjunto')f.setFileGate(gate.promise);else f.setSendGate(gate.promise);
 const job=f.start();await flush();assert.equal(f.calls.length,stage==='adjunto'?0:1);
 if(change==='venta')f.nodes['cob-venta'].value='V-2';
 if(change==='sede')c._histDomicilioSeleccionado='b';
 if(change==='usuario')c.currentUserUid='otro';
 if(change==='revisión')c.PERMISOS_ROLES.admin.indiceRevision++;
 gate.resolve();await job;
 assert.equal(f.calls.length,stage==='adjunto'?0:1);
 assert.equal(c.printed||0,0);assert.equal(f.nodes['cob-venta'].value,change==='venta'?'V-2':'V-1');
 assert.equal(f.notices.length,0);assert.equal(c._cobroGuardadoEnCurso,false);
});
