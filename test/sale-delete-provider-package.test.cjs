'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {isBuiltin,createRequire}=require('node:module');
const HF=require('../scripts/lib/sale-delete-history-financial-runtime-overlay.cjs');
const root=path.resolve(__dirname,'../cotizador');
const provider='sale-financial-dependencies-provider.js',snapshot='payment-snapshot.js';
function imports(file){
 const text=fs.readFileSync(file,'utf8');
 const refs=[...text.matchAll(/\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g)];
 a.equal(refs.length,[...text.matchAll(/\brequire\s*\(/g)].length,'nonliteral import '+file);
 return refs.map(m=>m[1]).filter(ref=>!isBuiltin(ref)).map(ref=>{
  a.ok(ref.startsWith('./')||ref.startsWith('../'),ref);
  return path.resolve(path.dirname(file),ref.endsWith('.js')?ref:ref+'.js');
 });
}
test('native20 financial layer declares every local import of its curated leaves',()=>{
 const allowed=new Set([...HF.SOURCES,...HF.PRESERVED_DEPENDENCIES]);
 const missing=[];
 for(const leaf of HF.MODULES)for(const target of imports(path.join(root,leaf))){
  const name=path.relative(root,target).split(path.sep).join('/');
  if(!allowed.has(name))missing.push([leaf,name]);
 }
 a.deepEqual(missing,[]);
 a.equal(HF.PRESERVED_DEPENDENCIES.filter(k=>k===snapshot).length,1);
 a.equal(HF.MODULES.includes(snapshot),false);
});
function stage(t,omit){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sv-financial-package-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const seen=new Set();
 function visit(file){
  const name=path.relative(root,file);
  a.ok(!name.startsWith('..')&&!path.isAbsolute(name));
  if(seen.has(file)||name===omit)return;
  seen.add(file);
  const dest=path.join(dir,name);
  fs.mkdirSync(path.dirname(dest),{recursive:true});
  fs.copyFileSync(file,dest);
  for(const child of imports(file))visit(child);
 }
 for(const leaf of [provider,snapshot])visit(path.join(root,leaf));
 return {load:createRequire(path.join(dir,'probe.cjs')),count:seen.size};
}
test('isolated indexed provider loads and verifies a fictional expense',async t=>{
 const {load,count}=stage(t);
 t.diagnostic('Static closure including deferred imports: '+count);
 const readEvidence=load('./'+provider).create();
 const G=load('./labor-guard'),M=load('./sale-financial-dependencies-model');
 a.equal(typeof load('./payment-snapshot').pool,'function');
 const records={ventas:{s:{id:'V-fiction',total:100}},gastos:{g:{ventaFbKey:'s',monto:7}},
  ctaemp:{},comisiones_generacion:{},sv_commission_generation:{}};
 const prepared=await M.prepare(records,{generation:'fictional-1234'});
 let db={sisventas:records};
 for(const [p,v] of Object.entries(prepared.patch))db=G.put(db,G.parts(p),v);
 const read=async p=>G.child(db,G.parts(p));
 const result=await readEvidence({saleKey:'s',read});
 a.deepEqual(result.dependencies.map(x=>x.path),['sisventas/gastos/g']);
 db=G.put(db,G.parts('sisventas/gastos/g/monto'),8);
 await a.rejects(readEvidence({saleKey:'s',read}),/desactualizada/);
});
for(const file of [snapshot,'payment-membership-index.js','payment-membership-matcher.js','labor-guard.js']){
 test('isolated package cannot inherit missing '+file,t=>{
  const {load}=stage(t,file);
  a.throws(()=>{load('./'+provider);load('./'+snapshot);},e=>e.code==='MODULE_NOT_FOUND'&&e.message.includes(file.slice(0,-3)));
 });
}
