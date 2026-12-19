'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {create,prerequisites}=require('./helpers/ot-fields-native-rules-fixture.cjs');
const {build}=require('./helpers/payment-history-rules-lab.cjs');
const index=require('../js/core/permission-index');
async function main(){
 a.equal(process.argv[2],'--exclusive');
 const runtime=prerequisites(),rules=build(fs.readFileSync(runtime.rulesBase));
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'history-demo-'));
 runtime.rulesBase=path.join(dir,'rules.json');fs.writeFileSync(runtime.rulesBase,JSON.stringify(rules));
 const record={schema:1,saleKey:'s',saleId:'V1',revision:1,generation:'g',complete:true,conversionId:'c',
 paymentHistory:{schema:1,complete:true,source:'global',count:1,paidAmount:15,payments:[{fbKey:'p',monto:15}]}};
 const marker={saleId:'V1',revision:1,generation:'g',complete:true,conversionId:'c'};
 const base='sv_sale_payment_history/v1/',roles=['admin','administrativo','vendedor','tecnico'];
 const state={sisventas:{ventas:{s:{id:'V1',conversionId:'c',responsableUid:'vendedor'}}},
 sv_chat_roles:Object.fromEntries(roles.map(rol=>[rol,{rol,activo:true}])),
 sv_permisos:index.build(Object.fromEntries(roles.map(r=>[r,{permitidos:[],bloqueados:[]}]))),
 sv_sale_payment_history:{v1:{records:{s:record},current:{s:marker}}}};
 const coverage={schema:1,ready:true,generation:'g',sequence:2,matcherHash:'a'.repeat(64)};
 state.sv_sale_payment_history.v1.coverage={...coverage,saleCount:1,revision:1};
 state.sv_labor_indexes={paymentRefs_v1:{coverage}};
 const db=await create({runtime,exactRules:true,state});
 try{
  async function check(uid,ok,label){
   for(const branch of ['records','current']){
    const r=await db.request(base+branch+'/s','GET',undefined,uid);
    const data=await r.json();

    a.equal(r.status,ok?200:401,label+' '+branch);
    if(ok)a.deepEqual(data,branch==='records'?record:marker);
   }
   console.log(label,ok?'ALLOW':'DENY');
  }
  for(const role of roles)await check(role,['admin','vendedor'].includes(role),role);
  const other=structuredClone(state);other.sisventas.ventas.s.responsableUid='administrativo';
  await db.seed(other);await check('vendedor',false,'foreign-sale');await check('administrativo',true,'own-sale');
  await db.seed(state);
  await check('missing',false,'no-profile');
  for(const p of [base+'records',base+'current',base.slice(0,-1)]){
   const r=await db.request(p,'GET',undefined,'admin');a.equal(r.status,401);await r.body.cancel();
  }
  for(const branch of ['current','records']){
   const r=await db.request(base+branch+'/s','PUT',marker,'admin');a.equal(r.status,401);await r.body.cancel();
  }
  console.log('list/write DENY');
  for(const [label,mutate] of Object.entries({
   snapshot:x=>x.sv_sale_payment_history.v1.coverage.revision++,
   missingRevision:x=>delete x.sv_sale_payment_history.v1.coverage.revision,
   index:x=>x.sv_labor_indexes.paymentRefs_v1.coverage.sequence++,
   matcher:x=>x.sv_labor_indexes.paymentRefs_v1.coverage.matcherHash='b'.repeat(64),
   offline:x=>x.sv_sale_payment_history.v1.coverage.ready=false,
   revoked:x=>x.sv_chat_roles.admin.activo=false,
   permission:x=>x.sv_permisos.admin.indiceModulos.detalle=false,
   reset:x=>x.sv_access_resets={admin:{required:true}},
   version:x=>x.sv_access_resets={admin:{version:2}},
   absent:x=>delete x.sisventas.ventas.s,
   identity:x=>x.sisventas.ventas.s.id='V2',
   cycle:x=>x.sisventas.ventas.s.conversionId='d',
   revision:(x,m)=>m.revision++,
   generation:(x,m)=>m.generation='g2',
   missing:(x,m)=>delete x.sv_sale_payment_history.v1.current,
   coverage:(x,m)=>m.complete=false,
   incomplete:(x,m,r)=>r.paymentHistory.complete=false,
   rows:(x,m,r)=>delete r.paymentHistory.payments
  })){
   const x=structuredClone(state),v=x.sv_sale_payment_history.v1;
   mutate(x,v.current.s,v.records.s);await db.seed(x);await check('admin',false,label);
  }
  delete state.sisventas.ventas.s.conversionId;delete record.conversionId;delete marker.conversionId;
  Object.assign(record.paymentHistory,{source:'legacy',count:0});delete record.paymentHistory.payments;
  await db.seed(state);await check('admin',true,'legacy-empty');
 }finally{await db.close();fs.unlinkSync(runtime.rulesBase);fs.rmdirSync(dir);console.log('CLOSED')}
}
main().catch(e=>{console.error(e.message.slice(0,250));process.exitCode=1});
