'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),os=require('node:os'),path=require('node:path');
const {webcrypto:crypto}=require('node:crypto');
const {createCoordinatedBackend}=require('./helpers/coordinated-backend.cjs');
const {apply}=require('./helpers/labor-ui-flow.cjs');
const {load}=require('./helpers/app-functions.cjs');
const {initialize,connect,openRecovering,initializeScoped,openScoped}=require('./helpers/sale-payment-history-sqlite.cjs');
const {open}=require('./helpers/oc-integral-sqlite.cjs');
const Account=require('../js/core/client-account-reader.v1');
const Pages=require('../js/core/commercial-pages-reader.v1');
const History=require('../js/core/sale-payment-history.v1');
const H=require('../cotizador/sale-payment-history-projection');
const F=require('../cotizador/sale-financial-dependencies-model');
const Graph=require('../cotizador/sale-delete-target-index');
const Recovery=require('../js/core/labor-write-recovery');
const Financial=require('../js/core/financial-commands');
const source=id=>fs.readFileSync(require.resolve(id),'utf8');
// Mismo DOM mínimo de V4-06. Los escritores se cargan de la aplicación activa.
const form=Function('require',source('./payment-entry-idempotency.test.cjs').split('for(const kind of [')[0]+'\nreturn fixture;')(require);
const pendingSales=vm.runInNewContext('('+source('../js/modules/client-account-host.v1').split(/\r?\n/).find(s=>s.trim().startsWith('function pendingSales('))+')');
const pdf={nombre:'sintetico.pdf',tipo:'application/pdf',data:'data:application/pdf;base64,AA==',ts:1};
const keys=['a','b'];
async function setup(t,{scoped=false,size=2,alter}={}){
 const ventas=Object.fromEntries(keys.map((k,i)=>[k,{id:'V-'+(i+1),presupuestoFbKey:'PP_'+k,conversionId:crypto.randomUUID(),fecha:'2026-12-0'+(i+1),responsableUid:'u',
  cliente:'Cliente ficticio',clienteFbKey:'c',total:100,subtotal:100,conIva:false,comisionHabilitada:false,
  items:[{cod:'P',qty:1,punit:100,costoUnitarioCompra:40}]}]));
 const pagos={};
 for(let i=2;i<size;i++){
  const id='other'+i;
  ventas[id]={id:'V-'+(i+1),fecha:'2026-12-01',total:100,totalPagado:100,estadoPago:'pago_total',
   cliente:'Cliente ficticio',clienteFbKey:'c',responsableUid:'u',observaciones:'P'.repeat(480)};
  pagos['pre'+i]={ventaFbKey:id,monto:100,fecha:'2026-12-13',medio:'Efectivo'};
 }
 alter?.({ventas,pagos});
 const b=await createCoordinatedBackend({clientes:{c:{id:'c',nombre:'Cliente ficticio'}},ventas,pagos,
  inventario_operativo:{P:{general:3,stockFlowRevision:4}},comisiones:{otro:{monto:7}}},{secondCommercialActor:true});
 apply(b.state,(await F.prepare({ventas,gastos:{},ctaemp:{},comisiones_generacion:{},sv_commission_generation:{}},{generation:'demo-financial'})).patch);
 apply(b.state,(await Graph.prepare(Object.fromEntries(Graph.roots.map(r=>[r,b.get(r)])),{generation:'demo-relations'})).patch);
 const {sv_labor_config,sv_chat_roles,sv_permisos,...data}=b.state;
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sv-f5-')),file=path.join(dir,'business.sqlite');
 const s={requests:[],checks:[],direct:[],events:[],gateway:b.gateway};
 t.after(()=>{
  s.host?.close();s.db?.close();
  for(const ext of ['','-wal','-shm','-journal'])fs.rmSync(file+ext,{force:true});
  fs.rmdirSync(dir);
 });
 const databaseId=(scoped?initializeScoped:initialize)(file,{...data,sv_chat_roles:{},sv_permisos:{}});
 const session={uid:'u',databaseId,sessionId:'F5',permissionRevision:1};
 s.rotateSession=()=>{session.sessionId+='S';};
 s.measures=[];
 const hooks={insidePublish(){if(s.cut)throw Error('Corte durante publicación');},measure:r=>s.measures.push(r),beforePublish(){if(s.pause)throw Error('Publicación interrumpida');return s.beforePublish?.();}};
 function restart(){
  s.host?.close();s.host=null;s.db?.close();session.sessionId+='R';
  s.db=open(file);
 }
 s.reopen=()=>{restart();s.host=connect(file,()=>session,hooks);};
 s.recovering=async(overrides={})=>{
  restart();
  s.host=await (scoped?openScoped:openRecovering)(file,()=>({...session,...overrides}),hooks);
  return s.host.opening;
 };
 if(scoped)await s.recovering();else s.reopen();
 s.initial=s.db.load().sisventas;
 return s;
}
async function balances(s){
 const auth={uid:'u'},db=s.db,read=p=>db.point(p);
 const capture=()=>({uid:'u',auth,db,role:'admin',online:true,canReadAccounts:true,canReadPayments:true,permissionRevision:1,route:'cuentacorriente'});
 const account=Account.create({capture,read:async p=>read(p),query:async(p,{after,limit})=>{
  const rows=Object.entries(read(p)||{}).sort(([x],[y])=>x.localeCompare(y));
  return Object.fromEntries(rows.filter(([id])=>!after||id>after).slice(0,limit));
 }});
 const pages=Pages.create({capture:()=>({...capture(),route:'cobranzas'}),sdk:{ref:(_,p)=>p,get:async p=>({val:()=>read(p)})}});
 const list=await account.page();a.equal(list.rows.length,1);
 const id=list.rows[0].id;
 const sales=await account.members(id,'sales'),payments=await account.members(id,'payments');
 const ledger=await account.ledger(id);
 const rows=await Promise.all(keys.map(async key=>(await pages.selection(key)).row));
 return {ledger,pending:pendingSales(sales.rows),account:sales.account,payments:payments.rows,rows,collection:(await pages.totals({collection:true})).totals};
}
async function detail(s,key){
 const app={},paths=[],detail={style:{}};
 const env={SVSalePaymentHistorySDK:true,fbDB:{app},fbAuth:{app,currentUser:{uid:'u'}},currentRole:'admin',currentUserUid:'u',
  PERMISOS_ROLES:{admin:s.db.point('sv_permisos/admin')},permisoModulo:m=>s.db.point('sv_permisos/admin/indiceModulos/'+m)===true,location:{hash:'#/detalle'},
  document:Object.assign(new EventTarget(),{hidden:false,getElementById:()=>detail}),
  fbRef:(_,p)=>p,fbGet:async p=>{paths.push(p);const v=s.host.readPoint(p);return {val:()=>v};}};
 const api=History.create(env);
 try{
  const opening=api.opening(()=>true),sale=await opening.read(key);opening.commit(sale);env._ventaDetalleActual=sale;
  const value=await api.ensure(sale);
  a.deepEqual(paths,[H.ROOT+'/records/'+key,'sisventas/ventas/'+key,H.ROOT+'/current/'+key]);
  return value;
 }finally{api.dispose();}
}
function storage(){
 const m=new Map();
 return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};
}
async function operator(s,kind,amount,session=storage(),saleKey='b'){
 const o=form(kind),{c}=o,v=await balances(s),signal=Promise.withResolvers();
 const all=p=>Object.entries(s.db.point('sisventas/'+p)||{}).map(([fbKey,row])=>({...row,fbKey}));
 const forbidden=()=>{s.direct.push(kind);throw Error('No corresponde otro escritor');};
 Object.assign(c,{currentUserUid:'u',currentUser:'Operador ficticio',crypto,CustomEvent,sessionStorage:session,
  fbAuth:{currentUser:{uid:'u'}},fbDB:{app:{options:{databaseURL:'https://payments.invalid/'}}},
  fbPush:()=>({key:crypto.randomUUID()}),_cobroNuevaClave:()=>crypto.randomUUID(),fbUpdate:forbidden,fbRunTransaction:forbidden,
  SVServiceAuth:{headers:async base=>({...base,Authorization:'Bearer fixture-token'})},
  SISVENTAS_FUNCTIONS:{cotizadorProveedor:'https://fixture.invalid'},SisVentas:{carga:{mostrar:()=>()=>{}}},
  _ccClienteKeyActual:'c',_cobMonedaActual:'ARS',_hide(){},_setMontoInput(){},_ccVentasPendientesActuales:()=>v.pending,
  _svSaldoPendienteVenta:v=>v._svAccountBalanceCents/100,ventasList:all('ventas'),_historialPagosCompleto:all('pagos'),
  _cobrosAnulando:new Map(),_cobroProgresoAnulacion(){},svConfirm:async()=>true,svPrompt:async()=>'Error de prueba',
  svFechaLocalISO:()=> '2026-12-19',tienePermiso:action=>action==='cobranzas.anular'&&s.db.point('sv_permisos/admin/acciones/cobranzas/anular')===true});
 o.setMonto(amount);o.setDoc(pdf);
 for(const id of ['ccp-fecha','cob-fecha'])o.nodes[id].value='2026-12-18';
 load(c,['_ccPlanImputacion','_svResolverVentaRegistro','_svTxtClave','registrarCobrosCanonicos',
  '_svCargaOperacion_registrarCobrosCanonicos','anularPago']);
 if(kind==='cobranzas'){
  const {id,presupuestoFbKey,conversionId}=c.ventasList.find(v=>v.fbKey===saleKey);
  load(c,['_cobranzaSaldoPendiente','_cobranzaEstadoMonto','normalizarNumeroExcel']);
  c.document.getElementById('cob-saldo').value=String(v.rows[keys.indexOf(saleKey)].balanceCents/100);
  o.nodes['cob-venta'].value=id;
  o.nodes['cob-venta']._svCobroOrigen={key:saleKey,id,presupuestoFbKey,conversionId,vigente:()=>true};
 }
 c.fetch=async(url,opt)=>{
  const {pathname}=new URL(url),body=JSON.parse(opt.body);
  const actor=await s.gateway.authorize({method:opt.method,url:pathname,headers:{authorization:opt.headers.Authorization}});
  a.equal(actor.uid,'u');
  if(pathname==='/laboral/capacidades')return Response.json({ok:true,payments:{enabled:s.host.paymentCapability(),version:1},adminExpense:{enabled:false,version:1}});
  if(pathname==='/laboral/operacion'){
   s.checks.push(body);return Response.json(await s.host.checkReceipt(body));
  }
  a.equal(pathname,'/cobranzas/operacion');s.requests.push(body);
  try{
   const result=await s.host.execute(body);
   s.events.push(result);
   if(s.drop){s.drop=false;throw Error('Respuesta interrumpida después de confirmar');}
   return Response.json(result);
  }catch(error){
   if(!error.statusCode)throw error;
   s.lastError=error.code;
   return Response.json({ok:false,code:error.code,mensaje:error.message},{status:error.statusCode});
  }
 };
 c.document.addEventListener('sisventas:labor-write-recovery',event=>{if(event.detail?.status==='unknown')signal.resolve(event.detail);});
 c.SVLaborWriteRecovery=Recovery.create(c);c.SVLaborWriteRecovery.restore();
 c.SVFinancialCommands=Financial.create(c);
 return {...o,session,recovery:c.SVLaborWriteRecovery,unknown:signal.promise};
}
async function verified(s,paid,commits){
 const v=await balances(s),total=paid.reduce((n,x)=>n+x,0),count=paid.filter(x=>x>0).length;
 a.equal(v.account.paidCents,total);a.equal(v.account.balanceCents,20000-total);
 a.equal(v.collection.debtCents,20000-total);
 for(const r of [v.collection,v.account])a.equal(r.activePayments,count);
 a.equal(v.ledger.totalMovements,2+count);a.equal(v.ledger.closingCents,20000-total);
 const credits=v.ledger.rows.filter(m=>m.kind==='payment');
 a.equal(credits.length,count);
 for(const m of credits){
  a.equal(m.hasReceipt,true);a.equal(m.creditCents,paid[keys.indexOf(m.saleKey)]);
  a.deepEqual(m.receiptPaymentKeys,[v.payments.find(p=>p.saleKey===m.saleKey).key]);
 }
 a.equal(v.payments.length,2);a.equal(v.payments.filter(p=>!p.cancelled).length,count);
 for(const row of v.payments){
  a.equal(row.hasReceipt,true);a.ok(keys.includes(row.saleKey));
  a.equal(row.amountCents,row.saleKey==='a'?10000:5025);
  a.equal(row.cancelled===true,paid[keys.indexOf(row.saleKey)]===0);
 }
 a.deepEqual(v.rows.map(r=>r.balanceCents),paid.map(n=>10000-n));
 const tree=s.db.load(),state=tree.sisventas;
 for(const k of ['inventario_operativo','comisiones','sentinel'])a.deepEqual(state[k],s.initial[k]);
 a.equal(s.db.count(),commits);
 a.equal(Object.keys(tree.sv_labor_receipts).length,commits);
 a.equal(tree.sv_labor_indexes.paymentRefs_v1.coverage.sequence,commits);
 a.equal(s.db.point(H.ROOT+'/coverage').sequence,commits);
 a.equal(tree.sv_labor_guard,undefined);
 a.deepEqual(s.direct,[]);
 const result=[];
 for(const [i,k] of keys.entries()){
  const sale=state.ventas[k],history=await detail(s,k);
  const rows=Object.values(state.pagos).filter(p=>p.ventaFbKey===k);
  for(const key of Object.keys(s.initial.ventas[k]))a.deepEqual(sale[key],s.initial.ventas[k][key],key);
  a.equal(history.status,'ready');a.equal(history.complete,true);
  a.equal(history.paidAmount*100,paid[i]);a.equal(sale.totalPagado*100,paid[i]);
  a.equal(history.payments.length,rows.length);a.equal(rows.length,1);
  const r=rows[0],h=history.payments[0];
  a.equal(h.hasReceipt,true);a.equal(h.fbKey,r.fbKey);a.equal(h.monto,r.monto);
  a.equal(h.anulado===true,paid[i]===0);
  a.equal(r.comprobanteAdjunto.refKey,r.comprobanteRef);
  a.deepEqual(state.cobros_adjuntos[r.comprobanteRef],pdf);
  a.equal(JSON.stringify(h).includes(pdf.data),false);
  result.push({monto:h.monto,paid:history.paidAmount,estado:sale.estadoPago,anulado:h.anulado===true});
 }
 return result;
}
async function lost(s,o,start,mode){
 const offset=s.requests.length;
 s.drop=true;
 const task=start();
 const info=await Promise.race([o.unknown,task.then(()=>a.fail(o.notices.join()))]);
 const body=s.requests[offset];a.equal(info.id,body.id);a.equal(info.uid,'u');
 const proof=s.db.point('sv_labor_receipts/'+body.id);
 a.equal(proof.digest,info.digest);a.equal(proof.actorUid,'u');a.equal(proof.result.committed,true);
 a.equal(o.notices.some(n=>n.startsWith('✓')),false);
 const before=s.db.load(),count=s.db.count();
 let active=o;
 if(mode==='reload'){
  o.recovery.clear();await task;
  s.reopen();
  active=await operator(s,'cobranzas',1,o.session);
 }
 a.equal(active.recovery.state().id,body.id);
 a.throws(()=>active.recovery.assertAvailable(),{code:'SV_LABOR_PENDING_OPERATION'});
 a.equal((await active.recovery.check()).status,'confirmed');
 if(mode==='live'){
  await task;
  a.ok(o.notices.some(n=>n.startsWith('✓')),o.notices.join());
  a.equal(s.events.at(-1).replayed,true);
  a.deepEqual(s.requests.slice(offset),[body,body]);
 }else a.deepEqual(s.requests.slice(offset),[body]);
 a.equal((await active.recovery.check()).status,'none');
 a.deepEqual(s.checks.at(-1),{id:body.id,digest:info.digest});
 a.deepEqual(s.db.load(),before);a.equal(s.db.count(),count);
 return proof.result.links;
}
function shared(s){
 const {cobros_grupos,cobros_adjuntos,pagos}=s.db.load().sisventas;
 const [group]=Object.values(cobros_grupos);
 a.equal(Object.keys(cobros_grupos).length,1);
 a.equal(group.cantidadImputaciones,2);a.equal(group.monto,150.25);
 a.deepEqual(Object.keys(group.pagoKeys).sort(),Object.keys(pagos).sort());
 a.deepEqual(cobros_adjuntos,{[group.adjuntoKey]:pdf});
 for(const p of Object.values(pagos)){
  a.equal(p.grupoPago,group.grupoPago);a.equal(p.comprobanteRef,group.adjuntoKey);
  a.equal(p.pagoGrupoTotal,150.25);
 }
 return {cobros_grupos,cobros_adjuntos};
}
test('F5 · Cuenta distribuye un PDF, Cobranzas anula un tramo, al reabrir se resuelven ambos acuses sin reenviar',async t=>{
 const s=await setup(t),o=await operator(s,'cuenta',150.25);
 s.pause=true;
 const links=await lost(s,o,()=>o.start(),'reload');
 a.deepEqual(links.map(l=>l.ventaKey).sort(),keys);
 const docs=shared(s),first=s.db.point('sisventas/pagos/'+links.find(l=>l.ventaKey==='a').pagoKey);
 a.equal(s.events[0].historyStatus,'pending');
 for(const k of keys)a.throws(()=>s.host.readPoint(H.ROOT+'/records/'+k),{code:'SV_HISTORY_REVIEW'});
 s.pause=false;
 a.equal((await s.host.resume()).historyStatus,'ready');
 a.equal(s.host.counters.business,0);a.equal(s.host.counters.published,1);
 await verified(s,[10000,5025],1);
 const u=await operator(s,'cobranzas',1),second=links.find(l=>l.ventaKey==='b');
 s.pause=true;
 const reversed=await lost(s,u,()=>u.c.anularPago(second.pagoKey),'reload');
 a.deepEqual(reversed,[second]);a.deepEqual(shared(s),docs);
 a.equal(s.events.at(-1).historyStatus,'pending');
 for(const k of keys)a.throws(()=>s.host.readPoint(H.ROOT+'/records/'+k),{code:'SV_HISTORY_REVIEW'});
 s.pause=false;
 a.equal((await s.host.resume()).historyStatus,'ready');
 a.equal(s.host.counters.business,0);a.equal(s.host.counters.published,1);
 a.deepEqual(s.db.point('sisventas/pagos/'+first.fbKey),first);
 await verified(s,[10000,0],2);
 a.equal(s.checks.length,2);a.equal(s.host.counters.commands,0);
});
test('F5 · mismos saldos y estados desde ambas pantallas, acuse en vivo y anulación sin duplicar efectos',async t=>{
 const runs=[];
 for(const combined of [true,false]){
  const s=await setup(t);
  if(combined){
   const o=await operator(s,'cuenta',150.25);
   await lost(s,o,()=>o.start(),'live');
  }else{
   for(const [key,monto] of [['a',100],['b',50.25]]){
    const o=await operator(s,'cobranzas',monto,storage(),key);
    await lost(s,o,()=>o.start(),'live');
   }
  }
  const docs=combined&&shared(s),steps=[];
  let count=combined?1:2;
  steps.push(await verified(s,[10000,5025],count));
  for(const k of ['b','a']){
   const p=Object.values(s.db.point('sisventas/pagos')).find(r=>r.ventaFbKey===k);
   const u=await operator(s,'cobranzas',1);
   await lost(s,u,()=>u.c.anularPago(p.fbKey),'live');
   if(combined)a.deepEqual(shared(s),docs);
   s.reopen();
   steps.push(await verified(s,[k==='b'?10000:0,0],++count));
  }
  runs.push(steps);
 }
 a.deepEqual(runs[0],runs[1]);
});
test('F5 · cambia la segunda venta antes de guardar, se descarta la distribución entera y su PDF',async t=>{
 const s=await setup(t);
 const stale=await operator(s,'cuenta',150.25);
 const first=await operator(s,'cobranzas',75,storage(),'b');
 await first.start();
 a.equal(s.db.count(),1,first.notices.join());
 const before=s.db.load();
 await stale.start();
 a.equal(s.lastError,'SV_PAYMENT_BALANCE_CHANGED',stale.notices.join());
 a.equal(s.requests.length,2);a.equal(s.requests[1].opciones.solicitudes.length,2);
 a.equal(stale.recovery.state(),null);a.deepEqual(s.direct,[]);
 s.reopen();
 a.deepEqual(s.db.load(),before);
 a.equal((await detail(s,'a')).paidAmount,0);a.equal((await detail(s,'b')).paidAmount,75);
 const v=await balances(s);
 a.equal(v.ledger.closingCents,12500);a.equal(v.ledger.totalMovements,3);
 a.equal(v.account.activePayments,1);a.equal(v.collection.debtCents,12500);
 a.equal(s.db.count(),1);
});
test('F5 · intento repartido pendiente, otra sesión exige reabrir antes de consultar el comprobante',async t=>{
 const s=await setup(t),o=await operator(s,'cuenta',150.25);
 s.drop=true;
 const task=o.start();
 const info=await Promise.race([o.unknown,task.then(()=>a.fail(o.notices.join()))]);
 o.recovery.clear();await task;
 const before=s.db.load(),fresh=await operator(s,'cobranzas',1,o.session);
 s.rotateSession();
 await a.rejects(fresh.recovery.check(),{code:'SV_HISTORY_REVIEW'});
 a.equal(fresh.recovery.state().id,info.id);
 a.throws(()=>fresh.recovery.assertAvailable(),{code:'SV_LABOR_PENDING_OPERATION'});
 a.equal(fresh.notices.some(m=>m.includes('confirmado')),false);
 s.reopen();
 const restored=await operator(s,'cuenta',1,o.session);
 a.equal((await restored.recovery.check()).status,'confirmed');
 a.deepEqual(s.checks,[{id:info.id,digest:info.digest},{id:info.id,digest:info.digest}]);
 a.equal(s.requests.length,1);a.deepEqual(s.db.load(),before);
 shared(s);await verified(s,[10000,5025],1);
});
test('F5 · al reabrir, reconstruye sólo el historial vigente de dos ventas sin reemitir cobro ni anulación',async t=>{
 const s=await setup(t);
 for(const [i,paid] of [[0,[10000,5025]],[1,[10000,0]]]){
  const o=await operator(s,i?'cobranzas':'cuenta',150.25);
  s.pause=true;s.drop=true;
  const second=Object.values(s.db.point('sisventas/pagos')||{}).find(p=>p.ventaFbKey==='b');
  const task=i?o.c.anularPago(second.fbKey):o.start();
  const info=await Promise.race([o.unknown,task.then(()=>a.fail(o.notices.join()))]);
  o.recovery.clear();await task;
  a.equal(s.events[i].historyStatus,'pending');
  const docs=shared(s),before=s.db.load(),count=s.db.count();
  s.pause=false;
  const reopened=await s.recovering();
  a.deepEqual(reopened,{committed:true,operationId:info.id,historyStatus:'ready'});
  a.deepEqual(s.host.counters,{commands:0,business:0,published:1});
  a.deepEqual(s.db.load().sisventas,before.sisventas);
  a.deepEqual(s.db.load().sv_labor_receipts,before.sv_labor_receipts);
  a.deepEqual(shared(s),docs);
  const next=await operator(s,'cobranzas',1,o.session);
  a.equal((await next.recovery.check()).status,'confirmed');
  a.equal((await next.recovery.check()).status,'none');
  a.equal(s.requests.length,i+1);a.equal(s.db.count(),count);
  a.equal(s.host.counters.published,1);
  await verified(s,paid,i+1);
  const fresh=s.db.load();
  a.deepEqual(await s.recovering(),{status:'none'});
  a.deepEqual(s.host.counters,{commands:0,business:0,published:0});a.deepEqual(s.db.load(),fresh);
 }
});
test('F5 · una confirmación sigue siendo válida al fallar la reconstrucción y una consulta la retoma',async t=>{
 const s=await setup(t);
 a.deepEqual(await s.recovering(),{status:'none'});
 const o=await operator(s,'cuenta',150.25);
 s.pause=true;s.drop=true;
 const task=o.start(),info=await Promise.race([o.unknown,task.then(()=>a.fail(o.notices.join()))]);
 o.recovery.clear();await task;
 const pending=await s.recovering();
 a.deepEqual(pending,{committed:true,operationId:info.id,historyStatus:'pending'});
 const before=s.db.load(),body={id:info.id,digest:info.digest};
 const reply=await s.host.checkReceipt(body);
 a.equal(reply.status,'confirmed');a.equal(reply.historyStatus,'pending');
 a.deepEqual(s.db.load(),before);
 for(const k of keys)a.throws(()=>s.host.readPoint(H.ROOT+'/records/'+k),{code:'SV_HISTORY_REVIEW'});
 s.pause=false;
 await a.rejects(s.host.checkReceipt({...body,digest:'0'.repeat(64)}),{code:'SV_HISTORY_REVIEW'});
 a.deepEqual(s.db.load(),before);
 const next=await operator(s,'cuenta',1,o.session);
 a.equal((await next.recovery.check()).status,'confirmed');
 a.equal(s.requests.length,1);a.deepEqual(s.host.counters,{commands:0,business:0,published:1});
 shared(s);await verified(s,[10000,5025],1);
});
test('F5 · SQLite no usa el acuse del reparto para reconstruir una anulación posterior',async t=>{
 const s=await setup(t);
 await s.recovering();
 const o=await operator(s,'cuenta',150.25);
 await o.start();
 const sharedDocs=shared(s),id=s.requests[0].id,digest=s.db.point('sv_labor_receipts/'+id+'/digest');
 const second=Object.values(s.db.point('sisventas/pagos')).find(p=>p.ventaFbKey==='b');
 const u=await operator(s,'cobranzas',1);
 s.pause=true;
 await u.c.anularPago(second.fbKey);
 a.equal(s.events.at(-1).historyStatus,'pending');
 const before=s.db.load();
 s.pause=false;
 const old=await s.host.checkReceipt({id,digest});
 a.equal(old.status,'confirmed');a.equal(old.historyStatus,'pending');
 a.deepEqual(s.db.load(),before);
 a.equal((await s.recovering()).operationId,s.requests[1].id);
 a.equal(s.host.counters.published,1);a.deepEqual(shared(s),sharedDocs);
 await verified(s,[10000,0],2);
});
test('F5 · SQLite rechaza un recibo que perdió una imputación aunque conserve el identificador y digest de solicitud',async t=>{
 const s=await setup(t),o=await operator(s,'cuenta',150.25);
 s.pause=true;await o.start();s.pause=false;
 const path='sv_labor_receipts/'+s.requests[0].id+'/result/links',links=s.db.point(path);
 a.equal(links.length,2);
 s.db.mutate(path,links.slice(0,1));
 const before=s.db.load();
 await a.rejects(s.recovering(),{code:'SV_HISTORY_REVIEW'});
 a.deepEqual(s.db.load(),before);a.equal(s.db.count(),1);
 s.reopen();
 for(const k of keys)a.throws(()=>s.host.readPoint(H.ROOT+'/records/'+k),{code:'SV_HISTORY_REVIEW'});
});
test('F5 · SQLite nunca rehabilita una venta retirada por otro escritor ni confunde el acuse con disponibilidad',async t=>{
 const s=await setup(t);
 await s.recovering();
 const o=await operator(s,'cuenta',150.25);
 await o.start();
 const id=s.requests[0].id,digest=s.db.point('sv_labor_receipts/'+id+'/digest');
 s.db.mutate(H.ROOT+'/current/b/complete',false);
 const before=s.db.load();
 const reply=await s.host.checkReceipt({id,digest});
 a.equal(reply.status,'confirmed');a.equal(reply.historyStatus,'pending');
 a.throws(()=>s.host.readPoint(H.ROOT+'/records/b'),{code:'SV_HISTORY_REVIEW'});
 a.deepEqual(s.db.load(),before);a.equal(s.db.count(),1);
});
test('F5 · SQLite cambio durante la reapertura no sobrescribe el nuevo estado',async t=>{
 const s=await setup(t),o=await operator(s,'cuenta',150.25);
 s.pause=true;await o.start();s.pause=false;
 const before=s.db.point(H.ROOT);
 s.beforePublish=()=>s.db.mutate('sisventas/sentinel/privado','Cambio concurrente');
 a.equal((await s.recovering()).historyStatus,'pending');
 a.deepEqual(s.db.point(H.ROOT),before);a.equal(s.host.counters.published,0);
 a.equal(s.db.point('sisventas/sentinel/privado'),'Cambio concurrente');
 s.beforePublish=null;
 a.equal((await s.recovering()).historyStatus,'ready');
 a.equal(s.host.counters.published,1);a.equal(s.host.counters.business,0);
 a.equal(s.db.point('sisventas/sentinel/privado'),'Cambio concurrente');
 a.equal(s.db.count(),1);a.equal((await detail(s,'b')).paidAmount,50.25);
});
test('F5 · SQLite no publica al cambiar archivo, operador o sesión durante la reconstrucción',async t=>{
 const s=await setup(t),o=await operator(s,'cuenta',150.25);
 s.pause=true;await o.start();s.pause=false;
 const before=s.db.load(),id=s.requests[0].id,digest=s.db.point('sv_labor_receipts/'+id+'/digest');
 await a.rejects(s.recovering({databaseId:crypto.randomUUID()}),{code:'SV_HISTORY_REVIEW'});
 a.deepEqual(await s.recovering({uid:'v'}),{historyStatus:'pending'});
 await a.rejects(s.host.checkReceipt({id,digest}),{code:'SV_HISTORY_REVIEW'});
 a.equal(s.host.counters.published,0);
 s.beforePublish=()=>s.rotateSession();
 await a.rejects(s.recovering(),{code:'SV_HISTORY_REVIEW'});
 a.deepEqual(s.db.load(),before);
 s.beforePublish=null;
 a.equal((await s.recovering()).historyStatus,'ready');
 a.deepEqual(s.host.counters,{commands:0,business:0,published:1});
 await verified(s,[10000,5025],1);
});
function equivalent(s){
 const db=s.db,h=db.point(H.ROOT),index=db.point('sv_labor_indexes/paymentRefs_v1');
 const previous={coverage:{...h.coverage,revision:h.coverage.revision-1}};
 const expected=H.prepare({sales:db.point('sisventas/ventas'),payments:db.point('sisventas/pagos'),index,previous})[H.ROOT];
 a.deepEqual(h,expected);
}
test('F5 · incremental dos ventas, anulación, revisión global y equivalencia con corte completo',async t=>{
 for(const size of [10,100]){
  for(const scoped of [false,true]){
   const s=await setup(t,{size,scoped});
   const o=await operator(s,'cuenta',150.25);
   await o.start();
   a.equal(s.events[0]?.historyStatus,'ready',o.notices.join()+' '+s.lastError);
   equivalent(s);
   const second=Object.values(s.db.point('sisventas/pagos')).find(p=>p.ventaFbKey==='b');
   const u=await operator(s,'cobranzas',1);
   await u.c.anularPago(second.fbKey);
   a.equal(s.events[1]?.historyStatus,'ready',u.notices.join());
   equivalent(s);
   a.equal((await detail(s,'b')).paidAmount,0);
   a.equal((await detail(s,'other2')).paidAmount,100);
   a.equal(s.measures.length,4);
   for(const offset of [0,2]){
    a.equal(s.measures[offset].sales,scoped?(offset?1:2):size);
    a.equal(s.measures[offset].payments,scoped?(offset?1:2):size);
    a.equal(s.measures[offset+1].paths,2*size+1);
   }
   console.log('F5_SCOPE',JSON.stringify({size,scoped,metrics:s.measures}));
  }
 }
});
test('F5 · incremental dos imputaciones con otro pago previo, caída durante publicación y reinicio',async t=>{
 const s=await setup(t,{size:5,scoped:true});
 const prior=await operator(s,'cobranzas',10,storage(),'a');
 await prior.start();a.equal(s.events[0].historyStatus,'ready');
 const o=await operator(s,'cuenta',150.25),before=s.db.point(H.ROOT);
 s.drop=true;s.cut=true;
 const task=o.start(),info=await Promise.race([o.unknown,task.then(()=>a.fail(o.notices.join()))]);
 o.recovery.clear();await task;
 a.equal(s.events[1].historyStatus,'pending');a.deepEqual(s.db.point(H.ROOT),before);
 for(const id of keys)a.throws(()=>s.host.readPoint(H.ROOT+'/records/'+id),{code:'SV_HISTORY_REVIEW'});
 const saved=s.db.load().sisventas;
 s.cut=false;
 a.equal((await s.recovering()).historyStatus,'ready');
 const next=await operator(s,'cuenta',1,o.session);
 a.equal((await next.recovery.check()).status,'confirmed');
 a.equal(s.checks[0].id,info.id);
 a.equal((await detail(s,'a')).paidAmount,100);a.equal((await detail(s,'b')).paidAmount,60.25);
 a.equal(s.requests.length,2);a.equal(s.db.count(),2);
 a.equal(s.measures.at(-2).payments,3);
 a.deepEqual(s.host.counters,{commands:0,business:0,published:1});
 a.deepEqual(s.db.load().sisventas,saved);
 equivalent(s);
});
for(const [label,p,v] of [
 ['venta ajena','sisventas/ventas/other2/estadoPago','modificado'],
 ['pago ajeno','sisventas/pagos/pre2/monto',1],
 ['inverso','sv_labor_indexes/paymentRefs_v1/byPayment/pre2',null],
 ['marca retirada',H.ROOT+'/current/other2/complete',false],
 ['padrón','localPaymentLab/manifest/ids',['a','b','extra']]
])test('F5 · incremental conserva el retiro por cambio de '+label+' a través del reinicio',async t=>{
 const s=await setup(t,{size:3,scoped:true});
 const before=s.db.point(H.ROOT+'/coverage');
 s.beforePublish=()=>s.db.mutate(p,v);
 const o=await operator(s,'cuenta',150.25);
 await o.start();
 a.equal(s.events[0]?.committed,true);a.equal(s.events[0].historyStatus,'pending');
 a.equal(s.db.point('localPaymentLab/dirty'),true);
 const tree=s.db.load();
 await a.rejects(s.recovering(),{code:'SV_HISTORY_REVIEW'});
 a.deepEqual(s.db.load(),tree);a.deepEqual(s.db.point(H.ROOT+'/coverage'),before);a.equal(s.db.count(),1);
});
test('F5 · incremental no admite cortes con alias cruzados ni identificaciones sólo por número',async t=>{
 for(const alter of [
  ({ventas})=>{ventas.a.ventaKey='b';},
  ({pagos})=>{delete pagos.pre2.ventaFbKey;pagos.pre2.ventaId='V-3';}
 ])await a.rejects(setup(t,{size:3,scoped:true,alter}),{code:'SV_HISTORY_REVIEW'});
});
test('F5 · incremental no deja escapar una operación nueva si la anterior todavía tiene el historial pendiente',async t=>{
 const s=await setup(t,{size:3,scoped:true});
 const o=await operator(s,'cuenta',150.25);
 s.pause=true;await o.start();
 const before=s.db.load(),p=Object.values(before.sisventas.pagos).find(x=>x.ventaFbKey==='b');
 const body={id:'annul-payment-while-pending',kind:'anular',pagoKey:p.fbKey,ventaKey:'b',motivo:'Prueba'};
 await a.rejects(s.host.execute(body),{code:'SV_HISTORY_REVIEW'});
 a.deepEqual(s.db.load(),before);a.equal(s.db.count(),1);
 s.pause=false;
 a.equal((await s.recovering()).historyStatus,'ready');
 a.equal((await s.host.execute(body)).historyStatus,'ready');
 a.equal((await detail(s,'b')).paidAmount,0);
 a.equal(s.db.count(),2);
 equivalent(s);
});
