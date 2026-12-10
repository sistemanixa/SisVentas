'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {create}=require('../js/modules/product-picker-runtime');
const core=require('../js/core/product-picker');
const facts=require('../js/core/product-picker-direct-facts');
test('Venta y Presupuesto verifican sin abrir el host y conservan costo y revisión',async()=>{
  let calls=0,visible=139,allowed=true,verifyGate;
  const picked=[];
  const quote=amount=>({amount,currency:'ARS',basis:'unit-sale'});
  const runtime=create({root:{SVProductPickerDirectFacts:facts},core,bindings:{exterior(){},documentLine(){},distributorList(){}},
    host:{create:()=>({open(){assert.fail('No abrir host');}})},
    source:{search(){assert.fail('No buscar remotamente');},async verify({productKey}){
      calls++;
      if(verifyGate)await verifyGate;
      return {selection:{productKey},code:'P',name:'Producto',unit:'Unidad',checkedAt:calls,quote:quote(visible),
        incorporation:{itemType:'product',cost:{state:'known',unitARS:40,version:1,origin:'catalogo_verificado'}}};
    }}});
  const options={consumer:'venta',candidate:{productKey:'prod_p',code:'P',name:'Producto',unit:'Unidad',indicativeQuote:quote(139)},
    captureContext:()=>({allowed,epoch:1}),getContext:()=>({currency:'ARS'}),onAdd:item=>picked.push(item)};
  const sale=runtime.openLegacySelection(options);
  assert.equal(calls,0);
  const first=sale.select();
  assert.equal((await sale.select()).status,'ignored');
  assert.equal((await first).status,'added');
  assert.equal(picked[0].incorporation.cost.unitARS,40);
  assert.equal((await sale.select()).status,'ignored');
  visible=129;
  const budget=runtime.openLegacySelection({...options,consumer:'presupuesto'});
  const review=await budget.select();
  assert.equal(review.status,'review');
  assert.equal(picked.length,1);
  visible=128;
  const second=await budget.acceptReview(review.reviewRef);
  assert.equal(second.status,'review');
  assert.equal((await budget.acceptReview(review.reviewRef)).status,'ignored');
  assert.equal(picked.length,1);
  const accepted=budget.acceptReview(second.reviewRef);
  assert.equal((await budget.acceptReview(second.reviewRef)).status,'ignored');
  assert.equal((await accepted).status,'added');
  assert.equal(picked[1].quote.amount,128);
  assert.equal(calls,4);
  let release;
  verifyGate=new Promise(resolve=>{release=resolve;});
  const revocable=runtime.openLegacySelection(options),pending=revocable.select();
  while(calls<5)await Promise.resolve();
  allowed=false;release();
  assert.equal((await pending).status,'discarded');
  assert.equal(picked.length,2);
  allowed=true;verifyGate=null;
  const noHint=runtime.openLegacySelection({...options,candidate:{...options.candidate,indicativeQuote:null}});
  const missing=await noHint.select();
  assert.equal(missing.status,'review');
  assert.equal(missing.review.prior,null);
  assert.equal(picked.length,2);
  assert.throws(()=>runtime.openLegacySelection({...options,consumer:'unsupported-consumer'}),/inválido/);
});
