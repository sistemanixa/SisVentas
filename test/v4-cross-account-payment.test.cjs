'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),{webcrypto}=require('node:crypto');
const {createCoordinatedBackend}=require('./helpers/coordinated-backend.cjs');
const {load}=require('./helpers/app-functions.cjs');
const Recovery=require('../js/core/labor-write-recovery');
const Financial=require('../js/core/financial-commands');
const Account=require('../js/core/client-account-reader.v1');
const Pages=require('../js/core/commercial-pages-reader.v1');
const Payments=require('../cotizador/payment-commands');
const file=id=>fs.readFileSync(require.resolve(id),'utf8');
// Same DOM vocabulary as the single-form idempotency tests. Replace their
// canned saving mock with the actual app, shared writer and recovery modules.
const form=Function('require',file('./payment-entry-idempotency.test.cjs').split('for(const kind of [')[0]+'\nreturn fixture;')(require);
const accountSource=file('../js/modules/client-account-host.v1');
const host=file('../js/modules/collections-indexed-host.v1');
const clickSource=host.split('node.onclick=async()=>').find(v=>v.startsWith('{node.disabled=true;try{const selected=await reader.selection(')).split(';box.appendChild(node)')[0];
const sameSource=host.slice(host.indexOf('const authorized='),host.indexOf('const observedNewer='));
const formatMoney=host.split(',money=')[1].split(',esc=')[0];
const pendingSales=vm.runInNewContext('('+accountSource.split(/\r?\n/).find(s=>s.trim().startsWith('function pendingSales('))+')');
const key='ppto_PP_6001',salePath='sisventas/ventas/'+key;
const sale={id:'V-6001',presupuestoFbKey:'PP_6001',conversionId:'39ff3b7d-fe6e-46f3-8786-cc7f54143bfd',clienteFbKey:'c',cliente:'Cliente ficticio',
 fecha:'2026-12-16',total:100,subtotal:100,conIva:false,items:[{cod:'P',punit:100,qty:1,costoUnitarioCompra:40}],responsableUid:'u',comisionHabilitada:false};
const tokens={u:'fixture-token',v:'fixture-second'};
function storage(){
 const m=new Map();
 return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};
}
async function setup(){
 const b=await createCoordinatedBackend({clientes:{c:{id:'c',nombre:sale.cliente}},ventas:{[key]:sale},pagos:{},
  presupuestos:{PP_6001:{id:'PP-6001',estado:'convertido',ventaFbKey:key,ventaId:sale.id,conversionId:sale.conversionId,clienteFbKey:'c',total:100}},
  inventario_operativo:{P:{general:3,stockFlowRevision:4}},comisiones:{otro:{monto:7}},gastos:{otro:{monto:9}}},{secondCommercialActor:true});
 const db={ref:path=>({get:async()=>({val:()=>b.get(path)})})};
 b.payments=Payments.createPaymentCommands({authorize:b.gateway.authorize,db,guard:b.guard,store:b.store,enabled:true});
 b.events=[];b.checked=[];
 return b;
}
async function read(b,uid){
 const auth={uid},db={},capture=()=>({uid,auth,db,role:'admin',online:true,canReadAccounts:true,canReadPayments:true,permissionRevision:1,route:'cuentacorriente'});
 const account=Account.create({capture,read:async p=>b.get(p),query:async(p,{after,limit})=>{
  const rows=Object.entries(b.get(p)||{}).sort(([x],[y])=>x.localeCompare(y));
  return Object.fromEntries(rows.filter(([id])=>!after||id>after).slice(0,limit));
 }});
 const pages=Pages.create({capture:()=>({...capture(),route:'cobranzas'}),sdk:{ref:(_,p)=>p,get:async p=>({val:()=>b.get(p)})}});
 const list=await account.page();a.equal(list.rows.length,1);
 const id=list.rows[0].id;
 const [sales,payments,totals,open,settled,selection,collection]=await Promise.all([
  account.members(id,'sales'),account.members(id,'payments'),account.totals(),account.page({status:'pending'}),
  account.page({status:'settled'}),pages.selection(key),pages.totals({collection:true})
 ]);
 return {pending:pendingSales(sales.rows),account:sales.account,payments:payments.rows,totals:totals.totals,pages,
  open:open.rows,settled:settled.rows,row:selection.row,collection:collection.totals};
}
function converged(view,remaining,count,conversionId=sale.conversionId){
 const {account,totals,open,settled,row,collection,payments,pending}=view;
 const owed=remaining>0?1:0;
 for(const r of [account,totals,row]){
  a.equal(r.balanceCents,remaining);a.equal(r.paidCents,10000-remaining);a.equal(r.totalCents,10000);
 }
 a.equal(row.conversionId,conversionId);a.equal(collection.debtCents,remaining);
 a.equal(collection.debtorCount,owed);a.equal(totals.debtors,owed);
 a.equal(collection.activePayments,count);a.equal(account.activePayments,count);a.equal(payments.length,count);
 a.equal(payments.reduce((n,r)=>n+r.amountCents,0),10000-remaining);
 a.equal(open.length,owed);a.equal(settled.length,1-owed);a.equal(pending.length,owed);
 if(owed)a.equal(pending[0]._svAccountBalanceCents,remaining);
}
async function operator(b,kind,uid,amount,session=storage()){
 const o=form(kind),{c}=o,view=await read(b,uid),signal=Promise.withResolvers();
 const field=id=>c.document.getElementById(id);
 Object.assign(c,{currentUserUid:uid,currentUser:'Operador '+uid,crypto:webcrypto,CustomEvent,sessionStorage:session,
  fbAuth:{currentUser:{uid}},fbDB:{app:{options:{databaseURL:'https://payments.invalid/'}}},
  fbPush:()=>({key:webcrypto.randomUUID()}),_cobroNuevaClave:()=>webcrypto.randomUUID(),
  SVServiceAuth:{headers:async base=>({...base,Authorization:'Bearer '+tokens[uid]})},
  SISVENTAS_FUNCTIONS:{cotizadorProveedor:'https://fixture.invalid'},SisVentas:{carga:{mostrar:()=>()=>{}}},
  _ccClienteKeyActual:'c',_cobMonedaActual:'ARS',_hide(){},_setMontoInput(){},_ccVentasPendientesActuales:()=>view.pending,
  _svSaldoPendienteVenta:v=>v._svAccountBalanceCents/100,SVCommercialPagesHost:{activeRoute:()=>kind==='cobranzas'}});
 o.setMonto(amount);
 load(c,['_ccPlanImputacion','selVentaCob','_svResolverVentaRegistro','_cobranzaSaldoPendiente','_cobranzaEstadoMonto',
   'normalizarNumeroExcel','registrarCobrosCanonicos','_svCargaOperacion_registrarCobrosCanonicos','cobranzaMontoRapido','calcSaldoTrasCobranza']);
 if(kind==='cobranzas'){
  const capture=()=>({uid:c.currentUserUid,auth:c.fbAuth.currentUser,db:c.fbDB,role:c.currentRole,permissionRevision:1,route:'cobranzas',online:true,canReadPayments:true});
  const node={},click=vm.runInNewContext(sameSource+'const money='+formatMoney+';(async()=>'+clickSource+')',
    {root:c,node,reader:view.pages,row:view.row,version:1,selectionEpoch:1,capture,context:capture()});
  await click();a.equal(node.disabled,false);a.equal(c._svPagedCollectionSelected?.conversionId,view.row.conversionId);
  for(const fieldId of ['cob-nuevo-saldo','cob-equivalente-ars'])field(fieldId).style={};
  if(Math.round(amount*100)===view.row.balanceCents){
   c.cobranzaMontoRapido(1);
   a.equal(field('cob-monto').dataset.saldoTotal,'true');a.equal(c._cobranzaEstadoMonto().montoARS,amount);
  }
 }
 c.fetch=async(url,opt)=>{
  const {pathname}=new URL(url);const body=JSON.parse(opt.body);
  const actor=await b.gateway.authorize({method:opt.method,url:pathname,headers:{authorization:opt.headers.Authorization}});
  a.equal(actor.uid,uid);
  if(pathname==='/laboral/capacidades')return Response.json({ok:true,payments:{enabled:b.payments.capability(),version:1},adminExpense:{enabled:false,version:1}});
  if(pathname==='/laboral/operacion'){
   b.checked.push({uid,body});return Response.json(await b.gateway.resolve(actor,body));
  }
  a.equal(pathname,'/cobranzas/operacion');
  const event={uid,body};b.events.push(event);
  if(b.arrive)await b.arrive(event);
  try{
   const result=await b.payments.execute(actor,body);
   event.committed=result.committed;event.replayed=result.replayed;
   if(b.drop===uid){b.drop=null;throw Error('Respuesta interrumpida después de confirmar');}
   return Response.json(result);
  }catch(error){
   if(!error.statusCode)throw error;
   event.code=error.code;event.status=error.statusCode;
   return Response.json({ok:false,code:error.code,mensaje:error.message},{status:error.statusCode});
  }
 };
 c.document.addEventListener('sisventas:labor-write-recovery',event=>{if(event.detail?.status==='unknown')signal.resolve(event.detail);});
 c.SVLaborWriteRecovery=Recovery.create(c);c.SVLaborWriteRecovery.restore();
 c.SVFinancialCommands=Financial.create(c);
 return {...o,session,view,recovery:c.SVLaborWriteRecovery,unknown:signal.promise,uid};
}
async function send(o){
 const task=o.start();
 await Promise.race([task,o.unknown.then(()=>a.fail('Se pidió verificar un intento: '+JSON.stringify(o.notices)))]);
}
function unchanged(b,source){
 for(const k of ['inventario_operativo','comisiones','gastos','presupuestos','sentinel'])a.deepEqual(b.state.sisventas[k],source[k],k);
 const row=b.get(salePath);
 for(const [k,v] of Object.entries(sale))a.deepEqual(row[k],v,k);
}
for(const winner of ['u','v'])test('V4-06 · mismo centavo desde Cuenta y Cobranzas, confirma '+winner,async()=>{
 const b=await setup(),source=structuredClone(b.state.sisventas);
 const first=await operator(b,'cuenta','u',99.99);converged(first.view,10000,0);
 await send(first);a.equal(b.get(salePath).totalPagado,99.99,JSON.stringify({notes:first.notices,events:b.events}));
 const ops=[await operator(b,'cuenta','u',0.01),await operator(b,'cobranzas','v',0.01)];
 for(const o of ops)converged(o.view,1,1);
 // Order the two submissions at the transport boundary. Both predate
 // the commit; the product's own guard serializes processing.
 const both=Promise.withResolvers(),locked=Promise.withResolvers(),acquire=b.store.acquire;
 b.arrive=event=>{
  if(b.events.length===3)both.resolve();
  return event.uid===winner?both.promise:locked.promise;
 };
 b.store.acquire=async(...args)=>{await acquire(...args);locked.resolve();};
 const tasks=ops.flatMap(o=>[send(o),o.start()]);
 await Promise.race([both.promise,...[tasks[0],tasks[2]].map(p=>p.then(()=>a.fail('Faltó un envío: '+ops.map(o=>o.notices.join()))))]);
 await Promise.all(tasks);
 a.equal(b.events.length,3);
 const last=b.events.slice(1),good=last.find(e=>e.uid===winner),bad=last.find(e=>e.uid!==winner);
 a.equal(good.committed,true,JSON.stringify(ops.map(o=>o.notices)));a.equal(bad.status,409);a.equal(bad.code,'SV_PAYMENT_BALANCE_CHANGED');
 a.notEqual(good.body.id,bad.body.id);
 for(const e of last){
  const s=e.body.opciones.solicitudes[0];
  a.equal(s.monto,0.01);a.equal(s.ventaFbKey,key);a.equal(s.ventaId,sale.id);
  if(e.uid==='v')a.equal(s.pago.saldoTotalSolicitado,true);
  a.equal(s.presupuestoFbKey,sale.presupuestoFbKey);a.equal(s.conversionId,sale.conversionId);
 }
 for(const o of ops){
  a.equal(o.notices.some(m=>m.startsWith('✓')),o.uid===winner,o.notices.join());
  a.equal(o.c.printed||0,o.uid===winner&&o.uid==='v'?1:0);
  if(o.uid!==winner)a.match(o.notices.join(),/saldo.*cambi/i);
  a.equal(o.recovery.state(),null);a.equal(o.c._ccPagoIntento??o.c._cobroIntento??null,null);
  const reload=await operator(b,o.uid==='u'?'cuenta':'cobranzas',o.uid,0.01,o.session);
  a.equal(reload.recovery.state(),null);converged(reload.view,0,2);
 }
 a.equal(b.commits.length,2);a.equal(b.get(salePath).estadoPago,'pago_total');
 a.equal(b.get('sv_labor_receipts/'+good.body.id).actorUid,winner);
 a.equal(Object.keys(b.get('sv_labor_receipts')).length,2);
 a.equal(Object.keys(b.get('sisventas/pagos')).length,2);
 a.equal(b.get('sisventas/pagos/'+good.body.opciones.solicitudes[0].pago.fbKey).monto,0.01);
 a.equal(b.get('sv_labor_receipts/'+bad.body.id),null);
 a.equal(Object.keys(b.get('sisventas/cobros_grupos')).length,2);
 const group=b.get('sisventas/cobros_grupos/'+good.body.opciones.grupoPago);
 a.equal(group.commandId,good.body.id);a.deepEqual(group.pagoKeys,{[good.body.opciones.solicitudes[0].pago.fbKey]:true});
 a.equal(b.get('sisventas/cobros_grupos/'+bad.body.opciones.grupoPago),null);
 a.equal(b.get('sisventas/pagos/'+bad.body.opciones.solicitudes[0].pago.fbKey),null);
 a.equal(b.events.length,3);a.deepEqual(b.checked,[]);a.deepEqual(b.direct,[]);unchanged(b,source);
});
for(const kind of ['cuenta','cobranzas']){
 test('V4-06 · '+kind+' pierde acuse, otra vista recarga y consulta sin segundo cobro',async()=>{
  const b=await setup(),source=structuredClone(b.state.sisventas);
  const first=await operator(b,kind,'u',100),other=await operator(b,kind==='cuenta'?'cobranzas':'cuenta','v',100);
  b.drop='u';
  const running=first.start();
  const info=await Promise.race([first.unknown,running.then(()=>a.fail(first.notices.join()))]);
  a.equal(info.id,b.events[0].body.id);a.equal(info.uid,'u');
  a.equal(b.commits.length,1);a.equal(b.get(salePath).totalPagado,100);
  const before=structuredClone(b.state.sisventas),receipt=b.get('sv_labor_receipts/'+info.id);
  a.equal(receipt.actorUid,'u');a.equal(receipt.result.committed,true);
  a.equal(first.notices.some(m=>m.startsWith('✓')),false);
  await send(other);
  a.equal(b.events.length,2);a.equal(b.events.at(-1).code,'SV_PAYMENT_BALANCE_CHANGED');
  a.equal(other.recovery.state(),null);a.equal(b.get('sv_labor_receipts/'+b.events.at(-1).body.id),null);
  first.recovery.clear();await running;
  a.equal(first.notices.some(m=>m.startsWith('✓')),false);
  const foreign=await operator(b,kind,'v',100,first.session);
  a.equal(foreign.recovery.state(),null);a.equal((await foreign.recovery.check()).status,'none');
  const fresh=await operator(b,kind,'u',100,first.session);
  a.equal(fresh.recovery.state().id,info.id);
  a.throws(()=>fresh.recovery.assertAvailable(),{code:'SV_LABOR_PENDING_OPERATION'});
  a.equal((await fresh.recovery.check()).status,'confirmed');
  a.equal((await fresh.recovery.check()).status,'none');
  a.deepEqual(b.checked,[{uid:'u',body:{id:info.id,digest:info.digest}}]);
  const again=await operator(b,kind,'u',100,first.session);a.equal(again.recovery.state(),null);
  for(const who of [foreign,fresh,again])converged(who.view,0,1);
  a.equal(b.events.length,2);a.equal(b.commits.length,1);
  a.deepEqual(b.get('sv_labor_receipts/'+info.id),receipt);
  a.deepEqual(b.state.sisventas,before);unchanged(b,source);
 });
 test('V4-06 · '+kind+' seleccionó un ciclo ya reemplazado: rechazo final sin pedir consulta',async()=>{
  const b=await setup(),old=await operator(b,kind,'u',100);
  // A new cycle occupies the same deterministic key. The old controller
  // keeps the previous selection, while ALL current projections are fresh.
  const conversionId=webcrypto.randomUUID();
  const fresh=await createCoordinatedBackend({...b.state.sisventas,
    ventas:{[key]:{...sale,id:'V-6002',conversionId}},
    presupuestos:{PP_6001:{...b.get('sisventas/presupuestos/PP_6001'),ventaId:'V-6002',conversionId}}
  },{secondCommercialActor:true});
  Object.assign(b.state,fresh.state);
  const before=structuredClone(b.state.sisventas);
  const task=old.start();
  const state=await Promise.race([old.unknown,task.then(()=>null)]);
  a.equal(b.events.length,1);a.equal(b.events[0].status,409);
  a.equal(b.events[0].code,'SV_PAYMENT_SALE_CHANGED');a.deepEqual(b.state.sisventas,before);
  a.equal(b.commits.length,0);a.equal(state,null,'La venta cambió y el servidor ya denegó el pago');
  a.equal(old.recovery.state(),null);a.equal(old.c._ccPagoIntento??old.c._cobroIntento??null,null);
  a.equal(old.c.printed||0,0);
  a.equal((await operator(b,kind,'u',100,old.session)).recovery.state(),null);
  a.match(old.notices.join(),/conversión cambió/i);a.deepEqual(b.checked,[]);
  converged(await read(b,'u'),10000,0,conversionId);
 });
}

test('V4-06 · un 503 no retira el intento, consultar impide que se aplique un envío tardío',async()=>{
 const b=await setup(),before=structuredClone(b.state.sisventas);
 const o=await operator(b,'cobranzas','v',100),endpoint=o.c.fetch;
 let delayed;
 o.c.fetch=async(url,options)=>{
  if(!url.endsWith('/cobranzas/operacion'))return endpoint(url,options);
  delayed=()=>endpoint(url,options);
  return Response.json({ok:false,code:'SV_PAYMENT_SALE_CHANGED',mensaje:'No se pudo confirmar'},{status:503});
 };
 const running=o.start();
 const info=await Promise.race([o.unknown,running.then(()=>a.fail(o.notices.join()))]);
 a.equal(o.recovery.state().id,info.id);a.equal(b.events.length,0);
 a.equal((await o.recovery.check()).status,'rejected');await running;
 a.equal(o.recovery.state(),null);a.equal(o.c.printed||0,0);
 const receipt=b.get('sv_labor_receipts/'+info.id);
 a.equal(receipt.result.committed,false);a.equal(receipt.result.code,'SV_LABOR_CANCELLED');
 // El endpoint responde HTTP 200 con el resultado negativo del intento cancelado.
 const late=await delayed(),data=await late.json();
 a.equal(late.status,200);a.equal(data.ok,false);a.equal(data.committed,false);
 a.equal(data.code,'SV_LABOR_CANCELLED');a.equal(b.events[0].body.id,info.id);
 a.deepEqual(b.get('sv_labor_receipts/'+info.id),receipt);a.deepEqual(b.state.sisventas,before);
 a.equal(b.checked.length,1);a.equal(o.notices.some(m=>m.startsWith('✓')),false);
 converged(await read(b,'u'),10000,0);
});

for(const kind of ['cuenta','cobranzas'])test('V4-06 · '+kind+' consulta sin recargar, la relectura fallida no repite el cobro',async()=>{
 const b=await setup(),o=await operator(b,kind,'u',100);
 b.drop='u';
 const running=o.start();
 const info=await Promise.race([o.unknown,running.then(()=>a.fail(o.notices.join()))]);
 const before=structuredClone(b.state.sisventas),receipt=b.get('sv_labor_receipts/'+info.id);
 a.equal(b.commits.length,1);a.equal(b.events[0].committed,true);
 // La consulta encuentra el recibo. Al recuperar sus filas, falla la
 // lectura puntual del pago. El servicio real debe conservar el acuse.
 const readAsUser=b.store.readAsUser,again=Promise.withResolvers();
 let interrupted=false;
 b.store.readAsUser=async(path,actor)=>{
  if(!interrupted&&path.startsWith('sisventas/pagos/')){interrupted=true;throw Error('Lectura interrumpida');}
  return readAsUser(path,actor);
 };
 o.c.document.addEventListener('sisventas:labor-write-recovery',e=>{
  if(interrupted&&e.detail?.status==='unknown')again.resolve(e.detail);
 });
 a.equal((await o.recovery.check()).status,'confirmed');
 const next=await Promise.race([again.promise,running.then(()=>a.fail(o.notices.join()))]);
 a.equal(next.id,info.id);a.equal(next.digest,info.digest);
 a.equal(b.events[1].status,503);a.equal(b.events[1].code,'SV_LABOR_COMMIT_UNCONFIRMED');
 a.equal(o.notices.some(m=>m.startsWith('✓')),false);a.equal(o.c.printed||0,0);
 a.equal((await o.recovery.check()).status,'confirmed');
 await running;
 a.equal(o.recovery.state(),null);a.equal(o.notices.filter(m=>m.startsWith('✓')).length,1);
 a.equal(o.c.printed||0,kind==='cobranzas'?1:0);
 a.equal(b.checked.length,2);a.equal(b.events.length,3);
 for(const event of b.events)a.deepEqual(event.body,b.events[0].body);
 a.equal(b.events[2].replayed,true);a.equal(b.commits.length,1);
 a.deepEqual(b.state.sisventas,before);a.deepEqual(b.get('sv_labor_receipts/'+info.id),receipt);
 converged(await read(b,'v'),0,1);
});
