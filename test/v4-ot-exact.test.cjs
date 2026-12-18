'use strict';
const a=require('node:assert/strict'),test=require('node:test');
const fs=require('node:fs'),os=require('node:os'),Path=require('node:path');
const {open}=require('./helpers/ot-history-sqlite.cjs');
const {seed,intent}=require('./helpers/ot-history-frame.cjs');
const {demo}=require('./helpers/ot-history-exact.cjs');
const {path,sku,mirror,get}=require('./helpers/qa-ot-screen.cjs');
const F=require('../cotizador/sale-financial-dependencies-model');
const {put,parts,digest}=require('../cotizador/labor-guard');
async function fixture(t){
 const initial=await seed(2);
 initial.sv_chat_roles.v=structuredClone(initial.sv_chat_roles.u);
 initial.sv_chat_directorio.v={nombre:'Otro operador'};
 initial.sv_access_resets={u:{required:false,version:'a'.repeat(48)}};
 const dir=fs.mkdtempSync(Path.join(os.tmpdir(),'ot-exact-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=Path.join(dir,'ot.sqlite');
 open({file,seed:initial}).close();
 const f={file,initial,claims:{uid:'u',svAccessVersion:initial.sv_access_resets.u.version},
  current:()=>f.claims,inspect:fn=>{const db=open({file});try{return fn(db);}finally{db.close();}},
  snapshot:()=>f.inspect(db=>db.inspect()),capturePatch:p=>f.sdk=p,observe:v=>f.frame=v};
 return f;
}
test('misma intención SDK y coordinada, remito, índices, dos reinicios sin repetir',async t=>{
 const f=await fixture(t);
 for(const [kind,id,stock] of [['delivery','delivery-01',0],['undoDelivery','undo-delivery-01',2]]){
  const before=f.snapshot(),body=await intent(before.data,kind,id,f);
  let commits=0;
  const one=demo({...f,inspectWire:(cfg,url,init,image)=>{const inspect=require('./helpers/demo-frame-receiver-399.cjs').receiver(cfg);a.throws(()=>inspect(url,{...init,demoFrame:null},image));const stats=inspect(url,init,image);a.equal(stats.conditions,49);a.equal(stats.destinations,kind==='delivery'?42:40);a.throws(()=>inspect(url,init,image),{reason:'duplicate'});},checkpoint:stage=>{if(stage==='committed'){commits++;throw Error('ACK perdido');}}});
  await a.rejects(one.execute(body),/ACK perdido/);
  a.equal(commits,1);
  const after=f.snapshot(),frame=f.frame;
  a.equal(after.seq,before.seq+1);
  a.equal(frame.purpose,kind);
  a.equal(frame.actorUid,'u');
  a.equal(frame.accessVersion,f.claims.svAccessVersion);
  a.equal(get(after.data,sku).general,stock);
  a.equal(get(after.data,mirror).general,stock);
  a.equal(digest(f.sdk),body.hash);
  let target=before.data;
  for(const [p,v]of Object.entries(f.sdk))target=put(target,parts(p),v);
  a.deepEqual(after.data.sisventas,F.normalizeRtdb(target.sisventas));
  const additions=Object.keys(frame.patch).filter(p=>!p.startsWith('sisventas/'));
  const changes=Object.keys(frame.patch).filter(p=>p.startsWith('sisventas/'));
  const omitted=Object.keys(f.sdk).filter(p=>!Object.hasOwn(frame.patch,p));
  const added=changes.filter(p=>!Object.hasOwn(f.sdk,p));
  if(kind==='delivery'){
   a.deepEqual(omitted,[]);
   a.deepEqual(added,[]);
  }else{
   const roots=[path,path.replace('sisventas/','sisventas/listados_resumen/')];
   a.deepEqual(added.sort(),roots.map(p=>p+'/audit/0').sort());
   a.deepEqual(omitted.sort(),roots.flatMap(p=>[p+'/audit',p+'/custodiaRendida',p+'/materiales/0/custodiaClasificada']).sort());
   for(const p of omitted.filter(p=>!p.endsWith('/audit')))a.deepEqual(get(before.data,p),f.sdk[p]);
  }
  for(const p of changes)if(Object.hasOwn(f.sdk,p))a.deepEqual(frame.patch[p],f.sdk[p]);
  a.equal(additions.length,5);
  a.equal(additions.filter(k=>k.startsWith('sv_sale_delete_relations/v1/')).length,3);
  for(const k of ['sv_client_accounts','sv_commercial_pages','sv_client_history',F.ROOT])
   a.deepEqual(after.data[k],before.data[k]);
  if(kind==='delivery')a.deepEqual(frame.patch[path+'/remitosEntrega/delivery-01'],f.sdk[path+'/remitosEntrega/delivery-01']);
  else a.deepEqual(frame.patch[path+'/audit/0'],f.sdk[path+'/audit'][0]);
  t.diagnostic(JSON.stringify({kind,old:Object.keys(frame.preconditions).length,sdk:Object.keys(f.sdk).length,
   coordinated:Object.keys(frame.patch).length,bytes:Buffer.byteLength(JSON.stringify(frame))}));
  const second=demo(f);
  const result=await second.resolve(body);
  a.equal(result.operationId,id);
  a.equal(result.backupHash,digest(f.inspect(db=>db.readBackup(id))));
  a.deepEqual(await second.execute(body),result);
  const prior=f.claims;
  f.claims={uid:'v'};
  await a.rejects(second.resolve(body),{reason:'receipt'});
  await a.rejects(second.execute(body));
  f.claims=prior;
  a.deepEqual(f.snapshot(),after);
 }
});

for(const [label,change] of [
 ['sólo cabecera',({request})=>{delete request.demoFrame;}],
 ['firma',({request})=>{request.demoFrame.signature='';}],
 ['parche con comprobante intacto',({request})=>{
  const patch=JSON.parse(request.body);
  patch[sku+'/general']=7;
  request.body=JSON.stringify(patch);
 }],
 ['otro actor en el transporte',({url})=>{
  const auth=JSON.parse(url.searchParams.get('auth_variable_override'));
  auth.uid='v';url.searchParams.set('auth_variable_override',JSON.stringify(auth));
 }],
 ['operador cambiado tras autorizar',(_,f)=>{f.claims={uid:'v'};}],
 ['acceso cambiado tras autorizar',(_,f)=>{f.claims.svAccessVersion='b'.repeat(48);}],
 ['respaldo ajeno',({backup})=>{backup.uid='v';}],
 ['OLD y huella reemplazados',({request})=>{
  const frame=request.demoFrame.frame;
  frame.preconditions[sku].general++;
  delete frame.frameHash;
  frame.frameHash=digest(frame);
  request.headers['x-sv-demo-frame-hash']=frame.frameHash;
 }]
])test('rechaza en destino sin efecto, '+label,async t=>{
 const f=await fixture(t),prior=f.snapshot();
 const input=await intent(f.initial,'delivery');
 let calls=0;
 const d=demo({...f,atReceiver:packet=>{calls++;change(packet,f);}});
 await a.rejects(d.execute(input));
 a.equal(calls,1);
 a.deepEqual(f.snapshot(),prior);
 a.equal(f.inspect(db=>db.readBackup(input.operationId)),null);
});

test('no transmite después de sustituir una precondición antes de firmar',async t=>{
 const f=await fixture(t),prior=f.snapshot();
 let calls=0,received=0;
 const input=await intent(f.initial,'delivery');
 const d=demo({...f,beforeSign:frame=>{
  calls++;
  delete frame.preconditions['sv_permisos/admin'];
  delete frame.frameHash;frame.frameHash=digest(frame);
 },atReceiver(){received++;}});
 await a.rejects(d.execute(input));
 a.equal(calls,1);a.equal(received,0);a.deepEqual(f.snapshot(),prior);
});

for(const p of [sku+'/general','sv_permisos/admin/indiceRevision','sv_client_history/v1/state/revision',
 'sv_sale_financial_dependencies/v1/coverage/revision','sv_sale_delete_relations/v1/coverage/revision'])
test('cambio concurrente tras última lectura conserva exclusivamente '+p,async t=>{
 const f=await fixture(t);
 const input=await intent(f.initial,'delivery');
 let competing;
 const d=demo({...f,atReceiver(){
  f.inspect(db=>db.change(p,91));competing=f.snapshot();
 }});
 await a.rejects(d.execute(input),/corte concurrente/);
 a.equal(competing.seq,2);
 a.deepEqual(f.snapshot(),competing);
 a.equal(f.inspect(db=>db.readBackup(input.operationId)),null);
});

test('otra sesión autorizada guarda con su identidad y sólo ella recupera su operación',async t=>{
 const f=await fixture(t);
 const body=await intent(f.initial,'delivery','delivery-operator-v',{uid:'v'});
 const d=demo(f);
 await a.rejects(d.execute(body));
 a.equal(f.snapshot().seq,1);
 f.claims={uid:'v'};
 const ack=await d.execute(body);
 const after=f.snapshot();
 a.equal(after.seq,2);
 a.equal(get(after.data,path).remitosEntrega[body.operationId].entregadoPorUid,'v');
 a.equal(f.frame.actorUid,'v');
 a.deepEqual(await demo(f).resolve(body),ack);
 f.claims={uid:'u',svAccessVersion:'a'.repeat(48)};
 await a.rejects(d.resolve(body),{reason:'receipt'});
 a.deepEqual(f.snapshot(),after);
});

test('una nueva revisión del rol o del acceso impide confirmar un comprobante previo sin otro envío',async t=>{
 const f=await fixture(t);
 const body=await intent(f.initial,'delivery');
 let sent=0;
 const d=demo({...f,atReceiver(){sent++;}});
 await d.execute(body);
 for(const [path,value] of [
  ['sv_permisos/admin/indiceRevision',f.initial.sv_permisos.admin.indiceRevision+1],
  ['sv_access_resets/u/version','b'.repeat(48)]
 ]){
  f.inspect(db=>db.change(path,value));
  if(path.includes('resets'))f.claims.svAccessVersion=value;
  const prior=f.snapshot();
  await a.rejects(d.resolve(body),{reason:'binding'});
  await a.rejects(d.execute(body),{reason:'binding'});
  a.deepEqual(f.snapshot(),prior);
  a.equal(sent,1);
  f.inspect(db=>db.change(path,get(f.initial,path)));
 }
});

test('fallo entre archivo y datos cancela la transacción entera',async t=>{
 const f=await fixture(t);
 const body=await intent(f.initial,'delivery');
 const prior=f.snapshot();
 const d=demo({...f,checkpoint:s=>{if(s==='backup')throw Error('corte al archivar');}});
 await a.rejects(d.execute(body),/corte al archivar/);
 a.deepEqual(f.snapshot(),prior);
 a.equal(f.inspect(db=>db.readBackup(body.operationId)),null);
 a.equal((await d.resolve(body)).status,'unconfirmed');
});
