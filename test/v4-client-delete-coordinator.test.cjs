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
async function setup(t,linked=false,prepare=()=>{},prepareClients=()=>{},vault){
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
 await prepare(state);let seed={kind:'v4-fictional',data:state};
 const rows=new Map(),storage={getItem:k=>rows.get(k)??null,setItem:(k,v)=>rows.set(k,v),removeItem:k=>rows.delete(k)};
 function connect(uid='u',checkpoint){
  const user={uid,authUid:uid,role:'admin',active:true,permissionRevision:1,impersonating:false,accessVersion:1,sessionId:'sess'};
  const host=open({mode:'v4-fictional',directory,vault,session:()=>user,seed,checkpoint});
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


test('árbol demo compartido · dos cortes recuperables y bóveda independiente',async t=>{
 const vault=fs.mkdtempSync(path.join(os.tmpdir(),'demo-separate-vault-'));
 t.after(()=>fs.rmSync(vault,{recursive:true,force:true}));
 const {addClients}=require('./helpers/client-shared-seed.cjs');
 const {digest}=require('../cotizador/labor-guard');
 const f=await setup(t,false,async state=>{
  state.sv_record_list_config={schema:1,ready:true};
  await addClients(state);
 },raw=>{
  sharedContact(raw);
  raw.pagos={p:{ventaFbKey:'v',monto:12,comprobanteRef:'shared'},q:{ventaFbKey:'v',monto:30,comprobanteAdjunto:{refKey:'shared'}}};
  raw.cobros_adjuntos={shared:{archivo:'ficticio'}};
 },vault);
 const db=path.join(f.directory,'client-coordinator.sqlite'),events=[];
 const first=reconnect(f,events),parallel=f.connect('v').host;
 const before=rows(db),obsolete=await preview(parallel);
 const protectedKeys=['sisventas/ventas','sisventas/pagos','sisventas/cobros_adjuntos','sisventas/ordenes_trabajo',
  'sisventas/listados_resumen','sv_client_history','sv_sale_financial_dependencies','sv_sale_delete_relations','sv_commercial_pages'];
 const preserved=protectedKeys.map(k=>f.read(k));
 a.ok(preserved.every(Boolean));
 function directoryParity(){
  const expected={};
  apply(expected,require('../cotizador/client-account-directory').prepare({
   clients:f.read('sisventas/clientes'),index:f.read('sisventas/clientes_unificados_indice'),
   structures:f.read('sisventas/clientes_unificados')
  }));
  const norm=require('../cotizador/payment-membership-index').normalizeRtdb;
  a.deepEqual(norm(f.read('sv_client_accounts').v1.directory),norm(expected.sv_client_accounts.v1.directory));
 }
 directoryParity();
 const review=await first.api.preview(first.api.request(site('segunda')));
 const one=await first.api.confirm(review);
 a.equal(one.status,'committed');
 const middle=rows(db);
 a.equal((await parallel.send('confirm',obsolete)).status,'stale');
 a.equal(f.read(obsolete.id,'archives'),null);
 a.equal(f.read('sv_labor_receipts/'+obsolete.id),null);
 a.deepEqual(rows(db),middle);
 a.ok(f.read('sisventas/clientes').principal);
 a.equal(f.read('sisventas/clientes').segunda,undefined);
 directoryParity();
 a.deepEqual(protectedKeys.map(k=>f.read(k)),preserved);
 first.close();parallel.close();
 const second=reconnect(f,events,s=>{if(s==='committed')throw Error('acuse perdido');});
 const next=await second.api.preview(second.api.request(group));
 a.equal(f.read(next.id,'reviews').cutId,one.cutId);
 const pending=second.api.confirm(next);
 a.equal(pending,second.api.confirm(next));
 a.equal((await pending).status,'unknown');
 second.close();
 const recovered=reconnect(f,events),two=await recovered.api.resolve();
 a.equal(two.status,'committed');a.notEqual(one.cutId,two.cutId);
 a.equal(f.read('head','meta'),two.cutId);
 a.deepEqual(events,['preview','confirm','preview','confirm','resolve']);
 const active=rows(db);
 a.equal(active.filter(r=>r.k.startsWith('sv_labor_receipts/')).length,2);
 directoryParity();
 a.deepEqual(protectedKeys.map(k=>f.read(k)),preserved);
 a.equal(f.read('sisventas/clientes_unificados').grupo1,undefined);
 for(const k of ['otro','demoAddr','demoDelete']){
  a.deepEqual(f.read('sisventas/clientes')[k],f.state.sisventas.clientes[k]);
  a.deepEqual(f.read('sisventas/clientes_unificados_indice')[k],f.state.sisventas.clientes_unificados_indice[k]);
 }
 a.deepEqual(f.read('sisventas/credencialesPorCliente').otro,f.state.sisventas.credencialesPorCliente.otro);
 for(const receipt of [one,two]){
  a.deepEqual(await recovered.api.backup(receipt),receipt);
  const saved=f.read(receipt.id,'archives'),review=f.read(receipt.id,'reviews');
  a.equal(digest(saved.originals),review.sourceHash);
  a.equal(digest(review),receipt.reviewHash);
  a.equal(digest(f.read('sv_labor_receipts/'+receipt.id)),receipt.receiptHash);
  fs.writeFileSync(path.join(vault,receipt.id+'.json'),JSON.stringify(receipt),{flag:'wx',flush:true});
 }
 recovered.close();
 a.equal(fs.readdirSync(vault).filter(k=>k.endsWith('.sqlite')).length,2);
 a.deepEqual(rows(db),active);
 const saved=fs.readFileSync(db);
 fs.renameSync(db,db+'.offline');
 const fromDisk=id=>JSON.parse(fs.readFileSync(path.join(vault,id+'.json'),'utf8'));
 const options={mode:'v4-fictional',vault,uid:'u'};
 a.throws(()=>restore({...options,receipt:{...fromDisk(two.id),backupHash:one.backupHash},destination:path.join(vault,'mixed')}));
 for(const [receipt,image] of [[two,middle],[one,before]]){
  const copy=restore({...options,receipt:fromDisk(receipt.id),destination:path.join(vault,receipt.cutId)});
  a.deepEqual(rows(copy),image);
 }
 a.equal(fs.existsSync(db),false);
 a.deepEqual(fs.readFileSync(db+'.offline'),saved);
});

test('árbol demo compartido · una OT vinculada impide la baja de su grupo',async t=>{
 const f=await setup(t,false,require('./helpers/client-shared-seed.cjs').addClients,sharedContact);
 const h=f.connect().host,db=path.join(f.directory,'client-coordinator.sqlite');
 const before=rows(db);
 a.equal(f.read('sisventas/ordenes_trabajo').demoOrder.clienteFbKey,'demoAddr');
 await a.rejects(preview(h,{scope:'grupo',groupKey:'demoAddrGroup'}),{code:'SV_CLIENT_DELETE_REVIEW'});
 a.deepEqual(rows(db),before);
 a.equal(f.read('head','meta'),null);
 a.equal(fs.existsSync(path.join(f.directory,'vault')),false);
});

// F4: montar el puerto únicamente en el contexto aislado del ensayo.
async function f4View(t,options={}){
 const f=await setup(t),{host,user}=f.connect(),vm=require('node:vm');
 const {source,index}=require('./helpers/active-app').readActiveApp();
 const file=path.join(f.directory,'client-coordinator.sqlite'),before=rows(file);
 const messages=[],questions=[],events=[],journal=new Map();
 let loading=0,receipt;
 const ctx=vm.createContext({fbDB:{},currentUserUid:user.uid,location:{hash:'#clientes'},
  esAdmin:()=>user.role==='admin',tienePermiso:k=>k==='clientes.eliminar'&&user.role==='admin',
  svCapturarContextoOperacion:()=>()=>user.role==='admin'&&user.active,
  notify:m=>messages.push(m),svAlert:m=>messages.push(m),
  svConfirm:async m=>{questions.push(m);return options.ask?options.ask(user):true;},
  SisVentas:{carga:{mostrar(){loading++;return ()=>loading--;}}}});
 vm.runInContext('globalThis.window=globalThis',ctx);
 for(const name of ['admin-delete-controller','client-group-review']){
  const script='js/core/v4/'+name+'.js';
  a.ok(index.includes('./'+script));
  vm.runInContext(fs.readFileSync(path.join(__dirname,'..',script),'utf8'),ctx);
 }
 for(const [start,end] of [['var _clientesIndicePorClave','function clienteTelefono('],
  ['async function revisarBorradoClienteV4(','function eliminarClienteDesdeHistorial(']]){
  const i=source.indexOf(start),j=source.indexOf(end,i);
  a.ok(i>=0&&j>i);vm.runInContext(source.slice(i,j),ctx);
 }
 function refresh(){
  ctx.clientesData=Object.entries(f.read('sisventas/clientes')||{}).map(([fbKey,c])=>({...c,fbKey}));
  ctx.clientesUnificadosIndice=f.read('sisventas/clientes_unificados_indice')||{};
  ctx.clientesUnificadosData=f.read('sisventas/clientes_unificados')||{};
  ctx.invalidarCacheClientes();ctx.reconstruirCacheClientes();
 }
 refresh();
 ctx.SVClientGroupPort={...host,db:ctx.fbDB,
  storage:{getItem:k=>journal.get(k)??null,setItem:(k,v)=>journal.set(k,v),removeItem:k=>journal.delete(k)},
  async send(action,data){
   events.push(action);
   const result=await host.send(action,structuredClone(data));
   if(action==='preview'&&options.counts)return {...result,counts:{...result.counts,...options.counts}};
   if(result.status==='committed')receipt=result;
   if(action==='confirm'&&options.loseAck)throw Error('acuse perdido');
   return result;
  },
  async reload(){events.push('reload');if(options.failReload)throw Error('vista');refresh();}};
 async function click(cid,alcance){
  await ctx.eliminarCliente({dataset:{cid,alcance}});
  a.equal(loading,0);
 }
 function verifyRestore(expected=before){
  const active=rows(file);
  const recovered=restore({mode:'v4-fictional',vault:path.join(f.directory,'vault'),
   destination:path.join(f.directory,'f4-review'),receipt,uid:user.uid});
  a.deepEqual(rows(recovered),expected);
  a.deepEqual(rows(file),active);
 }
 return {f,ctx,click,messages,events,questions,journal,verifyRestore,before,live:()=>rows(file)};
}
for(const cid of ['principal','segunda','grupo'])test('F4 · puerto explícito y restauración '+cid,async t=>{
 const v=await f4View(t),group=cid==='grupo';
 a.equal(v.ctx.clientesData.filter(c=>c.activo===false).length,2);
 await v.click(group?'principal':cid,group?'grupo':'domicilio');
 a.deepEqual(v.events,['preview','confirm','reload'],v.messages.join(' '));
 a.equal(v.questions.length,1);
 a.ok(v.questions[0].includes('Credenciales a eliminar: '+(group?2:1)));

 for(const [i,key] of ['principal','segunda'].entries()){
  a.equal(v.questions[0].includes('Lugar '+i),group||key===cid);
  a.equal(!!v.ctx.clientesUnificadosIndice[key]?.sedeKey,!group&&key!==cid);
 }
 const survivor=cid==='principal'?'segunda':'principal';
 a.deepEqual(v.ctx.clientesData.map(c=>c.fbKey),group?['otro']:cid==='principal'?['principal','segunda','otro']:['principal','otro']);
 if(!group){
  a.equal(v.ctx.clientesData[0].activo,false);
  a.equal(v.ctx.clienteRaizRegistro(v.ctx.clientesData.find(c=>c.fbKey===survivor)).fbKey,'principal');
  a.equal(v.ctx.clientesUnificadosData.grupo1.principalLegacyFbKey,'principal');
  a.equal(v.ctx.clientesUnificadosData.grupo1.cantidadSedes,1);
  if(cid==='principal'){
   a.equal(v.ctx.clientesUnificadosIndice.principal.sinDomicilio,true);
   a.equal(v.ctx.clientesData[0].dir,undefined);
  }
 }else a.equal(v.ctx.clientesUnificadosData.grupo1,undefined);
 const current=v.f.read('sisventas/credencialesPorCliente'),legacy=v.f.read('sisventas/credenciales');
 a.equal(!!current.principal,cid==='segunda');a.equal(!!legacy?.['102'],cid==='principal');
 a.deepEqual(current.otro,v.f.state.sisventas.credencialesPorCliente.otro);
 a.deepEqual(v.f.read('sisventas/ventas'),v.f.state.sisventas.ventas);
 a.equal(v.journal.size,0);v.verifyRestore();
});
test('F4 · rol retirado durante la pregunta',async t=>{
 const v=await f4View(t,{ask:user=>{user.role='administrativo';return true;}});
 await v.click('principal','grupo');
 a.equal(v.questions.length,1);a.deepEqual(v.events,['preview']);
 a.deepEqual(v.live(),v.before);a.equal(v.messages.some(m=>m.includes('confirmada')),false);
});
test('F4 · recuperación desde la vista tras perder acuse',async t=>{
 const v=await f4View(t,{loseAck:true});
 await v.click('principal','grupo');
 a.equal(v.journal.size,1);a.equal(v.ctx.clientesData.length,3);
 await v.click('principal','grupo');
 a.deepEqual(v.events,['preview','confirm','resolve','reload']);
 a.equal(v.questions.length,1);a.equal(v.ctx.clientesData.length,1);a.equal(v.journal.size,0);
 v.verifyRestore();
});
test('F4 · refresco fallido requiere actualizar la vista',async t=>{
 const v=await f4View(t,{failReload:true});
 await v.click('segunda','domicilio');
 a.deepEqual(v.events,['preview','confirm','reload']);
 a.match(v.messages.at(-1),/Actualizá la lista/);
 a.equal(v.ctx.clientesData.length,3);a.equal(v.f.read('sisventas/clientes').segunda,undefined);
 v.verifyRestore();
});


test('F4 · grupo después de retirar la dirección principal',async t=>{
 const v=await f4View(t);
 await v.click('principal','domicilio');
 const first=v.live();
 await v.click('principal','grupo');
 a.deepEqual(v.events,['preview','confirm','reload','preview','confirm','reload'],v.messages.join(' '));
 a.equal(v.questions.length,2);
 a.match(v.questions[1],/Ficha principal sin domicilio/);
 a.match(v.questions[1],/Lugar 1/);a.doesNotMatch(v.questions[1],/Lugar 0|Sin dirección/);
 a.match(v.questions[1],/Credenciales a eliminar: 1/);
 a.deepEqual(v.ctx.clientesData.map(c=>c.fbKey),['otro']);
 a.deepEqual(v.f.read('sisventas/credencialesPorCliente').otro,v.f.state.sisventas.credencialesPorCliente.otro);
 v.verifyRestore(first);
});
test('F4 · rechazar grupo desde sede secundaria y puerto de otra base',async t=>{
 const v=await f4View(t);
 await v.click('segunda','grupo');
 v.ctx.SVClientGroupPort.db={};
 await v.click('principal','grupo');
 a.deepEqual(v.events,[]);a.equal(v.questions.length,0);a.deepEqual(v.live(),v.before);
});
test('F4 · raíz sin sedes sólo se puede retirar como grupo',async t=>{
 const v=await f4View(t);
 await v.click('principal','domicilio');
 await v.click('segunda','domicilio');
 const cut=v.live();
 a.equal(v.ctx.clientesUnificadosData.grupo1.cantidadSedes,0);
 await v.click('principal','domicilio');
 a.equal(v.events.length,6);a.deepEqual(v.live(),cut);
 await v.click('principal','grupo');
 a.equal(v.questions.length,3);
 a.match(v.questions[2],/Ficha principal sin domicilio/);
 a.doesNotMatch(v.questions[2],/Lugar|Sin dirección/);
 a.deepEqual(v.ctx.clientesData.map(c=>c.fbKey),['otro']);
 v.verifyRestore(cut);
});
for(const counts of [{clientes:1},{clientes:3},{domicilios:1},{domicilios:3}]){
 test('F4 · cancelar diferencias de recuento '+JSON.stringify(counts),async t=>{
  const v=await f4View(t,{counts});
  await v.click('principal','grupo');
  a.deepEqual(v.events,['preview','cancel']);
  a.equal(v.questions.length,0);a.deepEqual(v.live(),v.before);
 });
}
test('F4 · indicador sin domicilio incompatible con sede o dirección',async t=>{
 const v=await f4View(t);
 v.ctx.clientesUnificadosIndice.principal.sinDomicilio=true;
 await v.click('principal','grupo');
 a.deepEqual(v.events,[]);a.deepEqual(v.live(),v.before);
});

// F4/F7. Segunda conexión a la base ficticia para modelar una edición concurrente.
const f47Digest=require('../cotizador/labor-guard').digest;
const f47File=f=>path.join(f.directory,'client-coordinator.sqlite');
function f47Edit(file,key,edit){
 const db=new DatabaseSync(file);
 try{
  const row=db.prepare('SELECT body,hash FROM records WHERE k=?').get(key);
  const data=JSON.parse(row.body);a.equal(f47Digest(data),row.hash);
  edit(data);
  a.equal(db.prepare('UPDATE records SET body=?,hash=? WHERE k=? AND hash=?')
   .run(JSON.stringify(data),f47Digest(data),key,row.hash).changes,1);
 }finally{db.close();}
}
const f47Faults=[
 ['sede sin enlace','sisventas/clientes_unificados_indice',x=>delete x.segunda],
 ['propietario actual','sisventas/credencialesPorCliente',x=>x.principal.demoA.owner='otro'],
 ['propietario legacy','sisventas/credenciales',x=>x['102'].demoB.owner='otro'],
 ['identidad de marcador renovada','sisventas/credenciales',x=>{x['102'].nuevo=x['102'].demoB;delete x['102'].demoB;}],
 ['revocación del perfil','sv_chat_roles',x=>x.u.activo=false],
 ['revisión de acceso retirada','sv_access_resets',x=>x.u.required=true]
];
for(const [i,[name,key,change]] of f47Faults.entries())test('F47 · cambio posterior a preview · '+name,async t=>{
 const f=await setup(t),{host}=f.connect(),r=await preview(host);
 const file=f47File(f);
 f47Edit(file,key,change);
 const latest=rows(file);
 const reason=['index','credential-marker','credential-marker','source','busy','busy'][i];
 await a.rejects(host.send('confirm',r),{code:i===0?'SV_CLIENT_DELETE_REVIEW':'SV_LOCAL_DELETE_REVIEW',reason});
 a.equal(host.current(),reason!=='busy');
 a.deepEqual(rows(file),latest);
 a.equal(f.read('sv_labor_receipts/'+r.id),null);
 a.equal(f.read('head','meta'),null);a.equal(f.read(r.id,'archives'),null);
 a.equal(fs.existsSync(path.join(f.directory,'vault')),false);
});
function f47Args(f,receipt,name){
 return {mode:'v4-fictional',vault:path.join(f.directory,'vault'),destination:path.join(f.directory,name),uid:'u',receipt};
}
test('F47 · verificar otra vez la copia antes de entregarla al operador',async t=>{
 const f=await setup(t),{host}=f.connect(),r=await preview(host);
 const receipt=await host.send('confirm',r),active=rows(f47File(f));
 const archive=f.read(r.id,'archives');
 const original=await host.send('backup',r);
 a.deepEqual(original,receipt);
 for(const [i,[,key,change]] of f47Faults.slice(0,4).entries()){
  const file=restore(f47Args(f,original,'scratch-'+i));
  const verified=rows(file);
  a.deepEqual(JSON.parse(verified.find(row=>row.k===key).body),archive.originals[key]);
  f47Edit(file,key,change);
  const db=new DatabaseSync(file,{readOnly:true});
  try{a.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');}finally{db.close();}

  const copyVault=path.join(f.directory,'copy-'+i);
  fs.mkdirSync(copyVault);
  fs.copyFileSync(file,path.join(copyVault,receipt.backupHash+'.sqlite'),fs.constants.COPYFILE_EXCL);
  const args={...f47Args(f,original,'reject-'+i),vault:copyVault};
  a.throws(()=>restore(args),{reason:'snapshot-proof'});
  a.equal(fs.existsSync(args.destination),false);
 }
 a.deepEqual(await host.send('backup',r),receipt);
 a.deepEqual(rows(f47File(f)),active);
});
test('F47 · sesión vencida tras leer respaldo · límite del restaurador offline',async t=>{
 const f=await setup(t),{host,user}=f.connect(),r=await preview(host);
 const receipt=await host.send('confirm',r),active=rows(f47File(f));
 a.deepEqual(await host.send('backup',r),receipt);
 user.sessionId='otra-sesion';
 a.equal(host.current(),false);
 await a.rejects(host.send('backup',r),{reason:'busy'});
 const args=f47Args(f,receipt,'offline-only');
 // El utilitario local valida el UID del archivo, no consulta sesiones.
 const copy=restore(args);
 a.equal(JSON.parse(rows(copy).find(row=>row.k==='sisventas/clientes').body).segunda.id,'102');
 a.deepEqual(rows(f47File(f)),active);
});

const {openTrial}=require('../cotizador/client-restore-trial-v4');
async function trialFixture(t,...options){
 const gates=[];
 t.after(()=>{for(const gate of gates)gate.close();});
 const f=await setup(t,...options);
 return {...f,gates};
}
function trial(f,user,checkpoint){
 const gate=openTrial({kind:'v4-fictional',directory:f.directory,session:()=>user,checkpoint});
 f.gates.push(gate);return gate;
}
test('F47 · recuperación autorizada de una copia independiente y de un solo uso',async t=>{
 const f=await trialFixture(t,false,undefined,sharedContact),{host,user}=f.connect();
 const r=await preview(host),before=rows(f47File(f));
 const receipt=await host.send('confirm',r),active=rows(f47File(f));
 const gate=trial(f,user),handle=await gate.prepare(r);
 const other=trial(f,f.connect('v').user);
 await a.rejects(other.prepare(r));await a.rejects(other.recover(handle));
 await a.rejects(gate.recover({...handle}));
 const copy=await gate.recover(handle);
 a.equal(copy.sourceCut,f.read(r.id,'reviews').cutId);a.equal(copy.id,r.id);a.equal(copy.revision,receipt.cutId);
 a.deepEqual(copy.records,Object.fromEntries(before.map(row=>[row.k,JSON.parse(row.body)])));
 copy.records['sisventas/clientes'].otro.nombre='copia';
 await a.rejects(gate.recover(handle));
 a.deepEqual(await host.send('backup',r),receipt);
 a.deepEqual(rows(f47File(f)),active);
});
for(const phase of ['antes','después'])for(const reason of ['sesión','revisión','perfil','permiso']){
 test('F47 · perder '+reason+' '+phase+' de copiar impide entregar',async t=>{
  const f=await trialFixture(t),{host,user}=f.connect(),r=await preview(host,site('segunda'));
  const receipt=await host.send('confirm',r);
  const advance=async()=>{
   if(reason==='sesión')user.sessionId='sesion-renovada';
   if(reason==='permiso')f47Edit(f47File(f),'sv_permisos',x=>x.admin.indiceRevision++);
   if(reason==='perfil')f47Edit(f47File(f),'sv_chat_roles',x=>x.u.activo=false);
   if(reason==='revisión'){
    const next=await preview(host);
    a.equal((await host.send('confirm',next)).status,'committed');
   }
  };
  let staged=0;
  const gate=trial(f,user,async()=>{staged++;if(phase==='después')await advance();});
  const handle=await gate.prepare(r);
  if(phase==='antes')await advance();
  await a.rejects(gate.recover(handle),e=>e.code==='SV_RESTORE_DENIED'&&!e.message.includes(f.directory)&&!e.path);
  a.equal(staged,phase==='antes'?0:1);await a.rejects(gate.recover(handle));
  a.equal(f.read('sisventas/clientes').segunda,undefined);
  a.equal(!!f.read('sisventas/clientes').principal,reason!=='revisión');
  a.equal(f.read('sv_labor_receipts/'+r.id).result.backupHash,receipt.backupHash);
  a.ok(fs.existsSync(path.join(f.directory,'vault',receipt.backupHash+'.sqlite')));
 });
}
test('F47 · una copia íntegra con referencia ajena rota queda retenida',async t=>{
 const f=await trialFixture(t,false,s=>{
  s.sisventas.clientes_unificados.grupo2.sedes.sede_otro.legacyId='incompatible';
 },sharedContact);
 const {host,user}=f.connect(),r=await preview(host);
 const receipt=await host.send('confirm',r),active=rows(f47File(f));
 a.deepEqual(await host.send('backup',r),receipt);
 let checked=false;
 const gate=trial(f,user,()=>{checked=true;}),handle=await gate.prepare(r);
 await a.rejects(gate.recover(handle),{code:'SV_RESTORE_DENIED'});
 a.equal(checked,false);
 a.deepEqual(rows(f47File(f)),active);
 a.deepEqual(await host.send('backup',r),receipt);
});

test('F47 · recuperación de dos cortes exige revisar cada uno con la revisión vigente',async t=>{
 const f=await trialFixture(t),{host,user}=f.connect();
 const first=await preview(host,site('segunda')),original=rows(f47File(f));
 const one=await host.send('confirm',first),middle=rows(f47File(f));
 const second=await preview(host),two=await host.send('confirm',second);
 const gate=trial(f,user);
 for(const [ref,expected] of [[first,original],[second,middle]]){
  const handle=await gate.prepare(ref);
  a.equal(handle.revision,two.cutId);
  a.equal(handle.sourceCut,ref===first?host.databaseId:one.cutId);
  const out=await gate.recover(handle);
  a.deepEqual(out.records,Object.fromEntries(expected.map(x=>[x.k,JSON.parse(x.body)])));
 }
 a.equal(f.read('head','meta'),two.cutId);
});
test('F47 · bóveda inaccesible no devuelve ruta privada',async t=>{
 const f=await trialFixture(t),{host,user}=f.connect(),r=await preview(host);
 const receipt=await host.send('confirm',r);
 const gate=openTrial({kind:'v4-fictional',directory:f.directory,vault:path.join(f.directory,'ausente'),session:()=>user});
 f.gates.push(gate);
 await a.rejects(gate.prepare(r),e=>e.code==='SV_RESTORE_DENIED'&&!e.path&&!e.message.includes(f.directory));
 a.deepEqual(await host.send('backup',r),receipt);
});

function f47Inventory(directory){
 return fs.readdirSync(directory,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name)).map(item=>{
  const entry=path.join(directory,item.name);
  if(item.isDirectory())return [item.name,f47Inventory(entry)];
  a.ok(item.isFile());
  return [item.name,require('node:crypto').createHash('sha256').update(fs.readFileSync(entry)).digest('hex')];
 });
}
for(const stage of ['reading','verified'])test('F47 · salida abrupta sin copia huérfana en '+stage,async t=>{
 const f=await trialFixture(t,false,undefined,sharedContact),{host,user}=f.connect();
 const ref=await preview(host),before=rows(f47File(f));
 const receipt=await host.send('confirm',ref);
 // El proceso hijo sólo ve su propio directorio temporal. Conservar el centinela anterior.
 const temp=path.join(f.directory,'temp'),existing=path.join(temp,'sv-f47-preexisting');
 fs.mkdirSync(existing,{recursive:true});
 fs.writeFileSync(path.join(existing,'sentinel.txt'),'fixture anterior',{flag:'wx'});
 const inventory=f47Inventory(f.directory);
 const script=`
  const {directory,user,ref,stage}=JSON.parse(process.argv[1]);
  const {openTrial}=require(process.argv[2]);
  const gate=openTrial({kind:'v4-fictional',directory,session:()=>user,
   onRead(){if(stage==='reading')process.exit(73);},
   checkpoint(name){if(stage==='verified'&&name==='verified')process.exit(74);}
  });
  (async()=>{
   const handle=await gate.prepare(ref);
   await gate.recover(handle);
   process.exit(4);
  })().catch(()=>process.exit(5));
 `;
 const child=require('node:child_process').spawnSync(process.execPath,['-e',script,
  JSON.stringify({directory:f.directory,user,ref,stage}),require.resolve('../cotizador/client-restore-trial-v4')],
  {env:{...process.env,TEMP:temp,TMP:temp,TMPDIR:temp},encoding:'utf8',timeout:15000});
 a.equal(child.status,stage==='reading'?73:74,child.stderr);
 a.equal(child.stdout,'');a.deepEqual(f47Inventory(f.directory),inventory);
 a.deepEqual(await host.send('backup',ref),receipt);
 const gate=trial(f,user),copy=await gate.recover(await gate.prepare(ref));
 a.deepEqual(copy.records,Object.fromEntries(before.map(row=>[row.k,JSON.parse(row.body)])));
 a.deepEqual(f47Inventory(f.directory),inventory);
});
test('F47 · error de lectura consume la revisión y no expone el archivo',async t=>{
 const f=await trialFixture(t),{host,user}=f.connect(),ref=await preview(host);
 const receipt=await host.send('confirm',ref),before=f47Inventory(f.directory);
 let reached=false;
 const gate=openTrial({kind:'v4-fictional',directory:f.directory,session:()=>user,
  onRead(){reached=true;throw Error(f.directory);}});
 f.gates.push(gate);
 const handle=await gate.prepare(ref);
 await a.rejects(gate.recover(handle),e=>e.code==='SV_RESTORE_DENIED'&&!e.path&&!e.message.includes(f.directory));
 a.ok(reached);await a.rejects(gate.recover(handle),{reason:'review'});
 a.deepEqual(await host.send('backup',ref),receipt);
 a.deepEqual(f47Inventory(f.directory),before);
});

for(const revoke of ['ninguna','required','version']){
 test('F47 dispositivo de reemplazo y acceso '+revoke,async t=>{
  const f=await setup(t,false,undefined,sharedContact),{host,user}=f.connect();
  const ref=await preview(host),before=rows(f47File(f));
  const receipt=await host.send('confirm',ref);
  host.close();
  const after=rows(f47File(f)),source=f47Inventory(f.directory);
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'f47-device-'));
  const vault=path.join(directory,'vault'),file=path.join(directory,'client-coordinator.sqlite');
  const options={kind:'v4-fictional',directory,vault,session:()=>user};
  try{
   fs.cpSync(path.join(f.directory,'vault'),vault,{recursive:true,errorOnExist:true,force:false});
   const inventory=f47Inventory(vault);
   // El respaldo anterior a la baja por sí solo no acredita la sesión actual.
   a.throws(()=>openTrial(options));
   a.equal(fs.existsSync(file),false);
   fs.copyFileSync(f47File(f),file,fs.constants.COPYFILE_EXCL);
   const replacement=open({mode:'v4-fictional',directory,vault,session:()=>user});
   try{
    a.deepEqual(await replacement.send('backup',ref),receipt);
    a.deepEqual(rows(file),after);
   }finally{replacement.close();}
   let verified=false;
   const gate=openTrial({...options,checkpoint:()=>{
    verified=true;
    if(revoke!=='ninguna')f47Edit(file,'sv_access_resets',x=>{
     if(revoke==='required')x.u.required=true;
     else x.u.version++;
    });
   }});
   try{
    const handle=await gate.prepare(ref);
    if(revoke==='ninguna'){
     const out=await gate.recover(handle);
     a.equal(out.revision,receipt.cutId);
     a.deepEqual(out.records,Object.fromEntries(before.map(row=>[row.k,JSON.parse(row.body)])));
     a.deepEqual(rows(file),after);
    }else{
     await a.rejects(gate.recover(handle),{code:'SV_RESTORE_DENIED'});
     await a.rejects(gate.prepare(ref));
     a.deepEqual(rows(file).filter(r=>r.k!=='sv_access_resets'),after.filter(r=>r.k!=='sv_access_resets'));
    }
    a.ok(verified);
    await a.rejects(gate.recover(handle));
   }finally{gate.close();}
   a.deepEqual(f47Inventory(vault),inventory);
   a.deepEqual(f47Inventory(f.directory),source);
  }finally{fs.rmSync(directory,{recursive:true,force:true});}
 });
}
