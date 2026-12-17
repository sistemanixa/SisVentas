'use strict';
const test=require('node:test'),a=require('node:assert/strict'),{load}=require('./helpers/app-functions.cjs');
function fixture(mode){
 const stats={open:0,close:0,prompt:0,reserve:0,atomic:0,plans:0,published:0,navigation:0,accept:[],notes:[]};
 const sale={fbKey:'key',id:'V1',cliente:'Ficticio',total:20};
 const c={window:null,currentUserUid:'fixture',currentUser:'A',console:{warn(){}},fbDB:{app:{options:{databaseURL:'https://example.invalid'}}},
  fbAuth:{currentUser:{uid:'fixture'}},document:{getElementById:()=>null,querySelector:()=>null},
  SisVentas:{carga:{mostrar(){stats.open++;return ()=>stats.close++;}}},_svResolverVentaRegistro:()=>sale,
  tienePermiso:()=>true,notify:m=>stats.notes.push(m),showPage:()=>stats.navigation++,svFechaLocalISO:()=>'2026-12-17',
  svConfirm:async()=>{stats.prompt++;return true;},reservarSiguientePptoId:async()=>{stats.reserve++;return 'P1';},
  SVCommercialOwnership:{captureWriteContext:()=>({}),isWriteContext:()=>true,stamp:x=>x,confirmWrite:()=>stats.published++,confirmDelete:()=>stats.published++},
  SVSaleBudgetTransition:{toBudget:()=>({items:[],total:20})},
  SVSaleReturnCapability:require('../js/core/sale-return-capability.v1'),SISVENTAS_FUNCTIONS:{cotizadorProveedor:'https://example.invalid'},
  SVServiceAuth:{headers:async h=>h},fetch:async(url,opts)=>{
   stats.accept.push(opts.headers.Accept);a.equal(opts.body,'{}');
   return {ok:true,json:async()=>({ok:true,revision:'fixture',saleReturn:{version:1,enabled:true,purpose:'sale-return-to-budget',coordinated:true,rules:{version:1,verified:true,digest:'a'.repeat(64)}}})};
  },SVLaborWrites:{atomic:async({build})=>{
   stats.atomic++;
   if(mode==='permission')c.tienePermiso=()=>false;
   if(mode==='db')c.fbDB={};
   if(mode==='url')c.fbDB.app.options.databaseURL='https://other.invalid';
   build({'sisventas/ventas/key':sale});stats.plans++;
   if(mode==='retire')c.fbDB={};
   if(mode==='lost')throw Object.assign(Error('lost'),{code:'SV_LABOR_COMMIT_UNCONFIRMED'});
   return {committed:mode!=='refused'};
  }}};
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
