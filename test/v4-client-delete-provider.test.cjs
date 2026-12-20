'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {open}=require('../cotizador/client-delete-provider-v4');
const {roots}=require('../cotizador/local-admin-delete-sqlite-v4');
const Controller=require('../js/core/v4/admin-delete-controller');
const {fixture}=require('./helpers/scoped-client-fixture.cjs');
const group={scope:'grupo',groupKey:'grupo1'};
const site=clientKey=>({scope:'domicilio',groupKey:'grupo1',clientKey});
function setup(t){
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'demo-clients-')),hosts=[];
 const f=fixture(),actor={...f.context.actor,active:true};
 const user={uid:actor.uid,authUid:actor.uid,permissionRevision:actor.permissionRevision,role:'admin',
  sessionId:'demo',active:true,impersonating:false};
 const originals=Object.fromEntries(roots.map(k=>[k,f.context.snapshot.originals[k]||{}]));
 for(const k of ['principal','segunda']){
  Object.assign(f.row('clientes')[k],{activo:false,activoRevision:2});
  f.group.sedes['sede_'+k].activo=false;
 }
 const marker=owner=>({kind:'v4-fictional',owner});
 originals['sisventas/credencialesPorCliente']={principal:{demoA:marker('principal')},otro:{demoC:marker('otro')}};
 originals['sisventas/credenciales']={'102':{demoB:marker('segunda')}};
 const map=new Map(),storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
 async function start(seed=true,lose=false){
  const host=await open({mode:'v4-fictional',directory,session:()=>user,authority:()=>actor,
   seed:seed?{kind:'v4-fictional',originals}:undefined});
  hosts.push(host);
  const calls=[];
  const api=Controller.create({...host,storage,send:async(action,payload)=>{
   calls.push(action);
   const value=await host.send(action,structuredClone(payload));
   if(lose&&action==='confirm')throw Error('acuse perdido');
   return structuredClone(value);
  }});
  return {host,api,calls};
 }
 function read(){
  const db=new DatabaseSync(path.join(directory,'v4-synthetic.sqlite'),{readOnly:true});
  try{return JSON.parse(db.prepare('SELECT body FROM cuts ORDER BY seq DESC LIMIT 1').get().body).raw;}
  finally{db.close();}
 }
 t.after(()=>{for(const h of hosts)h.close();fs.rmSync(directory,{recursive:true,force:true});});
 return {start,actor,user,read,originals,map,storage};
}
for(const scope of ['grupo','principal','segunda'])test('dos sedes inactivas, baja explícita '+scope,async t=>{
 const f=setup(t),{api,host}=await f.start(true,true),before=f.read();
 const target=scope==='grupo'?group:site(scope);
 const review=await api.preview(api.request(target));
 a.equal(review.counts.credenciales,scope==='grupo'?2:1);
 a.equal(review.counts.domicilios,scope==='grupo'?2:1);
 a.equal(review.counts.clientes,scope==='grupo'?2:scope==='segunda'?1:0);
 a.deepEqual(f.read(),before);
 a.doesNotMatch(JSON.stringify(review),/demoA|demoB|demoC/);
 const pending=api.confirm(review);a.equal(api.confirm(review),pending);
 a.equal((await pending).status,'unknown');host.close();
 const next=await f.start(false),result=await next.api.resolve();
 a.equal(result.status,'committed');a.equal(next.api.pending(),null);
 a.equal((await next.api.backup(result)).backupHash,result.backupHash);
 a.deepEqual(next.calls,['resolve','backup']);
 const raw=f.read(),clients=raw['sisventas/clientes'];
 a.deepEqual(raw['sisventas/credencialesPorCliente'].otro,before['sisventas/credencialesPorCliente'].otro);
 a.equal(!!raw['sisventas/credencialesPorCliente'].principal,scope==='segunda');
 a.equal(!!raw['sisventas/credenciales']['102'],scope==='principal');
 a.equal(!!clients.segunda,scope==='principal');
 a.equal(!!clients.principal,scope!=='grupo');
 if(scope!=='grupo')a.equal(clients.principal.activo,false);
 if(scope==='principal')a.equal(raw['sisventas/clientes_unificados_indice'].principal.sinDomicilio,true);
});
test('el cambio de sesión en el mismo objeto impide confirmar',async t=>{
 const f=setup(t),{api}=await f.start(),before=f.read();
 const review=await api.preview(api.request(group));
 f.user.sessionId='nueva';a.throws(()=>api.confirm(review));
 a.deepEqual(f.read(),before);
});
test('dependencia comercial impide borrar y no se admiten operaciones de ventas',async t=>{
 const f=setup(t);
 f.originals['sisventas/ventas'].s={id:'V2',clienteFbKey:'segunda',total:22};
 const {api,host}=await f.start(),before=f.read();
 await a.rejects(api.preview(api.request(group)),{reason:'sale-permission'});
 await a.rejects(host.send('preview',{target:{scope:'venta',saleKey:'s'},reverseSales:[]}),{reason:'client-only'});
 a.deepEqual(f.read(),before);
});
for(const kind of ['ajena','ambigua','contenido','incompleta'])test('rechaza semilla '+kind,async t=>{
 const f=setup(t),row=f.originals['sisventas/credenciales']['102'].demoB;
 if(kind==='ajena')row.owner='principal';
 if(kind==='ambigua')f.originals['sisventas/clientes'].otro.id='102';
 if(kind==='contenido')row.texto='ficticio';
 if(kind==='incompleta')delete f.originals['sisventas/credenciales'];
 await a.rejects(f.start(),{code:'SV_LOCAL_DELETE_REVIEW'});
});
test('dos vistas del mismo grupo, una sola baja y revisión obsoleta',async t=>{
 const f=setup(t),one=await f.start(),two=await f.start(false);
 const first=await one.api.preview(one.api.request(site('segunda')));
 const stale=await two.api.preview(two.api.request(group));
 a.equal((await one.api.confirm(first)).status,'committed');
 const middle=f.read();
 a.equal((await two.api.confirm(stale)).status,'stale');
 a.deepEqual(f.read(),middle);
 a.equal(middle['sisventas/clientes'].principal.activo,false);
});
test('cancelar la vista previa conserva sedes y credenciales',async t=>{
 const f=setup(t),{api}=await f.start(),before=f.read();
 const review=await api.preview(api.request(group));
 a.equal((await api.cancel(review)).status,'cancelled');
 await a.rejects(api.confirm(review));
 a.deepEqual(f.read(),before);
});
test('revocación y cambio de revisión no reutilizan vista previa',async t=>{
 const f=setup(t),{api}=await f.start(),before=f.read();
 const review=await api.preview(api.request(group));
 f.actor.permissionRevision++;f.user.permissionRevision++;
 a.throws(()=>api.confirm(review));
 const {host}=await f.start(false);
 await a.rejects(host.send('confirm',{id:review.id,reviewHash:review.reviewHash}),{reason:'authority'});
 f.actor.canDeleteClient=false;
 a.equal(host.current(),false);
 a.deepEqual(f.read(),before);
});

const vm=require('node:vm');
function ui(){
 const context={SVAdminDeleteControllerV4:Controller};
 vm.runInNewContext(fs.readFileSync('js/core/v4/client-group-review.js','utf8'),context);
 return context.SVClientGroupReview;
}
for(const scenario of ['grupo','principal','segunda','cancel','stale','mismatch','double','lost'])test('vista de baja y respaldo '+scenario,async t=>{
 const f=setup(t),{host}=await f.start(),before=f.read(),actions=[],mem=new Map(),view=ui();
 const port={...host,storage:{getItem:k=>mem.get(k)??null,setItem:(k,v)=>mem.set(k,v),removeItem:k=>mem.delete(k)},
 send:async(action,body)=>{actions.push(action);const value=await host.send(action,body);if(action==='confirm'&&scenario==='lost')throw Error('sin acuse');return value;}};
 const target=['principal','segunda'].includes(scenario)?site(scenario):group;
 let current=true,dialogs=0;
 const options={port,title:'Grupo de ensayo',target,names:target===group&&scenario!=='mismatch'?['Principal','Segunda']:['Sede'],
 current:()=>current,report:()=>{},ask:message=>{
  dialogs++;a.match(message,/Credenciales a eliminar/);a.doesNotMatch(message,/demoA|demoB/);
  if(scenario==='stale')current=false;
  return scenario!=='cancel';
 }};
 const first=view.review(options);
 if(scenario==='double')a.equal(await view.review(options),undefined);
 const result=await first;
 if(['stale','cancel','mismatch'].includes(scenario)){
  a.deepEqual(f.read(),before);a.deepEqual(actions,['preview','cancel']);return;
 }
 if(scenario==='lost'){
  a.equal(result.status,'unknown');a.equal((await view.review(options)).status,'committed');
  a.deepEqual(actions,['preview','confirm','resolve']);
 }else a.equal(result.status,'committed');
 a.equal(dialogs,1);a.equal(actions.filter(x=>x==='confirm').length,1);
 a.notDeepEqual(f.read(),before);
});
for(const mode of ['cerrada','rechaza','consulta','sesión','reemplazo'])test('F4 · revisión de otra sede · '+mode,async t=>{
 const f=setup(t),first=await f.start(true,true);
 const p=await first.api.preview(first.api.request(site('segunda')));
 a.equal((await first.api.confirm(p)).status,'unknown');
 first.host.close();
 f.user.sessionId='nueva';
 const next=await f.start(false),before=f.read(),reports=[],asks=[];
 let current=true;
 const port={...next.host,storage:f.storage},storage=f.map;
 const slot='sv.admin.delete.v4:'+JSON.stringify([port.databaseId,port.uid]);
 a.equal(storage.get(slot),JSON.stringify(Controller.ticket(p)));
 const sent=[];
 port.send=async(action,body)=>{
  sent.push(action);a.deepEqual(body,Controller.ticket(p));
  const ack=await next.host.send(action,body);
  if(mode==='sesión')f.user.sessionId='retirada';
  if(mode==='cerrada')current=false;
  return ack;
 };
 const job=ui().review({port,target:site('principal'),names:['Principal'],title:'Principal',
  current:()=>current,ask:msg=>{asks.push(msg);if(mode==="reemplazo")storage.set(slot,JSON.stringify({...Controller.ticket(p),id:require("node:crypto").randomUUID()}));return mode!=='rechaza';},report:msg=>reports.push(msg)});
 if(mode==='reemplazo')await a.rejects(job,{code:'SV_DELETE_JOURNAL'});else if(mode==='sesión')await a.rejects(job,{code:'SV_DELETE_SESSION'});else a.equal(await job,undefined);
 a.deepEqual(sent,['rechaza','reemplazo'].includes(mode)?[]:['resolve']);
 a.equal(asks.length,1);a.ok(asks[0].includes(p.id));a.doesNotMatch(asks[0],/Principal|Segunda/);
 a.equal(reports.length,mode==='consulta'?1:0);
 if(mode==='consulta')a.ok(reports[0].includes(p.id));
 if(['sesión','rechaza'].includes(mode))a.equal(storage.get(slot),JSON.stringify(Controller.ticket(p)));
 a.deepEqual(f.read(),before);
});
test('F4 · acuse posterior a dejar la sede no anuncia éxito en otra',async t=>{
 const f=setup(t),{host}=await f.start(),mem=new Map(),sent=[];let current=true;
 const port={...host,storage:{getItem:k=>mem.get(k)??null,setItem:(k,v)=>mem.set(k,v),removeItem:k=>mem.delete(k)},
  send:async(action,body)=>{sent.push(action);const r=await host.send(action,body);if(action==='confirm')current=false;return r;}};
 const result=await ui().review({port,target:site('segunda'),names:['Segunda'],current:()=>current,ask:()=>true,report:a.fail});
 a.deepEqual(sent,['preview','confirm']);a.equal(result,undefined);
});
test('F4 · un puerto sin prueba de autorización no expone el ID en pregunta ni en error',async t=>{
 const f=setup(t),one=await f.start(true,true);
 const p=await one.api.preview(one.api.request(site('segunda')));
 a.equal((await one.api.confirm(p)).status,'unknown');
 const saved=[...f.map],messages=[],calls=[];
 const port={...one.host,storage:f.storage,send:async action=>{calls.push(action);throw Error('offline');}};
 delete port.authorizePending;
 await ui().review({port,target:site('principal'),current:()=>true,ask:m=>{messages.push(m);return true;},report:m=>messages.push(m)});
 a.equal(messages.length,2);a.deepEqual(calls,['resolve']);
 a.ok(messages.every(m=>!m.includes(p.id)&&!m.includes(p.reviewHash)));
 a.deepEqual([...f.map],saved);
});
for(const mode of ['confirmed','offline','cancel'])test('F4 · consulta desde otra sede tras reinicio · '+mode,async t=>{
 const f=setup(t),first=await f.start(true,true);
 const p=await first.api.preview(first.api.request(site('segunda')));
 a.equal((await first.api.confirm(p)).status,'unknown');
 first.host.close();f.user.sessionId='nueva';
 const {host}=await f.start(false),before=f.read(),steps=[],reports=[],asks=[],sent=[];
 const db={},principal={fbKey:'principal',nombre:'Titular',dir:'A'};
 const port={...host,db,storage:f.storage,reload:a.fail,send:async(action,body)=>{
  sent.push(action);a.deepEqual(body,Controller.ticket(p));
  if(mode==='offline')throw Error('sin conexión');
  return host.send(action,body);
 }};
 const c={SVClientGroupPort:port,SVClientGroupReview:ui(),fbDB:db,location:{hash:'#/clientes'},currentUserUid:host.uid,
  currentRole:'admin',fbAuth:{currentUser:{uid:host.uid}},esAdmin:()=>true,tienePermiso:()=>true,
  clientesData:[principal],clienteRaizRegistro:()=>principal,clientesDelGrupo:()=>[principal],_clienteCategoriaSede:()=> 'Principal',
  clientesUnificadosIndice:{principal:{clienteKey:'grupo1',sedeKey:'sede_principal'}},
  SisVentas:{carga:{mostrar:m=>{steps.push(m);return ()=>{};}}},notify:m=>reports.push(m),svAlert:m=>reports.push(m),
  svConfirm:async msg=>{asks.push(msg);return mode!=='cancel';}};
 c.window=c;
 require('./helpers/app-functions.cjs').load(c,['svCapturarContextoOperacion','revisarBorradoClienteV4']);
 await c.revisarBorradoClienteV4({dataset:{cid:'principal',alcance:'domicilio'}});
 a.equal(asks.length,1,reports.join());a.ok(asks[0].includes(p.id));
 a.deepEqual(sent,mode==='cancel'?[]:['resolve']);a.deepEqual(f.read(),before);
 if(mode!=='cancel'){
  a.match(steps.at(-1),/Consultando/);a.doesNotMatch(steps.join(),/Confirmando/);
  a.ok(reports[0].includes(p.id));a.doesNotMatch(reports.join(),/confirmar la eliminación|Eliminación confirmada/);
 }
 a.equal(f.map.size,mode==='confirmed'?0:1);
});
for(const mode of ['expirada','revisión','fin','en cola','cancelar','vigente','ruta','ruta rápida','sede','base','URL','botón'])test('F4 · confirmación con ancla tras retirar principal · '+mode,async t=>{
 const f=setup(t),{api,host}=await f.start();
 const first=await api.preview(api.request(site('principal')));
 a.equal((await api.confirm(first)).status,'committed');
 const before=f.read(),index=structuredClone(before['sisventas/clientes_unificados_indice']);
 a.equal(index.principal.sinDomicilio,true);
 const clients=Object.entries(before['sisventas/clientes']).filter(([key])=>['principal','segunda'].includes(key)).map(([fbKey,row])=>({...row,fbKey}));
 const db={app:{options:{databaseURL:'https://a.invalid'}}},sent=[],notes=[],listeners=new Map(),progress=[];
 const port={...host,db,storage:f.storage,reload:async()=>{},send:async(action,body)=>{
  sent.push(action);return host.send(action,body);
 }};
 const doc={addEventListener(k,fn){listeners.set(k,fn);},removeEventListener(k,fn){if(listeners.get(k)===fn)listeners.delete(k);}};
 const c={SVClientGroupPort:port,SVClientGroupReview:ui(),fbDB:db,location:{hash:'#/clientes'},currentUserUid:host.uid,
  currentRole:'admin',fbAuth:{currentUser:{uid:host.uid}},document:doc,esAdmin:()=>true,tienePermiso:()=>true,
  PERMISOS_ROLES:{admin:{indiceRevision:1}},clientesData:clients,clienteRaizRegistro:()=>clients.find(x=>x.fbKey==='principal'),
  clientesDelGrupo:()=>clients,_clienteCategoriaSede:()=> 'Sede',clientesUnificadosIndice:index,
  SisVentas:{carga:{mostrar:m=>{progress.push(m);return ()=>{};}}},notify:m=>notes.push(m),svAlert:m=>notes.push(m)};
 const el={dataset:{cid:'principal',alcance:'grupo'}};
 let dismissed=0,prompt='';
 function expire(){
  if(mode==='expirada')f.user.sessionId='distinta';
  if(mode==='revisión')c.PERMISOS_ROLES.admin.indiceRevision++;
  const type=mode==='revisión'?'sisventas:permissions-changed':mode==='expirada'?'sisventas:session-changed':'sisventas:session-ended';
  listeners.get(type)?.({type});
 }
 c.svConfirm=async(msg,opts)=>{
  prompt=String(msg);
  if(mode==='en cola')expire();
  opts.onConfirmMounted?.(()=>{dismissed++;});
  if(['expirada','revisión','fin'].includes(mode))expire();
  const emit=type=>listeners.get(type)?.({type});
  if(mode==='ruta'||mode==='ruta rápida'){
   c._svSolicitudFichaRevision=1;c.location.hash='#/agenda';
   if(mode==='ruta')emit('sisventas:page-changed');
   c._svSolicitudFichaRevision=2;c.location.hash='#/clientes';
   if(mode==='ruta')emit('sisventas:page-changed');
  }
  if(mode==='vigente')emit('sisventas:data-state-changed');
  if(mode==='sede')index.segunda.sedeKey='otra-sede';
  if(mode==='base')c.fbDB={};
  if(mode==='URL')db.app.options.databaseURL='https://b.invalid';
  if(mode==='botón')el.dataset.cid='segunda';
  if(['base','URL','sede','botón'].includes(mode))emit('sisventas:data-state-changed');
  return !dismissed&&mode!=='cancelar';
 };
 c.window=c;
 require('./helpers/app-functions.cjs').load(c,['svCapturarContextoOperacion','revisarBorradoClienteV4']);
 await c.revisarBorradoClienteV4(el);
 a.match(prompt,/Ficha principal sin domicilio/,JSON.stringify({notes,sent}));
 a.equal(listeners.size,0);
 if(mode==='vigente'){a.deepEqual(sent,['preview','confirm']);a.notDeepEqual(f.read(),before);return;}
 a.ok(!sent.includes('confirm'),sent.join(','));
 a.equal(dismissed,['cancelar','ruta rápida'].includes(mode)?0:1);a.deepEqual(f.read(),before);
 a.deepEqual(notes,[]);a.ok(!progress.some(v=>v.includes('Confirmando')));
});
for(const mode of ['recarga vigente','recarga otra ficha','consulta tardía','aviso abierto'])test('F4 · sede tras confirmación · '+mode,async t=>{
 const f=setup(t),one=await f.start(),sent=[],notes=[],reports=[],asks=[],events=new Map();
 let reloads=0;
 const db={},principal={fbKey:'principal',nombre:'Titular',dir:'A'},segunda={fbKey:'segunda',nombre:'Titular',dir:'B'};
 const el={dataset:{cid:'segunda',alcance:'domicilio'}};
 const c={fbDB:db,location:{hash:'#/clientes'},currentUserUid:one.host.uid,currentRole:'admin',fbAuth:{currentUser:{uid:one.host.uid}},
  document:{addEventListener(k,fn){events.set(k,fn);},removeEventListener(k,fn){if(events.get(k)===fn)events.delete(k);}},
  esAdmin:()=>true,tienePermiso:()=>true,clientesData:[principal,segunda],clienteRaizRegistro:()=>principal,clientesDelGrupo:()=>c.clientesData,
  _clienteCategoriaSede:()=> 'Sede',clientesUnificadosIndice:{principal:{clienteKey:'grupo1',sedeKey:'sede_principal'},segunda:{clienteKey:'grupo1',sedeKey:'sede_segunda'}},
  notify:m=>notes.push(m),svConfirm:async msg=>{asks.push(String(msg));return true;}};
 c.window=c;
 require('./helpers/app-functions.cjs').load(c,['svCapturarContextoOperacion','revisarBorradoClienteV4']);
 function other(key){
  el.dataset.cid=key;c._svSolicitudFichaRevision=(c._svSolicitudFichaRevision||0)+1;
  const type='sisventas:data-state-changed';events.get(type)?.({type});
 }
 c.svAlert=async(msg,opts)=>{
  const node={textContent:String(msg)};opts?.onMessageNode?.(node);
  if(mode==='aviso abierto')other('segunda');
  reports.push(node.textContent);
 };
 function bind(host,lose){
  c.SVClientGroupReview=ui();
  c.SVClientGroupPort={...host,storage:f.storage,db,reload:async()=>{
   reloads++;if(mode==='recarga otra ficha')other('principal');throw Error('sin conexión');
  },send:async(action,body)=>{
   sent.push(action);const r=await host.send(action,body);
   if(lose&&action==='confirm'){other('principal');throw Error('acuse perdido');}
   if(action==='resolve'&&mode==='consulta tardía'&&sent.length===3)other('segunda');
   return r;
  }};
 }
 const lose=!mode.startsWith('recarga');
 bind(one.host,lose);
 await c.revisarBorradoClienteV4(el);
 a.deepEqual(sent,['preview','confirm']);a.equal(events.size,0);
 const committed=f.read();a.equal(committed['sisventas/clientes'].segunda,undefined);
 if(!lose){
  a.equal(reloads,1);a.equal(notes.length,mode==='recarga vigente'?2:1);a.equal(f.map.size,0);return;
 }
 a.deepEqual(notes,[]);a.equal(f.map.size,1);
 const ticket=JSON.parse([...f.map.values()][0]);
 one.host.close();f.user.sessionId='nueva';
 bind((await f.start(false)).host,false);
 await c.revisarBorradoClienteV4(el);
 a.ok(asks[1].includes(ticket.id));a.deepEqual(sent,['preview','confirm','resolve']);
 if(mode==='consulta tardía'){
  a.equal(reports.length,0);a.equal(f.map.size,1);
  other('principal');c.SVClientGroupReview=ui();
  await c.revisarBorradoClienteV4(el);
  a.deepEqual(sent,['preview','confirm','resolve','resolve']);
  a.ok(reports[0].includes(ticket.id));a.match(reports[0],/confirmada/);
 }else{
  a.equal(reports.length,1);a.ok(!reports[0].includes(ticket.id));a.doesNotMatch(reports[0],/confirmada/);
 }
 a.equal(events.size,0);a.equal(f.map.size,0);a.equal(reloads,0);a.deepEqual(notes,[]);a.deepEqual(f.read(),committed);
});
