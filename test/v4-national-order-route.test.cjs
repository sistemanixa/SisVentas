'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const source=require('node:fs').readFileSync(require.resolve('../js/modules/purchase-orders.js'),'utf8');
function get(name){
 const i=source.search(new RegExp('^  (?:async )?function '+name+'\\(','m'));
 assert.ok(i>=0,name);
 return source.slice(i,source.indexOf('\n  }',i)+4);
}
function fixture(){
 const row={proveedorKey:'a',proveedores:[{proveedorKey:'a',exterior:false}]};
 const list={fbKey:'l',estado:'preparacion',origen:'venta',ventaFbKey:'s',items:[row]};
 const state={detailEpoch:0,lists:[list]},calls=[],modal={style:{}};
 const c={state,PATH_LISTS:'lists',window:{currentRole:'admin',fbAuth:{currentUser:{uid:'u'}},fbDB:{},currentUserUid:'u',
   permisoModulo:()=>true,ocAbrirSimuladorParaguay:()=>calls.push('exterior'),
   svConfirm:async()=>true,notify:m=>assert.match(m,/^Compra confirmada/)},document:{getElementById:()=>modal},
   detail:async()=>list,renderMaterialListBody:()=>calls.push('materiales'),ensureModal:()=>modal,
   setTimeout(){},renderBalanceCompra(){},applyCommercialPending(){},esc:String,saveCurrentList:async()=>{state.detailEpoch++;calls.push('save')},
   commercialRun:async kind=>calls.push(kind),commercialBusy:(_k,_s,task)=>task()};
 vm.runInNewContext(['openMaterialList','captureReadContext','sameReadContext','generateOrdersFromList','confirmPlannedPurchase'].map(get).join('\n'),c);
 return {list,c,calls,row,state,modal};
}
for(const mode of ['local','exterior','mixta','desconocido','simulador','repetido']){
 test('Materiales de venta · '+mode,async()=>{
  const {list,c,calls,row}=fixture();
  if(mode==='exterior')row.proveedores[0].exterior=true;
  if(mode==='mixta')list.items.push({proveedorKey:'b',proveedores:[{proveedorKey:'b',exterior:true}]});
  if(mode==='desconocido')delete row.proveedores[0].exterior;
  if(mode==='simulador')list.simuladorParaguay={};
  if(mode==='repetido')row.proveedores.push({...row.proveedores[0]});
  await c.openMaterialList(list);
  assert.deepEqual(calls,[mode==='local'?'materiales':'exterior']);
 });
}
for(const mode of ['confirmar','cancelar','permiso','base','lista','cerrar','después de guardar']){
 test('Orden local con doble clic · '+mode,async()=>{
  const {list,c,calls,state,modal}=fixture();
  await c.openMaterialList(list);
  let resolve;
  c.window.svConfirm=()=>new Promise(r=>{resolve=r});
  const first=c.generateOrdersFromList();
  await c.generateOrdersFromList();
  if(mode==='permiso')c.window.permisoModulo=()=>false;
  if(mode==='base')c.window.fbDB={};
  if(mode==='lista')state.activeList={...list};
  if(mode==='cerrar')modal.style.display='none';
  if(mode==='después de guardar')c.saveCurrentList=async()=>{calls.push('save');state.materialVisit={}};
  resolve(mode!=='cancelar');
  await first;
  assert.deepEqual(calls,['materiales',...mode==='confirmar'?['save','confirm','materiales']:mode==='después de guardar'?['save']:[]]);
  assert.equal(state.preparingConfirmation,false);
 });
}
