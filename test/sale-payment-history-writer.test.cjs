'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {createLaborGuard}=require('../cotizador/labor-guard');
const {createLaborRuntime}=require('../cotizador/labor-runtime');
const {createPaymentCommands}=require('../cotizador/payment-commands');
const I=require('../cotizador/payment-membership-index');
const H=require('../cotizador/sale-payment-history-projection');
const {createBackend,apply}=require('./helpers/labor-ui-flow.cjs');
const globalReady=H.ROOT+'/coverage/ready',complete=k=>H.ROOT+'/current/'+k+'/complete';
const operator=uid=>({uid,claims:{uid,name:'Persona de prueba'}});
function request(key,amount=100){
 return {id:'payment-test-'+key,kind:'registrar',opciones:{grupoPago:'group_'+key,montoTotal:amount,
  solicitudes:[{ventaFbKey:'v',pagoKey:key,monto:amount,pago:{fecha:'2026-12-01'}}]}};
}
function setup(enabled=true,sequence=false){
 const f=createBackend({ventas:{v:{id:'V-001',total:100,totalPagado:0},other:{id:'V-002',total:50}},pagos:{}},
  {secondCommercialActor:true});
 apply(f.state,I.buildIndex({},{generation:'payments-demo',ready:true}).patch);
 function rebuild(){
  const {ventas:sales,pagos:payments}=f.state.sisventas;
  const patch=H.prepare({sales,payments,index:f.get(I.INDEX_ROOT),previous:f.get(H.ROOT)});
  apply(f.state,patch);
 }
 rebuild();
 const db={ref:p=>({get:async()=>({val:()=>f.get(p)})})};
 function connect(store=f.store,delay){
  const guard=createLaborGuard({store,delay,salePaymentHistory:enabled,salePaymentHistorySequence:sequence});
  const commands=createPaymentCommands({authorize:f.gateway.authorize,db,guard,store,enabled:true});
  return {guard,execute:commands.execute};
 }
 const {guard,execute}=connect();
 const write=input=>guard.run({uid:'sv-labor-service',mode:'server',operation:'service-write',input},
  scope=>scope.update(input));
 return {...f,connect,guard,execute,write,rebuild};
}
function markers(patch){
 return Object.fromEntries(Object.entries(patch).filter(([p])=>p.startsWith(H.ROOT+'/')));
}
function checkPayment(f,key){
 a.equal(f.get(globalReady),false);
 a.equal(f.get(complete('v')),false);
 a.equal(f.get(complete('other')),true);
 const patch=f.commits.at(-1);
 a.deepEqual(markers(patch),{[complete('v')]:false,[globalReady]:false});
 a.ok(patch['sisventas/pagos/'+key]);
 a.ok(patch[I.COVERAGE_PATH]);
 a.equal(patch.sv_labor_guard,null);
 a.equal(Object.keys(patch).filter(p=>p.startsWith('sv_labor_receipts/')).length,1);
 a.ok(!f.reads.some(([,p])=>p===H.ROOT||p.startsWith(H.ROOT+'/')||p==='sisventas/pagos'||p==='sisventas/ventas'));
}
test('El registro y la anulación invalidan en el mismo lote sin borrar filas ni afectar cuentas ajenas',async()=>{
 const f=setup(),initial=f.get(H.ROOT+'/records');
 await f.execute(operator('u'),request('p',34.25));
 checkPayment(f,'p');
 a.deepEqual(f.get(H.ROOT+'/records'),initial);
 a.equal(f.get('sisventas/ventas/v/totalPagado'),34.25);
 f.rebuild();
 a.equal(f.get(H.ROOT+'/records/v/paymentHistory/paidAmount'),34.25);
 a.equal(f.get(globalReady),true);
 await f.execute(operator('u'),{id:'annul-example-01',kind:'anular',ventaKey:'v',pagoKey:'p',motivo:'Prueba'});
 checkPayment(f,'p');
 a.equal(f.commits.length,2);
 a.equal(f.get('sisventas/ventas/v/totalPagado'),0);
 f.rebuild();
 const h=f.get(H.ROOT+'/records/v/paymentHistory');
 a.equal(h.paidAmount,0);a.equal(h.count,1);a.equal(h.payments[0].anulado,true);
});
test('Dos operadores intentan cobrar el mismo saldo, sólo el ganador cambia la proyección',async()=>{
 const f=setup();
 const replies=await Promise.allSettled(['u','v'].map(uid=>f.execute(operator(uid),request('new_'+uid))));
 const won=replies.findIndex(x=>x.status==='fulfilled');
 a.notEqual(won,-1);
 a.equal(replies[1-won].reason.code,'SV_PAYMENT_BALANCE_CHANGED');
 const uid=['u','v'][won],key='new_'+uid;
 a.equal(f.commits.length,1);checkPayment(f,key);
 a.deepEqual(Object.keys(f.get('sisventas/pagos')),[key]);
 a.equal(f.get('sisventas/ventas/v/totalPagado'),100);
 a.equal(f.get(I.COVERAGE_PATH).sequence,1);
 a.equal(f.get('sv_labor_receipts/payment-test-'+key).actorUid,uid);
 f.rebuild();
 a.equal(f.get(H.ROOT+'/records/v/paymentHistory/count'),1);
 a.equal(f.get(H.ROOT+'/records/v/paymentHistory/paidAmount'),100);
});
test('Acuse perdido y corte ya renovado, reutilizar el mismo intento no invalida de nuevo',async()=>{
 const f=setup(),actor=operator('u'),body=request('p');
 const first=f.connect({...f.store,async commit(...args){await f.store.commit(...args);throw Error('acuse perdido');}});
 await a.rejects(first.execute(actor,body),/acuse perdido/);
 checkPayment(f,'p');
 f.rebuild();
 const after=structuredClone(f.state);
 const retry=await f.connect().execute(actor,body);
 a.equal(retry.replayed,true);
 a.equal(f.commits.length,1);a.deepEqual(f.state,after);
 await a.rejects(f.execute(operator('v'),body),{statusCode:409});
 a.deepEqual(f.state,after);
});
test('Fallo de escritura conserva tanto saldo como disponibilidad y permite reintento explícito',async()=>{
 const f=setup(),before=structuredClone(f.state);
 f.setRejectPatch(patch=>{a.equal(patch[globalReady],false);throw Error('rechazo de lote');});
 await a.rejects(f.execute(operator('u'),request('p')),/rechazo de lote/);
 a.deepEqual(f.state,before);a.equal(f.commits.length,0);
 f.setRejectPatch(null);
 await f.execute(operator('u'),request('p'));
 checkPayment(f,'p');
});
test('Cambio del rol antes del commit impide confirmar el pago y la invalidación',async()=>{
 const f=setup(),get=f.store.read;
 const other=f.connect({...f.store,async read(p){
  if(p==='sv_labor_config')f.state.sv_chat_roles.u.activo=false;
  return get(p);
 }});
 await a.rejects(other.execute(operator('u'),request('p')),{statusCode:403});
 a.equal(f.commits.length,0);a.equal(f.get(globalReady),true);a.equal(f.get(complete('v')),true);
 a.equal(f.get('sisventas/ventas/v/totalPagado'),0);
});
test('Edición por hoja y eliminación de venta sólo invalidan su propio marcador',async()=>{
 const f=setup();
 await f.write({'sisventas/ventas/v/observaciones':'Ejemplo'});
 a.deepEqual(markers(f.commits[0]),{[complete('v')]:false});
 a.equal(f.get(globalReady),true);a.equal(f.get(complete('other')),true);
 await f.write({'sisventas/ventas/other':null});
 a.deepEqual(markers(f.commits[1]),{[complete('other')]:false});
});
test('Alterar el índice de pagos sin editar la venta retira la cobertura global',async()=>{
 const f=setup();
 // El transporte general de la fixture sólo reconoce server y usuarios.
 // Capturar el lote de mantenimiento con la identidad que usa labor-bootstrap.
 const batches=[];
 const {guard}=f.connect({...f.store,async commit(patch,lease,actor){
  a.equal(lease.fence,f.state.sv_labor_guard.fence);
  a.equal(actor.mode,'bootstrap');a.equal(actor.uid,'sv-labor-service');
  batches.push(structuredClone(patch));apply(f.state,patch);
 }});
 await guard.run({uid:'sv-labor-service',mode:'bootstrap',operation:'prepare-labor-indexes'},
  scope=>scope.update({[I.COVERAGE_PATH+'/ready']:false}));
 a.equal(batches.length,1);a.deepEqual(markers(batches[0]),{[globalReady]:false});
 a.equal(f.get(globalReady),false);a.equal(f.get(complete('v')),true);
});
test('Una actualización ajena a pagos y ventas no agrega escrituras de historial',async()=>{
 const f=setup();
 await f.write({'sisventas/clientes/c/nota':'Prueba'});
 a.deepEqual(markers(f.commits[0]),{});
});
test('Opción interna apagada conserva el circuito sin cobertura instalada',async()=>{
 const f=setup(false);delete f.state.sv_sale_payment_history;
 await f.execute(operator('u'),request('p'));
 a.deepEqual(markers(f.commits[0]),{});a.equal(f.get(H.ROOT),null);
 a.throws(()=>createLaborRuntime({enabled:false,salePaymentHistory:true}),/coordinado/);
 a.throws(()=>createLaborGuard({store:f.store,salePaymentHistory:'true'}),/explícita/);
});
test('La rama derivada queda fuera de los cambios solicitables incluso en lotes mixtos',async()=>{
 const f=setup();
 for(const p of ['sv_sale_payment_history',H.ROOT,globalReady,complete('v'),H.ROOT+'/records/v']){
  a.equal(f.guard.affects(p),true);
  await a.rejects(f.write({[p]:true,'sisventas/ventas/v/observaciones':'invalido'}),{statusCode:400});
 }
 a.equal(f.commits.length,0);a.equal(f.get('sisventas/ventas/v/observaciones'),null);
});

test('Dos instancias compiten por el guardado y la segunda vuelve a leer el saldo confirmado',async()=>{
 const f=setup(),locked=Promise.withResolvers(),contended=Promise.withResolvers();
 const first=f.connect({...f.store,async commit(...args){
  locked.resolve();await contended.promise;return f.store.commit(...args);
 }});
 const saved=first.execute(operator('u'),request('first'));
 await locked.promise;
 let tries=0;
 const next=f.connect({...f.store,async acquire(...args){
  tries++;
  if(f.state.sv_labor_guard){contended.resolve();throw Object.assign(Error('Ocupado'),{statusCode:423});}
  return f.store.acquire(...args);
 }},()=>saved);
 await a.rejects(next.execute(operator('v'),request('second')),{code:'SV_PAYMENT_BALANCE_CHANGED'});
 await saved;
 a.equal(tries,2);a.equal(f.commits.length,1);checkPayment(f,'first');
 a.equal(f.get('sv_labor_receipts/payment-test-second'),null);
 a.deepEqual(Object.keys(f.get('sisventas/pagos')),['first']);
});
test('Dos cobros parciales compatibles conservan ambos movimientos y una sola cobertura reconstruida',async()=>{
 const f=setup();
 await Promise.all([f.execute(operator('u'),request('part1',40)),f.execute(operator('v'),request('part2',60))]);
 a.equal(f.commits.length,2);
 for(const patch of f.commits)a.deepEqual(markers(patch),{[globalReady]:false,[complete('v')]:false});
 a.equal(f.get(I.COVERAGE_PATH).sequence,2);
 a.equal(f.get('sisventas/ventas/v/totalPagado'),100);
 f.rebuild();
 const h=f.get(H.ROOT+'/records/v/paymentHistory');
 a.equal(h.count,2);a.equal(h.paidAmount,100);
 a.deepEqual(h.payments.map(p=>p.monto).sort(),[40,60]);
});
test('Runtime y transporte reales, misma secuencia de solicitudes y un PATCH por operación al habilitar la invalidación',async()=>{
 async function run(enabled,sequence=false,deny=false){
  const f=setup(),calls=[],commits=[];
  const runtime=createLaborRuntime({enabled:true,salePaymentHistory:enabled,salePaymentHistorySequence:sequence,
   db:{ref:path=>({toString:()=>'https://fixture.invalid/'+path,async get(){
    calls.push(['db.get',path]);const value=f.get(path);return {val:()=>value};
   }})},
   databaseURL:'https://fixture.invalid',accessToken:async()=>'fixture',fetchImpl:async(url,init)=>{
    a.equal(url.hostname,'fixture.invalid');
    const path=url.pathname.slice(1,-5);
    calls.push([init.method,path]);
    if(init.method==='GET')return Response.json(f.get(path));
    if(init.method==='PUT'){a.equal(path,'sv_labor_guard');await f.store.acquire(JSON.parse(init.body));}
    else if(init.method==='PATCH'){
     a.equal(path,'');
     const patch=JSON.parse(init.body);
     a.equal(patch.sv_labor_guard,null);
     a.ok(patch['sv_labor_receipts/'+f.state.sv_labor_guard.opId]);
     if(deny&&commits.length){
      a.equal(patch[globalReady],false);return new Response(null,{status:401});
     }
     commits.push(patch);apply(f.state,patch);
    }else if(init.method==='DELETE'){
     a.equal(path,'sv_labor_guard');await f.store.abort(f.state.sv_labor_guard);
    }else a.fail('Método inesperado '+init.method);
    return new Response(null,{status:204});
   }});
  await runtime.db.ref('sisventas/ventas/v').update({observaciones:'Revisada'});
  a.equal(commits.length,1);a.equal(f.get('sisventas/ventas/v/observaciones'),'Revisada');
  a.deepEqual(markers(commits[0]),enabled?{[complete('v')]:false}:{});
  a.equal(f.get(complete('v')),!enabled);
  for(const p of ['sv_labor_indexes',I.INDEX_ROOT,I.COVERAGE_PATH])a.equal(runtime.guard.affects(p),enabled);
  f.rebuild();
  const commands=createPaymentCommands({authorize:f.gateway.authorize,db:runtime.db,store:runtime.store,guard:runtime.guard,enabled:true});
  const start=calls.length;
  if(deny){
   const before=structuredClone(f.state);
   await a.rejects(commands.execute(operator('u'),request('native')),{statusCode:409,code:'SV_LABOR_COMMIT_UNCONFIRMED'});
   a.deepEqual(f.state,before);
   a.equal(commits.length,1);
   a.deepEqual(calls.slice(start).filter(([m])=>['PATCH','DELETE'].includes(m)),[['PATCH',''],['DELETE','sv_labor_guard']]);
   return;
  }
  await commands.execute(operator('u'),request('native'));
  a.equal(commits.length,2);
  a.equal(calls.slice(start).filter(([m])=>m==='PATCH').length,1);
  a.deepEqual(markers(commits[1]),enabled&&!sequence?{[complete('v')]:false,[globalReady]:false}:{});
  a.equal(f.get('sisventas/ventas/v/totalPagado'),100);
  a.equal(f.get('sisventas/pagos/native/monto'),100);
  a.equal(commits[1][I.COVERAGE_PATH].sequence,1);
  return calls;
 }
 const before=await run(false),after=await run(true);
 a.deepEqual(after,before);
 a.deepEqual(await run(true,true),before);
 await run(true,false,true);
 a.equal(after.filter(([method])=>method==='PATCH').length,2);
 a.ok(!after.some(([,p])=>p.startsWith(H.ROOT)));
});

test('Cobro de dos ventas en un grupo invalida sólo una vez cada marcador y conserva centavos',async()=>{
 const f=setup(),body=request('pair1',30.03);
 body.opciones.solicitudes.push({ventaFbKey:'other',pagoKey:'pair2',monto:19.97,pago:{fecha:'2026-12-01'}});
 body.opciones.montoTotal=50;
 await f.execute(operator('u'),body);
 a.equal(f.commits.length,1);
 a.deepEqual(markers(f.commits[0]),{[globalReady]:false,[complete('v')]:false,[complete('other')]:false});
 a.equal(f.get('sisventas/ventas/v/totalPagado'),30.03);
 a.equal(f.get('sisventas/ventas/other/totalPagado'),19.97);
 f.rebuild();
 a.equal(f.get(H.ROOT+'/records/v/paymentHistory/paidAmount'),30.03);
 a.equal(f.get(H.ROOT+'/records/other/paymentHistory/paidAmount'),19.97);
});
for(const [point,partial] of [[1,false],[1,true],[2,true]])test('Pago concurrente tras lectura SDK '+point+' con historial '+(partial?'global':'anterior sin filas')+' descarta el estado previo',async()=>{
 const f=setup(),app={},detail={style:{}},calls=[];
 if(partial){await f.execute(operator('v'),request('prior',25));f.rebuild();}
 const selected={...f.get('sisventas/ventas/v'),fbKey:'v'};
 const env={currentUserUid:'v',currentRole:'admin',PERMISOS_ROLES:{admin:{indiceRevision:1}},
  permisoModulo:()=>true,_ventaDetalleActual:selected,SVSalePaymentHistorySDK:true,
  document:Object.assign(new EventTarget(),{hidden:false,getElementById:()=>detail}),
  fbAuth:{app,currentUser:{uid:'v'}},fbDB:{app},fbRef:(_,p)=>p,fbGet:async p=>{
   const copy=f.get(p);calls.push(p);
   if(calls.length===point)await f.execute(operator('u'),request('during',partial?75:100));
   return {val:()=>copy};
  },SVCommercialOwnership:{request(){calls.push('unexpected');throw Error('Sin red');}}};
 const reader=require('../js/core/sale-payment-history.v1.js').create(env);
 try{
  const stale=await reader.ensure(selected);
  const reads=[H.ROOT+'/records/v','sisventas/ventas/v',H.ROOT+'/current/v'];
  // Sin movimientos previos, la divergencia de totalPagado ya es concluyente en la venta.
  const staleReads=partial?reads:reads.slice(0,2);
  a.deepEqual(calls,staleReads);a.equal(stale.status,'error');a.equal(stale.payments,null);
  a.equal(f.commits.length,partial?2:1);a.equal(f.get(complete('v')),false);
  f.rebuild();
  const refreshed=await reader.ensure(selected,null,{retry:true});
  a.deepEqual(calls,[...staleReads,...reads]);a.equal(refreshed.status,'ready');
  a.equal(refreshed.paidAmount,100);a.equal(refreshed.payments.length,partial?2:1);
  a.equal(refreshed.payments[0].fbKey,'during');
  a.equal(f.commits.length,partial?2:1);
 }finally{reader.dispose();}
});
test('La opción de escritura no permite publicar la proyección desde referencias del servicio',async()=>{
 const f=setup(),direct=[];
 const db=require('../cotizador/labor-db').createLaborDb({guard:f.guard,db:{ref:path=>({
  toString:()=>'https://fixture.invalid/'+path,set:()=>direct.push(path),
  remove:()=>direct.push(path),update:()=>direct.push(path)
 })}});
 await a.rejects(db.ref(complete('v')).set(true),{statusCode:400});
 await a.rejects(db.ref(H.ROOT).remove(),{statusCode:400});
 await a.rejects(db.ref(I.INDEX_ROOT).update({'coverage/ready':true}),{statusCode:400});
 a.deepEqual(direct,[]);a.equal(f.commits.length,0);
});

test('Guardado de cobro con índices activos conserva saldos de página, cuenta, historial y dependencia financiera',async()=>{
 const {createCoordinatedBackend}=require('./helpers/coordinated-backend.cjs');
 const F=require('../cotizador/sale-financial-dependencies-model');
 const sale={id:'V-001',cliente:'Cliente ficticio',clienteFbKey:'c',responsableUid:'u',fecha:'2026-12-01',
  total:100,totalPagado:0,estadoPago:'pendiente'};
 const f=await createCoordinatedBackend({ventas:{v:sale},pagos:{}},{secondCommercialActor:true});
 const {ventas:sales,pagos:payments,gastos,ctaemp}=f.state.sisventas;
 apply(f.state,(await F.prepare({ventas:sales,gastos,ctaemp,comisiones_generacion:{},sv_commission_generation:{}},{generation:'fixture-f'})).patch);
 apply(f.state,H.prepare({sales,payments,index:f.get(I.INDEX_ROOT)}));
 const guard=createLaborGuard({store:f.store,salePaymentHistory:true,operationalSummaries:true,commercialPages:true,
  clientAccounts:true,clientHistory:true,saleFinancialDependencies:true});
 const db={ref:p=>({get:async()=>({val:()=>f.get(p)})})};
 const command=createPaymentCommands({authorize:f.gateway.authorize,store:f.store,db,guard,enabled:true});
 const result=await Promise.allSettled(['u','v'].map(uid=>command.execute(operator(uid),request('race_'+uid))));
 a.equal(result.filter(r=>r.status==='fulfilled').length,1);
 a.equal(result.find(r=>r.status==='rejected').reason.code,'SV_PAYMENT_BALANCE_CHANGED');
 a.equal(f.commits.length,1);
 const patch=f.commits[0];
 a.deepEqual(markers(patch),{[globalReady]:false,[complete('v')]:false});
 const source=f.get('sisventas/ventas/v');
 a.equal(source.totalPagado,100);
 a.equal(f.get(F.ROOT+'/sales/v').sourceHash,F.sourceDigest(source));
 const rows=[f.get('sv_commercial_pages/v1/records/sales/v'),f.get('sv_client_history/v1/sources/ventas/v/row')];
 const totals=Object.values(f.get('sv_client_accounts/v1/totals'));
 a.ok(totals.length);
 for(const total of totals)a.equal(total.paymentRecords,1);
 for(const row of [...rows,...totals])a.deepEqual([row.totalCents,row.paidCents,row.balanceCents],[10000,10000,0]);
 for(const path of [F.ROOT,'sv_commercial_pages','sv_client_history','sv_client_accounts',I.INDEX_ROOT])
  a.ok(Object.keys(patch).some(p=>p.startsWith(path+'/')),path);
});

test('Modo por secuencia sólo para cobro coordinado, anulación, nuevo corte y acuse perdido',async()=>{
 const f=setup(true,true),body=request('one'),actor=operator('u');
 const before=f.get(H.ROOT);
 const first=f.connect({...f.store,async commit(...args){await f.store.commit(...args);throw Error('acuse perdido');}});
 await a.rejects(first.execute(actor,body),/acuse perdido/);
 a.equal(f.commits.length,1);
 a.deepEqual(markers(f.commits[0]),{});
 a.deepEqual(f.get(H.ROOT),before);
 a.equal(f.commits[0][I.COVERAGE_PATH].sequence,before.coverage.sequence+1);
 a.equal(f.get('sisventas/ventas/v/totalPagado'),100);
 f.rebuild();
 const after=f.get(H.ROOT);
 a.equal(after.coverage.sequence,1);a.equal(after.records.v.paymentHistory.paidAmount,100);
 a.equal((await f.connect().execute(actor,body)).replayed,true);
 a.equal(f.commits.length,1);
 a.deepEqual(f.get(H.ROOT),after);
 await f.execute(actor,{kind:'anular',id:'annul-sequence-1',ventaKey:'v',pagoKey:'one',motivo:'Prueba'});
 a.equal(f.commits.length,2);
 a.deepEqual(markers(f.commits[1]),{});
 a.equal(f.commits[1][I.COVERAGE_PATH].sequence,after.coverage.sequence+1);
 a.equal(f.get('sisventas/ventas/v/totalPagado'),0);
 f.rebuild();
 a.equal(f.get(H.ROOT+'/records/v/paymentHistory/paidAmount'),0);
 a.equal(f.get(H.ROOT+'/records/v/paymentHistory/payments')[0].anulado,true);
});
test('El modo por secuencia no admite un pago sin cobertura vigente ni una secuencia agotada',async()=>{
 for(const mode of ['absent','inactive','exhausted']){
  const f=setup(true,true);
  if(mode==='absent')apply(f.state,{[I.COVERAGE_PATH]:null});
  else apply(f.state,I.buildIndex({},{generation:'payments-demo',ready:mode==='exhausted',
   sequence:mode==='exhausted'?Number.MAX_SAFE_INTEGER:0}).patch);
  const before=structuredClone(f.state);
  await a.rejects(f.execute(operator('u'),request('p')),e=>e.statusCode===503);
  a.equal(f.commits.length,0);a.deepEqual(f.state,before);
 }
});
test('Otros escritores nunca deducen la vigencia por la sola presencia de un índice o del pago',async()=>{
 const f=setup(true,true);
 await f.write({'sisventas/ventas/v/observaciones':'Prueba'});
 a.deepEqual(markers(f.commits[0]),{[complete('v')]:false});
 await f.write({'sisventas/pagos/p':{ventaFbKey:'v',monto:15}});
 a.deepEqual(markers(f.commits[1]),{[globalReady]:false});
 a.equal(f.commits[1][I.COVERAGE_PATH].sequence,1);
 a.throws(()=>createLaborGuard({store:f.store,salePaymentHistorySequence:true}),/requiere historial/);
 a.throws(()=>createLaborGuard({store:f.store,salePaymentHistory:true,salePaymentHistorySequence:'true'}),/requiere historial/);
});
test('Intercalación de dos operadores en modo por secuencia no incrementa dos veces el índice',async()=>{
 const f=setup(true,true);
 const replies=await Promise.allSettled(['u','v'].map(id=>f.execute(operator(id),request('same_'+id))));
 a.equal(replies.filter(r=>r.status==='fulfilled').length,1);
 a.equal(replies.find(r=>r.status==='rejected').reason.code,'SV_PAYMENT_BALANCE_CHANGED');
 a.equal(f.commits.length,1);
 a.deepEqual(markers(f.commits[0]),{});
 a.equal(f.get(I.COVERAGE_PATH).sequence,1);a.equal(f.get(H.ROOT+'/coverage/sequence'),0);
 a.equal(f.get('sisventas/ventas/v/totalPagado'),100);
});

test('El índice del mismo lote debe avanzar exactamente una revisión y conservar generación',()=>{
 const {requireAdvance}=require('../cotizador/sale-payment-history-invalidation');
 const before=I.buildIndex({},{generation:'payments-demo',ready:true,sequence:3}).coverage;
 const payment={monto:100,ventaFbKey:'v'};
 const next=(sequence,generation=before.generation)=>I.buildIndex({p:payment},{generation,sequence,ready:true}).coverage;
 const patch=coverage=>({[I.COVERAGE_PATH]:coverage,'sisventas/pagos/p':payment});
 a.doesNotThrow(()=>requireAdvance(patch(next(4)),before,['p']));
 for(const invalid of [next(3),next(5),next(4,'other-generation')])
  a.throws(()=>requireAdvance(patch(invalid),before,['p']),{code:'SV_HISTORY_INDEX_REQUIRED'});
 a.throws(()=>requireAdvance(patch(next(4)),before,['p','missing']),{code:'SV_HISTORY_INDEX_REQUIRED'});
 a.throws(()=>requireAdvance(patch(next(4)),before,[]),{code:'SV_HISTORY_INDEX_REQUIRED'});
 a.throws(()=>requireAdvance({'sisventas/pagos/p':payment},before,['p']),{code:'SV_PAYMENT_INDEX_INVALID'});
});
test('La excepción de cobros exige actor, modo y operación concordantes',()=>{
 const {paymentCommand}=require('../cotizador/sale-payment-history-invalidation');
 const actual={...operator('u'),mode:'user',operation:'payment-anular',financialAction:'cobranzas.anular'};
 a.equal(paymentCommand(actual),true);
 for(const changes of [{mode:'server'},{claims:{uid:'v'}},{operation:'payment-registrar'},
  {operation:'legacy-patch'},{financialAction:'cobranzas.registrar'},{financialAction:null}])
  a.equal(paymentCommand({...actual,...changes}),false);
});
