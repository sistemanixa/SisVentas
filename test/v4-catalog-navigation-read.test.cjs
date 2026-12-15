'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function fixture(status=200){
 const src=fs.readFileSync(require.resolve('../js/public-catalog.js'),'utf8');
 const urls=[],nav={},ctx={idsPromise:null,AbortSignal,host:{querySelector:()=>nav},cache:new Map(),base:'https://fixture.invalid/catalog',view:1,href:k=>k,fetch:async url=>{
  urls.push(url);const index=url.endsWith('_index.json'),code=index?200:status;
  return {status:code,ok:code===200,json:async()=>index?{a:true,b:true}:{title:'demo'}};
 }};
 vm.runInNewContext(src.slice(src.indexOf(' async function read('),src.indexOf(' const cartIcon='))+'\n'+src.split('\n').find(x=>x.startsWith(' async function navigation('))+'\nthis.load=product;',ctx);
 return {ctx,urls,nav};
}
test('dos enlaces de navegación a un solo vecino comparten una lectura',async()=>{
 const {ctx,urls,nav}=fixture();await ctx.navigation('a',1);
 a.equal(urls.filter(x=>x.endsWith('/b.json')).length,1);
 a.match(nav.innerHTML,/data-product-previous/);a.match(nav.innerHTML,/data-product-next/);
});
for(const status of [403,503])test('un fallo '+status+' permite una nueva consulta sin reutilizar el fallo',async()=>{
 const {ctx,urls}=fixture(status);
 const r=await Promise.allSettled([ctx.load('a'),ctx.load('a'),ctx.load('b')]);
 a.ok(r.every(x=>status===403?x.value===null:x.status==='rejected'));a.equal(urls.length,2);
 await Promise.allSettled([ctx.load('a')]);a.equal(urls.length,3);a.equal(ctx.cache.size,0);
});