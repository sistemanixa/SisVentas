'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),Host=require('../js/modules/client-account-host.v1'),Metadata=require('./helpers/client-account-mode-metadata.cjs');
const flush=()=>new Promise(r=>setImmediate(r));
function fixture(){
 const events=new Map(),watches=[],counts={browse:0,reset:0,invalidate:0},ready={value:false};let revision=1,gate=null;
 const doc={hidden:false,getElementById:()=>null,addEventListener(n,fn){const list=events.get(n)||[];list.push(fn);events.set(n,list);}};
 const root={document:doc,SV_CLIENT_ACCOUNTS_ROLLOUT:{schema:1,enabled:true},currentUserUid:'u',currentRole:'admin',fbAuth:{currentUser:{uid:'u'}},fbDB:{},PERMISOS_ROLES:{admin:{indiceRevision:1}},navigator:{onLine:true},_svPaginaDesdeRuta:()=> 'cuentacorriente',permisoModulo:()=>true,svPuedeLeerDominio:()=>true,fbRef:(_,p)=>p,
  fbGet:async p=>({val:()=>Metadata.value(p,{schema:1,ready:true,generation:'g',writerMode:'coordinated-v1'})}),
  fbOnValue(p,fn,error){const watch={p,fn,error,stopped:false};watches.push(watch);return()=>watch.stopped=true;},
  SVDataReadiness:{status:()=>({ready:ready.value}),invalidate(){counts.invalidate++;ready.value=false;},beginSource(){return {ready(){ready.value=true;},cancel(){ready.value=false;},error(){ready.value=false;}};}},
  SVClientAccountReader:{create:()=>({reset(){counts.reset++;},async browse(){counts.browse++;if(gate)await gate;return {generation:'g',revision,totals:{accounts:0,debtors:0,balanceCents:0},rows:[],cursor:null,hasMore:false};}})}
 };
 const coverageOnValue=root.fbOnValue,projectionWatches=[];
 root.fbOnValue=(path,next,error)=>{if(!['sv_commercial_pages_config','sv_client_accounts_config'].includes(path))return coverageOnValue(path,next,error);const watch={path,next,error,stopped:false};projectionWatches.push(watch);next({val:()=>Metadata.value(path,{schema:1,ready:true,generation:'g',writerMode:'coordinated-v1'})});return()=>watch.stopped=true;};
 const host=Host.install(root);const emit=(name,event)=>(events.get(name)||[]).forEach(fn=>fn(event));
 return {root,host,counts,ready,watches,hide(){doc.hidden=true;emit('visibilitychange');},show(){doc.hidden=false;emit('visibilitychange');},emit,revision(v){revision=v;},gate(p){gate=p;},coverage(w=watches.at(-1),v=revision){w.fn({val:()=>({schema:1,ready:true,generation:'g',revision:v})});}};
}
test('warm hide/show preserves verified readiness without business reload and resumes coverage',async()=>{
 const f=fixture();await f.host.ensure();a.equal(f.counts.browse,1);a.equal(f.ready.value,true);
 const old=f.watches.at(-1);f.hide();a.equal(old.stopped,true);a.equal(f.ready.value,true);f.show();await flush();
 a.equal(f.counts.browse,1);a.equal(f.ready.value,true);a.equal(f.watches.length,2);f.coverage();await flush();a.equal(f.counts.browse,1);
 f.coverage(old,9);await flush();a.equal(f.counts.browse,1,'retired watch cannot refresh');
});
test('changed coverage refreshes once after resume',async()=>{const f=fixture();await f.host.ensure();f.hide();f.revision(2);f.show();f.coverage();await flush();a.equal(f.counts.browse,2);});
for(const [name,change]of [['Auth',f=>f.root.fbAuth.currentUser={uid:'u'}],['database',f=>f.root.fbDB={}],['permission revision',f=>f.root.PERMISOS_ROLES.admin.indiceRevision++]])test(name+' change invalidates instead of accepting retained data',async()=>{const f=fixture();await f.host.ensure();f.hide();change(f);f.show();await flush();a.equal(f.counts.invalidate,1);a.equal(f.counts.browse,2);});
test('revocation while hidden resets and performs no replacement read',async()=>{const f=fixture();await f.host.ensure();f.hide();f.root.permisoModulo=()=>false;f.emit('sisventas:role-changed');a.equal(f.ready.value,false);f.show();await flush();a.equal(f.counts.browse,1);a.equal(f.host.claimed,false);});
test('cold in-flight hide/show requires real reload and rejects late previous response',async()=>{const f=fixture();let release;f.gate(new Promise(r=>release=r));const old=f.host.ensure();await flush();f.hide();f.gate(null);f.show();await flush();a.equal(f.counts.browse,2);release();await old;await flush();a.equal(f.counts.browse,2);a.equal(f.ready.value,true);});
test('write confirmed while hidden forces actual refresh',async()=>{const f=fixture();await f.host.ensure();f.hide();f.emit('sisventas:commercial-write-confirmed');f.show();await flush();a.equal(f.counts.browse,2);});
test('coverage watcher remains current across subsequent list request epochs',async()=>{const f=fixture();await f.host.ensure();const watch=f.watches.at(-1);await f.host.ensure();a.equal(f.counts.browse,2);a.equal(f.watches.length,1);f.revision(2);f.coverage(watch);await flush();a.equal(f.counts.browse,3);f.revision(3);f.coverage(watch);await flush();a.equal(f.counts.browse,4);a.equal(f.watches.length,1);});
test('retired watcher errors cannot clear the verified resumed view',async()=>{const f=fixture();await f.host.ensure();const old=f.watches.at(-1);f.hide();f.show();await flush();old.error(Error('obsolete denial'));a.equal(f.ready.value,true);a.equal(f.host.claimed,true);a.equal(f.counts.browse,1);});
for(const mode of ['confirmed','pending','sesión','sede'])test('F5 · recuperación al reabrir Cuenta · '+mode,async()=>{
 const f=fixture(),r=f.root,mem=new Map(),id='payment_group_01',digest='a'.repeat(64);
 r.sessionStorage={getItem:k=>mem.get(k)??null,setItem:(k,v)=>mem.set(k,v),removeItem:k=>mem.delete(k)};
 r.CustomEvent=class{constructor(type,{detail}){Object.assign(this,{type,detail});}};
 r.document.dispatchEvent=e=>f.emit(e.type,e);
 r.SISVENTAS_FUNCTIONS={cotizadorProveedor:'https://local.invalid'};
 r.SVServiceAuth={headers:async()=>({})};
 const create=require('../js/core/labor-write-recovery').create;
 const nodes={};
 const node=()=>({style:{},setAttribute(){},removeAttribute(){},replaceChildren(){},querySelectorAll:()=>[],closest:()=>null,appendChild(){},insertBefore(){}});
 for(const id of ['cc-tbody','cc-native-pages','cc-met-clientes','cc-met-clientes-sub','cc-met-deuda','cc-met-vencidos','cc-met-vencidos-sub'])nodes[id]=node();
 r.document.createElement=node;r.document.getElementById=id=>nodes[id]||null;
 r.escapeHTML=String;r.SVClientAccountReader.age=require('../js/core/client-account-reader.v1').age;
 const reader=r.SVClientAccountReader.create();
 r.SVClientAccountReader.create=()=>({...reader,async browse(){
  const result=await reader.browse(),balanceCents=result.revision===1?12000:8000;
  const totals={accounts:1,debtors:1,balanceCents,debtDates:{'2020-01-01':balanceCents}};
  return {...result,totals,rows:[{identity:{label:'Sede A'},id:'A',balanceCents,totalCents:12000,paidCents:12000-balanceCents}]};
 }});
 const previous=create({...r,document:null});
 let sends=0,checks=0;
 void previous.execute({uid:'u',id,digest},async()=>{sends++;throw Error('acuse perdido');},()=>{});
 await flush();a.equal(previous.state().id,id);
 const recovery=r.SVLaborWriteRecovery=create(r);
 await f.host.ensure();r._ccCuentaKeyActual='A';
 a.throws(()=>recovery.assertAvailable(),{code:'SV_LABOR_PENDING_OPERATION'});
 r.fetch=async(url,init)=>{
  a.match(url,/\/laboral\/operacion$/);a.deepEqual(JSON.parse(init.body),{id,digest});checks++;
  if(mode==='sede')r._ccCuentaKeyActual='B';
  if(mode==='sesión')r.currentUserUid='other';
  return {ok:true,json:async()=>({ok:true,status:mode==='pending'?'pending':'confirmed'})};
 };
 f.revision(2);
 if(mode==='sesión')await a.rejects(recovery.check(id),{code:'SV_LABOR_SESSION'});
 else await recovery.check(id);
 await flush();a.equal(sends,1);a.equal(checks,1);
 if(mode==='pending')a.throws(()=>recovery.assertAvailable(),{code:'SV_LABOR_PENDING_OPERATION'});
 a.equal(f.counts.browse,mode==='confirmed'?2:1);
 const expected=mode==='confirmed'?/80,00/:/120,00/;
 a.match(nodes['cc-met-deuda'].textContent,expected);
 a.match(nodes['cc-met-vencidos'].textContent,expected);
 a.equal(nodes['cc-met-clientes'].textContent,1);
 a.match(nodes['cc-tbody'].innerHTML,mode==='confirmed'?/40,00/:/0,00/);
});
