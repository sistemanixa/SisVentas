'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const {load}=require('./helpers/app-functions.cjs');
const {index}=require('./helpers/active-app.js').readActiveApp();
const click=index.match(/onclick="(agAbrirNuevoEvento\(\))"[^>]*>[^\n]*Nuevo evento/)[1];
async function login(early=false){
 const store=new Map(),writes=[],notices=[],reads=[],doc=new EventTarget(),page={id:'page-agenda'};
 const fields={},modal={style:{display:'none'}};
 a.match(index,/id="ag-modal-nuevo" style="display:none/);
 for(const [,id] of index.matchAll(/id="(ag-ev-[a-z]+)"/g))fields[id]={value:''};
 fields['ag-modal-nuevo']=modal;
 const select=fields['ag-ev-empleado'];
 Object.assign(select,{options:[{value:''}],appendChild(node){this.options.push(node);}});
 Object.assign(doc,{getElementById:id=>fields[id]||null,createElement:()=>({}),querySelector:()=>page,querySelectorAll:()=>[]});
 const app={options:{databaseURL:'https://agenda.invalid'}},user={uid:'demo',getIdTokenResult:async()=>({token:'local',claims:{}})};
 const noop=()=>{},legacy=()=>{throw Error('No se debe invocar el escritor anterior');};
 const root=vm.createContext({document:doc,AbortController,CustomEvent,URL,TextEncoder,TextDecoder,structuredClone,crypto:globalThis.crypto,
  setTimeout:noop,clearTimeout,location:{hash:'#/agenda'},navigator:{onLine:true},
  currentRole:'admin',currentUser:'Admin prueba',currentUserUid:user.uid,isAuthenticated:false,
  PERMISOS_DEFAULT:{admin:{bloqueados:[]}},PERMISOS_ROLES:{admin:{bloqueados:[],indiceRevision:1}},DASH_WIDGETS_CONFIG:{},
  fbApp:app,fbAuth:{app,currentUser:user},fbDB:{app},fbRef:(_,key)=>key,fbPush:()=>({key:'nuevo'}),
  fbGet:async key=>({val:()=>key==='sisventas/config/dashWidgets'?{chat:{admin:true}}:null}),
  fbRunTransaction:async(key,fn,options)=>{
   const data=fn(null);if(!data)return {committed:false};
   writes.push({key,data,local:options.applyLocally});if(root.lost)throw Error('sin respuesta');return {committed:true};
  },
  fetch:async url=>{reads.push(new URL(url).pathname);return new Response('null');},
  sessionStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},
  AG_CURSOR:new Date(2026,11,19,12),empData:{a:{nombre:'Ana'},b:{nombre:'Sol',activo:false}},
  _hide:id=>{fields[id].style.display='none';},notify:t=>notices.push(t),
  agGuardarEvento:legacy,agGuardarReprogramacion:legacy,agEliminarEvento:legacy,agGetTodosEventos:noop,
  SVOTFields:{current:noop,load:noop,save:noop},svConsultarDisponibilidadVacaciones:noop,periodoVacacionesPara:noop,
  svConfirm:noop,otEstaCerrada:noop,fbCargarAgenda:noop,renderCfgDashWidgets:noop,aplicarVisibilidadBotonesFlotantes:noop});
 root.window=root;
 function script(name){vm.runInContext(fs.readFileSync(path.join(__dirname,'../js',name+'.js'),'utf8'),root,{filename:name});}
 for(const name of ['core/access-control','core/domain-read-policy','core/v4/operation-registry','modules/agenda-time-layout.v1',
  'core/v4/session','core/guarded-writes','core/stock-model-digest','core/ot-firebase-read.v1'])script(name);
 // No se ejecutan los temporizadores de pantallas ajenas al ensayo.
 script('modules/action-permissions');
 root.setTimeout=setTimeout;
 load(root,['svCapturarContextoOperacion','rolActualNormalizado','esAdmin','permisoModulo','svPuedeLeerDominio',
  'agAbrirNuevoEvento','cargarDashWidgets','applyDashWidgets']);
 if(early){
  root.SisVentas.carga={iniciar:()=>()=>{}};root.queueMicrotask=queueMicrotask;
  script('core/action-feedback');
 }
 script('core/v4/agenda-controller');script('core/v4/agenda-bootstrap');
 root.isAuthenticated=true;doc.dispatchEvent(new Event('sisventas:session-ready'));await new Promise(setImmediate);
 a.notEqual(root.agGuardarEvento,legacy);
 const widgets=async()=>{root.cargarDashWidgets();await new Promise(setImmediate);a.equal(root.DASH_WIDGETS_CONFIG.chat.admin,true);};
 return {root,store,writes,notices,reads,modal,fields,select,widgets,open:()=>vm.runInContext(click,root)};
}
test('Agenda Admin tras cargar widgets abre desde el botón y guarda una sola vez',async()=>{
 const f=await login(),{root,modal,fields,select}=f;
 const old=root.agAbrirNuevoEvento;
 await f.widgets();
 await f.open();
 a.equal(modal.style.display,'flex');
 a.equal(fields['ag-ev-fecha'].value,'2026-12-19');a.equal(fields['ag-ev-hora'].value,'09:00');
 a.deepEqual(select.options.map(x=>x.value),['','Ana']);
 fields['ag-ev-desc'].value='Visita';
 old();a.equal(fields['ag-ev-desc'].value,'Visita');
 const p=root.agGuardarEvento();a.equal(root.agGuardarEvento(),p);a.equal(await p,true);
 a.equal(f.writes.length,1);a.equal(f.writes[0].key,'sisventas/agenda/nuevo');a.equal(f.writes[0].local,false);
 a.equal(f.writes[0].data.descripcion,'Visita');a.equal(f.store.size,0);
 a.equal(modal.style.display,'none');a.deepEqual(f.reads,[]);
 await f.open();a.equal(modal.style.display,'flex');a.equal(select.options.length,2);
});
test('Agenda no descarta un alta incierta ni reenvía tras cambiar los widgets',async()=>{
 const f=await login();await f.open();a.equal(f.modal.style.display,'flex');
 f.root.lost=true;f.fields['ag-ev-desc'].value='Verificar';a.equal(await f.root.agGuardarEvento(),false);
 const old=[...f.store];a.equal(old.length,1);
 f.modal.style.display='none';await f.widgets();await f.open();await new Promise(setImmediate);
 a.equal(f.modal.style.display,'none');a.deepEqual([...f.store],old);a.equal(f.writes.length,1);
 a.deepEqual(f.reads,['/sisventas/agenda/nuevo.json']);
});
test('Agenda no cambia de escritor si falta una dependencia al renovar',async()=>{
 const f=await login(),{root}=f,guard=root.SVGuardedWrites,save=root.agGuardarEvento;
 await f.widgets();root.SVGuardedWrites=undefined;
 a.equal(vm.runInContext('window.SVGuardedWrites',root),undefined);
 await f.open();a.equal(f.modal.style.display,'none');a.equal(root.agGuardarEvento,save);
 a.match(f.notices.at(-1),/No se pudo abrir/);
 root.SVGuardedWrites=guard;await f.open();a.equal(f.modal.style.display,'flex');
 f.fields['ag-ev-desc'].value='Borrador';a.equal(await save(),false);
 a.deepEqual(f.writes,[]);a.deepEqual(f.reads,[]);
});
test('Una sola sesión puede renovar dos veces sin reactivar manejadores retirados',async()=>{
 const f=await login(),{root}=f;
 await f.widgets();await f.open();const first=root.agAbrirNuevoEvento;
 root._hide('ag-modal-nuevo');
 root.PERMISOS_ROLES=structuredClone(root.PERMISOS_ROLES);
 await f.open();a.equal(f.modal.style.display,'flex');
 const second=root.agAbrirNuevoEvento;a.notEqual(first,second);
 root._hide('ag-modal-nuevo');
 root.document.dispatchEvent(new Event('sisventas:session-ended'));
 first();second();a.equal(f.modal.style.display,'none');
 a.deepEqual(f.writes,[]);a.deepEqual(f.reads,[]);
});
test('Una confirmación en curso no se reemplaza por un alta nueva al cargar los widgets',async()=>{
 const f=await login(),{root}=f;
 await f.open();f.fields['ag-ev-desc'].value='Primera';
 let release,called;
 const gate=new Promise(r=>{release=r;}),sent=new Promise(r=>{called=r;});
 const write=root.fbRunTransaction;
 root.fbRunTransaction=async(...args)=>{const result=await write(...args);called();await gate;return result;};
 const saving=root.agGuardarEvento();await sent;
 try{
  root._hide('ag-modal-nuevo');await f.widgets();await f.open();
  a.equal(f.modal.style.display,'none');a.equal(f.writes.length,1);a.equal(f.store.size,1);
 }finally{release();await saving;}
 a.equal(f.writes.length,1);a.equal(f.store.size,1);
});
for(const [name,change] of Object.entries({
 auth:r=>r.fbAuth.currentUser={...r.fbAuth.currentUser},base:r=>r.fbDB={...r.fbDB},
 url:r=>r.fbApp.options.databaseURL='https://otra.invalid',rol:r=>r.currentRole='otro',
 revision:r=>r.PERMISOS_ROLES.admin.indiceRevision++,sesion:r=>r._svOperacionesSesionEpoch=4,
 vista:r=>r._impersonacionOriginal={uid:'demo'},modulo:r=>r.PERMISOS_ROLES.admin.bloqueados=['agenda'],
 crear:r=>r.PERMISOS_ROLES.admin.acciones={agenda:{crear:false}}
}))test('Agenda rechaza apertura obsoleta por '+name,async()=>{
 const f=await login();change(f.root);await f.widgets();await f.open();
 a.equal(f.modal.style.display,'none');a.deepEqual(f.writes,[]);a.deepEqual(f.reads,[]);
});
async function desdeVenta(origin='detalle',early=false){
 const f=await login(early),r=f.root,d=r.document;
 const pages=[origin,'agenda'].map(name=>{
  const s=new Set(name===origin?['active']:[]);
  return {id:'page-'+name,classList:{add:v=>s.add(v),remove:v=>s.delete(v),contains:v=>s.has(v)}};
 });
 const active=()=>pages.find(p=>p.classList.contains('active'));
 d.body={style:{}};
 d.querySelector=q=>q==='.page.active'?active():null;
 d.querySelectorAll=q=>q==='.page'?pages:[];
 d.getElementById=id=>pages.find(p=>p.id===id)||f.fields[id]||null;
 const noop=()=>{};
 Object.assign(r,{_svNavegandoAtras:false,_svHistorialPaginas:[],_svGuardarHistorialPaginas:noop,
 sidebarDesktopActivo:()=>true,_svActualizarRuta:id=>r.location.hash='#/'+id,
 svActualizarLecturasPorAccion:noop,titles:{},svActualizarMasUsados:noop});
 load(r,['showPage','_svCerrarUITransitoriaAlNavegar','_svProgramarDescargaVista']);
 r.location.hash='#/'+origin;
 await f.widgets();
 r.showPage('agenda');
 a.equal(active().id,'page-agenda');a.deepEqual(r._svHistorialPaginas,[origin]);
 return f;
}
test('Detalle de ventas → Agenda → Nuevo evento con widgets cargados',async()=>{
 const f=await desdeVenta();await f.open();
 a.equal(f.modal.style.display,'flex');a.deepEqual(f.writes,[]);
});
test('Detalle de ventas → Agenda con permiso de creación retirado al cargar preferencias informa el motivo',async()=>{
 const f=await desdeVenta();
 f.root.PERMISOS_ROLES.admin.acciones={agenda:{crear:false}};
 await f.open();a.equal(f.modal.style.display,'none');a.deepEqual(f.writes,[]);
 a.match(f.notices.at(-1)||'',/permiso/i);
});

test('Detalle de ventas → Agenda espera recursos y sólo abre por otro gesto al recuperarlos',async()=>{
 const f=await desdeVenta(),r=f.root,guard=r.SVGuardedWrites,save=r.agGuardarEvento;
 let focus=0;f.fields['ag-ev-desc'].focus=options=>{if(options.preventScroll)focus++;};
 r.SVGuardedWrites=undefined;await f.open();
 a.equal(f.modal.style.display,'none');a.match(f.notices.at(-1),/No se pudo abrir/);
 a.equal(r.agGuardarEvento,save);a.equal(focus,0);
 r.SVGuardedWrites=guard;a.equal(f.modal.style.display,'none');await f.open();
 a.equal(f.modal.style.display,'flex');a.equal(focus,1);a.deepEqual(f.writes,[]);
});
test('Detalle de ventas → Agenda avisa si la revisión se retira y respeta la renovación de permisos',async()=>{
 const f=await desdeVenta(),r=f.root;
 r.PERMISOS_ROLES.admin.indiceRevision++;await f.open();
 a.equal(f.modal.style.display,'none');a.match(f.notices.at(-1),/permisos/);
 r.document.dispatchEvent(new Event('sisventas:permissions-changed'));await new Promise(setImmediate);
 await f.open();a.equal(f.modal.style.display,'flex');a.deepEqual(f.writes,[]);
});
function feedback(f){
 const r=f.root,d=r.document;
 if(!r.SisVentas.carga?.registrarHandlers){
  r.queueMicrotask=queueMicrotask;
  r.SisVentas.carga={iniciar:()=>()=>{}};
  vm.runInContext(fs.readFileSync('js/core/action-feedback.js','utf8'),r);
 }
 return ()=>{
  const button={getAttribute:k=>k==='onclick'?click:null,closest:q=>q.startsWith('button')?button:null};
  const ev=new Event('click');
  Object.defineProperty(ev,'target',{value:button});
  const before=r.agAbrirNuevoEvento;
  d.dispatchEvent(ev);
  a.notEqual(r.agAbrirNuevoEvento,before);
  return f.open();
 };
}
for(const renew of [false,true])test('Dashboard → Agenda → Nuevo evento con feedback en captura y widgets, renovación '+renew,async()=>{
 const f=await desdeVenta('dashboard',renew),r=f.root,press=feedback(f);
 if(renew){r.document.dispatchEvent(new Event('sisventas:role-changed'));await new Promise(setImmediate);r.DASH_WIDGETS_CONFIG={chat:{admin:false}};}
 await press();
 a.equal(f.modal.style.display,'flex');
 a.equal(f.notices.length,0);a.deepEqual(f.writes,[]);
});

test('Dashboard → Agenda no confunde un sustituto con el proxy de feedback ni reemplaza el guardado ajeno',async()=>{
 const f=await desdeVenta('dashboard',true),r=f.root,press=feedback(f);
 const foreign=()=>{throw Error('ajeno');};
 r.agGuardarEvento=foreign;
 await press();
 a.equal(r.agGuardarEvento,foreign);a.equal(f.modal.style.display,'none');a.deepEqual(f.writes,[]);
});
test('Dashboard → Agenda retira proxy anterior al cambiar el rol y bloquea nuevo clic sin permiso',async()=>{
 const f=await desdeVenta('dashboard',true),r=f.root,press=feedback(f);
 await press();a.equal(f.modal.style.display,'flex');r._hide('ag-modal-nuevo');
 const previous=r.agAbrirNuevoEvento;
 r.PERMISOS_ROLES.admin.acciones={agenda:{crear:false}};
 r.document.dispatchEvent(new Event('sisventas:role-changed'));await new Promise(setImmediate);
 previous();await press();a.equal(f.modal.style.display,'none');a.deepEqual(f.writes,[]);
 a.match(f.notices.at(-1),/permiso/);
});
