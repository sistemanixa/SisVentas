'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {create}=require('./helpers/purchase-receipt-interleave.cjs');
const {createPaymentCommands}=require('../cotizador/payment-commands');
const {createLaborWriteGateway}=require('../cotizador/labor-write-gateway');
const {digest}=require('../cotizador/labor-guard');
const {createCommercialOwnership}=require('../cotizador/commercial-ownership');
const {create:history}=require('../cotizador/commercial-sale-payments');
const prelude=fs.readFileSync(require.resolve('./sale-payment-history-rebuild-ui.test.cjs'),'utf8').split("test('Cobro confirmado con historial pendiente")[0];
const {lab,indicators}=vm.compileFunction(prelude+'\nreturn {lab,indicators};',['require'])(require);
async function run(inline){
 const profile={indiceRevision:1,indiceVersion:2,indiceModulos:{venta:true,detalle:true,ordenes:true,balancecompra:true,cuentacorriente:true,cobranzas:true},acciones:{cobranzas:{registrar:true,anular:true}}};
 const f=await create({aligned:true,nativeProfile:profile});
 try{
  const {store,guard}=f.runtime;
  let active=0,groups=0,peak=0,dbReads=0,tokens=0;
  for(const key of ['read','readAsUser','query','exists','acquire','commit']){
   const fn=store[key].bind(store);
   store[key]=async(...args)=>{
    if(active++===0)groups++;
    peak=Math.max(peak,active);
    try{return await fn(...args);}finally{active--;}
   };
  }
  const db={ref:path=>({get:async()=>{dbReads++;return {val:()=>f.get(path)};}})};
  const auth={verifyIdToken:async(t,revoked)=>{tokens++;a.equal(revoked,true);a.equal(t,'fixture-token');return {uid:'u',svAccessVersion:1};}};
  const gw=createLaborWriteGateway({auth,db,guard,store,enabled:true});
  const srv=createPaymentCommands({authorize:gw.authorize,db,guard,store,enabled:true,paymentView:true});
  const own=createCommercialOwnership({db,auth,enabled:true,scopedReads:true,readAsUser:(p,user)=>store.readAsUser(p,user),
    queryReader:async(p,k,v)=>{a.deepEqual([p,k,v],['sv_usuarios','uid','u']);return {person:{activo:true,uid:'u',rol:'administrativo',nombre:'Persona ficticia'}};}});
  const api=history({ownership:own,store}),x=lab(),p=x.page(),c=p.c,paths=[];
  c.currentRole='administrativo';c.PERMISOS_ROLES.administrativo=profile;
  c.ventasList=[{...f.get('sisventas/ventas/s'),fbKey:'s'}];
  p.node('cob-venta').value=c.ventasList[0].id;
  c._cobranzaEstadoMonto=()=>({montoARS:30,montoOriginal:30,moneda:'ARS',tipoCambio:1,saldo:100});
  delete c.SVSalePaymentHistorySDK;c.structuredClone=structuredClone;
  c.SISVENTAS_FUNCTIONS={cotizadorProveedor:'https://fixture.invalid',paymentReceiptViewVersion:1,paymentReceiptInline:inline};
  c.fbAuth.currentUser.getIdToken=async()=>'fixture-token';
  let sent,receiptTime,historyTime;
  const open=c._cobroAbrirRecibo;
  c._cobroAbrirRecibo=(...args)=>{open(...args);receiptTime=performance.now();};
  c.fetch=async(url,opts)=>{
   const path=new URL(url).pathname;paths.push(path);
   const req={url,method:opts.method,headers:{authorization:opts.headers.Authorization}};
   if(opts.method==='GET'){
    a.equal(url,'https://fixture.invalid/comerciales/ventas/registro/s?para=pagos');
    const actor=await own.authorize(req,'ventas'),record=(await own.readAuthorizedRecordsByIds(actor,'ventas',['s'])).s;
    const data=await api.load({req,actor,saleKey:'s',record});
    return Response.json({ok:true,...data,record:{...data.record,fbKey:'s'}});
   }
   const actor=await gw.authorize(req);
   if(path==='/laboral/capacidades')return Response.json({ok:true,payments:{version:1,enabled:true,recoveryVersion:1},adminExpense:{version:1,enabled:false}});
   a.equal(path,'/cobranzas/operacion');sent=JSON.parse(opts.body);
   return Response.json(await srv.execute(actor,sent));
  };
  a.equal((await p.detail()).status,'ready');
  paths.length=0;groups=peak=dbReads=tokens=0;
  const initial=f.requests.length;
  const panel=p.node('venta-detalle-view');let html=panel.innerHTML;
  Object.defineProperty(panel,'innerHTML',{configurable:true,get:()=>html,set(value){html=value;if(!historyTime&&value.includes('Saldo pendiente: $70'))historyTime=performance.now();}});
  const start=performance.now();
  await p.pay();const ready=await c._svVentaPaymentHistoryReader.ensure(c._ventaDetalleActual);
  a.equal(ready.paidAmount,30);a.match(indicators(p),/\$70,00/);a.ok(receiptTime&&historyTime);
  const command=sent.command||sent;
  a.equal(f.get('sv_labor_receipts/'+command.id+'/digest'),digest(command));
  a.equal(f.get('sv_client_accounts/v1/sources/sales/s/public/balanceCents'),7000);
  a.equal(f.get('sv_commercial_pages/v1/records/sales/s/balanceCents'),7000);
  a.equal(f.serverWrites.length,1);a.equal(c.SVLaborWriteRecovery.state(),null);
  a.equal(inline,!!sent.command);
  const requests=f.requests.slice(initial);
  return {inline,paths,groups,peak,dbReads,tokens,reads:requests.filter(r=>r.method==='GET').length,receiptMs:receiptTime-start,historyMs:historyTime-start};
 }finally{await f.close();}
}
test('Registro y saldo comercial vigente en el mismo ciclo sin consulta de recuperación',async()=>{
 const rows=[],pairs=process.env.SV_PAYMENT_PAIRS==='5'?5:1;
 if(pairs>1){await run(false);await run(true);}
 for(let i=0;i<pairs;i++){
  for(const inline of i%2?[true,false]:[false,true])rows.push(await run(inline));
 }
 for(const r of rows)a.deepEqual(r.paths,[...(r.inline?[]:['/laboral/capacidades']),'/cobranzas/operacion','/comerciales/ventas/registro/s']);
 const aggregate=flag=>{
  const sample=rows.filter(row=>row.inline===flag);
  const median=key=>sample.map(r=>r[key]).sort((x,y)=>x-y)[Math.floor(pairs/2)];
  return {...sample[0],receiptMs:median('receiptMs'),historyMs:median('historyMs')};
 };
 const before=aggregate(false),after=aggregate(true);
 a.equal(after.reads,before.reads);a.ok(after.groups<before.groups);a.equal(after.dbReads,before.dbReads-1);
 console.log(JSON.stringify({before,after,rows}));
});

test('Sin autoridad para recuperación la envoltura se rechaza antes del guard',async()=>{
 let count=0;
 const absent=()=>{count++;throw Error('No debe leerse ni escribirse');};
 const svc=createPaymentCommands({authorize:absent,db:{ref:absent},guard:{run:absent},store:{readAsUser:absent},enabled:true});
 const command={id:'anular-012345',kind:'anular',ventaKey:'s',pagoKey:'one'};
 await a.rejects(svc.execute({uid:'u',claims:{uid:'u'}},{paymentReceiptViewVersion:1,command}),{statusCode:400,code:'SV_FINANCIAL_CAPABILITIES'});
 a.equal(count,0);
});
test('ACK perdido en un viaje y vuelta a la consulta actual conservan el digest interior',async()=>{
 const defs=fs.readFileSync(require.resolve('./v4-payment-receipt-view.test.cjs'),'utf8').split("test('dos sedes, cobro y anulación")[0];
 const {setup,lose}=vm.compileFunction(defs+'\nreturn {setup,lose};',['require'])(require);
 const f=setup(),c=f.client();
 Object.assign(c.SISVENTAS_FUNCTIONS,{paymentReceiptViewVersion:1,paymentReceiptInline:true});
 const {promise}=await lose(c,()=>c.SVFinancialCommands.register(f.options()));
 const {command}=f.calls[0].body;
 a.equal(c.SVLaborWriteRecovery.state().digest,digest(command));
 const end=a.rejects(promise,{code:'SV_LABOR_SESSION'});c.SVLaborWriteRecovery.clear();await end;
 const restored=f.client();
 a.equal((await restored.SVLaborWriteRecovery.check()).status,'confirmed');
 a.deepEqual(f.calls.map(call=>call.path),['/cobranzas/operacion','/laboral/operacion']);
 a.deepEqual(f.calls[1].body,{id:command.id,digest:digest(command),paymentView:1});
 a.deepEqual(f.hits[0].map(x=>x.venta.totalPagado),[20,20]);
 a.equal(f.commits.length,1);a.equal(f.journal.size,0);
});
