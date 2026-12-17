'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {create}=require('./helpers/sale-delete-native-http-lab.cjs');
const {PATH}=require('../cotizador/sale-delete-http-adapter');
const sale='sisventas/ventas/sale',budget='sisventas/presupuestos/budget';
async function setup(t){
 // Invoke handle directly, without opening a listener. Keep the lab's Auth/REST fixtures.
 t.mock.method(require('node:http'),'createServer',()=>({listen:(_p,_h,done)=>done(),address:()=>({port:0})}));
 const f=await create({mode:'targeted',input:{pagos:{},ordenes_trabajo:{}}});
 const req={method:'POST',url:PATH,headers:{authorization:'Bearer FICTITIOUS_DELETE_LAB'}};
 const body=f.body(),{ventaKey,expectedHash}=body;
 return {...f,run:()=>f.adapter.handle(req,body),
  preview:()=>f.adapter.handle({...req,url:'/comerciales/ventas/eliminacion/impacto'},{ventaKey,expectedHash}),
  reads:p=>f.calls.filter(c=>c.method==='GET'&&c.path===p).length};
}
for(const action of ['preview','run'])test('one indexed sale read per phase / '+action,async t=>{
 const f=await setup(t);
 a.equal((await f[action]()).statusCode,200);
 t.diagnostic(JSON.stringify({...f.metrics(),saleReads:f.reads(sale),budgetReads:f.reads(budget)}));
 a.equal(f.reads(sale),2);
 a.equal(f.reads('sv_sale_delete_relations/v1/coverage'),action==='run'?3:4);
 a.equal(f.reads(budget),3); // Preview reuses the reverse link only in the first pass.
 a.equal(f.metrics().collectionReads,0);
 a.equal(f.commits.length,action==='run'?1:0);
 if(action==='run'){
  a.equal(f.get(sale),null);
  a.equal(f.get(budget).estado,'anulado');
  await f.run();a.equal(f.commits.length,1);
 }
});
for(const [key,n,field,value] of [[sale,2,'total',105],[budget,3,'nota','concurrente'],['sv_permisos/admin',3,'indiceRevision',2]]){
 test('fresh change at '+key+' stops before commit',async t=>{
  const f=await setup(t);
  let count=0,changed;
  f.control.beforeRead=async p=>{
   if(p===key&&++count===n){changed={...f.get(p),[field]:value};f.set(p,changed);}
  };
  await a.rejects(f.run(),e=>[403,409].includes(e.statusCode));
  a.ok(changed);a.deepEqual(f.get(key),changed);a.ok(f.get(sale));a.equal(f.commits.length,0);
 });
}

test('preview rereads the budget and refuses concurrent edits after initial validation',async t=>{
 const f=await setup(t);
 let visits=0;
 f.control.beforeRead=async p=>{
  if(p===budget&&++visits===2)f.set(p,{...f.get(p),nota:'actualizada'});
 };
 await a.rejects(f.preview(),e=>e.statusCode===409);
 a.equal(f.get(budget).nota,'actualizada');
 a.ok(f.get(sale));a.equal(f.commits.length,0);
});
