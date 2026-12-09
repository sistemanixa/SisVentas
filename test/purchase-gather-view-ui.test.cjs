'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const vm=require('node:vm');
const view=require('../cotizador/purchase-gather-draft-view').view;
function block(file,start,end){
  const source=readFileSync(join(__dirname,'../js/modules',file),'utf8');
  const i=source.indexOf(start),j=source.indexOf(end,i);
  assert.ok(i>=0&&j>i);return source.slice(i,j);
}
test('abre una ampliación de sólo lectura y pasa revisiones exactas al guardado explícito',async()=>{
  const prior={version:6,rows:[{key:'old',agreed:14}],extras:[],parameters:{usd:1000}};
  const simulator={...prior,extras:[{key:'budget-row',destination:'stock',agreed:8}]};
  const list={_svReadRevision:7,gatherAdditions:[{baseDraftRevision:3,revision:7,operationId:'op1',simulator}]};
  const draftCapture={revision:3,draft:{schema:1,flow:'exterior-direct',status:'draft',revision:3,sourceReadRevision:6,simulator:prior}};
  const writes=[];
  const context={list,draftCapture,window:{SVPurchaseGatherDraftView:{view},notify:assert.fail},structuredClone,
    async runExteriorDirect(...args){writes.push(args);},exteriorDraftView:()=>({draft:{simulator}})};
  const state=vm.runInNewContext('(()=>{'+block('purchase-orders.js','    var gatheredView;','    var reviewDraftRevision=')+
    '\nreturn {gatheredView};})()',context);
  assert.equal(writes.length,0);
  assert.equal(state.gatheredView.simulator.rows[0].agreed,14);
  assert.equal(state.gatheredView.simulator.extras[0].destination,'stock');
  assert.equal(state.gatheredView.expectedDraftRevision,3);
  assert.equal(state.gatheredView.expectedSourceRevision,7);
  const save=vm.runInNewContext(block('purchase-orders.js','  async function saveExteriorPreparationDraft(','    return structuredClone(persisted);')+
    '\nreturn structuredClone(persisted);}\nsaveExteriorPreparationDraft',context);
  await save(list,simulator,state.gatheredView.expectedDraftRevision,state.gatheredView.expectedSourceRevision);
  assert.equal(writes.length,1);
  assert.equal(writes[0][0],'saveDraft');
  assert.deepEqual(writes[0].slice(3),[3,undefined,7]);
  assert.deepEqual(prior.extras,[]);
});
test('la confirmación se bloquea hasta el guardado explícito de la ampliación',async()=>{
  let renders=0,saves=0;
  const review={complete:true};
  const context={blocked:()=>false,busy:false,frozen:false,gatherPending:true,editState:()=>0,cleanState:0,status:'',
    render:()=>{renders++;return review;},ctx:{},current:()=>true,draftSnapshot:()=>({version:6}),
    root:{},async saveDraft(){saves++;return true;},refreshSaveState(){},refreshAfterAction(){}};
  const before=block('exterior-preparation.js','    async function save(confirm){','      status=\'\';const review=render();');
  const save=vm.runInNewContext(before+'\nrender();await saveDraft();}\nsave',context);
  await save(true);
  assert.equal(renders,0);
  assert.equal(saves,0);
  await save(false);
  assert.equal(renders,1);
  assert.equal(saves,1);
});
test('la vista dimensiona materiales de venta propia y añadida sin alterar la fuente RAW',()=>{
  const list={fbKey:'own',_svReadRevision:7,sources:[{listId:'own'},{listId:'added'}],
    items:[{productoKey:'p',codigo:'P',linea:0,incluir:true,cantidadNecesaria:2,cantidadComprar:2,descripcion:'Anterior'}],
    gatherMaterialItems:[{productoKey:'q',codigo:'Q',linea:'added:0',sourceListId:'added',incluir:true,cantidadNecesaria:1,cantidadComprar:1,descripcion:'Añadido'}]};
  const before=structuredClone(list),gatheredView=view({list});
  const assemble=block('purchase-orders.js','    var materialRows=','    if(!window.SVPurchasePDF)');
  const rows=vm.runInNewContext(assemble+'\nrows',{
    list,gatheredView,window:{},isPurchasableMaterialItem:()=>true,findProduct:()=>null,providerMaster:()=>null
  });
  assert.equal(rows.length,2);
  assert.equal(rows[0].sourceListId,'own');
  assert.equal(rows[0].needed,2);
  assert.equal(rows[1].sourceListId,'added');
  assert.equal(rows[1].sourceLine,'added:0');
  assert.deepEqual(list,before);
});
test('el ACK de una preparación nueva consulta directamente la lista aunque el resumen esté vacío',async()=>{
  const state={lists:[],detailEpoch:0},reads=[];
  let onSaved;
  const window={currentRole:'admin',permisoModulo:()=>true,notify:assert.fail,
    SVPurchaseGatherSourceClient:{available:()=>true},
    SVPurchaseGatherSources:{open(options){onSaved=options.onSaved;}}};
  const actualOpen=block('purchase-orders.js','  async function openMaterialList(','    if(list.splitBase)');
  const gatherOpen=block('purchase-orders.js','  function openGatherSources(','  window.ocNuevaCompraConjunta=');
  const open=vm.runInNewContext(actualOpen+'\n}\n'+gatherOpen+'\nopenGatherSources',{
    window,state,PATH_LISTS:'sisventas/listas_materiales',captureReadContext:()=>({}),sameReadContext:()=>true,
    saleRef(){assert.fail('No resolver como venta');},async detail(path,key){reads.push([path,key]);return {fbKey:key};}
  });
  assert.equal(open(null),true);
  await onSaved({committed:true,preparationKey:'ST_fixture_op',operationId:'fixture_op'});
  assert.deepEqual(reads,[['sisventas/listas_materiales','ST_fixture_op']]);
  assert.deepEqual(state.lists,[]);
});
