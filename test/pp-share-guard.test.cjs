'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const {source}=require('./helpers/active-app').readActiveApp(),{load}=require('./helpers/app-functions.cjs');
function fixture(mode){
 const pdf=[],actions=[],notes=[],deferred=[],opened=[];
 const p={fbKey:'pp-demo-a',id:'PP-DEMO',clienteFbKey:'cli-a',estado:'aprobado_int',total:1250,_svReadRevision:2};
 const c={currentUserUid:'demo',fbAuth:{currentUser:{uid:'demo'}},currentRole:'administrativo',_svOperacionesSesionEpoch:1,
  PERMISOS_ROLES:{administrativo:{indiceRevision:1}},fbDB:{app:{options:{databaseURL:'https://demo.invalid'}}},
  location:{hash:'#/presupuesto'},document:{hidden:false,getElementById:()=>null},_svSolicitudFichaRevision:2,
  pptoActualId:p.fbKey,pptoData:[{...p,fbKey:'pp-demo-b',clienteFbKey:'cli-b'},p],
  clientesData:[{fbKey:'cli-b',telefono:'0000000000'},{fbKey:'cli-a',telefono:mode==='sin teléfono'?'':mode==='corto'?'123':'0000000001'}],
  svValidarSalidaComercial:(row,type)=>row===p&&type==='presupuesto',
  notify:m=>notes.push(m),pptoAccion:k=>actions.push([k,c.pptoActualId]),
  imprimirPresupuestoDesdeListado:row=>pdf.push(row.fbKey),
  open(){opened.push(true);if(mode==='throw')throw Error('apertura bloqueada');if(mode==='null')return null;return {closed:mode==='closed'}},
  fetch:()=>assert.fail('No se permite transporte'),print:()=>assert.fail('No se permite impresión'),
  // Capturar el callback para intercalar el cambio de contexto, sin avanzar el reloj.
  setTimeout:fn=>deferred.push(fn)};
 c.window=c;vm.createContext(c);
 const start=source.indexOf('var PPTO_ACCIONES ='),end=source.indexOf('\n};',start);
 assert.ok(start>0&&end>start);vm.runInContext(source.slice(start,end+3),c);
 load(c,['svCapturarContextoOperacion','buscarPptoPorRef','_svTxtClave','_svClienteClaves','_svVariantesClaveCliente','_svResolverClienteRegistro','pptoAccionPermitidaParaRol','pptoEnviarCliente']);
 return {c,p,actions,notes,opened,pdf,async finish(){for(const callback of deferred.splice(0))await callback()}};
}
for(const mode of ['sin teléfono','corto','null','throw','closed','válida'])test('PP · '+mode,async()=>{
 const f=fixture(mode);
 await f.c.pptoEnviarCliente();await f.finish();
 assert.equal(f.opened.length,['sin teléfono','corto'].includes(mode)?0:1);
 assert.deepEqual(f.pdf,[f.p.fbKey],'PDF manual único de la ficha exacta');
 assert.deepEqual(f.actions,mode==='válida'?[['enviar_cliente',f.p.fbKey]]:[]);
 const msg=f.notes.join(' ');
 assert.match(msg,mode==='válida'?/complet[aá]|finaliz[aá]|termin[aá]|adjunt[aá]/i:/manual|PDF/i);
 assert.doesNotMatch(msg,/se envi[oó]|envío confirmado|enviado correctamente/i);
});
for(const mode of ['válida','null','sin teléfono'])for(const [name,change] of Object.entries({
 sesión:c=>c._svOperacionesSesionEpoch++,actor:c=>c.fbAuth.currentUser={uid:'demo'},
 base:c=>c.fbDB={},url:c=>c.fbDB.app.options.databaseURL='https://otra.invalid',
 revisión:c=>c.PERMISOS_ROLES.administrativo.indiceRevision++,rol:c=>c.currentRole='tecnico',
 presupuesto:c=>c.pptoActualId='pp-demo-b'
}))test('PP · '+mode+' · retiro antes del PDF por '+name,async()=>{
 const f=fixture(mode);await f.c.pptoEnviarCliente();
 const before=f.actions.slice();change(f.c);await f.finish();
 assert.deepEqual(f.pdf,[]);assert.deepEqual(f.actions,before);
 if(mode!=='válida')assert.deepEqual(f.actions,[]);
});
test('PP · rol sin acción no abre ni registra',async()=>{
 const f=fixture('válida');f.c.currentRole='tecnico';await f.c.pptoEnviarCliente();await f.finish();
 assert.deepEqual([f.opened,f.pdf,f.actions],[[],[],[]]);
});
