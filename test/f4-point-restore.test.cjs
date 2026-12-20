'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {DatabaseSync}=require('node:sqlite');
const {spawnSync}=require('node:child_process');
const {restore}=require('./helpers/f4-point-restore.cjs');
const Point=require('./helpers/f4-point.cjs');
const {digest,child}=require('../cotizador/labor-guard');
const DB=require('./helpers/oc-integral-sqlite.cjs');
async function fixture(t){
 const initial=await require('./helpers/oc-preparation-seed.cjs')(t,100,'demo-pagos123');
 await require('./helpers/f8-clients-chain.cjs').setup(initial);
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'f4-copy-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'demo.sqlite');
 const actor={uid:'u',authUid:'u',sessionId:'f8-demo',accessVersion:1};
 const opts={kind:'v4-fictional',file,session:()=>({...actor})};
 await Point.seed({...opts,initial});
 const writer=Point.open(opts),ticket=writer.preview();writer.close();
 const result=spawnSync(process.execPath,['-e',`
  const [moduleFile,file]=process.argv.slice(1);
  const {actor,ticket}=JSON.parse(require('node:fs').readFileSync(0,'utf8'));
  require(moduleFile).open({kind:'v4-fictional',file,session:()=>actor,
   checkpoint:p=>{if(p==='committed')process.exit(76);}}).confirm(ticket);`,
  require.resolve('./helpers/f4-point.cjs'),file],
  {input:JSON.stringify({actor,ticket}),encoding:'utf8',windowsHide:true});
 a.equal(result.status,76,result.stderr);
 const fresh=Point.open(opts);
 try{return {initial,actor,options:{...opts,receipt:fresh.resolve(ticket)}};}finally{fresh.close();}
}
test('F4 restaurar sólo los destinos retirados después de caída, sin semilla ni escritor',async t=>{
 const {options,initial}=await fixture(t);
 const {file,receipt}=options;
 const db=new DatabaseSync(file,{readOnly:true});
 const version=()=>db.prepare('PRAGMA data_version').get().data_version;
 const original=version(),paths=new Set(),dir=path.dirname(file),files=fs.readdirSync(dir);
 let copy;
 try{
  copy=restore({...options,observe:p=>paths.add(p)});
  a.deepEqual(copy.receipt,receipt);
  a.equal(version(),original);
  a.deepEqual(fs.readdirSync(dir),files);
  a.deepEqual(paths,new Set(['oc_ack/'+receipt.id,'sv_labor_receipts/'+receipt.id,'_local_f4/backups/'+digest(receipt.id),
   'sv_chat_roles/u','sv_access_resets/u','sv_permisos/admin']));
  t.diagnostic('Destinos recuperados '+copy.paths.length);
 }finally{db.close();}
 try{
  for(const p of copy.paths)a.deepEqual(copy.read(p),child(initial,p.split('/')));
  a.equal(copy.read('sisventas/ventas/s'),null);
  a.equal(copy.read('sisventas/clientes/c'),null);
  a.equal(copy.read('sisventas/credenciales/102').count,2);
  a.equal(copy.read('sisventas/credencialesPorCliente/demoMain').count,1);
  const group=copy.read('sisventas/clientes_unificados/demoSites');
  a.equal(group.principalLegacyFbKey,'demoMain');
  a.equal(group.cantidadSedes,3);
  group.sedes={};
  a.equal(Object.keys(copy.read('sisventas/clientes_unificados/demoSites').sedes).length,3);
 }finally{copy.close();}
});
test('F4 sin entrega si cambia la cuenta o si no corresponde la constancia',async t=>{
 const {options,actor}=await fixture(t);
 const before=fs.readdirSync(path.dirname(options.file));
 const stat=fs.statSync(options.file,{bigint:true});
 const offline=restore(options);
 try{a.equal(offline.paths.length,20);}finally{offline.close();}
 a.equal(fs.statSync(options.file,{bigint:true}).mtimeNs,stat.mtimeNs);
 a.deepEqual(fs.readdirSync(path.dirname(options.file)),before);
 for(const field of ['id','cutId','reviewHash','backupHash','receiptHash']){
  a.throws(()=>restore({...options,receipt:{...options.receipt,[field]:'0'.repeat(64)}}),/F4_RESTORE_DENIED/);
 }
 let reached=false;
 a.throws(()=>restore({...options,checkpoint:()=>{reached=true;actor.sessionId='otra';}}),/F4_RESTORE_DENIED/);
 a.ok(reached);
 a.deepEqual(fs.readdirSync(path.dirname(options.file)),before);
});

test('F4 un WAL vigente en réplica de ensayo prevalece sobre la imagen anterior',async t=>{
 const {options}=await fixture(t);
 const file=path.join(path.dirname(options.file),'replica.sqlite');
 fs.copyFileSync(options.file,file,fs.constants.COPYFILE_EXCL);
 const db=DB.open(file);
 try{
  const old=fs.statSync(file,{bigint:true}).mtimeNs;
  const args={...options,file};
  let reached=false;
  a.throws(()=>restore({...args,checkpoint:()=>{
   reached=true;
   db.mutate('sv_access_resets/u/required',true);
  }}),/F4_RESTORE_DENIED/);
  a.ok(reached);
  a.ok(fs.statSync(file+'-wal').size>0);
  a.equal(fs.statSync(file,{bigint:true}).mtimeNs,old);
  a.throws(()=>restore(args),/F4_RESTORE_DENIED/);
 }finally{db.close();}
 const original=restore(options);
 try{a.equal(original.paths.length,20);}finally{original.close();}
});
