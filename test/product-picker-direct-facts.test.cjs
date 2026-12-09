'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {createHash,webcrypto}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const vm=require('node:vm');
const facts=require('../js/core/product-picker-direct-facts');
const direct=require('../js/core/product-picker-direct-source');
const transport=require('../js/core/product-picker-firebase-rest');
const {compareKeys}=require('../js/core/firebase-key-order.v1');
const money=require('../js/core/commercial-money.v1');
const context=vm.createContext({SVCommercialMoney:money});
vm.runInContext(readFileSync(join(__dirname,'../js/core/product-picker-quote.v1.js'),'utf8'),context);
const quoteProduct=(...args)=>{
  context.fixture=JSON.stringify(args);
  return vm.runInContext('SVProductPickerQuote.quoteProduct(...JSON.parse(fixture))',context);
};
const sha=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const hash='a'.repeat(64),lane='sv_product_picker_search/v1';
const sale={consumer:'venta',productKey:'prod_p',context:{authority:{uid:'actor',epoch:1},options:{documentId:'draft',operation:'create',currency:'ARS'}}};
function fixture(){
  const product={codigo:'P',compraARS:40,nombre:'Producto',unidad:'Unidad',ventaARS:129};
  const authority={allowed:true,uid:'actor',epoch:1,revision:2,role:'admin'};
  const permission={indiceVersion:2,indiceRevision:2,indiceModulos:{venta:true,presupuesto:true,asistente:true,kits:true},acciones:{}};
  const paths=[];let receiveTime=10;
  const values={
    'sv_chat_roles/actor':{activo:true,rol:'admin'},'sv_permisos/admin':permission,
    'sisventas/productos/prod_p':product,'sisventas/config/tipoCambio':{oficial:1000,blue:1000},
    'sisventas/config/preferencias':{},
    [lane+'/config']:{schema:1,ready:true,generation:'one',modelHash:hash},
    [lane+'/rows/prod_p']:{productKey:'prod_p',active:true,sourceHash:sha(product)},
    [lane+'/identities/'+sha('codigo:P')]:{prod_p:true}
  };
  const user={uid:'actor',getIdToken:async()=> 'fixture-token'};
  const getUser=()=>user;
  const firebase=transport.create({databaseURL:'https://fixture.invalid',getUser,now:()=>++receiveTime,fetch:async href=>{
    const url=new URL(href),path=url.pathname.slice(1,-5);
    assert.equal(url.searchParams.get('auth'),'fixture-token');
    paths.push(path);
    return Response.json((typeof values[path]==='function'?values[path]():values[path])??null);
  }});
  const ports=facts.create({getUser,currentAuthority:()=>authority,quoteProduct,
    subtle:webcrypto.subtle,modelHash:hash});
  const source=direct.create({firebase,...ports,compareKeys,modelHashes:{internal:hash}});
  return {source,paths,values,permission};
}
test('Firebase REST directo conserva el precio canónico y el costo verificado',async()=>{
  const {source,paths}=fixture();
  const dto=await source.verify(sale);
  assert.deepEqual(dto.quote,{amount:129,currency:'ARS',basis:'unit-sale'});
  assert.deepEqual(dto.incorporation,{itemType:'product',cost:{state:'known',unitARS:40,version:1,origin:'catalogo_verificado'}});
  assert.equal(paths.filter(path=>path==='sisventas/productos/prod_p').length,2);
  assert.equal(dto.checkedAt,10+paths.length);
  assert.equal(paths.some(path=>path.includes('sv_access_resets')),false);
});
test('bucket ausente, índice sin evidencia o proyección desactualizada fallan cerrados',async()=>{
  for(const [path,value,code] of [
    [lane+'/identities/'+sha('codigo:P'),null,'REVIEW'],
    [lane+'/config',{schema:1,ready:false,generation:'one',modelHash:hash},'NOT_READY'],
    [lane+'/rows/prod_p',{productKey:'other',active:true,sourceHash:'stale'},'REVIEW']
  ]){
    const {source,values,paths}=fixture();
    values[path]=value;
    await assert.rejects(source.verify(sale),{code:'SV_PRODUCT_PICKER_'+code});
    assert.equal(paths.includes('sisventas/config/tipoCambio'),false);
  }
});
test('el precio fresco se admite aunque no se haya reescrito el hash de la proyección',async()=>{
  const {source,values}=fixture();
  values['sisventas/productos/prod_p'].ventaARS=139;
  assert.equal((await source.verify(sale)).quote.amount,139);
});
test('un cambio del producto o la cotización durante la verificación invalida el resultado',async()=>{
  const productCase=fixture(),product=productCase.values['sisventas/productos/prod_p'];
  let count=0;
  productCase.values['sisventas/productos/prod_p']=()=>++count===1?product:{...product,ventaARS:139};
  await assert.rejects(productCase.source.verify(sale),{code:'SV_PRODUCT_PICKER_CHANGED'});
  const fxCase=fixture();count=0;
  fxCase.values['sisventas/config/tipoCambio']=()=>({oficial:++count===1?1000:1100});
  await assert.rejects(fxCase.source.verify(sale),{code:'SV_PRODUCT_PICKER_CHANGED'});
});
test('los marcadores canónicos de mano de obra alcanzan flags legacy y categorías',async()=>{
  for(const flags of [{esManoObra:1},{esManoDeObra:'true'},{catId:'Mano de obra'}]){
    const {source,values}=fixture();
    Object.assign(values['sisventas/productos/prod_p'],flags);
    assert.equal((await source.verify(sale)).incorporation.itemType,'labor');
  }
});
test('una acción negada impide leer el producto original',async()=>{
  const {source,permission,paths}=fixture();
  permission.acciones.ventas={crear:false};
  await assert.rejects(source.verify(sale),{code:'SV_PRODUCT_PICKER_DENIED'});
  assert.deepEqual(paths,['sv_chat_roles/actor','sv_permisos/admin']);
});
test('captura perfil y permiso en paralelo y rechaza discrepancias antes de leer el producto',async()=>{
  const user={uid:'actor'},authority={allowed:true,uid:'actor',epoch:1,revision:2,role:'admin'};
  const {capture}=facts.create({getUser:()=>user,currentAuthority:()=>authority,quoteProduct,subtle:webcrypto.subtle,modelHash:hash});
  let releaseProfile,releasePermission;
  const profile=new Promise(resolve=>{releaseProfile=resolve;});
  const permission=new Promise(resolve=>{releasePermission=resolve;});
  const paths=[];
  const task=capture({consumer:sale.consumer,context:sale.context,signal:new AbortController().signal,read(path){
    paths.push(path);
    return path==='sv_chat_roles/actor'?profile:permission;
  }});
  assert.deepEqual(paths,['sv_chat_roles/actor','sv_permisos/admin']);
  releasePermission({value:{indiceVersion:2,indiceRevision:2,indiceModulos:{venta:true}}});
  releaseProfile({value:{activo:true,rol:'administrativo'}});
  await assert.rejects(task,{code:'SV_PRODUCT_PICKER_DENIED'});
});
test('un alias conocido se relee y no se redirige silenciosamente al producto canónico',async()=>{
  const {source,values,paths}=fixture();
  const product=values['sisventas/productos/prod_p'];
  values['sisventas/productos/legacy']=product;
  values[lane+'/rows/legacy']={productKey:'legacy',active:true,sourceHash:sha(product)};
  values[lane+'/identities/'+sha('codigo:P')]={legacy:true,prod_p:true};
  await assert.rejects(source.verify({...sale,productKey:'legacy'}),{code:'SV_PRODUCT_PICKER_REVIEW'});
  assert.equal(paths.includes('sisventas/productos/prod_p'),true);
  assert.equal((await source.verify(sale)).selection.productKey,'prod_p');
});
test('el binding comercial conserva cero real y ausencia, y rechaza metadatos abiertos',()=>{
  const known={itemType:'product',cost:{state:'known',unitARS:0,version:1,origin:'catalogo_verificado'}};
  assert.deepEqual(facts.bindSale({checkedAt:9},known),known);
  assert.deepEqual(facts.bindSale({checkedAt:11},{itemType:'labor',cost:{state:'pending'}}),{itemType:'labor',cost:{state:'pending'}});
  assert.throws(()=>facts.bindSale({},known,{itemType:'labor'}),{code:'SV_PRODUCT_PICKER_REVIEW'});
  assert.throws(()=>facts.bindSale({},{...known,cost:{state:'pending',unitARS:0}}),{code:'SV_PRODUCT_PICKER_REVIEW'});
  assert.throws(()=>facts.bindSale({},{...known,cost:{...known.cost,checkedAt:1}}),{code:'SV_PRODUCT_PICKER_REVIEW'});
});
