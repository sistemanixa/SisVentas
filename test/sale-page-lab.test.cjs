'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {create}=require('./helpers/sale-delete-native-http-lab.cjs');
const {PATH}=require('../cotizador/sale-delete-http-adapter');
const M=require('../cotizador/sale-delete-target-index');
const P=require('./helpers/sale-page-lab.cjs');
const salePath='sisventas/ventas/sale',cov=M.ROOT+'/coverage',page='fixture_sale_pages/sale',head='fixture_sale_seals/sale';
async function lab(input={}){
 const f=await create({mode:'targeted',input:{ordenes_trabajo:{},pagos:{},...input}});
 const body=f.body(),req={method:'POST',url:PATH,headers:{authorization:'Bearer FICTITIOUS_DELETE_LAB'}};
 const data=P.build('sale',f.get(salePath),f.get(cov),f.get);
 f.set(page,data.page);f.set(head,data.seal);
 const {ventaKey,expectedHash}=body;
 return Object.assign(f,{execute:()=>f.adapter.handle(req,body),
  impact:()=>f.adapter.handle({...req,url:'/comerciales/ventas/eliminacion/impacto'},{ventaKey,expectedHash})});
}
// Private instrumentation for this lab only. The genuine indexed provider
// brackets every pass with two coverage reads. Guard memoizes the second
// initial coverage GET; end that lab pass at the first projection read.
function install(f){
 const read=f.runtime.store.read.bind(f.runtime.store);
 let sale,coverage,reader;
 f.runtime.store.read=async path=>{
  // Configuration travels beside coverage and is never a page slot. Keep both live reads.
  if(path===M.CONFIG)return read(path);
  if(reader&&path==='sv_labor_config'){
   await reader.finish();reader=null;sale=null;coverage=null;
  }
  if(path===salePath)sale=await read(path);
  else if(path===cov){
   if(!coverage)coverage=await read(path);
   else{
    await reader.finish();reader=null;sale=null;coverage=null;
    return read(path);
   }
  }else return reader?reader.read(path):read(path);
  if(sale&&coverage){
   a.ok(!reader);
   reader=P.phase({key:'sale',sale,coverage,read,readPage:()=>read(page),readSeal:()=>read(head)});
  }
  return path===cov?coverage:sale;
 };
}
function local(t){
 t.mock.method(require('node:crypto'),'randomUUID',()=> '155a0c24-3ca7-4cb5-8627-43d231ea4703');
 t.mock.method(require('node:http'),'createServer',()=>({listen:(_p,_h,done)=>done(),address:()=>({port:0})}));
 t.mock.timers.enable({apis:['Date'],now:1797479852496});
}
test('same impact and complete business commit, bounded indexed reads',async t=>{
 local(t);
 const old=await lab(),next=await lab();install(next);
 a.deepEqual(await next.impact(),await old.impact());
 const preview=[old,next].map(f=>f.metrics().storeGets);
 a.deepEqual(await next.execute(),await old.execute());
 for(const f of [old,next]){
  a.equal(f.commits.length,1);a.equal(f.metrics().collectionReads,0);
  a.equal(f.get(salePath),null);
 }
 const totals=[old,next].map(f=>f.metrics());
 t.diagnostic(JSON.stringify({preview,totals,pageBytes:Buffer.byteLength(JSON.stringify(next.get(page)))}));
 a.deepEqual(next.commits[0].patch,old.commits[0].patch);
 for(const p of [salePath,cov,M.CONFIG,M.FINANCIAL_ROOT+'/coverage','sv_chat_roles/u','sv_permisos/admin','sisventas/presupuestos/budget']){
  const counts=[old,next].map(f=>f.calls.filter(c=>c.path===p).length);a.equal(counts[0],counts[1],p);
 }
 a.equal(next.calls.filter(c=>c.path===page).length,4);
 a.equal(next.calls.filter(c=>c.path===head).length,8);
 a.equal(totals[0].storeGets-totals[1].storeGets,4*(next.get(page).slots.length-3));
});
for(const kind of ['missing','foreign','stale','altered','omitted','changed-before-commit','late-seal','oversize']){
 test('reject '+kind+' before deleting',async t=>{
  local(t);const f=await lab();install(f);
  const p=f.get(page);
  if(kind==='missing')f.set(page,null);
  if(kind==='foreign'){
   const other=P.build('other',{...f.get(salePath),id:'V-OTHER'},f.get(cov),f.get);
   f.set(page,other.page);f.set(head,other.seal);
  }
  if(kind==='stale'){const c=f.get(cov);f.set(cov,{...c,revision:c.revision+1});}
  if(kind==='altered'){p.slots[0]=p.slots[0]===true?0:true;f.set(page,p);}
  if(kind==='omitted'){p.slots.pop();f.set(page,p);}
  if(kind==='oversize'){p.slots[0]={x:'x'.repeat(P.limit)};f.set(page,p);}
  let seen=0;
  f.control.beforeRead=async path=>{
   if(path!==head)return;
   seen++;
   if(kind==='late-seal'&&seen===4)f.set(head,'0'.repeat(64));
   if(kind==='changed-before-commit'&&seen===3)f.set(head,null);
  };
  const before=f.get('sisventas');
  await a.rejects(f.execute(),{code:'PAGE_REVIEW'});
  a.deepEqual(f.get('sisventas'),before);a.equal(f.commits.length,0);
  if(kind==='late-seal')a.equal(seen,4);
  if(kind==='changed-before-commit')a.equal(seen,3);
 });
}
test('real index rebuilt after new payment invalidates the previous page even at same generation',async t=>{
 local(t);const f=await lab();install(f);
 await f.impact();
 const before=f.get(cov);
 f.set('sisventas/pagos/new',{ventaFbKey:'sale',monto:30,fecha:'2026-11-26'});
 await f.prepareTargetIndex();
 a.notDeepEqual(f.get(cov),before);
 const tree=f.get('sisventas');
 await a.rejects(f.execute(),{code:'PAGE_REVIEW'});
 a.deepEqual(f.get('sisventas'),tree);a.equal(f.commits.length,0);
});
test('new page keeps full original financial dependency denial',async t=>{
 local(t);
 const input={gastos:{expense:{ventaFbKey:'sale',monto:6}}};
 for(const packed of [false,true]){
  const f=await lab(input);if(packed)install(f);
  const tree=f.get('sisventas');
  await a.rejects(f.execute(),{code:'SV_SALE_DELETE_FINANCIAL_DEPENDENCY'});
  a.deepEqual(f.get('sisventas'),tree);a.equal(f.commits.length,0);
 }
});
test('32 KiB cap rejects even if the offline source really contains that much membership',async t=>{
 local(t);const f=await lab();
 const rows=Object.fromEntries(Array.from({length:500},(_,i)=>[i.toString(16).padStart(64,'0'),true]));
 a.throws(()=>P.build('sale',f.get(salePath),f.get(cov),p=>p.startsWith(M.ROOT+'/refs/')?rows:f.get(p)),{code:'PAGE_REVIEW'});
});
test('only the initial preview reuses its own indexed budget, never the fresh pass or commit',async t=>{
 local(t);
 const f=await lab(),budget='sisventas/presupuestos/budget';
 const count=()=>f.calls.filter(c=>c.path===budget).length;
 await f.impact();
 a.equal(count(),3);
 await f.execute();
 a.equal(count(),6);
 a.equal(f.commits.length,1);
});
test('budget changed after first snapshot is rejected even without an index refresh',async t=>{
 local(t);
 const f=await lab(),budget='sisventas/presupuestos/budget';
 let seen=0;
 f.control.beforeRead=async p=>{
  if(p===cov&&++seen===2)f.set(budget,{...f.get(budget),obs:'edición concurrente'});
 };
 await a.rejects(f.impact());
 a.equal(f.get(budget).obs,'edición concurrente');
 a.equal(f.commits.length,0);
});
test('parallel closing configuration remains live and can veto preview',async t=>{
 local(t);
 const f=await lab();install(f);
 let seen=0;
 f.control.beforeRead=async p=>{
  if(p===M.CONFIG&&++seen===2)f.set(M.CONFIG,null);
 };
 await a.rejects(f.impact(),e=>e.code!=='PAGE_REVIEW'&&e.statusCode>=400);
 a.equal(seen,2);
 a.equal(f.commits.length,0);
});
test('after dropping the first response same ID resolves without another page or business write',async t=>{
 local(t);
 const f=await lab();install(f);
 await f.execute();
 const original=f.get('sisventas'),pages=f.calls.filter(c=>c.path===page).length;
 const recovered=await f.execute();
 a.equal(recovered.statusCode,200);
 a.equal(f.commits.length,1);
 a.equal(f.calls.filter(c=>c.path===page).length,pages);
 a.deepEqual(f.get('sisventas'),original);
});
