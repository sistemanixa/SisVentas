'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const {createCoordinatedBackend} = require('./helpers/coordinated-backend.cjs');
const {apply} = require('./helpers/labor-ui-flow.cjs');
const Operational = require('../js/core/operational-writes');
const Lists = require('../js/core/record-list-model');
const claim = 'sisventas/reclamos/r';
const ot = 'sisventas/ordenes_trabajo/';
const counter = 'sisventas/contadores/ordenTrabajo';
async function fixture({afterNumber=()=>{},summary=false}={}){
 const r={estado:'nuevo',historial:[{texto:'inicial',ts:1}],clienteFbKey:'c',cliente:'Persona ficticia',id:'R-1',evidencias:{a:{nombre:'Archivo ficticio'}},_svListRevision:1,_svListOperation:'original-id',descripcion:'Revisión ficticia'};
 const b=await createCoordinatedBackend({reclamos:{r},ventas:{}});
 const w={schema:1,writerMode:'coordinated-v1',scopeBootstrapVersion:1,generation:'fixture-accounts'};
 b.state.sv_commercial_pages_config.accountWriter=w;
 Object.assign(b.state.sv_client_accounts_config,w);
 b.state.sv_record_list_config={schema:1,ready:true};
 b.state.sv_permisos=require('../js/core/permission-index').build({admin:{indiceRevision:1}});
 const p=b.page(),root=p.context;
 const ref=root.fbRef;
 let seq=0, numbers=0;
 const denied=()=>{throw Error('Escritura directa inesperada');};
 const sdk={ref,get:root.fbGet,set:denied,update:denied,remove:denied,
  push(r,...args){assert.equal(args.length,0);return ref(null,new URL(String(r)).pathname.slice(1)+'/c3key'+(++seq));},
  async runTransaction(r,fn){
   assert.equal(new URL(String(r)).pathname.slice(1),counter);
   const value=fn(b.get(counter));numbers++;apply(b.state,{[counter]:value});afterNumber(b,root);
   return {committed:true,snapshot:{val:()=>value}};
  }};
 const fb=k=>'fb'+k[0].toUpperCase()+k.slice(1);
 const captured=()=>Object.fromEntries(Object.keys(sdk).map(k=>[k,root[fb(k)]]));
 Object.assign(root,Object.fromEntries(Object.entries(sdk).map(([k,v])=>[fb(k),v])));
 require('./helpers/transition-identity.cjs')(root);
 root.SVRecordListModel=Lists;
 root.SVRecordListWrites=Operational.create(root,Lists);root.SVRecordListWrites.install({sdk:captured()});
 root.SVOperationalReadModel=require('../js/core/operational-read-model');
 root.SVOperationalWrites=Operational.create(root);root.SVOperationalWrites.install({sdk:captured()});
 root.SVLaborWrites=require('../js/core/labor-writes').create(root);root.SVLaborWrites.install({sdk:captured()});
 root.SV_CLIENT_ACCOUNTS_ROLLOUT={schema:1,enabled:true};
 root.SVClientAccountHost=require('../js/modules/client-account-host.v1').install(root);
 const product={codigo:'VIS',nombre:'Visita',activo:true,venta:1000,fbKey:'visita'};
 Object.assign(root,{isAuthenticated:true,SP_DATA:{r:{...(summary?Lists.summary('reclamos',r):structuredClone(r)),fbKey:'r'}},SP_MODAL_KEY:'r',SP_ESTADOS:{},otData:[],_spOTGeneracionPorReclamo:{},
  empData:{t:{nombre:'Técnica Demo',cargo:'Técnico',fbKey:'t',activo:true}},FB_PATHS:{ventas:'sisventas/ventas',ordenesTrabajo:ot.slice(0,-1)},
  CHECKLISTS:{preparacion:['a'],instalacion:['b'],verificacion:['c']},svPuedeLeerDominio:d=>d==='reclamos',
  SVStockPurchaseCosts:require('../js/core/stock-purchase-costs.v1'),requestAnimationFrame:fn=>fn(),spMostrarProcesoCreacionOT:()=>({actualizar(){},finalizar(){}}),
  spRenderLista(){},spActualizarMetricas(){},spAbrirModal(){},svPrompt:async()=>{b.reads.length=0;return '0';},
  spLeerProductoVisita:async()=>product,precioVentaCanonicoProducto:()=>({precioARS:1000}),_redondearPrecioActual:Math.round,
  obtenerProductoPorCodigoVenta:()=>product,obtenerCostoUnitarioVenta:()=>35,esProductoManoDeObra:()=>true,fechaVentaOrdenISO:d=>d,ventaComisionadoPrincipalIdentidad:()=>({nombre:"",fbKey:""}),ventaComisionadoSecundarioIdentidad:()=>({nombre:"",fbKey:""})});
 root.clientesData=[{...b.get('sisventas/clientes/c'),fbKey:'c',dir:'Calle Ficticia 123'}];
 root.clientesUnificadosIndice={};
 root.svCrearProgresoBoton=()=>({actualizar(){},finalizar(){}});
 root.SisVentas={V3Bridge:require('../js/v3/app-bridge').create(root)};
 root.SisVentas.V3OT=require('../js/v3/ot-integration').create(root);
 const events = new EventTarget();
 root.CustomEvent=CustomEvent;
 root.document.dispatchEvent=events.dispatchEvent.bind(events);
 root.SVLaborWriteRecovery=require('../js/core/labor-write-recovery').create(root);
 root.SVPostventaDemand=require('../js/core/postventa-demand-proposal').create(root);
 root.SVSaleWriter=require('../js/core/sale-writer.v1').create(root);
 root.SVSaleCosts=require('../js/core/sale-costs.v1').create(root);
 vm.runInContext(fs.readFileSync(require.resolve('../js/core/commercial-ownership'),'utf8'),root);
 root.SVCommercialOwnership.request=async()=>({records:b.get('sisventas/ventas')});
 p.load(['spPasarAVisitaYGenerarOT','_clienteCategoriaSede','clienteVinculoOperacion','spSedeExacta','spGenerarOT','spCambiarEstado','_guardarVinculoReclamoExistente','svCapturarContextoOperacion','spContextoVigente','spHistorialConNota','spConfirmarCambio','spCoincideRegistro','spRegistrarFalloGeneracionOT','_coincideReclamoExacto','_candidatasOTReclamo','_candidatasVentaReclamo','_elegirCandidataVinculo','_buscarOTCanonicaPorClave','_buscarVentaCanonicaReclamo','spEmpleadoEsTecnico','ventasPagosPersistirGuardarVenta','otPersistirGuardar','otV3Invocar']);
 vm.runInContext(fs.readFileSync(require.resolve('../js/modules/ot-workflow'),'utf8'),root);
 return {b,root,p,events,run:()=>root.spGenerarOT('r'),numbers:()=>numbers};
}

function assertLinked(f,result){
 const {b,root,p}=f, r=b.get(claim), row=b.get(ot+r.otKey);
 assert.ok(result,p.messages.join(' / '));
 assert.equal(r.estado,'ot_activa');
 assert.equal(r.otId,row.id);
 assert.equal(row.reclamoFbKey,'r');
 assert.equal(row.ventaFbKey,r.ventaFbKey);
 assert.equal(row.venta,r.ventaId);
 assert.equal(row.ventaId,b.get('sisventas/ventas/'+r.ventaFbKey).id);
 assert.equal(row.domicilioFbKey,'c');
 assert.equal(row.dir,'Calle Ficticia 123');
 assert.equal(row.tecnicoFbKey,'t');
 assert.equal(row._svListRevision,1);
 assert.equal(r._svListRevision,3);
 assert.equal(r._svListOperation,row._svListOperation);
 assert.equal(r.historial.length,3);
 assert.equal(r.evidencias.a.nombre,'Archivo ficticio');
 assert.equal(r.generacionOTPendiente,false);
 assert.equal(b.get('sisventas/ventas/'+r.ventaFbKey).total,1210);
 assert.equal(b.get('sisventas/ventas/'+r.ventaFbKey).items[0].costoUnitarioCompra,35);
 assert.equal(root.SP_DATA.r._svListRevision,3);
 assert.equal(f.numbers(),1);
 assert.equal(b.commands.length,3);
 assert.equal(b.commits.length,3);
 const last=b.commands.at(-1);
 assert.equal(last.kind,'atomic');
 for(const set of [last.value,last.expectedHashes])assert.deepEqual(Object.keys(set).sort(),[ot+r.otKey,claim]);
 assert.equal(last.id,r._svListOperation);
 assert.deepEqual(b.get('sisventas/listados_resumen/reclamos/r'),Lists.summary('reclamos',r));
 assert.deepEqual(b.get('sisventas/listados_resumen/ordenes_trabajo/'+r.otKey),Lists.summary('ordenes_trabajo',row));
 assert.ok(Object.keys(b.commits.at(-1)).some(k=>k.startsWith('sv_client_history/')));
 assert.ok(b.get('sv_labor_receipts/'+last.id));
 assert.equal(b.get('sv_labor_guard'),null);
 assert.equal(p.holds,0);
}
for(const summary of [false,true])test('C3 · venta, visita y alta OT con vínculo único desde '+(summary?'resumen':'original'),async t=>{
 const f=await fixture({summary});
 const result=await f.run();
 const counts=f.b.reads.reduce((m,[kind])=>{m[kind]=(m[kind]||0)+1;return m;},{});
 t.diagnostic(JSON.stringify({commands:f.b.commands.length,counter:f.numbers(),reads:counts}));
 assertLinked(f,result);
 assert.equal(f.b.reads.filter(([k,path])=>k==='client'&&path.startsWith(ot)).length,1);
 if(summary)assert.equal(f.root.SP_DATA.r.evidencias,undefined);
});
test('C3 · acuse de alta conjunta perdido, comprobar recibo propio y reabrir sin otro envío',async()=>{
 const f=await fixture(),{root,b,events}=f;
 const fetch=root.fetch;
 let lost,checks=0,resolution;
 root.fetch=async(url,opts)=>{
  const body=JSON.parse(opts.body);
  if(url.endsWith('/laboral/operacion')){
   checks++;
   assert.equal(body.id,lost);
   const actor=await b.gateway.authorize({method:'POST',url:new URL(url).pathname,headers:{authorization:opts.headers.Authorization}});
   const reply=await b.gateway.resolve(actor,body);
   return {ok:true,status:200,json:async()=>({ok:true,...reply})};
  }
  const response=await fetch(url,opts);
  if(response.ok&&body.value[claim]){
   lost=body.id;
   throw Error('Acuse perdido después de confirmar');
  }
  return response;
 };
 events.addEventListener('sisventas:labor-write-recovery',event=>{
  if(event.detail?.status==='unknown'&&!resolution)resolution=Promise.resolve().then(()=>root.SVLaborWriteRecovery.check());
 });
 const result=await f.run();
 assert.equal((await resolution).status,'confirmed');
 assert.equal(checks,1);
 assertLinked(f,result);
 assert.equal(root.SVLaborWriteRecovery.state(),null);
 const r=b.get(claim);
 root.SP_DATA.r={...r,fbKey:'r'};
 root.otData=[{...b.get(ot+r.otKey),fbKey:r.otKey}];
 assert.equal((await f.run()).id,r.otId);
 assert.equal(b.commands.length,3);
 assert.equal(f.numbers(),1);
});
for(const kind of ['nueva sede','otra revisión','permiso','clave ocupada','otra OT','sesión'])test('C3 · cambio antes de aplicar: '+kind,async()=>{
 const f=await fixture({afterNumber(b,root){
  if(kind==='nueva sede')root.clientesData[0].dir='Otra ficha';
  if(kind==='sesión')root.currentUserUid='otro';
  if(kind==='clave ocupada')apply(b.state,{[ot+'c3key2']:{id:'OT-ajena'}});
 }});
 const {b}=f;
 b.setHook(cmd=>{
  if(!cmd.value[claim])return;
  if(kind==='permiso')b.state.sv_chat_roles.u.activo=false;
  if(kind==='otra revisión')b.state.sisventas.reclamos.r._svListRevision++;
  if(kind==='otra OT')Object.assign(b.state.sisventas.reclamos.r,{otKey:'otra',otId:'OT-previa'});
 });
 assert.equal(await f.run(),false);
 assert.equal(b.commits.length,2);
 assert.equal(b.get(claim).estado,'visita');
 assert.equal(b.get(claim).generacionOTPendiente,true);
 assert.equal(b.get(claim).historial.length,2);
 assert.equal(Object.keys(b.get('sisventas/ventas')).length,1);
 assert.equal(b.get(ot+'c3key2')?.id,kind==='clave ocupada'?'OT-ajena':undefined);
 if(kind==='otra OT')assert.equal(b.get(claim).otKey,'otra');
 assert.equal(b.get('sv_labor_guard'),null);
 assert.ok(!f.p.messages.some(m=>m.includes('Venta y OT generadas')));
});

test('C3 · dos gestos sobre el mismo reclamo comparten un solo comando de alta',async()=>{
 const f=await fixture();
 const p=f.root.spPasarAVisitaYGenerarOT('r');
 assert.equal(p,f.root.spPasarAVisitaYGenerarOT('r'));
 assertLinked(f,await p);
 assert.equal(f.root._otCreacionEnCurso,null);
});

test('C3 · el puente de OT activo sigue validando y guardando por su propio escritor',async()=>{
 const f=await fixture(),{root,b}=f;
 const runtime={activate:()=>({active:true}),activationStatus:()=>({modules:{ordenesTrabajo:{eligible:true,active:true}}})};
 const bridge=require('../js/v3/app-bridge').create(root,{runtime});
 root.SisVentas.V3Bridge=bridge;
 root.SisVentas.V3OT=require('../js/v3/ot-integration').create(root);
 assert.equal(bridge.activate('ordenesTrabajo').active,true);
 const result=await f.run();
 assert.ok(result,f.p.messages.join(' / '));
 assert.equal(b.commands.length,4);
 const r=b.get(claim);
 assert.equal(r.estado,'ot_activa');
 assert.equal(b.get(ot+r.otKey).ventaId,r.ventaId);
 assert.equal(b.commands[2].value[ot+r.otKey].fbKey,r.otKey);
 assert.equal(f.numbers(),1);
});

test('C3 · si entra el listener de visita antes de activar, la misma revisión y el historial siguen válidos',async()=>{
 const f=await fixture({afterNumber(b,root){root.SP_DATA.r={...b.get(claim),fbKey:'r'};}});
 assertLinked(f,await f.run());
});

test('C3 · la actualización simultánea de la ficha local no se pisa con un historial viejo',async()=>{
 const f=await fixture({afterNumber(b,root){
  root.SP_DATA.r.historial.push({texto:'Nota concurrente',ts:2});
 }});
 assert.equal(await f.run(),false);
 assert.equal(f.b.commands.length,2);
 assert.equal(f.root.SP_DATA.r.historial.at(-1).texto,'Nota concurrente');
 assert.equal(f.b.get(claim).estado,'visita');
});

test('C3 · el rechazo del lote no se degrada a alta por separado y al reintentar se usa la venta previa',async()=>{
 const f=await fixture(),{root,b}=f;
 b.setRejectPatch(patch=>{
  if(Object.keys(patch).some(k=>k.startsWith(ot)))throw Object.assign(Error('Denegado'),{statusCode:403,code:'SV_DENIED'});
 });
 assert.equal(await f.run(),false);
 assert.equal(b.commands.length,3);
 assert.equal(b.commits.length,2);
 const r=b.get(claim);
 assert.equal(r.estado,'visita');
 assert.equal(r.otKey,undefined);
 assert.equal(b.get(ot+'c3key2'),null);
 root.SP_DATA.r={...r,fbKey:'r'};
 b.setRejectPatch(null);
 const result=await f.run();
 assert.ok(result,f.p.messages.join(' / '));
 assert.equal(b.get(claim).estado,'ot_activa');
 assert.equal(b.get(claim).ventaFbKey,r.ventaFbKey);
 assert.equal(Object.keys(b.get('sisventas/ventas')).length,1);
 assert.equal(Object.keys(b.get('sisventas/ordenes_trabajo')).length,1);
});

test('C3 · modo ya inicializado comprueba otra vez ambos metadatos al aplicar',async()=>{
 const f=await fixture();
 await f.root.SVClientAccountHost.prepareWrite();
 assert.equal(f.root.SVClientAccountHost.coordinated(),true);
 assertLinked(f,await f.run());
 for(const key of ['sv_commercial_pages_config','sv_client_accounts_config']){
  assert.equal(f.b.reads.filter(([k,path])=>k==='client'&&path===key).length,2);
 }
});

test('C3 · una baja del modo coordinado durante la numeración no habilita una escritura directa',async()=>{
 const f=await fixture({afterNumber(b){b.state.sv_commercial_pages_config.accountWriter=null;b.state.sv_client_accounts_config=null;}});
 assert.equal(await f.run(),false);
 assert.equal(f.b.commands.length,2);
 assert.equal(f.b.get(claim).estado,'visita');
 assert.equal(f.b.get(ot+'c3key2'),null);
});

test('C3 · cambio de escritor antes de crear conserva el punto de recuperación',async()=>{
 const f=await fixture({afterNumber(b,root){root.SVLaborWrites=null;}});
 assert.equal(await f.run(),false);
 assert.equal(f.b.commands.length,2);
 assert.equal(f.b.get(claim).estado,'visita');
 assert.equal(f.b.get(ot+'c3key2'),null);
});
