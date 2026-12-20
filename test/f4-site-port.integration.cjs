'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const Controller=require('../js/core/v4/admin-delete-controller');
const {fixture}=require('./helpers/f2-point-fixture.cjs');
const {setup}=require('./helpers/f8-clients-chain.cjs');
const Point=require('./helpers/f4-point.cjs');
const Site=require('./helpers/f4-site-port.cjs');
const {digest}=require('../cotizador/labor-guard');
const target=k=>({scope:'domicilio',groupKey:'demoSites',clientKey:k});
const group='sisventas/clientes_unificados/demoSites';
const client='sisventas/clientes/',index='sisventas/clientes_unificados_indice/';
const main='sisventas/credencialesPorCliente/demoMain',second='sisventas/credenciales/102';
async function start(t){
 let opts;
 const x=await fixture(t,{setup,afterSeed:async({file,initial,current,sessionId})=>{
  opts={kind:'v4-fictional',file,initial:structuredClone(initial),
   session:()=>({uid:current().uid,authUid:current().uid,sessionId,accessVersion:current().svAccessVersion})};
  await Point.install(opts);
  await Site.prepareSites(opts);
 }});
 const writer=Point.open({...opts,readOC:id=>x.readOC(id)});
 try{
  await x.receive();
  await writer.refreshPrepared({receiptId:'receipt01'});
 }finally{writer.close();}
 const journal=new Map(),storage={getItem:k=>journal.get(k)??null,setItem:(k,v)=>journal.set(k,v),removeItem:k=>journal.delete(k)};
 const open=(clientKey,checkpoint)=>{
  const host=Site.open({file:x.file,kind:opts.kind,session:opts.session,clientKey,storage,checkpoint});
  const api=Controller.create(host.port);
  return {api,port:host.port,close(){api.dispose();host.close();}};
 };
 return {x,open,journal};
}
for(const k of ['demoMain','demoSecond','demoKeep'])test('F4 domicilio exacto '+k+' y consulta después de anular OC',async t=>{
 const {x,open,journal}=await start(t),read=x.db.point;
 const before=read(group),owner=read(client+'demoMain'),count=x.db.count();
 const others=before.legacyFbKeys.filter(key=>key!==k);
 const untouched=[...others.flatMap(key=>[client+key,index+key]),client+'c','sisventas/ventas/s','sisventas/ordenes/'+x.orderKey,
  'sisventas/inventario_operativo/p0','sisventas/pagos/p',...(k!=='demoMain'?[main]:[]),...(k!=='demoSecond'?[second]:[])];
 const saved=untouched.map(read);
 const directory=()=>{
  const keys=['c',...before.legacyFbKeys];
  const rows=p=>Object.fromEntries(keys.map(id=>[id,read(p+id)]).filter(([,v])=>v!==null));
  return require('../cotizador/client-account-directory').prepare({
   clients:rows(client),index:rows(index),structures:{demoSites:read(group)}
  });
 };
 const originalDirectory=directory();
 const first=open(k,phase=>{if(phase==='committed')throw Error('acuse perdido');});
 let ticket;
 try{
  const preview=await first.api.preview(first.api.request(target(k)));
  ticket=Controller.ticket(preview);
  a.equal(preview.counts.domicilios,1);
  a.equal(preview.counts.clientes,k==='demoMain'?0:1);
  a.equal(preview.counts.credenciales,k==='demoMain'?1:k==='demoSecond'?2:0);
  a.equal((await first.api.confirm(preview)).status,'unknown');
 }finally{first.close();}
 a.equal(x.db.count(),count+1);a.equal(journal.size,1);
 a.deepEqual(untouched.map(read),saved);
 const expected=structuredClone(before);
 delete expected.sedes['sede_'+k];expected.cantidadSedes=2;
 if(k==='demoMain'){
  delete owner.dir;delete owner.direccion;
  a.deepEqual(read(client+k),owner);
  a.deepEqual(read(index+k),{clienteKey:'demoSites',sinDomicilio:true});
  a.equal(read(main),null);
 }else{
  expected.legacyFbKeys=others;
  a.equal(read(client+k),null);a.equal(read(index+k),null);
  if(k==='demoSecond')a.equal(read(second),null);
 }
 a.deepEqual(read(group),expected);
 const afterDirectory=directory();
 for(const p of new Set([...Object.keys(originalDirectory),...Object.keys(afterDirectory)]))a.deepEqual(read(p),afterDirectory[p]??null);
 await x.annul();
 const fresh=open(k);
 try{
  a.deepEqual(fresh.api.pending(),ticket);
  const ack=await fresh.api.resolve(ticket,{pendingOnly:true});
  a.equal(ack.status,'committed');a.equal(journal.size,0);
  a.deepEqual(await fresh.api.backup(ack),ack);
  const copy=JSON.parse(read('_local_f4/site/archives/'+ticket.id));
  a.equal(digest(copy),ack.backupHash);
  a.deepEqual(copy.review.target,target(k));
  a.equal(copy.old[group+'/cantidadSedes'],3);
  a.equal(copy.old[group+'/sedes/sede_'+k].legacyFbKey,k);
  a.equal(x.db.count(),count+2);
  a.deepEqual(read(group),expected);
 }finally{fresh.close();}
});
test('F4 no ampliar grupo ni cruzar tickets entre sedes, cancelación y revisión',async t=>{
 const {x,open}=await start(t),before=x.db.point(group),count=x.db.count();
 const one=open('demoSecond'),other=open('demoMain');
 try{
  for(const requested of [{scope:'grupo',groupKey:'demoSites'},target('demoMain'),{...target('demoSecond'),groupKey:'otro'}])
   await a.rejects(one.port.send('preview',{target:requested,reverseSales:[]}));
  const preview=await one.api.preview(one.api.request(target('demoSecond')));
  await a.rejects(other.port.send('confirm',Controller.ticket(preview)));
  a.equal((await one.api.cancel(preview)).status,'cancelled');
  a.equal((await one.port.send('confirm',Controller.ticket(preview))).status,'cancelled');
  const next=await other.api.preview(other.api.request(target('demoMain')));
  x.db.mutate('sisventas/ventas/nueva',{id:'V2',clienteFbKey:'demoMain'});
  a.equal((await other.api.confirm(next)).status,'stale');
  a.equal(x.db.count(),count);a.deepEqual(x.db.point(group),before);
 }finally{one.close();other.close();}
});
test('F4 fallo antes de confirmar revierte respaldo, comprobante y todos los puntos',async t=>{
 const {x,open}=await start(t),count=x.db.count();
 const paths=[group,main,second,client+'demoSecond',index+'demoSecond'];
 const old=paths.map(x.db.point);
 let staged=false;
 const one=open('demoSecond',phase=>{if(phase==='staged'){staged=true;throw Error('corte');}});
 try{
  const r=await one.api.preview(one.api.request(target('demoSecond')));
  a.equal((await one.api.confirm(r)).status,'unknown');a.ok(staged);
  a.equal((await one.api.resolve(r,{pendingOnly:true})).status,'prepared');
  a.equal(x.db.count(),count);a.deepEqual(paths.map(x.db.point),old);
  a.equal(x.db.point('_local_f4/site/archives/'+r.id),null);
  a.equal(x.db.point('sv_labor_receipts/'+r.id),null);
  a.equal((await one.api.cancel(r)).status,'cancelled');
 }finally{one.close();}
});
test('F4 revocación antes de la decisión y antes de consultar impide el acceso',async t=>{
 const {x,open}=await start(t),one=open('demoMain'),before=x.db.point(group);
 try{
  const r=await one.api.preview(one.api.request(target('demoMain')));
  x.db.mutate('sv_access_resets/u/required',true);
  await a.rejects(one.port.send('confirm',Controller.ticket(r)));
  await a.rejects(one.port.send('resolve',Controller.ticket(r)));
  a.equal(x.db.one(r.id),null);a.deepEqual(x.db.point(group),before);
 }finally{one.close();}
});

test('F4 el controlador de revisión conserva el alcance de una sola sede',async t=>{
 const {x,open}=await start(t),one=open('demoSecond'),ctx={SVAdminDeleteControllerV4:Controller};
 require('node:vm').runInNewContext(require('node:fs').readFileSync(require.resolve('../js/core/v4/client-group-review.js'),'utf8'),ctx);
 try{
  const result=await ctx.SVClientGroupReview.review({port:one.port,current:one.port.current,target:target('demoSecond'),
   keys:['demoSecond'],title:'Grupo',names:['Domicilio · demoSecond'],report:a.fail,ask:async message=>{
    a.match(message,/únicamente este domicilio/);
    a.match(message,/Credenciales a eliminar: 2/);
    return true;
   }});
  a.equal(result.status,'committed');
  a.equal(x.db.point(group).principalLegacyFbKey,'demoMain');
  a.deepEqual(await one.api.backup(result),result);
 }finally{one.close();}
});
