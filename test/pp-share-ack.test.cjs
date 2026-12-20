'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm');
const {source}=require('./helpers/active-app').readActiveApp();
const {load}=require('./helpers/app-functions.cjs');

function fixture(){
 const pp={id:'PP-DEMO',fbKey:'demo-a',estado:'aprobado_int',clienteFbKey:'cli-a',total:1250,_svReadRevision:2,audit:[]};
 const other={...structuredClone(pp),fbKey:'demo-b',clienteFbKey:'cli-b'};
 const pdf=[],seen=[],notes=[],updates=[],callbacks=[],opened=[],requests=[],notified=[];
 let resolve,reject,action;
 const ack=new Promise((ok,no)=>{resolve=ok;reject=no});
 const forbidden=()=>a.fail('Operación no autorizada en VM');
 const c={structuredClone,currentUser:'Demo',currentUserUid:'u',fbAuth:{currentUser:{uid:'u'}},currentRole:'administrativo',
  isAuthenticated:true,_svOperacionesSesionEpoch:1,_svDataEpoch:1,_svSolicitudFichaRevision:2,
  fbDB:{app:{options:{databaseURL:'https://demo.invalid'}}},location:{hash:'#/presupuesto'},
  document:{hidden:false,getElementById:()=>null},pptoActualId:pp.fbKey,pptoData:[other,pp],
  clientesData:[{fbKey:'cli-a',telefono:'0000000001'}],svValidarSalidaComercial:(row,type)=>type==='presupuesto'&&row.fbKey===pp.fbKey,
  notify:msg=>notes.push(msg),verPpto:k=>seen.push(k),generarNotificaciones:()=>notified.push(true),
  imprimirPresupuestoDesdeListado:row=>pdf.push(row.fbKey),
  open(){opened.push(true);return {closed:false}},fetch:forbidden,print:forbidden,fbUpdate:forbidden,fbSet:forbidden,
  setTimeout:fn=>callbacks.push(fn),
  pptoPersistirActualizar(key,change){updates.push({key,change:structuredClone(change)});return ack}};
 c.window=c;vm.createContext(c);
 for(const [name,end] of [['PPTO_ACCIONES','\n};'],['PERMISOS_DEFAULT','\n};'],['TODOS_MODULOS','\n];']]){
  const i=source.indexOf('var '+name+' ='),j=source.indexOf(end,i);
  a.ok(i>=0&&j>i);vm.runInContext(source.slice(i,j+end.length),c);
 }
 c.PERMISOS_ROLES=structuredClone(c.PERMISOS_DEFAULT);c.PERMISOS_ROLES.administrativo.indiceRevision=1;
 load(c,['pptoExtenderAuditoria','esAdmin','rolActualNormalizado','permisoModulo','esModuloNuevoSinRegistro','_pptoContextoVista','svCapturarContextoOperacion','buscarPptoPorRef','_svTxtClave',
  '_svClienteClaves','_svVariantesClaveCliente','_svResolverClienteRegistro','pptoAccionPermitidaParaRol','pptoAccion','pptoEnviarCliente']);
 const real=c.pptoAccion;
 c.pptoAccion=function(...args){requests.push(args[0]);return action=real.apply(c,args)};
 const still=c._pptoContextoVista();a.equal(still(),true);
 async function drain(){for(const cb of callbacks.splice(0))await cb()}
 async function start(){
  const submit=c.pptoEnviarCliente();
  await Promise.resolve();
  if(!updates.length){resolve();await Promise.all([submit,action]);a.fail('No se alcanzó la persistencia interceptada')}
  a.deepEqual(requests,['enviar_cliente']);a.equal(opened.length,1);a.equal(updates.length,1);
  a.equal(updates[0].key,pp.fbKey);a.equal(updates[0].change.estado,'enviado');
  a.equal(updates[0].change.audit.length,1);a.equal(pp.estado,'aprobado_int');
  a.deepEqual(seen,[]);a.deepEqual(pdf,[]);
  return async denied=>{
   if(denied)reject(Error('Rechazo ficticio'));else resolve(true);
   await Promise.all([submit,action]);await drain();
   a.equal(updates.length,1);a.equal(requests.length,1);
  };
 }
 return {c,pp,other,notes,seen,pdf,notified,start,still,drain};
}
for(const [mode,change] of Object.entries({
 ficha:f=>f.c.pptoActualId=f.other.fbKey,
 'misma referencia, otra clave':f=>Object.assign(f.pp,{fbKey:'demo-c',clienteFbKey:'cli-c'}),
 'misma clave, otro importe':f=>f.pp.total++,
 'misma clave, otra revisión':f=>f.pp._svReadRevision++,
 'misma clave, otro cliente':f=>f.pp.clienteFbKey='cli-c',
 sesión:f=>f.c._svOperacionesSesionEpoch++,
 base:f=>f.c.fbDB={},rol:f=>f.c.currentRole='tecnico',
 revisión:f=>f.c.PERMISOS_ROLES.administrativo.indiceRevision++
}))test('PP con ACK tardío · '+mode,async()=>{
 const f=fixture(),finish=await f.start();change(f);
 const before=structuredClone(f.c.pptoData),messages=f.notes.slice();
 await finish(false);
 a.deepEqual(f.seen,[],'no reabrir la ficha anterior');a.deepEqual(f.pdf,[]);
 a.deepEqual(f.c.pptoData,before,'no contaminar el documento modificado');
 a.deepEqual(f.notes,messages);a.deepEqual(f.notified,[]);
});
test('PP sin acuse todavía no imprime aunque se ejecute el callback pendiente',async()=>{
 const f=fixture(),finish=await f.start();await f.drain();
 const early=f.pdf.length;await finish(false);a.equal(early,0);a.deepEqual(f.pdf,['demo-a']);
});
test('PP vigente · un acuse, una ficha y un PDF para la clave original',async()=>{
 const f=fixture(),finish=await f.start();await finish(false);
 a.deepEqual(f.seen,['demo-a']);a.deepEqual(f.pdf,['demo-a']);a.equal(f.pp.estado,'enviado');
 a.equal(f.other.estado,'aprobado_int');a.equal(f.pp.audit.length,1);
 a.match(f.notes.join(' '),/complet[aá]|termin[aá]|finaliz[aá]|adjunt[aá]/i);
});
test('PP rechazo con otra ficha activa no deja aviso, impresión ni reapertura tardíos',async()=>{
 const f=fixture(),finish=await f.start();f.c.pptoActualId=f.other.fbKey;
 const before=f.notes.slice();await finish(true);a.deepEqual(f.notes,before);a.deepEqual(f.seen,[]);a.deepEqual(f.pdf,[]);
});
