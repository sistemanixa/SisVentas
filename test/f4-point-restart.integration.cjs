'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const Point=require('./helpers/f4-point.cjs');
const {arm,resume}=require('./helpers/f4-point-resume.cjs');
const {fixture}=require('./helpers/f2-point-fixture.cjs');
const {setup}=require('./helpers/f8-clients-chain.cjs');
const DB=require('./helpers/oc-integral-sqlite.cjs');
const Store=require('../cotizador/purchase-receipt-sqlite-v4');
const active=()=>({uid:'u',authUid:'u',accessVersion:1,sessionId:'demo-pagos123'});
const kind='v4-fictional';
if(process.argv[2]==='writer'){
 test('writer',async t=>{
  let opts;
  const x=await fixture(t,{setup,afterSeed:async({file,initial,sessionId})=>{
   a.equal(sessionId,active().sessionId);
   opts={file,initial:structuredClone(initial),session:active,kind};
   await Point.install(opts);
  }});
  const api=Point.open(opts);
  const review=await api.refreshPrepared();
  const publicKeys={receipt:x.keys.receipt.publicKey,annul:x.keys.annul.publicKey};
  if(process.argv[3]!=='absent')arm({...opts,publicKeys},review);
  api.close();
  if(process.argv[3]==='before')x.db.mutate('sisventas/ventas/foreign',{id:'V2',clienteFbKey:'demoMain'});
  await x.receive();
  x.db.close();
  fs.writeSync(1,JSON.stringify({file:x.file,review})+'\n');
  process.exit(76);
 });
}else{
 function writer(t,mode){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'f4-process-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const child=spawnSync(process.execPath,[__filename,'writer',mode],{windowsHide:true,encoding:'utf8',
   env:{...process.env,TMP:dir,TEMP:dir,TMPDIR:dir,NODE_TEST_CONTEXT:''}});
  a.equal(child.status,76,child.stderr+child.stdout);
  const cut=JSON.parse(child.stdout.trim().split(/\r?\n/).at(-1));
  a.equal(path.dirname(path.dirname(cut.file)),dir);
  return cut;
 }
 function instrument(paths){
  return (file,base)=>{
   const store=Store.open(file,base);
   const wrap=v=>({...v,read:p=>{
    paths.add(p);
    a.ok(!['sisventas','sv_labor_receipts','sv_chat_roles','sv_permisos','sv_access_resets','sv_purchase_pending'].includes(p));
    if(p.startsWith('sisventas/'))a.ok(p.split('/').length>=3,p);
    return v.read(p);
   }});
   return {...store,snapshot:()=>wrap(store.snapshot()),atomic:fn=>store.atomic(tx=>fn(wrap(tx)))};
  };
 }
 test('F4 nueva autoridad después de cierre total, sin semilla, ni emisor ni clave privada',t=>{
  const {file,review}=writer(t,'ready'),paths=new Set();
  const args={kind,file,session:active,storeFactory:instrument(paths)};
  const api=Point.open(args);
  try{
   a.throws(()=>api.confirm(review));
   const next=resume(args);
   a.notEqual(next.id,review.id);
   a.deepEqual(next,api.preview());
   a.throws(()=>api.confirm(review));
   a.throws(()=>resume(args));
   const ack=api.confirm(next);
   a.deepEqual(api.resolve(next),ack);
   for(const path of ['sisventas/clientes/c','sisventas/pagos/p','sisventas/ordenes_trabajo/ot'])a.equal(paths.has(path),false,path);
   t.diagnostic('Rutas distintas del ciclo F4 posterior al cierre: '+paths.size);
  }finally{api.close();}
 });
 for(const mode of ['before','absent'])test('F4 conserva rechazo '+mode,t=>{
  const {file}=writer(t,mode);
  a.throws(()=>resume({kind,file,session:active}));
  const api=Point.open({kind,file,session:active});
  try{a.throws(()=>api.preview());}finally{api.close();}
 });
 test('F4 revalidación de sesión, revisión, comprobante y cambios posteriores',t=>{
  const {file}=writer(t,'ready');
  const args={kind,file,session:active};
  a.throws(()=>resume({...args,session:()=>({...active(),sessionId:'otra'})}));
  // Cada alteración se hace en una réplica ya cerrada y sin WAL.
  a.equal(fs.existsSync(file+'-wal'),false);
  for(const [index,[p,v]] of [
   ['sv_permisos/admin/indiceRevision',90],
   ['sv_access_resets/u/required',true],
   ['sisventas/ventas/otra',{id:'V2',clienteFbKey:'demoKeep'}],
   ['_local_oc/backups/'+require('../cotizador/labor-guard').digest('receipt01'),null]
  ].entries()){
   const copy=file+'.'+index;
   fs.copyFileSync(file,copy,fs.constants.COPYFILE_EXCL);
   const db=DB.open(copy);
   try{
    db.mutate(p,v);
    a.throws(()=>resume({...args,file:copy}));
    a.ok(db.point('sisventas/clientes/demoMain'));
   }finally{db.close();}
  }
 });
}
