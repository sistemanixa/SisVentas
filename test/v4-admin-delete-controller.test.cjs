'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {openLocalHost}=require('../cotizador/local-admin-delete-host-v4');
const Controller=require('../js/core/v4/admin-delete-controller');
const Provider=require('../cotizador/local-admin-delete-sqlite-v4');
const {fixture}=require('./helpers/scoped-client-fixture.cjs');
function memory(){
 const rows=new Map();
 return {getItem:k=>rows.get(k)??null,setItem:(k,v)=>rows.set(k,v),removeItem:k=>rows.delete(k),rows};
}
const targets={grupo:{scope:'grupo',groupKey:'grupo1'},venta:{scope:'venta',saleKey:'s'},
 principal:{scope:'domicilio',groupKey:'grupo1',clientKey:'principal'},
 secundaria:{scope:'domicilio',groupKey:'grupo1',clientKey:'segunda'}};
async function setup(t,{stock=false}={}){
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'v4-delete-host-'));
 const source=fixture(),actor={...source.context.actor,canDeleteSale:true,canDeleteOT:true};
 let session={};
 const originals=Object.fromEntries(Provider.roots.map(k=>[k,source.context.snapshot.originals[k]||{}]));
 if(stock){
  const delivery=await require('./helpers/sealed-sale-local.cjs').setup(2,[1,2],true);
  for(const k of ['sisventas/ventas','sisventas/pagos','sisventas/ordenes_trabajo','sisventas/inventario_operativo','sv_labor_receipts'])
   originals[k]=delivery.get(k)||{};
  originals['sisventas/ventas'].s.clienteFbKey='segunda';
  originals['sisventas/ventas'].foreign.clienteFbKey='otro';
 }else{
  source.row('ventas').s={id:'V-222',total:90.85,clienteFbKey:'segunda'};
  source.row('pagos').p={ventaFbKey:'s',monto:11.05};
  source.row('ventas').other={id:'V-333',total:12.35,clienteFbKey:'otro'};
 }
 const options={directory,mode:'v4-fictional',authority:()=>actor,session:()=>session};
 const host=await openLocalHost({...options,seed:{kind:'v4-fictional',originals}});
 const observer=await Provider.open(options),hosts=[host],storage=memory();
 t.after(()=>{for(const h of hosts)h.close();observer.close();fs.rmSync(directory,{recursive:true,force:true});});
 async function reopen(){const h=await openLocalHost(options);hosts.push(h);return h;}
 return {host,observer,actor,options,storage,reopen,changeSession:()=>{session={};}};
}
const json=x=>JSON.parse(JSON.stringify(x));
function wrap(f,hook){
 const calls=[];
 const send=async(action,payload)=>{
  calls.push(action);
  return hook(action,json(payload),async()=>json(await f.host.transport.send(action,json(payload))));
 };
 return {calls,api:Controller.create({...f.host.transport,send,storage:f.storage})};
}
for(const [scope,target]of Object.entries(targets)){
 test('E2E V4 '+scope+' · solicitud, revisión, doble clic, comprobante y respaldo',async t=>{
  const f=await setup(t),before=f.observer.inspect();
  const {api,calls}=wrap(f,(_a,_p,next)=>next());
  const intent=api.request(target);
  assert.deepEqual(calls,[]);
  const first=api.preview(intent);assert.equal(first,api.preview(intent));
  const review=await first;
  assert.equal(await api.preview(intent),review);
  assert.equal(review.counts.clientes,scope==='grupo'?2:scope==='secundaria'?1:0);
  assert.equal(review.counts.ventas,scope==='principal'?0:1);
  assert.equal(review.counts.domicilios,scope==='grupo'?2:scope==='venta'?0:1);
  assert.deepEqual(f.observer.inspect(),before);
  assert.ok(Object.isFrozen(review)&&Object.isFrozen(review.target)&&Object.isFrozen(review.counts));
  assert.equal(JSON.stringify(review).includes('telefono'),false);
  await assert.rejects(api.confirm(json(review)),{code:'SV_DELETE_REVIEW'});
  const pending=api.confirm(review);assert.equal(api.confirm(review),pending);
  const result=await pending;
  assert.equal(result.status,'committed');
  assert.equal(api.pending(),null);
  assert.deepEqual(await api.backup(result),result);
  assert.deepEqual(await api.resolve(result),result);
  assert.deepEqual(calls,['preview','confirm','backup','resolve']);
  assert.equal(f.observer.resolve(result.id).receipt.backupHash,result.backupHash);
  assert.equal(f.observer.inspect().parent,before.hash);
  assert.deepEqual(f.observer.inspect().raw['sisventas/ventas'].other,before.raw['sisventas/ventas'].other);
  await assert.rejects(api.confirm(review),{code:'SV_DELETE_REVIEW'});
 });
 test('E2E V4 '+scope+' · cancelación duradera no permite confirmar una copia',async t=>{
  const f=await setup(t),before=f.observer.inspect(),api=f.host.connect(f.storage);
  const initial=api.request(target);
  assert.deepEqual(await api.cancel(initial),{status:'cancelled'});
  const review=await api.preview(api.request(target));
  const cancelled=await api.cancel(review);
  assert.equal(cancelled.status,'cancelled');
  f.host.close();
  const next=await f.reopen();
  assert.deepEqual(await next.transport.send('confirm',Controller.ticket(review)),cancelled);
  assert.deepEqual(await next.connect(f.storage).resolve(review),cancelled);
  assert.deepEqual(f.observer.inspect(),before);
 });
}
test('E2E V4 pérdida de acuse y recarga sólo consultan y conservan el movimiento neto',async t=>{
 const f=await setup(t,{stock:true}),before=f.observer.inspect();
 const {api,calls}=wrap(f,async(action,p,next)=>{
  if(action!=='confirm')return next();
  assert.deepEqual(api.pending(),p);
  assert.deepEqual(Object.keys(p).sort(),['id','reviewHash']);
  await next();throw Error('Respuesta perdida después de confirmar');
 });
 const review=await api.preview(api.request(targets.secundaria,{reverseSales:['s']}));
 assert.equal(review.stock[0].general,2);
 const lost=await api.confirm(review);
 assert.equal(lost.status,'unknown');
 assert.throws(()=>api.request(targets.grupo),{code:'SV_DELETE_BUSY'});
 const after=f.observer.inspect();
 assert.equal(after.parent,before.hash);
 assert.equal(after.views.stock.p.general,2);
 assert.deepEqual(after.raw['sisventas/pagos'].keep,before.raw['sisventas/pagos'].keep);
 assert.equal(f.storage.rows.size,1);assert.deepEqual(calls,['preview','confirm']);
 f.host.close();const host=await f.reopen(),recovered=host.connect(f.storage);
 assert.deepEqual(recovered.pending(),Controller.ticket(review));
 const result=await recovered.resolve();
 assert.equal(result.status,'committed');assert.equal(result.id,review.id);
 assert.equal(f.storage.rows.size,0);
 assert.deepEqual(await recovered.backup(result),result);
 assert.deepEqual(f.observer.inspect(),after);
});
test('E2E V4 pérdida antes de envío permite consultar y cancelar, sin reenvío de confirmación',async t=>{
 const f=await setup(t),original=f.observer.inspect();
 const {api,calls}=wrap(f,async(action,_payload,next)=>{
  if(action==='confirm')throw Error('Sin acuse');
  return next();
 });
 const review=await api.preview(api.request(targets.grupo));
 assert.equal((await api.confirm(review)).status,'unknown');
 const pending=await api.resolve();
 assert.equal(pending.status,'prepared');
 assert.equal((await api.cancel(pending)).status,'cancelled');
 assert.equal(api.pending(),null);
 assert.equal(calls.filter(a=>a==='confirm').length,1);
 assert.deepEqual(f.observer.inspect(),original);
});
test('E2E V4 una cancelación concurrente ganadora impide publicar una decisión en vuelo',async t=>{
 const f=await setup(t),second=await f.reopen(),before=f.observer.inspect();
 const api=f.host.connect(f.storage),review=await api.preview(api.request(targets.venta));
 const ticket=Controller.ticket(review),pending=f.host.transport.send('confirm',ticket);
 const cancel=await second.transport.send('cancel',ticket);
 assert.equal(cancel.status,'cancelled');
 assert.deepEqual(await pending,cancel);
 assert.deepEqual(f.observer.inspect(),before);
});
test('E2E V4 la cancelación posterior no oculta un acuse ya publicado',async t=>{
 const f=await setup(t),api=f.host.connect(f.storage);
 const review=await api.preview(api.request(targets.grupo)),ack=await api.confirm(review);
 assert.deepEqual(await f.host.transport.send('cancel',Controller.ticket(review)),ack);
});

test('el anfitrión sólo se abre mediante activación local explícita y la solicitud no admite parches',async t=>{
 const f=await setup(t);
 await assert.rejects(openLocalHost({...f.options,mode:undefined}),{reason:'local-only'});
 const api=f.host.connect(f.storage);
 for(const input of [{scope:'domicilio',groupKey:'grupo1'}, {...targets.grupo,clientKey:'segunda'}, {...targets.venta,patch:{}},
  {scope:'venta',saleKey:'../ventas'}, {scope:'cliente',clientKey:'segunda'}]){
  assert.throws(()=>api.request(input),{code:'SV_DELETE_INPUT'});
 }
 await assert.rejects(f.host.transport.send('preview',{target:targets.grupo,reverseSales:[],authority:f.actor}),{code:'SV_DELETE_INPUT'});
 const review=await api.preview(api.request(targets.venta));
 await assert.rejects(f.host.transport.send('confirm',{...Controller.ticket(review),patch:{}}),{reason:'input'});
 await assert.rejects(api.backup(review),{reason:'backup-pending'});
 await assert.rejects(f.host.transport.send('restore',Controller.ticket(review)),{reason:'action'});
 assert.equal(f.observer.resolve(review.id).status,'prepared');
});
test('el diario debe quedar verificado antes del envío',async t=>{
 const f=await setup(t);
 const {api,calls}=wrap(f,(_a,_p,next)=>next());
 const review=await api.preview(api.request(targets.principal));
 f.storage.setItem=()=>{};
 await assert.rejects(api.confirm(review),{code:'SV_DELETE_JOURNAL'});
 assert.deepEqual(calls,['preview']);
 assert.equal(f.observer.resolve(review.id).status,'prepared');
});
for(const cause of ['sesión','permisos','suplantación']){
 test('retira la decisión antes de escribir al cambiar '+cause,async t=>{
  const f=await setup(t),before=f.observer.inspect(),api=f.host.connect(f.storage);
  const review=await api.preview(api.request(targets.grupo));
  const task=api.confirm(review);
  if(cause==='sesión')f.changeSession();
  if(cause==='permisos')f.actor.permissionRevision++;
  if(cause==='suplantación')f.actor.impersonating=true;
  await assert.rejects(task,{code:'SV_DELETE_SESSION'});
  f.actor.permissionRevision=7;f.actor.impersonating=false;
  assert.deepEqual(f.observer.inspect(),before);
  assert.throws(()=>api.pending(),{code:'SV_DELETE_SESSION'});
 });
}
test('el cambio de sesión entre escritura y acuse deja sólo la consulta para una sesión autorizada',async t=>{
 const f=await setup(t);
 const {api}=wrap(f,async(action,p,next)=>{
  const value=await next();
  if(action==='confirm')f.changeSession();
  return value;
 });
 const review=await api.preview(api.request(targets.principal));
 await assert.rejects(api.confirm(review),{code:'SV_DELETE_SESSION'});
 assert.equal(f.storage.rows.size,1);
 const other=await f.reopen();
 assert.equal((await other.connect(f.storage).resolve()).status,'committed');
 assert.equal(f.storage.rows.size,0);
});
test('una vista previa de otro alcance no habilita la confirmación',async t=>{
 const f=await setup(t),before=f.observer.inspect();
 const {api,calls}=wrap(f,async(_a,_p,next)=>({...await next(),target:targets.grupo}));
 const request=api.request(targets.secundaria);
 await assert.rejects(api.preview(request),{code:'SV_DELETE_MISMATCH'});
 await assert.rejects(api.confirm(request),{code:'SV_DELETE_REVIEW'});
 assert.deepEqual(calls,['preview']);
 assert.deepEqual(f.observer.inspect(),before);
});
test('la respuesta equivocada no elimina el diario y verificar el respaldo no revela originales',async t=>{
 const f=await setup(t);
 const {api}=wrap(f,async(action,p,next)=>{
  const value=await next();
  return action==='confirm'?{...value,reviewHash:'f'.repeat(64)}:value;
 });
 const review=await api.preview(api.request(targets.venta));
 const result=await api.confirm(review);
 assert.equal(result.status,'unknown');
 assert.deepEqual(api.pending(),Controller.ticket(review));
 const ack=await api.resolve();
 const proof=await api.backup(ack);
 assert.deepEqual(Object.keys(proof).sort(),['backupHash','cutId','id','receiptHash','reviewHash','status']);
 assert.equal(proof.backupHash,f.observer.resolve(review.id).receipt.backupHash);
 await assert.rejects(api.backup({...ack,receiptHash:'0'.repeat(64)}),{code:'SV_DELETE_BACKUP'});
});
test('una vista previa vencida devuelve stale sin modificar el corte posterior',async t=>{
 const f=await setup(t),api=f.host.connect(f.storage);
 const review=await api.preview(api.request(targets.grupo));
 await f.observer.confirm(await f.observer.prepare(targets.venta));
 const before=f.observer.inspect();
 assert.equal((await api.confirm(review)).status,'stale');
 assert.equal(api.pending(),null);
 assert.deepEqual(f.observer.inspect(),before);
});
test('una cancelación sin acuse se consulta desde la siguiente instancia sin ejecutar una baja',async t=>{
 const f=await setup(t),before=f.observer.inspect();
 const {api}=wrap(f,async(action,p,next)=>{
  const status=await next();
  if(action==='cancel')throw Error('Respuesta perdida');
  return status;
 });
 const review=await api.preview(api.request(targets.grupo));
 assert.equal((await api.cancel(review)).status,'unknown');
 f.host.close();
 const next=await f.reopen(),recovered=next.connect(f.storage);
 assert.equal((await recovered.resolve()).status,'cancelled');
 assert.equal(recovered.pending(),null);
 assert.deepEqual(f.observer.inspect(),before);
});

test('cancelar mientras llega la vista previa retira el identificador, sin publicar una baja',async t=>{
 const f=await setup(t),before=f.observer.inspect(),entered=Promise.withResolvers(),release=Promise.withResolvers();
 const {api,calls}=wrap(f,async(action,p,next)=>{
  const value=await next();
  if(action==='preview'){entered.resolve();await release.promise;}
  return value;
 });
 const request=api.request(targets.principal),loading=api.preview(request);
 await entered.promise;
 const cancelled=api.cancel(request);
 assert.equal(cancelled,loading);
 release.resolve();
 const result=await cancelled;
 assert.equal(result.status,'cancelled');
 assert.deepEqual(calls,['preview','cancel']);
 assert.equal(f.observer.resolve(result.id).status,'cancelled');
 assert.deepEqual(f.observer.inspect(),before);
});
test('una confirmación en curso no se presenta como cancelada',async t=>{
 const f=await setup(t),entered=Promise.withResolvers(),release=Promise.withResolvers();
 const {api}=wrap(f,async(action,p,next)=>{
  if(action==='confirm'){entered.resolve();await release.promise;}
  return next();
 });
 const review=await api.preview(api.request(targets.venta)),task=api.confirm(review);
 await entered.promise;
 assert.throws(()=>api.cancel(review),{code:'SV_DELETE_BUSY'});
 release.resolve();
 assert.equal((await task).status,'committed');
});
