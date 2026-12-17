'use strict';
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {createProductPicker}=require('../js/core/product-picker');
const bindings=require('../js/core/product-picker-bindings');

function block(file,start,end){
  const source=readFileSync(join(__dirname,'../js/modules',file),'utf8');
  const first=source.indexOf(start),last=source.indexOf(end,first);
  assert.ok(first>=0&&last>first);
  return source.slice(first,last);
}
function selector(consumer,price,incorporation,bind,offerKey){
  let session;
  const quote={amount:price,currency:'USD',basis:'fixture'};
  if(consumer==='compra-manual')quote.currency='ARS';
  const sku={productKey:'p',code:'P',name:'Producto',unit:'Unidad',...(offerKey?{offerKey}:{})};
  const requests=[];
  const {openProductPicker}=createProductPicker({
    quotePolicyByConsumer:{[consumer]:{quotePolicy:'required',bases:['fixture'],currencies:[quote.currency]}},
    incorporationByConsumer:{[consumer]:bind},
    source:{
      search:async()=>({items:[{...sku,indicativeQuote:quote}]}),
      verify:async request=>{
        requests.push(request);
        return {selection:{productKey:'p',...(offerKey?{offerKey}:{})},code:sku.code,name:sku.name,unit:sku.unit,quote,checkedAt:1,incorporation};
      }
    }
  });
  return {api:{open(options){session=openProductPicker(options);return session;}},requests,
    async select(){const results=await session.search('Producto');return session.select(results.items[0].resultRef);},async verify(options){session=openProductPicker(options);const result=await this.select();session.close();return result;}};
}
test('la orden manual verifica la oferta y conserva el costo de un renglón existente',async()=>{
  const row={productoKey:'p',codigo:'P',cantidadOrdenada:2,costoUnitario:37},state={manualItems:[row],epoch:1,editingOrderKey:'orden'};
  const provider={value:'proveedor',isConnected:true},requests=[];let options;
  const env={state,window:{currentRole:'admin',PERMISOS_ROLES:{admin:{indiceVersion:2,indiceRevision:3,indiceModulos:{ordenes:true},acciones:{ordenes:{editarOrden:true,crearManual:false}}}},SVPurchaseActionPolicy:require('../js/core/purchase-action-policy.v1'),abrirSelectorProductoManual(value){options=value;}},document:{getElementById:()=>provider},
    captureReadContext:()=>({uid:'fixture',role:'admin',revision:3}),sameReadContext:()=>true,syncManualInputsV2(){},renderManualItemsV2(){}};
  const open=vm.runInNewContext(block('purchase-orders.js','  function purchaseActionAllowed(','  async function commercialRun(')+block('purchase-orders.js','  function openManualProductPicker(','  function removeManualItemV2(')+'\nopenManualProductPicker',env);
  open({isConnected:true,getClientRects:()=>[{}]});
  assert(options,'the actual Manual caller must use the classic entrypoint');
  const runtime=require('../js/modules/product-picker-runtime').create({core:require('../js/core/product-picker'),bindings,
    host:{create:()=>({open(){assert.fail('Manual classic must not open the shared host');}})},
    source:{search(){assert.fail('presentation must not trigger remote search');},async verify(request){requests.push(request);return{selection:{productKey:'p'},code:'P',name:'Producto',unit:'Unidad',quote:{amount:99,currency:'ARS',basis:'unit-cost'},checkedAt:1,incorporation:{providerKey:'proveedor'}};}}});
  const selection=runtime.openLegacySelection({consumer:'compra-manual',candidate:{productKey:'p',code:'P',name:'Producto',unit:'Unidad',indicativeQuote:null},...options});
  const review=await selection.select();assert.equal(review.status,'review');assert.equal(row.cantidadOrdenada,2);assert.equal(row.costoUnitario,37);
  assert.equal((await selection.acceptReview(review.reviewRef)).status,'added');
  assert.equal(requests[0].context.options.documentId,'orden');
  assert.equal(requests[0].context.options.providerKey,'proveedor');
  assert.equal(row.cantidadOrdenada,3);
  assert.equal(row.costoUnitario,37);
});

test('Exterior usa la oferta verificada y registra la referencia local del mismo renglón',async()=>{
  const fixture=selector('compra-exterior',23,{providerKey:'py',providerName:'PY',method:'exterior',priceDate:'',converted:false,
    offerLink:'https://fixture.invalid/p',offerCode:'P-1',localReference:{amount:30000,currency:'ARS',providerKey:'ar',providerName:'AR',priceDate:''}},bindings.exterior,'offer');
  const extras=[];
  const env={root:{abrirSelectorProductoClasico:fixture.api.open},current:()=>true,busy:false,frozen:false,blocked:()=>false,extraPicker:null,extraSequence:0,
    stockOnly:false,owner:'fixture',sessionEpoch:1,sessionRole:'admin',ctx:{documentId:'lista'},sessionPermissionRevision:3,
    d:{extras},dirty:false,status:'',render(){},frame:{querySelector:()=>null}};
  const open=vm.runInNewContext(block('exterior-preparation.js','    function openExtraSearch(','    frame.addEventListener(\'change\'')+'\nopenExtraSearch',env);
  open({isConnected:true},true);
  assert.equal((await fixture.select()).status,'added');
  assert.equal(fixture.requests[0].offerKey,'offer');
  assert.equal(extras[0].offerCode,'P-1');
  assert.equal(extras[0].localReference.capturedBy,'fixture');
  assert.equal(extras[0].agreed,23);
});
test('el comprobante incorpora garantía y precio en la moneda del borrador',async()=>{
  const warranty={state:'si',months:12,start:'entrega',serialRequired:true};
  const fixture=selector('distribuidora-comprobante',101,{warranty},(item,detail,options)=>bindings.documentLine(item,detail,options.currency));
  const button={isConnected:true},draft={id:'doc',currency:'USD',items:[]};let catalog;
  const env={epoch:3,draft,owner:'fixture',saving:false,productPicker:null,options:{rate:1000,products:[{id:'p',code:'P',name:'Producto',usd:101}]},host:{querySelector:()=>button},
    root:{currentUserUid:'fixture',verificarSeleccionProductoClasico:options=>fixture.verify(options),SVCatalogProductPicker:{open(options){catalog=options;},close(){}},SVDistribuidora:{allowed:()=>true}},renderLines(){},update(){}};
  const priceHelpers=block('distributor-documents.js','  const agreedPrices=','  function closeProductPicker(');
  const addHandler=block('distributor-documents.js',"   host.querySelector('[data-add]').onclick=event=>","   const refresh=host.querySelector('[data-refresh]')");
  vm.runInNewContext(priceHelpers+addHandler,env);
  button.onclick({currentTarget:button});
  await catalog.onSelect('p');
  assert.equal(fixture.requests[0].context.options.currency,'USD');
  assert.equal(draft.items[0].unitPrice,101);
  assert.deepEqual(draft.items[0].warranty,warranty);
  assert.equal(draft.items[0].id,'p');
  assert.equal(draft.items[0].code,'P');
  draft.items[0].serials.push('TEST-1');
  const original=structuredClone(draft.items[0]);
  await catalog.onSelect('p');
  assert.equal(draft.items.length,1);
  assert.deepEqual(structuredClone(draft.items[0]),{...original,qty:2});
  env.changeCurrency(draft,'ARS',1000);
  assert.equal(draft.items[0].unitPrice,101000);
  env.changeCurrency(draft,'USD',2000);
  assert.deepEqual(structuredClone(draft.items[0]),{...original,qty:2});
  env.epoch++;
  await catalog.onSelect('p');
  assert.equal(fixture.requests.length,2);
  assert.deepEqual(structuredClone(draft.items[0]),{...original,qty:2});
});
test('la lista registra PVP y referencia, y conserva la captura de una cantidad existente',async()=>{
  const fixture=selector('distribuidora-lista',101,{providerReference:{amount:65,currency:'USD',providerKey:'py',providerName:'PY',priceDate:''}},
    (item,detail,options)=>bindings.distributorList(item,detail,options.currency));
  const selected={},purchases={};
  const env={selected,purchases,listKey:'lista',openListProductPicker:null,valid:()=>true,busy:false,root:{verificarSeleccionProductoClasico:options=>fixture.verify(options)},
    generation:1,session:1,actor:'fixture',role:'distribuidora',products:{p:{codigo:'P'}},eligible:p=>!!p,saleAmounts:()=>({usd:101}),exchangeRate:()=>1000,renderProducts(){}};
  vm.runInNewContext(block('paraguay-shopping-access.js','    let verifyingListProduct=false;','    panel.querySelector(\'[data-add-products]\')'),env);
  await env.openListProductPicker({isConnected:true},'p',2);
  assert.equal(selected.p,2);
  assert.equal(purchases.p.precioVentaUnitarioUSD,101);
  assert.equal(purchases.p.precioProveedorInicialUSD,65);
  purchases.p.precioVentaUnitarioUSD=88;
  await env.openListProductPicker({isConnected:true},'p',3);
  assert.equal(selected.p,3);
  assert.equal(purchases.p.precioVentaUnitarioUSD,88);
});
