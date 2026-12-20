'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {createBackend,apply}=require('./helpers/labor-ui-flow.cjs');
const {createPaymentCommands}=require('../cotizador/payment-commands');
const Index=require('../cotizador/payment-membership-index');
const Commands=require('../js/core/financial-commands');
const Recovery=require('../js/core/labor-write-recovery');
const {digest}=require('../cotizador/labor-guard');
function setup(){
 const ventas={a:{id:'A',cliente:'Principal',clienteFbKey:'c',total:100,totalPagado:0,conversionId:'cycle-a',presupuestoFbKey:'pp-a'},
  b:{id:'B',cliente:'Sucursal',clienteFbKey:'other',total:120,totalPagado:0,conversionId:'cycle-b',presupuestoFbKey:'pp-b'}};
 const f=createBackend({ventas,pagos:{},clientes:{c:{nombre:'Principal'},other:{nombre:'Sucursal'}},
  clientes_unificados:{g:{principalLegacyFbKey:'c',legacyFbKeys:['c','other']}},
  clientes_unificados_indice:{c:{clienteKey:'g'},other:{clienteKey:'g'}}});
 apply(f.state,Index.buildIndex({},{generation:'payment-5c',ready:true}).patch);
 const db={ref:k=>({get:async()=>({val:()=>f.get(k)})})};
 const service=createPaymentCommands({authorize:f.gateway.authorize,db,guard:f.guard,store:f.store,enabled:true,paymentView:true});
 const calls=[],journal=new Map(),hits=[],hooks={};let seq=0;
 function client(){
  const root={currentUserUid:'u',currentRole:'admin',fbAuth:{currentUser:{uid:'u'}},
   fbDB:{app:{options:{databaseURL:'https://demo-5c.invalid'}}},PERMISOS_ROLES:{admin:{indiceRevision:1}},
   crypto:{subtle:require('node:crypto').webcrypto.subtle,randomUUID:()=>'f5-command-id-'+(++seq)},
   SISVENTAS_FUNCTIONS:{cotizadorProveedor:'https://demo.invalid'},SVServiceAuth:{headers:async()=>({authorization:'Bearer fixture-token'})},
   sessionStorage:{getItem:k=>journal.get(k),setItem:(k,v)=>journal.set(k,v),removeItem:k=>journal.delete(k)},
   _svVentaPaymentHistoryReader:{paymentConfirmed:rows=>hits.push(structuredClone(rows))},
   CustomEvent,document:new EventTarget(),
   async fetch(url,init){
    const path=new URL(url).pathname,body=JSON.parse(init.body);calls.push({path,body});
    const actor=await f.gateway.authorize({url:path,method:init.method,headers:init.headers});
    if(path==='/laboral/capacidades')return Response.json({ok:true,payments:{enabled:true,version:1,recoveryVersion:1},adminExpense:{enabled:false,version:1}});
    if(path==='/laboral/operacion'){
     const data=await f.gateway.resolve(actor,body,service.recoverView);
     return Response.json(hooks.reply?hooks.reply(data):data);
    }
    a.equal(path,'/cobranzas/operacion');
    const saved=await service.execute(actor,body);
    a.equal(Object.hasOwn(saved,'registrationDigest'),false);
    if(!hooks.normal)throw Error('Acuse perdido');
    return Response.json(saved);
   }};
  root.SVLaborWriteRecovery=Recovery.create(root);
  root.SVFinancialCommands=Commands.create(root);
  return root;
 }
 const options=(group='g1',keys=['a','b'])=>({grupoPago:group,origen:keys.length===1?'cobranzas':'cuenta_corriente',
  solicitudes:keys.map(k=>({ventaFbKey:k,ventaId:ventas[k].id,conversionId:ventas[k].conversionId,presupuestoFbKey:'pp-'+k,
   pagoKey:group+k,monto:20,pago:{clienteFbKey:ventas[k].clienteFbKey,monto:20,fecha:'2026-12-20'}}))});
 return {...f,client,calls,journal,hooks,options,hits,service,
  sends:()=>calls.filter(x=>x.path==='/cobranzas/operacion').length};
}
async function lose(c,send){
 let resolve;const started=new Promise(r=>{resolve=r;});
 c.document.addEventListener('sisventas:labor-write-recovery',e=>{if(e.detail?.status==='unknown')resolve();});
 const promise=send();
 await Promise.race([started,promise.then(()=>a.fail('Falta incertidumbre'))]);
 return {promise};
}
test('dos sedes, cobro y anulación tras acuse perdido, una escritura por comando',async()=>{
 const f=setup(),c=f.client(),r=c.SVLaborWriteRecovery;
 const {promise}=await lose(c,()=>c.SVFinancialCommands.register(f.options()));
 a.equal(f.commits.length,1);const first=r.state();
 a.equal(first.digest,digest(f.calls.at(-1).body));a.ok(!JSON.stringify([...f.journal.values()]).includes('Sucursal'));
 const pivot=f.reads.length;
 a.deepEqual(await r.check(),{status:'confirmed'});const rows=await promise;
 a.equal(f.reads.length-pivot,17,'recibo, dos perfiles y permisos, dos coberturas, dos comprobaciones de ausencia, cuatro lecturas por imputación');
 a.deepEqual(rows.map(x=>[x.venta.cliente,x.pago.cliente,x.venta.totalPagado]),[['Principal','Principal',20],['Sucursal','Sucursal',20]]);
 a.equal(f.sends(),1);a.equal(f.journal.size,0);
 const second=await lose(c,()=>c.SVFinancialCommands.annul('g1b','b',{motivo:'Duplicado'})),next=f.reads.length;
 a.equal((await r.check()).status,'confirmed');a.equal((await second.promise)[0].pago.anulado,true);
 a.equal(f.reads.length-next,13);a.equal(f.sends(),2);a.equal(f.commits.length,2);a.equal(f.get('sisventas/ventas/a/totalPagado'),20);
 a.equal(f.get('sisventas/ventas/b/totalPagado'),0);a.equal(f.get(Index.COVERAGE_PATH).sequence,2);
 a.equal((await r.check()).status,'none');a.equal(f.hits.length,2);
});
test('reinicio y nuevo pago posterior, misma referencia sin reenvío, vista al día',async()=>{
 const f=setup(),c=f.client(),{promise}=await lose(c,()=>c.SVFinancialCommands.register(f.options('g1',['a'])));
 const end=a.rejects(promise,{code:'SV_LABOR_SESSION'});c.SVLaborWriteRecovery.clear();await end;
 await f.service.execute({uid:'u',claims:{uid:'u'}},{id:'later-movement',kind:'registrar',opciones:f.options('g2',['a'])});
 const restored=f.client();a.equal((await restored.SVLaborWriteRecovery.check()).status,'confirmed');
 a.equal(f.hits[0][0].venta.totalPagado,40);a.equal(f.commits.length,2);a.equal(f.sends(),1);a.equal(f.journal.size,0);
});
for(const change of ['ciclo','permiso','importe','recibo','indice','respuesta'])test('conserva intento sin reenviar ante cambio de '+change,async()=>{
 const f=setup(),c=f.client(),r=c.SVLaborWriteRecovery;
 const {promise}=await lose(c,()=>c.SVFinancialCommands.register(f.options()));
 const original=r.state(),before=structuredClone(f.state);
 if(change==='ciclo')f.state.sisventas.ventas.b.conversionId=f.state.sisventas.pagos.g1b.conversionId='new';
 if(change==='importe')f.state.sisventas.pagos.g1a.monto=12;
 if(change==='permiso')f.state.sv_chat_roles.u.rol='tecnico';
 if(change==='indice')delete f.state.sv_labor_indexes.paymentRefs_v1.coverage;
 if(change==='recibo')delete f.state.sv_labor_receipts[original.id].result.registrationDigest;
 if(change==='respuesta')f.hooks.reply=data=>{data.paymentView.id='different-id';return data;};
 a.equal((await r.check()).status,'confirmedWithoutView');a.equal(r.state().id,original.id);a.equal(f.hits.length,0);
 await a.rejects(c.SVFinancialCommands.register(f.options('g2')),{code:'SV_LABOR_PENDING_OPERATION'});
 a.equal(f.sends(),1);a.equal(f.commits.length,1);a.equal(f.journal.size,1);
 Object.assign(f.state,before);f.hooks.reply=null;
 a.equal((await r.check()).status,'confirmed');await promise;a.equal(f.sends(),1);a.equal(f.journal.size,0);
});
test('dos clics normales y reintento del objeto ya confirmado no mandan otro comando',async()=>{
 const f=setup(),c=f.client(),options=f.options();f.hooks.normal=true;
 const send=()=>c.SVFinancialCommands.register(options);
 const [first,second]=await Promise.all([send(),send()]);
 a.deepEqual(first,second);a.equal(first.length,2);
 await a.rejects(send(),{code:'SV_PAYMENT_ALREADY_CONFIRMED'});
 a.equal(f.sends(),1);a.equal(f.commits.length,1);a.equal(f.journal.size,0);
});
test('resolución negativa propia y cambio de sesión al recibir el acuse',async()=>{
 const f=setup(),c=f.client(),r=c.SVLaborWriteRecovery;
 const {promise}=await lose(c,()=>c.SVFinancialCommands.register(f.options()));
 const journal=structuredClone([...f.journal]);f.hooks.reply=data=>{c._svOperacionesSesionEpoch=1;return data;};
 await a.rejects(r.check(),{code:'SV_LABOR_SESSION'});
 const closing=a.rejects(promise,{code:'SV_LABOR_SESSION'});r.clear();await closing;
 a.deepEqual([...f.journal],journal);f.hooks.reply=null;
 const current=f.client();current.currentRole='administrativo';
 await a.rejects(current.SVLaborWriteRecovery.check(),{code:'SV_LABOR_SESSION'});
 a.equal(f.hits.length,0);a.equal(f.sends(),1);
 const next=f.client();a.equal((await next.SVLaborWriteRecovery.check()).status,'confirmed');a.equal(f.hits.length,1);
 const root=f.client(),recovery=root.SVLaborWriteRecovery,orig=root.fetch;
 root.fetch=(url,init)=>url.endsWith('/cobranzas/operacion')?Promise.reject(Error('sin aplicar')):orig(url,init);
 const missing=await lose(root,()=>root.SVFinancialCommands.register(f.options('g2')));
 const rejection=a.rejects(missing.promise,{code:'SV_LABOR_REJECTED'});
 a.equal((await recovery.check()).status,'rejected');await rejection;
 a.equal(f.commits.length,2);a.equal(f.journal.size,0);
 a.equal(f.get('sisventas/ventas/a/totalPagado'),20);
});
test('pérdida del ACK de anulación y respuesta parcial tras recarga conservan la referencia',async()=>{
 const f=setup(),c=f.client();f.hooks.normal=true;await c.SVFinancialCommands.register(f.options());
 f.hooks.normal=false;
 const {promise}=await lose(c,()=>c.SVFinancialCommands.annul('g1a','a',{motivo:'Prueba'}));
 const close=a.rejects(promise,{code:'SV_LABOR_SESSION'});c.SVLaborWriteRecovery.clear();await close;
 const r=f.client().SVLaborWriteRecovery;f.hooks.reply=d=>{d.paymentView.resultados=[];return d;};
 a.equal((await r.check()).status,'confirmedWithoutView');a.equal(f.journal.size,1);
 f.hooks.reply=d=>({ok:true,id:d.id,digest:d.digest,status:'rejected'});
 a.equal((await f.client().SVLaborWriteRecovery.check()).status,'confirmedWithoutView');
 f.hooks.reply=null;a.equal((await r.check()).status,'confirmed');
 a.equal(f.hits.at(-1)[0].pago.anulado,true);a.equal(f.journal.size,0);a.equal(f.sends(),2);
});
