'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),src=require('./helpers/active-app').readActiveApp().source.replace(/\r\n/g,'\n');
function fn(name){
 const m=new RegExp('^(?:async )?function '+name+'[(]','m').exec(src);a.ok(m,name);return src.slice(m.index,src.indexOf('\n}',m.index)+2);
}
function setup(mode){
 const modal={dataset:{},_productosPendientes:[{producto:{codigo:'demo'},proveedorKey:'supplier',url:'ficticia'}]};
 const button={setAttribute(k,v){this[k]=v}},status={style:{}},timer=new Map(),state={mode,allowed:true,valid:true,sent:0,closed:0,released:0,alerts:[]};
 const w={document:{getElementById:id=>({'modal-actualizador-precios':modal,'btn-actualizar-biosegur-lote':button,'actualizador-precios-estado':status,'actualizador-precios-tiempo':{}}[id])},
 SisVentas:{carga:{mantenerPantallaActiva:()=>()=>state.released++}},svCapturarContextoOperacion:()=>()=>state.valid,tienePermiso:k=>k==='actualizador.consultar'&&state.allowed,
 fbDB:{app:{options:{databaseURL:'demo'}}},currentUserUid:'demo',notify:t=>state.alerts.push(t),AbortController,
 setTimeout(f,ms){timer.set(ms,f);return ms},clearTimeout:id=>timer.delete(id),setInterval(){return 1},clearInterval(){},
 productoActualizadorActivo:()=>true,_actualizadorSesionPrecios:{procesados:{}},plegarConfiguracionActualizador(){},actualizarControlesProcesoActualizador(){},actualizadorSincronizarContadoresResultados(){},
 fbRef:(db,p)=>p,fbOnValue(p,next,fail){
  state.emit=()=>next({val:()=>null,exists:()=>false});state.fail=()=>fail(Error('offline'));
  if(state.mode==='throw')throw Error('unavailable');
  if(state.mode==='denied')state.fail();else if(state.mode!=='wait')state.emit();
  return ()=>state.closed++;
 },
 ACTUALIZADOR_TAMANIO_BLOQUE:4,actualizadorItemVigente:x=>x,escapeHTML:String,proveedorProductoEsFavorito:()=>false,identidadMercadoLibreConfirmadaParaUrl:()=>false,_costoProveedorProductoSinAuditar:()=>10,
 SISVENTAS_FUNCTIONS:{cotizadorProveedor:'fixture'},headersCotizadorProtegido:async()=>({}),esperarReintentoCotizador:async()=>{},
 fetch:async()=>{state.sent++;if(state.mode==='lost')throw Error('Failed to fetch');if(state.mode==='late')state.fail();return {ok:true,text:async()=>JSON.stringify({ok:true,resultados:state.mode==='short'?[]:[{ok:true,codigoProducto:'demo'}]})}},
 actualizadorRespuestaVigente:()=>false,mostrarVistaPreviaActualizador(){},actualizadorItemsSesionParaTipos:()=>[],renderModuloActualizadorPrecios(){}};
 w.window=w;vm.runInNewContext("'use strict';\n"+['actualizadorClaveItem','solicitarLoteCotizadorConReintentos','ejecutarActualizadorMasivoBiosegur','_svCargaOperacion_ejecutarActualizadorMasivoBiosegur'].map(fn).join('\n'),w);
 return {state,w,modal,button,timer,run:()=>w.ejecutarActualizadorMasivoBiosegur()};
}
for(const mode of ['throw','denied','missing','timeout','abort','reference'])test(mode+' libera y permite reintentar sin envío previo',async()=>{
 const x=setup(['timeout','abort'].includes(mode)?'wait':mode),{w,state,modal,button,timer}=x,listen=w.fbOnValue,ref=w.fbRef;
 if(mode==='missing')delete w.fbOnValue;
 if(mode==='reference')w.fbRef=()=>{throw Error('missing')};
 const pending=x.run();
 if(mode==='timeout')timer.get(15000)();
 if(mode==='abort')modal._abortController.abort();
 await pending;
 a.equal(state.sent,0);a.equal(state.released,1);a.equal(modal.dataset.ejecutando,'0');a.equal(modal._abortController,null);a.equal(button.disabled,false);a.match(button.onclick,/ejecutarActualizador/);a.ok(!timer.has(15000));
 state.emit?.();w.fbOnValue=listen;w.fbRef=ref;state.mode='ok';await x.run();a.equal(state.sent,1);a.match(state.alerts.at(-1),/terminado/);
});
test('sin permiso no inicia',async()=>{const x=setup('ok');x.state.allowed=false;await x.run();a.equal(x.state.sent,0);a.equal(x.state.emit,undefined)});
for(const k of ['allowed','valid','db'])test('cambio durante espera '+k,async()=>{const x=setup('wait'),p=x.run();if(k==='db')x.w.fbDB={};else x.state[k]=false;x.state.emit();await p;a.equal(x.state.sent,0);a.equal(x.state.closed,1)});
test('sin acuse no repite por red ni por clic',async()=>{const x=setup('lost');await x.run();a.equal(x.state.sent,1);a.match(x.button.onclick,/cerrarActualizador/);await x.run();a.equal(x.state.sent,1);a.equal(x.state.closed,1);a.match(x.state.alerts.at(-1),/sin confirmar/)});
test('fallo de progreso tras envío deja concluir el HTTP una vez',async()=>{const x=setup('late');await x.run();a.equal(x.state.sent,1);a.equal(x.state.closed,1);a.match(x.state.alerts.at(-1),/terminado/)});
test('respuesta incompleta no vuelve a solicitar el bloque',async()=>{const x=setup('short');await x.run();await x.run();a.equal(x.state.sent,1);a.match(x.state.alerts.at(-1),/sin confirmar/)});
test('fallo antes de fetch permite nueva consulta',async()=>{const x=setup('ok');x.w.headersCotizadorProtegido=async()=>{throw Error('no disponible')};await x.run();a.equal(x.state.sent,0);x.w.headersCotizadorProtegido=async()=>({});await x.run();a.equal(x.state.sent,1);a.match(x.state.alerts.at(-1),/terminado/)});
test('revocación durante preparación del envío impide fetch',async()=>{const x=setup('ok');x.w.headersCotizadorProtegido=async()=>{x.state.allowed=false;return {}};await x.run();a.equal(x.state.sent,0);a.equal(x.state.closed,1)});
