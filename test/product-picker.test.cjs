'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createProductPicker}=require('../js/core/product-picker');
const price=amount=>({amount,currency:'ARS',basis:'public'});
const row={productKey:'p',code:'P',name:'Producto',unit:'unidad',offerKey:'offer'};
const deferred=()=>{let resolve;const promise=new Promise(done=>{resolve=done;});return {promise,resolve};};
function fixture({search,verify,pageSize,consumer='venta',onAdd}={}){
  const calls=[],added=[];
  const authority={allowed:true,session:'s',account:'a',permissionRevision:1,document:'d',epoch:1};
  const options={currency:'ARS',provider:'v'};
  const source={
    search(request){calls.push(request);return search?search(request):{items:[{...row,indicativeQuote:price(139)}]};},
    async verify(request){
      calls.push(request);
      const {productKey,offerKey,...verified}=await (verify?verify(request):{...row,quote:price(139)});
      return {selection:{productKey,offerKey},checkedAt:123,...verified};
    }
  };
  const picker=createProductPicker({source,pageSize,quotePolicyByConsumer:{venta:{quotePolicy:'required',bases:['public'],currencies:['ARS','USD']},stock:{quotePolicy:'none'}}}).openProductPicker({consumer,captureContext:()=>authority,getContext:()=>options,onAdd(item){added.push(item);return onAdd?.(item);}});
  return {calls,added,authority,options,picker};
}
test('montaje sin lecturas, cambio de precio y revisión que vuelve a verificar',async()=>{
  const prices=[129,128,128],f=fixture({verify:()=>({...row,quote:price(prices.shift())})});
  assert.equal(f.calls.length,0);
  const ref=(await f.picker.search('P')).items[0].resultRef;
  const first=await f.picker.select(ref);assert.equal(first.item.quote.amount,129);
  const second=await f.picker.acceptReview(first.reviewRef);assert.equal(second.item.quote.amount,128);
  assert.equal((await f.picker.acceptReview(first.reviewRef)).status,'ignored');
  const add=f.picker.acceptReview(second.reviewRef);
  assert.equal((await f.picker.acceptReview(second.reviewRef)).status,'ignored');
  assert.equal((await add).status,'added');assert.equal(f.added.length,1);
  assert.throws(()=>f.picker.select(ref),/vigentes/);
});
test('onAdd consume los resultados antes de incorporarlos, incluso si lanza tras un efecto',async()=>{
  const f=fixture({onAdd(){throw Error('Fallo después de agregar');}});
  const ref=(await f.picker.search('P')).items[0].resultRef;
  await assert.rejects(f.picker.select(ref),{code:'PRODUCT_ADD_UNCONFIRMED'});
  assert.equal(f.added.length,1);
  assert.throws(()=>f.picker.select(ref),/vigentes/);
  assert.equal((await f.picker.loadMore()).status,'ignored');
  assert.equal((await f.picker.acceptReview()).status,'ignored');
  assert.equal(f.calls.length,2);
});
test('cerrar desde onAdd y luego lanzar conserva el error de incorporación indeterminada',async()=>{
  const f=fixture({onAdd(){f.picker.close();throw Error('Fallo posterior');}});
  const ref=(await f.picker.search('P')).items[0].resultRef;
  await assert.rejects(f.picker.select(ref),{code:'PRODUCT_ADD_UNCONFIRMED'});
  assert.equal(f.added.length,1);
});
test('sugerencias piden como máximo 25 y las búsquedas con texto hasta 50',async()=>{
  const f=fixture({pageSize:50,search:({query})=>({items:Array.from({length:query?50:26},(_,i)=>({...row,productKey:'p'+i}))})});
  await assert.rejects(f.picker.search(' '),/página/);
  assert.equal(f.calls[0].limit,25);
  assert.equal((await f.picker.search('p')).items.length,50);
  assert.equal(f.calls[1].limit,50);
  const g=fixture({pageSize:2,search:()=>({items:[row],nextCursor:'more'})});
  await g.picker.search('');
  assert.equal(g.calls[0].limit,2);assert.equal((await g.picker.loadMore()).status,'ignored');
});
test('la oferta visible coincide con el precio indicativo validado por moneda y forma',async()=>{
  for(const indicativeQuote of [{...price(139),currency:'XYZ'},{...price(139),rate:1}]){
    const f=fixture({search:()=>({items:[{...row,indicativeQuote}]}),verify:()=>({...row,quote:{...price(139),currency:'USD'}})});
    const [item]=(await f.picker.search('P')).items;
    assert.equal(item.indicativeQuote,null);
    const result=await f.picker.select(item.resultRef);
    assert.equal(result.review.prior,null);assert.equal(result.review.current.currency,'USD');
  }
  const invalid=fixture({verify:()=>({...row,quote:{...price(139),currency:'XYZ'}})});
  const ref=(await invalid.picker.search('P')).items[0].resultRef;
  await assert.rejects(invalid.picker.select(ref),/cotización/);
  assert.equal(invalid.added.length,0);
});
test('página sustituida, paginación y detección de cursor repetido',async()=>{
  const old=deferred(),f=fixture({pageSize:1,search:({query,cursor})=>query==='old'?old.promise:
    {items:[row],nextCursor:cursor?'next':'next'}});
  const pending=f.picker.search('old');
  assert.equal((await f.picker.search('latest')).hasMore,true);
  assert.equal(f.calls[0].signal.aborted,true);
  old.resolve({items:[{...row,productKey:'old'}]});
  assert.equal((await pending).status,'discarded');
  await assert.rejects(f.picker.loadMore(),/página/);
  assert.equal(f.calls.at(-1).cursor,'next');
  assert.equal(f.calls.at(-1).limit,1);
  assert.equal(f.calls[0].limit,1);
  assert.throws(()=>f.picker.select({productKey:'old'}),/vigentes/);
});
test('una página duplicada rechazada conserva el precio visto en la primera tarjeta',async()=>{
  const f=fixture({search:({cursor})=>({items:[{...row,indicativeQuote:price(cursor?129:139)}],nextCursor:cursor?null:'next'}),verify:()=>({...row,quote:price(129)})});
  const ref=(await f.picker.search('P')).items[0].resultRef;
  await assert.rejects(f.picker.loadMore(),/repite/);
  const result=await f.picker.select(ref);
  assert.equal(result.status,'review');assert.equal(result.review.prior.amount,139);assert.equal(f.added.length,0);
});
test('verificación compara decimales exactos y rechaza campos extra o sello y tasa incompletos',async()=>{
  const f=fixture({verify:()=>({...row,quote:price('139.00')})});
  const ref=(await f.picker.search('P')).items[0].resultRef;
  assert.equal((await f.picker.select(ref)).status,'added');
  for(const body of [{consumerData:{}},{checkedAt:NaN},{quote:{...price(139),rate:1}},{quote:{...price(139),extra:'x'}}]){
    const invalid=fixture({verify:()=>({...row,quote:price(139),...body})});
    const ref=(await invalid.picker.search('P')).items[0].resultRef;
    await assert.rejects(invalid.picker.select(ref));assert.equal(invalid.added.length,0);
  }
});
test('un consumidor desconocido y un callback asíncrono no hacen I/O; una promesa devuelta no reporta alta',async()=>{
  assert.throws(()=>fixture({consumer:'otro'}),/sin política/);
  let calls=0;
  const source={search(){calls++;},verify(){calls++;}};
  const picker=createProductPicker({source,quotePolicyByConsumer:{venta:{quotePolicy:'required',bases:['public'],currencies:['ARS','USD']}}});
  assert.throws(()=>picker.openProductPicker({consumer:'venta',captureContext:()=>({allowed:true,epoch:1}),getContext:()=>({}),async onAdd(){}}),/síncrona/);
  assert.equal(calls,0);
  const f=fixture({onAdd:()=>Promise.resolve()});
  const ref=(await f.picker.search('P')).items[0].resultRef;
  await assert.rejects(f.picker.select(ref),{code:'PRODUCT_ADD_UNCONFIRMED'});
  assert.throws(()=>f.picker.select(ref),/vigentes/);
});
test('Venta bloquea precio nulo al elegir y al aceptar una revisión; Stock admite un ítem sin precio',async()=>{
  for(const prices of [[null],[price(129),null]]){
    const f=fixture({verify:()=>({...row,quote:prices.shift()})});
    const ref=(await f.picker.search('P')).items[0].resultRef;
    if(prices.length===2){
      const result=await f.picker.select(ref);assert.equal(result.status,'review');
      await assert.rejects(f.picker.acceptReview(result.reviewRef),/precio verificado/);
    }else await assert.rejects(f.picker.select(ref),/precio verificado/);
    assert.equal(f.added.length,0);
  }
  const f=fixture({consumer:'stock',search:()=>({items:[row]}),verify:()=>({...row,quote:null})});
  const ref=(await f.picker.search('P')).items[0].resultRef;
  assert.equal((await f.picker.select(ref)).status,'added');
  assert.equal(f.added[0].quote,null);
});
test('oferta retirada, fuente denegada y precio ausente nunca agregan por error',async()=>{
  const f=fixture({search:()=>({items:[row]}),verify:()=>({...row,quote:price(129)})});
  const ref=(await f.picker.search('P')).items[0].resultRef;assert.equal((await f.picker.select(ref)).status,'review');assert.equal(f.added.length,0);
  for(const verify of [()=>({...row,offerKey:'otra',quote:price(139)}),()=>{throw Error('Sin permiso');}]){
    const g=fixture({verify});const ref=(await g.picker.search('P')).items[0].resultRef;await assert.rejects(g.picker.select(ref));assert.equal(g.added.length,0);
  }
});
test('cierre, cambio de contexto y revocación descartan altos tardíos',async()=>{
  for(const retire of [f=>f.picker.close(),f=>{f.options.currency='USD';},f=>{f.options.provider='otro';},
    f=>{f.authority.document='otro';},f=>{f.authority.allowed=false;},f=>{f.authority.account='otra';},
    f=>{f.authority.document='otro';f.authority.epoch++;f.authority.document='d';f.authority.epoch++;}]){
    const read=deferred(),f=fixture({verify:()=>read.promise});
    const ref=(await f.picker.search('P')).items[0].resultRef;const selecting=f.picker.select(ref);
    assert.equal((await f.picker.select(ref)).status,'ignored');
    retire(f);read.resolve({...row,quote:price(139)});
    assert.equal((await selecting).status,'discarded');assert.equal(f.added.length,0);
  }
});
