'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const {actor,scope,seed,publish,derive,image}=require('./helpers/client-delete-sqlite.cjs');
const {bridge}=require('./helpers/client-delete-bridge.cjs');
const {recovery}=require('./helpers/client-delete-backup.cjs');
const review={code:'SV_CLIENT_RESTORE_REVIEW'};
const context=()=>({databaseId:scope.databaseId,cutId:scope.cutId,actor:{...actor},epoch:1});
const business=db=>['originals','derived'].map(table=>db.prepare('SELECT * FROM '+table+' ORDER BY path').all());
const all=db=>[...business(db),...['requests','receipts','delete_backups','restore_receipts','backup_clock']
 .map(table=>db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all())];
async function setup(t,checkpoint){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sv-restore-')),file=path.join(dir,'sample.sqlite');
 const db=new DatabaseSync(file);
 t.after(()=>{db.close();fs.rmSync(dir,{recursive:true,force:true});});
 await seed(db);
 db.exec('BEGIN IMMEDIATE');
 db.prepare('UPDATE originals SET row=? WHERE path=?').run('{ "nombre": "Cliente ficticio", "activo": false, "activoRevision": 4 }','sisventas/clientes/old');
 const insert=db.prepare('INSERT INTO originals VALUES(?,?)');
 insert.run('sisventas/ventas/keep',JSON.stringify({clienteKey:'other',total:42.16}));
 insert.run('sisventas/pagos/keepPay',JSON.stringify({ventaKey:'keep',monto:11.15}));
 await publish(db);db.exec('COMMIT');
 const before=business(db),live=context(),current=()=>live;
 const port=bridge({db,current,checkpoint});
 const {operationId,clientKey}=await port.prepare({clientKey:'old'});
 const ref={operationId,clientKey};
 return {db,file,before,live,current,port,ref,open:point=>recovery({db,current,checkpoint:point})};
}
if(process.argv[2]==='--restore'){
 const db=new DatabaseSync('sample.sqlite');
 const api=recovery({db,current:context,checkpoint:mark=>{
  if(mark===process.argv[4])process.exit(mark==='ack'?72:71);
 }});
 api.restore({operationId:process.argv[3],clientKey:'old'}).then(()=>db.close(),e=>{db.close();throw e;});
}else{
 test('Respaldo, reinicio y restauración exacta. Dos acuses perdidos sin repetir efectos',async t=>{
  const {db,file,port,ref,before,open}=await setup(t,mark=>{if(mark==='ack')throw Error('ack');});
  await a.rejects(port.confirm(ref),{code:'SV_CLIENT_DELETE_UNCONFIRMED'});
  a.equal((await port.resolve(ref)).committed,true);
  const after=all(db);
  a.equal(after[0].length,3);
  a.equal(after[4].length,1);
  const backup=JSON.parse(after[4][0].raw);
  a.deepEqual(backup.removed,before[0].filter(r=>!after[0].some(kept=>kept.path===r.path)).map(r=>[r.path,r.row]));
  a.equal(backup.removed.length,5);
  a.deepEqual(open().resolve(ref),{status:'not-restored'});
  function crash(stage,exit){
   const result=spawnSync(process.execPath,[__filename,'--restore',ref.operationId,stage],
    {cwd:path.dirname(file),encoding:'utf8',timeout:10000});
   a.equal(result.status,exit,result.stderr);
  }
  crash('staged',71);
  a.deepEqual(all(db),after);
  crash('ack',72);
  const restored=all(db),ack={...ref,status:'restored',restored:true,count:5};
  a.deepEqual(business(db),before);
  a.deepEqual(image(db),await derive(db));
  a.deepEqual(restored.slice(2,5),after.slice(2,5));
  a.equal(restored[5].length,1);
  const reader=new DatabaseSync(file,{readOnly:true});
  try{a.deepEqual(recovery({db:reader,current:context}).resolve(ref),ack);}finally{reader.close();}
  a.deepEqual(await open().restore(ref),ack);
  a.deepEqual(all(db),restored);
  a.equal((await port.resolve(ref)).committed,true);
  await a.rejects(port.prepare({clientKey:ref.clientKey}),{code:'SV_CLIENT_DELETE_REVIEW'});
 });
 for(const [name,sql] of [
  ['cliente recreado',"INSERT INTO originals VALUES('sisventas/clientes/old','{}')"],
  ['cobro posterior',"UPDATE originals SET row=json_set(row,'$.monto',13) WHERE path='sisventas/pagos/keepPay'"],
  ['original cambiado y vuelto al mismo valor',"UPDATE originals SET row=row||' ' WHERE path='sisventas/clientes/other'; UPDATE originals SET row=rtrim(row) WHERE path='sisventas/clientes/other'"],
  ['índice perdido','DELETE FROM derived WHERE rowid=(SELECT min(rowid) FROM derived)'],
  ['respaldo incompleto',"UPDATE delete_backups SET raw=json_remove(raw,'$.removed[0]')"],
  ['respaldo ausente','DELETE FROM delete_backups'],
  ['acuse adulterado',"UPDATE receipts SET body=json_set(body,'$.count',10)"]
 ])test('Rechazo sin reparar ni sobrescribir · '+name,async t=>{
  const {db,file,ref,open,port}=await setup(t);
  await port.confirm(ref);
  const other=new DatabaseSync(file);
  try{
   other.exec('BEGIN IMMEDIATE');
   // Corrupt the archive out of band to exercise the independent integrity check.
   if(name==='respaldo incompleto')other.exec('DROP TRIGGER lock_delete_backups_UPDATE');
   if(name==='respaldo ausente')other.exec('DROP TRIGGER lock_delete_backups_DELETE');
   if(name==='acuse adulterado')other.exec('DROP TRIGGER lock_receipts_UPDATE');
   other.exec(sql);
   if(name==='cobro posterior')await publish(other);
   other.exec('COMMIT');
  }finally{other.close();}
  const latest=all(db);
  await a.rejects(open().restore(ref),review);
  a.deepEqual(all(db),latest);
 });
 test('Sin autorización, sesión, corte, acuse o referencia exactos no se recupera',async t=>{
  const {db,live,port,ref,open}=await setup(t);
  await port.confirm(ref);
  const unchanged=all(db);
  for(const update of [x=>x.actor.role='administrativo',x=>x.actor.uid='otro',x=>x.actor.permissionRevision++,
   x=>x.actor.impersonating=true,x=>x.actor.canDeleteClient=false,x=>x.databaseId='otro',x=>x.cutId='posterior']){
   update(live);
   await a.rejects(open().restore(ref),review);
   a.deepEqual(open().resolve(ref),{status:'review'});
   Object.assign(live,context());
  }
  for(const change of [{operationId:'otro'},{clientKey:'other'},{rows:[]}]){
   await a.rejects(open().restore({...ref,...change}),review);
  }
  const port2=open(mark=>{if(mark==='staged')live.epoch++;});
  await a.rejects(port2.restore(ref),review);
  a.deepEqual(all(db),unchanged);
 });
 test('Respaldo ausente antes del commit aborta la baja completa',async t=>{
  const {db,ref,before,port,open}=await setup(t);
  db.exec('DROP TRIGGER lock_delete_backups_DELETE');
  db.exec('CREATE TRIGGER lose AFTER INSERT ON receipts BEGIN DELETE FROM delete_backups; END');
  await a.rejects(port.confirm(ref),{code:'SV_CLIENT_DELETE_REVIEW',reason:'aborted'});
  a.deepEqual(business(db),before);
  a.deepEqual(all(db).slice(3,6),[[],[],[]]);
  await a.rejects(open().restore(ref),review);
 });
 test('Restauración bloquea al escritor paralelo y revierte una alteración tardía',async t=>{
  const {db,file,ref,open,port}=await setup(t);
  await port.confirm(ref);
  db.exec("CREATE TRIGGER late AFTER INSERT ON restore_receipts BEGIN DELETE FROM originals WHERE path='sisventas/pagos/keepPay'; END");
  const prior=all(db);
  let exclusion=false;
  const api=open(mark=>{
   if(mark!=='originals')return;
   const other=new DatabaseSync(file,{timeout:0});
   try{
    a.throws(()=>other.exec('BEGIN IMMEDIATE'),{errcode:5});
    a.deepEqual(all(other),prior);
    exclusion=true;
   }finally{other.close();}
  });
  await a.rejects(api.restore(ref),review);
  a.equal(exclusion,true);
  a.deepEqual(all(db),prior);
 });
}
