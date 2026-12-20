'use strict';
// Requiere la fixture F2 de Arquitectura con afterSeed y readOC de coordinación.
const {test}=require('node:test'),a=require('node:assert/strict');
const P=require('./helpers/f4-point.cjs'),{fixture}=require('./helpers/f2-point-fixture.cjs');
const {setup}=require('./helpers/f8-clients-chain.cjs');
const Store=require('../cotizador/purchase-receipt-sqlite-v4');
const {spawnSync}=require('node:child_process');
function crash(options,ticket){
 const code=`
 const [moduleFile,file]=process.argv.slice(1);
 const {actor,ticket}=JSON.parse(require('node:fs').readFileSync(0,'utf8'));
 const api=require(moduleFile).open({kind:'v4-fictional',file,session:()=>actor,
  checkpoint:name=>{if(name==='committed')process.exit(76);}});
 api.confirm(ticket);`;
 const result=spawnSync(process.execPath,['-e',code,require.resolve('./helpers/f4-point.cjs'),options.file],
  {input:JSON.stringify({actor:options.session(),ticket}),encoding:'utf8',windowsHide:true});
 a.equal(result.status,76,result.stderr);
}
test('F2/F4 un archivo, tres preparaciones, recepción, caída, anulación y recuperación puntual',async t=>{
 let opts,api,ticket;
 const paths=new Set(),factory=(file,base)=>{
  const store=Store.open(file,base);
  const wrap=v=>({...v,read:p=>{
   paths.add(p);
   a.ok(!['sisventas','sv_labor_receipts','sv_chat_roles','sv_permisos','sv_access_resets'].includes(p));
   if(p.startsWith('sisventas/'))a.ok(p.split('/').length>=3,p);
   return v.read(p);
  }});
  return {...store,snapshot:()=>wrap(store.snapshot()),atomic:fn=>store.atomic(tx=>fn(wrap(tx)))};
 };
 const x=await fixture(t,{setup,afterSeed:async ({file,initial,current,sessionId})=>{
  const session=()=>({uid:current().uid,authUid:current().uid,sessionId,accessVersion:current().svAccessVersion});
  opts={file,initial:structuredClone(initial),kind:'v4-fictional',session,readOC:id=>x.readOC(id),storeFactory:factory};
  await P.install(opts);api=P.open(opts);ticket=api.preview();
 }});
 try{
  a.throws(()=>api.confirm(ticket));
  await api.refreshPrepared();
  const pre=api.preview();
  await x.receive();
  a.throws(()=>api.confirm(pre));
  await a.rejects(api.refreshPrepared());
  await api.refreshPrepared({receiptId:'receipt01'});
  const r=api.preview();
  a.notEqual(pre.id,r.id);a.equal(r.counts.credenciales,3);
  const stock=x.db.point('sisventas/inventario_operativo/p0'),order=x.db.point('sisventas/ordenes/'+x.orderKey);
  const before=x.db.count();
  api.close();api=null;
  crash(opts,r);
  a.equal(x.db.count(),before+1);
  a.deepEqual(x.db.point('sisventas/inventario_operativo/p0'),stock);
  a.deepEqual(x.db.point('sisventas/ordenes/'+x.orderKey),order);
  a.equal(x.db.point('sisventas/clientes_unificados/demoSites'),null);
  await x.annul();
  a.equal(x.recover('receipt').committed,true);
  a.equal(x.recover('annul').committed,true);
  const after=x.db.count();
  paths.clear();
  api=P.open({...opts,initial:undefined,readOC:undefined});
  const ack=api.resolve(r);
  a.equal(ack.status,'committed');
  a.equal(paths.size,5);
  a.deepEqual(api.confirm(r),ack);
  a.equal(x.db.count(),after);
  a.equal(after,before+2);
 }finally{api?.close();}
});
