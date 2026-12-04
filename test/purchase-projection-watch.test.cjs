'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../js/modules/purchase-orders.js'),'utf8'),start=source.indexOf('  function watchMaterialProjection('),end=source.indexOf('\n  window.ocAbrirSimuladorParaguay',start);
function fixture(marker='operation-fixture'){
 const list={purchaseOperationId:marker},state={activeList:list},events=[],reads=[];let next,fail,stops=0;
 const window={currentUserUid:'u',currentRole:'admin',fbAuth:{currentUser:{uid:'u'}},fbDB:{},permisoModulo:()=>true,fbRef:(db,p)=>p,fbOnValue:(p,callback,error)=>{reads.push(p);next=callback;fail=error;return ()=>{stops++;};}};
 const watch=vm.runInNewContext('('+source.slice(start,end).trim()+')',{window,state}),stop=watch(list,e=>events.push({...e}));
 return {window,state,list,events,reads,stop,next:v=>next({val:()=>v}),fail:()=>fail(),stops:()=>stops};
}
test('joint pending subscribes to one point and re-enables without polling or writes',()=>{const f=fixture();assert.deepEqual(f.reads,['sv_purchase_pending/operation-fixture']);f.next(true);f.next(null);assert.deepEqual(f.events,[{pending:true,error:false},{pending:false,error:false}]);f.stop();f.stop();assert.equal(f.stops(),1);f.next(true);assert.equal(f.events.length,2);});
test('legacy joints create no pending reads and invalid markers stay blocked',()=>{const f=fixture('');assert.deepEqual(f.reads,[]);assert.deepEqual(f.events,[{pending:false,error:false}]);const bad=fixture('../invalid');assert.deepEqual(bad.reads,[]);assert.deepEqual(bad.events,[{pending:true,error:true}]);});
test('pending read failure blocks actions and a later authorized event can recover',()=>{const f=fixture();f.fail();f.next(null);assert.deepEqual(f.events,[{pending:true,error:true},{pending:false,error:false}]);});
test('retired list, actor and permission cannot receive a late pending result',()=>{for(const mutate of [f=>f.state.activeList={},f=>f.window.fbAuth.currentUser={uid:'u'},f=>f.window.currentRole='vendedor',f=>f.window._impersonacionOriginal={},f=>f.window.permisoModulo=()=>false]){const f=fixture();mutate(f);f.next(null);f.fail();assert.equal(f.events.length,0);assert.equal(f.stops(),1);}});
