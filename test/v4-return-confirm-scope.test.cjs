'use strict';
const test=require('node:test'),a=require('node:assert/strict'),{load}=require('./helpers/app-functions.cjs');
function fixture(mode,pair){
 const stats={open:0,close:0,prompt:0,reserve:0,atomic:0,plans:0,published:0,navigation:0,accept:[],notes:[]};
 const sale={fbKey:'key',id:'V1',cliente:'Ficticio',total:20};
 if(pair)Object.assign(sale,pair.sale);
 if(mode==='missing')sale.presupuestoFbKey='original';
 if(mode==='old-server')Object.assign(sale,{presupuestoFbKey:'original',conversionId:'1b28240e-9877-46d8-aacf-df837af55e71'});
 const c={window:null,currentUserUid:'fixture',currentUser:'A',console:{warn(){}},fbDB:{app:{options:{databaseURL:'https://example.invalid'}}},
  fbAuth:{currentUser:{uid:'fixture'}},document:{getElementById:()=>null,querySelector:()=>null},
  SisVentas:{carga:{mostrar(){stats.open++;return ()=>stats.close++;}}},_svResolverVentaRegistro:()=>sale,
  tienePermiso:()=>true,notify:m=>stats.notes.push(m),showPage:()=>stats.navigation++,svFechaLocalISO:()=>'2026-12-17',
  svConfirm:async()=>{stats.prompt++;if(mode.startsWith('changed-'))sale[mode.slice(8)]='sustituida';return true;},reservarSiguientePptoId:async()=>{stats.reserve++;return 'P1';},
  SVCommercialOwnership:{captureWriteContext:()=>({}),isWriteContext:()=>true,stamp:x=>x,confirmWrite:()=>stats.published++,confirmDelete:()=>stats.published++},
  SVSaleBudgetTransition:pair?require("../js/core/sale-budget-transition.v1.js"):{toBudget:()=>({items:[],total:20})},
  SVSaleReturnCapability:require('../js/core/sale-return-capability.v1'),SISVENTAS_FUNCTIONS:{cotizadorProveedor:'https://example.invalid'},
  SVServiceAuth:{headers:async h=>h},fetch:async(url,opts)=>{
   stats.accept.push(opts.headers.Accept);a.equal(opts.body,'{}');
   return {ok:true,json:async()=>({ok:true,revision:'fixture',saleReturn:{originalBudget:true,version:1,enabled:true,purpose:'sale-return-to-budget',coordinated:true,rules:{version:1,verified:true,digest:'a'.repeat(64)}}})};
  },SVLaborWrites:{atomic:async({build})=>{
   stats.atomic++;
   if(mode==='permission')c.tienePermiso=()=>false;
   if(mode==='db')c.fbDB={};
   if(mode==='url')c.fbDB.app.options.databaseURL='https://other.invalid';
   const records={['sisventas/ventas/'+sale.fbKey]:sale};
   if(pair)records['sisventas/presupuestos/original']=pair.budget;
   stats.patch=build(records);stats.plans++;
   if(mode==='retire')c.fbDB={};
   if(['rejected','away','switched','hidden','expired'].includes(mode)){
    if(mode==='switched')c._ventaDetalleActual={...sale,fbKey:'other'};
    if(mode==='hidden')c.document.hidden=true;
    if(mode==='expired')c.fbAuth.currentUser={uid:'other'};
    throw Object.assign(Error('Rechazado'),{code:'SV_LABOR_REJECTED'});
   }
   if(mode==='lost')throw Object.assign(Error('lost'),{code:'SV_LABOR_COMMIT_UNCONFIRMED'});
   return {committed:mode!=='refused'};
  }}};
 c._ventaDetalleActual=sale;
 c._svVentaPaymentHistoryReader={reset(){stats.reset=true;}};
 c._svEsPaginaActiva=()=>mode!=='away';
 c.reintentarHistorialPagosVenta=()=>{stats.refresh=(stats.refresh||0)+1;};
 c.window=c;load(c,['moverVentaAPresupuesto','_svCargaOperacion_moverVentaAPresupuesto']);
 return {stats,run:()=>c.moverVentaAPresupuesto('V1')};
}
for(const mode of ['ok','permission','db','url','retire','lost','refused'])test('retorno con un único indicador y Accept · '+mode,async()=>{
 const {stats:s,run}=fixture(mode);await Promise.all([run(),run()]);
 a.equal(s.open,1);a.equal(s.close,1);a.equal(s.prompt,1);a.equal(s.reserve,1);a.equal(s.atomic,1);
 a.deepEqual(s.accept,['application/vnd.sisventas.sale-return.v1+json, application/json']);
 a.equal(s.plans,['permission','db','url'].includes(mode)?0:1);
 a.equal(s.published,mode==='ok'?2:0);a.equal(s.navigation,mode==='ok'?1:0);
 if(mode==='lost')a.match(s.notes.join(' '),/verific|consult/i);
});

for(const mode of ['rejected','away','switched','hidden','expired','lost'])test('refresh payments only on confirmed rejection in the active sale · '+mode,async()=>{
 const {stats:s,run}=fixture(mode);await run();
 a.equal(s.atomic,1);a.equal(s.published,0);a.equal(s.navigation,0);
 a.equal(s.refresh||0,mode==='rejected'?1:0);
 a.equal(!!s.reset,mode==='rejected');
});

test('sin evidencia previa no solicita número ni publica un estado supuesto',async()=>{
 const {stats:s,run}=fixture('missing');await run();
 a.equal(s.atomic,1);a.equal(s.plans,0);a.equal(s.reserve,0);a.equal(s.published,0);a.equal(s.navigation,0);
 a.match(s.notes.join(' '),/estado previo/);
});

test('el servidor previo sin ciclos no recibe la venta convertida de V4',async()=>{
 const {stats:s,run}=fixture('old-server');await run();
 a.equal(s.prompt,1);a.equal(s.atomic,0);a.equal(s.reserve,0);a.equal(s.published,0);
 a.equal(s.navigation,0);a.match(s.notes.join(' '),/actualizar el servidor/);
});
// Conversión emitida por V3.25.2, sin identificador de ciclo ni estado previo.
function legacyPair(){
 const event={tipo:'conversion_presupuesto_venta',ts:1000,fecha:new Date(1000).toISOString(),
  usuario:'Operador',actorUid:'fixture',accion:'Conversión',presupuestoId:'P1',presupuestoFbKey:'original',
  ventaId:'V1',creadorOriginalNombre:'Operador',creadorOriginalUid:'fixture'};
 const sale={fbKey:'ppto_original',id:'V1',convertidaEn:1000,convertidaPorUid:'fixture',presupuestoFbKey:'original',
  presupuestoId:'P1',pptoOrigen:'P1',audit:[event]};
 const budget={id:'P1',estado:'convertido',ventaFbKey:sale.fbKey,ventaGeneradaFbKey:sale.fbKey,
  ventaId:'V1',ventaGeneradaId:'V1',audit:{antes:{ts:500},actual:{...event}}};
 return {sale,budget};
}
test('un par V3 coincidente reabre el original sin inventar un ciclo',async()=>{
 const pair=legacyPair(),previous=structuredClone(pair);
 const {stats:s,run}=fixture('legacy',pair);await run();
 a.equal(s.plans,1,s.notes.join(' '));a.equal(s.reserve,0);a.equal(s.atomic,1);
 const returned=s.patch['sisventas/presupuestos/original'];
 a.equal(returned.estado,'enviado');a.equal(returned.id,'P1');a.equal(returned.retornoId,undefined);
 a.deepEqual(pair,previous);a.equal(s.patch['sisventas/ventas/ppto_original'],null);
});
for(const [name,edit] of Object.entries({
 duplicado:({budget:b})=>b.audit.otro={...b.audit.actual},
 ausente:({budget:b})=>delete b.audit.actual,
 parcial:({sale:s,budget:b})=>s.audit[0].camposConversion=b.audit.actual.camposConversion='',
 actor:({sale:s})=>s.convertidaPorUid='otro',
 venta:({budget:b})=>b.ventaId='otra',
 ciclo:({sale:s,budget:b})=>s.audit[0].conversionId=b.audit.actual.conversionId='anterior',
 fecha:({sale:s,budget:b})=>s.audit[0].fecha=b.audit.actual.fecha='otra',
 clave:({budget:b})=>b.ventaGeneradaFbKey='otra'
}))test('el retorno V3 rechaza evidencia incompleta o ajena · '+name,async()=>{
 const pair=legacyPair();edit(pair);
 const {stats:s,run}=fixture('legacy',pair);await run();
 a.equal(s.plans,0);a.equal(s.published,0);a.equal(s.navigation,0);a.equal(s.reserve,0);
});
for(const field of ['uid','id','presupuestoFbKey','conversionId'])test('la confirmación conserva el origen si se reutiliza el objeto · '+field,async()=>{
 const {stats:s,run}=fixture('changed-'+field);await run();
 a.equal(s.prompt,1);a.equal(s.plans,0);a.equal(s.published,0);a.equal(s.navigation,0);
 a.match(s.notes.join(' '),/venta o la sesión cambió/);
});
