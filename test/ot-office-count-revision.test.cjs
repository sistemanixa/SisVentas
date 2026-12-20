'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const source=fs.readFileSync(require.resolve('../js/modules/ot-office-count.js'),'utf8');
const row=(revision,general)=>revision===undefined?{general}:{general,_svReadRevision:revision};
async function run(initial,response,interleave,subscribe){
 const document=new EventTarget(),dialog=new EventTarget(),controls={},notes=[],renders=[];
 document.body={style:{},appendChild(){}};
 Object.assign(document,{getElementById:()=>null,createElement:()=>dialog});
 Object.assign(dialog,{style:{},showModal(){},close(){this.dispatchEvent(new Event('close'))},remove(){},
  querySelector:key=>controls[key]??={value:'',focus(){}}});
 const ot={fbKey:'job',materiales:[{productoKey:'sku',stockPendiente:true,adicionalOT:true,instalada:1}]};
 const inventory={sku:initial,other:row(8,33)},state={inventory},user={uid:'u'};
 const window={document,crypto,fbAuth:{currentUser:user},currentUserUid:'u',fbDB:{},otActualId:'job',otData:[ot],
  SisVentasCompras:{state},permisoModulo:()=>true,tienePermiso:()=>true,svCapturarContextoOperacion:()=>()=>true,
  fbRef:(_,p)=>p,fbGet:async p=>({val:()=>p.includes('inventario_operativo')?initial:ot}),
  SISVENTAS_FUNCTIONS:{cotizadorProveedor:'https://fixture.invalid'},SVServiceAuth:{headers:async()=>({})},
  notify:x=>notes.push(x),otCustodiaRenderMateriales:t=>renders.push(t.fbKey)};
 let calls=0;
 window.fetch=async(_,opts)=>({ok:true,json:async()=>{
  calls++;interleave?.(state,window);
  return {ok:true,committed:true,operationId:JSON.parse(opts.body).id,ot:{confirmed:true},inventory:response};
 }});
 vm.runInNewContext(source,{window,document,TextEncoder,AbortSignal});
 const feed=subscribe?.(window,document,initial);
 await window.SVOTOfficeCount.open(0);
 controls['#oc-physical'].value='4';controls['#oc-reason'].value='Conteo ficticio';
 await controls['[data-save]'].onclick();
 a.equal(calls,1);a.deepEqual(state.inventory.other,row(8,33));
 return {state,notes,ot,renders,feed};
}
test('respuesta OT 7 tras recepción 8 conserva el resumen nuevo y confirma la OT',async()=>{
 const newer=row(8,6);
 const {state,ot,notes,renders}=await run(row(6,3),row(7,4),s=>{s.inventory={...s.inventory,sku:newer}});
 a.equal(state.inventory.sku,newer);a.equal(ot.confirmed,true);a.equal(notes.length,1);a.deepEqual(renders,['job']);
});
test('actualiza respuesta nueva y conserva compatibilidad sin revisiones',async()=>{
 for(const [before,next] of [[row(6,3),row(7,4)],[row(undefined,3),row(undefined,4)],[row(undefined,3),row(1,4)]]){
  const {state}=await run(before,next);a.equal(state.inventory.sku,next);
 }
});
test('no degrada revisión, no pisa igual ni reemplaza una lectura histórica intermedia',async()=>{
 for(const [before,next,live] of [[row(6,2),row(undefined,4),row(8,6)],[row(6,2),row(7,4),row(7,6)],[row(undefined,2),row(undefined,4),row(undefined,6)]]){
  const {state}=await run(before,next,s=>{s.inventory.sku=live});a.equal(state.inventory.sku,live);
 }
});
test('sesión sustituta del mismo UID descarta respuesta',async()=>{
 const {state,ot,notes,renders}=await run(row(6,3),row(7,4),(_,w)=>{w.fbAuth.currentUser={uid:'u'}});
 a.deepEqual(state.inventory.sku,row(6,3));a.equal(ot.confirmed,undefined);a.deepEqual(notes,[]);a.deepEqual(renders,[]);
});
test('cambio de base invalida el contexto aunque persista el usuario',async()=>{
 const {state,ot,notes}=await run(row(6,3),row(7,4),(_,w)=>{w.fbDB={}});
 a.deepEqual(state.inventory.sku,row(6,3));a.equal(ot.confirmed,undefined);a.deepEqual(notes,[]);
});
test('respeta retirada de SKU, reemplazo de estado y actualización histórica in situ',async()=>{
 for(const change of [
  s=>{delete s.inventory.sku},
  (s,w)=>{w.SisVentasCompras.state={inventory:{}}},
  s=>{s.inventory.sku.general=9}
 ]){
  const next=row(undefined,4);
  const {state,ot}=await run(row(undefined,3),next,change);a.notEqual(state.inventory.sku,next);a.equal(ot.confirmed,true);
 }
});
test('reinicio de la suscripción conserva su nueva base, sin perder confirmación de OT',async()=>{
 const {state,ot}=await run(row(6,3),row(7,4),s=>{s.epoch=2;s.inventory={...s.inventory,sku:row(1,9)}});
 a.deepEqual(state.inventory.sku,row(1,9));a.equal(ot.confirmed,true);
});

function purchases(window,document,initial){
 const feeds=[];
 Object.assign(document,{querySelectorAll:()=>[],querySelector:()=>null});
 Object.assign(window,{window,currentRole:'administrativo',console,AbortController,TextEncoder,URL,
  fbOnValue:(path,cb)=>{if(path.endsWith('/inventario_operativo'))feeds.push(cb);return ()=>{};}});
 vm.createContext(window);
 for(const name of ['core/operational-read-model','modules/purchase-orders']){
  vm.runInContext(fs.readFileSync(require.resolve('../js/'+name+'.js'),'utf8'),window,{filename:name});
 }
 const api=window.SisVentasCompras;api.start();
 const emit=(sku,other=1,cb=feeds.at(-1))=>cb({val:()=>({
  _svCoverage:{schema:1,ready:true,baselineCount:2,sourceHash:'a'.repeat(64)},
  ...(sku?{sku}:{}),other:row(other,other)
 })});
 emit(initial);
 return {api,state:api.state,emit,feeds,window,document};
}
const ack={...row(7,4),_svReadOperation:'ot7'};
test('resumen 6 tras OT 7 conserva sólo el SKU confirmado y acepta la siguiente recepción',async()=>{
 const {feed:{state,emit}}=await run(row(5,2),ack,null,purchases);
 emit(row(6,6),2);a.equal(state.inventory.sku.general,4);a.equal(state.inventory.other.general,2);
 emit(ack,3);a.equal(state.inventory.sku._svSummary,true);
 emit(row(8,9),4);a.equal(state.loaded.inventario_operativo,true);a.equal(state.inventory.sku.general,9);a.equal(state.inventory.other.general,4);
});
test('misma revisión contradictoria o ausencia no acreditan saldo',async()=>{
 for(const bad of [null,{...ack,general:99},{...ack,_svReadOperation:'another'}]){
  const {feed:{state,emit}}=await run(row(5,2),ack,null,purchases);
  emit(bad,2);a.equal(state.loaded.inventario_operativo,false);a.match(state.errors.inventario_operativo,/conteo/);a.equal(state.inventory.sku.invalid,true);a.equal(state.inventory.sku.general,undefined);
  a.equal(state.inventory.other.general,2);
  emit(row(6,6),3);a.equal(state.inventory.sku.invalid,true);
  emit(row(8,9),4);a.equal(state.inventory.sku.general,9);
 }
});
test('retry y reinicio separan suscripciones y descartan callbacks anteriores',async()=>{
 const {feed:{api,state,emit,feeds}}=await run(row(5,2),ack,null,purchases);
 const prev=feeds[0];api.retry();emit(row(1,8));emit(row(9,99),2,prev);a.equal(state.inventory.sku.general,8);
 api.reset();api.start();emit(row(1,3));a.equal(state.inventory.sku.general,3);
});
test('salida o cambio de base con acuse pendiente nunca traslada la marca',async()=>{
 for(const mode of ['exit','database','reset']){
  const {feed:{window,document,api,state,emit,feeds}}=await run(row(5,2),ack,null,purchases);
  const old=feeds[0];
  if(mode==='exit')document.dispatchEvent(new Event('sisventas:session-ended'));
  if(mode==='reset')api.reset();
  if(mode==='database')window.fbDB={};
  api.start();a.equal(feeds.length,2);emit(row(1,11));emit(row(6,99),2,old);
  a.equal(state.inventory.sku.general,11);a.equal(state.inventory.sku._svReadRevision,1);
 }
});
