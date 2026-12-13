'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {webcrypto}=require('node:crypto');
const Edit=require('../js/core/v4/sale-observation-edit');
const Labor=require('../js/core/labor-writes');
const Guard=require('../js/core/guarded-writes');
const path='sisventas/ventas/v1';
const base={fbKey:'v1',responsableUid:'actor',creadorOriginalUid:'original',ts:25,
 observaciones:'Antes',items:[{qty:2,punit:129,costoUnitarioCompra:27}],total:258,pagos:[{monto:100}],
 comisionGenerada:true,comisionados:[{uid:'original'}],otId:'ot'};
function fixture(){
 const current=structuredClone(base);delete current.fbKey;
 const calls=[];let reads=0;
 const user={uid:'actor'};
 const root={currentRole:'administrativo',currentUserUid:'actor',fbAuth:{currentUser:user},fbDB:{},crypto:webcrypto,
  PERMISOS_ROLES:{administrativo:{indiceRevision:1}},tienePermiso:()=>true,
  SVGuardedWrites:Guard,SVCommercialOwnership:{captureWriteContext:()=>user,isWriteContext:actor=>root.fbAuth.currentUser===actor},
  async fetch(url,{body}){
   assert.equal(url,'https://fixture.invalid/laboral/escritura');
   const command=JSON.parse(body);calls.push(command);
   assert.deepEqual(Object.keys(command.expectedHashes),[path]);
   assert.equal(command.expectedHashes[path],await root.SVLaborWrites.hash(current));
   assert.deepEqual(Object.keys(command.value),[path+'/observaciones']);
   current.observaciones=command.value[path+'/observaciones'];
   return Response.json({ok:true,committed:true});
  }};
 const forbidden=()=>assert.fail('No generic Firebase writes');
 root.SVLaborWrites=Labor.create(root);
 root.SVLaborWrites.install({endpoint:'https://fixture.invalid/laboral/escritura',headers:async()=>({}),
  sdk:{ref:(_db,key)=>key,get:async key=>{assert.equal(key,path);reads++;return {val:()=>structuredClone(current)};},
   set:forbidden,update:forbidden,push:forbidden,remove:forbidden,runTransaction:forbidden}});
 return {root,api:Edit.create(root),current,calls,reads:()=>reads};
}
test('real coordinated writer sends only the observation and the original hash',async()=>{
 const f=fixture();
 assert.deepEqual(await f.api.save({key:'v1',baseline:base,observation:'  Revisado  '}),{status:'committed'});
 assert.equal(f.reads(),1);assert.equal(f.calls.length,1);
 assert.deepEqual(f.current,{...Object.fromEntries(Object.entries(base).filter(([key])=>key!=='fbKey')),observaciones:'Revisado'});
});
test('changed original blocks the protected request and preserves the newer price or commission',async()=>{
 const f=fixture();f.current.items[0].punit=130;f.current.comisionGenerada=false;
 await assert.rejects(f.api.save({key:'v1',baseline:base,observation:'Revisado'}),{code:'SV_V4_SALE_EDIT_CONFLICT'});
 assert.equal(f.calls.length,0);assert.equal(f.current.items[0].punit,130);assert.equal(f.current.comisionGenerada,false);
});
test('summary, permission denial and no change never read or write',async()=>{
 const f=fixture();
 await assert.rejects(f.api.save({key:'v1',baseline:{...base,_svPagedSummary:true},observation:'Revisado'}),{code:'SV_V4_SALE_EDIT_CONFLICT'});
 assert.deepEqual(await f.api.save({key:'v1',baseline:base,observation:'Antes'}),{status:'unchanged'});
 f.root.tienePermiso=()=>false;
 await assert.rejects(f.api.save({key:'v1',baseline:base,observation:'Revisado'}),{code:'SV_V4_SALE_EDIT_DENIED'});
 assert.equal(f.calls.length,0);assert.equal(f.reads(),0);
});
