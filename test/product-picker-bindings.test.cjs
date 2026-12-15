'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {manual,exterior,distributorList,documentLine,itemType}=require('../js/core/product-picker-bindings');
const {createProductPicker}=require('../js/core/product-picker');
const item={selection:{productKey:'p',offerKey:'offer'},code:'P',name:'Producto',unit:'Unidad',quote:{amount:129,currency:'ARS'}};
test('Manual sólo incorpora el costo confirmado para el proveedor capturado',()=>{
  assert.equal(manual(item,{providerKey:'a'},'a').costoUnitario,129);
  assert.throws(()=>manual(item,{providerKey:'b'},'a'),/verificado/);
  assert.throws(()=>manual(item,{providerKey:'a'},'a','other'),/verificado/);
  assert.equal(manual({...item,quote:null},{providerKey:'a'},'a').costoUnitario,null);
  assert.equal(manual({...item,selection:{productKey:'p'}},{providerKey:'a'},'a').costoUnitario,129);
  assert.throws(()=>manual({...item,selection:{productKey:'p'}},{providerKey:'a'},'a','offer'),/verificado/);
  for(const invalid of [null,'','../offer'])assert.throws(()=>manual({...item,selection:{productKey:'p',offerKey:invalid}},{providerKey:'a'},'a'),/verificado/);
});
test('Distribuidora conserva PVP y referencia del proveedor como importes distintos',()=>{
  const ref={amount:90,currency:'USD',providerKey:'a',providerName:'Proveedor',priceDate:'2026-12-08'};
  const row=distributorList({...item,quote:{amount:129.75,currency:'USD'}},{providerReference:ref},'USD');
  assert.deepEqual(row.agreedPublicPrice,{amount:129.75,currency:'USD'});
  assert.equal(row.providerReference.amount,90);
  assert.equal(row.providerReference.currency,'USD');
  assert.throws(()=>distributorList(item,{providerReference:ref},'USD'),/verificado/);
});
test('la revisión detecta un cambio de garantía y tolera una nueva hora de verificación',async()=>{
  const quote={amount:129,currency:'ARS',basis:'unit-sale'};
  const warranty={state:'si',months:12,start:'entrega',serialRequired:true};
  let reads=0;
  const added=[];
  const {openProductPicker}=createProductPicker({
    quotePolicyByConsumer:{docs:{quotePolicy:'required',bases:['unit-sale'],currencies:['ARS']}},
    incorporationByConsumer:{docs:(verified,detail,context)=>documentLine(verified,detail,context.currency)},
    source:{
      search:async()=>({items:[{productKey:'p',code:'P',name:'Producto',unit:'Unidad',indicativeQuote:{...quote,amount:139}}]}),
      verify:async()=>({...item,selection:{productKey:'p'},quote,checkedAt:++reads,incorporation:{warranty:reads===1?{state:'no'}:warranty}})
    }
  });
  const picker=openProductPicker({consumer:'docs',captureContext:()=>({allowed:true,epoch:1}),getContext:()=>({currency:'ARS'}),onAdd:(_item,line)=>added.push(line)});
  const results=await picker.search('Producto');
  const first=await picker.select(results.items[0].resultRef);
  assert.equal(first.status,'review');
  const second=await picker.acceptReview(first.reviewRef);
  assert.equal(second.status,'review');
  assert.equal(second.review.priceChanged,false);
  assert.equal(second.review.detailsChanged,true);
  assert.equal(added.length,0);
  assert.equal((await picker.acceptReview(second.reviewRef)).status,'added');
  assert.equal(reads,3);
  assert.equal(added.length,1);
  assert.deepEqual(added[0].warranty,warranty);
});
test('limpiar la búsqueda aborta de inmediato y conserva la sesión',async()=>{
  let signal,release,calls=0;
  const {openProductPicker}=createProductPicker({
    quotePolicyByConsumer:{kits:{quotePolicy:'none'}},
    source:{search(request){
      calls++;signal=request.signal;
      return calls===1?new Promise(resolve=>{release=resolve;}):Promise.resolve({items:[]});
    },verify(){assert.fail('Sin selección');}}
  });
  const picker=openProductPicker({consumer:'kits',captureContext:()=>({allowed:true,epoch:1}),getContext:()=>({}),onAdd(){assert.fail('Sin incorporación');}});
  const first=picker.search('viejo');
  picker.clearSearch();
  assert.equal(signal.aborted,true);
  assert.equal(calls,1);
  release({items:[]});
  assert.deepEqual(await first,{status:'discarded'});
  assert.equal((await picker.search('nuevo')).status,'results');
  assert.equal(calls,2);
});
test('Exterior conserva moneda y oferta sin derivarlas de catálogo',()=>{
  const detail={providerKey:'a',providerName:'Proveedor',method:'exterior',priceDate:'',converted:false,offerLink:'https://fixture.invalid/oferta',offerCode:'A101',localReference:null};
  assert.throws(()=>exterior(item,detail),/oferta/);
  const result=exterior({...item,quote:{amount:129,currency:'USD'}},detail);
  assert.equal(result.reference.currency,'USD');assert.equal(result.reference.amount,129);
  assert.equal(result.localReference,null);assert.equal(result.offerCode,'A101');
  assert.throws(()=>exterior({...item,quote:{amount:129,currency:'USD'}},{...detail,offerLink:'javascript:alert(1)'}),/Enlace/);
});
test('Comprobante requiere garantía cerrada y precio en la moneda del borrador',()=>{
  assert.deepEqual(documentLine(item,{warranty:{state:'no'}},'ARS').warranty,{state:'no'});
  assert.throws(()=>documentLine(item,{warranty:{state:'no',extra:true}},'ARS'),/garantía/);
  assert.throws(()=>documentLine(item,{warranty:{state:'no'}},'USD'),/precio/);
  assert.throws(()=>documentLine(item,{warranty:{state:'si',months:121,start:'entrega',serialRequired:false}},'ARS'),/Garantía/);
  assert.throws(()=>documentLine(item,{warranty:{state:'si',months:24,start:'otro',serialRequired:true}},'ARS'),/Garantía/);
});
test('el tipo del servidor se coteja sólo cuando el flujo espera un tipo',()=>{
  assert.deepEqual(itemType(item,{itemType:'labor'}),{itemType:'labor'});
  assert.throws(()=>itemType(item,{itemType:'labor'},'product'),/tipo/);
});
test('Exterior conserva fechas verificadas y omite las ausentes al guardar y reabrir',()=>{
  const {validate}=require('../js/core/purchase-simulator-dto.v1');
  const offer={providerKey:'a',providerName:'Proveedor',method:'exterior',converted:false,offerLink:null,offerCode:null};
  const quoted={...item,quote:{amount:129,currency:'USD'}};
  for(const priceDate of [null,'2026-12-08']){
    const localReference={amount:200,currency:'ARS',providerKey:'local',providerName:'Proveedor local',priceDate};
    const row=exterior(quoted,{...offer,priceDate,localReference});
    const snapshot={version:6,parameters:{},complete:true,extras:[row]};
    const [saved]=validate(JSON.parse(JSON.stringify(validate(snapshot)))).extras;
    assert.equal(saved.reference.amount,129);
    assert.equal(saved.localReference.amount,200);
    assert.equal(saved.reference.providerKey,'a');
    assert.equal(saved.localReference.providerKey,'local');
    assert.equal(Object.hasOwn(saved.reference,'date'),priceDate!==null);
    assert.equal(Object.hasOwn(saved.localReference,'priceDate'),priceDate!==null);
    if(priceDate!==null){
      assert.equal(saved.reference.date,priceDate);
      assert.equal(saved.localReference.priceDate,priceDate);
    }
  }
  const reference={amount:200,currency:'ARS',providerKey:'local',providerName:'Proveedor local',priceDate:null};
  assert.throws(()=>exterior(quoted,{...offer,priceDate:123,localReference:reference}),/oferta/);
  assert.throws(()=>exterior(quoted,{...offer,priceDate:null,localReference:{...reference,priceDate:123}}),/Referencia local/);
});
