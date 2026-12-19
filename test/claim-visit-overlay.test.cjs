'use strict';
const {test}=require('node:test');
const a=require('node:assert/strict');
const {load}=require('./helpers/app-functions.cjs');
const Demand=require('../js/core/postventa-demand-proposal');
function setup(kind){
 const events=[],notices=[],requests=[];
 const root={currentUserUid:'demo',currentRole:'admin',fbAuth:{currentUser:{uid:'demo'}},fbDB:{},
  notify:m=>notices.push(m),SVCommercialOwnership:{async request(domain,path){
   requests.push([domain,path]);
   if(!path)return {records:{}};
   if(kind==='stale')root.currentRole='otro';
   if(kind==='denied')throw Object.assign(Error('denegada'),{status:403});
   if(kind==='error')throw Error('lectura fallida');
   return {record:{fbKey:'origen',id:'V1'}};
  }}};
 root.SVPostventaDemand=Demand.create(root);
 const c=load({window:root,notify:root.notify,SP_MODAL_KEY:'r',SP_DATA:{r:{ventaFbKey:'origen'}},
  empData:{t:{nombre:'Técnico'}},spEmpleadoEsTecnico:()=>true,svPrompt:async()=>kind==='cancel'?null:'0',
  _buscarOTCanonicaPorClave:()=>null,_candidatasOTReclamo:()=>[],_candidatasVentaReclamo:()=>[],
  _elegirCandidataVinculo:async()=>null,spLeerProductoVisita:async()=>({nombre:'Visita'}),
  spMostrarProcesoCreacionOT(){events.push('open');return {actualizar(){events.push('saving');},finalizar(){events.push('close');}};},
  requestAnimationFrame:cb=>cb(),_redondearPrecioActual:Math.round,precioVentaCanonicoProducto:()=>({precioARS:100}),
  currentUser:'Demo',fechaVentaOrdenISO:()=>'',ventaComisionadoPrincipalIdentidad:()=>({}),ventaComisionadoSecundarioIdentidad:()=>({}),
  async ventasPagosPersistirGuardarVenta(){events.push('write');throw Error('acuse incierto');},
  async spRegistrarFalloGeneracionOT(){events.push('reconcile');}
 },['spGenerarOT']);
 return {c,events,notices,requests};
}
for(const kind of ['error','denied','stale','cancel','ack'])test('visita · cierre del indicador · '+kind,async()=>{
 const {c,events,notices,requests}=setup(kind);
 a.equal(await c.spGenerarOT('r'),false);
 a.deepEqual(requests,kind==='cancel'?[['ventas','']]:[['ventas',''],['ventas','registro/origen']]);
 a.deepEqual(events,kind==='cancel'?[]:kind==='ack'?['open','saving','write','reconcile','close']:['open','close']);
 if(kind==='error')a.deepEqual(notices,['lectura fallida']);
 if(kind==='ack')a.deepEqual(notices,['Error: acuse incierto']);
 if(kind==='stale')a.deepEqual(notices,[]);
});
