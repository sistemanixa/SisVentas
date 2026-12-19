'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {open}=require('../cotizador/local-admin-delete-sqlite-v4');
const {fixture}=require('./helpers/scoped-client-fixture.cjs');
function seed(scope){
 const f=fixture(scope);
 const originals={...f.context.snapshot.originals,sv_labor_receipts:{},'sisventas/cobros_adjuntos':{},'sisventas/cobros_cuenta_adjuntos':{}};
 const actor={...f.context.actor,canDeleteSale:true,canDeleteOT:true};
 for(const k of ['principal','segunda'])Object.assign(f.row('clientes')[k],{activo:false,activoRevision:4});
 // One exclusive manifest on the second site. No credentials or credential values.
 originals['sisventas/credenciales']={};
 originals['sisventas/credencialesPorCliente']={segunda:{owner:'segunda',exclusive:true,count:1,revision:'b'.repeat(64)}};
 f.row('ventas').foreign={clienteFbKey:'otro',id:'VENTA-AJENA',total:83.39,monedaOperativa:'ARS',fecha:'2026-12-10'};
 f.row('pagos').foreign={ventaFbKey:'foreign',monto:33.11,fecha:'2026-12-11'};
 f.row('inventario_operativo').foreign={general:4,stockFlowRevision:3};
 return {target:f.context.target,seed:{kind:'v4-fictional',originals},authority:()=>actor};
}
async function lab(t,f,checkpoint){
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'qa-inactive-sites-')),connections=[];
 t.after(()=>{for(const db of connections)db.close();fs.rmSync(directory,{recursive:true,force:true});});
 async function connect(options={}){
  const db=await open({directory,authority:f.authority,...options});connections.push(db);return db;
 }
 const db=await connect({seed:f.seed,checkpoint});
 return {db,connect};
}
function expected(raw,which){
 const tree=structuredClone(raw),rows=tree['sisventas/clientes'],idx=tree['sisventas/clientes_unificados_indice'];
 const groups=tree['sisventas/clientes_unificados'],g=groups.grupo1;
 if(which!=='principal'){
  delete rows.segunda;delete idx.segunda;
  delete tree['sisventas/credencialesPorCliente'].segunda;
 }
 if(which==='grupo'){delete rows.principal;delete idx.principal;delete groups.grupo1;}
 else{
  delete g.sedes['sede_'+which];g.cantidadSedes=1;
  if(which==='principal'){
   delete rows.principal.dir;
   idx.principal={clienteKey:'grupo1',sinDomicilio:true};
  }else g.legacyFbKeys=['principal'];
 }
 return tree;
}
for(const scope of ['principal','segunda','grupo'])test('Cliente inactivo no equivale a eliminación física: '+scope,async t=>{
 const f=seed(scope);
 const {db,connect}=await lab(t,f,stage=>{if(stage==='committed')throw Error('ACK perdido');});
 const before=db.inspect(),ticket=await db.prepare(f.target);
 a.deepEqual(db.inspect(),before);
 a.equal(ticket.counts.domicilios,scope==='grupo'?2:1);
 a.equal(ticket.counts.credenciales,scope==='principal'?0:1);
 a.equal(ticket.counts.clientes,{principal:0,segunda:1,grupo:2}[scope]);
 await a.rejects(db.confirm(ticket),/ACK perdido/);db.close();
 const again=await connect(),result=again.resolve(ticket.id),after=again.inspect();
 a.equal(result.status,'committed');
 a.deepEqual(after.raw,expected(before.raw,scope));
 a.deepEqual(await again.confirm(ticket),result);a.deepEqual(again.inspect(),after);
 const request={id:ticket.id,receiptHash:result.receipt.hash};
 const restored=await again.restore(request);
 a.equal(restored.status,'restored');a.deepEqual(again.inspect().raw,before.raw);a.deepEqual(again.inspect().views,before.views);
 a.deepEqual(await again.confirm(ticket),restored);
});
for(const stage of ['staged','receipt'])test('Corte en '+stage+' conserva ambas sedes, índice y manifiesto',async t=>{
 const f=seed('grupo'),{db,connect}=await lab(t,f,step=>{if(step===stage)throw Error('Corte local');});
 const before=db.inspect(),ticket=await db.prepare(f.target);
 await a.rejects(db.confirm(ticket),/Corte local/);db.close();
 const again=await connect();a.deepEqual(again.inspect(),before);
 a.equal((await again.confirm(ticket)).status,'committed');
 a.deepEqual(again.inspect().raw,expected(before.raw,'grupo'));
});
test('Conflicto de alcance: eliminar segunda sede invalida eliminación previa del grupo',async t=>{
 const f=seed('grupo'),{db,connect}=await lab(t,f),other=await connect();
 const before=db.inspect(),ticket=await db.prepare(f.target),site=await other.prepare(seed('segunda').target);
 a.equal((await other.confirm(site)).status,'committed');
 const winner=other.inspect();
 a.deepEqual(winner.raw,expected(before.raw,'segunda'));
 a.equal((await db.confirm(ticket)).status,'stale');a.deepEqual(db.inspect(),winner);
});
for(const scope of ['grupo','segunda'])test('Propiedad ambigua detiene '+scope+' sin cambiar originales',async t=>{
 const f=seed(scope);f.seed.originals['sisventas/credencialesPorCliente'].segunda.exclusive=false;
 const {db}=await lab(t,f),before=db.inspect();
 await a.rejects(db.prepare(f.target),{reason:'credential-ownership'});a.deepEqual(db.inspect(),before);
});
const Provider=require('../cotizador/client-delete-provider-v4');
const Controller=require('../js/core/v4/admin-delete-controller');
const {DatabaseSync}=require('node:sqlite');
for(const first of ['principal','segunda','grupo'])test('Proveedor: dos sesiones, gana '+first+' y la otra recarga sin borrar de más',async t=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'qa-sites-provider-')),hosts=[];
 t.after(()=>{for(const host of hosts)host.close();fs.rmSync(directory,{recursive:true,force:true});});
 const f=seed(first),raw=f.seed.originals,actor={...f.authority(),active:true};
 for(const key of ['principal','segunda'])raw['sisventas/clientes_unificados'].grupo1.sedes['sede_'+key].activo=false;
 raw['sisventas/credencialesPorCliente']={segunda:{ficticia:{kind:'v4-fictional',owner:'segunda'}}};
 async function start(sessionId,initial){
  const session={...actor,sessionId,authUid:actor.uid},store=new Map();
  const host=await Provider.open({mode:'v4-fictional',directory,seed:initial,session:()=>session,authority:()=>actor});
  hosts.push(host);
  return Controller.create({...host,storage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)}});
 }
 function read(){
  const con=new DatabaseSync(path.join(directory,'v4-synthetic.sqlite'),{readOnly:true});
  try{return JSON.parse(con.prepare('SELECT body FROM cuts ORDER BY seq DESC LIMIT 1').get().body);}
  finally{con.close();}
 }
 const one=await start('a',f.seed),two=await start('b'),before=read();
 const review=await one.preview(one.request(f.target));
 const stale=await two.preview(two.request(seed(first==='grupo'?'segunda':'grupo').target));
 a.equal(review.counts.credenciales,first==='principal'?0:1);
 a.doesNotMatch(JSON.stringify([review,stale]),/ficticia|VENTA-AJENA/);
 a.deepEqual(read(),before);
 a.equal((await one.confirm(review)).status,'committed');
 const won=read();a.deepEqual(won.raw,expected(before.raw,first));
 a.equal((await two.confirm(stale)).status,'stale');
 a.equal(two.pending(),null);a.deepEqual(read(),won);
 if(first!=='grupo'){
  const next=await start('c'),fresh=await next.preview(next.request(seed('grupo').target));
  a.equal(fresh.counts.domicilios,1);
  a.equal(fresh.counts.credenciales,first==='principal'?1:0);
  a.equal((await next.confirm(fresh)).status,'committed');
  a.deepEqual(read().raw,expected(before.raw,'grupo'));
 }
});
