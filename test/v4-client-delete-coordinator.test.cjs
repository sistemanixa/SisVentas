'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {open}=require('../cotizador/client-delete-coordinator-v4');
const {createCoordinatedBackend}=require('./helpers/coordinated-backend.cjs');
const {apply}=require('./helpers/labor-ui-flow.cjs');
const {fixture}=require('./helpers/scoped-client-fixture.cjs');
const {ticket,create}=require('../js/core/v4/admin-delete-controller');
const group={scope:'grupo',groupKey:'grupo1'};
const site=clientKey=>({scope:'domicilio',groupKey:'grupo1',clientKey});
async function setup(t,linked=false,prepare=()=>{},prepareClients=()=>{}){
 const f=fixture(),raw={};
 for(const name of ['clientes','clientes_unificados','clientes_unificados_indice'])raw[name]=f.row(name);
 for(const k of ['principal','segunda']){
  Object.assign(raw.clientes[k],{activo:false,activoRevision:2});
  f.group.sedes['sede_'+k].activo=false;
 }
 raw.ventas={v:{id:'V1',clienteFbKey:linked?'segunda':'otro',total:500,responsableUid:'u',fecha:'2026-11-01'}};
 prepareClients(raw);
 const {state}=await createCoordinatedBackend(raw);
 const marker=owner=>({kind:'v4-fictional',owner});
 state.sisventas.credencialesPorCliente={principal:{demoA:marker('principal')},otro:{demoC:marker('otro')}};
 state.sisventas.credenciales={'102':{demoB:marker('segunda')}};
 state.sv_permisos={admin:{indiceRevision:1,indiceVersion:2,indiceModulos:{venta:true,presupuesto:true,clientes:true,ordentrabajo:true},
  acciones:{clientes:{editar:true,eliminar:true},ventas:{crear:true},presupuestos:{editar:true}}}};
 state.sv_access_resets={u:{version:1},v:{version:1}};
 state.sv_chat_roles.v={activo:true,rol:'admin'};
 const G=require('../cotizador/sale-delete-target-index'),F=require('../cotizador/sale-financial-dependencies-model');
 apply(state,(await G.prepare(Object.fromEntries(G.roots.map(k=>[k,state.sisventas[k.split('/')[1]]||null])),{generation:'demo-index'})).patch);
 apply(state,(await F.prepare({ventas:raw.ventas,gastos:{},ctaemp:{},comisiones_generacion:{},sv_commission_generation:{}},{generation:'demo-index'})).patch);
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'client-demo-')),hosts=[];
 t.after(()=>{for(const h of hosts)h.close();fs.rmSync(directory,{recursive:true,force:true});});
 prepare(state);let seed={kind:'v4-fictional',data:state};
 const rows=new Map(),storage={getItem:k=>rows.get(k)??null,setItem:(k,v)=>rows.set(k,v),removeItem:k=>rows.delete(k)};
 function connect(uid='u',checkpoint){
  const user={uid,authUid:uid,role:'admin',active:true,permissionRevision:1,impersonating:false,accessVersion:1,sessionId:'sess'};
  const host=open({mode:'v4-fictional',directory,session:()=>user,seed,checkpoint});
  hosts.push(host);seed=undefined;
  return {host,user,api:create({...host,storage})};
 }
 function read(k,table='records'){
  const db=new DatabaseSync(path.join(directory,'client-coordinator.sqlite'),{readOnly:true});
  try{return JSON.parse(db.prepare('SELECT body FROM '+table+' WHERE k=?').get(k)?.body??'null');}
  finally{db.close();}
 }
 return {connect,read,state,directory};
}
for(const kind of ['principal','segunda','grupo'])test('servicio coordinado '+kind+' con pérdida de acuse y reinicio',async t=>{
 const f=await setup(t);
 const {api,host}=f.connect('u',stage=>{if(stage==='committed')throw Error('sin acuse');});
 const review=await api.preview(api.request(kind==='grupo'?group:site(kind)));
 a.equal(review.counts.credenciales,kind==='grupo'?2:1);
 a.equal((await api.confirm(review)).status,'unknown');
 host.close();
 const again=f.connect(),receipt=await again.api.resolve();
 a.equal(receipt.status,'committed');
 a.deepEqual(await again.api.backup(receipt),receipt);
 a.deepEqual(await again.host.send('confirm',ticket(review)),receipt);
 const current=f.read('sisventas/credencialesPorCliente'),legacy=f.read('sisventas/credenciales');
 a.deepEqual(current.otro,f.state.sisventas.credencialesPorCliente.otro);
 a.equal(!!current.principal,kind==='segunda');a.equal(!!legacy?.['102'],kind==='principal');
 a.deepEqual(f.read('sisventas/ventas'),f.state.sisventas.ventas);
 const expected={};
 apply(expected,require('../cotizador/client-account-directory').prepare({
  clients:f.read('sisventas/clientes')||{},index:f.read('sisventas/clientes_unificados_indice')||{},
  structures:f.read('sisventas/clientes_unificados')||{}
 }));
 const norm=require('../cotizador/payment-membership-index').normalizeRtdb;
 a.deepEqual(norm(f.read('sv_client_accounts').v1.directory),norm(expected.sv_client_accounts.v1.directory));
 const backup=f.read(review.id,'archives');
 a.deepEqual(backup.originals['sisventas/credenciales'],f.state.sisventas.credenciales);
 a.equal(f.read('sv_labor_receipts/'+review.id).actorUid,'u');
});
test('confirmación con recibo',async t=>{
 const f=await setup(t),{host}=f.connect();
 const review=await host.send('preview',{target:group,reverseSales:[]});
 a.equal((await host.send('confirm',ticket(review))).status,'committed');
});


const preview=(h,target=group)=>h.send('preview',{target,reverseSales:[]}).then(ticket);
test('cada ticket y comprobante pertenece al UID original',async t=>{
 const f=await setup(t),u=f.connect().host,v=f.connect('v').host,r=await preview(u);
 for(const action of ['confirm','resolve','cancel','backup'])await a.rejects(v.send(action,r));
 a.equal((await u.send('confirm',r)).status,'committed');
 for(const action of ['confirm','resolve','cancel','backup'])await a.rejects(v.send(action,r));
});
test('dos conexiones compiten y el segundo corte queda vencido',async t=>{
 const f=await setup(t),u=f.connect().host,v=f.connect('v').host;
 const first=await preview(u,site('segunda')),old=await preview(v);
 const pending=u.send('confirm',first);
 await a.rejects(v.send('confirm',old),/database is locked/i);
 a.equal((await pending).status,'committed');
 a.equal((await v.send('confirm',old)).status,'stale');
 a.ok(f.read('sisventas/clientes').principal);
 a.equal(f.read(old.id,'archives'),null);
 a.equal(f.read('sv_labor_receipts/'+old.id),null);
});
for(const fault of ['sesión','fallo'])test('rollback completo por '+fault,async t=>{
 const f=await setup(t),one=f.connect('u',stage=>{
  if(stage!=='staged')return;
  if(fault==='sesión')one.user.permissionRevision++;
  else throw Error('fallo antes de commit');
 });
 const r=await preview(one.host);
 await a.rejects(one.host.send('confirm',r));
 a.equal(f.read('head','meta'),null);
 a.deepEqual(f.read('sisventas/clientes'),f.state.sisventas.clientes);
 a.deepEqual(f.read('sv_client_accounts'),f.state.sv_client_accounts);
 a.equal(f.read('sv_labor_receipts/'+r.id),null);
 a.equal(f.read(r.id,'archives'),null);
 const h=f.connect().host;
 a.equal((await h.send('resolve',r)).status,'prepared');
 a.equal((await h.send('confirm',r)).status,'committed');
});
test('cancelación persistente impide repetir la baja',async t=>{
 const f=await setup(t),h=f.connect().host,r=await preview(h);
 a.equal((await h.send('cancel',r)).status,'cancelled');
 h.close();
 a.equal((await f.connect().host.send('confirm',r)).status,'cancelled');
 a.deepEqual(f.read('sisventas/clientes'),f.state.sisventas.clientes);
});
for(const [kind,change] of [
 ['venta',null],['cobertura',s=>delete s.sv_sale_delete_relations.v1.coverage],
 ['generación',s=>s.sv_client_accounts_config.generation='previa'],
 ['dependencia',s=>s.sv_sale_financial_dependencies.v1.coverage.unresolved=1]
])test('veto por '+kind,async t=>{
 const f=await setup(t,!change,change||(()=>{})),h=f.connect().host;
 await a.rejects(preview(h));
 a.deepEqual(f.read('sisventas/clientes'),f.state.sisventas.clientes);
 a.equal(f.read('head','meta'),null);
});

const {restore}=require('../cotizador/client-delete-snapshot-v4');
function rows(file){
 const db=new DatabaseSync(file,{readOnly:true});
 try{return db.prepare('SELECT k,body,hash FROM records ORDER BY k').all();}
 finally{db.close();}
}
function crash(f,r,user,stage){
 const child=require('node:child_process').spawnSync(process.execPath,['-e',`
 const {directory,r,user,stage}=JSON.parse(process.argv[1]);
 const {open}=require(process.argv[2]);
 const h=open({mode:'v4-fictional',directory,session:()=>user,checkpoint(s){if(s===stage)process.exit(73);}});
 h.send('confirm',r).then(()=>process.exit(4),e=>{console.error(e);process.exit(5);});
 `,JSON.stringify({directory:f.directory,r,user,stage}),require.resolve('../cotizador/client-delete-coordinator-v4')],{encoding:'utf8',timeout:15000});
 a.equal(child.status,73,child.stderr||String(child.error));
}
test('caída real antes y después de commit, recuperación independiente de todo el árbol',async t=>{
 const f=await setup(t),{host,user}=f.connect(),r=await preview(host);
 const db=path.join(f.directory,'client-coordinator.sqlite'),vault=path.join(f.directory,'vault');
 const before=rows(db);
 host.close();
 crash(f,r,user,'staged');
 const first=f.connect().host;
 a.equal((await first.send('resolve',r)).status,'prepared');
 a.deepEqual(rows(db),before);
 first.close();
 crash(f,r,user,'committed');
 const second=f.connect().host,receipt=await second.send('resolve',r);
 a.equal(receipt.status,'committed');
 a.deepEqual(await second.send('backup',r),receipt);
 a.deepEqual(await second.send('confirm',r),receipt);
 second.close();
 const active=rows(db);
 a.notDeepEqual(active,before);
 const args={mode:'v4-fictional',vault,destination:path.join(f.directory,'recovery'),receipt,uid:'u'};
 a.throws(()=>restore({...args,uid:'v'}));
 a.throws(()=>restore({...args,destination:f.directory}));
 a.deepEqual(rows(db),active);
 const saved=fs.readFileSync(db);
 fs.renameSync(db,db+'.offline');
 const restored=restore(args);
 a.deepEqual(rows(restored),before);
 const value=(list,k)=>JSON.parse(list.find(row=>row.k===k).body);
 for(const list of [active,rows(restored)]){
  a.deepEqual(value(list,'sisventas/credencialesPorCliente').otro,f.state.sisventas.credencialesPorCliente.otro);
  a.deepEqual(value(list,'sisventas/clientes').otro,f.state.sisventas.clientes.otro);
 }
 a.deepEqual(value(rows(restored),'sisventas/credenciales'),f.state.sisventas.credenciales);
 a.throws(()=>restore(args));
 a.equal(fs.existsSync(db),false);
 a.deepEqual(fs.readFileSync(db+'.offline'),saved);
});
test('copia incompleta antes del commit revierte todos los destinos',async t=>{
 const f=await setup(t),vault=path.join(f.directory,'vault');
 const h=f.connect('u',s=>{
  if(s==='staged')fs.truncateSync(path.join(vault,fs.readdirSync(vault)[0]),10);
 }).host;
 const r=await preview(h);
 await a.rejects(h.send('confirm',r));
 a.equal((await h.send('resolve',r)).status,'prepared');
 a.deepEqual(f.read('sisventas/clientes'),f.state.sisventas.clientes);
 a.equal(f.read(r.id,'archives'),null);
});
test('conflicto posterior conserva recibo pero impide acreditar un archivo alterado',async t=>{
 const f=await setup(t),h=f.connect().host,r=await preview(h),receipt=await h.send('confirm',r);
 const vault=path.join(f.directory,'vault'),destination=path.join(f.directory,'review');
 fs.truncateSync(path.join(vault,receipt.backupHash+'.sqlite'),8);
 await a.rejects(h.send('backup',r));
 a.deepEqual(await h.send('resolve',r),receipt);
 a.throws(()=>restore({mode:'v4-fictional',vault,destination,receipt,uid:'u'}));
 a.equal(fs.existsSync(destination),false);
});


function sharedContact(raw){
 const shared={telefono:'0000001234',email:'contacto@example.invalid'};
 for(const key of ['principal','segunda','otro'])Object.assign(raw.clientes[key],shared);
 Object.assign(raw.clientes.otro,{activo:true,activoRevision:9,dir:'Local ajeno'});
 raw.clientes_unificados.grupo2={esquema:1,principalLegacyFbKey:'otro',nombre:'Otro',legacyFbKeys:['otro'],
  cantidadSedes:1,sedes:{sede_otro:{legacyFbKey:'otro',legacyId:'700',direccion:'Local ajeno',activo:true}}};
 raw.clientes_unificados_indice.otro={clienteKey:'grupo2',sedeKey:'sede_otro'};
}
function reconnect(f,events,interrupt){
 const {host}=f.connect('u',interrupt);
 const journal=path.join(f.directory,'intento.json');
 const storage={
  getItem(slot){
   if(!fs.existsSync(journal))return null;
   const saved=JSON.parse(fs.readFileSync(journal,'utf8'));
   a.equal(saved.slot,slot);
   return saved.value;
  },
  setItem(slot,value){fs.writeFileSync(journal,JSON.stringify({slot,value}),{flag:'wx',flush:true});},
  removeItem(slot){a.ok(this.getItem(slot));fs.unlinkSync(journal);}
 };
 const api=create({...host,storage,send(action,data){
  events.push(action);
  if(action==='confirm'||action==='cancel')a.deepEqual(JSON.parse(fs.readFileSync(journal,'utf8')).value,JSON.stringify(data));
  return host.send(action,data);
 }});
 return {api,close(){api.dispose();host.close();}};
}
for(const stage of ['committed','staged'])test('controlador con diario en disco y contacto compartido · '+stage,async t=>{
 const f=await setup(t,false,undefined,sharedContact),events=[];
 const first=reconnect(f,events,s=>{if(s===stage)throw Error('interrupción de ensayo');});
 const db=path.join(f.directory,'client-coordinator.sqlite'),before=rows(db);
 const raw=f.state.sisventas;
 const request=first.api.request(group);
 const review=await first.api.preview(request);
 a.equal(review.counts.credenciales,2);
 a.equal(raw.clientes.principal.activo,false);a.equal(raw.clientes.segunda.activo,false);
 const task=first.api.confirm(review);
 a.equal(first.api.confirm(review),task);
 a.equal((await task).status,'unknown');
 a.deepEqual(first.api.pending(),ticket(review));
 first.close();
 const second=reconnect(f,events);
 a.deepEqual(second.api.pending(),ticket(review));
 const result=await second.api.cancel(second.api.pending());
 a.equal(second.api.pending(),null);
 second.close();
 const third=reconnect(f,events);
 a.equal(third.api.pending(),null);
 a.deepEqual(await third.api.resolve(ticket(review)),result);
 if(stage==='staged'){
  a.equal(result.status,'cancelled');
  a.deepEqual(events,['preview','confirm','resolve','cancel','resolve']);
  a.equal(f.read(review.id,'archives'),null);
  a.equal(f.read('sv_labor_receipts/'+review.id),null);
  a.deepEqual(rows(db),before);
 }else{
  a.equal(result.status,'committed');
  a.deepEqual(await third.api.backup(result),result);
  a.deepEqual(events,['preview','confirm','resolve','resolve','backup']);
  const active=rows(db);
  a.equal(active.filter(r=>r.k.startsWith('sv_labor_receipts/')).length,1);
  a.deepEqual(f.read('sisventas/clientes'),{otro:raw.clientes.otro});
  a.deepEqual(f.read('sisventas/clientes_unificados'),{grupo2:raw.clientes_unificados.grupo2});
  a.deepEqual(f.read('sisventas/clientes_unificados_indice'),{otro:raw.clientes_unificados_indice.otro});
  a.deepEqual(f.read('sisventas/credencialesPorCliente'),{otro:raw.credencialesPorCliente.otro});
  a.deepEqual(f.read('sisventas/ventas'),raw.ventas);
  const expected={};
  apply(expected,require('../cotizador/client-account-directory').prepare({
   clients:{otro:raw.clientes.otro},index:{otro:raw.clientes_unificados_indice.otro},
   structures:{grupo2:raw.clientes_unificados.grupo2}
  }));
  const norm=require('../cotizador/payment-membership-index').normalizeRtdb;
  a.deepEqual(norm(f.read('sv_client_accounts').v1.directory),norm(expected.sv_client_accounts.v1.directory));
  const recovered=restore({mode:'v4-fictional',vault:path.join(f.directory,'vault'),
   destination:path.join(f.directory,'recuperado'),receipt:result,uid:'u'});
  a.deepEqual(rows(recovered),before);
  a.deepEqual(rows(db),active);
 }
 third.close();
});
