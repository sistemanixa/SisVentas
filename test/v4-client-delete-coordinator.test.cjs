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
async function setup(t,linked=false,prepare=()=>{}){
 const f=fixture(),raw={};
 for(const name of ['clientes','clientes_unificados','clientes_unificados_indice'])raw[name]=f.row(name);
 for(const k of ['principal','segunda']){
  Object.assign(raw.clientes[k],{activo:false,activoRevision:2});
  f.group.sedes['sede_'+k].activo=false;
 }
 raw.ventas={v:{id:'V1',clienteFbKey:linked?'segunda':'otro',total:500,responsableUid:'u',fecha:'2026-11-01'}};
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
 return {connect,read,state};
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
