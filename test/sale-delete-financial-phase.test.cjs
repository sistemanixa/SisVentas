'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const G=require('../cotizador/sale-delete-target-index'),M=require('../cotizador/sale-financial-dependencies-model');
const {create}=require('../cotizador/sale-delete-target-financial');
const {put,parts,child}=require('../cotizador/labor-guard');
async function fixture(count){
 const sources=Object.fromEntries(G.roots.map(p=>[p,null]));
 sources['sisventas/ventas']={a:{id:'V-1',total:100},b:{id:'V-2',total:50}};
 sources['sisventas/gastos']=Object.fromEntries(Array.from({length:count},(_,i)=>['g'+i,{ventaFbKey:'a',monto:i+1}]));
 const {patch}=await G.prepare(sources,{generation:'financial-phase-test'});
 let tree={};
 for(const [k,v] of Object.entries({...sources,...patch}))tree=put(tree,parts(k),v);
 const path=p=>p.startsWith(M.ROOT+'/')?G.financialPath(p):p;
 const get=p=>structuredClone(child(tree,parts(path(p)))??null);
 const calls=[],provider=create();
 async function run(){
  return provider({saleKey:'a',read:async p=>{
   const value=get(p);
   calls.push({p,bytes:Buffer.byteLength(JSON.stringify(value))});
   return value;
  }});
 }
 return {run,calls,set:(p,v)=>tree=put(tree,parts(path(p)),v),get};
}
const prefix=M.ROOT+'/references/';
for(const n of [0,1,14,100])test('bounded financial reference membership '+n,async t=>{
 const f=await fixture(n),result=await f.run();
 const refs=f.calls.filter(c=>c.p.startsWith(prefix));
 const pages=refs.filter(c=>c.p.slice(prefix.length).split('/').length===2);
 t.diagnostic(JSON.stringify({n,gets:f.calls.length,bytes:f.calls.reduce((s,c)=>s+c.bytes,0),leaves:refs.length-pages.length,maxBucket:Math.max(...pages.map(c=>c.bytes)),digest:M.digest(result)}));
 a.equal(result.dependencies.length,n);
 for(const d of result.dependencies)a.equal(d.sourceHash,M.sourceDigest(f.get(d.path)));
 a.equal(f.calls.filter(c=>c.p===M.ROOT+'/coverage').length,2);
 a.ok(pages.length>0&&pages.every(c=>c.bytes<=147457));
 a.ok(!f.calls.some(c=>G.roots.includes(c.p)||c.p===M.ROOT||c.p==='sisventas/ventas/b'));
 a.equal(refs.length,pages.length);
});
test('another phase cannot inherit a missing membership',async()=>{
 const f=await fixture(1);await f.run();
 const id=M.digest('sisventas/gastos/g0');
 const key=f.calls.find(c=>c.p.startsWith(prefix)&&f.get(c.p)?.[id]).p;
 f.set(key+'/'+id,null);
 await a.rejects(f.run(),{code:'SV_SALE_FINANCIAL_INCOMPLETE'});
 a.equal(f.calls.filter(c=>c.p===key).length,2);
});
test('2049 memberships exceed the candidate ceiling before reading related originals',async()=>{
 const f=await fixture(0);
 const token=M.image('sisventas/ventas/a',f.get('sisventas/ventas/a')).tokens[0];
 const p=prefix+token,rows=f.get(p);
 for(let i=0;i<2047;i++)rows[M.digest('fixture-'+i)]=true;
 a.equal(Buffer.byteLength(JSON.stringify(rows)),147457);
 rows[M.digest('overflow')]=true;
 f.set(p,rows);
 await a.rejects(f.run(),{code:'SV_SALE_FINANCIAL_INCOMPLETE'});
 a.equal(f.calls.filter(c=>c.p.startsWith(M.ROOT+'/records/')).length,1);
});
test('linked expenses still prevent deletion with zero business writes',async t=>{
 t.mock.method(require('node:http'),'createServer',()=>({listen:(_p,_h,done)=>done(),address:()=>({port:0})}));
 const {create:lab}=require('./helpers/sale-delete-native-http-lab.cjs');
 const gastos=Object.fromEntries(Array.from({length:14},(_,i)=>['g'+i,{ventaFbKey:'sale',monto:i+1}]));
 const f=await lab({mode:'targeted',input:{pagos:{},ordenes_trabajo:{},gastos}});
 const before=f.get('sisventas');
 await a.rejects(f.adapter.handle({method:'POST',url:require('../cotizador/sale-delete-http-adapter').PATH,
  headers:{authorization:'Bearer FICTITIOUS_DELETE_LAB'}},f.body()),{code:'SV_SALE_DELETE_FINANCIAL_DEPENDENCY'});
 a.deepEqual(f.get('sisventas'),before);a.equal(f.commits.length,0);
 t.diagnostic(JSON.stringify(f.metrics()));
});
