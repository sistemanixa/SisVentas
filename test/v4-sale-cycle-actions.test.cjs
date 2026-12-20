'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {createCoordinatedBackend}=require('./helpers/coordinated-backend.cjs');
const {load}=require('./helpers/app-functions.cjs');
const {randomUUID}=require('node:crypto');
const key='ppto_demo',sp='sisventas/ventas/'+key,bp='sisventas/presupuestos/demo';
async function screen(){
 const id='#V-000001',conversionId=randomUUID();
 const event={tipo:'conversion_presupuesto_venta',conversionId,ventaId:id,ventaFbKey:key,presupuestoFbKey:'demo',actorUid:'u',presupuestoId:'P'};
 const sale={id,conversionId,presupuestoFbKey:'demo',presupuestoId:'P',responsableUid:'u',clienteFbKey:'c',fecha:'2026-12-01',cliente:'Persona ficticia',total:100,subtotal:100,iva:0,conIva:false,items:[{qty:1,punit:100,sub:100,costoUnitarioCompra:20}],audit:[event]};
 const p={id:'P',ventaId:id,ventaFbKey:key,estado:'convertido',responsableUid:'u',audit:[event]};
 const b=await createCoordinatedBackend({ventas:{[key]:sale},presupuestos:{demo:p}});
 const {context:c,messages}=b.page(),local={...structuredClone(sale),fbKey:key},actions=[];
 vm.runInContext(fs.readFileSync(require.resolve('../js/core/guarded-writes'),'utf8'),c);
 Object.assign(c,{ventasList:[local],pptoData:[{...p,fbKey:'demo'}],FB_PATHS:{ventas:'sisventas/ventas',presupuestos:'sisventas/presupuestos'},
   svConfirm:async()=>true,puedeEditarVentaPermiso:()=>true,_ventaMostrarProcesoPantalla:()=>({finalizar(){}}),
   volverListaVentas:()=>actions.push('list'),svNavegarDirecto:(_,f)=>f(),cargarRegistroVentaEnEditor:x=>actions.push(x.id),
   _svPrepararDuplicadoVenta:x=>{actions.push(x.id);throw Error('fin del ensayo de copia');}});
 load(c,['_svVigenciaBajaDetalle','svCapturarContextoOperacion','_svCicloVenta','_svAnularVentaConvertida','ventaEstaAnulada','ventaTieneNotaCreditoActiva','anularVenta','duplicarVenta','abrirEditorVenta','jsStringAttr','renderVentasAccionesTabla']);
 return {b,c,local,actions,messages,mark:c._svCicloVenta(local).firma};
}
test('anula venta y su presupuesto exacto en un único cambio coordinado',async()=>{
 const {b,c,actions,messages,mark}=await screen(),items=b.get(sp).items;
 await c.anularVenta(key,mark);
 a.equal(b.commits.length,1,messages.join(' '));a.equal(b.get(sp).anulada,true);a.equal(b.get(bp).estado,'anulado');
 a.deepEqual(b.get(sp).items,items);a.deepEqual(actions,['list']);a.equal(b.get(bp).audit.length,2);
});
for(const act of ['anularVenta','abrirEditorVenta','duplicarVenta'])for(const area of ['ficha','lectura']){
 test(act+' rechaza ciclo sustituido en '+area,async()=>{
  const {b,c,local,actions,mark}=await screen();
  const row=area==='ficha'?local:b.state.sisventas.ventas[key];
  row.conversionId=randomUUID();
  const before=structuredClone(b.state.sisventas);
  await c[act](key,...(act==='abrirEditorVenta'?[null,mark]:[mark]));
  a.equal(b.commands.length,0);a.deepEqual(actions,[]);a.deepEqual(b.state.sisventas,before);
 });
}
for(const change of ['permiso','sesión','venta','presupuesto'])test('cambio durante la pregunta · '+change,async()=>{
 const {b,c,local,actions,mark}=await screen();
 c.svConfirm=async()=>{
  if(change==='permiso')c.tienePermiso=()=>false;
  if(change==='sesión')c.fbAuth.currentUser={uid:'u'};
  if(change==='venta')local.id='#V-000002';
  if(change==='presupuesto')b.state.sisventas.presupuestos.demo.audit[0].conversionId=randomUUID();
  return true;
 };
 await c.anularVenta(key,mark);a.equal(b.commands.length,0);a.equal(b.commits.length,0);a.deepEqual(actions,[]);
});
test('acciones del listado llevan la identidad visible, edición vigente abre la ficha',async()=>{
 const {c,local,actions,mark}=await screen();
 const html=c.renderVentasAccionesTabla(local);
 a.ok(html.includes("anularVenta('"+key+"','"+mark+"')"));a.ok(html.includes("duplicarVenta('"+key+"','"+mark+"')"));
 await c.abrirEditorVenta(key,null,mark);a.deepEqual(actions,[local.id]);
});
test('conflicto tras el primer envío bloquea nueva conversión y conserva ambos documentos',async()=>{
 const {b,c,mark}=await screen();
 let after;
 b.setHook(()=>{
  a.equal(b.commands.length,1);
  b.state.sisventas.ventas[key].conversionId=randomUUID();
  after=structuredClone(b.state.sisventas);
 });
 await c.anularVenta(key,mark);
 a.equal(b.commands.length,1);a.equal(b.commits.length,0);a.deepEqual(b.state.sisventas,after);
});
test('cambio de ficha durante elección de fecha no inicia guardado del editor',async()=>{
 const {c,b,local,messages}=await screen();
 Object.assign(c,{_ventaEditandoOriginal:local,_ventaEditandoFbKey:key,
  SVCommercialDocument:{dateChoice:async()=>{c._ventaEditandoOriginal={...local,conversionId:randomUUID()};return {value:'2026-12-01'};}}});
 load(c,['confirmarVenta']);
 await c.confirmarVenta();a.match(messages.at(-1),/venta cambió/);a.equal(b.commands.length,0);
});
test('catálogo pendiente no duplica otra conversión tras cambio de fila',async()=>{
 const {c,b,local,actions,mark}=await screen(),listeners=new Map();
 let ready=false;
 Object.assign(c,{location:{hash:'#detalle'},fbCargarProductos(){},SVDataReadiness:{status:()=>({ready,errors:[]})}});
 c.document.addEventListener=(k,f)=>listeners.set(k,f);c.document.removeEventListener=k=>listeners.delete(k);
 c.duplicarVenta(key,mark);local.conversionId=randomUUID();ready=true;listeners.get('sisventas:data-state-changed')();
 a.equal(listeners.size,0);a.deepEqual(actions,[]);a.equal(b.commands.length,0);
});
test('una factura agregada después de abrir la pregunta bloquea ambos cambios',async()=>{
 const {b,c,mark,messages}=await screen();
 c.svConfirm=async()=>{b.state.sisventas.ventas[key].factura={tipo:'A',cae:'FICTICIO'};return true;};
 await c.anularVenta(key,mark);
 a.equal(b.commands.length,0);a.equal(b.get(bp).estado,'convertido');a.match(messages.at(-1),/comprobantes/);
});
test('cambio de pantalla durante lectura no abre editor ni copia',async()=>{
 for(const name of ['abrirEditorVenta','duplicarVenta']){
  const {c,actions,mark}=await screen(),read=c.fbGet;
  c.location={hash:'#detalle'};
  c.fbGet=async ref=>{const snap=await read(ref);c.location.hash='#inicio';return snap;};
  await c[name](key,...(name==='abrirEditorVenta'?[null,mark]:[mark]));a.deepEqual(actions,[]);
 }
});
for(const domain of ['ventas','presupuestos'])test('el permiso de anular no sustituye la asignación de '+domain,async()=>{
 const {b,c,mark,messages}=await screen();
 c.currentRole='administrativo';c.PERMISOS_ROLES.administrativo={indiceRevision:2};
 b.state.sisventas[domain][domain==='ventas'?key:'demo'].responsableUid='otra-cuenta';
 const before=structuredClone(b.state.sisventas);
 await c.anularVenta(key,mark);
 a.equal(b.commands.length,0);a.deepEqual(b.state.sisventas,before);a.match(messages.at(-1),/asignación/);
});
test('Cambio de sede antes de construir la anulación coordinada conserva ambos originales',async()=>{
 const {b,c,local,mark,actions}=await screen();
 c._ventaDetalleActual=local;c._ventaDetActualId=key;c._histDomicilioSeleccionado='s1';
 const original=c.SVLaborWrites, before=structuredClone(b.state.sisventas);
 let builds=0;
 c.SVLaborWrites={...original,atomic:opts=>original.atomic({...opts,build(...args){
  builds++;c._histDomicilioSeleccionado='s2';return opts.build(...args);
 }})};
 await c.anularVenta(key,mark);
 a.ok(builds>0);a.equal(b.commits.length,0);a.deepEqual(b.state.sisventas,before);a.deepEqual(actions,[]);
});
