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

// La pantalla y la persistencia se recrean sin enviar un segundo comando.
function accountView(client){
 const source=require('node:fs').readFileSync(require.resolve('./client-account-visibility-resume.test.cjs'),'utf8');
 const fixture=require('node:vm').runInNewContext(source.slice(0,source.indexOf("test('warm hide/show"))+'\nfixture',{require,setImmediate});
 const view=fixture();
 for(const type of ['sisventas:labor-write-recovery','sisventas:commercial-write-confirmed'])
  client.document.addEventListener(type,event=>view.emit(type,event));
 return view;
}
function strictClient(f){
 const c=f.client();
 c.SISVENTAS_FUNCTIONS.paymentReceiptViewVersion=1;
 return c;
}
test('V4 estricta sin capacidad de recuperación no permite el camino anterior',async()=>{
 const app=require('./helpers/app-functions.cjs');
 for(const mode of ['ausente','desactivado','anterior','sin módulo','módulo anterior','nulo']){
  const f=setup(),c=strictClient(f),notices=[];
  let fallback=0,requests=0;
  Object.assign(c,{window:c,_cobrosAnulando:new Map(),tienePermiso:()=>true,svConfirm:async()=>true,
   svPrompt:async()=>'Prueba',notify:s=>notices.push(s),_historialPagosCompleto:[{fbKey:'p',ventaFbKey:'a'}],
   _svResolverVentaRegistro:()=>({fbKey:'a'}),svFechaLocalISO:()=>'2026-12-20',currentUser:'Prueba',_cobroProgresoAnulacion:()=>{},
   _svResumenPagoVentaDesdeLista(){fallback++;},fbUpdate(){fallback++;},fbRunTransaction(){fallback++;}});
  app.load(c,['_svCargaOperacion_registrarCobrosCanonicos','anularPago']);
  if(mode==='sin módulo')delete c.SVFinancialCommands;
  if(mode==='módulo anterior'||mode==='nulo'){
   const prior=async()=>{if(mode==='módulo anterior')fallback++;return null;};
   c.SVFinancialCommands={register:prior,annul:prior,...(mode==='nulo'?{paymentReceiptViewVersion:1}:{})};
  }
  c.fetch=async url=>{
   requests++;a.ok(url.endsWith('/laboral/capacidades'));
   return mode==='ausente'?new Response(null,{status:404}):Response.json({ok:true,
    payments:{enabled:mode!=='desactivado',version:1},adminExpense:{enabled:false,version:1}});
  };
  await a.rejects(c._svCargaOperacion_registrarCobrosCanonicos(f.options()),{code:'SV_FINANCIAL_CAPABILITIES'},mode);
  await c.anularPago('p');
  a.match(notices[0],/guardado seguro de cobros/i,mode);
  a.equal(fallback,0,mode);a.equal(f.journal.size,0);a.equal(f.commits.length,0);
  a.equal(requests,['ausente','desactivado','anterior'].includes(mode)?2:0);
 }
});
for(const keys of [['a','b'],['b']])test('V4 estricta reabre y revalida permiso en '+(keys.length===2?'Cuenta':'Cobranzas'),async()=>{
 const f=setup(),c=strictClient(f),opts=f.options('paid',keys);
 const {promise}=await lose(c,()=>c.SVFinancialCommands.register(opts));
 const original=c.SVLaborWriteRecovery.state();
 const closing=a.rejects(promise,{code:'SV_LABOR_SESSION'});c.SVLaborWriteRecovery.clear();await closing;
 const role=f.state.sv_chat_roles.u.rol;
 f.state.sv_chat_roles.u.rol='tecnico';
 const restored=strictClient(f),r=restored.SVLaborWriteRecovery;
 const view=keys.length===2?accountView(restored):null;
 await view?.host.ensure();
 let events=0;restored.document.addEventListener('sisventas:commercial-write-confirmed',()=>events++);
 a.equal((await r.check()).status,'confirmedWithoutView');
 a.equal(r.state().id,original.id);a.equal(r.state().digest,original.digest);
 a.equal(events,0);a.equal(f.hits.length,0);a.equal(f.journal.size,1);
 await a.rejects(restored.SVFinancialCommands.register(f.options('again',keys)),{code:'SV_LABOR_PENDING_OPERATION'});
 f.state.sv_chat_roles.u.rol=role;
 a.equal((await r.check()).status,'confirmed');
 await new Promise(resolve=>setImmediate(resolve));
 a.equal(events,1);a.equal(f.hits.length,1);a.equal(f.journal.size,0);
 a.deepEqual(f.hits[0].map(x=>[x.venta.conversionId,x.venta.totalPagado]),keys.map(key=>['cycle-'+key,20]));
 a.equal(f.sends(),1);a.equal(f.commits.length,1);a.equal(r.state(),null);
 a.equal(f.calls.filter(x=>x.path==='/laboral/operacion').length,2);
 if(view)a.equal(view.counts.browse,2,'una apertura y una actualización confirmada');
});

test('V4 estricta vuelve a negociar al anular tras cambio de servicio',async()=>{
 const f=setup(),c=strictClient(f),opts=f.options('paid',['a']);f.hooks.normal=true;
 c.window=c;
 require('./helpers/app-functions.cjs').load(c,['_svCargaOperacion_registrarCobrosCanonicos']);
 const send=()=>c._svCargaOperacion_registrarCobrosCanonicos(opts);
 const [rows,same]=await Promise.all([send(),send()]);
 a.deepEqual(rows,same);a.equal(rows[0].venta.totalPagado,20);
 a.equal(f.calls.filter(x=>x.path==='/laboral/capacidades').length,1);
 const fetch=c.fetch;
 c.SISVENTAS_FUNCTIONS.cotizadorProveedor='https://anterior.invalid';
 c.fetch=async url=>{
  a.equal(url,'https://anterior.invalid/laboral/capacidades');
  return Response.json({ok:true,payments:{version:1,enabled:true},adminExpense:{version:1,enabled:false}});
 };
 await a.rejects(c.SVFinancialCommands.annul('paida','a'),{code:'SV_FINANCIAL_CAPABILITIES'});
 a.equal(f.sends(),1);a.equal(f.commits.length,1);a.equal(f.journal.size,0);
 c.SISVENTAS_FUNCTIONS.cotizadorProveedor='https://demo.invalid';c.fetch=fetch;
 const annul=await c.SVFinancialCommands.annul('paida','a',{motivo:'Prueba'});
 a.equal(annul[0].venta.totalPagado,0);a.equal(annul[0].pago.anulado,true);
 a.equal(f.commits.length,2);a.equal(f.sends(),2);a.equal(f.journal.size,0);
});
