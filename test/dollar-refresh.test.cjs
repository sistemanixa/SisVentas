const {test}=require('node:test'),assert=require('node:assert/strict'),create=require('../js/core/dollar-refresh.v1');
function store(){let value={actualizacionAuto:'hora',actualizadoApiEn:100,oficial:1,blue:2,mep:3,dolarConversion:'blue',monedaPresupuestos:'ambos',extra:'keep'},chain=Promise.resolve(),writes=0,transactions=0;
 return {get:()=>structuredClone(value),set:v=>{value=structuredClone(v)},writes:()=>writes,transactions:()=>transactions,tx:(_ref,fn)=>{const task=chain.then(()=>{transactions++;const next=fn(structuredClone(value));if(next!==undefined){value=structuredClone(next);writes++;}return {committed:next!==undefined,snapshot:{val:()=>structuredClone(value)}};});chain=task.catch(()=>{});return task;}};
}
const data=()=>['oficial','blue','bolsa'].map((casa,i)=>({casa,venta:[1500.5,1550,1530][i],moneda:'USD',fechaActualizacion:new Date(10000000+i).toISOString()}));
function fixture(db=store()){
 let now=20000000,nextId=0,calls=0,history=0,transport=async()=>({ok:true,json:async()=>data()}),timers=new Map(),listeners={},notes=[];
 const fields={};class Clock extends Date{static now(){return now;}}
 const root={Date:Clock,document:{hidden:false,visibilityState:'visible',activeElement:null,getElementById:id=>fields[id]||null,addEventListener:(e,fn)=>(listeners[e]||=[]).push(fn)},currentUserUid:'u',currentRole:'admin',fbAuth:{currentUser:{uid:'u'}},PERMISOS_ROLES:{admin:{indiceRevision:1}},tienePermiso:()=>true,fbDB:{},fbRef:(_db,p)=>{assert.equal(p,'sisventas/config/tipoCambio');return p;},SVGuardedWrites:{restTransaction:async(r,fn)=>{const result=await db.tx(r,fn);return {committed:result.committed,value:result.snapshot.val()};}},TIPO_CAMBIO_CONFIG:db.get(),AbortController,setTimeout:(fn,delay)=>{const id=++nextId;timers.set(id,{fn,at:now+delay});return id;},clearTimeout:id=>timers.delete(id),fetch:(url,opts)=>{assert.equal(url,'https://dolarapi.com/v1/dolares');calls++;return transport(opts);},notify:m=>notes.push(m),actualizarDolarDashboard(){},SisVentasDolarHistorico:{guardarPunto:async()=>{history++;}}};
 const api=create(root);return {root,api,db,timers,fields,notes,calls:()=>calls,history:()=>history,emit:e=>(listeners[e]||[]).forEach(fn=>fn()),advance:ms=>{now+=ms;},transport:fn=>transport=fn,now:()=>now};
}
test('three-hour cadence schedules once without polling and uses the saved last update',async()=>{const f=fixture();f.db.set({...f.db.get(),actualizadoApiEn:f.now()});f.root.TIPO_CAMBIO_CONFIG=f.db.get();f.api.install();assert.equal(f.api.period,10800000);assert.equal(f.timers.size,1);assert.equal([...f.timers.values()][0].at,f.now()+10800000);assert.equal(f.calls(),0);assert.equal(f.db.transactions(),0);});
test('concurrent tabs/devices share one refresh and keep preferences and history',async()=>{const db=store(),a=fixture(db),b=fixture(db);await Promise.all([a.api.refresh(),b.api.refresh()]);assert.equal(a.calls()+b.calls(),1);assert.equal(db.writes(),2);assert.equal(a.history()+b.history(),1);const cfg=db.get();assert.equal(cfg.oficial,1501);assert.equal(cfg.dolarConversion,'blue');assert.equal(cfg.monedaPresupuestos,'ambos');assert.equal(cfg.extra,'keep');assert.equal(cfg.autoActualizacion,undefined);});
test('repeated clicks share one promise; manual refresh also uses safe writer',async()=>{const f=fixture();let finish;f.transport(()=>new Promise(r=>finish=r));const p=f.api.refresh(true),q=f.api.refresh(true);assert.equal(p,q);await new Promise(setImmediate);finish({ok:true,json:async()=>data()});assert.equal(await p,true);assert.equal(f.calls(),1);assert.equal(f.db.writes(),2);});
for(const change of ['hidden','permission','impersonation','auth'])test('no API or transaction for '+change,async()=>{const f=fixture();if(change==='hidden')f.root.document.hidden=true;if(change==='permission')f.root.tienePermiso=()=>false;if(change==='impersonation')f.root._impersonacionOriginal={};if(change==='auth')f.root.fbAuth.currentUser={uid:'other'};assert.equal(await f.api.refresh(),false);assert.equal(f.calls(),0);assert.equal(f.db.transactions(),0);});
test('manual mode disables automatic requests but keeps explicit update',async()=>{const f=fixture();f.db.set({...f.db.get(),actualizacionAuto:'manual'});f.root.TIPO_CAMBIO_CONFIG=f.db.get();f.api.install();assert.equal(f.timers.size,0);assert.equal(await f.api.refresh(),false);assert.equal(f.calls(),0);assert.equal(await f.api.refresh(true),true);});
test('a manual edit during fetch wins, without losing fields or overwriting quotes',async()=>{const f=fixture();f.transport(async()=>{f.db.set({...f.db.get(),oficial:999,actualizadoManualEn:f.now(),autoActualizacion:undefined});return {ok:true,json:async()=>data()};});assert.equal(await f.api.refresh(),false);assert.equal(f.db.get().oficial,999);assert.equal(f.history(),0);});
test('revocation/session end while request is pending cannot persist quotes',async()=>{const f=fixture();f.api.install();f.transport(async()=>{f.api.stop();return {ok:true,json:async()=>data()};});assert.equal(await f.api.refresh(),false);assert.equal(f.db.get().oficial,1);assert.equal(f.history(),0);assert.equal(f.timers.size,0);});
test('failed or partial response preserves quotes, releases claim and backs off three hours',async()=>{const f=fixture();f.transport(async()=>({ok:true,json:async()=>[{casa:'oficial',venta:1500}]}));assert.equal(await f.api.refresh(),false);assert.equal(f.db.get().oficial,1);assert.equal(f.db.get().autoActualizacion,undefined);assert.equal(f.history(),0);assert.equal([...f.timers.values()][0].at,f.now()+10800000);});
test('background pause cancels local timer and return schedules the remaining time',()=>{const f=fixture();f.db.set({...f.db.get(),actualizadoApiEn:f.now()});f.root.TIPO_CAMBIO_CONFIG=f.db.get();f.api.install();f.root.document.hidden=true;f.emit('visibilitychange');assert.equal(f.timers.size,0);f.advance(10000);f.root.document.hidden=false;f.emit('visibilitychange');assert.equal(f.timers.size,1);assert.equal(f.calls(),0);});
test('manual override does not copy unsaved preferences from form fields',async()=>{const f=fixture();f.fields['cfg-tc-auto']={value:'manual'};await f.api.refresh(true);assert.equal(f.db.get().actualizacionAuto,'hora');});

test('a missing configuration backs off instead of creating a millisecond retry loop',async()=>{const f=fixture();f.db.set(null);assert.equal(await f.api.refresh(),false);assert.equal(f.calls(),0);assert.equal(f.db.writes(),0);assert.equal([...f.timers.values()][0].at,f.now()+10800000);});
test('the due three-hour timer performs one refresh and schedules the next',async()=>{const f=fixture();f.db.set({...f.db.get(),actualizadoApiEn:f.now()});f.root.TIPO_CAMBIO_CONFIG=f.db.get();f.api.install();const next=[...f.timers.values()][0];f.advance(10800000);f.timers.clear();next.fn();await new Promise(setImmediate);await new Promise(setImmediate);assert.equal(f.calls(),1);assert.equal(f.db.writes(),2);assert.equal(f.timers.size,1);assert.equal([...f.timers.values()][0].at,f.now()+10800000);});

for(const issue of ['caída','moneda','sin moneda','anterior','ausente','inválida','futura','cero'])test('V4-45 conserva el último lote y su origen ante '+issue,async()=>{
 const f=fixture();
 assert.equal(await f.api.refresh(true),true);
 const before=f.db.get();
 assert.equal(before.fechasFuente.blue,data()[1].fechaActualizacion);
 assert.equal(before.fuenteFecha,data()[0].fechaActualizacion);
 f.transport(async()=>{
  if(issue==='caída')throw Error('Proveedor no disponible');
  const rows=data();rows[0].venta=1999;
  const row=rows[1];
  if(issue==='moneda')row.moneda='EUR';
  if(issue==='sin moneda')delete row.moneda;
  if(issue==='anterior')row.fechaActualizacion=data()[0].fechaActualizacion;
  if(issue==='ausente')delete row.fechaActualizacion;
  if(issue==='inválida')row.fechaActualizacion='ayer';
  if(issue==='futura')row.fechaActualizacion=new Date(f.now()+1).toISOString();
  if(issue==='cero')row.venta=0.01;
  return {ok:true,json:async()=>rows};
 });
 assert.equal(await f.api.refresh(true),false);
 assert.deepEqual(f.db.get(),before);
 assert.deepEqual(f.root.TIPO_CAMBIO_CONFIG,before);
 assert.equal(f.history(),1);
});

test('V4-45 la configuración manual fallida no sustituye el valor confirmado en memoria',async()=>{
 const vm=require('node:vm'),{functionSource}=require('./helpers/app-functions.cjs');
 const previous={oficial:1234,fuenteFecha:'2026-11-18T16:00:00Z'};
 const ctx=vm.createContext({svVigenciaLecturaConfig:()=>()=>true,document:{getElementById:()=>null},window:{TIPO_CAMBIO_CONFIG:previous,
  fbDB:{},fbRef:()=>null,fbSet:async()=>{throw Error('sin conexión');}},
  actualizarDolarDashboard(){assert.fail('no hay confirmación');}});
 vm.runInContext(functionSource('guardarTipoCambio'),ctx);
 await assert.rejects(ctx.guardarTipoCambio(),/sin conexión/);
 assert.equal(ctx.window.TIPO_CAMBIO_CONFIG,previous);
});
