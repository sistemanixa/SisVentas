'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {isBuiltin}=require('node:module'),{isDeepStrictEqual}=require('node:util'),vm=require('node:vm');
const {build}=require('../scripts/build-purchase-projections.cjs');
const read=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8').replaceAll('\r\n','\n');
const bundle=read('js/core/purchase-canonical-projections.v1.js');
function imports(text){
 return [...text.matchAll(/\b(?:require|import)\s*\(\s*([^)]*)\)/g)].map(m=>{
  const literal=m[1].match(/^(['"])([^'"]+)\1\s*$/);
  a.ok(literal,'Dependencia dinámica sin revisar '+m[1]);return literal[2];
 });
}
test('38 fuentes fijadas, sin dependencias transitivas omitidas ni util fuera de cuentas',()=>{
 a.equal(build(),bundle);
 const ids=require('../scripts/lib/purchase-canonical-projections.sources.json').map(x=>x.path);
 const blocks=bundle.split(/^(?:const definitions=\{|\},)"([^"]+)":function\(module,exports,require\)\{\n/m);
 const found=[],util=[];
 for(let i=1;i<blocks.length;i+=2){
  const id=blocks[i];found.push(id);
  for(const r of imports(blocks[i+1])){
   if(r==='crypto'||r==='node:crypto')continue;
   if(r==='node:util'){util.push(id);continue;}
   a.ok(r.startsWith('.'),r);
   const local=path.posix.join(path.posix.dirname(id),r);
   a.ok(ids.includes(/\.(js|cjs)$/.test(local)?local:local+'.js'),id+' → '+r);
  }
 }
 a.deepEqual(found,ids);
 a.deepEqual(util,Array(2).fill('cotizador/client-account-projections.js'));
});
test('comparador privado del UMD conserva tipos, orden de listas y presencia de claves',()=>{
 const i=bundle.indexOf('  function isDeepStrictEqual(left,right){'),j=bundle.indexOf('  return {isDeepStrictEqual};',i);
 a.ok(i>=0&&j>i);
 const equal=vm.runInNewContext('('+bundle.slice(i,j)+')');
 for(const [l,r] of [[{a:1,b:[{y:2,x:1}]},{b:[{x:1,y:2}],a:1}],[{a:undefined},{}],[null,0],[-0,0],[[],{}],[[1,2],[2,1]],[{p:1},{p:'1'}],[[,1],[undefined,1]],[{saldo:0},{saldo:false}]]){
  a.equal(equal(l,r),isDeepStrictEqual(l,r));
 }
});
const base=path.join(__dirname,'../cotizador');
function copies(){
 const files=new Set();
 for(const l of read('cotizador/Dockerfile').split('\n').filter(l=>l.startsWith('COPY '))){
  const items=l.trim().split(/\s+/).slice(1),dest=items.pop();
  for(const n of items){
   const leaves=n.endsWith('/')?fs.readdirSync(path.join(base,n)):n==='package*.json'?['package.json']:[n];
   for(const f of leaves)files.add(path.posix.join(dest,path.posix.basename(f)));
  }
 }
 return files;
}
const dependencies=new Map();
function closure(files,roots){
 const seen=new Set(),pkg=require('../cotizador/package.json');
 function visit(f){
  if(seen.has(f))return;
  a.ok(files.has(f),'Falta COPY de '+f);seen.add(f);
  if(f.endsWith('.json'))return;
  if(!dependencies.has(f))dependencies.set(f,imports(read('cotizador/'+f)));
  for(const r of dependencies.get(f)){
   if(isBuiltin(r))continue;
   if(!r.startsWith('.')){
    const name=r.split('/').slice(0,r.startsWith('@')?2:1).join('/');
    a.ok(Object.hasOwn(pkg.dependencies,name),f+' → '+r);continue;
   }
   const p=path.posix.join(path.posix.dirname(f),r);
   const target=[p,p+'.js',p+'.json',p+'/index.js'].find(x=>fs.statSync(path.join(base,x),{throwIfNoEntry:false})?.isFile());
   a.ok(target,f+' → '+r);visit(target);
  }
 }
 roots.forEach(visit);return seen;
}
test('Docker local cierra importaciones del arranque y workers, falla si falta una transitiva',()=>{
 a.equal(require('../cotizador/package.json').scripts.start,'node index.js');
 const files=copies(),start=closure(files,['index.js']),all=closure(files,[...files].filter(f=>f.endsWith('.js')));
 console.log('Docker local',start.size,all.size);
 a.equal(files.has('ot-stock-link-trial-v4.js'),false);
 for(const leaf of ['ot-stock-origin-v4.js','ot-stock-wire-v4.js','payment-snapshot.js','labor-guard.js','client-account-projections.js']){
  a.ok(start.has(leaf));files.delete(leaf);
  a.throws(()=>closure(files,['index.js']),e=>e.message.includes('Falta COPY de '+leaf));
  files.add(leaf);
 }
 a.deepEqual(closure(files,['index.js']),start);
});

test('cada módulo de servidor copiado, incluso sin montar, tiene sus dependencias locales',()=>{
 const files=copies(),modules=[...files].filter(name=>/\.[cm]?js$/.test(name));
 const all=closure(files,modules);
 for(const n of ['purchase-commercial-issuer.js','purchase-commercial-projector.js','purchase-commercial-projections.js','client-account-documents.js','client-account-projections.js']){
  a.ok(all.has(n),'Falta '+n);
 }
 a.equal(modules.every(n=>all.has(n)),true);
});
