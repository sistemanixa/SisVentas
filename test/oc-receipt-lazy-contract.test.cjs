'use strict';
const {test}=require('node:test');
const a=require('node:assert/strict'), vm=require('node:vm'), fs=require('node:fs');
const {webcrypto}=require('node:crypto');
const path=require('node:path');
const protocol='sv_purchase_protocol/config', order='sisventas/ordenes/';
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function hold(){
 let enter,release;
 const entered=new Promise(resolve=>enter=resolve),gate=new Promise(resolve=>release=resolve);
 return {entered,release,async pause(){enter();await gate;}};
}
function fixture(){
 const dbURL='https://purchase-fixture.invalid',app={options:{databaseURL:dbURL}},doc=new EventTarget();
 const user={uid:'u',getIdTokenResult:async()=>({claims:{svAccessVersion:1}})};
 let skip=0;const reads=[],writes=[],journal=new Map(),notices=[],locks=new Map();
 const config={schema:1,approvalSchema:2,ready:true};
 function approve(){
  const now=Date.now();
  config.receiptExclusion={schema:1,purpose:'receipt-v3-exclusive',databaseURL:dbURL,issuedAt:now-1,expiresAt:now+60000};
 }
 const rows={};
 for(const key of ['a','b'])rows[order+key]={numero:key,estado:'enviada',_svReadRevision:1,
  items:[{productoKey:'p',cantidadOrdenada:1,cantidadRecibida:0,unidad:'Unidad',descripcion:key}]};
 const view={notice:{},verify:{style:{}},save:{dataset:{},disabled:false}};
 const el={style:{},dataset:{},querySelector:()=>el,querySelectorAll:()=>[],setAttribute(){},removeAttribute(){},getClientRects:()=>[{}],focus(){},classList:{add(){},remove(){},toggle(){}}};
 const body={...el,id:'oc-order-modal-body',set innerHTML(html){view.notice={};view.verify={style:{}};view.save={dataset:{},disabled:false};},querySelector:q=>q.includes('verify')?view.verify:q.includes('unavailable')?view.notice:el,
  querySelectorAll:q=>q.includes('oc-receive-now')?[view.save]:[]};
 const fields={qty:'1',cost:'20',provider:'fixture'};
 const row={dataset:{orderIndex:'0'},querySelector:q=>({'.oc-receive-now':{value:fields.qty},'.oc-real-cost':{value:fields.cost},'.oc-item-provider':{value:fields.provider,options:[{dataset:{name:'Proveedor'}}],selectedIndex:0}})[q]};
 Object.assign(doc,{querySelector:()=>null,querySelectorAll:q=>q.includes('tr[data-order-index]')?[row]:[],
  getElementById:id=>id==='oc-order-modal-body'?body:id.startsWith('oc-order-modal')?el:null});
 const root={fbApp:app,fbDB:{app},fbAuth:{app,currentUser:user},document:doc,currentUserUid:'u',currentUser:'Operador',
  currentRole:'administrativo',isAuthenticated:true,PERMISOS_ROLES:{administrativo:{indiceVersion:2,indiceRevision:1,
   indiceModulos:{ordenes:true},acciones:{ordenes:{registrarRecepcion:true}}}},
  sessionStorage:{getItem:k=>journal.get(k)??null,setItem:(k,v)=>journal.set(k,v),removeItem:k=>journal.delete(k)},
  svCapturarContextoOperacion:()=>()=>true,svPuedeLeerDominio:d=>d==='ordenes',permisoModulo:d=>d==='ordenes',
  svProgramarTrabajoFondo(){},notify:t=>notices.push(t),crypto:webcrypto,URL,TextEncoder,TextDecoder,AbortController,CustomEvent,
  structuredClone,setTimeout,clearTimeout,fetch(){reads.push('unexpected HTTP');throw Error('offline');}};
 root.window=root;vm.createContext(root);
 function load(name){
  const file=path.resolve(__dirname,'../js',name+'.js');
  vm.runInContext(fs.readFileSync(file,'utf8'),root,{filename:name});
 }
 for(const leaf of ['purchase-action-policy.v1','purchase-source-snapshot.v1','purchase-approved-wire.v1','purchase-approved-writes','purchase-commercial'])load('core/'+leaf);
 const sdk={ref:(_,key)=>key,onValue(){throw Error('unexpected subscription')},
  async get(key){
   reads.push(key);
   const value=structuredClone(key===protocol?config:rows[key]);
   if(locks.has(key)&&!(key===protocol&&skip-- > 0)){const lock=locks.get(key);locks.delete(key);await lock.pause();}
   return {val:()=>value};
  },async update(_,patch){writes.push(structuredClone(patch));throw Error('stop at SDK boundary');}};root.SVPurchaseCommercial.install(sdk);
 load('core/v4/session');load('modules/purchase-orders');load('core/v4/receipt-bootstrap');
 const api=vm.runInContext('SVReceiptBootstrapV4.bind(window)',root),state=root.SisVentasCompras.state;
 async function open(k){await root.ocAbrirOrden(k);await tick();}
 async function settle(){
  for(let i=0;i<1000&&state.receiptBusy;i++)await tick();
  a.ok(!state.receiptBusy);await tick();
 }
 return {reinstall(){load("core/purchase-commercial");root.SVPurchaseCommercial.install(sdk);},fields,root,view,api,state,open,reads,writes,journal,config,approve,settle,rows,notices,
  block(key,offset=0){skip=offset;const lock=hold();locks.set(key,lock);return lock;}};
}
test('idle, refresh and identity renewal use zero GET, missing authority leaves detail read-only',async()=>{
 const t=fixture();
 await Promise.all([t.api.refresh(),t.api.refresh()]);
 t.root.document.dispatchEvent(new Event('sisventas:session-ended'));
 t.root.fbAuth.currentUser={...t.root.fbAuth.currentUser};
 t.root.document.dispatchEvent(new Event('sisventas:session-ready'));await tick();
 a.deepEqual(t.reads,[]);await t.open('a');
 a.deepEqual(t.reads,[protocol,order+'a']);a.equal(t.view.save.disabled,true);
 a.equal(t.view.notice.hidden,false);a.equal(t.view.verify.style.display,'none');
});
test('late A cannot authorize B after capability withdrawal',async()=>{
 const t=fixture();t.approve();const lock=t.block(order+'a'),first=t.open('a');await lock.entered;
 delete t.config.receiptExclusion;await t.open('b');lock.release();await first;
 a.equal(t.state.activeOrder.fbKey,'b');a.equal(t.view.save.disabled,true);
 t.root.ocRegistrarRecepcion();await t.settle();a.deepEqual(t.writes,[]);a.equal(t.journal.size,0);
 a.deepEqual(t.reads,[protocol,order+'a',protocol,order+'b']);
});
test('previously authorized A does not carry into B',async()=>{
 const t=fixture();t.approve();await t.open('a');a.equal(t.view.save.disabled,false);
 delete t.config.receiptExclusion;await t.open('b');
 a.equal(t.view.save.disabled,true);a.equal(t.view.verify.style.display,'none');a.deepEqual(t.writes,[]);
});
test('fresh emission rejects withdrawn authority and retires the view',async()=>{
 const t=fixture();t.approve();await t.open('a');delete t.config.receiptExclusion;
 t.root.ocRegistrarRecepcion();await t.settle();
 a.deepEqual(t.reads,[protocol,order+'a',protocol]);a.deepEqual(t.writes,[]);
 a.equal(t.view.save.disabled,true);a.equal(t.view.notice.hidden,false);a.equal(t.journal.size,0);
});
test('changing order during final access check vetoes the old request',async()=>{
 const t=fixture();t.approve();await t.open('a');const lock=t.block(protocol);
 t.root.ocRegistrarRecepcion();await lock.entered;await t.open('b');lock.release();await t.settle();
 a.deepEqual(t.writes,[]);a.equal(t.journal.size,0);a.equal(t.state.activeOrder.fbKey,'b');
 a.equal(t.view.save.disabled,false,JSON.stringify({mount:t.api.state(),notices:t.notices}));
});
test('a verified detail submits only its own request and keeps its journal on interruption',async()=>{
 const t=fixture();t.approve();await t.open('a');await t.open('b');
 t.root.ocRegistrarRecepcion();await t.settle();a.equal(t.writes.length,1,t.notices.join(' '));
 const [req]=Object.values(t.writes[0]);a.equal(req.input.orderKey,'b');a.equal(req.kind,'receipt');
 a.equal(req.input.expectedHash,await t.root.SVPurchaseSourceSnapshot.digest(t.rows[order+'b']));
 a.equal(JSON.parse([...t.journal.values()][0]).operationId,req.operationId);
 a.deepEqual(t.reads,[protocol,order+'a',protocol,order+'b',protocol]);
});
test('late capture of the same key must not replace the displayed revision',async()=>{
 const t=fixture();t.approve();
 const lock=t.block(order+'a'),first=t.open('a');await lock.entered;
 t.rows[order+'a']._svReadRevision=2;t.rows[order+'a'].numero='updated';
 await t.open('a');lock.release();await first;
 a.equal(t.state.activeOrder._svReadRevision,2);a.equal(t.state.activeOrder.numero,'updated');
 t.root.ocRegistrarRecepcion();await t.settle();
 a.equal(t.writes.length,1,t.notices.join(' '));
 const [req]=Object.values(t.writes[0]);
 a.equal(req.input.expectedHash,await t.root.SVPurchaseSourceSnapshot.digest(t.rows[order+'a']));
});
test('session ends while the order is being read, no stale receipt mount',async()=>{
 const t=fixture();t.approve();const lock=t.block(order+'a'),first=t.open('a');await lock.entered;
 t.root.document.dispatchEvent(new Event('sisventas:session-ended'));
 t.root.fbAuth.currentUser=null;t.root.currentUserUid=null;lock.release();await first;
 a.ok(!t.state.activeOrder);a.notEqual(t.api.state(),'commercial-v3');a.deepEqual(t.writes,[]);
 a.deepEqual(t.reads,[protocol,order+'a']);
});
test('after interrupted A only the last view may submit its exact fields and session envelope',async()=>{
 const t=fixture();t.approve();await t.open('a');
 const lock=t.block(protocol);t.root.ocRegistrarRecepcion();await lock.entered;
 await t.open('b');
 t.rows[order+'c']={numero:'C',estado:'enviada',_svReadRevision:9,items:[{productoKey:'q',cantidadOrdenada:4,cantidadRecibida:1,unidad:'Unidad',descripcion:'Otro'}]};
 await t.open('c');Object.assign(t.fields,{qty:'2',cost:'15.75',provider:'new_provider'});
 lock.release();await t.settle();
 a.equal(t.state.activeOrder.fbKey,'c');a.equal(t.view.save.disabled,false);a.deepEqual(t.writes,[]);
 t.root.ocRegistrarRecepcion();await t.settle();a.equal(t.writes.length,1,t.notices.join(' '));
 const entry=JSON.parse([...t.journal.values()][0]);
 a.equal(entry.originRole,'administrativo');
 a.deepEqual(t.writes[0],{['sv_purchase_requests/'+entry.operationId]:{
  schema:1,operationId:entry.operationId,actorUid:'u',role:'administrativo',permissionRevision:1,accessVersion:1,kind:'receipt',
  input:{orderKey:'c',expectedHash:await t.root.SVPurchaseSourceSnapshot.digest(t.rows[order+'c']),
   lines:[{index:0,quantity:2,unitCost:15.75,providerKey:'new_provider'}]}
 }});
 a.deepEqual(t.reads,[protocol,order+'a',protocol,protocol,order+'b',protocol,order+'c',protocol]);
});
for(const change of ['user','epoch','revision','database','capability'])test('deferred view does not survive '+change,async()=>{
 const t=fixture();t.approve();await t.open('a');
 const lock=t.block(protocol);t.root.ocRegistrarRecepcion();await lock.entered;
 if(change==='capability')delete t.config.receiptExclusion;
 await t.open('b');
 if(change==='user')t.root.fbAuth.currentUser={...t.root.fbAuth.currentUser};
 if(change==='epoch')t.root._svOperacionesSesionEpoch=2;
 if(change==='revision')t.root.PERMISOS_ROLES.administrativo.indiceRevision++;
 if(change==='database')t.root.fbDB={...t.root.fbDB};
 lock.release();await t.settle();
 a.equal(t.view.save.disabled,true);a.equal(t.view.notice.hidden,false);
 a.deepEqual(t.writes,[]);a.equal(t.journal.size,0);
});
test('A cannot submit while the replacement detail is still in flight',async()=>{
 const t=fixture();t.approve();await t.open('a');
 const final=t.block(protocol);t.root.ocRegistrarRecepcion();await final.entered;
 const detail=t.block(order+'b'),opening=t.open('b');await detail.entered;
 final.release();await t.settle();a.deepEqual(t.writes,[]);a.equal(t.journal.size,0);
 detail.release();await opening;a.equal(t.view.save.disabled,false);a.equal(t.state.activeOrder.fbKey,'b');
});
for(const mode of ['before-detail','open','register','refresh','opt','rebind','replace','during','local-active','local-during','local-final'])test('conditional observation sticks to database: '+mode,async()=>{
 const t=fixture(),r=t.root; t.approve();
 r.location={protocol:'http:',hostname:'127.0.0.1'};
 const provider=()=>{r.SVReceiptConditionalV4={create:async()=>{throw Error('offline');}};};
 if(mode.startsWith('local-'))a.equal(await t.api.enableLocalApproved(),true);
 if(['register','during','local-active','local-during','local-final'].includes(mode))await t.open('a');

 const inFlight=mode.endsWith('during')||mode==='local-final';
 const lock=inFlight?t.block(protocol,mode==='local-final'?1:0):null;

 if(inFlight){r.ocRegistrarRecepcion();await lock.entered;}
 provider();
 if(mode==='before-detail'){const gate=t.block(order+'a'),ready=t.open('a');await gate.entered;delete r.SVReceiptConditionalV4;gate.release();await ready;}
 if(mode==='open'||mode==='rebind'||mode==='replace')await t.open('a');
 if(mode==='register'||mode==='local-active'){r.ocRegistrarRecepcion();await t.settle();}
 if(inFlight){lock.release();await t.settle();}
 if(mode==='refresh')a.equal(await t.api.refresh(),false);
 if(mode==='opt')a.equal(await t.api.enableLocalApproved(),false);
 delete r.SVReceiptConditionalV4;
 if(mode==='replace'){
  const app={options:{databaseURL:'https://PURCHASE-FIXTURE.INVALID/'}};
  r.fbApp=app;r.fbDB={app};r.fbAuth.app=app;t.reinstall();
 }
 let api=t.api;
 if(mode==='rebind'){api.dispose();api=vm.runInContext('SVReceiptBootstrapV4.bind(window)',r);}
 await t.open('b');r.ocRegistrarRecepcion();await t.settle();
 a.deepEqual(t.writes,[]);a.equal(t.journal.size,0);a.notEqual(api.state(),'commercial-v3');
 a.equal(await api.enableLocalApproved(),false);
});
