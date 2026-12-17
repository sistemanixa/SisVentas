'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const {join}=require('node:path'),{tmpdir}=require('node:os');
const fs=require('node:fs');
const {fixture,input}=require('./helpers/client-address-data.cjs');
const {connect}=require('./helpers/client-address-durable.cjs');
async function setup(t){
 const dir=fs.mkdtempSync(join(tmpdir(),'address-v4-')),file=join(dir,'trial.sqlite');
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const f=await fixture(),session=()=>f.session;
 const start=options=>connect(file,{session,...options});
 const db=start({initial:f.image});
 try{return {file,start,f,ticket:db.prepare(input),original:db.read()};}
 finally{db.close();}
}
for(const phase of ['planned','staged','committed'])test('domicilio y OT tras corte de proceso en '+phase,async t=>{
 const {file,start,f,ticket,original}=await setup(t);
 const child=spawnSync(process.execPath,['-e',`
  const {connect}=require('./helpers/client-address-durable.cjs');
  const [file,session,ticket,phase]=process.argv.slice(1);
  const db=connect(file,{session:()=>JSON.parse(session),checkpoint:p=>{if(p===phase)process.exit(73)}});
  db.confirm(JSON.parse(ticket)).catch(e=>{console.error(e);process.exitCode=1});`,
  file,JSON.stringify(f.session),JSON.stringify(ticket),phase],{cwd:__dirname,encoding:'utf8',timeout:30000});
 a.equal(child.status,73,child.stderr);
 const view=start({readOnly:true});
 try{
  const history=view.recover(input.clientKey);
  a.equal(history.length,1);
  a.deepEqual(history[0].ticket,ticket);
  const result=view.resolve(history[0].ticket),image=view.read();
  a.equal(result.status,history[0].status);
  a.deepEqual(view.resolve(ticket),result);
  if(phase!=='committed'){
   a.equal(result.status,'prepared');a.deepEqual(image,original);return;
  }
  a.equal(result.status,'committed');a.equal(result.id,ticket.id);
  const s=image.sisventas;
  a.equal(s.clientes.c.dir,input.address);
  a.equal(s.clientes_unificados.g.sedes.sede_c.direccion,input.address);
  for(const key of ['o','other']){
   a.equal(s.ordenes_trabajo[key].direccion,input.address);
   a.equal(s.ordenes_trabajo[key]._svListRevision,8);
   a.deepEqual(Object.keys(image.sv_ot_fields_audit[key]),[ticket.id]);
  }
  for(const key of ['closed','custom','foreign'])a.deepEqual(s.ordenes_trabajo[key],original.sisventas.ordenes_trabajo[key]);
  const writer=start();
  try{a.deepEqual(await writer.confirm(ticket),result);a.deepEqual(writer.read(),image);}finally{writer.close();}
 }finally{view.close();}
});
test('dos conexiones modifican la misma sede y se conserva el primer cambio confirmado',async t=>{
 const {start,ticket}=await setup(t),other=start();
 const second=other.prepare({...input,address:'Otra calle'});
 const first=start({checkpoint:async phase=>{if(phase==='planned')await other.confirm(second);}});
 try{
  await a.rejects(first.confirm(ticket),{reason:'stale'});
  a.equal(first.resolve(ticket).status,'stale');
  a.equal(first.resolve(second).status,'committed');
  a.equal(first.read().sisventas.clientes.c.dir,'Otra calle');
  a.equal(first.read().sv_labor_receipts[ticket.id],undefined);
 }finally{first.close();other.close();}
});
test('sesión reemplazada tras preparar el lote impide confirmar o consultar y no cambia la imagen',async t=>{
 const {start,f,ticket,original}=await setup(t);
 const db=start({checkpoint:phase=>{if(phase==='planned')f.session.sessionId='other';}});
 try{
  await a.rejects(db.confirm(ticket),{reason:'authority'});
  a.deepEqual(db.recover(input.clientKey),[]);
  a.throws(()=>db.resolve(ticket),{reason:'authority'});
  a.deepEqual(db.read(),original);
 }finally{db.close();}
});

for(const changed of [false,true])test('ficha real contra coordinador persistente, cambio de sesión '+changed,async t=>{
 const {caller}=require('./helpers/client-address-data.cjs');
 const f=await caller(),dir=fs.mkdtempSync(join(tmpdir(),'site-v4-')),file=join(dir,'client.sqlite');
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const options={session:()=>f.session};
 const db=connect(file,{...options,initial:f.image,checkpoint:phase=>{
  if(changed&&phase==='planned')f.host.fbAuth.currentUser={uid:'u'};
  if(phase==='committed')throw Error('Sin acuse');
 }});
 f.host.SVClientAddressCoordinator=db;
 try{
  const before=db.read();
  if(changed){
   await a.rejects(f.save(),{code:'SV_V4_CLIENT_ADDRESS_CONFLICT'});
   a.deepEqual(db.read(),before);
   return;
  }
  await a.rejects(f.save(),/Sin acuse/);
  const after=db.read();
  a.equal((await f.save()).cantidadOT,2);
  a.deepEqual(db.read(),after);
 }finally{db.close();}
 const view=connect(file,{...options,readOnly:true});
 try{
  const rows=view.recover('c');
  a.equal(rows.length,1);
  a.equal(rows[0].status,'committed');
  a.equal(view.resolve(rows[0].ticket).id,rows[0].ticket.id);
  a.equal(view.read().sisventas.clientes.c.dir,'Nueva');
 }finally{view.close();}
});
