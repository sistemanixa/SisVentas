'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const M=require('../js/core/operational-read-model'),W=require('../js/core/operational-writes');
const path='sisventas/inventario_operativo/p',mirror=M.index+'/inventario_operativo/p';
function fixture(mode){
 const app={options:{databaseURL:'https://demo.invalid'}},user={uid:'u'};
 const root={fbApp:app,fbDB:{app},fbAuth:{app,currentUser:user},currentRole:'admin',currentUserUid:'u',isAuthenticated:true,
  document:{addEventListener(){},removeEventListener(){}},svCapturarContextoOperacion:()=>()=>user===root.fbAuth.currentUser,
  PERMISOS_ROLES:{admin:{indiceRevision:1}},permisoModulo:m=>['ordenes','productos'].includes(m),
  SVGuardedWrites:require('../js/core/guarded-writes'),SVV4Session:require('../js/core/v4/session'),
  SVInventoryCountModel:require('../js/core/inventory-count-model.v1')};
 const row={general:5,enCompra:2,stockFlowRevision:4,_svReadRevision:7,_svReadOperation:'prev',costoReferenciaStock:{unit:1.25},
  ajustesConteo:{prior:{fecha:1}},stockTransition:{operationId:'otprev'}};
 const data={[path]:row,[mirror]:M.summary('inventario_operativo',row)},writes=[],api=W.create(root,M);
 api.install({sdk:{ref:(_,p)=>p||'',get:async p=>{
   const value=structuredClone(data[p]);
   if(mode==='logout')root.currentUserUid='otro';
   return {val:()=>value};
  },update:async(p,patch)=>{
   writes.push(patch);
   if(mode==='conflict'){
    for(const x of Object.values(data)){x.stockFlowRevision++;x.general--;x._svReadRevision++;}
    throw Error('Rechazado');
   }
   for(const [key,v] of Object.entries(patch)){
    const base=key.startsWith(mirror+'/')?mirror:path;
    const [field,id]=key.slice(base.length+1).split('/');
    if(id)data[base][field][id]=v;else data[base][field]=v;
   }
   if(mode==='lost')throw Error('Sin respuesta');
  }}});
 const cmd={id:'recount1',ts:123,uid:'u',user:'Ficticio',reason:'Recuento de oficina',count:7.25,expectedRevision:4,expectedGeneral:5,expectedReadRevision:7,expectedReadOperation:'prev'};
 return {save:()=>api.recount('p',cmd),data,writes,root,cmd};
}
for(const mode of ['confirmed','lost'])test('Recuento por campos, acuse '+mode+' y repetición sin otra escritura',async()=>{
 const f=fixture(mode);
 for(let i=0;i<2;i++){
  const r=await f.save();
  a.equal(r.committed,true);a.equal(r.value.general,7.25);
  a.equal(r.value.ajustesConteo,undefined);a.equal(r.value._svSummary,true);
 }
 a.equal(f.writes.length,1);
 const fields=['general','stockFlowRevision','_svReadRevision','_svReadOperation'];
 a.deepEqual(Object.keys(f.writes[0]).sort(),[path+'/actualizadoEn',path+'/ajustesConteo/recount1',...[path,mirror].flatMap(p=>fields.map(k=>p+'/'+k))].sort());
 a.deepEqual(f.data[mirror],M.summary('inventario_operativo',f.data[path]));
 a.equal(f.data[path]._svReadRevision,8);a.equal(f.data[path].stockFlowRevision,5);
 a.equal(f.data[path].stockTransition.operationId,'otprev');a.equal(f.data[path].ajustesConteo.prior.fecha,1);
 a.equal(f.data[path].enCompra,2);a.equal(f.data[path].costoReferenciaStock.unit,1.25);
 f.cmd.count=8;await a.rejects(f.save());a.equal(f.writes.length,1);
});
for(const mode of ['logout','denied','stale','mirror','precision','whole'])test('Sin escritura ante '+mode,async()=>{
 const f=fixture(mode);
 if(mode==='denied')f.root.permisoModulo=m=>m==='ordenes';
 if(mode==='stale')f.cmd.expectedReadRevision--;
 if(mode==='mirror')f.data[mirror].general++;
 if(mode==='precision')f.cmd.count=7.251;
 if(mode==='whole')f.cmd.unitCount=true;
 await a.rejects(f.save());a.equal(f.writes.length,0);
});
test('El rechazo concurrente no reenvía el recuento sobre el saldo de otra OT',async()=>{
 const f=fixture('conflict');await a.rejects(f.save(),{code:'SV_OPERATIONAL_CONFLICT'});
 a.equal(f.data[path].general,4);a.equal(f.writes.length,1);
});
