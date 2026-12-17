'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const M=require('../js/core/operational-read-model'),W=require('../js/core/operational-writes');
const journal=require('../js/modules/inventory-count');
const src='sisventas/inventario_operativo/',idx=M.index+'/inventario_operativo/';
const read=p=>fs.existsSync(p)?JSON.parse(fs.readFileSync(p)): {};
const put=(p,value)=>fs.writeFileSync(p,JSON.stringify(value));
async function child(dir,mode,key){
 const server=path.join(dir,'server'),browser=path.join(dir,'browser');
 const uid=mode==='foreign'?'other':'u',user={uid,getIdToken:async()=>'synthetic'};
 const app={options:{databaseURL:'https://'+(mode==='otherbase'?'other':'demo-local')+'.firebaseio.com'}};
 const data=read(server),storage=read(browser);
 let reads=0;
 const root={fbApp:app,fbDB:{app},fbAuth:{app,currentUser:user},currentRole:'admin',currentUserUid:uid,isAuthenticated:true,
  document:{addEventListener(){},removeEventListener(){}},svCapturarContextoOperacion:()=>()=>user===root.fbAuth.currentUser,
  PERMISOS_ROLES:{admin:{indiceRevision:1}},permisoModulo:m=>['ordenes','productos'].includes(m),
  SVGuardedWrites:require('../js/core/guarded-writes'),SVV4Session:require('../js/core/v4/session'),
  SVOperationalReadModel:M,SVInventoryCountModel:require('../js/core/inventory-count-model.v1'),crypto:globalThis.crypto,
  navigator:{locks:{request:async(k,opt,fn)=>fn(mode!=='locked')}},
  localStorage:{getItem:k=>storage[k]??null,setItem(k,v){if(mode==='quota')throw Error();storage[k]=v;put(browser,storage);},
   removeItem(k){delete storage[k];put(browser,storage);}},
  fetch:async(url,opt)=>{
   reads++;assert.equal(opt.cache,'no-store');
   if(mode==='revoked')root.permisoModulo=()=>false;
   if(mode==='switch')root.currentUserUid='other';
   return {ok:mode!=='deny',json:async()=>data[new URL(url).pathname.slice(1,-5)]};
  }};
 const api=root.SVOperationalWrites=W.create(root,M);
 api.install({sdk:{ref:(_,p)=>p||'',get:async p=>({val:()=>structuredClone(data[p])}),update:async(_,patch)=>{
  if(mode==='before')process.exit(71);
  assert.ok(['after','normal'].includes(mode));
  for(const [k,v] of Object.entries(patch)){
   const base=k.startsWith(idx)?idx+key:src+key;
   const [field,id]=k.slice(base.length+1).split('/');
   if(id)(data[base][field]??={})[id]=v;else data[base][field]=v;
  }
  data.writes++;put(server,data);
  if(mode==='after')process.exit(72);
 }}});
 const session=root.SVV4Session.bind(root),actor=session.capture();
 const j=journal(root,actor,()=>session.current(actor)&&root.permisoModulo('productos'));
 if(mode==='dialog'){
  const nodes=new Map();
  let finish;
  const ready=new Promise(resolve=>{finish=resolve;});
  const element=()=>({style:{},value:'',focus(){},addEventListener(){},querySelectorAll:()=>[],
   parentNode:{insertBefore(){}},showModal(){},querySelector:k=>{
    if(!nodes.has(k))nodes.set(k,element());
    return nodes.get(k);
   }});
  const document=Object.assign(root.document,{getElementById:()=>null,createElement:element,body:{style:{},appendChild(){}}});
  const message=element();
  Object.defineProperty(message,'textContent',{set(v){if(v.startsWith('Confirmados'))finish(v);}});
  nodes.set('[data-status]',message);
  const state={inventory:{p:{general:5,_svReadRevision:7}},started:true,loaded:{inventario_operativo:true},
   readContext:{db:root.fbDB,user,valid:()=>true}};
  root.SisVentasCompras={state};
  require('node:vm').runInNewContext(fs.readFileSync(require.resolve('../js/modules/inventory-count'),'utf8'),
   {window:root,document,TextEncoder,URL});
  root.ocAuditarInventario();
  console.log(JSON.stringify({message:await ready,reads,value:state.inventory.p}));
  return;
 }
 let result;
 try{
  if(['before','after','normal','quota','again','stale'].includes(mode)){
   const row=data[src+key];
   result=await j.save(key,row,{id:'count-'+key,uid,user:'Operador ficticio',reason:'Observación privada',ts:123,
    count:7,expectedRevision:4,expectedReadRevision:mode==='stale'?6:7,expectedReadOperation:'prev',expectedGeneral:5});
  }else result=await j.resolve(key);
 }catch(e){result='blocked';}
 console.log(JSON.stringify({result,reads}));
}
if(process.argv[2]==='worker')child(...process.argv.slice(3)).catch(e=>{console.error(e);process.exitCode=1;});
else{
 const test=require('node:test');
 function setup(t){
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'recount-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const server=path.join(dir,'server'),browser=path.join(dir,'browser'),data={writes:0};
  for(const k of ['p','q']){
   const row={general:5,enCompra:2,stockFlowRevision:4,_svReadRevision:7,_svReadOperation:'prev',ajustesConteo:{history:{fecha:1}}};
   data[src+k]=row;data[idx+k]=M.summary('inventario_operativo',row);
  }
  put(server,data);
  function run(mode,key='p'){
   const r=require('node:child_process').spawnSync(process.execPath,[__filename,'worker',dir,mode,key],{encoding:'utf8'});
   assert.equal(r.status,mode==='before'?71:mode==='after'?72:0,r.stderr+r.stdout);
   return r.stdout?JSON.parse(r.stdout):null;
  }
  return {run,server,browser};
 }
 test('Proceso nuevo recupera únicamente el producto confirmado y respeta un movimiento posterior',t=>{
  const {run,server,browser}=setup(t);
  run('after');run('before','q');
  assert.doesNotMatch(fs.readFileSync(browser,'utf8'),/privada|Operador/);
  const d=read(server);
  for(const base of [src,idx])Object.assign(d[base+'p'],{general:6,stockFlowRevision:6,_svReadRevision:9,_svReadOperation:'later'});
  put(server,d);
  assert.equal(run('resolve','q').result,'blocked');
  assert.equal(run('again','q').result,'blocked');
  const r=run('resolve');assert.equal(r.reads,2);assert.equal(r.result.general,6);
  assert.deepEqual(run('resolve'),{result:null,reads:0});
  assert.equal(Object.keys(read(browser)).length,1);
  assert.equal(d.writes,1);assert.deepEqual(d[src+'p'].ajustesConteo.history,{fecha:1});assert.deepEqual(read(server),d);
 });
 test('Reabrir el diálogo real inicia conciliación sin pulsar Guardar',t=>{
  const {run,server,browser}=setup(t);
  run('after');const before=read(server);
  const result=run('dialog');
  assert.equal(result.message,'Confirmados: 1. Pendientes de verificar: 0.');
  assert.equal(result.value.general,7);assert.equal(result.reads,2);
  assert.deepEqual(read(browser),{});assert.deepEqual(read(server),before);
 });
 test('Identidad, permisos, lectura fallida y bloqueo entre pestañas conservan la intención exacta',t=>{
  const {run,server,browser}=setup(t);run('after');const prev=read(browser);
  for(const mode of ['foreign','otherbase','switch','revoked','deny','locked']){
   const r=run(mode);
   if(['foreign','otherbase'].includes(mode))assert.deepEqual(r,{result:null,reads:0});
   else assert.equal(r.result,'blocked');
   assert.deepEqual(read(browser),prev);
  }
  assert.equal(run('resolve').result.general,7);assert.equal(read(server).writes,1);
 });
 test('Evidencia parcial o incoherente nunca libera el producto',t=>{
  const {run,server,browser}=setup(t);run('after');const prev=read(browser),original=read(server);
  for(const mutate of [d=>delete d[src+'p'].ajustesConteo,d=>d[src+'p'].ajustesConteo['count-p'].motivo='otra cosa',
    d=>d[idx+'p'].general=9,d=>delete d[idx+'p'],d=>{for(const b of [src,idx])d[b+'p']._svReadOperation='other';}]){
   const d=structuredClone(original);mutate(d);put(server,d);
   assert.equal(run('resolve').result,'blocked');assert.deepEqual(read(browser),prev);assert.deepEqual(read(server),d);
  }
 });
 test('Conflicto antes del envío no deja una intención imposible de conciliar',t=>{
  const {run,server,browser}=setup(t);
  assert.equal(run('stale').result,'blocked');assert.deepEqual(read(browser),{});assert.equal(read(server).writes,0);
  assert.equal(run('normal').result.committed,true);
 });
 test('Almacenamiento fallido impide envío y el acuse normal no requiere lectura al reiniciar',t=>{
  const {run,server}=setup(t);assert.equal(run('quota').result,'blocked');assert.equal(read(server).writes,0);
  assert.equal(run('normal').result.committed,true);assert.deepEqual(run('resolve'),{result:null,reads:0});
 });
}
