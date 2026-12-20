'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
function reuse(file,marker,names){
 const source=fs.readFileSync(require.resolve(file),'utf8'),stop=source.indexOf(marker);
 a.ok(stop>0,file);
 return vm.compileFunction(source.slice(0,stop)+'\nreturn {'+names+'};',['require'])(require);
}
const {setup,operator,balances,verified,select,atAck,reopen,shared}=reuse(
 './v4-f5-site-ack.test.cjs','for(const drop of','setup,operator,balances,verified,select,atAck,reopen,shared');
const direct=reuse('./cobros-canonicos-unificados.test.js',"test('Cobranzas registra",'setup');
const Prep=require('../scripts/lib/client-account-preparation.cjs');

async function two(t){
 return setup(t,{scoped:true,alter({ventas}){
  ventas.a.domicilioFbKey='c';
  Object.assign(ventas.b,{cliente:'Otra sede',clienteFbKey:'other',domicilioFbKey:'other'});
 }});
}
async function projected(s){
 const v=await balances(s),state=s.db.load(),data=state.sisventas;
 a.equal(v.account.identity.recordKey,'c');a.equal(v.account.identity.label,'Cliente ficticio');
 const sources={sales:data.ventas,payments:data.pagos,budgets:{},customers:{clients:data.clientes,
  structures:data.clientes_unificados,index:data.clientes_unificados_indice},
  users:{p:{uid:'u',rol:'administrativo',activo:true,nombre:'Operador ficticio'}},
  identities:{u:{rol:'administrativo',activo:true}},permissions:{}};
 const before=structuredClone(sources);
 const plan=await Prep.prepare({accountDestination:null,sources,generation:'accounts-new',commercialGeneration:'commercial-new'});
 a.deepEqual(sources,before);
 for(const [kind,records] of [['sales',data.ventas],['payments',data.pagos]]){
  for(const [key,r] of Object.entries(records)){
   const sale=data.ventas[kind==='sales'?key:r.ventaFbKey],label=data.clientes[sale.clienteFbKey].nombre;
   const account=state.sv_client_accounts.v1.sources[kind][key],row=state.sv_commercial_pages.v1.records[kind][key];
   a.equal(account.identity.label,'Cliente ficticio');
   a.equal(account.public.client,label,kind+' Cuenta');
   a.equal(row.client,label,kind+' Cobranzas');a.equal(row.clientRecordKey,sale.clienteFbKey);
   a.equal(plan.patch['sv_client_accounts/v1'].sources[kind][key].public.client,label);
   a.equal(plan.patch['sv_commercial_pages/v1'].records[kind][key].client,label);
   for(const scope of ['all','u_u']){
    a.equal(state.sv_client_accounts.v1.members[scope][v.account.id][kind][account.public.sort].client,label);
    a.equal(state.sv_commercial_pages.v1.pages[scope][kind][row.sort].client,label);
   }
  }
 }
}
test('F5 · cabecera de principal, dos clientes físicos, acuse perdido y anulación de una sola sede',async t=>{
 const s=await two(t),o=await operator(s,'cuenta',150.25),form=await select(s,o);
 await atAck(s,o,()=>o.start(),form.change,true);form.check();
 const docs=shared(s),group=Object.values(docs.cobros_grupos)[0];
 a.equal(group.cliente,'Cliente ficticio');a.equal(group.clienteFbKey,'c');
 const rows=Object.values(s.db.point('sisventas/pagos'));
 for(const p of rows){
  const sale=s.initial.ventas[p.ventaFbKey],req=s.requests[0].opciones.solicitudes.find(x=>x.ventaFbKey===p.ventaFbKey);
  a.equal(req.pago.cliente,sale.cliente);a.equal(p.cliente,sale.cliente);a.equal(p.clienteFbKey,sale.clienteFbKey);
  a.equal(p.conversionId,sale.conversionId);a.equal(p.presupuestoFbKey,sale.presupuestoFbKey);
 }
 await reopen(s,o,true,1);await verified(s,[10000,5025],1);await projected(s);
 const second=rows.find(x=>x.ventaFbKey==='b'),u=await operator(s,'cobranzas',1,o.session);
 await atAck(s,u,()=>u.c.anularPago(second.fbKey),()=>{},true);
 await reopen(s,u,true,2);await verified(s,[10000,0],2);await projected(s);
 a.deepEqual(shared(s),docs);a.deepEqual(s.db.point('sisventas/pagos/'+rows.find(x=>x.ventaFbKey==='a').fbKey),rows.find(x=>x.ventaFbKey==='a'));
 a.equal(s.db.point('sisventas/pagos/'+second.fbKey).cliente,'Otra sede');
});
test('F5 · Cobranzas conserva la sede al recargar y cobrar el resto desde Cuenta',async t=>{
 const s=await two(t),first=await operator(s,'cobranzas',25);
 await first.start();a.equal(s.db.count(),1,first.notices.join());await s.recovering();
 const v=await balances(s);a.equal(v.pending.find(x=>x.fbKey==='b').cliente,'Otra sede');
 await projected(s);
 const next=await operator(s,'cuenta',175);await select(s,next);await next.start();
 a.equal(s.db.count(),2,next.notices.join());a.equal((await balances(s)).account.balanceCents,0);
 const payments=Object.values(s.db.point('sisventas/pagos')).filter(x=>x.ventaFbKey==='b');
 a.deepEqual(payments.map(x=>x.cliente),['Otra sede','Otra sede']);await projected(s);
});
for(const [field,value] of [['clienteFbKey','c'],['conversionId','otra-conversion']]){
 test('F5 · '+field+' distinto en la segunda venta impide ambas imputaciones',async t=>{
  const s=await two(t),o=await operator(s,'cuenta',150.25);await select(s,o);
  const old=s.db.load(),pending=o.c._ccVentasPendientesActuales();
  pending.find(x=>x.fbKey==='b')[field]=value;
  await o.start();a.equal(s.lastError,'SV_PAYMENT_SALE_CHANGED',o.notices.join());
  a.equal(s.db.count(),0);a.deepEqual(s.db.load(),old);
 });
}
for(const mismatch of [false,true])test('Cuenta · escritor de respaldo con cliente '+(mismatch?'distinto':'vigente')+' y etiqueta anterior',async()=>{
 const f=direct.setup();Object.assign(f.db.ventas.v1,{cliente:'Otra sede',clienteFbKey:'other'});
 const action=()=>f.context.registrarCobrosCanonicos({grupoPago:'g',origen:'cuenta_corriente',montoTotal:40,
  solicitudes:[{ventaFbKey:'v1',ventaId:'V-1',monto:40,pagoKey:'p1',pago:{fecha:'2026-09-23',cliente:'Principal',clienteFbKey:mismatch?'c':'other'}}]});
 if(mismatch){await a.rejects(action,/cambió/);a.equal(f.writes.length,0);return;}
 await action();a.equal(f.db.pagos.p1.cliente,'Otra sede');a.equal(f.db.pagos.p1.clienteFbKey,'other');a.equal(f.writes.length,1);
});

const {fixture}=reuse('./client-account-writers.test.cjs',"test('real shared guard",'fixture');
test('F5 · renombrar una sede actualiza filas de venta y cobros sin cambiar el titular ni los históricos',async()=>{
 const f=await fixture();
 await f.run({'sisventas/clientes_unificados/g':{principalLegacyFbKey:'c',legacyFbKeys:['c','other']},
  'sisventas/clientes_unificados_indice/c':{clienteKey:'g'},'sisventas/clientes_unificados_indice/other':{clienteKey:'g'},
  'sisventas/ventas/s/clienteFbKey':'other','sisventas/ventas/s/cliente':'Otra persona'});
 const sales=f.get('sisventas/ventas'),payments=f.get('sisventas/pagos');
 await f.run({'sisventas/clientes/other/nombre':'Sucursal Dos'});
 for(const path of ['sales/s','payments/a','payments/b']){
  const row=f.get('sv_client_accounts/v1/sources/'+path);
  a.equal(row.identity.label,'Persona');a.equal(row.public.client,'Sucursal Dos');
  a.equal(f.get('sv_commercial_pages/v1/records/'+path+'/client'),'Sucursal Dos');
 }
 a.deepEqual(f.get('sisventas/ventas'),sales);a.deepEqual(f.get('sisventas/pagos'),payments);
 a.equal(f.get('sv_client_accounts/v1/totals/all/balanceCents'),5000);
});
test('F5 · formulario anterior con etiqueta principal y clave correcta conserva el nombre de venta al guardar y reintentar',async t=>{
 const s=await two(t),o=await operator(s,'cuenta',150.25);await select(s,o);
 o.c._ccVentasPendientesActuales().find(x=>x.fbKey==='b').cliente='Cliente ficticio';
 await o.start();a.equal(s.db.count(),1,o.notices.join());
 const before=s.db.load(),rows=Object.values(before.sisventas.pagos);
 a.equal(rows.find(x=>x.ventaFbKey==='b').cliente,'Otra sede');
 const replay=await s.host.execute(s.requests[0]);
 a.equal(replay.replayed,true);a.deepEqual(s.db.load(),before);a.equal(s.db.count(),1);
});
test('F5 · Cobranzas rechaza selección de otra sede aun con la misma conversión',async t=>{
 const s=await two(t),o=await operator(s,'cobranzas',25),before=s.db.load();
 Object.assign(o.c.ventasList.find(x=>x.fbKey==='b'),{clienteFbKey:'c',cliente:'Cliente ficticio'});
 await o.start();a.equal(s.lastError,'SV_PAYMENT_SALE_CHANGED',o.notices.join());
 a.equal(s.db.count(),0);a.deepEqual(s.db.load(),before);
});
test('F5 · Cobranzas conserva identidad de la venta en cabecera e imputación con etiqueta obsoleta',async t=>{
 const s=await two(t),o=await operator(s,'cobranzas',25);
 o.c.ventasList.find(x=>x.fbKey==='b').cliente='Cliente ficticio';
 await o.start();a.equal(s.db.count(),1,o.notices.join());
 const db=s.db.load().sisventas;
 for(const row of [Object.values(db.pagos)[0],Object.values(db.cobros_grupos)[0]]){
  a.equal(row.cliente,'Otra sede');a.equal(row.clienteFbKey,'other');
 }
});
test('Cuenta · domicilio de instalación distinto y venta sin clave de cliente no heredan la sede elegida',async()=>{
 const f=direct.setup();Object.assign(f.db.ventas.v1,{cliente:'Venta anterior',domicilioFbKey:'other'});
 await f.context.registrarCobrosCanonicos({grupoPago:'g',origen:'cuenta_corriente',montoTotal:40,
  solicitudes:[{ventaFbKey:'v1',ventaId:'V-1',monto:40,pagoKey:'p1',pago:{fecha:'2026-09-23',cliente:'Principal'}}]});
 a.equal(f.db.pagos.p1.cliente,'Venta anterior');a.equal(f.db.pagos.p1.clienteFbKey,'');
});

for(const kind of ['cuenta','cobranzas']){
 test('F5 · '+kind+' rechaza referencias de cliente contradictorias en el original aunque coincida el ciclo',async t=>{
  // Capturar una solicitud legítima. El original que recibe el escritor conserva
  // la misma venta, conversión y sede, pero declara además la clave de un tercero.
  const clean=await two(t),o=await operator(clean,kind,kind==='cuenta'?150.25:30);
  if(kind==='cuenta')await select(clean,o);
  await o.start();a.equal(clean.db.count(),1,o.notices.join());
  const body=clean.requests[0],row=body.opciones.solicitudes.find(x=>x.ventaFbKey==='b');
  const initial=structuredClone(clean.initial);
  a.equal(row.pago.clienteFbKey,'other');
  a.equal(row.conversionId,initial.ventas.b.conversionId);a.ok(row.conversionId);
  initial.clientes.third={id:'third',nombre:'Tercero ficticio'};
  initial.ventas.b.clienteKey='third';
  const {createCoordinatedBackend}=require('./helpers/coordinated-backend.cjs');
  const {createPaymentCommands}=require('../cotizador/payment-commands');
  const b=await createCoordinatedBackend(initial);
  a.equal(b.get('sv_client_accounts/v1/sources/sales/b/identity/status'),'ambiguous');
  const db={ref:path=>({get:async()=>({val:()=>b.get(path)})})};
  const writer=createPaymentCommands({authorize:b.gateway.authorize,db,guard:b.guard,store:b.store,enabled:true});
  const actor=await b.gateway.authorize({method:'POST',url:'/cobranzas/operacion',headers:{authorization:'Bearer fixture-token'}});
  const before=structuredClone(b.state);
  await a.rejects(writer.execute(actor,body),{statusCode:409,code:'SV_PAYMENT_SALE_CHANGED'});
  a.equal(b.commits.length,0);a.deepEqual(b.state,before);
 });
}
