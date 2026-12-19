'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {create,prerequisites}=require('./helpers/ot-fields-native-rules-fixture.cjs');
const {integrated}=require('./helpers/payment-history-rules-lab.cjs');
const {createLaborRtdbStore}=require('../cotizador/labor-rtdb-store');
const {createLaborGuard}=require('../cotizador/labor-guard');
const {createPaymentCommands}=require('../cotizador/payment-commands');
const I=require('../cotizador/payment-membership-index'),P=require('../cotizador/sale-payment-history-projection');
const Permissions=require('../js/core/permission-index'),LaborIndex=require('../cotizador/labor-index');
const {put,parts,digest}=require('../cotizador/labor-guard');
function fixture(){
 const admin={activo:true,rol:'admin',nombre:'Admin ficticio'};
 const sale={id:'V-0001',responsableUid:'admin',creadorOriginalUid:'admin',total:100,totalPagado:20,estadoPago:'seniado'};
 const sales={v:sale},payments={legacy:{ventaFbKey:'v',ventaId:sale.id,monto:20}};
 let tree={sisventas:{ventas:sales,pagos:payments},sv_labor_config:{schema:1,ready:true},sv_chat_roles:{admin},
  sv_usuarios:{admin:{uid:'admin',...admin}},sv_permisos:Permissions.build({admin:{bloqueados:[],acciones:{}}})};
 const apply=patch=>{for(const [p,v]of Object.entries(patch))tree=put(tree,parts(p),v)};
 apply(LaborIndex.buildIndex(tree.sisventas));
 apply(I.buildIndex(payments,{generation:'payments-demo',ready:true}).patch);
 apply(P.prepare({sales,payments,index:tree.sv_labor_indexes.paymentRefs_v1}));
 return tree;
}
async function run(em,enabled){
 const initial=fixture();await em.seed(initial);
 const actor={uid:'admin',claims:{uid:'admin',name:'Admin ficticio'}},writes=[];
 const store=createLaborRtdbStore({databaseURL:em.base+'/?ns='+em.ns,accessToken:async()=>'owner',fetchImpl:async(url,init)=>{
  const u=new URL(url);a.equal(u.origin,em.base);a.equal(u.searchParams.get('ns'),em.ns);
  if(init.method!=='GET'){
   const auth=JSON.parse(u.searchParams.get('auth_variable_override'));
   a.equal(auth.uid,init.method==='PATCH'?actor.uid:'sv-labor-service');a.equal(auth.token.svLaborService,true);
  }
  const res=await fetch(u,{...init,redirect:'error'});
  if(init.method!=='GET'){
   console.log(enabled?'explicit':'sequence',init.method,res.status);
   if(init.method==='PATCH')writes.push({status:res.status,patch:JSON.parse(init.body)});
  }
  return res;
 }});
 const guard=createLaborGuard({store,salePaymentHistory:true,salePaymentHistorySequence:!enabled});
 const db={ref:p=>({get:async()=>{const v=await store.read(p);return {val:()=>v}}})};
 const {execute}=createPaymentCommands({authorize:()=>actor,db,guard,store,enabled:true});
 const body={id:'emulator-register-101',kind:'registrar',opciones:{grupoPago:'group101',montoTotal:30,solicitudes:[{ventaFbKey:'v',pagoKey:'new_payment',monto:30,pago:{fecha:'2026-12-01',medio:'Efectivo'}}]}};
 const history=async code=>{
  for(const b of ['records','current']){
   const r=await em.request(P.ROOT+'/'+b+'/v','GET',undefined,'admin');a.equal(r.status,code);await r.body.cancel();
  }
 };
 await history(200);
 const before=await em.get();
 let error;
 try{await execute(actor,body)}catch(e){error=e;console.log('command',e.code,e.statusCode,e.message.slice(0,100))}
 const after=await em.get();
 a.equal(writes.length,1);
 const {status,patch}=writes[0];
 a.equal(patch['sisventas/pagos/new_payment'].monto,30);
 a.ok(patch['sv_labor_receipts/'+body.id]);a.equal(patch.sv_labor_guard,null);
 if(enabled){
  a.equal(patch[P.ROOT+'/coverage/ready'],false);a.equal(patch[P.ROOT+'/current/v/complete'],false);
  a.equal(status,401);a.ok(error);a.equal(digest(before),digest(after));await history(200);
  console.log('DENY intact');return;
 }
 if(error)throw error;
 a.equal(status,204);a.equal(after.sisventas.ventas.v.totalPagado,50);
 a.equal(after.sisventas.pagos.new_payment.monto,30);
 a.equal(after.sv_labor_indexes.paymentRefs_v1.coverage.sequence,1);
 a.ok(after.sv_labor_receipts[body.id]);
 a.equal(after.sv_sale_payment_history.v1.coverage.ready,true);
 a.equal(after.sv_sale_payment_history.v1.coverage.sequence,0);
 await history(401);console.log('total=50 payment=30 sequence=1 projection=0 records/current DENY');
 a.equal(writes.length,1);
 a.ok(!Object.keys(patch).some(k=>k.startsWith(P.ROOT+'/')));
 const nextIndex=after.sv_labor_indexes.paymentRefs_v1;
 const rebuilt=P.prepare({sales:after.sisventas.ventas,payments:after.sisventas.pagos,index:nextIndex,previous:after.sv_sale_payment_history.v1})[P.ROOT];
 a.equal(rebuilt.coverage.revision,2);a.equal(rebuilt.coverage.sequence,1);
 const restored=put(after,parts(P.ROOT),rebuilt);
 // Sólo preparación de laboratorio de una imagen reconstruida con el productor real.
 await em.seed(restored);await history(200);
 const row=await (await em.request(P.ROOT+'/records/v','GET',undefined,'admin')).json();
 a.equal(row.paymentHistory.paidAmount,50);a.equal(row.paymentHistory.count,2);
 console.log('reseed revision=2 sequence=1 records/current ALLOW count=2 total=50');
 const stable=await em.get();
 await execute(actor,body);
 await a.rejects(execute(actor,{...body,opciones:{...body.opciones,montoTotal:31,solicitudes:[{...body.opciones.solicitudes[0],monto:31}]}}),{statusCode:409});
 a.equal(digest(await em.get()),digest(stable));
 console.log('register replay + changed request 409 intact');
 const annul={id:'emulator-annul-101',kind:'anular',pagoKey:'new_payment',ventaKey:'v',fecha:'2026-12-02',motivo:'Corrección ficticia'};
 await execute(actor,annul);
 a.equal(writes.length,2);
 const second=writes[1];a.equal(second.status,204);
 a.equal(second.patch[I.COVERAGE_PATH].sequence,2);
 a.equal(second.patch['sisventas/pagos/new_payment'].anulado,true);
 a.ok(second.patch['sv_labor_receipts/'+annul.id]);a.equal(second.patch.sv_labor_guard,null);
 a.ok(!Object.keys(second.patch).some(p=>p.startsWith(P.ROOT+'/')));
 const reversed=await em.get();
 a.equal(reversed.sisventas.ventas.v.totalPagado,20);
 a.equal(reversed.sisventas.pagos.new_payment.estado,'anulado');
 a.deepEqual(reversed.sisventas.pagos.legacy,stable.sisventas.pagos.legacy);
 a.deepEqual(reversed.sv_sale_payment_history,stable.sv_sale_payment_history);
 a.deepEqual(reversed.sv_labor_receipts[body.id],stable.sv_labor_receipts[body.id]);
 await history(401);
 console.log('annul total=20 sequence=2 projection=1 records/current DENY');
 const projection=P.prepare({sales:reversed.sisventas.ventas,payments:reversed.sisventas.pagos,
  index:reversed.sv_labor_indexes.paymentRefs_v1,previous:reversed.sv_sale_payment_history.v1})[P.ROOT];
 a.equal(projection.coverage.revision,3);a.equal(projection.coverage.sequence,2);
 await em.seed(put(reversed,parts(P.ROOT),projection));
 await history(200);
 const saved=await em.get(),h=saved.sv_sale_payment_history.v1.records.v.paymentHistory;
 a.equal(h.paidAmount,20);a.equal(h.count,2);
 a.equal(h.payments.filter(p=>p.anulado===true&&p.fbKey==='new_payment').length,1);
 const replay=await execute(actor,annul);a.equal(replay.replayed,true);
 await a.rejects(execute(actor,{...annul,motivo:'Otro motivo'}),{statusCode:409});
 a.equal(digest(await em.get()),digest(saved));a.equal(writes.length,2);
 console.log('annul rebuilt revision=3 records/current ALLOW total=20 count=2 replay + conflict 409 intact');
 const revoked=structuredClone(saved);revoked.sv_chat_roles.admin.activo=false;await em.seed(revoked);
 await a.rejects(execute(actor,{...body,id:'emulator-register-102'}),{statusCode:403});
 a.equal(digest(await em.get()),digest(revoked));a.equal(writes.length,2);
 await a.rejects(execute(actor,annul),{statusCode:403});
 a.equal(digest(await em.get()),digest(revoked));
 console.log('sequence: payment committed, stale reads denied, replay conflict revocation intact');
}
async function main(){
 a.equal(process.argv[2],'--exclusive');
 const runtime=prerequisites(),rules=integrated(fs.readFileSync(runtime.rulesBase));
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'demo-history-writer-'));
 runtime.historyDemo=true;runtime.rulesSetupTimeoutMs=240000;runtime.rulesBase=path.join(dir,'rules.json');
 fs.writeFileSync(runtime.rulesBase,JSON.stringify(rules));
 const em=await create({runtime,exactRules:true,state:fixture()});
 try{for(const enabled of (process.argv[3]==='--sequence'?[false]:[true,false]))try{await run(em,enabled)}catch(e){console.error(e.stack.split('\n').slice(0,8).join('\n'));process.exitCode=1}}
 finally{await em.close();fs.unlinkSync(runtime.rulesBase);fs.rmdirSync(dir);console.log('CLOSED')}
}
main().catch(e=>{console.error(e.message.slice(0,180));process.exitCode=1});
