'use strict';
// Default mode only builds and checks synthetic batches. Native mode owns a fresh local fixture.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {createHash}=require('node:crypto');
const {load}=require('../test/helpers/app-functions.cjs');
const Session=require('../js/core/v4/session');
const Count=require('../js/core/inventory-count-model.v1');
const Project=require('../js/core/operational-read-model');
const Writer=require('../js/core/operational-writes');
const pin='8358686c95c2a03bbc33fd1d2884b483d8405503035a684d16086b8db6df7121';
const source='sisventas/inventario_operativo/p',summary='sisventas/compras_resumen/inventario_operativo/p';
const domain='inventario_operativo',uid='uid';
const at=(data,p)=>p.split('/').reduce((v,k)=>v?.[k],data);
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
function seed(){
 const item={codigo:'P-FIC',descripcion:'Producto ficticio',general:5,enCompra:2,stockFlowRevision:2,
   _svReadRevision:3,_svReadOperation:id(1)};
 return {
  sv_chat_roles:{[uid]:{activo:true,rol:'admin'}},
  sv_permisos:{admin:{indiceVersion:2,indiceRevision:1,indiceModulos:{ordenes:true}}},
  sisventas:{config:{stockFlow:{schema:1,ready:true,cutId:'cut'}},
    productos:{p:{codigo:item.codigo,descripcion:item.descripcion,unidad:'Unidad'}},
    inventario_operativo:{p:item},compras_resumen:{inventario_operativo:{p:Project.summary(domain,item)}}}
 };
}
function command(n,ts){
 return {id:id(10+n),uid,user:'Ficticio',ts,count:n===1?7:6,reason:'Recuento de oficina',
   expectedGeneral:5,expectedRevision:2,code:'P-FIC',description:'Producto ficticio',unitCount:true};
}
function client(initial,n,read,send,byFields=false){
 const app={options:{databaseURL:'https://fixture.invalid'}};
 const host={document:new EventTarget(),fbApp:app,fbAuth:{app,currentUser:{uid}},fbDB:{app},
  currentUserUid:uid,currentRole:'admin',currentUser:'Ficticio',isAuthenticated:true,
  PERMISOS_ROLES:initial.sv_permisos,PERMISOS_DEFAULT:{},crypto:{randomUUID:()=>id(20+n)},
  SVV4Session:Session,fbRef:(_,key)=>key};
 host.window=host;
 load(host,['svCapturarContextoOperacion','rolActualNormalizado','esAdmin','esModuloNuevoSinRegistro','permisoModulo']);
 const session=Session.bind(host),actor=session.capture();
 const guard=()=>{
   if(!session.current(actor)||actor.viewing||actor.role!=='admin'||!session.canOpen(actor,'ordenes'))
     throw Error('RECOUNT_SESSION');
 };
 const port=Writer.create(host,Project);
 port.install({sdk:{ref:host.fbRef,get:async p=>{
   assert.ok(p===source||(byFields&&(p===summary||p==='sisventas/productos/p')));const row=await read(p);return {val:()=>structuredClone(row)};
 },update:(_,patch)=>send(patch)}});
 host.SVOperationalWrites=port;
 vm.runInContext(fs.readFileSync(require.resolve('../js/core/guarded-writes'),'utf8'),host);
 if(byFields){
  host.SVInventoryCountModel=Count;
  host.SVGuardedWrites=require('../js/core/guarded-writes');
  const view=at(initial,summary);
  return cmd=>port.recount(source.split('/').at(-1),{...cmd,expectedReadRevision:view?view._svReadRevision:cmd.expectedReadRevision,expectedReadOperation:view?view._svReadOperation:cmd.expectedReadOperation});
 }
 return async cmd=>{
   try{
    guard();
    Count.plan(at(initial,source),cmd);
    return await host.SVGuardedWrites.restTransaction(host.fbRef(host.fbDB,source),current=>{
      guard();return Count.plan(current,cmd);
    });
   }finally{session.dispose();}
 };
}
function checkBatch(initial,patch,cmd,n){
 const row=patch[source];
 assert.deepEqual(Object.keys(patch).sort(),[source,summary].sort());
 const expected=Count.plan(at(initial,source),cmd);
 assert.deepEqual(row,{...expected,_svReadRevision:at(initial,source)._svReadRevision+1,_svReadOperation:id(20+n)});
 assert.deepEqual(patch[summary],Project.summary(domain,row));
 assert.equal(row.stockFlowRevision,3);
 assert.equal(row.general,cmd.count);
 assert.equal(row.enCompra,2);
 assert.equal(row.ajustesConteo[cmd.id].cantidadAnterior,5);
 assert.equal(row.ajustesConteo[cmd.id].usuarioUid,uid);
 assert.deepEqual(Count.plan(row,cmd),row);
}
async function prepare(initial,n,ts){
 const cmd=command(n,ts),stop=Error('CAPTURE_ONLY');
 let patch;
 const run=client(initial,n,p=>at(initial,p),async batch=>{patch=structuredClone(batch);throw stop;});
 await assert.rejects(run(cmd),error=>error===stop);
 checkBatch(initial,patch,cmd,n);
 return {cmd,patch};
}
function verifyFile(file){
 const buf=fs.readFileSync(file);
 assert.equal(createHash('sha256').update(buf).digest('hex'),pin,'Candidato distinto del ensayado');
 return buf.length;
}
async function offline(){
 const initial=seed(),a=await prepare(initial,1,1710000000000),b=await prepare(initial,2,1710000000001);
 assert.notEqual(a.patch[source]._svReadOperation,b.patch[source]._svReadOperation);
 assert.throws(()=>Count.plan(a.patch[source],b.cmd),/stock cambió/);
 return {prepared:2,clientStaleRejected:true,native:'NOT_RUN'};
}
// The caller supplies a dedicated fixture seeded with seed(). No initialization of an existing namespace.
async function run(emu,initial=seed()){
 assert.deepEqual(await emu.get('sisventas'),initial.sisventas);
 const ts=Date.now();
 const stale=await prepare(initial,2,ts);
 const first=command(1,ts);
 let sent=0,accepted;
 const save=client(initial,1,async p=>{
   const response=await emu.request(p,'GET',undefined,uid);
   assert.equal(response.status,200,'RECOUNT_READ_NOT_CONFIRMED');
   return response.json();
 },async patch=>{
   assert.equal(++sent,1);
   checkBatch(initial,patch,first,1);
   const response=await emu.request('','PATCH',patch,uid);
   await response.body?.cancel();
   if(response.status!==200){
     assert.deepEqual(await emu.get('sisventas'),initial.sisventas);
     throw Error('RECOUNT_POSITIVE_NOT_CONFIRMED HTTP '+response.status+'; STALE_NOT_RUN');
   }
   accepted=structuredClone(patch);
 });
 const result=await save(first);
 assert.equal(result.committed,true);
 assert.equal(sent,1);
 const after=await emu.get('sisventas');
 const expected=structuredClone(initial.sisventas);
 expected.inventario_operativo.p=accepted[source];
 expected.compras_resumen.inventario_operativo.p=accepted[summary];
 assert.deepEqual(after,expected);
 assert.throws(()=>Count.plan(accepted[source],stale.cmd),/stock cambió/);
 const response=await emu.request('','PATCH',stale.patch,uid);
 assert.equal(response.status,401,'STALE_BATCH_NOT_REJECTED');
 assert.deepEqual(await response.json(),{error:'Permission denied'});
 assert.deepEqual(await emu.get('sisventas'),after);
 return {positive:'PASS',staleBatch:'REJECTED',unchanged:true,general:7,revision:3,readRevision:accepted[source]._svReadRevision};
}
async function main(){
 const [mode,file]=process.argv.slice(2);
 if(!['--prepare','--native'].includes(mode)||!file)throw Error('Indicar --prepare o --native y ruta del candidato local');
 const bytes=verifyFile(file);
 console.log(JSON.stringify({pin,bytes,...await offline()}));
 if(mode==='--prepare')return;
 process.env.SV_OT_FIELDS_RULES_BASE=path.resolve(file);
 const native=require('../test/helpers/ot-fields-native-rules-fixture.cjs');
 const runtime={...native.prerequisites(),rulesSetupTimeoutMs:120000};
 if(runtime.missing.length)throw Error('Faltan dependencias locales del emulador');
 const emu=await native.create({runtime,exactRules:true,state:seed()});
 try{console.log(JSON.stringify(await run(emu)));}finally{await emu.close();}
}
module.exports={seed,command,prepare,offline,verifyFile,run,source,summary,client};
if(require.main===module)main().catch(error=>{console.error(error.message);process.exitCode=1;});
