'use strict';
const a=require('node:assert/strict'),test=require('node:test');
const {child,parts}=require('../cotizador/labor-guard');
const F=require('../cotizador/sale-financial-dependencies-model');
const finance=require('../cotizador/sale-financial-dependencies-projections');
const history=require('../cotizador/client-history-projections');
const {wire}=require('./helpers/v4-oc-lease-local.cjs');
const {normalizeRtdb}=require('../cotizador/payment-membership-index');
const Graph=require('../cotizador/sale-delete-target-index');
const sale='sisventas/ventas/s';
function paths(list){
 const counts={};
 for(const p of list){
  const name=p.startsWith('sisventas/')?p.split('/').slice(0,2).join('/'):p.split('/')[0];
  counts[name]=(counts[name]||0)+1;
 }
 return counts;
}
async function projections({preconditions:old,patch},read){
 const touched=new Set();
 const raw=async p=>{
  a.ok(Object.hasOwn(old,p),'missing point '+p);
  touched.add(p);return structuredClone(old[p]);
 };
 const expected={[sale]:structuredClone(patch[sale])};
 const get=async p=>history.overlay(p,await raw(p),expected);
 await finance.augment({patch:expected,raw,get});
 await history.augment({patch:expected,raw,get,enabled:true});
 const families=p=>/^sv_(client_history|sale_financial_dependencies)\//.test(p);
 const names=x=>Object.keys(x).filter(families).sort();
 a.deepEqual(names(expected),names(patch));
 for(const p of names(expected))a.deepEqual(read(p),normalizeRtdb(wire(expected[p])),p);
 const image=F.image(sale,read(sale));
 a.deepEqual(read(F.ROOT+'/records/'+F.digest(sale)),image);
 a.equal(read(F.ROOT+'/sales/s')?.sourceHash,image.sourceHash);
 a.equal(read('sv_sale_payment_history/v1/current/s/complete'),false);
 const unchanged=Object.keys(old).filter(p=>p.startsWith('sv_client_history/')&&
  !Object.keys(patch).some(k=>p===k||p.startsWith(k+'/')||k.startsWith(p+'/')));
 a.ok(unchanged.includes('sv_client_history/v1/state'));
 for(const p of unchanged)a.deepEqual(read(p),old[p],p);
 for(const p of Object.keys(patch).filter(k=>/^sisventas\/(ventas|ordenes)\/[^/]+$/.test(k)))
  Graph.validateRecord(p,read(p),read(Graph.recordPath(p)));
 return {reads:touched.size,derived:paths(names(expected)),unchangedHistory:unchanged.length};
}
test('OC partial: rederive exact indexed rows using only signed old points',async t=>{
 for(const [k,v] of Object.entries({FIREBASE_DATABASE_EMULATOR_HOST:'127.0.0.1:9909',SV_JOINT_EXCLUSIVE:'demo-joint-19480372-1245'})){
  const old=process.env[k];t.after(()=>{if(old===undefined)delete process.env[k];else process.env[k]=old;});process.env[k]=v;
 }
 const producer=require('./helpers/v4-oc-tree-plan.cjs'),actual=producer.plan,frames=[];
 t.mock.method(producer,'plan',async args=>{
  const out=await actual(args);
  frames.push(structuredClone(out.frame));
  return out;
 });
 let state=null,n=0;
 const evidence=[];
 const channel=()=>async(url,init)=>{
  if(init.method==='PUT'){
   if(new Headers(init.headers).get('if-match')!==JSON.stringify(String(n)))return Response.json(null,{status:412});
   const next=normalizeRtdb(JSON.parse(init.body));
   if(frames.length){
    const frame=frames.shift(),{purpose,patch,preconditions:old}=frame;
    const read=p=>child(next.data,parts(p));
    for(const [p,value] of Object.entries(old)){
     a.ok(p.includes('/')||p.startsWith('sv_'));
     a.deepEqual(p==='sv_labor_guard'?frame.lease:child(state.data,parts(p)),value,p);
    }
    for(const [p,value] of Object.entries(patch))a.deepEqual(read(p),normalizeRtdb(wire(value)),p);
    // A path absent from the proof is never equivalent to a signed null.
    const points=new Map();
    const point=p=>{
     if(!points.has(p))points.set(p,read(p));
     return structuredClone(points.get(p));
    };
    const report=await projections(frame,point);
    a.deepEqual(report.derived,{sv_sale_financial_dependencies:11});
    a.equal(report.reads,27);
    report.afterPoints=points.size;
    report.afterBytes=Buffer.byteLength(JSON.stringify([...points]));
    report.beforeCount=Object.keys(old).length;
    report.writeCount=Object.keys(patch).length;
    report.nullCount=Object.values(old).filter(v=>v===null).length;
    const missing=structuredClone(frame);
    delete missing.preconditions['sv_client_history/v1/state'];
    await a.rejects(projections(missing,point),/missing point sv_client_history/);
    for(const target of [F.ROOT+'/sales/s','sv_client_history/v1/state','sv_sale_payment_history/v1/current/s/complete']){
     await a.rejects(projections(frame,p=>p===target?null:point(p)),{code:'ERR_ASSERTION'});
    }
    evidence.push({purpose,...report,old:paths(Object.keys(old)),writes:paths(Object.keys(patch))});
   }
   state=next;n++;
  }else a.equal(init.method??'GET','GET');
  return Response.json(state,{headers:{etag:JSON.stringify(String(n))}});
 };
 await require('./helpers/f2-chain.cjs').run(t,channel(),channel(),{partial:true});
 a.deepEqual(evidence.map(x=>x.purpose),['receipt','annul']);
 t.diagnostic(JSON.stringify(evidence));
});
