'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {create,prerequisites}=require('./helpers/ot-fields-native-rules-fixture.cjs');
const {integrated}=require('./helpers/payment-history-rules-lab.cjs');
const {purchase}=require('./helpers/f8-linked-purchase.cjs');
const P=require('../cotizador/sale-payment-history-projection');
const {normalizeRtdb}=require('../cotizador/sale-financial-dependencies-model');
const {put,parts,digest}=require('../cotizador/labor-guard');
const marker=P.ROOT+'/current/s/complete';
async function capture(t,databaseURL,enabled){
 const H=require('./helpers/f8-operator.cjs'),connect=H.connect,frames=[];
 const slot=require.cache[require.resolve('../cotizador/purchase-commercial-issuer')]|| (require('../cotizador/purchase-commercial-issuer'),require.cache[require.resolve('../cotizador/purchase-commercial-issuer')]);
 const issuer=slot.exports,sessionId='demo-pagos123';
 if(enabled){
  t.after(()=>{slot.exports=issuer});
  slot.exports={...issuer,create:opts=>issuer.create({...opts,paymentHistoryDemo:{sessionId,store:opts.store,databaseURL,current:id=>id===sessionId&&!!opts.store}})};
 }
 t.mock.method(H,'connect',async(b,...args)=>{
  const out=await connect(b,...args),state=b.state;
  if(enabled)Object.assign(state.sv_purchase_protocol.config,{schema:2,paymentHistorySession:sessionId});
  function refresh(){
   const patch=P.prepare({sales:state.sisventas.ventas,payments:state.sisventas.pagos,index:state.sv_labor_indexes.paymentRefs_v1,previous:state.sv_sale_payment_history?.v1});
   require('./helpers/labor-ui-flow.cjs').apply(state,patch);
   a.equal(out.f.get(marker),true);
  }
  refresh();
  const update=out.f.sdk.update;
  out.f.sdk.update=async(ref,patch)=>{
   const result=await update(ref,patch);
   if(Object.keys(patch).some(k=>k.startsWith('sisventas/ventas/')))refresh();
   return result;
  };
  return out;
 });
 await purchase(t,2,100,{shared:true,paymentHistoryDemo:enabled?sessionId:undefined,onBusiness:frame=>{
  if(!Object.keys(frame.patch).some(k=>k.startsWith('sisventas/ventas/')))return;
  a.equal(frame.patch[marker],enabled?false:undefined);
  a.equal(frame.before.sv_sale_payment_history.v1.current.s.complete,true);
  a.equal(frame.before.sv_labor_indexes.paymentRefs_v1.coverage.ready,true);
  frames.push(frame);
 }});
 a.deepEqual(frames.map(f=>f.approval.purpose),['purchase-sale-link','purchase-order']);
 return frames;
}
require('node:test')('F8 con seña',async t=>{
 const native=process.argv[2]==='--exclusive';
 let em,root,update;
 if(native){
  const runtime=prerequisites(),rules=JSON.stringify(integrated(fs.readFileSync(runtime.rulesBase)));
  const sha=require('node:crypto').createHash('sha256').update(rules).digest('hex');
  a.equal(sha,'14968e98c394536c710d19e405d07a6fbcbc55003ef6567aaa1cca52e3aa095c');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'demo-history-oc-'));
  runtime.historyDemo=true;runtime.rulesSetupTimeoutMs=240000;runtime.rulesBase=path.join(dir,'rules.json');
  fs.writeFileSync(runtime.rulesBase,rules);
  let env;
  t.after(async()=>{try{await env?.cleanup()}finally{await em?.close();fs.unlinkSync(runtime.rulesBase);fs.rmdirSync(dir);console.log('CLOSED')}});
  em=await create({runtime,exactRules:true});
  console.log(sha,Buffer.byteLength(rules),em.rulesCompileMs);
  const dep=require('node:module').createRequire(path.join(process.env.SV_OT_SDK_DIR,'package.json'));
  const sdk=dep('firebase/database');
  env=await dep('@firebase/rules-unit-testing').initializeTestEnvironment({projectId:em.ns,database:{host:'127.0.0.1',port:+new URL(em.base).port}});
  root=sdk.ref(env.authenticatedContext('u',{svAccessVersion:1}).database());
  a.equal(new URL(root.toString()).hostname,'127.0.0.1');update=sdk.update;
 }
 for(const enabled of [false,true])await t.test(enabled?'retiro':'control',async t=>{
  const frames=await capture(t,em?em.base+'/?ns='+em.ns:'http://127.0.0.1:1/?ns=demo-offline',enabled);
  for(const {before,approval,patch}of frames){
   console.log(approval.purpose,Object.keys(patch).length,enabled,!!before.sv_client_history,!!before.sv_sale_financial_dependencies);
   if(!em)continue;
   await em.seed(before);
   const old=await em.get();
   a.ok(approval.expiresAt>Date.now());
   let accepted=true;
   try{await update(root,patch)}catch(e){a.match(String(e.code),/permission[_-]denied/i);accepted=false}
   const left=approval.expiresAt-Date.now(),after=await em.get();
   a.ok(left>0);
   let expected=old;
   if(accepted)for(const [p,v]of Object.entries(patch)){
    const actual=parts(p).reduce((o,k)=>o?.[k],after);
    function resolve(x,y){
     if(x?.['.sv']==='timestamp'){a.ok(Number.isSafeInteger(y));return y}
     if(x&&typeof x==='object')return Object.fromEntries(Object.entries(x).map(([k,z])=>[k,resolve(z,y?.[k])]));
     return x;
    }
    expected=put(expected,parts(p),resolve(v,actual));
   }
   console.log({accepted,left,marker:after.sv_sale_payment_history.v1.current.s.complete});
   a.equal(digest(normalizeRtdb(expected)),digest(normalizeRtdb(after)));
  }
 });
});
