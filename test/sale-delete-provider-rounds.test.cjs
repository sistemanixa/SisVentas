'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const G=require('../cotizador/labor-guard');
const M=require('../cotizador/sale-financial-dependencies-model');
const provider=require('../cotizador/sale-financial-dependencies-provider').create();
const {create}=require('./helpers/sale-delete-native-http-lab.cjs');
const {PATH}=require('../cotizador/sale-delete-http-adapter');
const coverage=M.ROOT+'/coverage';
// One virtual network turn per batch queued before the next event loop tick.
function meter(){
 const rounds=[];let batch,active=0,peak=0;
 async function tick(p){
  if(!batch){
   const wait=Promise.withResolvers();batch=wait.promise;rounds.push([]);
   setImmediate(()=>{batch=null;wait.resolve();});
  }
  rounds.at(-1).push(p);peak=Math.max(peak,++active);await batch;active--;
 }
 return {rounds,tick,get active(){return active;},get peak(){return peak;}};
}
async function fixture(n){
 const source={ventas:{s:{id:'V-31',total:100}},gastos:{},ctaemp:{},comisiones_generacion:{},sv_commission_generation:{}};
 for(let i=0;i<n;i++)source.gastos['g'+i]={ventaFbKey:'s',monto:i+1};
 const prepared=await M.prepare(source,{generation:'ficticia-1234'});
 let tree={sisventas:source};
 for(const [p,value]of Object.entries(prepared.patch))tree=G.put(tree,G.parts(p),value);
 const m=meter(),get=p=>G.child(tree,G.parts(p));
 const run=hook=>provider({saleKey:'s',read:async p=>{await m.tick(p);return hook?hook(p,get(p)):get(p);}});
 return {m,run,get};
}
for(const n of [0,1,6,7,14,100])test('indexed dependencies ordered '+n,async t=>{
 const {m,run,get}=await fixture(n),result=await run();
 const paths=m.rounds.flat();
 t.diagnostic(JSON.stringify({n,reads:paths.length,rounds:m.rounds.length,peak:m.peak,hash:M.digest(result),bytes:paths.reduce((b,p)=>b+Buffer.byteLength(JSON.stringify(get(p))),0)}));
 a.deepEqual(m.rounds[0],[coverage]);a.deepEqual(m.rounds.at(-1),[coverage]);
 a.equal(m.active,0);a.ok(m.peak<=6);
 a.equal(paths.length,5+n*2);
 const ids=Object.keys(get(M.ROOT+'/bySale/s')||{});
 a.deepEqual(result.dependencies,ids.map(id=>{const {path,sourceHash}=get(M.ROOT+'/records/'+id);return {path,sourceHash};}));
 a.equal(m.rounds.length,4+2*Math.ceil(n/6));
});
test('stale certificate stops before memberships or originals',async()=>{
 const {m,run}=await fixture(7);
 await a.rejects(run((p,v)=>p===M.ROOT+'/sales/s'?null:v),{code:'SV_SALE_FINANCIAL_INCOMPLETE'});
 a.equal(m.active,0);a.equal(m.rounds.flat().length,3);
});
test('late coverage change still rejected',async()=>{
 const {run}=await fixture(7);let seen=0;
 await a.rejects(run((p,v)=>p===coverage&&++seen===2?{...v,revision:v.revision+1}:v),{code:'SV_SALE_FINANCIAL_INCOMPLETE'});
 a.equal(seen,2);
});
test('read errors drain siblings before returning, with no data after a failed batch',async()=>{
 const {m,run}=await fixture(14);let failed=false;
 await a.rejects(run((p,v)=>{
  if(!failed&&p.includes('/records/')){failed=true;throw Object.assign(Error('denied'),{statusCode:403});}
  return v;
 }),{statusCode:403});
 a.equal(m.active,0);a.ok(failed);
 const count=m.rounds.flat().length;await new Promise(resolve=>setImmediate(resolve));
 a.equal(m.rounds.flat().length,count);
 a.ok(!m.rounds.flat().some(p=>p.startsWith('sisventas/gastos/')));
});
for(const mode of ['indexed','targeted'])for(const state of ['ok','denied','revoked'])test(mode+' command '+state,async t=>{
 t.mock.method(require('node:http'),'createServer',()=>({listen:(_p,_h,done)=>done(),address:()=>({port:0})}));
 const f=await create({mode,input:{pagos:{},ordenes_trabajo:{}}}),m=meter();
 const req={method:'POST',url:PATH,headers:{authorization:'Bearer FICTITIOUS_DELETE_LAB'}};
 if(state==='denied')f.set('sv_permisos/admin/acciones/ventas/eliminar',false);
 let seen=0;
 f.control.beforeRead=async p=>{
  await m.tick(p);
  if(p==='sisventas/ventas/sale'&&++seen===2&&state==='revoked')f.set('sv_permisos/admin/acciones/ventas/eliminar',false);
 };
 const run=()=>f.adapter.handle(req,f.body());
 if(state==='ok'){a.equal((await run()).statusCode,200);a.equal(f.commits.length,1);}
 else{
  await a.rejects(run(),e=>[403,409].includes(e.statusCode));a.equal(f.commits.length,0);
  a.ok(f.get('sisventas/ventas/sale'));if(state==='denied')a.equal(seen,0);else a.ok(seen>=2);
 }
 t.diagnostic(JSON.stringify({mode,state,rounds:m.rounds.length,gets:f.metrics().storeGets,bytes:f.metrics().responseJsonBytes}));
});
test('a denied original drains delayed work and never starts another batch',async()=>{
 const {run,m}=await fixture(14);
 let count=0;
 await a.rejects(run((p,v)=>{
  if(!p.startsWith('sisventas/gastos/'))return v;
  if(++count===1)throw Object.assign(Error('denied'),{statusCode:403});
  return new Promise(resolve=>setImmediate(()=>resolve(v)));
 }),{statusCode:403});
 a.equal(count,6);a.equal(m.active,0);a.equal(m.rounds.flat().filter(p=>p===coverage).length,1);
});
test('unresolved coverage blocks all requests for sales and certificates',async()=>{
 const {run,m}=await fixture(7);
 await a.rejects(run((p,v)=>p===coverage?{...v,unresolved:1}:v),{code:'SV_SALE_FINANCIAL_INCOMPLETE'});
 a.deepEqual(m.rounds,[[coverage]]);
});
test('empty rejection cannot be interpreted as an absent original',async()=>{
 const {run}=await fixture(7);
 await a.rejects(run((p,v)=>p.startsWith('sisventas/gastos/')?Promise.reject(null):v),{code:'SV_SALE_FINANCIAL_INCOMPLETE'});
});
