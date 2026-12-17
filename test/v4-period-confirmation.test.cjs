'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {create}=require('./helpers/arca-period-fixture.cjs');
function setup(kind,extra={}){
 const f=create(),c=f.ctx,month='2026-11',notes=[];
 const app={options:{databaseURL:'https://demo.invalid'}};
 c.fbApp=c.fbAuth.app=c.fbDB.app=app;
 c.SVV4Session=require('../js/core/v4/session');
 c.document.removeEventListener=()=>{};
 require('./helpers/app-functions.cjs').load(c,['svCapturarContextoOperacion']);
 require('node:vm').runInContext(require('node:fs').readFileSync('js/modules/action-permissions.js','utf8'),c);
 const s={allowed:true,prompts:0,writes:0,attempts:0,notes,c,run:()=>c[kind+'EliminarPeriodo'](month)};
 Object.assign(c,{structuredClone,SVGuardedWrites:require('../js/core/guarded-writes'),
  tienePermiso:p=>s.allowed&&p===(kind==='cf'?'creditofiscal':'facturas')+'.eliminarPeriodo',
  svConfirm:async()=>{s.prompts++;return true;},notify:text=>notes.push(text),fbRemove:a.fail,
  fbRef:(db,p)=>{a.equal(db,c.fbDB);return p;},
  fbRunTransaction:async(path,update,opts)=>{
   s.attempts++;a.equal(opts.applyLocally,false);
   a.equal(path,'sisventas/'+(kind==='cf'?'comprobantesCompra':'comprobantesVenta'));
   const trial=update(structuredClone(s.data));a.ok(trial);
   s.race?.(s.data);
   const accepted=update(structuredClone(s.data));
   if(accepted===undefined)return {committed:false};
   s.data=accepted;s.writes++;return {committed:true};
  }});
 c.cfCargar();c.fvCargar();
 f.emit(kind,[{fecha:'2026-11-10',...extra},{fecha:'2026-11-11'},{fecha:'2026-10-10'}]);
 s.data=Object.fromEntries(c[kind.toUpperCase()+'_DATA'].map(({fbKey,...row})=>[fbKey,structuredClone(row)]));
 return s;
}
for(const k of ['cf','fv']){
 test(k+' un solo envío y se preserva el otro mes incluso si cambia',async()=>{
  const f=setup(k);f.race=d=>{d.f2.total=150.35;};
  const first=f.run();a.equal(f.run(),first);a.equal(await first,true);
  a.equal(f.prompts,1);a.equal(f.writes,1);a.deepEqual(Object.keys(f.data),['f2']);a.equal(f.data.f2.total,150.35);
 });
 for(const prop of ['ventaFbKey','ventaConciliadaFbKey','archivoUrl','comprobante'])test(k+' conserva el mes con '+prop,async()=>{
  const f=setup(k,{[prop]:'vinculo'});a.equal(await f.run(),false);a.equal(f.attempts,0);a.equal(f.prompts,0);
 });
 for(const race of [d=>{d.f0.total=999;},d=>{d.f0.ventaFbKey='link';},d=>{d.f3={...d.f1};}].entries()){
  test(k+' cambio concurrente '+race[0]+' no borra el resto',async()=>{
   const f=setup(k);f.race=race[1];a.equal(await f.run(),false);a.equal(f.attempts,1);a.equal(f.writes,0);a.ok(f.data.f1);a.match(f.notes.at(-1),/cambió/);
  });
 }
 test(k+' retiro de permiso mientras se confirma',async()=>{
  const f=setup(k);f.c.svConfirm=async()=>{f.allowed=false;return true;};a.equal(await f.run(),false);a.equal(f.attempts,0);
 });
}
for(const kind of ['cf','fv']){
 for(const change of ['sesión','fecha','permisos'])test(kind+' invalida confirmación tras cambiar '+change,async()=>{
  const f=setup(kind),c=f.c;
  c.svConfirm=async()=>{
   f.prompts++;
   if(change==='sesión')c.fbAuth.currentUser={uid:c.currentUserUid};
   if(change==='fecha')c.factSelPeriodo('2026-10');
   if(change==='permisos')c.PERMISOS_ROLES.admin.indiceRevision++;
   return true;
  };
  a.equal(await f.run(),false);a.equal(f.prompts,1);a.equal(f.attempts,0);
 });
 test(kind+' sin respuesta no anuncia éxito ni reintenta por sí solo',async()=>{
  const f=setup(kind);let writes=0;
  f.c.fbRunTransaction=async()=>{writes++;throw Error('network');};
  a.equal(await f.run(),false);a.equal(writes,1);a.match(f.notes.at(-1),/No se pudo confirmar/);
 });
}
