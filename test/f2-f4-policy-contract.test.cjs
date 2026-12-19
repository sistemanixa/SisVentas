'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {normalizeRtdb}=require('../cotizador/payment-membership-index');
const {trace}=require('./helpers/shared-rtdb-trace.cjs');
const {endpoint}=require('./helpers/shared-rtdb-lab.cjs');
for(const family of ['F2','F4'])test(family+' offline conditional archive and operator invariants',async t=>{
 for(const [key,v] of Object.entries({FIREBASE_DATABASE_EMULATOR_HOST:'127.0.0.1:9909',SV_JOINT_EXCLUSIVE:'demo-joint-00000000-0000'})){
  const old=process.env[key];process.env[key]=v;
  t.after(()=>{if(old===undefined)delete process.env[key];else process.env[key]=old});
 }
 let state=null,version=0,conflicts=0;
 const log=[],url=endpoint();
 const reply=(status=200)=>Response.json(state,{status,headers:{etag:JSON.stringify(String(version))}});
 function transport(client){return async(target,init)=>{
  a.equal(String(target),String(url));
  if((init.method||'GET')==='GET')return reply();
  a.equal(init.method,'PUT');
  if(new Headers(init.headers).get('if-match')!==JSON.stringify(String(version))){
   conflicts++;a.equal(client,'A');return reply(412);
  }
  const next=normalizeRtdb(JSON.parse(init.body));
  a.equal(next.revision,version+1);
  const entries=Object.values(next.archive||{});
  a.equal(entries.length,version);
  const d=next.data;
  a.equal(d.sv_chat_roles.u.activo,true);
  a.equal(d.sv_chat_roles.u.rol,'admin');
  a.equal(d.sv_access_resets.u.version,1);
  a.equal(d.sisventas.config.stockFlow.cutId,'fixture-cut');
  const indexes=[d.sv_client_history?.v1?.state,d.sv_sale_financial_dependencies?.v1?.coverage,d.sv_labor_indexes?.paymentRefs_v1?.coverage].map(x=>x?.ready===true);
  a.deepEqual(indexes,[true,true,true]);
  if(state){
   for(const [k,v]of Object.entries(state.archive||{}))a.deepEqual(next.archive[k],v);
   const added=entries.filter(x=>x.revision===next.revision);
   a.equal(added.length,1);
   const entry=added[0];
   const backup=JSON.parse(entry.backup),receipt=JSON.parse(entry.receipt);
   if(['delivery','undoDelivery'].includes(entry.purpose)){
    a.equal(backup.uid,'u');
    a.equal(backup.operationId,entry.opId);
    a.equal(require('../cotizador/labor-guard').digest(backup),receipt.result.backupHash);
    a.deepEqual(receipt,d.sv_labor_receipts[entry.opId]);
   }else a.deepEqual(normalizeRtdb(backup),state.data);
   a.ok(entry.frameHash&&entry.operationId&&JSON.parse(entry.receipt));
   a.deepEqual(d.sv_permisos,state.data.sv_permisos);
   a.deepEqual(d.sisventas.pagos,state.data.sisventas.pagos);
   log.push({purpose:entry.purpose,revision:next.revision,client,indexes});
  }
  version++;state=next;return reply();
 }}
 if(family==='F2')await require('./helpers/f2-chain.cjs').run(t,transport('A'),transport('B'));
 else await require('./f4-shared-manifests.cjs').run(trace(url,transport('A')).request);
 a.equal(version,family==='F2'?8:3);
 a.equal(conflicts,family==='F2'?1:0);
 t.diagnostic(JSON.stringify(log));
});
