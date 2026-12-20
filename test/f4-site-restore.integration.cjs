'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const {digest}=require('../cotizador/labor-guard');
const {fixture}=require('./helpers/f2-point-fixture.cjs');
const {setup}=require('./helpers/f8-clients-chain.cjs');
const Point=require('./helpers/f4-point.cjs'),Site=require('./helpers/f4-site-port.cjs');
const {restoreSite}=require('./helpers/f4-site-restore.cjs');
const Controller=require('../js/core/v4/admin-delete-controller');
const DB=require('./helpers/oc-integral-sqlite.cjs');
const session=()=>({uid:'u',authUid:'u',sessionId:'demo-pagos123',accessVersion:1}),kind='v4-fictional';
const stamp=file=>require('node:crypto').createHash('sha256').update(fs.readFileSync(file)).digest('hex');
if(process.argv[2]==='writer'){
 test('F4 escritor',async t=>{
  const clientKey=process.argv[3];
  let opts;
  const x=await fixture(t,{setup,afterSeed:async({file,initial})=>{
   opts={file,kind,session,initial:structuredClone(initial)};
   await Point.install(opts);await Site.prepareSites(opts);
  }});
  const plan=Point.open({...opts,readOC:id=>x.readOC(id)});
  await x.receive();await plan.refreshPrepared({receiptId:'receipt01'});plan.close();
  const read=x.db.point,paths=JSON.parse(read('_local_f4/plan/demoSites')).paths;
  const expected=digest(Object.fromEntries(paths.map(p=>[p,read(p)])));
  const unrelated=['sisventas/clientes/c','sisventas/pagos/p','sisventas/ordenes_trabajo/ot'];
  const third=digest(unrelated.map(read));
  let held=null;
  const storage={getItem:()=>held,setItem:(_,value)=>held=value,removeItem:()=>held=null};
  const site=Site.open({file:x.file,kind,session,clientKey,storage,checkpoint:stage=>{if(stage==='committed')throw Error('acuse perdido');}});
  const api=Controller.create(site.port);
  const preview=await api.preview(api.request({scope:'domicilio',groupKey:'demoSites',clientKey}));
  a.equal((await api.confirm(preview)).status,'unknown');
  const ref=api.pending();
  api.dispose();site.close();
  a.equal(digest(unrelated.map(read)),third);
  await x.annul();
  const other=digest(unrelated.map(read));
  x.db.close();
  fs.writeSync(1,JSON.stringify({file:x.file,expected,other,ref})+'\n');
  process.exit(76);
 });
}else{
 for(const clientKey of ['demoMain','demoSecond'])test('F4 copia independiente después de reinicio '+clientKey,async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'f4-restore-site-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const child=spawnSync(process.execPath,[__filename,'writer',clientKey],{encoding:'utf8',windowsHide:true,
   env:{...process.env,TMP:dir,TEMP:dir,TMPDIR:dir,NODE_TEST_CONTEXT:''}});
  a.equal(child.status,76,child.stderr+child.stdout);
  const {file,expected,other,ref}=JSON.parse(child.stdout.trim().split(/\r?\n/).at(-1));
  a.equal(path.dirname(path.dirname(file)),dir);
  const before=stamp(file),files=fs.readdirSync(path.dirname(file)),paths=new Set();
  const options={file,kind,session,ref,clientKey};
  const copy=await restoreSite({...options,observe:p=>paths.add(p)});
  try{
   a.equal(copy.receipt.status,'committed');
   a.equal(digest(Object.fromEntries(copy.paths.map(p=>[p,copy.point(p)]))),expected);
   a.equal(copy.paths.length,20);
   a.equal(copy.point('sisventas/clientes_unificados/demoSites').cantidadSedes,3);
   a.equal(copy.point('sisventas/credenciales/102').owner,'demoSecond');
   a.equal(copy.point('sisventas/credencialesPorCliente/demoMain').owner,'demoMain');
   a.equal(copy.point('sisventas/clientes/demoMain').dir,'demoMain');
   for(const p of ['sisventas/clientes/c','sisventas/pagos/p','sisventas/ordenes_trabajo/ot']){
    a.equal(paths.has(p),false);a.equal(copy.point(p),null);
   }
   t.diagnostic(JSON.stringify(copy.cost));
   a.equal(copy.cost.distinct,paths.size);
   a.equal(stamp(file),before);
   a.deepEqual(fs.readdirSync(path.dirname(file)),files);
   const denied=/F4_SITE_RESTORE_DENIED/;
   await a.rejects(restoreSite({...options,clientKey:clientKey==='demoMain'?'demoSecond':'demoMain'}),denied);
   await a.rejects(restoreSite({...options,ref:{...copy.receipt,receiptHash:'0'.repeat(64)}}),denied);
   await a.rejects(restoreSite({...options,session:()=>({...session(),accessVersion:2})}),denied);
   const user=session();
   let staged=false;
   await a.rejects(restoreSite({...options,session:()=>({...user}),checkpoint:()=>{staged=true;user.sessionId='otra';}}),denied);
   a.ok(staged);
   for(const [i,[p,value]] of [
    ['sv_access_resets/u/required',true],
    ['sv_permisos/admin/acciones/clientes/eliminar',false],
    ['sisventas/clientes/demoKeep/dir','Cambio posterior'],
    [clientKey==='demoMain'?'sisventas/credenciales/102/owner':'sisventas/credencialesPorCliente/demoMain/owner','otro'],
    ['_local_f4/site/archives/'+ref.id,null]
   ].entries()){
    const replica=file+'.'+i;
    fs.copyFileSync(file,replica,fs.constants.COPYFILE_EXCL);
    const db=DB.open(replica);
    try{db.mutate(p,value);await a.rejects(restoreSite({...options,file:replica}),denied);}finally{db.close();}
   }
   a.equal(stamp(file),before);
   const oracle=DB.open(file);
   try{
    a.equal(digest(['sisventas/clientes/c','sisventas/pagos/p','sisventas/ordenes_trabajo/ot'].map(oracle.point)),other);
    a.equal(oracle.point('sisventas/clientes_unificados/demoSites').cantidadSedes,2);
    a.equal(copy.point('sisventas/clientes_unificados/demoSites').cantidadSedes,3);
   }finally{oracle.close();}
  }finally{copy.close();}
 });
}
