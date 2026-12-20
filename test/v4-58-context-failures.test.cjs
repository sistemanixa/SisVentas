'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {create}=require('../js/core/labor-write-recovery');
const scriptsSource=fs.readFileSync(require.resolve('../js/core/session-assets'),'utf8');
const attempt={uid:'u',id:'attempt_demo',digest:'a'.repeat(64)};
function fixture(){
 const storage=new Map(),calls=[];
 const root={currentUserUid:'u',currentRole:'admin',fbAuth:{currentUser:{uid:'u'}},
  fbDB:{app:{options:{databaseURL:'https://demo.invalid'}}},PERMISOS_ROLES:{admin:{indiceRevision:1}},
  SISVENTAS_FUNCTIONS:{cotizadorProveedor:'https://demo.invalid'},_svOperacionesSesionEpoch:1,
  sessionStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
  SVServiceAuth:{headers:async()=>({})}};
 const api=create(root),key=api.STORAGE_KEY;
 storage.set(key,JSON.stringify([attempt]));
 return {root,storage,calls,api,key};
}
const changes={
 role:r=>r.currentRole='vendedor',revision:r=>r.PERMISOS_ROLES.admin.indiceRevision++,
 base:r=>r.fbDB.app.options.databaseURL='https://other.invalid',
 session:r=>r._svOperacionesSesionEpoch++,auth:r=>r.fbAuth.currentUser={uid:'u'}
};
for(const [kind,change] of Object.entries(changes)){
 for(const stage of ['headers','response','json','cancel'])test('Descarta error anterior en '+stage+' al cambiar '+kind,async()=>{
  const {root,storage,calls,api,key}=fixture();
  const fail=async()=>{change(root);throw Error('observación anterior');};
  if(stage==='headers')root.SVServiceAuth.headers=fail;
  root.fetch=async url=>{
   calls.push(url);
   if(stage==='response')return fail();
   if(stage==='cancel')return {status:401,body:{cancel:fail}};
   return {status:200,ok:true,json:fail};
  };
  await a.rejects(api.check(),e=>e.code==='SV_LABOR_SESSION'&&!e.message.includes('anterior'));
  a.deepEqual(calls,stage==='headers'?[]:['https://demo.invalid/laboral/operacion']);
  a.equal(api.state(),null);a.deepEqual(JSON.parse(storage.get(key)),[attempt]);
 });
 test('No entrega la sonda antigua a la segunda apertura al cambiar '+kind,async()=>{
  const {root}=fixture(),scripts=[],gate=Promise.withResolvers();
  root.SVSessionRecovery={diagnoseLocalServer:async e=>{await gate.promise;e.localServerUnavailable=true;e.userMessage='anterior';}};
  vm.runInNewContext(scriptsSource,{window:root,document:{head:{appendChild:s=>scripts.push(s)},createElement:()=>({remove(){}})},setTimeout,clearTimeout});
  const assets=root.SVSessionAssets,first=assets.load('planner');scripts[0].onerror();
  change(root);const second=assets.load('planner');
  gate.resolve();
  const results=await Promise.allSettled([first,second]);
  for(const result of results){
   a.equal(result.status,'rejected');a.equal(result.reason.name,'AbortError');a.equal(result.reason.localServerUnavailable,undefined);
   a.equal(result.reason.userMessage,undefined);
  }
  a.equal(assets.lastFailure,undefined);a.equal(scripts.length,1);
 });
}
test('Con contexto vigente conserva el error propio y permite verificar de nuevo',async()=>{
 const {root,api,storage,key}=fixture(),error=Error('fallo local');root.fetch=async()=>{throw error;};
 await a.rejects(api.check(),e=>e===error);a.equal(api.state().status,'unknown');
 root.fetch=async()=>({ok:true,status:200,json:async()=>({ok:true,status:'confirmed'})});
 a.equal((await api.check()).status,'confirmed');a.equal(storage.has(key),false);
});
