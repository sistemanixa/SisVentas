'use strict';
const assert=require('node:assert/strict'),{webcrypto}=require('node:crypto'),fs=require('node:fs');
const path=require('node:path'),{test}=require('node:test'),vm=require('node:vm');
const root=process.env.SV_PURCHASE_SOURCE_ROOT||path.resolve(__dirname,'..');
const {sourceDigest}=require(path.join(root,'cotizador/sale-financial-dependencies-model'));
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const app=read('js/modules/purchase-orders.js'),orderPath='sisventas/ordenes/O1';

function between(first,last){
 const start=app.indexOf(first),end=app.indexOf(last,start+first.length);
 assert(start>=0&&end>start,'Missing source range: '+first);
 return app.slice(start,end);
}
function element(value=''){
 return {value,innerHTML:'',textContent:'',style:{},dataset:{},options:[],disabled:false,
   isConnected:true,getClientRects:()=>[{}],setAttribute(){},removeAttribute(){},focus(){}};
}

function fixture({sameSku=false,hold=false}={}){
 const first={productoKey:sameSku?'b':'a',codigo:sameSku?'B':'A',descripcion:'Primera',
   cantidadOrdenada:1,cantidadRecibida:0,costoUnitario:12,proveedorUrl:'https://example.invalid/primera'};
 const second={productoKey:'b',codigo:'B',descripcion:'Segunda',cantidadOrdenada:2,cantidadRecibida:0,
   costoUnitario:20,proveedorUrl:'https://example.invalid/segunda',snapshot:{origen:{'0':'USD','1':'ARS'},nulo:null}};
 const raw={numero:'OC-0011',origen:'manual',estado:'borrador',proveedorKey:'provider',
   proveedor:'Proveedor acordado',fecha:'2026-12-05',items:[first,second]};
 const capture=Object.freeze({path:orderPath,value:raw,expectedHash:sourceDigest(raw)});
 const state={epoch:1,activeOrder:{...structuredClone(raw),fbKey:'O1'},manualItems:[],orders:[]};
 const captures=new Map([[orderPath,capture]]);
 const calls=[],notices=[],opened=[],selectors=new Map();
 const shell=element(),close=element(),modal=element(),button=element(),provider=element('provider'),date=element();
 modal.querySelector=query=>query==='.modal'?shell:query==='.modal-head button'?close:null;
 const nodes={'oc-manual-modal':modal,'oc-manual-modal-title':element(),'oc-manual-modal-body':element(),
   'oc-manual-save':button,'oc-manual-provider':provider,'oc-manual-date':date,
   'oc-manual-product-search':element(),'oc-manual-product-results':element()};
 const document={activeElement:null,body:{appendChild(){}},getElementById:id=>nodes[id]||null,
   querySelector:query=>query==='#oc-manual-save'?button:null,querySelectorAll:query=>selectors.get(query)||[]};
 let picker;
 const window={currentUserUid:'fixture_admin',currentRole:'admin',SVPurchaseActionPolicy:require(path.join(root,'js/core/purchase-action-policy.v1')),PERMISOS_ROLES:{admin:{indiceVersion:2,indiceRevision:1,indiceModulos:{ordenes:true},acciones:{ordenes:{crearManual:true,editarOrden:true}}}},proveedoresData:[],notify:message=>notices.push(message),
   abrirSelectorProductoManual(options){picker=options;},
   SVPurchaseCommercial:{hasPending:()=>false,async execute(kind,input,snapshot){
     calls.push({kind,input:structuredClone(input),snapshot});
   }}};
 const context=vm.createContext({window,document,state,commercialSnapshots:captures,PATH_ORDERS:'sisventas/ordenes',
   manualRowOrigins:new WeakMap(),manualEditCapture:null,crypto:webcrypto,TextEncoder,setTimeout(){},
   ensureModal:()=>modal,applyCommercialPending(){},nextOrderNumber:()=> 'OC-0012',today:()=> '2026-12-05',
   esc:String,attr:String,captureReadContext:()=>({uid:window.currentUserUid,role:'admin',revision:1}),sameReadContext:()=>true,
   async openOrder(key){opened.push(key);}});
 vm.runInContext(read('js/core/purchase-source-snapshot.v1.js'),context);
 const digest=window.SVPurchaseSourceSnapshot.digest,gate=Promise.withResolvers(),entered=Promise.withResolvers();
 if(hold)window.SVPurchaseSourceSnapshot={async digest(value){entered.resolve();await gate.promise;return digest(value);}};
 vm.runInContext([
   between('  function purchaseActionAllowed(','  async function commercialRun('),
   between('  async function commercialRun(','  function applyCommercialPending('),
   between('  async function commercialBusy(','  var PATH_ORDERS'),
   between('  function syncManualInputsV2(','  function unlinkDeletedOrder('),
 ].join('\n'),context,{filename:'purchase-orders.actual.js'});
 function addVerified(){
   context.openManualProductPicker(nodes['oc-manual-product-search']);
   assert.equal(picker.getContext().providerKey,'provider');
   assert.equal(picker.captureContext().allowed,true);
   picker.onAdd(null,{productoKey:'n',codigo:'N',descripcion:'Nuevo',unidad:'Unidad',cantidadOrdenada:1,cantidadRecibida:0,costoUnitario:18});
 }
 return {context,state,capture,captures,raw,second,window,button,opened,calls,notices,provider,date,selectors,digest,gate,entered,addVerified};
}

for(const sameSku of [false,true])test('quitar primera fila conserva índice y huella RAW con SKU repetido='+sameSku,async()=>{
 const f=fixture({sameSku});
 assert.equal(await f.digest(f.second),sourceDigest(f.second));
 f.context.editActiveOrder();
 f.context.removeManualItemV2(0);
 await f.context.saveManualOrderV2();
 assert.equal(f.calls.length,1);
 const [{kind,input,snapshot}]=f.calls;
 assert.equal(kind,'edit-order');
 assert.equal(snapshot,f.capture);
 assert.deepEqual(input.items,[{productKey:'b',quantity:2,unitCost:20,sourceIndex:1,sourceHash:sourceDigest(f.second)}]);
 assert.equal(f.raw.items.length,2);
 assert.deepEqual(f.opened,['O1']);
});

test('agregar fila en edición marca nueva y el alta no serializa identificadores',async()=>{
 const f=fixture();
 f.context.editActiveOrder();
 f.addVerified();
 await f.context.saveManualOrderV2();
 assert.equal(f.calls.length,1);
 assert.deepEqual(f.calls[0].input.items.at(-1),{productKey:'n',quantity:1,unitCost:18,newRow:true});
 f.context.openManualOrderV2();
 f.addVerified();
 await f.context.saveManualOrderV2();
 assert.equal(f.calls.length,2);
 assert.equal(f.calls[1].kind,'manual-order');
 assert.equal(f.calls[1].snapshot,undefined);
 assert.deepEqual(f.calls[1].input.items,[{productKey:'n',quantity:1,unitCost:18}]);
});

for(const [label,mutate] of [
 ['UID',f=>{f.window.currentUserUid='otra_cuenta';}],
 ['epoch',f=>{f.state.epoch++;}],
 ['captura',f=>{f.captures.set(orderPath,{...f.capture});}],
 ['clave de edición',f=>{f.state.editingOrderKey='O2';}],
 ['orden de filas',f=>{f.context.removeManualItemV2(0);}],
 ['cantidad',f=>{f.selectors.set('.oc-manual-qty',[{value:'3',dataset:{index:'1'}}]);}],
 ['proveedor',f=>{f.provider.value='otro';}],
 ['fecha',f=>{f.date.value='2026-12-06';}],
])test('cambio de '+label+' durante huella impide ejecutar',async()=>{
 const f=fixture({hold:true});
 f.context.editActiveOrder();
 const saving=f.context.saveManualOrderV2();
 try{
   await Promise.race([f.entered.promise,saving.then(()=>assert.fail(f.notices.join(' ')||'Digest never started'))]);
   assert.equal(f.button.disabled,true);
   mutate(f);
 }finally{
   f.gate.resolve();
   await saving;
 }
 assert.equal(f.calls.length,0);
 assert.equal(f.button.disabled,false);
 assert.equal(f.state.manualSavePending,false);
 assert.match(f.notices.at(-1),/cambió|cambiaron/);
});
