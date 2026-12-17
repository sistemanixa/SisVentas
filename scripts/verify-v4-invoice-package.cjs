'use strict';
// Run from a clean V4 checkout. Only stages files in a new private temp directory.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {execFileSync}=require('node:child_process'),assert=require('node:assert/strict'),vm=require('node:vm');
const source=process.cwd(),expectedCommit=process.argv[2],destination=process.argv[3];
assert.match(expectedCommit,/^[0-9a-f]{40}$/);
assert.ok(path.isAbsolute(destination)&&!fs.existsSync(destination),'Nuevo destino absoluto fuera de la fuente');
const {stage,MANIFEST,VENDOR_MANIFEST,requires:imports}=require(path.join(source,'scripts/stage-guarded-invoice-function.cjs'));
const opts={source,expectedCommit,destination};
const a=stage({...opts,apply:true}),b=stage({...opts,destination:destination+'-repeat',apply:true});
const names=new Set([MANIFEST,...a.manifest.files.map(f=>f.path)]);
const read=(root,name)=>fs.readFileSync(path.join(root,name));
const hash=(v,algorithm='sha256')=>crypto.createHash(algorithm).update(v).digest('hex');
const git=execFileSync('git',['--no-replace-objects','ls-tree','-r',expectedCommit,'--','cloud-functions/emitir-factura','cotizador'],{encoding:'utf8',maxBuffer:32*1024*1024});
const blobs=new Map(git.trimEnd().split('\n').map(row=>{const [meta,key]=row.split('\t');return [key,meta.split(' ')[2]]}));
assert.equal(a.manifestSha256,b.manifestSha256);
assert.equal(hash(read(destination,MANIFEST)),a.manifestSha256);
for(const dir of [a.destination,b.destination]){
 const paths=fs.readdirSync(dir,{recursive:true,withFileTypes:true}).filter(e=>!e.isDirectory()).map(e=>path.relative(dir,path.join(e.parentPath,e.name)).split(path.sep).join('/'));
 assert.deepEqual(new Set(paths),names);
 for(const name of paths)assert.deepEqual(read(dir,name),read(destination,name),name);
}
const vendor=JSON.parse(read(destination,VENDOR_MANIFEST));
assert.equal(vendor.sourceCommit,expectedCommit);
assert.deepEqual(vendor.files,a.manifest.files.filter(f=>f.source?.startsWith('cotizador/')));
const modules=new Set();
for(const f of a.manifest.files){
 const buf=read(destination,f.path);
 assert.equal(buf.length,f.bytes);assert.equal(hash(buf),f.sha256);
 if(f.source)assert.equal(hash(Buffer.concat([Buffer.from('blob '+buf.length+'\0'),buf]),'sha1'),blobs.get(f.source),f.path);
 if(!/\.c?js$/.test(f.path))continue;
 new vm.Script(buf.toString(),{filename:f.path});
 for(const spec of imports(buf.toString(),f.path)){
  if(require('node:module').isBuiltin(spec))continue;
  if(!spec.startsWith('.')){modules.add(spec.split('/')[0]);continue;}
  // Only the local checkout branches of the two explicit vendor imports are inactive.
  if(f.path==='labor-bridge.cjs'&&['../../cotizador/labor-guard','../../cotizador/labor-rtdb-store'].includes(spec)){
   const target='./vendor/labor/'+path.posix.basename(spec);
   assert.ok(buf.toString().includes("vendored?require('"+target+"'):require('"+spec+"')"));
   assert.ok(names.has(VENDOR_MANIFEST)&&names.has(target.slice(2)+'.js'));
   continue;
  }
  const rel=path.posix.join(path.posix.dirname(f.path),spec);
  assert.ok(['','.js','.json','/index.js'].some(ext=>names.has(rel+ext)),f.path+' -> '+spec);
 }
}
assert.deepEqual([...modules].sort(),['firebase-admin','firebase-functions']);
const lock=JSON.parse(read(destination,'package-lock.json')),pkg=JSON.parse(read(destination,'package.json'));
assert.deepEqual(pkg.dependencies,lock.packages[''].dependencies);
for(const m of modules)assert.ok(lock.packages['node_modules/'+m]?.version,m);
console.log(JSON.stringify({expectedCommit,manifest:a.manifestSha256,files:names.size,labor:vendor.files.length,dependencies:[...modules].sort(),emission:false}));
