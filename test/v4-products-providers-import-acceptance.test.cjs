'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{webcrypto}=require('node:crypto');
const {load}=require('./helpers/app-functions.cjs'),Providers=require('../js/core/provider-writes');
test('V4-11 ficha y GuardedWrites reales conservan recepción y precio de otro proveedor intercalados',async()=>{
 const product={nombre:'Antes',codigo:'P',proveedores:[{nombre:'Uno',precio:10},{nombre:'Dos',precio:20}]},tree={product:structuredClone(product),inventory:{general:5,revision:1},sale:{items:[{cod:'P',qty:1,costo:10}],total:100,comision:8,pagos:20}};
 const financial=structuredClone(tree.sale),writes=[];const c={currentRole:'admin',currentUserUid:'u',fbAuth:{currentUser:{uid:'u'}},PERMISOS_ROLES:{admin:{indiceRevision:1}},fbDB:{},FB_PATHS:{productos:'sisventas/productos'},fbRef:(_db,p)=>p,fbGet:async()=>({val:()=>structuredClone(tree.product)}),fbRunTransaction:async(p,apply)=>{
  assert.equal(p,'sisventas/productos/p');tree.inventory={general:7,revision:2};tree.product.proveedores[1].precio=25;
  const value=apply(structuredClone(tree.product));assert.ok(value);tree.product=value;writes.push(p);return {committed:true,snapshot:{val:()=>structuredClone(value)}};
 }};c.window=c;load(c,['productoPersistirGuardar']);vm.runInContext(fs.readFileSync(require.resolve('../js/core/guarded-writes'),'utf8'),c);
 const result=await c.productoPersistirGuardar({...structuredClone(product),fbKey:'p',nombre:'Después'},{...structuredClone(product),fbKey:'p'});
 assert.equal(result.nombre,'Después');assert.equal(result.proveedores[1].precio,25);assert.equal(result.proveedores[0].precio,10);assert.deepEqual(tree.inventory,{general:7,revision:2});assert.deepEqual(tree.sale,financial);assert.deepEqual(writes,['sisventas/productos/p']);
});
test('V4-26 lote y ficha reales escriben hojas propias sin reemplazar precio ni referencias históricas',async()=>{
 const tree={sisventas:{proveedores:{a:{nombre:'A',monedaPrecios:'USD',web:'https://a.invalid'},b:{nombre:'B',monedaPrecios:'ARS',precio:25}},ventas:{v:{proveedor:'A',costo:7.13,comision:8.27,pagos:20.15}}},sv_catalogo_proveedores:{a:{nombre:'A',monedaPrecios:'USD'}}};
 const before=structuredClone(tree),patches=[],root={fbDB:{},fbRef:()=> '/',fbUpdate:async(_r,patch)=>{patches.push(patch);for(const [p,v]of Object.entries(patch)){const parts=p.split('/');let target=tree;for(const k of parts.slice(0,-1))target=target[k]??={};if(v===null)delete target[parts.at(-1)];else target[parts.at(-1)]=structuredClone(v);}}};
 await Promise.all([Providers.batch(root,[{fbKey:'a',changes:{nombre:'A nueva'}}]),Providers.update(root,'a',{web:'https://new.invalid'})]);
 assert.equal(patches.length,2);assert.equal(tree.sisventas.proveedores.a.nombre,'A nueva');assert.equal(tree.sisventas.proveedores.a.web,'https://new.invalid');assert.equal(tree.sisventas.proveedores.a.monedaPrecios,'USD');assert.deepEqual(tree.sisventas.proveedores.b,before.sisventas.proveedores.b);assert.deepEqual(tree.sisventas.ventas,before.sisventas.ventas);
 assert.equal(tree.sv_catalogo_proveedores.a.nombre,'A nueva');assert.equal(tree.sv_catalogo_proveedores.a.web,'https://new.invalid');
 const count=patches.length;await assert.rejects(Providers.batch(root,[{fbKey:'a',changes:{nombre:'X'}},{fbKey:'a',remove:true}]));assert.equal(patches.length,count);
});
test('V4-53 analizar imagen repetida sólo propone, conserva SHA y rechaza lectura incompleta sin alta',async()=>{
 const requests=[],forbidden=[],module={exports:{}},c={module,TextDecoder,TextEncoder,Uint8Array,crypto:webcrypto,btoa,Date,window:null,SVServiceAuth:{headers:async x=>x},fetch:async(_url,options)=>{requests.push(JSON.parse(options.body));return {ok:true,json:async()=>({content:[{text:'{"items":[{"id":0,"unit":12.13,"currency":"USD","qty":2}]}'}]})};},fbPush:()=>forbidden.push('push'),fbUpdate:()=>forbidden.push('update')};c.window=c;
 vm.runInNewContext(fs.readFileSync(require.resolve('../js/modules/purchase-pdf-import'),'utf8'),c);
 const api=module.exports,file={name:'fixture.jpg',size:4,arrayBuffer:async()=>Uint8Array.from([255,216,255,217]).buffer},rows=[{code:'P',description:'Ficticio',provider:'Proveedor ficticio',usd:10}],before=structuredClone(rows);
 await assert.rejects(api.analyze({...file,size:file.size+1},rows),/PDF o imagen/);assert.equal(requests.length,0);
 const first=await api.analyze(file,rows),second=await api.analyze({...file,name:'renamed.jpg'},rows);
 assert.equal(first.document.id,second.document.id);assert.equal(first.results[0].unit,12.13);assert.equal(first.results[0].currency,'USD');assert.deepEqual(rows,before);assert.equal(requests.length,2);assert.deepEqual(forbidden,[]);
 assert.throws(()=>api.parseResult('{"items":[',rows));assert.throws(()=>api.parseResult('{"items":[{"id":0},{"id":0}]}',rows));assert.equal(api.parseResult('{"items":[{"id":0,"unit":"12,13","currency":"USD"}]}',rows)[0].unit,null);
});

test('V4-53 PDF con texto se analiza localmente sin subir el documento',async()=>{
 const bytes=require('./helpers/purchase-example-pdf.cjs')(['P1 Unit price USD 12,13']);
 const rows=[{code:'P1',usd:10}],input={name:'documento.pdf',size:bytes.length,arrayBuffer:async()=>new Uint8Array(bytes).buffer};
 const original=global.fetch;
 let calls=0;
 global.fetch=async()=>{calls++;throw Error('unexpected fetch')};
 try{
  const {analyze}=require('../js/modules/purchase-pdf-import');
  const result=await analyze(input,rows);
  assert.equal(result.results[0].unit,12.13);
  assert.equal(result.results[0].currency,'USD');
  assert.equal((await analyze({...input,name:'copia.pdf'},rows)).document.id,result.document.id);
  assert.deepEqual(rows,[{code:'P1',usd:10}]);
  assert.equal(calls,0);
 }finally{global.fetch=original;}
});
