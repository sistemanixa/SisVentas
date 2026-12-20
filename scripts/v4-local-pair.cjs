'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto'),assert=require('assert/strict'),run=require('child_process').execFileSync;
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const root=process.cwd(), [layer,server,expected,out]=process.argv.slice(2);
assert(layer&&server&&out&&/^[a-f0-9]{64}$/.test(expected),'Indicar capa, servicio, SHA del manifiesto y directorio nuevo');
assert.equal(path.resolve(__dirname,'..'),root,'Ejecutar desde la raíz del checkout');
const files=require(path.resolve('scripts/deploy-secure-hosting.cjs')).files();
const git=(...args)=>run('git',args,{maxBuffer:128*1024*1024});
const pin=git('rev-parse','HEAD').toString().trim();
assert.equal(git('status','--porcelain','--untracked-files=no').length,0,'Usar un checkout limpio');
const stream=run('git',['cat-file','--batch'],{input:files.map(x=>pin+':'+x+'\n').join(''),maxBuffer:128*1024*1024});
const data=new Map();let offset=0;
for(const file of files){
 assert(path.resolve(file).startsWith(root+path.sep)&&!file.includes('..'));
 const end=stream.indexOf(10,offset),m=stream.toString('ascii',offset,end).match(/ blob (\d+)$/);
 assert(m,file);offset=end+1;data.set(file,stream.subarray(offset,offset+=Number(m[1])));offset++;
}
assert.equal(offset,stream.length);
const clientGroupAsset='js/core/v4/client-group-commercial.js';
assert.equal(sha(JSON.stringify(files.filter(f=>f!==clientGroupAsset).sort())),
 '2d658443f8b5ae192af1e849327966a645f648d3ecf0f6740a6fe465c5a0a4a2','Revisar el inventario público antes de cambiar el corte');
assert.equal(files.filter(f=>f===clientGroupAsset).length,1,'Falta el transporte de Clientes');
for(const [file,digest] of Object.entries({'css/sv-ui.css':'99a8a561ae294b060086813a11d0799f24d18f3de08ade20f02b5bd19d93df50','js/modules/sv-ui.js':'a67f7ce5c09770dca8cb3ae5fbe1bb46c7e249cf40b5787649eca5870e62ee74'})){
 const buf=fs.readFileSync(path.join(layer,file));assert.equal(sha(buf),digest);assert(!data.has(file));data.set(file,buf);
}
const read=x=>data.get(x).toString().replace(/\r\n/g,'\n');
const html=read('index.html').replace('</head>','  <link rel="stylesheet" href="./css/sv-ui.css?v=99a8a561ae294b06">\n</head>').replace('</body>','  <script src="./js/modules/sv-ui.js?v=a67f7ce5c09770dc"></script>\n</body>');
data.set('index.html',Buffer.from(html));
const {build}=require(path.resolve('scripts/v4-offline-manifest.cjs'));
const names=[...data.keys()].sort(),r=build(names,read);
data.set('sw.js',Buffer.from(r.next));assert(!build(names,read).summary.changed);
// La campana debe llegar desde las fuentes revisadas, sin transformar el paquete.
const bell='js/modules/notifications.js',app=read('js/app.v4.0.0.js');
const urls=Array.from(html.matchAll(/<script\b[^>]*\bsrc="\.\/(js\/modules\/notifications\.js\?v=[^"]+)"/g),m=>m[1]);
assert.equal(urls.length,1,'Comprobar la carga única de la campana');
assert(r.next.includes("'./"+urls[0]+"'")&&read(bell).includes('global.toggleNotificacionesPanel=')&&
 !app.includes('function toggleNotificacionesPanel(')&&app.includes('window.svCloseBell?.()')&&
 html.includes('value="papelera"')&&read('css/app.css').includes('#sv-bell')&&
 read(bell).includes("root.addEventListener('pointermove'"),'Faltan la campana nativa, su caché o los gestos');
const manifest=names.map(n=>[n,sha(data.get(n))]);
const pins=JSON.parse(fs.readFileSync(path.join(server,'pins.json'),'utf8'));
assert.equal(sha(JSON.stringify(pins)),expected,'El servidor no coincide con el corte revisado');
for(const moduleName of ['client-group-authority-v4.js','client-group-commercial-v4.js','client-group-source-v4.js','client-scope-plan-v4.js','legacy-client-delete-plan-v4.js']){
 assert(Object.hasOwn(pins,moduleName),'Falta el módulo de Clientes '+moduleName);
}
const backend=new Map();
for(const [file,digest] of Object.entries(pins)){
 assert(/^(Dockerfile|(?:commercial-models\/)?[\w-]+(?:\.v\d+)?\.js)$/.test(file),file);
 const bytes=fs.readFileSync(path.join(server,'service',file));
 assert.equal(sha(bytes),digest,file);
 backend.set(file,bytes);
}
// Comprobar dependencias del corte elegido sin imponer un proveedor de respaldo.
for(const [name,bytes] of backend){
 if(!name.endsWith('.js'))continue;
 for(const [,dep] of bytes.toString().matchAll(/require\(\s*['"]\.\/(client-group-[\w-]+)(?:\.js)?['"]\s*\)/g))
  assert(backend.has(dep+'.js'),name+' requiere '+dep);
}
const docker=backend.get('Dockerfile').toString();
assert.deepEqual(Array.from(docker.matchAll(/^COPY (\S+) \/app\/\1$/gm),m=>m[1]).sort(),[...backend.keys()].filter(x=>x!=='Dockerfile').sort());
for(const file of backend.keys())if(file!=='Dockerfile')assert(docker.includes(pins[file]),file);
assert.equal(git('rev-parse','HEAD').toString().trim(),pin,'Cambió la revisión durante el armado');
const result={pin,worker:r.summary.fingerprint,ui:sha(JSON.stringify(manifest)),service:expected,assets:manifest,overlay:pins};
const resultBytes=JSON.stringify(result,null,2)+'\n';
const dest=path.resolve(out);
const target=path.join(fs.realpathSync(path.dirname(dest)),path.basename(dest));
const rel=path.relative(root,target);
assert(path.isAbsolute(rel)||rel.startsWith('..'+path.sep),'Destino fuera del checkout');
fs.mkdirSync(target);
for(const [part,map] of [['public',data],['cotizador',backend]]){
 for(const [name,bytes] of map){
  const f=path.join(target,part,name);
  fs.mkdirSync(path.dirname(f),{recursive:true});
  fs.writeFileSync(f,bytes,{flag:'wx'});
  assert(fs.readFileSync(f).equals(bytes),name);
 }
}
fs.writeFileSync(path.join(target,'release.json'),resultBytes,{flag:'wx'});
console.log(JSON.stringify({pin,assets:data.size,modules:backend.size-1,manifest:sha(resultBytes)}));
