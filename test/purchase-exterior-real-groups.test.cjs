'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {createDocument}=require('./helpers/exterior-tabs-dom.cjs');

const sourceRoot=process.env.SV_PURCHASE_SOURCE_ROOT||path.resolve(__dirname,'..');
const modelRoot=process.env.SV_PURCHASE_MODEL_ROOT||sourceRoot;
const Operational=require(path.join(modelRoot,'js/core/operational-read-model.js'));
const source=fs.readFileSync(path.join(sourceRoot,'js/modules/purchase-orders.js'),'utf8');
function section(start,end){
 const a=source.indexOf(start),b=source.indexOf(end,a+start.length);
 assert.ok(a>=0&&b>a,'missing real purchase section '+start);
 return source.slice(a,b);
}
function text(value){
 return String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
}
function fixture(){
 const document=createDocument(),page=document.createElement('section'),target=document.createElement('div');
 page.id='page-balancecompra';page.className='page active';target.id='balance-compra-content';
 document.body.appendChild(page);page.appendChild(target);
 const sim={version:6,complete:false,chosen:'remote',parameters:{usd:1000},rows:[
  {productKey:'fixture_product',method:'exterior',qty:1,providerKey:'fixture_provider',provider:'Proveedor ficticio',agreed:24}
 ]};
 const imported={productoKey:'fixture_product',origenCompra:'Paraguay',costoUnitarioCompra:320,qty:1};
 const sales={
  local:{cliente:'Venta local ficticia',items:[imported]},
  ppto_only:{cliente:'Venta de presupuesto ficticio',presupuestoFbKey:'fixture_quote',items:[]}
 };
 const known=(fbKey, fields)=>({fbKey,nombreLista:'Ficha '+fbKey,origen:'venta',estado:'preparacion',ts:1770000000000,items:[],...fields});
 const lists=[
  known('active',{ventaFbKey:'fixture_active',simuladorParaguay:sim}),
  known('completed',{ventaFbKey:'fixture_completed',estado:'cerrada',exteriorCloseOperationId:'fixture_close'}),
  known('local_active',{ventaFbKey:'local',items:[{origenVentaItem:imported}]}),
  known('local_finished',{ventaFbKey:'local',estado:'recibida',compraConfirmacion:{estado:'completa'},ordenesIds:['local_order']}),
  known('local_quote',{ventaFbKey:'ppto_only'}),
  known('local_snapshot',{items:[{origenVentaItem:imported}]}),
  known('discarded_empty',{ventaFbKey:'fixture_discard_1'}),
  known('discarded_saved',{ventaFbKey:'fixture_discard_2',simuladorParaguay:sim}),
  known('cancelled',{estado:'cancelada',exteriorCanceladoEn:1770000000000,simuladorParaguay:sim}),
  known('voided',{estado:'anulada',simuladorParaguay:sim})
 ];
 const contexts=new Map([['discarded_empty','discarded'],['discarded_saved','discarded']]);
 const ctx={window:{permisoModulo:()=>true,buscarPptoPorRef:()=>({items:[imported]})},document,state:{lists},
  exteriorTab:'current',readStatus:()=>'',purchasePageVisible:id=>id==='balancecompra',
  ensureExteriorTabs(){},stopExteriorDraftStatuses(){},stopExteriorDraftCards(){},suspendExteriorRequests(){},watchExteriorDraftStatuses(){},watchExteriorDraftCards(){},exteriorStatusNotice(){},
  exteriorDraftStatus:list=>contexts.get(list.fbKey)??null,exteriorDraftView:()=>null,exteriorCardSimulator:()=>null,exteriorCardSimulators:new Map(),
  exteriorDraftStatusViews:new Map(),captureReadContext:()=>({user:'fixture'}),sameReadContext:()=>true,saleRef:key=>sales[key]??null,fmtDate:String,esc:text,attr:text,money:n=>String(n),materialListLocked:()=>true,
  products:[],productList:()=>[],balancePendingCosts:()=>'',wirePurchaseSavingsInfo(){}};
 vm.createContext(ctx);
 vm.runInContext(section('  function balanceFinalizado(','  function balancePendingCosts('),ctx);
 vm.runInContext(section('  function balanceIndicadores(','  function balanceTieneCompraExterior('),ctx);
 vm.runInContext(section('  function balanceTieneCompraExterior(','  function jointEligible('),ctx);
 return {ctx,document,target,lists,contexts};
}
const keys=group=>group.querySelectorAll('[data-exterior-draft-key]').map(card=>card.dataset.exteriorDraftKey).sort();
function findSection(target,key){
 return target.querySelectorAll('[data-bc-fold]').find(group=>
  group.querySelector('[data-exterior-draft-key="'+key+'"]'));
}

test('compras exteriores reales se renderizan como 1 activa y 1 completada, descartes quedan aparte',()=>{
 const f=fixture(),before=structuredClone(f.lists);f.ctx.renderBalanceCompra();
 const active=findSection(f.target,'active'),completed=findSection(f.target,'completed'),history=findSection(f.target,'discarded_empty');
 assert.ok(active&&completed&&history,'deben existir los grupos de compra activa, finalizada e historial');
 assert.ok(history!==completed&&history!==active,'los descartes y cancelaciones no se cuentan como compras');
 assert.deepEqual(keys(active),['active']);
 assert.deepEqual(keys(completed),['completed']);
 assert.deepEqual(keys(history),['cancelled','discarded_empty','discarded_saved','voided']);
 assert.match(active.querySelector('.bc-section-title').textContent,/en curso.*\b1\b/i);
 assert.match(completed.querySelector('.bc-section-title').textContent,/finalizad|completad/i);
 assert.match(completed.querySelector('.bc-section-title').textContent,/\b1\b/);
 assert.notEqual(history.open,true,'el historial queda colapsado inicialmente');
 const expected=['active','cancelled','completed','discarded_empty','discarded_saved','voided'];
 assert.deepEqual(keys(f.target),expected);
 assert.deepEqual(f.lists,before,'clasificar/renderizar no modifica originales');
});

test('el clasificador real ignora sólo origen de venta, presupuesto o material y mantiene bloqueo de descartada',()=>{
 const f=fixture();
 assert.equal(typeof f.ctx.balancePurchaseBucket,'function');
 const byKey=Object.fromEntries(f.lists.map(list=>[list.fbKey,list]));
 for(const key of ['local_active','local_finished','local_quote','local_snapshot'])assert.equal(f.ctx.balancePurchaseBucket(byKey[key]),'excluded',key);
 assert.equal(f.ctx.balancePurchaseBucket(byKey.active),'active');
 assert.equal(f.ctx.balancePurchaseBucket(byKey.completed),'completed');
 for(const key of ['discarded_empty','discarded_saved','cancelled','voided'])assert.equal(f.ctx.balancePurchaseBucket(byKey[key]),'discarded',key);
 assert.equal(f.ctx.balanceFinalizado(byKey.discarded_empty),true,'no volver a habilitar operaciones para un descarte');
});

test('la lista de stock y la compra conjunta creadas por acciones siguen visibles al recargar desde sus resúmenes',()=>{
 const f=fixture();
 const common={estado:'preparacion',fecha:'2026-12-06',ts:1796500000000,usuario:'Operador ficticio',items:[],ordenesIds:[]};
 const stock={...common,origen:'stock_paraguay',numero:'ST-20261206',cliente:'Stock general',purchaseOperationId:'fixture_stock_op'};
 const joint={...common,origen:'conjunta',numero:'CJ_1796500000000_fixture',cliente:'2 ventas',purchaseOperationId:'fixture_joint_op',
  sources:[{listId:'left',ventaFbKey:'sale_left',ventaId:'V-LEFT'},{listId:'right',ventaFbKey:'sale_right',ventaId:'V-RIGHT'}],
  simuladorParaguay:{version:5,rows:[],extras:[],parameters:{revenue:0,baseline:0,retained:''},complete:false}};
 const summarize=(fbKey,raw)=>({fbKey,...Operational.summary('listas_materiales',raw)});
 const summarizedStock=summarize('ST_fixture_stock_op',stock),summarizedJoint=summarize(joint.numero,joint);
 for(const summary of [summarizedStock,summarizedJoint]){
  assert.equal(Object.hasOwn(summary,'purchaseOperationId'),false);
  assert.equal(f.ctx.balancePurchaseBucket(summary),'active');
 }
 assert.equal(f.ctx.balancePurchaseBucket(summarize('legacy_stock',{...stock,ventaFbKey:'sale_local'})),'excluded');
 assert.equal(f.ctx.balancePurchaseBucket(summarize('legacy_joint',{...joint,sources:[joint.sources[0],joint.sources[0]]})),'excluded');
});

test('un borrador guardado sobre una lista cerrada por otro circuito necesita revisión y nunca cuenta como completada',()=>{
 const f=fixture();
 const list={fbKey:'draft_over_local_close',nombreLista:'Borrador sobre cierre local',origen:'venta',estado:'recibida',ventaFbKey:'local',
  compraConfirmacion:{estado:'completa'},ordenesIds:['orden_local'],items:[]};
 f.contexts.set(list.fbKey,'draft');
 assert.equal(f.ctx.balanceFinalizado(list),true,'el cierre genérico sigue bloqueando edición');
 assert.equal(f.ctx.balancePurchaseBucket(list),'active','un borrador exterior no prueba cierre exterior');
 assert.equal(f.ctx.balancePurchaseBucket({...list,exteriorCloseOperationId:'fixture_exterior_close'}),'completed');
 f.contexts.set(list.fbKey,'committed');
 assert.equal(f.ctx.balancePurchaseBucket(list),'completed','el acuse exterior explícito acredita el cierre');
 f.contexts.set(list.fbKey,'draft');
 f.ctx.state.lists=[list,...f.lists];
 f.ctx.renderBalanceCompra();
 const completed=findSection(f.target,'completed');
 assert.deepEqual(keys(completed),['completed']);
 assert.equal(findSection(f.target,list.fbKey),findSection(f.target,'active'));
 const card=f.target.querySelector('[data-exterior-draft-key="draft_over_local_close"]');
 assert.match(card.querySelector('.bc-prepare-action').textContent,/revisar preparación/i);
 assert.equal(card.querySelector('[aria-label="Eliminar preparación"]'),null);
});
