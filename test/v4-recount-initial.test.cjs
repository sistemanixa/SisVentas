'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const M=require('../js/core/operational-read-model'),W=require('../js/core/operational-writes');
const src='sisventas/inventario_operativo/p',sum=M.index+'/inventario_operativo/p',prod='sisventas/productos/p';
function fixture(mode){
 const app={options:{databaseURL:'https://demo.invalid'}},user={uid:'uid'};
 const root={fbApp:app,fbDB:{app},fbAuth:{app,currentUser:user},currentRole:'admin',currentUserUid:'uid',isAuthenticated:true,
  document:{addEventListener(){},removeEventListener(){}},svCapturarContextoOperacion:()=>()=>user===root.fbAuth.currentUser,
  PERMISOS_ROLES:{admin:{indiceRevision:1}},permisoModulo:m=>['ordenes','productos'].includes(m),
  SVGuardedWrites:require('../js/core/guarded-writes'),SVV4Session:require('../js/core/v4/session'),
  SVInventoryCountModel:require('../js/core/inventory-count-model.v1')};
 const db={[src]:null,[sum]:null,[prod]:{unidad:'Unidad',codigo:'P'}},writes=[],api=W.create(root,M);
 api.install({sdk:{ref:(_,p)=>p||'',get:async p=>{
  if(mode==='unread'&&p===sum)throw Error('sin lectura');
  if(mode==='logout'&&p===prod)root.currentUserUid='otro';
  return {val:()=>structuredClone(db[p])};
 },update:async(p,patch)=>{
  a.equal(p,'');writes.push(patch);
  if(mode==='race'){
   for(const k of [src,sum])db[k]={general:3,stockFlowRevision:1,_svReadRevision:1,_svReadOperation:'otra'};
   throw Error('conflict');
  }
  if(mode==='unconfirmed')throw Error('sin respuesta');
  for(const [k,v] of Object.entries(patch)){
   const base=k.startsWith(src+'/')?src:sum,parts=k.slice(base.length+1).split('/'),field=parts.pop();
   parts.reduce((o,k)=>o[k]??={},db[base]??={})[field]=v;
  }
  if(mode==='lost')throw Error('sin respuesta');
 }}});
 const cmd={id:'alta1',ts:123,uid:'uid',user:'Ficticio',reason:'Recuento de oficina',count:7,expectedRevision:null,
  expectedGeneral:0,expectedReadRevision:null,expectedReadOperation:null};
 return {save:()=>api.recount('p',cmd),db,writes,root,cmd};
}
for(const mode of ['normal','lost','metros'])test('alta y reintento '+mode,async()=>{
 const f=fixture(mode);
 if(mode==='metros'){f.db[prod].unidad='Metro';f.cmd.count=3.29;}
 const fields={general:f.cmd.count,stockFlowRevision:1,_svReadRevision:1,_svReadOperation:f.cmd.id};
 for(let i=0;i<2;i++)a.deepEqual((await f.save()).value,{...fields,_svSummary:true});
 a.equal(f.writes.length,1);a.equal(Object.keys(f.writes[0]).length,10);
 a.deepEqual(f.db[sum],fields);
 a.deepEqual(f.db[src],{...fields,actualizadoEn:123,ajustesConteo:{alta1:{tipo:'conteo_oficina',cantidadAnterior:0,
  cantidadContada:f.cmd.count,diferencia:f.cmd.count,motivo:f.cmd.reason,usuarioUid:'uid',usuario:'Ficticio',fecha:123}}});
});
for(const [mode,change] of Object.entries({
 unread:()=>{},logout:()=>{},partial:f=>f.db[src]={general:0},mirror:f=>f.db[sum]={general:0},
 undefined:f=>f.db[src]=undefined,missing:f=>f.db[prod]=null,service:f=>f.db[prod].service=true,
 labor:f=>f.db[prod].esManoDeObra=true,noUnit:f=>delete f.db[prod].unidad,
 fraction:f=>f.cmd.count=1.1,zero:f=>f.cmd.count=0,negative:f=>f.cmd.count=-1,
 stale:f=>f.cmd.expectedGeneral=1,revision:f=>delete f.cmd.expectedRevision,
 read:f=>delete f.cmd.expectedReadRevision,operation:f=>delete f.cmd.expectedReadOperation,
 existing:f=>{for(const k of [src,sum])f.db[k]={general:0,stockFlowRevision:0,_svReadRevision:1,_svReadOperation:'otra'};},
 role:f=>f.root.currentRole='tecnico',permissions:f=>f.root.permisoModulo=k=>k==='ordenes'
}))test('alta sin escritura ante '+mode,async()=>{
 const f=fixture(mode);change(f);await a.rejects(f.save());a.equal(f.writes.length,0);
});
for(const mode of ['race','unconfirmed'])test('alta sin reenvío '+mode,async()=>{
 const f=fixture(mode);await a.rejects(f.save(),mode==='race'?{code:'SV_OPERATIONAL_CONFLICT'}:/sin respuesta/);
 a.equal(f.writes.length,1);a.equal(f.db[src]?.general,mode==='race'?3:undefined);
});
