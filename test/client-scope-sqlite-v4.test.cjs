'use strict';
// Almacén de pruebas local. Sólo contiene manifiestos sintéticos sin secretos.
const a=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const {digest,put}=require('../cotizador/labor-guard');
const {fixture}=require('./helpers/scoped-client-fixture.cjs');
const read=(db,k)=>JSON.parse(db.prepare('SELECT body FROM docs WHERE k=?').get(k)?.body??'null');
function execute(file,scope,cut){
 const db=new DatabaseSync(file);
 const f=fixture(scope),context=read(db,'source'),h=f.service.prepare(context);
 const save=db.prepare('INSERT OR REPLACE INTO docs VALUES (?,?)');
 db.exec('BEGIN IMMEDIATE');
 const fresh=read(db,'source'),backup=read(db,'backup');
 a.equal(digest(backup),h.sourceHash);
 const patch=f.service.decide(h,fresh,f.backup(h));
 let count=0;
 for(const [name,value]of Object.entries(patch)){
  const [app,domain,...rest]=name.split('/'),root=app+'/'+domain;
  fresh.snapshot.originals[root]=put(fresh.snapshot.originals[root],rest,value);
  save.run('source',JSON.stringify(fresh));
  if(++count===2&&cut==='partial')process.exit(41);
 }
 save.run('receipt',JSON.stringify({id:'fixture-only',scope,sourceHash:h.sourceHash,resultHash:digest(fresh.snapshot)}));
 if(cut==='staged')process.exit(42);
 db.exec('COMMIT');
 if(cut==='lost')process.exit(43);
 db.close();
}
if(process.argv[2]==='worker')execute(...process.argv.slice(3));
else{
 const test=require('node:test'),{spawnSync}=require('node:child_process');
 for(const scope of ['principal','segunda','grupo'])for(const [cut,exit] of Object.entries({partial:41,staged:42,lost:43,normal:0})){
  test('Cliente '+scope+' · interrupción '+cut,t=>{
   const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sv-address-synthetic-'));
   t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
   const file=path.join(dir,'synthetic.sqlite'),before=fixture(scope).context;
   let db=new DatabaseSync(file);
   db.exec('CREATE TABLE docs(k TEXT PRIMARY KEY,body TEXT NOT NULL)');
   const add=db.prepare('INSERT INTO docs VALUES (?,?)');
   add.run('source',JSON.stringify(before));add.run('backup',JSON.stringify(before.snapshot));db.close();
   const result=spawnSync(process.execPath,[__filename,'worker',file,scope,cut],{encoding:'utf8',windowsHide:true});
   a.equal(result.status,exit,result.stderr);
   db=new DatabaseSync(file);
   try{
    const restored=read(db,'source'),receipt=read(db,'receipt');
    a.deepEqual(read(db,'backup'),before.snapshot);
    if(exit===41||exit===42){a.equal(receipt,null);a.deepEqual(restored,before);return;}
    a.equal(receipt.scope,scope);a.equal(receipt.resultHash,digest(restored.snapshot));
    const raw=restored.snapshot.originals,old=before.snapshot.originals;
    a.deepEqual(raw['sisventas/clientes'].otro,old['sisventas/clientes'].otro);
    for(const k of ['principal','segunda']){
     const deleted=scope==='grupo'||scope===k;
     for(const [d,id] of [['credencialesPorCliente',k],['credenciales',k==='principal'?'101':'102']]){
      const name='sisventas/'+d;
      a.deepEqual(raw[name][id],deleted?undefined:old[name][id]);
     }
     const row=raw['sisventas/clientes'][k];
     if(!deleted)a.deepEqual(row,old['sisventas/clientes'][k]);
     else if(scope==='principal'){a.equal(row.dir,undefined);a.equal(row.telefono,'telefono');}
     else a.equal(row,undefined);
    }
    a.deepEqual(read(db,'receipt'),receipt);
    a.throws(()=>fixture(scope).service.prepare(restored),{code:'SV_CLIENT_DELETE_REVIEW'});
   }finally{db.close();}
  });
 }
}
