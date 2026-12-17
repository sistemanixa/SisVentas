'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {local,install}=require('./helpers/v4-oc-rtdb-lab.cjs');
const {get,set}=require('./helpers/purchase-order-receipt-persistence.fixture.cjs');
const {wire}=require('./helpers/v4-oc-lease-local.cjs');
for(const kind of ['linked','standalone'])for(const phase of ['receipt','annul']){
 test(kind+' '+phase+' scoped writer, lost ACK',async()=>{
  const f=local({kind,phase,lost:true,trace:[]});
  const {reply,commits}=await f.run();
  a.equal(reply.status,200,JSON.stringify([reply,f.config.trace.filter(t=>t.method!=='GET')]));
  a.equal(commits,1);
  const t=f.tree();
  a.equal(t.sisventas.inventario_operativo.product.general,phase==='annul'?10:kind==='linked'?12:11);
  a.equal(Object.values(t.sv_purchase_receipt_origins.v1)[0].reversedBy,phase==='annul'?'annul01':undefined);
  if(kind==='linked')a.equal(t.sisventas.ventas.sale.costoTotal,phase==='annul'?14:24);
 });
}
for(const phase of ['receipt','annul'])test('linked '+phase+' history and financial',async()=>{
 const f=local({kind:'linked',phase,trace:[],prepareSeed:install});
 const {reply,patch}=await f.run();
 a.equal(reply.status,200,JSON.stringify([reply,f.config.trace.slice(-4)]));
 const t=f.tree(),rebuilt=structuredClone(t);
 delete rebuilt.sv_sale_financial_dependencies;
 delete rebuilt.sv_client_history;
 await install(rebuilt);
 rebuilt.sv_sale_financial_dependencies.v1.coverage.revision++;
 a.deepEqual(t.sv_sale_financial_dependencies,wire(rebuilt.sv_sale_financial_dependencies));
 a.deepEqual(t.sv_client_history,wire(rebuilt.sv_client_history));
 a.ok(Object.keys(patch).some(p=>p.startsWith('sv_sale_financial_dependencies/v1/sales/')));
});
for(const phase of ['receipt','annul']){
 test(phase+' dos índices y reintento sin segunda escritura',async()=>{
  const f=local({kind:'linked',phase,trace:[],prepareSeed:install,lost:true});
  const {reply,replay,attempts}=await f.run();a.equal(reply.status,200);
  const after=structuredClone(f.tree()),again=await replay();
  if(phase==='annul')a.equal(again.body.status,'replay');else a.notEqual(again.status,200);
  a.equal(attempts(),1);a.deepEqual(f.tree(),after);a.equal(f.config.trace.filter(r=>r.method==='PATCH').length,1);
 });
 for(const name of ['financial','history','role','marker','payment','projection','origin']){
  test(phase+' cambia '+name+' al adquirir exclusión',async()=>{
   const f=local({kind:'linked',phase,prepareSeed:install,trace:[]});
   let path;
   f.config.afterAcquire=()=>{
    const t=f.tree();
    path=({financial:'sv_sale_financial_dependencies/v1/sales/sale',history:'sv_client_history/v1/state',role:'sv_permisos/administrativo',marker:'sisventas/config/stockFlow',payment:'sisventas/pagos/pay',projection:'sv_commercial_pages/v1/records/sales/sale',origin:'sv_purchase_receipt_origins/v1/fixture-receipt-1'})[name];
    set(t,path,{changed:true});
   };
   const {reply,commits}=await f.run();a.ok(path);a.notEqual(reply.status,200);a.equal(commits,0);
   const expected=structuredClone(f.before());set(expected,path,{changed:true});a.deepEqual(f.tree(),expected);
  });
 }
 test(phase+' CAS local incluye OLD de salida, autoridad y financiero hasta aplicar',async()=>{
  const f=local({kind:'linked',phase,prepareSeed:install});
  let attempted=false;
  f.config.conditionalTrial=async decision=>{
   const now=Date.now(),old=new Map(decision.paths.map(p=>[p,get(f.tree(),p)]));
   const patch=decision.apply(old,now);
   a.ok(patch);
   for(const p of Object.keys(patch))a.ok(old.has(p),p);
   for(const p of ['sv_sale_financial_dependencies/v1/sales/sale','sv_client_history/v1/state','sv_permisos/administrativo','sisventas/pagos/pay']){
    a.ok(old.has(p),p);
    a.equal(decision.apply(new Map(old).set(p,null),now),null);
   }
   for(const p of decision.paths)a.equal(decision.apply(new Map(old).set(p,{changed:true}),now),null,p);
   attempted=true;throw Object.assign(Error('rival'),{code:'SV_OC_RECEIPT_CONFLICT'});
  };
  const {reply}=await f.run();a.ok(attempted);a.notEqual(reply.status,200);a.deepEqual(f.tree(),f.before());
 });
}
for(const name of ['unready','orphan','wrongHash','orphanHistory']){
 test('índice inválido '+name+' detiene antes de adquirir',async()=>{
  const f=local({kind:'linked',phase:'receipt',trace:[],prepareSeed:async t=>{
   await install(t);
   if(name==='unready')t.sv_client_history_config.ready=false;
   if(name==='orphan')delete t.sv_sale_financial_dependencies.v1.coverage;
   if(name==='wrongHash')t.sv_sale_financial_dependencies.v1.sales.sale.sourceHash='incorrect';
   if(name==='orphanHistory'){delete t.sv_client_history_config;delete t.sv_client_history.v1.state;}
  }});
  const result=await f.run();a.notEqual(result.reply.status,200);
  a.equal(f.config.trace.filter(r=>r.method!=='GET').length,0);a.deepEqual(f.tree(),f.before());
 });
}
for(const mode of ['positive','actor-denied','commit-denied','competition']){
 test('contrato del arnés SDK en memoria '+mode,async()=>{
  let t,closed=false;
  const em={base:'http://127.0.0.1:9909',ns:'demo-test',seed:async v=>{t=structuredClone(v);},get:async p=>p?get(t,p):structuredClone(t)};
  const reject=()=>{throw Object.assign(Error('denied'),{code:'PERMISSION_DENIED'});};
  const api={ref:(db,path)=>({db,path}),set:async({path},v)=>set(t,path,v),remove:async({path})=>set(t,path,null),
   update:async({db,path},body)=>{
    a.equal(db.uid,'sv-labor-service');a.equal(path,undefined);
    if(mode==='commit-denied')reject();
    for(const [p,v] of Object.entries(body))set(t,p,wire(v));
   }};
  const initializeTestEnvironment=async()=>({authenticatedContext:(uid,token)=>({database:()=>({uid,token})}),cleanup:async()=>{closed=true;}});
  const result=await require('./helpers/v4-oc-client-flow.cjs').probeClient({em,api,initializeTestEnvironment,kind:'linked',phase:'annul',
   lost:true,deny:mode==='actor-denied',compete:mode==='competition'?async()=>{if(t.sv_labor_guard)reject();t.sisventas.ventas.sale.total++;}:null});
  a.equal(closed,true);a.equal(result.posts,1);a.equal(result.recovered,result.checked);a.equal(result.pending,result.checked?0:1);
  a.equal(result.checked,mode==='positive'||mode==='competition');
  if(mode==='commit-denied')a.ok(result.writes.some(w=>w.method==='PATCH'&&w.status==='PERMISSION_DENIED'));
 });
}
for(const kind of ['standalone','linked']){
 test(kind+' ingreso y anulación sobre mismo árbol real del plan, sin volver a preparar índices',async()=>{
  const f=local({kind,phase:'receipt',prepareSeed:install,lost:true});
  const {reply,patch}=await f.run();a.equal(reply.status,200);
  const {leafTrial}=require('./helpers/v4-oc-rtdb-coverage.cjs');
  const alt=leafTrial(f.before(),patch);
  a.ok(alt['sv_purchase_receipt_origins/v1/fixture-receipt-1']);
  const received=structuredClone(f.tree());
  const g=local({kind,phase:'annul',lost:true,prepareSeed:t=>{
   for(const k of Object.keys(t))delete t[k];
   Object.assign(t,structuredClone(received));
  }});
  const reversal=await g.run();
  a.deepEqual(g.before(),wire(received));
  a.equal(reversal.reply.status,200,JSON.stringify(reversal.reply));
  const changed=leafTrial(g.before(),reversal.patch);
  a.equal(changed['sv_purchase_receipt_origins/v1/fixture-receipt-1'].reversedBy,'annul01');
  a.equal(g.tree().sisventas.inventario_operativo.product.general,10);
  a.equal(Object.keys(g.tree().sv_labor_receipts).length,2);
  if(kind==='linked'){
   const b=g.tree().sisventas;
   a.equal(b.ventas.sale.costoTotal,14);a.equal(b.ventas.sale.margenPct,86);
   a.deepEqual(b.pagos,f.before().sisventas.pagos);
   a.deepEqual(b.ventas.sale.comisiones,f.before().sisventas.ventas.sale.comisiones);
   const clean={sisventas:b};await install(clean);
   a.deepEqual(g.tree().sv_client_history,wire(clean.sv_client_history));
   clean.sv_sale_financial_dependencies.v1.coverage.revision+=2;
   a.deepEqual(g.tree().sv_sale_financial_dependencies,wire(clean.sv_sale_financial_dependencies));
  }
 });
}
