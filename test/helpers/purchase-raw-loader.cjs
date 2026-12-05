'use strict';
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),crypto=require('node:crypto');
// A private CommonJS graph: no global require cache, Git fallback or dependency
// outside the supplied RAW tree. Built-in Node modules remain native.
function create(backendRoot){
 if(typeof backendRoot!=='string'||!backendRoot)throw Error('SV_PURCHASE_BACKEND_ROOT is required; Git fallback is forbidden');
 const root=fs.realpathSync(path.resolve(backendRoot));if(!fs.statSync(root).isDirectory())throw Error('SV_PURCHASE_BACKEND_ROOT must be a RAW directory');
 const entry=new Module(path.join(root,'__purchase_native_entry__.cjs'));entry.filename=path.join(root,'__purchase_native_entry__.cjs');entry.paths=Module._nodeModulePaths(root);
 const cache=new Map(),loaded=new Map();
 function load(request,parent=entry){
  if(Module.isBuiltin(request))return require(request);
  const resolved=Module._resolveFilename(request,parent),filename=fs.realpathSync(resolved);
  if(filename!==root&&!filename.startsWith(root+path.sep))throw Error('RAW dependency escapes SV_PURCHASE_BACKEND_ROOT: '+request+' from '+parent.filename+' -> '+filename);
  if(cache.has(filename))return cache.get(filename).exports;
  const bytes=fs.readFileSync(filename),extension=path.extname(filename);if(!['.js','.cjs','.json'].includes(extension))throw Error('Unsupported RAW dependency: '+filename);
  loaded.set(filename,{file:path.relative(root,filename).split(path.sep).join('/'),sha256:crypto.createHash('sha256').update(bytes).digest('hex')});
  const mod=new Module(filename,parent);mod.filename=filename;mod.paths=Module._nodeModulePaths(path.dirname(filename));mod.require=id=>load(id,mod);cache.set(filename,mod);
  try{if(extension==='.json')mod.exports=JSON.parse(bytes.toString('utf8'));else mod._compile(bytes.toString('utf8'),filename);mod.loaded=true;return mod.exports;}catch(error){cache.delete(filename);throw error;}
 }
 return Object.freeze({root,require:id=>load(id),report:()=>[...loaded.values()].sort((a,b)=>a.file.localeCompare(b.file))});
}
module.exports={create};
