'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {create}=require('../js/core/product-picker-direct-source');
const modelHash='a'.repeat(64),root='sv_product_picker_search/v1';
const input={consumer:'venta',context:{authority:{uid:'actor',epoch:1},options:{documentId:'draft',currency:'ARS'}},query:'visión',limit:2};
function fixture(){
  let uid='actor',generation='generation',id=0,remoteCalls=0;
  const calls=[],keys=['a','b','c','d'];
  const row=k=>({schema:1,productKey:k,code:k,name:'Visión '+k,unit:'Unidad',active:true,labor:false,fields:{principales:'vision'}});
  const firebase={async get(path,{query}={}){
    calls.push({path,query});
    let value;
    if(path===root+'/config')value={schema:1,ready:true,generation,modelHash};
    else if(path===root+'/grams/766973')value=Object.fromEntries(keys.filter(k=>!query.startAt||k>=query.startAt).slice(0,query.limitToFirst).map(k=>[k,true]));
    else if(path.startsWith(root+'/rows/'))value=row(path.split('/').at(-1));
    else if(path==='sisventas/productos/a')value={codigo:'A'};
    else throw Error(path);
    return {value,bytes:100,checkedAt:100};
  }};
  function make(options={}){
    return create({firebase,compareKeys:(a,b)=>a.localeCompare(b),modelHashes:{internal:modelHash},newCursor:()=>String(++id),
      capture:async({context})=>({uid,snapshot:'authority',options:context.options}),
      verifyProduct:async({productKey,checkedAt})=>({selection:{productKey},code:'A',name:'Producto',unit:'Unidad',quote:null,checkedAt}),
      remote:{search:async()=>{remoteCalls++;return {items:[]};},referenceOT:async()=>{remoteCalls++;return {otKey:'ot'};}},...options});
  }
  return {firebase,make,calls,setUid:value=>{uid=value;},setGeneration:value=>{generation=value;},remoteCalls:()=>remoteCalls};
}
test('página acotada desde índice, cursor privado ligado a consulta, UID y generación',async()=>{
  const f=fixture(),source=f.make();
  assert.equal(f.calls.length,0);
  const first=await source.search(input);
  assert.deepEqual(first.items.map(x=>x.productKey),['a','b']);
  assert.equal(first.nextCursor,'1');
  await assert.rejects(source.search({...input,query:'visual',cursor:first.nextCursor}),{code:'SV_PRODUCT_PICKER_CHANGED'});
  f.setUid('other');
  await assert.rejects(source.search({...input,cursor:first.nextCursor}),{code:'SV_PRODUCT_PICKER_CHANGED'});
  f.setUid('actor');
  f.setGeneration('nextGen');
  await assert.rejects(source.search({...input,cursor:first.nextCursor}),{code:'SV_PRODUCT_PICKER_CHANGED'});
  f.setGeneration('generation');
  const next=await source.search({...input,cursor:first.nextCursor});
  assert.deepEqual(next.items.map(x=>x.productKey),['c','d']);
  assert.equal(next.nextCursor,null);
  assert.equal(f.calls.filter(x=>x.query).length,2);
});
test('403 en la ruta directa no cambia a la API, y proyecciones usan ruta predefinida',async()=>{
  const f=fixture(),source=f.make({firebase:{async get(){throw Object.assign(Error('denied'),{code:'SV_PRODUCT_PICKER_DENIED'});}}});
  await assert.rejects(source.search(input),{code:'SV_PRODUCT_PICKER_DENIED'});
  assert.equal(f.remoteCalls(),0);
  await source.search({...input,consumer:'relevamientos'});
  await source.referenceOT({otKey:'ot',rowIndex:0});
  assert.equal(f.remoteCalls(),2);
});
test('verify usa punto fresco y veta el payload si cambia la sesión durante la verificación',async()=>{
  const f=fixture();
  const source=f.make({verifyProduct:async({productKey})=>{
    f.setUid('other');
    return {selection:{productKey}};
  }});
  await assert.rejects(source.verify({...input,productKey:'a'}),{code:'SV_PRODUCT_PICKER_CHANGED'});
  assert.deepEqual(f.calls.map(x=>x.path),['sisventas/productos/a']);
});
test('el plazo cubre autorización pendiente y evita lecturas atrasadas',async()=>{
  const f=fixture();let release;
  const source=f.make({requestMs:5,capture:()=>new Promise(resolve=>{release=resolve;})});
  await assert.rejects(source.search(input),{code:'PRODUCT_QUERY_TIMEOUT'});
  release({uid:'actor',snapshot:'authority',options:{}});
  await Promise.resolve();
  assert.equal(f.calls.length,0);
});
