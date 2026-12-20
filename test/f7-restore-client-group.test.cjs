'use strict';
const a=require('node:assert/strict');
const {generateKeyPairSync}=require('node:crypto');
const {createCoordinatedBackend}=require('./helpers/coordinated-backend.cjs');
const {apply}=require('./helpers/labor-ui-flow.cjs');
const {setup,open}=require('./helpers/client-shared-tree.cjs');
const {test}=require('node:test');
const {digest}=require('../cotizador/labor-guard');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {DatabaseSync}=require('node:sqlite');
const {checkOwners,key}=require('./helpers/f4-group-contract.cjs');
async function fixture(t,change=()=>{},control){
 const env={FIREBASE_DATABASE_EMULATOR_HOST:'127.0.0.1:9909',SV_JOINT_EXCLUSIVE:'demo-joint-00000000-0007'};
 for(const [name,value] of Object.entries(env)){
  const old=process.env[name];process.env[name]=value;
  t.after(()=>{if(old===undefined)delete process.env[name];else process.env[name]=old;});
 }
 let image=null,writes=0;
 async function request(url,init){
  if(init.method==='PUT'){
   a.equal(init.headers['If-Match'],String(writes));
   image=JSON.parse(init.body);writes++;
  }else a.equal(init.method??'GET','GET');
  return Response.json(image,{headers:{etag:String(writes)}});
 }
 const sale={id:'V1',clienteFbKey:'c',total:242,responsableUid:'u',fecha:'2026-11-04'};
 const input={ventas:{s:sale}};
 input.pagos={p:{ventaFbKey:'s',monto:12,comprobanteRef:'shared'},q:{ventaFbKey:'s',monto:30,comprobanteAdjunto:{refKey:'shared'}}};
 input.cobros_adjuntos={shared:{archivo:'ficticio'}};
 const members=['demoMain','demoSecond','demoKeep'];
 input.clientes={c:{id:'C',nombre:'Otro'}};
 input.clientes_unificados_indice={};
 const group={esquema:1,nombre:'Grupo',principalLegacyFbKey:members[0],legacyFbKeys:members,cantidadSedes:3,sedes:{}};
 input.clientes_unificados={demoSites:group};
 for(const k of members){
  const sedeKey='sede_'+k;
  input.clientes[k]={id:k==='demoSecond'?'102':k,activo:false,activoRevision:2,nombre:'Grupo',dir:k,direccion:k,...(k===members[0]?{}:{clientePrincipalFbKey:members[0]})};
  input.clientes_unificados_indice[k]={clienteKey:'demoSites',sedeKey};
  group.sedes[sedeKey]={legacyFbKey:k,legacyId:input.clientes[k].id,activo:false,direccion:k};
 }
 for(const k of [...members,'c'])Object.assign(input.clientes[k],{telefono:'0000001234',email:'contacto@example.invalid'});
 const {state:s}=await createCoordinatedBackend(input);
 s.sv_permisos={admin:{indiceRevision:1,indiceVersion:2,indiceModulos:{venta:true,presupuesto:true,clientes:true,ordentrabajo:true},
  acciones:{clientes:{editar:true,eliminar:true},ot:{editar:true,editarDatosAdministrativos:true},ventas:{crear:true},presupuestos:{editar:true}}}};
 s.sisventas.config.stockFlow={ready:true,cutId:'fixture-cut'};
 s.sv_record_list_config={schema:1,ready:true};
 s.sv_access_resets={u:{version:1}};
 const financial=await require('../cotizador/sale-financial-dependencies-model').prepare({
  ventas:s.sisventas.ventas,gastos:{},ctaemp:{},comisiones_generacion:{},sv_commission_generation:{}},{generation:'demo'});
 apply(s,financial.patch);
 await setup(s);
 const current=()=>({uid:'u',svAccessVersion:1});
 const keys=Object.fromEntries(['receipt','annul','delivery','undoDelivery','clientAddress','clientDelete'].map(k=>[k,generateKeyPairSync('ed25519')]));
 const publicKeys=Object.fromEntries(Object.entries(keys).map(([p,k])=>[p,k.publicKey]));

 const manifest=(owner,count)=>({owner,count,exclusive:true,revision:'a'.repeat(64)});
 s.sisventas.credencialesPorCliente={demoMain:manifest('demoMain',1),c:manifest('c',1)};
 s.sisventas.credenciales={'102':manifest('demoSecond',2),C:manifest('c',1)};
 change(s.sisventas);
 const identity={uid:'u',authUid:'u',sessionId:'sess',accessVersion:1};
 const session=()=>structuredClone(identity);
 const authority=control&&require('./helpers/f4-group-authority.cjs').createAuthority({
  kind:'v4-fictional',request:(url,init)=>control.call(request,url,init,identity),current,publicKeys,session});
 const lab=authority?.lab??require('./helpers/shared-rtdb-lab.cjs').createLab({request,current,publicKeys});
 await lab.seed(s);
 const before=await lab.read();
 if(control)control.connect=()=>require('./helpers/f4-group-authority.cjs').connect(authority,keys.clientDelete);
 const operator=(channel=lab)=>open({kind:'v4-fictional',lab:channel,current,pairs:keys,session});
 return {lab,before,operator,writes:()=>writes};
}
// Sólo se crea una copia independiente. El lector de recuperación no recibe ningún escritor.
async function restoreCopy({api,recover},ticket,file){
 a.equal(ticket.clientKey,key);
 const status=await api.recover(ticket);
 a.equal(status.status,'committed');a.equal(status.operationId,ticket.id);
 const backup=await api.backup(ticket);
 const entry=await recover(ticket.id);
 a.deepEqual(entry.backup,backup);
 a.equal(entry.receipt.digest,ticket.hash);
 a.equal(entry.receipt.actorUid,ticket.actor.uid);
 a.deepEqual(entry.receipt.result,{operationId:ticket.id,counts:ticket.counts});
 a.equal(digest(backup),ticket.source);
 const {child}=require('../cotizador/labor-guard');
 const {roots}=require('../cotizador/local-admin-delete-plan-v4');
 checkOwners(Object.fromEntries(roots.map(k=>[k,child(backup,k.split('/'))??{}])));
 fs.closeSync(fs.openSync(file,'wx'));
 const db=new DatabaseSync(file);
 try{
  db.exec('CREATE TABLE recovered(id TEXT PRIMARY KEY,revision INTEGER,receipt TEXT,tree TEXT)');
  db.prepare('INSERT INTO recovered VALUES(?,?,?,?)').run(ticket.id,ticket.revision,JSON.stringify(entry.receipt),JSON.stringify(backup));
 }finally{db.close();}
}
function readCopy(file,ticket){
 const db=new DatabaseSync(file,{readOnly:true});
 try{
  a.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
  const row=db.prepare('SELECT * FROM recovered WHERE id=?').get(ticket.id);
  a.equal(row.revision,ticket.revision);
  const tree=JSON.parse(row.tree),receipt=JSON.parse(row.receipt);
  a.equal(receipt.digest,ticket.hash);a.equal(receipt.result.operationId,ticket.id);
  a.equal(digest(tree),ticket.source);
  return tree;
 }finally{db.close();}
}
test('F7 · recuperar corte V2 sin publicar ni modificar al cliente con contacto común',async t=>{
 const f=await fixture(t),api=f.operator(),lab=f.lab;
 const prior=await api.prepareDelete({clientKey:'demoDelete'});
 await api.confirm(prior);
 const before=await lab.read(),ticket=await api.prepareManifestGroup();
 a.equal(ticket.revision,2);
 await api.confirm(ticket);
 const live=await lab.read();
 a.equal(live.revision,3);a.equal(f.writes(),3);
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'f7-demo-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'restored.sqlite');
 const {recover,backup}=f.operator();
 const reader={api:{recover,backup},recover:lab.recover};
 await a.rejects(restoreCopy(reader,{...ticket,source:prior.source},file));
 await a.rejects(restoreCopy({...reader,recover:()=>lab.recover(prior.id)},ticket,file));
 a.equal(fs.existsSync(file),false);
 await restoreCopy(reader,ticket,file);
 await a.rejects(restoreCopy(reader,ticket,file),{code:'EEXIST'});
 const tree=readCopy(file,ticket);
 a.deepEqual(tree,before.data);
 const raw=tree.sisventas,active=live.data.sisventas;
 a.equal(raw.clientes.demoDelete,undefined);
 a.equal(raw.clientes_unificados.demoSites.principalLegacyFbKey,'demoMain');
 for(const k of ['demoMain','demoSecond','demoKeep']){
  a.equal(raw.clientes[k].telefono,raw.clientes.c.telefono);
  a.equal(raw.clientes[k].email,raw.clientes.c.email);
  const link=raw.clientes_unificados_indice[k];
  a.equal(raw.clientes_unificados.demoSites.sedes[link.sedeKey].legacyId,raw.clientes[k].id);
  a.equal(active.clientes[k],undefined);
 }
 a.equal(raw.credenciales['102'].owner,'demoSecond');
 a.equal(raw.credencialesPorCliente.demoMain.owner,'demoMain');
 a.deepEqual(active.clientes.c,raw.clientes.c);
 a.deepEqual(active.credenciales.C,raw.credenciales.C);
 a.deepEqual(active.credencialesPorCliente.c,raw.credencialesPorCliente.c);
 for(const k of ['ventas','pagos','cobros_adjuntos'])a.deepEqual(active[k],raw[k]);
 tree.sisventas.clientes.c.nombre='sólo copia';
 a.deepEqual(readCopy(file,ticket),before.data);
 a.deepEqual(await lab.read(),live);a.equal(f.writes(),3);
});
for(const [reason,mutate,expected] of [
 ['alias duplicado',r=>r.clientes.c.id='102',{code:'SV_CLIENT_DELETE_REVIEW',reason:'client-alias'}],
 ['credencial compartida',r=>r.credenciales['102'].exclusive=false,{code:'ERR_ASSERTION',actual:false,expected:true}],
 ['credencial de tercero',r=>r.credencialesPorCliente.demoMain.owner='c',{code:'ERR_ASSERTION',actual:'c',expected:'demoMain'}]
])test('F7 · conservar sin borrar ni publicar ante '+reason,async t=>{
 const f=await fixture(t,mutate);
 await a.rejects(f.operator().prepareManifestGroup(),expected);
 a.deepEqual(await f.lab.read(),f.before);a.equal(f.writes(),1);
});

test('F4 autoridad · decisión única y constancia estable después de otra revisión',async t=>{
 const control={call:(request,...args)=>request(...args)};
 const f=await fixture(t,undefined,control);
 const api=control.connect(),r=await api.preview();
 a.equal((await api.resolve(r)).status,'prepared');
 await a.rejects(api.confirm({...r,revision:2}));
 a.equal(f.writes(),1);
 const receipt=await api.confirm(r);
 a.equal(receipt.cutId,2);
 a.equal(receipt.backupHash,digest(f.before.data));
 a.equal(receipt.receiptHash,digest((await f.lab.recover(r.id)).receipt));
 a.equal(f.writes(),2);
 const other=f.operator();
 await other.confirm(await other.prepareDelete({clientKey:'demoDelete'}));
 const fresh=control.connect();
 for(const method of ['resolve','backup','confirm'])a.deepEqual(await fresh[method](r),receipt);
 a.equal(f.writes(),3);
});

test('F4 autoridad · pérdida de respuesta tras única decisión con respaldo',async t=>{
 let lose=false,packet;
 const control={async call(request,url,init){
  const result=await request(url,init);
  if(lose&&init.method==='PUT'){
   packet=JSON.parse(init.body);
   lose=false;
   throw Error('Respuesta perdida');
  }
  return result;
 }};
 const f=await fixture(t,undefined,control),api=control.connect(),review=await api.preview();
 lose=true;
 const ack=await api.confirm(review);
 const entry=packet.archive[digest(review.id)];
 a.equal(entry.revision,ack.cutId);
 a.equal(packet.revision,ack.cutId);
 a.equal(entry.operationId,review.id);
 a.equal(entry.purpose,'clientDelete');
 a.deepEqual(JSON.parse(entry.backup),f.before.data);
 a.deepEqual(JSON.parse(entry.receipt),packet.data.sv_labor_receipts[review.id]);
 a.equal(packet.data.sisventas.clientes_unificados?.demoSites,undefined);
 a.deepEqual(packet.data.sisventas.clientes.c,f.before.data.sisventas.clientes.c);
 a.deepEqual(await control.connect().resolve(review),ack);
 a.equal(f.writes(),2);
});
test('F4 autoridad · la sesión rota durante la lectura condicional del receptor',async t=>{
 let reads=0,armed=false;
 const control={async call(request,url,init,identity){
  const response=await request(url,init);
  if(armed&&init.method!=='PUT'&&++reads===2)identity.sessionId='otra';
  return response;
 }};
 const f=await fixture(t,undefined,control),api=control.connect(),review=await api.preview();
 armed=true;
 await a.rejects(api.confirm(review),{code:'F4_REVIEW'});
 a.equal(reads,2);
 await a.rejects(control.connect().backup(review),{code:'F4_REVIEW'});
 a.equal(f.writes(),1);
});
test('F4 autoridad · revisión superada y conflicto condicional conservan el grupo',async t=>{
 let reject=false,conflicts=0;
 const control={call(request,url,init){
  if(reject&&init.method==='PUT'){conflicts++;return new Response(null,{status:412});}
  return request(url,init);
 }};
 const f=await fixture(t,undefined,control),api=control.connect(),review=await api.preview();
 reject=true;
 await a.rejects(api.confirm(review),{code:'F4_REVIEW'});
 a.equal(conflicts,1);
 a.deepEqual(await f.lab.read(),f.before);
 reject=false;
 const other=f.operator();
 await other.confirm(await other.prepareDelete({clientKey:'demoDelete'}));
 await a.rejects(api.confirm(review),{code:'F4_REVIEW'});
 await a.rejects(api.resolve(review),{code:'F4_REVIEW'});
 a.equal(await f.lab.recover(review.id),null);
 a.equal(f.writes(),2);
});
test('F4 autoridad · respaldo alterado impide entregar constancia',async t=>{
 let corrupt=false;
 const control={async call(request,url,init){
  const response=await request(url,init);
  if(!corrupt)return response;
  const copy=await response.json();
  Object.values(copy.archive)[0].backup='{}';
  return Response.json(copy,{headers:response.headers});
 }};
 const f=await fixture(t,undefined,control),api=control.connect(),review=await api.preview();
 const ack=await api.confirm(review);
 corrupt=true;
 await a.rejects(api.backup(review),e=>e.code==='F4_REVIEW'&&!e.message.includes('demoMain'));
 corrupt=false;
 a.deepEqual(await api.backup(review),ack);
 a.equal(f.writes(),2);
});
