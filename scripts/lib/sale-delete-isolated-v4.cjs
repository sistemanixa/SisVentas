'use strict';
// Offline verification package. Deliberately separate from pinned native images.
const {createHash}=require('node:crypto');
const {isBuiltin}=require('node:module');
const path=require('node:path').posix;
const commit='b2dd261b7b55a3ed409e3fc0fdbd979d889f991d';
const entry='sale-delete-http-adapter.js';
const expected='e47eb55482e72586261c667cca07e6b294a80bbc01c55b0d0b027e7bd21df72f';
const hash=value=>createHash('sha256').update(value).digest('hex');
function fail(name){throw Object.assign(Error('Unverified sale deletion dependency: '+name),{code:'SV_DELETE_PACKAGE'});}
function collect(read){
 const files=new Map(),edges=new Map();
 function visit(name){
  if(files.has(name))return;
  if(!/^(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_.-]+\.js$/.test(name))fail(name);
  const raw=read(name);
  if(!Buffer.isBuffer(raw))fail(name);
  const text=raw.toString('utf8').replace(/\r\n/g,'\n');
  const imports=[...text.matchAll(/\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g)];
  if(imports.length!==[...text.matchAll(/\brequire\s*\(/g)].length)fail(name);
  files.set(name,Buffer.from(text));
  const deps=new Set();
  for(const [,ref] of imports){
   if(isBuiltin(ref))continue;
   if(!ref.startsWith('./')&&!ref.startsWith('../'))fail(ref);
   const child=path.join(path.dirname(name),ref.endsWith('.js')?ref:ref+'.js');
   deps.add(child);visit(child);
  }
  edges.set(name,[...deps].sort());
 }
 visit(entry);
 const names=[...files.keys()].sort();
 const records=names.map(file=>({file,sha256:hash(files.get(file)),requires:edges.get(file)}));
 const fingerprint=hash(JSON.stringify(records));
 if(fingerprint!==expected)fail(fingerprint);
 return {files,manifest:{commit,entry,activation:false,fingerprint,records}};
}
module.exports={collect,entry,commit};
