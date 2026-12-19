'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createRequire}=require('node:module');
const {collect,entry}=require('../scripts/lib/sale-delete-isolated-v4.cjs');
const read=file=>fs.readFileSync(path.join(__dirname,'../cotizador',file));
const pkg=collect(read);
const history='sale-payment-history-invalidation';
const required=[history,'sale-delete-delivery-reversal','sale-delete-live-financial-evidence',
 'sale-delete-targeted-evidence','sale-delete-target-index'].map(n=>n+'.js');
test('closed transitive set with no service entrypoint',()=>{
 a.equal(pkg.manifest.activation,false);a.equal(pkg.files.size,110);
 // Conservar exactamente los 109 nombres del cierre 3f916389 y una única incorporación.
 const prior=[...pkg.files.keys()].filter(name=>name!==history+'.js').sort();
 a.equal(prior.length,109);
 a.equal(require('node:crypto').createHash('sha256').update(JSON.stringify(prior)).digest('hex'),
  'd04343405b93ae40a100e012d12124aa185d6d8c72a5b44b5d368de524e0f7cf');
 a.ok(pkg.files.has("ot-stock-origin-v4.js"));
 for(const name of [...required,'payment-snapshot.js','payment-membership-index.js',
  'payment-membership-matcher.js','sale-financial-dependencies-provider.js'])a.ok(pkg.files.has(name),name);
 for(const n of ['index.js','labor-runtime.js','labor-rtdb-store.js'])a.ok(!pkg.files.has(n));
 for(const file of pkg.files.keys()){
  a.throws(()=>collect(n=>n===file?undefined:pkg.files.get(n)),{code:'SV_DELETE_PACKAGE',message:'Unverified sale deletion dependency: '+file});
 }
});
test('missing, altered and restored staged dependencies, before loading code',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sv-closed-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const staged=name=>fs.readFileSync(path.join(dir,name));
 for(const [name,bytes]of pkg.files){
  const dest=path.join(dir,name);
  fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,bytes,{flag:'wx'});
 }
 for(const name of [...required,'payment-snapshot.js','ot-lifecycle-model.js','sale-delete-target-financial.js']){
  const file=path.join(dir,name);
  fs.unlinkSync(file);
  a.throws(()=>collect(staged),e=>e.code==='ENOENT'&&e.path===file);
  fs.writeFileSync(file,'module.exports={};');
  a.throws(()=>collect(staged),{code:'SV_DELETE_PACKAGE'});
  fs.writeFileSync(file,pkg.files.get(name));
  a.deepEqual(collect(staged).manifest,pkg.manifest);
 }
 const load=createRequire(path.join(dir,'check.cjs'));
 for(const name of required)a.ok(load('./'+name));
 a.equal(typeof load('./payment-snapshot').pool,'function');
 const loaded=load('./'+history);
 a.deepEqual(loaded.invalidate({'sisventas/ventas/demo':null}),
  {'sv_sale_payment_history/v1/current/demo/complete':false});
 const adapter=load('./'+entry);
 const api=adapter.createSaleDeleteHttpAdapter({authorize:a.fail,guard:{run:a.fail},store:{read:a.fail}});
 a.equal(api.capability(),false);
 await a.rejects(api.handle({method:'POST',url:adapter.PATH},{id:'fictional_1',ventaKey:'sale',expectedHash:'0'.repeat(64)}),
  {code:'SV_SALE_DELETE_FENCE_REQUIRED'});
});
test('no dynamic imports, external packages or path escapes',()=>{
 for(const ref of ['require(name)','require("npm-package")','require("../outside")']){
  a.throws(()=>collect(name=>name===entry?Buffer.from(ref):a.fail(name)),{code:'SV_DELETE_PACKAGE'});
 }
});
