'use strict';
const fs=require('node:fs'),test=require('node:test'),assert=require('node:assert/strict');
const files=require('../scripts/deploy-secure-hosting.cjs').files();
test('V4 publica exclusivamente el par activo del índice y el marcador mutable, sin versiones retiradas',()=>{
 const apps=files.filter(f=>/^js\/app\.v/.test(f));
 const html=fs.readFileSync('index.html','utf8');
 const version=html.match(/VERSION:\s*'(v4\.\d+\.\d+)-firebase'/)?.[1];
 assert.ok(version,'Falta la versión activa de V4');
 const scripts=Array.from(html.matchAll(/<script\b[^>]*\bsrc=["'](?:\.\/)?(js\/(?:app|core\/version)\.v[^"'?]+)(?:\?[^"']*)?["']/g),m=>m[1]);
 assert.deepEqual(scripts,['js/core/version.'+version+'.js','js/app.'+version+'.js']);
 assert.deepEqual(apps,[scripts[1]]);
 assert.equal(fs.readFileSync('js/core/version.js','utf8').match(/SISVENTAS_PWA_VERSION\s*=\s*'([^']+)'/)?.[1],version);
 assert.ok(files.includes('js/core/version.js'));
 assert.deepEqual(files.filter(f=>/^js\/core\/version\.v/.test(f)).sort(),apps.map(f=>f.replace('/app.','/core/version.')).sort());
});
test('las referencias de ejecución y el shell offline conservan los marcadores publicados',()=>{
 const found=new Set();
 for(const f of files.filter(p=>/\.(js|html|mjs)$/.test(p))){
  for(const [ref] of fs.readFileSync(f,'utf8').matchAll(/core\/version\.v[\d.]+\.js/g)){
   assert.ok(files.includes('js/'+ref),f+' referencia '+ref);
   found.add(f);
  }
 }
 assert.ok(found.has('index.html')&&found.has('sw.js'));
});

test('la OT registra una única implementación en el HTML y en el shell sin conexión',()=>{
 for(const name of ['sw.js','index.html']){
  const refs=fs.readFileSync(name,'utf8').match(/js\/(?:core|modules)\/ot-material-rows[^'"?]+/g);
  assert.deepEqual(refs,['js/core/ot-material-rows-model.js']);
 }
 assert.deepEqual(files.filter(x=>x.includes('ot-material-rows')),['js/core/ot-material-rows-model.js']);
});

test('un mismo módulo de cálculo para ambos lectores comerciales',()=>{
 assert.ok(!files.includes('js/v3/commercial-money.js'));
 const money=require('../js/core/commercial-money.v1');
 for(const name of ['budget','sales']){
  const model=require.resolve('../js/v3/'+name+'-read-model.js');
  require(model);
  assert.ok(require.cache[model].children.some(child=>child.exports===money));
 }
});

test('la referencia histórica de pruebas no se publica ni se precarga',()=>{
 assert.ok(!files.includes('js/app.js'));
 for(const p of files.filter(f=>/\.(js|html|mjs)$/.test(f)))assert.ok(!fs.readFileSync(p,'utf8').includes('js/app.js'),p);
 const shell=fs.readFileSync('sw.js','utf8').split('];')[0];
 for(const [,path] of shell.matchAll(/['"]\.\/([^'"?]+)(?:\?[^'"]*)?['"]/g))assert.ok(files.includes(path),path);
});
