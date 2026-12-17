'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
test('editor de productos: arrancar sin red no reutiliza el importador anterior',async()=>{
 const origin='https://fixture.invalid',base='./js/modules/product-url-import.js',old=base+'?v=3.23.4';
 const scripts=[...read('index.html').matchAll(/<script\s+src="([^"]+)"/g)].map(m=>m[1]).filter(s=>s.startsWith(base));
 a.equal(scripts.length,1);
 const url=s=>new URL(s,origin).href,entries=new Map([[url(old),'anterior']]),events={},requests=[],fallback=[];
 let shell,task;
 const self={registration:{scope:origin+'/'},location:{origin},addEventListener:(k,fn)=>events[k]=fn,skipWaiting(){}};
 const caches={open:async()=>({addAll:async files=>{shell=files.map(r=>{a.equal(r.cache,'reload');return '.'+r.url.slice(origin.length);}).filter(s=>s.startsWith(base));}}),
  match:async(req,opt)=>{fallback.push(opt.ignoreSearch);const value=entries.get(req.url);if(value)return new Response(value);}};
 vm.runInNewContext(read('sw.js'),{self,caches,URL,Request,Response,fetch:async req=>{requests.push(req.cache);throw Error('offline');}});
 events.install({waitUntil:p=>task=p});await task;
 a.deepEqual(Array.from(shell),scripts);
 const offline=()=>{events.fetch({request:new Request(url(scripts[0])),respondWith:p=>task=p});return task;};
 a.equal((await offline()).type,'error','el importador viejo no debe responder por el editor actualizado');
 a.match(scripts[0],/\?v=4\./);
 const current=read(base);entries.set(url(shell[0]),current);
 a.equal(await (await offline()).text(),current);
 a.deepEqual(fallback,[false,false]);
 a.deepEqual(requests,['no-store','no-store']);
});
