'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const Source=require('../cotizador/product-picker-source'),HTTP=require('../cotizador/product-picker-http'),M=require('../cotizador/product-picker-search-model'),Quote=require('../cotizador/commercial-models/product-picker-quote.v1');
const Remote=require('../js/core/product-picker-remote'),Core=require('../js/core/product-picker'),Bindings=require('../js/core/product-picker-bindings');
const {compareKeys}=require('../cotizador/commercial-models/firebase-key-order.v1');
function fixture(){
 const actor={uid:'fixture-user',claims:{uid:'fixture-user'}},state=new Map(),added=[],calls=[];
 const product={codigo:'TEST-732RF',nombre:'Teclado sintético 732rf',unidad:'Unidad',activo:true,ventaARS:500,compraARS:100,proveedores:[{proveedorKey:'supplier',nombre:'Proveedor ficticio',precio:129,url:'https://supplier.invalid/item'}]};
 const permission={indiceVersion:2,indiceRevision:9,indiceModulos:{ordenes:true,productos:true},acciones:{ordenes:{editar:true}}};
 state.set('sv_chat_roles/'+actor.uid,{activo:true,rol:'administrativo'});state.set('sv_permisos/administrativo',permission);
 state.set('sisventas/productos/prod_fixture',product);state.set('sisventas/proveedores/supplier',{nombre:'Proveedor ficticio',activo:true,pais:'Argentina'});
 state.set('sisventas/config/tipoCambio',{oficial:1000,dolarConversion:'oficial'});state.set('sisventas/config/preferencias',{});
 state.set(M.ROOT+'/config',{schema:1,ready:true,generation:'fixture',modelHash:M.digest({schema:1,fields:M.FIELDS,normalization:'v16-all-substring-stopwords-ngram3'})});
 const row=M.project('prod_fixture',product);state.set(M.ROOT+'/rows/prod_fixture',row);for(const g of M.grams(row))state.set(M.ROOT+'/grams/'+g+'/prod_fixture',true);
 const read=async p=>structuredClone(state.get(p)??null);
 const queryIndex=async(p,q)=>Object.fromEntries([...state].filter(([k])=>k.startsWith(p+'/')&&!k.slice(p.length+1).includes('/')).map(([k,v])=>[k.slice(p.length+1),v]).filter(([k])=>!q.startAt||compareKeys(k,q.startAt)>=0).sort(([a],[b])=>compareKeys(a,b)).slice(0,q.limitToFirst));
 const source=Source.create({read,readAsUser:async(p,a)=>{assert.equal(a,actor);assert(p.startsWith('sisventas/productos/'));return read(p);},queryIndex,queryProductsAsUser:async(field,value,a,limit)=>{assert.equal(a,actor);return Object.fromEntries([...state].filter(([k,v])=>k.startsWith('sisventas/productos/')&&v[field]===value).map(([k,v])=>[k.split('/').pop(),v]).slice(0,limit));},verifyActor:async a=>assert.equal(a,actor),quoteProduct:Quote.quoteProduct,cursorKey:Buffer.alloc(32,7),now:()=>100000});
 const http=HTTP.create({authorize:async req=>{assert.equal(req.headers.Authorization,'Bearer synthetic');return actor;},source});
 const remote=Remote.create({baseUrl:'http://127.0.0.1:9999',projectContext:(_c,v)=>structuredClone(v),headers:async h=>({...h,Authorization:'Bearer synthetic'}),fetchImpl:async(url,init)=>{const body=JSON.parse(init.body);calls.push(body);try{return Response.json(await http.handle({method:init.method,url,headers:init.headers,signal:init.signal},body));}catch(e){return Response.json({code:e.code},{status:e.statusCode||500});}}});
 let context={documentId:'new',providerKey:'supplier'},epoch=1;
 const picker=Core.createProductPicker({source:remote,quotePolicyByConsumer:{'compra-manual':{quotePolicy:'required',currencies:['ARS'],bases:['unit-cost']}},incorporationByConsumer:{'compra-manual':(item,detail,options)=>Bindings.manual(item,detail,options.providerKey)}}).openProductPicker({consumer:'compra-manual',captureContext:()=>({allowed:true,epoch}),getContext:()=>context,onAdd:(item,line)=>added.push({item,line})});
 return {picker,product,permission,state,added,calls,setContext:v=>context=v,retire:()=>epoch++,remote};
}
async function choose(f){const results=await f.picker.search('732rf');assert.equal(results.items.length,1);return f.picker.select(results.items[0].resultRef);}
test('real manual backend DTO traverses HTTP Remote Core and binding for administrative supplier context',async()=>{
 const f=fixture(),first=await choose(f);assert.equal(first.status,'review');assert.equal(first.review.current.amount,129);assert.equal(f.added.length,0);
 assert.equal((await f.picker.acceptReview(first.reviewRef)).status,'added');assert.equal(f.added.length,1);assert.deepEqual(f.added[0].line,{productoKey:'prod_fixture',codigo:'TEST-732RF',descripcion:'Teclado sintético 732rf',unidad:'Unidad',cantidadOrdenada:1,cantidadRecibida:0,costoUnitario:129});
 assert.equal(f.added[0].item.selection.offerKey,undefined);assert(f.calls.filter(r=>r.productKey).every(r=>!Object.hasOwn(r,'offerKey')));
});
test('a later price requires new consent; zero or absent supplier cost never adds',async()=>{
 const f=fixture(),first=await choose(f);f.product.proveedores[0].precio=139;const changed=await f.picker.acceptReview(first.reviewRef);assert.equal(changed.status,'review');assert.equal(changed.review.current.amount,139);assert.equal(f.added.length,0);assert.equal((await f.picker.acceptReview(changed.reviewRef)).status,'added');assert.equal(f.added[0].line.costoUnitario,139);
 for(const cost of [0,undefined]){const g=fixture(),review=await choose(g);g.product.proveedores[0].precio=cost;await assert.rejects(g.picker.acceptReview(review.reviewRef));assert.equal(g.added.length,0);}
});
test('foreign supplier, duplicate offers and revoked edit action reject before incorporation',async()=>{
 for(const mutate of [f=>f.product.proveedores[0].proveedorKey='foreign',f=>f.product.proveedores.push({...f.product.proveedores[0]}),f=>f.permission.acciones.ordenes.editar=false]){const f=fixture(),review=await choose(f);mutate(f);await assert.rejects(f.picker.acceptReview(review.reviewRef));assert.equal(f.added.length,0);}
});
test('changed document supplier or session discards captured selection without incorporation',async()=>{
 for(const mutate of [f=>f.setContext({documentId:'new',providerKey:'foreign'}),f=>f.retire()]){const f=fixture(),review=await choose(f);mutate(f);assert.equal((await f.picker.acceptReview(review.reviewRef)).status,'discarded');assert.equal(f.added.length,0);}
});

test('real Source HTTP Remote preserves closed provider-missing code while search remains visible',async()=>{const f=fixture();const page=await f.picker.search('732rf');assert.equal(page.items.length,1);f.product.proveedores[0].proveedorKey='foreign';await assert.rejects(f.picker.select(page.items[0].resultRef),{code:'SV_PRODUCT_PICKER_PROVIDER_MISSING'});assert.equal(f.added.length,0);});
test('linked supplier missing or zero cost returns null via real backend transport without substituting PVP',async()=>{for(const price of [0,null]){const f=fixture();if(price===null)delete f.product.proveedores[0].precio;else f.product.proveedores[0].precio=price;const result=await f.remote.verify({consumer:'compra-manual',context:{options:{documentId:'new',providerKey:'supplier'}},productKey:'prod_fixture'});assert.equal(result.quote,null);assert.deepEqual(result.incorporation,{providerKey:'supplier'});assert.equal(f.added.length,0);}});
test('linked out-of-stock offer remains selectable but ambiguity and inactive supplier do not',async()=>{const f=fixture();const initial=await f.picker.search('732rf');f.product.proveedores[0].disponibilidadProveedor='sin_stock';assert.equal((await f.picker.select(initial.items[0].resultRef)).status,'review');for(const mutate of [x=>x.product.proveedores.push({...x.product.proveedores[0]}),x=>x.state.get('sisventas/proveedores/supplier').activo=false]){const g=fixture();mutate(g);await assert.rejects(choose(g));assert.equal(g.added.length,0);}});
