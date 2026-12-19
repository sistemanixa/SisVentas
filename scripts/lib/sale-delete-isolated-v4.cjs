'use strict';
// Offline verification package. Deliberately separate from pinned native images.
const {createHash}=require('node:crypto');
const {isBuiltin}=require('node:module');
const path=require('node:path').posix;
const commit='b2b9234ae63d62992cae42d3ee81f37cf87fae72';
const entry='sale-delete-http-adapter.js';
const expected='3aa7e7920310c3aef679085704d556e9c93d06899374bb80615077d027235ad2';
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
