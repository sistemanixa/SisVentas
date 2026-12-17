'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../cotizador');
test('Docker copies each application file once and includes required worker and purchase modules',()=>{
 const files=new Map();
 for(const line of fs.readFileSync(path.join(root,'Dockerfile'),'utf8').split(/\r?\n/)){
  if(!line.startsWith('COPY '))continue;
  const args=line.split(/\s+/).slice(1),dest=args.pop();
  const add=n=>{
   const out=path.posix.join(dest,path.basename(n));
   assert.equal(files.has(out),false,'Repeated COPY '+out);
   assert.equal(fs.statSync(path.join(root,n)).isFile(),true);
   files.set(out,n);
  };
  for(const n of args){
   if(n==='package*.json')continue;
   if(n.endsWith('/'))for(const leaf of fs.readdirSync(path.join(root,n)))add(n+leaf);
   else add(n);
  }
 }
 for(const name of ['index.js','ot-delete-stock-sdk-worker.js','payment-snapshot.js','sale-financial-dependencies-provider.js','sale-delete-http-adapter.js',...['purchase-exterior-close-money','purchase-approved-wire','purchase-local-quote','purchase-snapshot-costs','purchase-sale-preparation-model','purchase-sale-material-item'].map(n=>'commercial-models/'+n+'.v1.js')])assert.equal(files.get(name),name);
});
