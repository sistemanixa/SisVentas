'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createProductPicker}=require('../js/core/product-picker');
test('Exterior pagina 25 y 7 ofertas sin sustituir referencias ni habilitar sugerencias globales',async()=>{
  const canonicalName='P'.repeat(256),longDisplayName=canonicalName+' · '+'S'.repeat(160);
  const rows=Array.from({length:32},(_,index)=>({productKey:'p',offerKey:'offer_'+index,code:'P',name:index===3?longDisplayName:'Producto · Proveedor '+index,unit:'Unidad'}));
  const calls=[],verified=[];
  const picker=createProductPicker({
    quotePolicyByConsumer:{'compra-exterior':{quotePolicy:'none'},kits:{quotePolicy:'none'}},
    source:{
      async search({query,cursor,limit,context}){
        calls.push({query,cursor,limit});
        assert.equal(limit,25);
        const offset=cursor===null?0:25;
        return {items:rows.slice(offset,offset+25),nextCursor:cursor===null?'next':null};
      },
      async verify({productKey,offerKey,context}){
        assert.equal(context.options.method,'exterior');
        return {selection:{productKey,offerKey},code:'P',name:canonicalName,unit:'Unidad',quote:null,checkedAt:1};
      }
    }
  });
  function open(consumer,options){
    return picker.openProductPicker({consumer,captureContext:()=>({allowed:true,epoch:1}),getContext:()=>options,onAdd:item=>verified.push(item)});
  }
  const scoped=open('compra-exterior',{documentId:'list',productKey:'p',method:'exterior'});
  assert.equal(scoped.targetedOffers,true);
  const first=await scoped.search(''),last=await scoped.loadMore();
  assert.equal(first.items.length,25);assert.equal(last.items.length,7);
  assert.equal(first.items[3].name,longDisplayName);
  assert.equal(new Set([...first.items,...last.items].map(row=>row.offerKey)).size,32);
  assert.equal((await scoped.loadMore()).status,'ignored');
  assert.equal((await scoped.select(first.items[3].resultRef)).status,'added');
  assert.equal(verified[0].selection.offerKey,'offer_3');
  assert.equal(verified[0].name,canonicalName);
  const unscoped=open('compra-exterior',{documentId:'list'});
  assert.equal(unscoped.targetedOffers,false);
  await unscoped.search('');
  assert.equal((await unscoped.loadMore({allowEmpty:true})).status,'ignored');
  const unrelated=open('kits',{productKey:'p',method:'exterior'});
  await unrelated.search('');
  assert.equal((await unrelated.loadMore()).status,'ignored');
  assert.deepEqual(calls.map(call=>call.cursor),[null,'next',null,null]);
});
test('un código o nombre distinto requiere revisión aun con la misma identidad o importe',async()=>{
  for(const [consumer,code,name,quote] of [
    ['stock-oficina','P','Producto nuevo',null],
    ['venta','P2','Producto', {amount:129,currency:'ARS',basis:'unit-sale'}]
  ]){
    const added=[];
    const {openProductPicker}=createProductPicker({
      quotePolicyByConsumer:{[consumer]:quote?{quotePolicy:'required',bases:['unit-sale'],currencies:['ARS']}:{quotePolicy:'none'}},
      source:{
        search:async()=>({items:[{productKey:'p',code:'P',name:'Producto',unit:'Unidad',indicativeQuote:quote}]}),
        verify:async()=>({selection:{productKey:'p'},code,name,unit:'Unidad',quote,checkedAt:1})
      }
    });
    const picker=openProductPicker({consumer,captureContext:()=>({allowed:true,epoch:1}),getContext:()=>({}),onAdd:item=>added.push(item)});
    const page=await picker.search('Producto');
    const result=await picker.select(page.items[0].resultRef);
    assert.equal(result.status,'review');
    assert.equal(result.review.identityChanged,true);
    assert.equal(added.length,0);
    assert.equal((await picker.acceptReview(result.reviewRef)).status,'added');
    assert.equal(added[0].name,name);
    assert.equal(added[0].code,code);
  }
});
