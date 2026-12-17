'use strict';
const test=require('node:test'),a=require('node:assert/strict'),{create}=require('../js/core/v4/agenda-controller');
const event={descripcion:'Visita',fecha:'2026-12-15',hora:'10:00'},slot={fecha:event.fecha,inicio:'10:00',fin:'11:00'};
function fixture(){
 const actor={name:'Operador'},s={allowed:true,live:true,key:'ot',calls:[],events:[],writes:[],guard:[],confirm:true,holiday:false};
 const row={id:'OT-1',estado:'pendiente',tecnico:'Ana',fecha:'2026-12-14',hora:'09:00',duracion:'2 horas',_svListRevision:1,materiales:[{cod:'x',entregada:2}]};
 const selected={...row,fbKey:'ot'};
 const session={capture:()=>actor,current:x=>s.live&&x===actor,canOpen:()=>true,canRead:()=>true,
  canWrite:(_,action)=>s.allowed&&(action!=='agenda.eliminar'||s.delete===true)};
 const root={fbDB:{},fbRef:(_,p)=>p,fbPush:()=>({key:'event'}),fbAuth:{currentUser:{uid:'u'}},currentUserUid:'u',currentRole:'admin',currentUser:'Operador',
  crypto:{randomUUID:()=>'event_id_1234'},PERMISOS_ROLES:{admin:{indiceRevision:1}},document:{addEventListener(){}},tienePermiso:()=>true,permisoModulo:()=>true,
  fbCargarAgenda:()=>s.calls.push('start'),agGetTodosEventos:()=>s.events,agIrHoy:()=>s.calls.push('today'),
  svConfirm:async()=>{s.calls.push('confirm');return s.confirm;},otEstaCerrada:r=>r.estado==='completada',
  svConsultarDisponibilidadVacaciones:async()=>{s.hook?.();},periodoVacacionesPara:()=>s.holiday,
  SVGuardedWrites:{createRecord:async(p,d,allowed)=>{s.guard.push(p);a.equal(allowed(null),true);s.onGuard?.();
    if(!allowed(null))throw Error('SV_DENIED');if(s.lost)throw Error('SV_SAVE_PENDING');return {committed:true};},
   removeRecord:async(p,d,allowed)=>{a.equal(allowed(d),true);s.guard.push(p);return {committed:true};}}};
 const fields=require('../js/modules/ot-fields-direct').create(root,require('../js/core/ot-fields-model'));
 fields.install({ref:(_,p='')=>p,get:async p=>({val:()=>p==='sisventas/ordenes_trabajo/ot'?structuredClone(row):null}),
  update:async(_,patch)=>{if(s.onUpdate)await s.onUpdate();s.writes.push(patch);},serverTimestamp:()=>123});
 root.SVOTFields=fields;
 const api=create({root,session,view:{current:()=>s.live,selected:()=>s.key},now:()=>100});
 return {api,s,selected,row,root};
}
test('montaje no abre otro feed y delega la agenda combinada',()=>{
 const {api,s}=fixture();a.deepEqual(s.calls,[]);api.handlers['agenda.consultar']();api.navigate('agIrHoy');a.equal(api.events(),s.events);
 a.deepEqual(s.calls,['start','today']);a.throws(()=>api.navigate('agEliminarEvento'));api.dispose();a.throws(()=>api.refresh());
});
test('alta con una sola clave y una confirmación para el doble gesto',async()=>{
 const {api,s}=fixture(),handle=api.handlers['agenda.guardar'](event);
 const p=handle.commit();a.equal(handle.commit(),p);a.equal((await p).confirmed,true);await handle.commit();a.deepEqual(s.guard,['sisventas/agenda/event']);
});
test('sin acuse no vuelve a enviar el mismo intento',async()=>{
 const {api,s}=fixture();s.lost=true;const h=api.prepare(event);
 await a.rejects(h.commit(),/PENDING/);await a.rejects(h.commit(),/PENDING/);a.equal(s.guard.length,1);
});
test('revalida permiso dentro del guard',async()=>{
 const {api,s}=fixture();s.onGuard=()=>s.allowed=false;await a.rejects(api.prepare(event).commit(),/DENIED/);
});
test('no infiere permiso de eliminación, rechaza vínculos, permite sólo evento independiente autorizado',async()=>{
 const {api,s}=fixture(),item={...event,fbKey:'event',tipo:'interno'};
 await a.rejects(api.remove(item),/DENIED/);s.delete=true;
 await a.rejects(api.remove({...item,ventaId:'v'}),/SOURCE/);
 await a.rejects(api.remove({...item,fbKey:'../x'}),/SOURCE/);
 s.confirm=false;a.equal((await api.remove(item)).cancelled,true);a.deepEqual(s.guard,[]);
 s.confirm=true;a.equal((await api.remove(item)).confirmed,true);a.deepEqual(s.guard,['sisventas/agenda/event']);
});
test('reprogramación con SVOTFields y modelo reales sólo cambia el horario y derivados',async()=>{
 const {api,s,selected}=fixture();s.events=[{fbKey:'ot',ref:selected,...event}];
 const [saved]=await Promise.all([api.reschedule(selected,slot),api.reschedule(selected,slot)]);
 a.equal(saved.hora,'10:00');a.equal(s.writes.length,1);a.deepEqual(s.calls,[]);
 a.ok(Object.keys(s.writes[0]).some(k=>k.startsWith('sv_ot_fields_audit/')));
 a.ok(!Object.keys(s.writes[0]).some(k=>/materiales|pagos|inventario_operativo|sisventas\/agenda/.test(k)));
});
test('un evento interno con igual clave también puede solaparse',async()=>{
 const {api,s,selected}=fixture();s.events=[{fbKey:'ot',...event,horaFin:'10:30'}];s.confirm=false;
 a.equal((await api.reschedule(selected,slot)).cancelled,true);a.deepEqual(s.writes,[]);
});
for(const reason of ['closed','archived','moved','holiday','db','selection','role','offline','date']){
 test('sin escritura ante '+reason,async()=>{
  const {api,s,selected,row,root}=fixture();
  if(reason==='closed')row.estado='completada';
  if(reason==='archived')row.eliminado=true;
  if(reason==='moved')row.hora='09:45';
  if(reason==='holiday')s.holiday=true;
  if(reason==='db')s.hook=()=>root.fbDB={};
  if(reason==='selection')s.hook=()=>s.key='another';
  if(reason==='role')s.hook=()=>s.allowed=false;
  if(reason==='offline')root.navigator={onLine:false};
  await a.rejects(api.reschedule(selected,reason==='date'?{...slot,fecha:'2026-02-30'}:slot));a.deepEqual(s.writes,[]);
 });
}
test('cruce sin permisos implícitos ni duplicados',()=>{
 const {cross}=require('../scripts/v4-screen-cross.cjs');
 const d={schema:1,kind:'v4-static-screen-evidence',pages:[{id:'agenda',permissionModule:'agenda'},{id:'stockoficina',permissionModule:'productos'}],
 handlers:[{page:'agenda',name:'agGuardarEvento'}],secondary:[]};
 const a1=cross(d);a.deepEqual(a1.unmatched,['stockoficina']);a.deepEqual(a1.rows[0].direct,['agenda.guardar']);
 d.pages.push(d.pages[0]);a.throws(()=>cross(d),/duplicada/);
});
function hostFixture(){
 const {root,s}=fixture(),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
 const app={options:{databaseURL:'https://fixture.invalid'}},doc=new EventTarget(),fields={};
 for(const [name,value] of Object.entries({desc:'Visita',fecha:event.fecha,hora:event.hora,notas:'',empleado:''}))fields['ag-ev-'+name]={value};
 fields['ag-modal-nuevo']={style:{display:'flex'}};doc.getElementById=id=>fields[id];
 root.fbDB.app=app;root.fbAuth.app=app;
 const previous=()=>{throw Error('legacy');};
 Object.assign(root,{fbApp:app,document:doc,isAuthenticated:true,svCapturarContextoOperacion:()=>()=>true,
  SISVENTAS_PERMISOS_ACCION:{'agenda.crear':{modulo:'agenda'},'agenda.reprogramar':{modulo:'agenda'}},
  svPuedeLeerDominio:()=>true,agAbrirNuevoEvento:()=>{},agGuardarEvento:previous,agGuardarReprogramacion:previous,
  agEliminarEvento:previous,notify:t=>s.calls.push(t),_hide:()=>s.calls.push('hide'),AG_DATA:[],
  fbGet:async()=>({val:()=>null}),fbRunTransaction:async(path,fn)=>{
   s.onGuard?.();const data=fn(null);if(data===undefined)return {committed:false};
   s.writes.push({path,data});if(s.lost)throw Error('interrumpido');return {committed:true};
  }});
 const context=vm.createContext({window:root,globalThis:root,AbortController,structuredClone,URL,TextEncoder,TextDecoder,setTimeout,clearTimeout});
 for(const file of ['core/v4/operation-registry','modules/agenda-time-layout.v1','core/v4/session','core/guarded-writes','core/v4/agenda-controller'])
  vm.runInContext(fs.readFileSync(path.resolve(__dirname,'../js',file+'.js'),'utf8'),context);
 return {root,s,fields,previous,load:f=>vm.runInContext(fs.readFileSync(path.resolve(__dirname,"../js/core",f+".js"),"utf8"),context),install:()=>root.SVAgendaControllerV4.install(root)};
}
test('montaje explícito UMD con sesión y Guard reales, doble gesto, retiro sin segundo escritor',async()=>{
 const {root,s,previous,install}=hostFixture();a.equal(root.agGuardarEvento,previous);
 const h=install();a.equal(h,install());const p=root.agGuardarEvento();a.equal(p,root.agGuardarEvento());
 a.equal(await p,true);a.equal(s.writes.length,1);a.equal(s.writes[0].path,'sisventas/agenda/event');
 a.equal(s.writes[0].data.descripcion,'Visita');a.equal(h.pending(),null);
 root.document.dispatchEvent(new Event('sisventas:session-ended'));a.equal(root.agGuardarEvento,previous);
});
test('sin permiso de eliminación registrado, no reutiliza crear',async()=>{
 const {root,s,install}=hostFixture();const original=async key=>key==='event';root.agEliminarEvento=original;install();a.equal(root.agEliminarEvento,original);root.AG_DATA=[{...event,tipo:'interno',fbKey:'event'}];
 a.equal(await root.agEliminarEvento('event'),true);a.deepEqual(s.writes,[]);
});
test('acuse perdido conserva clave sin reenvío ni cierre falso',async()=>{
 const {root,s,install}=hostFixture();s.lost=true;const h=install();
 a.equal(await root.agGuardarEvento(),false);a.equal(await root.agGuardarEvento(),false);
 a.equal(h.pending(),'event');a.equal(s.writes.length,1);a.ok(!s.calls.includes('hide'));
});
test('permiso retirado antes de la transacción impide el alta efectiva',async()=>{
 const {root,s,install}=hostFixture();install();s.onGuard=()=>root.PERMISOS_ROLES.admin.indiceRevision++;
 a.equal(await root.agGuardarEvento(),false);a.deepEqual(s.writes,[]);
});
test('sin motor común no se altera ningún handler',()=>{
 const {root,install,previous}=hostFixture();delete root.SVGuardedWrites;
 a.throws(install,/AGENDA_HOST/);a.equal(root.agGuardarEvento,previous);
});
test('un formulario cambiado durante la lectura no guarda el borrador anterior',async()=>{
 const {root,s,fields,install}=hostFixture();install();s.onGuard=()=>fields['ag-ev-desc'].value='Otra visita';
 a.equal(await root.agGuardarEvento(),false);a.deepEqual(s.writes,[]);
});
test('la verificación puntual exige el mismo contenido y nunca reenvía',async()=>{
 const {root,s}=hostFixture();s.lost=true;let candidate;
 const host=root.SVAgendaControllerV4.install(root,{readConfirmed:async path=>{
  a.equal(path,s.writes[0].path);return candidate;
 }});
 await root.agGuardarEvento();candidate={...s.writes[0].data,descripcion:'Otra'};
 await a.rejects(host.resolve(),/PENDING/);a.equal(host.pending(),'event');
 candidate=s.writes[0].data;a.equal(await host.resolve(),true);a.equal(host.pending(),null);a.equal(s.writes.length,1);
});
function browser(store=new Map(),options={}){
 const f=hostFixture(),{root,s,load}=f;
 root.isAuthenticated=false;
 root.crypto=globalThis.crypto;
 root.fbAuth.currentUser.getIdTokenResult=async()=>({token:'fixture',claims:{}});
 root.fbApp.options.databaseURL=options.db||'https://fixture.invalid';
 root.currentUserUid=root.fbAuth.currentUser.uid=options.uid||'u';
 root.sessionStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>{if(options.full)throw Error('quota');store.set(k,v);},removeItem:k=>store.delete(k)};
 const reads=[];
 root.fetch=async(url,init)=>{
  reads.push(new URL(url).pathname);a.equal(init.method,'GET');a.equal(init.cache,'no-store');
  if(options.hook)options.hook(root);
  return new Response(JSON.stringify(options.row??null),{status:options.status||200});
 };
 for(const file of ['stock-model-digest','ot-firebase-read.v1','v4/agenda-bootstrap'])load(file);
 const api=root.SVAgendaBootstrapV4.bind(root);root.isAuthenticated=true;
 return {...f,store,reads,api};
}
async function lost(){
 const f=browser();a.equal(await f.api.start(),true);f.s.lost=true;
 f.s.onGuard=()=>a.equal(f.store.size,1);
 a.equal(await f.root.agGuardarEvento(),false);a.equal(f.s.writes.length,1);a.equal(f.api.pending(),'event');
 const row=f.s.writes[0].data;
 a.deepEqual(Object.keys(JSON.parse([...f.store.values()][0])).sort(),['hash','key','v']);
 f.api.dispose();return {store:f.store,row};
}
test('sesión lista instala una vez, retiro conserva handlers originales',async()=>{
 const f=browser();a.equal(f.root.agGuardarEvento,f.previous);
 f.root.document.dispatchEvent(new Event('sisventas:session-ready'));await new Promise(setImmediate);
 a.notEqual(f.root.agGuardarEvento,f.previous);a.equal(await f.root.agGuardarEvento(),true);
 a.equal(f.store.size,0);a.deepEqual(f.reads,[]);
 f.root.document.dispatchEvent(new Event('sisventas:session-ended'));a.equal(f.root.agGuardarEvento,f.previous);
});
test('recarga completa tras acuse perdido verifica la misma clave por GET y no reenvía',async()=>{
 const {store,row}=await lost(),g=browser(store,{row});
 a.equal(await g.api.start(),true);a.equal(g.api.pending(),null);a.equal(store.size,0);
 a.deepEqual(g.reads,['/sisventas/agenda/event.json']);a.equal(g.s.writes.length,0);
});
for(const reason of ['absent','changed','denied','retired']){
 test('respuesta '+reason+' mantiene intención y no reenvía',async()=>{
  const {store,row}=await lost();
  const g=browser(store,{row:reason==='absent'?null:reason==='changed'?{...row,notas:'otro'}:row,status:reason==='denied'?403:200,
   hook:reason==='retired'?r=>r.document.dispatchEvent(new Event('sisventas:session-ended')):null});
  await g.api.start();a.equal(store.size,1);a.equal(g.s.writes.length,0);
  if(reason!=='retired'){a.equal(await g.root.agGuardarEvento(),false);a.equal(g.s.writes.length,0);}
 });
}
test('aislamiento entre UID y base sin lectura cruzada',async()=>{
 const {store,row}=await lost();
 for(const o of [{uid:'another'},{db:'https://other.invalid'}]){
  const g=browser(store,{...o,row});await g.api.start();a.deepEqual(g.reads,[]);a.equal(g.api.pending(),null);
 }
 a.equal(store.size,1);
});
test('cuota o intención corrupta bloquean antes del envío',async()=>{
 const f=browser(new Map(),{full:true});await f.api.start();a.equal(await f.root.agGuardarEvento(),false);a.equal(f.s.writes.length,0);
 const {store}=await lost();store.set([...store.keys()][0],'{');const g=browser(store);await g.api.start();
 a.equal(await g.root.agGuardarEvento(),false);a.equal(g.s.writes.length,0);a.deepEqual(g.reads,[]);
});
test('el borrado anterior de la aplicación activa conserva confirmación y resultado Firebase',async()=>{
 const {functionSource}=require('./helpers/app-functions.cjs'),vm=require('node:vm');
 const f=browser(),paths=[];
 f.root.AG_DATA=[{fbKey:'event',tipo:'interno'}];
 f.root.fbRunTransaction=async(path,fn,options)=>{
  a.equal(fn({tipo:'interno'}),null);a.equal(options.applyLocally,false);paths.push(path);return {committed:true};
 };
 f.root.agEliminarEvento=vm.runInNewContext('('+functionSource('agEliminarEvento')+')',
  {window:f.root,svConfirm:f.root.svConfirm,notify:f.root.notify,_hide:f.root._hide});
 const previous=f.root.agEliminarEvento;
 await f.api.start();a.equal(f.root.agEliminarEvento,previous);
 f.s.confirm=false;await f.root.agEliminarEvento('event');a.equal(paths.length,0);
 f.s.confirm=true;await f.root.agEliminarEvento('event');await new Promise(setImmediate);
 a.deepEqual(paths,['sisventas/agenda/event']);a.ok(f.s.calls.includes('Evento eliminado'));
});
test('lector Agenda y lector OT mantienen alcances separados',async()=>{
 const {root,reads}=browser(),params={databaseURL:root.fbApp.options.databaseURL,
  capture:()=>({uid:'u',user:root.fbAuth.currentUser}),current:()=>true,fetch:root.fetch};
 const factory=root.SVOTFirebaseRead;
 for(const [reader,path] of [[factory.createAgenda(params),'sisventas/ordenes_trabajo/ot'],
  [factory.create(params),'sisventas/agenda/event'],[factory.createAgenda(params),'sisventas/agenda/a/b']]){
  await reader.refreshAccess();await a.rejects(reader.readFresh(path),e=>e.code==='SV_OT_READ_PATH');
 }
 a.deepEqual(reads,[]);
});
test('Agenda conserva otro intento con la misma clave y distinta huella durante la lectura',async()=>{
 const {store,row}=await lost(),slot=[...store.keys()][0];
 const changed=JSON.stringify({...JSON.parse(store.get(slot)),hash:'f'.repeat(64)});
 const g=browser(store,{row,hook:()=>store.set(slot,changed)});
 await g.api.start();
 a.equal(store.get(slot),changed);a.equal(g.api.pending(),'event');a.equal(g.s.writes.length,0);
});
test('Agenda descarta una lectura de una sesión ya retirada aunque el UID se conserve',async()=>{
 const {store,row}=await lost(),before=[...store];
 const g=browser(store,{row,hook:()=>g.api.dispose()});
 await g.api.start();
 a.deepEqual([...store],before);a.equal(g.s.writes.length,0);
});

test('Agenda: salir y volver con acuse perdido y permiso revocado mantiene el pendiente sin reenviar',async()=>{
 const {store,row}=await lost(),g=browser(store,{row,hook:r=>r.document.dispatchEvent(new Event('sisventas:permissions-changed'))});
 await g.api.start();
 a.equal(store.size,1);a.equal(g.s.writes.length,0);g.api.dispose();
 const h=browser(store,{row});await h.api.start();
 a.equal(h.api.pending(),null);a.equal(store.size,0);a.equal(h.s.writes.length,0);
 a.deepEqual(h.reads,['/sisventas/agenda/event.json']);h.api.dispose();
});

test('V4-36 un homónimo con otra clave no hereda la disponibilidad del técnico anterior',async()=>{
 const {api,s,selected,row}=fixture();
 selected.tecnicoFbKey='uno';row.tecnicoFbKey='dos';
 await a.rejects(api.reschedule(selected,slot),/AGENDA_CHANGED/);
 a.deepEqual(s.writes,[]);
});
test('V4-36 la licencia se consulta por la clave del técnico de la OT',async()=>{
 const {api,s,selected,row,root}=fixture();
 selected.tecnicoFbKey=row.tecnicoFbKey='dos';
 root.periodoVacacionesPara=(name,date,key)=>key==='dos'&&date===slot.fecha;
 await a.rejects(api.reschedule(selected,slot),/AGENDA_VACATION/);
 a.deepEqual(s.writes,[]);
});
for(const conflict of ['nuevo','reemplazado','tecnico'])test('V4-36 revalida el cruce tras verificar licencia: '+conflict,async()=>{
 const {api,s,selected}=fixture();
 const existing={...event,fbKey:'otra',horaFin:'10:30',tecnico:'Ana'};
 if(conflict!=='nuevo')s.events=[existing];
 s.hook=()=>{s.events=[{...existing,fbKey:conflict==='tecnico'?'otra':'nueva',tecnico:'Sol'}];};
 await a.rejects(api.reschedule(selected,slot),/AGENDA_CHANGED/);
 a.deepEqual(s.writes,[]);
});
test('V4-36 no reutiliza la confirmación al reintentar si cambió el técnico remoto',async()=>{
 const {api,s,selected,row}=fixture();
 row.tecnicoFbKey=selected.tecnicoFbKey='primero';
 let attempts=0;
 s.onUpdate=()=>{if(++attempts===1){row.tecnicoFbKey='otro';row._svListRevision++;throw Error('conflicto de revisión');}};
 await a.rejects(api.reschedule(selected,slot),/AGENDA_CHANGED/);
 a.equal(attempts,1);a.deepEqual(s.writes,[]);
});
test('V4-36 cruce confirmado sin cambios permite una única escritura',async()=>{
 const {api,s,selected}=fixture();
 s.events=[{...event,fbKey:'otra',horaFin:'10:30'}];
 await api.reschedule(selected,slot);
 a.deepEqual(s.calls,['confirm']);a.equal(s.writes.length,1);
});

for(const scenario of ['válida','homónimo','cambio de ficha','cambio de hora','reemplazo del formulario']){
 test('V4-36 apertura real y confirmación en el controlador instalado: '+scenario,async()=>{
  const {root,s,fields,install}=hostFixture();
  const vm=require('node:vm'),{functionSource}=require('./helpers/app-functions.cjs');
  const row=await root.SVOTFields.load({fbKey:'ot'});
  root.otData=[row];root.escapeHTML=String;root.window=root;
  fields['ag-panel-contenido']={insertAdjacentHTML(){
   fields['ag-reprogramar-form']={remove(){}};
   for(const [name,value]of Object.entries(slot))fields['ag-r-'+name]={value};
  }};
  vm.runInNewContext(functionSource('agReprogramar'),root);
  install();root.agReprogramar('ot');
  if(scenario==='homónimo')row.tecnicoFbKey='otra-persona';
  s.hook=()=>{
   if(scenario==='cambio de ficha')root.otData=[{...row,tecnico:'Sol'}];
   if(scenario==='cambio de hora')fields['ag-r-inicio'].value='11:30';
   if(scenario==='reemplazo del formulario')root.agReprogramar('ot');
  };
  const ok=scenario==='válida';
  a.equal(await root.agGuardarReprogramacion(),ok);
  a.equal(s.writes.length,ok?1:0);
  a.equal(s.calls.includes('hide'),ok);
 });
}

test('V4-36 los cambios de programación no absorben una confirmación de otro horario en cola',async()=>{
 const {root,s}=fixture();
 const fields=root.SVOTFields;
 await fields.load({fbKey:'ot'});
 const proposal={fecha:slot.fecha,hora:slot.inicio,horaFin:slot.fin,duracion:''};
 let checks=0;
 const pending=fields.save('ot','programacion',proposal,()=>checks++);
 await a.rejects(fields.save('ot','programacion',{...proposal,horaFin:'12:00'}),/pendiente de confirmación/);
 const saved=await pending;
 a.equal(saved.horaFin,'11:00');a.equal(checks,1);a.equal(s.writes.length,1);
});
test('V4-36 una actualización ajena al horario conserva el reintento autorizado',async()=>{
 const {api,s,selected,row}=fixture();
 let attempts=0;
 s.onUpdate=()=>{if(++attempts===1){row.obs='Conservar';row._svListRevision++;throw Error('revisión nueva');}};
 const saved=await api.reschedule(selected,slot);
 a.equal(saved.obs,'Conservar');a.equal(attempts,2);a.equal(s.writes.length,1);
});

for(const match of [true,false])test('V4-35 recarga antes del acuse, evidencia '+(match?'exacta':'divergente'),async()=>{
 const f=browser();
 let release,committed;
 const gate=new Promise(done=>{release=done;}),written=new Promise(done=>{committed=done;});
 const transaction=f.root.fbRunTransaction;
 f.root.fbRunTransaction=async(...args)=>{
  const result=await transaction(...args);
  committed(result);
  await gate;
  return result;
 };
 a.equal(await f.api.start(),true);
 const first=f.root.agGuardarEvento();
 a.equal((await written).committed,true);
 a.equal(f.store.size,1);
 const original=[...f.store],row=f.s.writes[0].data;
 f.api.dispose();
 const g=browser(f.store,{row:match?row:{...row,notas:'otro'}});
 try{
  await g.api.start();
  a.deepEqual(g.reads,['/sisventas/agenda/event.json']);
  a.deepEqual([...f.store],match?[]:original);
  if(!match)a.equal(await g.root.agGuardarEvento(),false);
 }finally{release();await first;}
 a.equal(f.s.writes.length,1);
 a.equal(g.s.writes.length,0);
 a.deepEqual([...f.store],match?[]:original);
 g.api.dispose();
 if(!match){
  const h=browser(f.store,{row});
  await h.api.start();
  a.equal(h.store.size,0);
  a.equal(h.s.writes.length,0);
  a.deepEqual(h.reads,['/sisventas/agenda/event.json']);
  h.api.dispose();
 }
});
