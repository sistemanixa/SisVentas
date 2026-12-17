'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const fs=require('node:fs'),path=require('node:path');
const {build,page}=require('../scripts/v4-offline-manifest.cjs');
const files=require('../scripts/deploy-secure-hosting.cjs').files();
const read=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8').replace(/\r\n/g,'\n');
const current=build(files),origin='https://fixture.invalid',scope=origin+'/app/';
const absolute=u=>new URL(u,scope).href;
const worker=read('sw.js');
function runtime(){
 const events={},buckets=new Map(),loads=[],network=new Map();
 const self={registration:{scope},location:{origin},addEventListener:(k,f)=>events[k]=f,clients:{claim(){}},skipWaiting(){}};
 const caches={
  keys:async()=>[...buckets.keys()],delete:async name=>buckets.delete(name),
  async open(name){
   if(!buckets.has(name))buckets.set(name,new Map());
   const bucket=buckets.get(name);
   return {
    async addAll(requests){
     for(const req of requests){
      assert.equal(req.cache,'reload');assert.ok(req.url.startsWith(scope));
      loads.push(req.url);bucket.set(req.url,'vigente');
     }
    },
    async put(req,response){bucket.set(req.url,await response.text());}
   };
  },
  async match(req,options={}){
   const key=typeof req==='string'?absolute(req):req.url;
   for(const [name,bucket] of buckets){
    if(options.cacheName&&name!==options.cacheName)continue;
    if(bucket.has(key))return new Response(bucket.get(key));
   }
  }
 };
 vm.runInNewContext(worker,{self,caches,Request,Response,URL,fetch:async request=>{
  assert.equal(request.cache,'no-store');
  if(!network.has(request.url))throw Error('offline');
  return new Response(network.get(request.url));
 }});
 async function lifecycle(name){let work;events[name]({waitUntil:p=>work=p});await work;}
 async function request(url){
  let response,work;
  events.fetch({request:new Request(absolute(url)),respondWith:p=>response=p,waitUntil:p=>work=p});
  const result=await response;await work;return result;
 }
 return {buckets,loads,network,lifecycle,request};
}
test('Manifiesto de V4 íntegro, sin código de separación ni precarga de sesión',()=>{
 assert.equal(current.summary.changed,false,'Regenerar con node scripts/v4-offline-manifest.cjs --write');
 const shell=current.inventory.filter(row=>row.kind==='shell').map(row=>row.url);
 for(const p of ['index.html','personal-finance.html'])for(const url of page(read(p)))assert.ok(shell.includes(url),url);
 assert.ok(shell.includes('./js/core/sale-economics-model.v1.js'));
 assert.equal(shell.some(url=>url.includes('purchase-split-model')),false);
 assert.ok(current.inventory.some(row=>row.file==='js/modules/purchase-orders.js'&&row.kind==='session'));
 assert.throws(()=>page('<script src="js/a.js"></script><script src="./js/a.js?v=2"></script>'),/duplicado/);
 assert.throws(()=>build(files,p=>p==='sw.js'?worker.replace('const SHELL = [',"const SHELL = ['./js/dinamico-nuevo.js',"):read(p)),/Revisar recurso previo/);
 assert.throws(()=>build(files.filter(p=>p!=='js/core/sale-economics-model.v1.js')),/no publicado/);
});
test('Misma versión nominal con cambios en el editor o Compras produce otra generación',()=>{
 for(const p of ['js/modules/product-url-import.js','js/modules/purchase-orders.js']){
  const change=build(files,name=>read(name)+(name===p?'\n':''));
  assert.equal(change.summary.changed,true);
  assert.notEqual(change.summary.fingerprint,current.summary.fingerprint);
  assert.equal(build(files,name=>name==='sw.js'?change.next:read(name)+(name===p?'\n':'')).summary.changed,false);
 }
});
test('Instalación, apertura sin red y actualización no cruzan cachés con idéntica URL',async()=>{
 const x=runtime(),asset=current.inventory.find(row=>row.file==='js/modules/product-url-import.js').url;
 const lazy=current.inventory.find(row=>row.file==='js/modules/purchase-orders.js').url;
 const previous='sisventas-v4.0.0';
 x.buckets.set(previous,new Map([[absolute(asset),'viejo'],[absolute(lazy),'anterior']]));
 x.buckets.set('pdf-temporal',new Map());
 await x.lifecycle('install');
 assert.equal(x.loads.length,current.summary.shell);assert.equal(new Set(x.loads).size,x.loads.length);
 assert.equal(await (await x.request(asset)).text(),'vigente');
 assert.equal((await x.request(lazy)).type,'error');
 assert.equal((await x.request(asset+'&otra=1')).type,'error');
 await x.lifecycle('activate');
 assert.ok(!x.buckets.has(previous));assert.ok(x.buckets.has('pdf-temporal'));
 x.network.set(absolute(lazy),'Compras actual');assert.equal(await (await x.request(lazy)).text(),'Compras actual');
 x.network.clear();assert.equal(await (await x.request(lazy)).text(),'Compras actual');
 assert.equal(await x.request('js/core/version.js?_v=123'),undefined);
 assert.equal(await x.request('index.html?_version_fallback=123'),undefined);
});

test('licencias de texto toleran CRLF sin excluir cambios reales del inventario',()=>{
 const names=files.filter(file=>/\/LICENSE(?:-library)?$/.test(file));
 assert.ok(names.includes('js/vendor/pdfjs/LICENSE'));
 assert.ok(names.includes('js/vendor/zxing/LICENSE-library'));
 const edited=build(files,file=>read(file)+(names.includes(file)?'\nCambio de licencia de ensayo':''));
 assert.notEqual(edited.summary.fingerprint,current.summary.fingerprint);
 for(const file of names){
  const row=current.inventory.find(entry=>entry.file===file);
  assert.equal(row.bytes,Buffer.byteLength(read(file)));
  assert.notEqual(edited.inventory.find(entry=>entry.file===file).sha256,row.sha256);
 }
});