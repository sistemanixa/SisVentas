'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const {functionSource}=require('./helpers/app-functions.cjs');
function fixture(){
 const records=[],sales=[],orders=[],alerts=[],files=[];
 const fields={'sp-nuevo-cli':{},'sp-nuevo-cli-id':{},'sp-nuevo-cli-drop':{style:{}},'sp-nuevo-desc':{value:'Ensayo'},
 'sp-nuevo-evidencia':{files:[{name:'img.png'}]},'sp-nuevo-guardar':{},'sp-modal-nuevo':{style:{display:'flex'}}};
 const c={clientesData:[{fbKey:'A',id:'C1',nombre:'Prueba',dir:'Otra 100'},{fbKey:'B',id:'C2',nombre:'Prueba',dir:'Correcta 220',sedeCategoria:'Sucursal'}],
 clientesUnificadosIndice:{B:{clienteKey:'A'}},currentUser:'Prueba',currentUserUid:'u',currentRole:'admin',fbAuth:{currentUser:{uid:'u'}},
 fbDB:{},PERMISOS_ROLES:{admin:{indiceRevision:1}},svPuedeLeerDominio:()=>true,
 document:{getElementById:id=>fields[id]},SP_DATA:{},SP_MODAL_KEY:'r',otData:[],
 fbRef:(_,p)=>p,async fbPush(path,row){assert.equal(path,'sisventas/reclamos');records.push(structuredClone(row));return {key:'r'};},
 spRenderLista(){},spActualizarMetricas(){},spAbrirModal(){},spQuitarEvidenciaNueva(){},
 spSubirEvidenciaNueva:async()=>({url:'data:image/png;base64,AA==',bytes:1,metodo:'adjunto_base64'}),
 notify:m=>alerts.push(m),svCapturarContextoOperacion:()=>()=>true,spContextoVigente:()=>()=>true,
 SVPostventaDemand:{perform:fn=>fn({complete:async()=>[],sale:async()=>null,assertCurrent(){},current:()=>true})},
 _buscarOTCanonicaPorClave:()=>null,_candidatasOTReclamo:()=>[],_candidatasVentaReclamo:()=>[],_elegirCandidataVinculo:async()=>null,
 spProductoVisitaTecnicaConfigurado:()=>({nombre:'Visita'}),spLeerProductoVisita:async()=>({nombre:'Visita'}),
 empData:[{nombre:'Demo'}],spEmpleadoEsTecnico:()=>true,svPrompt:async()=>'0',spMostrarProcesoCreacionOT:()=>({actualizar(){},finalizar(){}}),
 requestAnimationFrame:setImmediate,_redondearPrecioActual:Math.round,precioVentaCanonicoProducto:()=>({precioARS:100}),
 fechaVentaOrdenISO:()=>'',svFechaLocalISO:()=>'',ventaComisionadoPrincipalIdentidad:()=>({}),ventaComisionadoSecundarioIdentidad:()=>({}),
 async ventasPagosPersistirGuardarVenta(v){sales.push(structuredClone(v));return {...v,fbKey:'sale'};},
 async spCambiarEstado(estado,change){Object.assign(c.SP_DATA.r,change,{estado});return true;},
 async crearRegistroOTSeguro(ot){orders.push(structuredClone(ot));return {fbKey:'work',id:'OT-DEMO'};},
 spRegistrarFalloGeneracionOT:async(_,e)=>{throw e;},
 otFirmaUrl:()=>'',otFirmaTecnicoUrl:()=>'',nombreArchivoActaOT:()=>'',logoImpresionActualUrl:()=>'',escapeHTML:String,
 nombreClienteVigente:ot=>ot.cliente,abrirVistaPreviaActaOT:()=>({document:{write:html=>files.push(html),close(){}}})};
 c.window=c;vm.createContext(c);
 const app=require('./helpers/active-app').readActiveApp().source;
 vm.runInContext(app.match(/var CHECKLISTS = \{[\s\S]*?\n\};/)[0],c);
 for(const name of ['_clienteCategoriaSede','clienteVinculoOperacion','spSedeExacta','spSelCliente','spGuardarNuevo','spGenerarOT','_imprimirOTReal'])
   vm.runInContext(functionSource(name),c);
 c.spSelCliente('Prueba','B');
 return {c,fields,records,sales,orders,alerts,files};
}
test('dos homónimos: la sede seleccionada viaja en reclamo, venta, OT y acta sin imprimir',async()=>{
 const {c,records,sales,orders,alerts,files}=fixture();
 await c.spGuardarNuevo();await new Promise(setImmediate);
 assert.equal(records.length,1,alerts.join());
 const ot=await c.spGenerarOT('r');
 assert.ok(ot,alerts.join());assert.equal(sales.length,1);assert.equal(orders.length,1);
 for(const row of [records[0],sales[0],orders[0]]){
   assert.equal(row.clienteFbKey,'B');assert.equal(row.domicilioFbKey,'B');
   assert.equal(row.clientePrincipalKey,'A');assert.equal(row.direccion,'Correcta 220');
 }
 assert.equal(ot.dir,'Correcta 220');
 c.clientesData[1].dir='Nueva 999';c.otActualId='work';c.otData=[{id:'work',fbKey:'another',dir:'Otra 100'},ot];
 c._imprimirOTReal();assert.match(files[0],/Correcta 220/);assert.doesNotMatch(files[0],/Otra 100|Nueva 999/);
});
test('acta histórica: marcador vacío sólo se resuelve por clave inequívoca, sin mutar el documento',()=>{
 const {c,files}=fixture();
 c.otActualId='work';
 for(const [refs,ok] of [[{clienteFbKey:'B'},true],[{},false],[{clienteFbKey:'A',domicilioFbKey:'B'},false],[{clienteFbKey:'unknown'},false]]){
  const ot={fbKey:'work',id:'OT-DEMO',dir:'Sin definir',cliente:'Prueba',...refs};c.otData=[ot];
  const before=structuredClone(ot);c._imprimirOTReal();const html=files.at(-1);
  assert.doesNotMatch(html,/Sin definir|Otra 100/);assert.match(html,ok?/Correcta 220/:/Sin dirección/);assert.deepEqual(ot,before);
 }
});
test('cambio concurrente durante la evidencia no guarda el reclamo',async()=>{
 const {c,records}=fixture();
 c.spSubirEvidenciaNueva=async()=>{c.clientesData[1].dir='Nueva';return {};};
 await c.spGuardarNuevo();assert.equal(records.length,0);
});
test('cambio concurrente durante elección de técnico no escribe venta ni OT',async()=>{
 for(const change of [f=>f.c.clientesData[1].dir='Nueva',f=>f.c.SP_DATA.r.clienteFbKey='A',f=>f.c.clientesData.push({...f.c.clientesData[1]})]){
  const f=fixture();f.c.SP_DATA.r={fbKey:'r',cliente:'Prueba',clienteFbKey:'B'};
  f.c.svPrompt=async()=>{change(f);return '0';};await f.c.spGenerarOT('r');
  assert.equal(f.sales.length,0);assert.equal(f.orders.length,0);assert.match(f.alerts.join(),/sede/i);
 }
});
test('la sede cambia al guardar la venta: no crear OT ni repetir la venta al recuperar',async()=>{
 const {c,sales,orders,alerts}=fixture();
 c.SP_DATA.r={fbKey:'r',cliente:'Prueba',clienteFbKey:'B'};
 const save=c.ventasPagosPersistirGuardarVenta;
 c.ventasPagosPersistirGuardarVenta=async v=>{const saved=await save(v);c.clientesData[1].dir='Nueva';return saved;};
 await c.spGenerarOT('r');
 assert.match(alerts.at(-1),/existe una venta/);
 assert.equal(sales.length,1);assert.equal(orders.length,0);
 const previous={...sales[0],fbKey:'sale'};
 c._candidatasVentaReclamo=()=>[previous];
 c._elegirCandidataVinculo=async(_,rows)=>rows[0]||null;
 await c.spGenerarOT('r');
 assert.equal(sales.length,1);assert.equal(orders.length,0);
 assert.match(alerts.at(-1),/existe una venta/);
});

// UI en memoria. El rol es contexto de presentación, sin acreditar acceso remoto.
function actaFixture(role){
 const f=fixture(),{c,files,fields}=f,events=new Map();
 c.currentRole=role;c.PERMISOS_ROLES={[role]:{indiceRevision:1}};
 c._spOTGeneracionPorReclamo={};
 c.svCrearProgresoBoton=()=>({actualizar(){},finalizar(){}});
 const node=tag=>({
  tagName:tag.toUpperCase(),style:{},children:[],setAttribute(){},addEventListener(){},
  appendChild(child){child.parentNode=this;this.children.push(child);if(child.id)fields[child.id]=child;child.isConnected=true;},
  removeChild(child){child.isConnected=false;delete fields[child.id];},
  ...(tag==='iframe'?{contentWindow:{document:{write:s=>files.push(s),close(){}},print:assert.fail}}:{})
 });
 Object.assign(c.document,{createElement:node,body:node('body'),
  addEventListener:(k,v)=>events.set(k,v),removeEventListener:k=>events.delete(k)});
 for(const name of ['svCapturarContextoOperacion','spPasarAVisitaYGenerarOT','abrirVistaPreviaActaOT','imprimirActaOT'])
  vm.runInContext(functionSource(name),c);
 return {...f,events};
}
for(const role of ['admin','administrativo','vendedor','tecnico_vendedor']){
 test('acta de sede exacta, cierre y ambigüedad en contexto '+role,async()=>{
  const {c,fields,events,files,orders,sales,records,alerts}=actaFixture(role);
  await c.spGuardarNuevo();await new Promise(setImmediate);
  const ot=await c.spPasarAVisitaYGenerarOT('r');
  assert.ok(ot,alerts.join());
  for(const rows of [records,sales,orders]){
   assert.equal(rows.length,1);
   assert.equal(rows[0].domicilioFbKey,'B');assert.equal(rows[0].direccion,'Correcta 220');
  }
  c.otActualId='work';c.otData=[ot];
  c.clientesData[1].dir='Mudanza 330';
  c.imprimirActaOT();
  assert.ok(fields['ot-acta-vista-previa'].isConnected);
  assert.match(files[0],/Correcta 220/);assert.doesNotMatch(files[0],/Otra 100|Mudanza 330/);
  events.get('sisventas:role-changed')();
  assert.equal(fields['ot-acta-vista-previa'],undefined);
  const old={fbKey:'work',cliente:'Prueba',clienteFbKey:'A',domicilioFbKey:'B'};
  c.otData=[old];c.imprimirActaOT();
  assert.match(files[1],/Sin dirección/);assert.doesNotMatch(files[1],/Otra 100|Mudanza 330|Correcta 220/);
  const other=actaFixture(role);
  other.c.clientesData.push({...other.c.clientesData[1],dir:'Ambigua 440'});
  await other.c.spGuardarNuevo();await new Promise(setImmediate);
  assert.equal(other.records.length,0);
  other.c.SP_DATA.r={fbKey:'r',cliente:'Prueba',clienteFbKey:'B'};
  await other.c.spPasarAVisitaYGenerarOT('r');
  assert.equal(other.sales.length+other.orders.length+other.files.length,0);
 });
}
