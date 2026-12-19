'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {create}=require('../js/core/ot-sale-origin.v1');
const {load}=require('./helpers/app-functions.cjs');
function fixture(){
 const events={},listeners=new Set(),reads=[];
 const ot={fbKey:'ot',ventaFbKey:'ppto_a',ventaId:'V-1',conversionId:'cycle1',presupuestoFbKey:'a',_svListRevision:1};
 const sale={id:'V-1',conversionId:'cycle1',presupuestoFbKey:'a',total:242};
 const r={currentUserUid:'u',fbAuth:{currentUser:{uid:'u'}},fbDB:{},currentRole:'admin',otActualId:'ot',
  PERMISOS_ROLES:{admin:{indiceRevision:1}},svPuedeLeerDominio:()=>true,
  document:{addEventListener:(k,v)=>events[k]=v},fbRef:(_,k)=>k,
  fbGet:async p=>{reads.push(p);return {val:()=>structuredClone(sale)}},
  fbOnValue:(p,next,error)=>{const l={next,error};listeners.add(l);return ()=>listeners.delete(l)}};
 return {r,events,ot,sale,api:create(r),reads,listeners};
}
test('OT | una consulta y una escucha por revisión, también en refrescos simultáneos',async()=>{
 const {ot,api,reads,listeners}=fixture();
 await Promise.all([api.open(ot),api.open({...ot}),api.ensure(ot)]);
 a.equal(reads.length,1);
 await Promise.all([api.refresh(ot),api.refresh({...ot})]);
 a.equal(reads.length,2);
 await api.refresh(ot);
 a.equal(reads.length,3);
 await api.open({...ot,_svListRevision:2});
 a.equal(reads.length,4);
 a.equal(listeners.size,1);
});
for(const event of ['session-changed','database-changed','permissions-changed','session-ended','role-changed']){
 test('OT | retiro por '+event,async()=>{
  const {ot,api,listeners,events}=fixture();
  const old=await api.open(ot);
  events['sisventas:'+event]?.();
  a.equal(listeners.size,0);
  a.equal(old.record,null);
  a.equal(api.state(ot).record,null);
 });
}
test('OT | época distinta sin evento no recicla registro ni escucha',async()=>{
 const {r,ot,api,reads,listeners}=fixture();
 await api.open(ot);
 r._svOperacionesSesionEpoch=1;
 a.equal(api.state(ot).record,null);
 await api.open(ot);
 a.equal(reads.length,2);a.equal(listeners.size,1);
});
for(const change of [{conversionId:'cycle2'},{id:'V-2'},{pptoFbKey:'b'},{fbKey:'otra'}]){
 test('OT | la misma clave no permite otro vínculo '+JSON.stringify(change),async()=>{
  const {api,ot,sale,listeners}=fixture();
  await api.open(ot);
  [...listeners][0].next({val:()=>({...sale,...change})});
  a.equal(api.state(ot).record,null);
  a.equal(api.state(ot).status,'ambiguous');
 });
}
test('OT | cobertura nueva durante apertura espera respuesta vigente, no revive tras revocar',async()=>{
 const {api,r,ot,listeners,sale}=fixture();
 r.currentRole='administrativo';r.PERMISOS_ROLES.administrativo={indiceRevision:1};
 let n=0,release;
 r.SVCommercialOwnership={request:async()=>++n===1?{record:sale}:new Promise(done=>release=done)};
 await api.open(ot);
 const watch=[...listeners][0];
 watch.next({val:()=>({generation:'g',revision:2})});
 const pending=api.open(ot);
 a.equal(api.state(ot).record,null);
 watch.error({status:403});release({record:sale});
 await pending;
 a.equal(api.state(ot).record,null);
 a.equal(api.state(ot).status,'restricted');
 a.equal(n,2);
});
for(const annul of [{anulada:true},{estadoPago:' ANULADA '}]){
 test('OT | permite consulta histórica y bloquea destino anulado '+JSON.stringify(annul),async()=>{
  const {api,ot,sale}=fixture();
  Object.assign(sale,annul);
  await api.open(ot);
  const button={};
  const ctx=load({otActualId:'ot',otData:[ot],SVOTSaleOrigin:api,_otGuardandoDestinoAdicional:false,
   document:{getElementById:id=>id==='ot-btn-venta-original'?button:null},otEstaCerrada:()=>false,
   _buscarVentaCanonicaReclamo:()=>sale},['ventaEstaAnulada','otBuscarVentaOrigen','otActualizarAccionesDestinoAdicional']);
  a.equal(ctx.otBuscarVentaOrigen(ot).id,'V-1');
  ctx.otActualizarAccionesDestinoAdicional();
  a.equal(button.disabled,true);a.match(button.title,/anulada/i);
  api.reset();ctx.otActualizarAccionesDestinoAdicional();a.equal(button.disabled,true);
 });
}
test('OT | cambio de alcance del operador retira la proyección especial',async()=>{
 const {api,ot,r,listeners,sale}=fixture();
 r.currentRole='administrativo';r.PERMISOS_ROLES.administrativo={indiceRevision:1};
 let edit=true;
 r.tienePermiso=()=>edit;
 const paths=[];
 r.SVCommercialOwnership={request:async(_,path)=>{
  paths.push(path);return {record:sale,projection:'ot-material-origin-v1'};
 }};
 await api.open(ot);
 edit=false;
 a.equal(api.state(ot).record,null);
 a.equal(listeners.size,0);
 await api.ensure(ot);
 a.deepEqual(paths,['registro/ppto_a?para=materiales-ot&ot=ot','registro/ppto_a']);
});
test('OT | cambio de referencia por ensure descarta la respuesta diferida y la escucha anterior',async()=>{
 const {api,ot,r,listeners,sale}=fixture();
 let release;
 const read=r.fbGet;
 r.fbGet=()=>new Promise(resolve=>release=resolve);
 const old=api.ensure(ot);
 r.fbGet=read;
 await api.ensure({...ot,conversionId:'cycle2'});
 release({val:()=>sale});
 a.equal((await old).record,null);
 a.equal(listeners.size,1);
});
test('OT | la anulación actualiza el destino del carrito abierto y no elimina sus líneas',async()=>{
 const {api,ot,r,listeners,sale}=fixture();
 const button={},cart=[{pid:'p',qty:1}];
 const document={getElementById:id=>id==='ot-btn-venta-original'?button:id==='ot-selector-prod-modal'?{style:{display:'flex'}}:null};
 const c=load({otActualId:'ot',otData:[ot],SVOTSaleOrigin:api,_otGuardandoDestinoAdicional:false,
  document,otEstaCerrada:()=>false,_otCarritoAdicional:cart},['ventaEstaAnulada','otBuscarVentaOrigen','otActualizarAccionesDestinoAdicional']);
 r.document.getElementById=document.getElementById;r.otActualizarAccionesDestinoAdicional=c.otActualizarAccionesDestinoAdicional;
 await api.open(ot);a.equal(button.disabled,false);
 [...listeners][0].next({val:()=>({...sale,anulada:true})});
 a.equal(button.disabled,true);a.match(button.title,/anulada/i);a.equal(cart.length,1);
});
for(const change of [{conversionId:'cycle2'},{anulada:true},{estadoPago:'Anulada'}]){
 test('OT | cambio comercial antes de guardar frena al escritor '+JSON.stringify(change),async()=>{
  const {api,ot,sale}=fixture();ot.materiales=[];
  await api.open(ot);
  let writes=0;
  const c=load({SVOTSaleOrigin:api,otPuedeCorregirProductos:()=>true,fbDB:{},fbRef:(_,p)=>p,
   fbGet:async p=>({val:()=>p==='ot/ot'?ot:{...sale,...change}}),FB_PATHS:{ordenesTrabajo:'ot'},
   SVSaleWriter:{commit:()=>writes++},currentRole:'admin',currentUser:'Ensayo'},
   ['ventaEstaAnulada','otBuscarVentaOrigen','_svCargaOperacion_otGuardarCorreccionProductos']);
  await a.rejects(c._svCargaOperacion_otGuardarCorreccionProductos(ot,[],'Prueba'),/venta de origen (cambió|está anulada)/i);
  a.equal(writes,0);
 });
}
test('OT | la sesión cambia durante lectura administrativa y no se envía la corrección',async()=>{
 const {api,ot,r,sale}=fixture();
 ot.materiales=[];
 await api.open(ot);
 let writes=0;
 const c=load({SVOTSaleOrigin:api,otPuedeCorregirProductos:()=>true,fbDB:{},fbRef:(_,p)=>p,
  fbGet:async p=>{if(p!=='ot/ot')r._svOperacionesSesionEpoch=9;return {val:()=>p==='ot/ot'?ot:sale}},
  FB_PATHS:{ordenesTrabajo:'ot'},currentRole:'admin',currentUser:'Ensayo',SVSaleWriter:{commit:()=>writes++}},
  ['ventaEstaAnulada','otBuscarVentaOrigen','_svCargaOperacion_otGuardarCorreccionProductos']);
 await a.rejects(c._svCargaOperacion_otGuardarCorreccionProductos(ot,[],'Prueba'),/sesión o la OT cambió/);
 a.equal(writes,0);
});
