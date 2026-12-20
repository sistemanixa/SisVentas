'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {createCoordinatedBackend}=require('./helpers/coordinated-backend.cjs');
const {coordinate}=require('./helpers/commercial-budget-port.cjs');
const path='sisventas/presupuestos/b';
async function setup(map){
 const old={accion:'Original'},budget={id:'PP-TEST',clienteFbKey:'c',responsableUid:'u',fecha:'2026-12-01',estado:'aprobado_int',total:100,audit:map?{primero:old}:[old]};
 const b=await createCoordinatedBackend({presupuestos:{b:budget}});
 coordinate(b);
 const page=b.page(),c=page.context;
 c.SVClientAccountHost={coordinated:()=>true,start:async()=>{},prepareWrite:async()=>{}};
 c.FB_PATHS={presupuestos:'sisventas/presupuestos'};
 c.pptoData=[{...structuredClone(budget),fbKey:'b',_svOriginalAuthor:'Demo',_svOwnerUid:'u'}];
 for(const file of ['commercial-ownership','guarded-writes'])vm.runInContext(fs.readFileSync(require.resolve('../js/core/'+file+'.js'),'utf8'),c);
 page.load(['pptoPersistirActualizar','pptoExtenderAuditoria']);
 c.pptoActualId='b'; const envio={original:structuredClone(c.pptoData[0]),vigente:()=>c.pptoActualId==='b'};
 const changes={estado:'enviado',requiereAprobacion:false,enviadoTs:1780000000000,enviadoEn:'2026-12-01',
  audit:c.pptoExtenderAuditoria(budget.audit,[{accion:'WhatsApp abierto para enviar el presupuesto'}])};
 const run=()=>c.pptoPersistirActualizar('b',changes,envio);
 const journal=new Map();
 c.sessionStorage={getItem:k=>journal.get(k)??null,setItem:(k,v)=>journal.set(k,v),removeItem:k=>journal.delete(k)};
 c.fbDB.app={options:{databaseURL:'https://fixture.invalid'}};
 c.SVLaborWriteRecovery=require('../js/core/labor-write-recovery').create(c);
 a.equal(c.SVLaborWrites.intersects(c.fbRef(c.fbDB,path)),true);
 return {b,c,run,changes,journal};
}
async function verify({b,changes,journal}){
 const saved=b.get(path);
 a.equal(saved.estado,'enviado');a.deepEqual(saved.audit,structuredClone(changes.audit));
 a.equal(Object.keys(saved.audit).length,2);a.equal(b.commits.length,1);
 a.equal(b.commands.length,1);a.equal(b.commands[0].kind,'compare');
 a.equal(b.direct.length,0);a.equal(journal.size,0);
 const fresh=await createCoordinatedBackend({presupuestos:{b:saved}});
 for(const root of ['sv_client_history/v1','sv_client_accounts/v1','sv_commercial_pages/v1']){
  const expected=fresh.get(root);
  a.ok(expected,root);
  if(root==='sv_client_history/v1'){
   // El reconstruido parte de revisión 1. Sólo el dominio afectado y el estado avanzan una vez.
   const touched=[expected.state,expected.sources.presupuestos.b.row];
   for(const scope of ['all','u_u']){
    const [id]=Object.keys(expected.accounts[scope]);
    const [site]=Object.values(expected.addresses[scope][id].presupuestos);
    touched.push(expected.coverage[scope].presupuestos,expected.accounts[scope][id].presupuestos,
     ...Object.values(expected.pages[scope][id].presupuestos),...Object.values(site));
   }
   a.equal(touched.length,10);
   for(const entry of touched){a.equal(entry.revision,1);entry.revision++;}
  }
  a.deepEqual(b.get(root),expected,root);
 }
 a.ok(b.get('sv_labor_receipts/'+b.commands[0].id));
}
for(const map of [false,true]){
 const name=map?'mapa':'lista';
 test('PP '+name+' estado y proyecciones',async()=>{
  const f=await setup(map);await f.run();await verify(f);
 });
 test('PP '+name+' deriva después de prepare',async()=>{
  const {b,c,run}=await setup(map),get=c.fbGet;
  const before=b.get('sv_client_history/v1');
  let reads=0;
  c.fbGet=async ref=>{
   const snap=await get(ref);
   if(++reads===1)b.state.sisventas.presupuestos.b.responsableRevision=2;
   return snap;
  };
  await a.rejects(run(),{code:'SV_CONFLICT'});
  a.equal(b.get(path).estado,'aprobado_int');a.equal(b.get(path).responsableRevision,2);
  a.equal(b.commits.length,0);a.equal(b.commands.length,0);a.deepEqual(b.get('sv_client_history/v1'),before);
 });
 test('PP '+name+' acuse perdido, consulta de comprobante sin repetir',{timeout:10000},async()=>{
  const f=await setup(map),{b,c,run}=f,fetch=c.fetch;
  let checks=0,done=false;
  c.fetch=async(url,o)=>{
   if(url==='https://gateway.invalid/laboral/operacion'){
    checks++;
    const actor=await b.gateway.authorize({method:'POST',url:'/laboral/operacion',headers:{authorization:o.headers.Authorization}});
    const data=await b.gateway.resolve(actor,JSON.parse(o.body));
    return {ok:true,status:200,json:async()=>data};
   }
   const response=await fetch(url,o);
   if(url.endsWith('/laboral/escritura')&&response.ok)throw Error('sin acuse');
   return response;
  };
  const pending=new Promise(resolve=>{
   c.CustomEvent=class{constructor(name,options){this.detail=options.detail;}};
   c.document.dispatchEvent=e=>{if(e.detail?.status==='unknown')resolve();};
  });
  const result=run().then(r=>{done=true;return r;});
  await Promise.race([pending,result]);
  a.equal(done,false);a.equal(b.commits.length,1);
  a.equal(c.SVLaborWriteRecovery.state()?.status,'unknown');
  // El POST salió. Cambiar de ficha no habilita un segundo intento.
  c.pptoActualId='otra';
  a.throws(()=>c.SVLaborWriteRecovery.assertAvailable(),{code:'SV_LABOR_PENDING_OPERATION'});
  a.equal((await c.SVLaborWriteRecovery.check()).status,'confirmed');
  a.equal((await result).committed,true);a.equal(checks,1);
  await verify(f);
 });
}
for(const map of [false,true])test('PP '+(map?'mapa':'lista')+' cambio después de comparar, antes del gateway',async()=>{
 const {b,run,c}=await setup(map);
 const concurrent={...b.get(path),total:901};
 const history=b.get('sv_client_history/v1');
 b.setHook(()=>{b.state.sisventas.presupuestos.b=structuredClone(concurrent);});
 await a.rejects(run(),{code:'SV_CONFLICT'});
 a.deepEqual(b.get(path),concurrent);a.equal(b.commits.length,0);
 a.equal(b.commands.length,1);a.deepEqual(b.get('sv_client_history/v1'),history);
 a.equal(c.SVLaborWriteRecovery.state(),null);
});
test('PP ficha retirada entre prepare y la transformación no genera comando',async()=>{
 const {b,c,run}=await setup(true),get=c.fbGet;
 let reads=0;
 c.fbGet=async ref=>{
  const snap=await get(ref);
  if(++reads===2)c.pptoActualId='otra';
  return snap;
 };
 await a.rejects(run(),{code:'SV_CONFLICT'});
 a.equal(reads,2);a.equal(b.commands.length,0);a.equal(b.get(path).estado,'aprobado_int');
});
test('PP dos intentos simultáneos sobre la misma ficha, un solo efecto',async()=>{
 const f=await setup(false);
 const outcomes=await Promise.allSettled([f.run(),f.run()]);
 a.equal(outcomes.filter(r=>r.status==='fulfilled').length,1);
 await verify(f);
});
test('PP permiso de sesión cambiado mientras se preparan las cabeceras',async()=>{
 const {b,c,run}=await setup(false),headers=c.SVServiceAuth.headers;
 c.SVServiceAuth.headers=async h=>{
  const value=await headers(h);c.PERMISOS_ROLES.admin.indiceRevision++;return value;
 };
 await a.rejects(run());
 a.equal(b.commands.length,0);a.equal(b.commits.length,0);
});
test('PP cambio de ficha tras validar el original no aplica efectos de UI ni toca el tercero',async t=>{
 const {b,c,journal}=await setup(true),headers=c.SVServiceAuth.headers;
 const other={...structuredClone(c.pptoData[0]),fbKey:'otra',id:'PP-OTRA'};
 c.pptoData.push(other);
 const before=structuredClone(c.pptoData),effects=[];
 Object.assign(c,{structuredClone,svValidarSalidaComercial:()=>true,
  verPpto:()=>effects.push('ver'),generarNotificaciones:()=>effects.push('avisar'),
  open:a.fail,print:a.fail,imprimirPresupuestoDesdeListado:a.fail});
 const {source}=require('./helpers/active-app').readActiveApp();
 vm.runInContext(source.match(/var PPTO_ACCIONES = \{[\s\S]*?\n\};/)[0],c);
 require('./helpers/app-functions.cjs').load(c,['buscarPptoPorRef','pptoAccionPermitidaParaRol','pptoAccion']);
 c.SVServiceAuth.headers=async h=>{
  const value=await headers(h);a.equal(b.commands.length,0);c.pptoActualId='otra';return value;
 };
 await c.pptoAccion('enviar_cliente',{vigenteEnvio:()=>c.pptoActualId==='b',trasEnvio:()=>effects.push('acuse')});
 a.equal(c.pptoActualId,'otra');a.deepEqual(c.pptoData,before);
 a.deepEqual(effects,[]);a.equal(b.get('sisventas/presupuestos/otra'),null);
 a.equal(b.commands.length,0);a.equal(b.commits.length,0);
 a.equal(b.get(path).estado,'aprobado_int');a.equal(journal.size,0);
 a.equal(c.SVLaborWriteRecovery.state(),null);
 t.diagnostic('Cambio de ficha durante cabeceras. Comandos '+b.commands.length+', commits '+b.commits.length+', estado original '+b.get(path).estado);
});
