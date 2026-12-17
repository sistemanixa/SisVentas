'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {load}=require('./helpers/app-functions.cjs'),Model=require('../js/core/claim-business-model.v1'),Images=require('../js/core/stock-model-digest');
function fixture(){
 const state={reclamos:{claim:{estado:'ot_activa',ventaKey:'sale',ventaFbKey:'sale',otKey:'ot',otFbKey:'ot',historial:[{texto:'Anterior',ts:1}],_svListRevision:3,_svListOperation:'prior'}},ventas:{sale:{origen:'reclamo',reclamoKey:'claim',otKey:'ot',total:100,subtotal:100,pagos:[{monto:100}],estadoPago:'pago_total',comisionHabilitada:true,comisionTotal:8,manoObraPostVenta:'con_cargo',items:[{cod:'P',qty:2,punit:50,costoUnitarioCompra:7,costoTotalCompra:14}]}},ordenes_trabajo:{ot:{origen:'reclamo',reclamoKey:'claim',ventaFbKey:'sale',estado:'completada',materiales:[{cod:'P',qty:2,entregada:2,instalada:1,devuelta:0,enTecnico:1}]}},inventario_operativo:{p:{general:7,stockFlowRevision:1}}},attempts=[],notes=[];
 const input=()=>({claimKey:'claim',before:structuredClone(state.reclamos.claim),expectedHash:Images.sourceDigest(state.reclamos.claim),kind:'close-visit',saleKey:'sale',sale:structuredClone(state.ventas.sale),otKey:'ot',ot:structuredClone(state.ordenes_trabajo.ot),command:{id:'v4-close-visit',uid:'u',name:'Responsable ficticio',at:1797163200000}});
 const cached=input(),before=structuredClone(state),c={Promise,Date,Object,Array,Number,String,parseFloat,currentUser:'Responsable ficticio',currentUserUid:'u',currentRole:'admin',fbAuth:{currentUser:{uid:'u'}},fbDB:{},SP_DATA:{claim:structuredClone(state.reclamos.claim)},SP_MODAL_KEY:'claim',SP_ESTADOS:{cerrado:{label:'Cerrado'}},SVClaimDeletePolicy:require('../js/core/claim-delete-policy'),SVClaimBusinessModel:Model,SVStockImages:Images,notify:m=>notes.push(m),spRenderLista(){},spActualizarMetricas(){},spAbrirModal(){},fbRef:(_db,path)=>({path}),fbGet:async ref=>{const keys=ref.path.split('/');return{val:()=>structuredClone(keys.slice(1).reduce((v,k)=>v?.[k],state)??null)};},fbUpdate:(ref,payload)=>{attempts.push({path:ref.path,payload:structuredClone(payload)});return Promise.resolve();}};c.window=c;c.tienePermiso=permission=>permission==='soporte.resolver';c.otEstaCerrada=ot=>ot.estado==='completada';c._svMontoPagadoVenta=()=>100;
 c.SVLaborWrites={atomic:async({paths,build})=>{
  assert.deepEqual(Array.from(paths),['sisventas/reclamos/claim','sisventas/ventas/sale','sisventas/ordenes_trabajo/ot']);
  const originals=Object.fromEntries(Array.from(paths,path=>[path,structuredClone(path.split('/').slice(1).reduce((row,key)=>row?.[key],state))]));
  const patch=build(originals);attempts.push({patch});return {committed:true};
 }};
 c.SVPostventaDemand=require('../js/core/postventa-demand-proposal');
 load(c,['spHistorialConNota','_redondearPrecioActual','spVentaTieneDefinicionComercial','spIntegrarMaterialesOT','spCerrarReclamoRespetandoVenta']);
 return{state,c,attempts,notes,input,cached,before};
}
for(const change of ['inverse-link','unbilled-additional'])test('V4-32 acceptance: '+change+' after preparation must block the active visit-close writer',async()=>{
 const f=fixture(),plan=Model.transition(f.cached);assert.equal(plan.conditions.ot.expectedHash,Images.sourceDigest(f.cached.ot));assert.deepEqual(plan.financialWrites,[]);
 if(change==='inverse-link')f.state.ordenes_trabajo.ot.ventaFbKey='foreign-sale';else f.state.ordenes_trabajo.ot.materiales.push({cod:'EXTRA',qty:1,adicionalOT:true,custodiaActiva:true,devuelta:0,instalada:1,punit:20});
 assert.throws(()=>Model.transition(f.input()),e=>e.statusCode===409,'The actual fresh model rejects this changed business graph');const current=structuredClone(f.state);
 await f.c.spCerrarReclamoRespetandoVenta('claim',{...f.cached.sale,fbKey:'sale'},f.cached.sale.items[0],'ot',{assertCurrent(){},current:()=>true});assert.match(f.notes.at(-1),/cambió/);assert.deepEqual(f.state,current,'Synthetic SDK records attempts only; no accepted backend write is claimed');assert.equal(f.attempts.length,0,'The active caller must revalidate the joint originals before closing the claim');
});

test('V4-32 acceptance: unchanged originals submit only claim fields and preserve sale and custody',async()=>{
 const f=fixture();
 const result=await f.c.spCerrarReclamoRespetandoVenta('claim',{...f.cached.sale,fbKey:'sale'},f.cached.sale.items[0],'ot',{assertCurrent(){},current:()=>true});
 assert.equal(result,true,JSON.stringify(f.notes));
 assert.equal(f.attempts.length,1);
 assert.ok(Object.keys(f.attempts[0].patch).every(path=>path.startsWith('sisventas/reclamos/claim/')));
 assert.deepEqual(f.state,f.before);
});

for(const kind of ['missing-sale-link','missing-ot-link','missing-claim-links','annulled','deleted'])test('V4-32 cierre descartado ante '+kind,async()=>{
 const f=fixture(),{ventas,ordenes_trabajo,reclamos}=f.state;
 if(kind==='missing-sale-link')delete ventas.sale.reclamoKey;
 if(kind==='missing-ot-link')delete ordenes_trabajo.ot.ventaFbKey;
 if(kind==='missing-claim-links'){delete reclamos.claim.otKey;delete reclamos.claim.otFbKey;}
 if(kind==='annulled')ventas.sale.anulada=true;
 if(kind==='deleted')reclamos.claim.eliminado=true;
 assert.throws(()=>Model.transition(f.input()));
 const result=await f.c.spCerrarReclamoRespetandoVenta('claim',{...f.cached.sale,fbKey:'sale'},f.cached.sale.items[0],'ot',{assertCurrent(){},current:()=>true});
 assert.equal(result,false);assert.equal(f.attempts.length,0);
});
