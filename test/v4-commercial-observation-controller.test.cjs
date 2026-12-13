'use strict';
const {test}=require('node:test');
const a=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {webcrypto}=require('node:crypto');
const Guard=require('../js/core/guarded-writes');
const Labor=require('../js/core/labor-writes');
const Edit=require('../js/core/v4/sale-observation-edit');
const Controller=require('../js/core/v4/commercial-observation-controller');
const {readActiveApp}=require('./helpers/active-app');
const source=process.env.SV_V4_APP ? fs.readFileSync(process.env.SV_V4_APP,'utf8') : readActiveApp().source;
const slice=(start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));
function fixture(domain){
 const key='doc',point='sisventas/'+domain+'/'+key;
 const baseline={fbKey:key,responsableUid:'u',observaciones:'Antes',obs:'Antes',creadorOriginalUid:'author',
  items:[{qty:1,punit:130}],comisionados:[{uid:'other'}],audit:[],estado:'revision'};
 const current=structuredClone(baseline);delete current.fbKey;
 const calls=[],legacy=[];
 const user={uid:'u'};
 const host={fbAuth:{currentUser:user},currentUserUid:'u',currentRole:'admin',fbDB:{},crypto:webcrypto,
  PERMISOS_ROLES:{admin:{indiceRevision:1}},tienePermiso:()=>true,
  SVV4SaleObservationEdit:Edit,SVV4CommercialObservationController:Controller,
  SVSaleWriter:{save(record){legacy.push(record);return record;}},
  SVGuardedWrites:{equal:Guard.equal,async save(writePath,before,patch,strict){
   a.equal(writePath,point);a.equal(strict,true);
   if(!Guard.equal({...current,fbKey:key},before)) throw Guard.conflict();
   calls.push(patch);
   return Object.assign(current,patch);
  }},
  SVCommercialOwnership:{captureWriteContext:()=>user,isWriteContext:c=>c===user,
   prepare:async(_,id,before)=>({baseline:before}),confirmWrite(){},refresh(){},cachedRecords:()=>null},
  SVCommercialDocument:{preserve:record=>record},
  async fetch(url,{body}){
   a.equal(url,'https://fixture.invalid/laboral/escritura');
   const command=JSON.parse(body);
   a.equal(command.expectedHashes[point],await host.SVLaborWrites.hash(current));
   calls.push(command.value);
   for(const [p,value] of Object.entries(command.value)){
    const parts=p.slice(point.length+1).split('/'),leaf=parts.pop();
    let target=current;
    for(const part of parts)target=target[part]??=(part==='audit'?[]:{});
    target[leaf]=value;
   }
   return Response.json({ok:true,committed:true});
  }};
 const forbid=()=>a.fail('Unexpected SDK mutation');
 host.SVLaborWrites=Labor.create(host);
 host.SVLaborWrites.install({endpoint:'https://fixture.invalid/laboral/escritura',headers:async()=>({}),sdk:{
  ref:(_db,p)=>p,get:async p=>{a.equal(p,point);return {val:()=>structuredClone(current)};},
  set:forbid,update:forbid,push:forbid,remove:forbid,runTransaction:forbid
 }});
 const box={window:host,FB_PATHS:{presupuestos:'sisventas/presupuestos'},_pptoDatosActualizados(){}};
 vm.createContext(box);
 vm.runInContext(slice('async function ventasPagosPersistirGuardarVenta','async function ventasPagosPersistirActualizarVenta')+
  slice('async function pptoPersistirGuardar','async function pptoPersistirActualizar'),box);
 return {box,baseline,current,calls,legacy,point};
}
test('sale form controller saves only the observation and its existing alias',async()=>{
 const f=fixture('ventas');
 const draft={...f.baseline,observaciones:'Nota',obs:'Nota',audit:[{accion:'Venta editada'}],ventaEditada:true};
 const result=await f.box.ventasPagosPersistirGuardarVenta(draft,f.baseline);
 a.equal(result.fbKey,'doc');
 a.deepEqual(f.calls,[{[f.point+'/observaciones']:'Nota',[f.point+'/obs']:'Nota',
  [f.point+'/audit']:[{accion:'Venta editada'}],[f.point+'/ventaEditada']:true}]);
 a.equal(f.current.audit[0].accion,'Venta editada');
 a.deepEqual(f.current.items,f.baseline.items);
 a.deepEqual(f.current.comisionados,f.baseline.comisionados);
 a.equal(f.current.creadorOriginalUid,'author');a.equal(f.legacy.length,0);
});
test('two controller instances cannot issue simultaneous edits for the same sale',async()=>{
 const f=fixture('ventas');
 const first=Controller.create(f.box.window),second=Controller.create(f.box.window);
 const record={...f.baseline,observaciones:'Nota',obs:'Nota'};
 const pending=first.trySale(record,f.baseline);
 await a.rejects(second.trySale(record,f.baseline),{code:'SV_V4_SALE_EDIT_PENDING'});
 await pending;
 a.equal(f.calls.length,1);
});
test('sale form sends economic and commission changes through its existing writer',async()=>{
 const f=fixture('ventas'), draft={...f.baseline,observaciones:'Nota',obs:'Nota',items:[{qty:1,punit:131}]};
 await f.box.ventasPagosPersistirGuardarVenta(draft,f.baseline);
 a.equal(f.calls.length,0);a.deepEqual(f.legacy,[draft]);
});
test('budget form distinction preserves approvals and uses its strict existing writer',async()=>{
 const f=fixture('presupuestos'), draft={...f.baseline,observaciones:'Nota',obs:'Nota'};
 await f.box.pptoPersistirGuardar(draft,f.baseline);
 a.equal(JSON.stringify(f.calls[0]),JSON.stringify({observaciones:'Nota',obs:'Nota'}));
 a.equal(f.current.estado,'revision');
 const g=fixture('presupuestos');
 await g.box.pptoPersistirGuardar({...draft,estado:'aprobado_int'},g.baseline);
 a.equal(g.calls[0].estado,'aprobado_int');
});
