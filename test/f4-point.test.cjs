'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const Point=require('./helpers/f4-point.cjs');
const DB=require('./helpers/oc-integral-sqlite.cjs');
async function fixture(t){
 const initial=await require('./helpers/oc-preparation-seed.cjs')(t,100,'demo-pagos123');
 await require('./helpers/f8-clients-chain.cjs').setup(initial);
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'f4-point-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'point.sqlite'),session=()=>({uid:'u',authUid:'u',sessionId:'f8-demo',accessVersion:1});
 const options={kind:'v4-fictional',file,session};
 await Point.seed({...options,initial,session});
 return {options,initial};
}

const {digest,child}=require('../cotizador/labor-guard');
const {spawnSync}=require('node:child_process');
function crash(options,ticket,phase){
 const code=`
 const [moduleFile,file,phase]=process.argv.slice(1);
 const {actor,ticket}=JSON.parse(require('node:fs').readFileSync(0,'utf8'));
 const api=require(moduleFile).open({kind:'v4-fictional',file,session:()=>actor,
  observe:p=>require('node:fs').writeSync(1,p+'\\n'),
  checkpoint:name=>{if(name===phase)process.exit(76);}});
 api.confirm(ticket);`;
 const result=spawnSync(process.execPath,['-e',code,require.resolve('./helpers/f4-point.cjs'),options.file,phase],
  {input:JSON.stringify({actor:options.session(),ticket}),encoding:'utf8',windowsHide:true});
 a.equal(result.status,76,result.stderr);
 return result.stdout.trim().split(/\r?\n/);
}
const authPaths=['sv_chat_roles/u','sv_access_resets/u','sv_permisos/admin'];
function inspect(options,fn){
 const db=DB.open(options.file);
 try{return fn(db);}finally{db.close();}
}
test('F4 caída antes y después del commit, otro cambio y recuperación puntual',async t=>{
 const {options,initial}=await fixture(t),reads=[];
 const open=()=>Point.open({...options,observe:p=>reads.push(p)});
 const api=open(),ticket=api.preview();api.close();
 const slot='_local_f4/backups/'+digest(ticket.id),receipt='sv_labor_receipts/'+ticket.id;
 const rolledBack=crash(options,ticket,'staged');
 inspect(options,db=>{
  a.equal(db.one(ticket.id),null);a.equal(db.point(slot),null);a.equal(db.point(receipt),null);
  a.deepEqual(db.point('sisventas/clientes/demoMain'),initial.sisventas.clientes.demoMain);
 });
 const committed=crash(options,ticket,'committed');
 const edit='sisventas/clientes/c/nombre';
 const allowed=new Set([...authPaths,slot,receipt,'_local_f4/valid','_local_f4/plan/demoSites','sv_labor_guard']);
 const expected=inspect(options,db=>{
  const saved=JSON.parse(db.point(slot)),r=db.point(receipt);
  a.equal(db.count(),1);a.equal(digest(saved),r.result.backupHash);
  a.equal(saved.row.paths.length,Object.keys(saved.old).length);
  for(const p of saved.row.paths){
   a.match(p,/^(sisventas\/(clientes|clientes_unificados|clientes_unificados_indice|credencialesPorCliente|credenciales)\/[^/]+|sv_client_accounts\/v1\/directory\/.+)$/);
   allowed.add(p);a.deepEqual(saved.old[p],child(initial,p.split('/')));a.equal(db.point(p),null);
  }
  a.equal(saved.old['sisventas/credenciales/102'].count,2);
  a.equal(saved.old['sisventas/credencialesPorCliente/demoMain'].count,1);
  a.ok(db.point('sisventas/clientes/c'));
  db.mutate(edit,'Cambio posterior ficticio');
  return {status:'committed',id:ticket.id,reviewHash:ticket.reviewHash,backupHash:digest(saved),receiptHash:digest(r),cutId:r.result.cutId};
 });
 for(const p of [...reads,...rolledBack,...committed])a.ok(allowed.has(p),p);
 reads.length=0;
 const fresh=open();
 try{
  a.deepEqual(fresh.resolve(ticket),expected);
  a.deepEqual([...new Set(reads)].sort(),[...authPaths,slot,receipt].sort());
  t.diagnostic(JSON.stringify({confirmPoints:new Set(committed).size,recoveryPoints:new Set(reads).size,lookupById:1}));
  a.deepEqual(fresh.confirm(ticket),expected);
 }finally{fresh.close();}
 inspect(options,db=>{
  a.equal(db.count(),1);a.equal(db.point(edit),'Cambio posterior ficticio');
  db.mutate('sv_permisos/admin/indiceRevision',99);
 });
 const revoked=open();
 try{a.throws(()=>revoked.resolve(ticket),/F4_POINT_REVIEW/);}finally{revoked.close();}
});
test('F4 dependencia nueva invalida el corte aunque los destinos no cambien',async t=>{
 const {options}=await fixture(t),api=Point.open(options);
 try{
  const ticket=api.preview();
  inspect(options,db=>db.mutate('sisventas/ventas/new',{id:'V2',clienteFbKey:'demoSecond'}));
  a.throws(()=>api.confirm(ticket),/F4_POINT_REVIEW/);
  inspect(options,db=>{a.equal(db.count(),0);a.ok(db.point('sisventas/clientes/demoSecond'));});
 }finally{api.close();}
});
