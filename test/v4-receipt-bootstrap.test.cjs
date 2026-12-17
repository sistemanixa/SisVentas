'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const {fixture}=require('./helpers/purchase-order-receipt-persistence.fixture.cjs');
const Session=require('../js/core/purchase-order-receipt-session.v1');
const source=file=>fs.readFileSync(path.join(__dirname,'../js',file+'.js'),'utf8');
async function setup({lazy=true,noPort=false,deny=false,ready=true,onRead}={}){
 const f=await fixture(),entries=new Map(),doc=new EventTarget(),app={options:{databaseURL:'https://fixture.invalid'}};
 const row={dataset:{orderIndex:'0'},querySelector:q=>({'.oc-receive-now':{value:'1'},'.oc-real-cost':{value:'7'},'.oc-item-provider':{value:'provider',options:[{dataset:{name:'Proveedor'}}],selectedIndex:0}})[q]};
 const notices=[],installed=[],reads=[];
 const root={fbApp:app,fbDB:{app},fbAuth:{app,currentUser:{uid:'actor',getIdTokenResult:async()=>({token:'fixture',claims:{}})}},
  currentUserUid:'actor',currentUser:'Operador',currentRole:'admin',isAuthenticated:true,document:doc,
  PERMISOS_ROLES:{admin:{indiceVersion:2,indiceRevision:1,indiceModulos:{ordenes:true},acciones:{ordenes:{registrarRecepcion:!deny}}}},
  svCapturarContextoOperacion:()=>()=>true,svPuedeLeerDominio:d=>d==='ordenes',permisoModulo:m=>m==='ordenes',
  sessionStorage:{getItem:k=>entries.get(k)??null,setItem:(k,v)=>entries.set(k,v),removeItem:k=>entries.delete(k)},
  fetch:async url=>{const p=new URL(url).pathname.slice(1,-5);reads.push(p);onRead?.(root);return new Response(JSON.stringify(await f.options.readFresh(p)));},
  crypto:globalThis.crypto,SVPurchaseActionPolicy:require('../js/core/purchase-action-policy.v1'),
  SVPurchaseOrderReceiptSession:{create:o=>{const instance=Session.create(o);installed.push({instance,o});return instance;}},
  SVPurchaseCanonicalProjections:require('../js/core/purchase-canonical-projections.v1'),
  SVPurchaseOrderSaleProjection:require('../js/core/purchase-order-sale-projection.v1'),
  SVStockCleanCommit:require('../js/core/stock-clean-commit.v1'),
  SVReceiptConditionalV4:noPort?undefined:{create:()=>({compareAndUpdate:f.options.compareAndUpdate})},
  notify:t=>notices.push(t),SVPurchaseCommercial:{execute:a.fail},fbUpdate:a.fail};
 f.tree.sisventas.config.stockFlow.ready=ready;
 Object.assign(doc,{querySelector:()=>null,querySelectorAll:q=>q.includes('tr[data-order-index]')?[row]:[],getElementById:()=>null});
 const ctx=vm.createContext({window:root,globalThis:root,document:doc,structuredClone,URL,TextDecoder,TextEncoder,AbortController,setTimeout,clearTimeout});
 function load(file){vm.runInContext(source(file),ctx,{filename:file});}
 load('core/v4/session');load('core/ot-firebase-read.v1');
 a.equal(typeof root.SVOTFirebaseRead.createReceipt,'function');
 if(!lazy)load('modules/purchase-orders');
 load('core/v4/receipt-bootstrap');
 const api=root.SVReceiptBootstrapV4.bind(root);
 if(lazy){a.equal(api.state(),'module');load('modules/purchase-orders');}
 const ui=root.SisVentasCompras;
 ui.state.activeOrder={...structuredClone(f.tree.sisventas.ordenes[f.orderKey]),fbKey:f.orderKey};
 return {f,entries,root,doc,api,ui,notices,installed,reads,load};
}
for(const lazy of [true,false])test('instala una sesión con carga diferida '+lazy,async()=>{
 const t=await setup({lazy});a.equal(await t.api.refresh(),true,t.api.state());a.equal(t.installed.length,1);
 const api=t.installed[0].instance,handle=await api.prepare(t.f.request);
 a.equal((await api.commit(handle)).status,'committed');a.equal(t.f.writes,1);
 a.equal(t.f.tree.sisventas.inventario_operativo.product.general,11);a.equal(t.entries.size,0);
});
for(const input of [{noPort:true},{deny:true},{ready:false}])test('sin montaje '+JSON.stringify(input),async()=>{
 const t=await setup(input);a.equal(await t.api.refresh(),false);
 a.equal(t.installed.length,0);a.equal(t.f.attempts,0);if(input.ready!==false)a.equal(t.reads.length,0);
});
test('retira al cambiar permisos y no reutiliza manejadores',async()=>{
 const t=await setup();a.ok(await t.api.refresh());
 const api=t.installed[0].instance,handle=await api.prepare(t.f.request);
 t.root.PERMISOS_ROLES.admin.acciones.ordenes.registrarRecepcion=false;
 t.root.svPuedeLeerDominio=()=>false;
 t.doc.dispatchEvent(new Event('sisventas:permissions-changed'));
 await a.rejects(api.commit(handle));a.equal(t.f.writes,0);
});
test('cambio de corte bloquea antes de preparar',async()=>{
 const t=await setup();a.ok(await t.api.refresh());t.f.tree.sisventas.config.stockFlow.cutId='another';
 await a.rejects(t.installed[0].instance.prepare(t.f.request));a.equal(t.f.attempts,0);
});
test('sin reenvío tras pérdida de acuse y recreación',async()=>{
 const t=await setup();a.ok(await t.api.refresh());t.f.mode('lost');
 const api=t.installed[0].instance;await a.rejects(api.commit(await api.prepare(t.f.request)));
 a.equal(t.entries.size,1);t.api.dispose();
 const next=t.root.SVReceiptBootstrapV4.bind(t.root);a.ok(await next.refresh());
 a.equal((await t.installed[1].instance.resolve(t.f.orderKey)).status,'committed');a.equal(t.f.writes,1);a.equal(t.entries.size,0);
});
test('la acción real de la pantalla entra al puerto registrado por el arranque',async()=>{
 const t=await setup();a.ok(await t.api.refresh());
 t.root.ocRegistrarRecepcion();
 for(let i=0;i<150&&t.ui.state.receiptBusy;i++)await new Promise(resolve=>setTimeout(resolve,5));
 a.equal(t.f.writes,1,t.notices.join(' '));a.equal(t.f.attempts,1);
 a.equal(t.f.tree.sisventas.inventario_operativo.product.general,11);
 a.ok(t.notices.some(message=>message.startsWith('Recepción registrada')));
});
test('venta vinculada compone todas las proyecciones con el lector acotado y CAS en memoria',async()=>{
 const {fixture:linked,put}=require('./purchase-order-sale-projection.test.cjs');
 const src=await linked(),t=await setup(),op=require('../js/core/operational-read-model');
 a.ok(await t.api.refresh());
 const marker=t.f.tree.sisventas.config.stockFlow;
 Object.assign(t.f.tree,structuredClone(src.state));
 put(t.f.tree,'sisventas/config/stockFlow',marker);
 for(const change of src.changes){
  const [,domain,key]=change.path.split('/');
  if(domain!=='ventas')put(t.f.tree,'sisventas/compras_resumen/'+domain+'/'+key,op.summary(domain,change.before));
 }
 const api=t.installed[0].instance;
 const h=await api.prepare({orderKey:src.orderKey,expectedRevision:src.order._svReadRevision||0,lines:src.lines});
 const result=await api.commit(h);
 a.equal(result.status,'committed');a.equal(t.f.writes,1);
 const paths=Object.keys(t.f.patches[0]);
 for(const prefix of ['sisventas/ventas/','sisventas/ordenes/','sisventas/inventario_operativo/','sv_sale_delete_relations/','sv_purchase_exterior_source_shapes/']){
  a.ok(paths.some(p=>p.startsWith(prefix)),prefix);
 }
 a.equal(t.entries.size,0);
});
test('retiro durante la lectura del marcador impide instalar en otra base',async()=>{
 const t=await setup({onRead:root=>{root.fbDB={app:root.fbApp};}});
 a.equal(await t.api.refresh(),false);a.equal(t.installed.length,0);a.equal(t.f.writes,0);
});
test('una recepción no acepta el corte cambiado tras la última lectura',async()=>{
 const t=await setup();a.ok(await t.api.refresh());
 const api=t.installed[0].instance,h=await api.prepare(t.f.request);
 t.f.between(()=>{t.f.tree.sisventas.config.stockFlow.cutId='replaced';});
 await a.rejects(api.commit(h),e=>e.code==='SV_STOCK_WRITE_REJECTED');
 a.equal(t.f.attempts,1);a.equal(t.f.writes,0);a.equal(t.entries.size,0);
});
test('el cierre retira el puerto anterior y no cae al protocolo comercial',async()=>{
 const t=await setup();a.ok(await t.api.refresh());const old=t.installed[0].instance;
 t.api.dispose();a.equal(t.ui.uninstallReceiptSession(old),false);
 await a.rejects(old.prepare(t.f.request));a.equal(t.f.attempts,0);
});
const AnnulHost=require('../js/core/v4/receipt-annul-host');
async function cancellationFixture({allowed=true,ready=true}={}){
 const s=await setup({noPort:true,ready});
 s.root.PERMISOS_ROLES.admin.acciones.ordenes.anularRecepcion=allowed;
 s.root.SVReceiptAnnulSessionV4=require('../js/core/v4/receipt-annul-session');
 const provider={cancellation:()=>a.fail};
 let installed;
 s.root.SisVentasCompras={installCancellation(port){installed=port;return port;},
  uninstallCancellation(token){a.equal(token,installed);installed=null;}};
 return {...s,provider,get installed(){return installed;}};
}
test('montaje explícito con permiso propio, retiro sin escritor de recepción',async()=>{
 const s=await cancellationFixture();
 const host=await AnnulHost.install(s.root,s.provider);
 a.equal(host.current(),true);
 const port=s.installed;
 a.equal((await port.resolve(s.f.orderKey)).status,'none');
 s.doc.dispatchEvent(new Event('sisventas:session-ended'));
 a.equal(s.installed,null);a.equal(host.current(),false);
 await a.rejects(port.resolve(s.f.orderKey));a.equal(s.f.attempts,0);
});
for(const input of [{allowed:false},{ready:false}])test('sin montaje '+JSON.stringify(input),async()=>{
 const s=await cancellationFixture(input);
 await a.rejects(AnnulHost.install(s.root,s.provider));
 a.equal(s.installed,undefined);a.equal(s.f.attempts,0);
});
test('montaje y retiro sobre formulario real de órdenes',async()=>{
 const s=await setup({noPort:true});
 s.root.PERMISOS_ROLES.admin.acciones.ordenes.anularRecepcion=true;
 let port;
 s.root.SVReceiptAnnulSessionV4={create(options){return port=require('../js/core/v4/receipt-annul-session').create(options);}};
 const host=await AnnulHost.install(s.root,{cancellation:()=>a.fail});
 a.equal(host.current(),true);
 a.equal((await port.resolve(s.f.orderKey)).status,'none');
 s.doc.dispatchEvent(new Event('sisventas:session-ended'));
 a.equal(s.ui.uninstallCancellation(port),false);
 await a.rejects(port.resolve(s.f.orderKey));a.equal(s.f.attempts,0);
});
test('arranque independiente de anulación, sin permiso de recepción',async()=>{
 const s=await setup({noPort:true,deny:true});
 s.root.PERMISOS_ROLES.admin.acciones.ordenes.anularRecepcion=true;
 s.root.SVReceiptAnnulSessionV4=require('../js/core/v4/receipt-annul-session');
 s.root.SVReceiptAnnulHostV4=AnnulHost;
 a.equal(await s.api.refresh(),false);a.equal(s.api.annulReady(),false);
 let count=0;
 s.root.SVReceiptConditionalV4={cancellation(){count++;return a.fail;}};
 await Promise.all([s.api.refresh(),s.api.refresh()]);
 await s.api.refresh();a.equal(s.api.annulReady(),true);a.equal(count,1);a.equal(s.installed.length,0);
 s.root.SVReceiptConditionalV4=undefined;
 a.equal(s.api.annulReady(),false);await s.api.refresh();a.equal(s.f.attempts,0);
});
test('corte no confirmado mantiene inactiva anulación',async()=>{
 const s=await setup({noPort:true,ready:false});
 s.root.PERMISOS_ROLES.admin.acciones.ordenes.anularRecepcion=true;
 s.root.SVReceiptAnnulSessionV4=require('../js/core/v4/receipt-annul-session');
 s.root.SVReceiptAnnulHostV4=AnnulHost;
 s.root.SVReceiptConditionalV4={cancellation:a.fail};
 await s.api.refresh();a.equal(s.api.annulReady(),false);a.equal(s.f.attempts,0);
});
test('approved local opt-in authenticates, retires on logout and leaves storage on reload',async()=>{
 const t=await setup({noPort:true}),{root,api,doc}=t;
 root.location={protocol:'http:',hostname:'127.0.0.1'};
 root.svProgramarTrabajoFondo=()=>{}; // Unrelated purchase-list startup is outside this lifecycle fixture.
 let verify=0;
 root.SVPurchaseCommercial={verifyReceiptAccess:async()=>{verify++;},capture:a.fail,execute:a.fail,resolveReceipt:async()=>({status:'none'})};
 a.equal(await api.refresh(),false);
 a.equal(verify,0);
 a.equal(await api.enableLocalApproved(),true);
 a.equal(api.state(),'approved-local');
 a.equal(verify,1);
 a.equal(await api.refresh(),true);
 a.equal(verify,1);
 t.entries.set('retained','pending');
 doc.dispatchEvent(new Event('sisventas:session-ended'));
 a.equal(api.state(),'waiting');
 a.equal(t.entries.get('retained'),'pending');
 api.dispose();
 const reloaded=root.SVReceiptBootstrapV4.bind(root);
 a.equal(await reloaded.refresh(),false);
 a.equal(t.entries.get('retained'),'pending');
 a.equal(await reloaded.enableLocalApproved(),false);
 doc.dispatchEvent(new Event('sisventas:session-ready'));
 a.equal(await reloaded.enableLocalApproved(),true);
 a.equal(reloaded.disableLocalApproved(),true);
 a.equal(await reloaded.refresh(),false);
 reloaded.dispose();
});
test('approved opt-in refuses current conditional writer, remote host or failed authentication',async()=>{
 const t=await setup(),{root,api}=t;
 root.location={protocol:'http:',hostname:'127.0.0.1'};
 root.SVPurchaseCommercial={verifyReceiptAccess:a.fail};
 a.equal(await api.refresh(),true);
 a.equal(await api.enableLocalApproved(),false);
 a.equal(t.installed.length,1);
 api.dispose();
 const v=await setup({noPort:true});let verifies=0;
 v.root.SVPurchaseCommercial={verifyReceiptAccess:async()=>{verifies++;throw Error('session');}};
 v.root.location={protocol:'https:',hostname:'example.invalid'};
 a.equal(await v.api.enableLocalApproved(),false);
 a.equal(verifies,0);
 v.root.location={protocol:'http:',hostname:'localhost'};
 a.equal(await v.api.enableLocalApproved(),false);
 a.equal(verifies,1);
 a.equal(v.f.attempts,0);
 v.api.dispose();
});
test('approved mount drops opt-in on database change and ignores a late authentication',async()=>{
 const t=await setup({noPort:true}),{root,api,doc}=t;
 root.location={protocol:'http:',hostname:'127.0.0.1'};
 let finish,started,verify=0;
 const waiting=new Promise(resolve=>{started=resolve;});
 root.SVPurchaseCommercial={verifyReceiptAccess:()=>{verify++;started();return new Promise(resolve=>{finish=resolve;});},capture:a.fail,execute:a.fail,resolveReceipt:a.fail};
 const enabling=api.enableLocalApproved();
 await waiting;
 root.fbDB={app:root.fbApp};
 doc.dispatchEvent(new Event('sisventas:database-changed'));
 finish();
 a.equal(await enabling,false);
 a.equal(await api.refresh(),false);
 a.equal(verify,1);
 a.equal(t.f.attempts,0);
 api.dispose();
});
test('approved local remount uses only the selected base and account pending namespace',async()=>{
 const t=await setup({noPort:true}),{root,api,doc,entries,ui}=t;
 root.svProgramarTrabajoFondo=()=>{};
 root.SVOperationalReadModel=require('../js/core/operational-read-model');
 root.fbRef=(db,path)=>({db,path});
 root.fbOnValue=(ref,next)=>{next({val:()=>null});return()=>{};};
 root.location={protocol:'http:',hostname:'127.0.0.1'};
 const Commercial=require('../js/core/purchase-commercial');
 const baseA=root.fbDB,appA=root.fbApp;
 const appB={options:{databaseURL:'https://second.fixture.invalid'}},baseB={app:appB};
 const userA=root.fbAuth.currentUser;
 const userB={uid:'actor-two',getIdTokenResult:async()=>({claims:{}})};
 const reads=[],writes=[];
 const sdk={ref:(db,path='')=>({db,path}),get:async ref=>{
  reads.push(ref);
  return {val:()=>ref.path==='sv_purchase_protocol/config'?{schema:1,ready:true,approvalSchema:2}:null};
 },onValue:(ref,next)=>{a.equal(ref.path,'sv_purchase_commercial_active');next({val:()=>null});return()=>{};},update:(...args)=>writes.push(args)};
 function install(){
  const commercial=Commercial.create(root);
  commercial.install(sdk);root.SVPurchaseCommercial=commercial;return commercial;
 }
 const orderKey=t.f.orderKey,storageKey=(app,uid)=>'sv:purchase:commercial:v2:'+encodeURIComponent(new URL(app.options.databaseURL).origin)+':'+uid;
 const pendingA=JSON.stringify({kind:'receipt',input:{orderKey},operationId:'fixture_original_a',phase:'committing'});
 entries.set(storageKey(appA,'actor'),pendingA);
 const first=install();
 a.equal(await api.enableLocalApproved(),true);
 a.equal(first.hasPending(),true);
 root.fbApp=appB;root.fbDB=baseB;root.fbAuth={app:appB,currentUser:userA};
 doc.dispatchEvent(new Event('sisventas:database-changed'));
 a.equal(await api.refresh(),false);
 const before=reads.length;
 a.equal(await api.enableLocalApproved(),false,'old commercial binding cannot follow the new base');
 a.equal(reads.length,before);
 const second=install();
 a.equal(await api.enableLocalApproved(),true);
 a.equal(second.hasPending(),false);
 root.fbAuth.currentUser=userB;root.currentUserUid=userB.uid;root._svOperacionesSesionEpoch=2;
 doc.dispatchEvent(new Event('sisventas:session-changed'));
 a.equal(await api.refresh(),false);
 a.equal(await api.enableLocalApproved(),true);
 a.equal(second.hasPending(),false);
 a.equal((await second.resolveReceipt(orderKey)).status,'none');
 a.ok(reads.slice(before).every(ref=>ref.db===baseB));
 a.equal(entries.get(storageKey(appA,'actor')),pendingA);
 a.deepEqual(writes,[]);
 a.equal(t.f.attempts,0);
 a.equal(ui.state.receiptBusy??false,false);
 api.dispose();
});

test('Reevaluar el script y refrescar concurrentemente comparte sesión y escritor',async()=>{
 const t=await setup({noPort:true});
 a.equal(await t.api.refresh(),false);a.equal(t.reads.length,0);
 let creates=0;
 t.root.SVReceiptConditionalV4={create:()=>{creates++;return {compareAndUpdate:t.f.options.compareAndUpdate};}};
 t.load('core/v4/receipt-bootstrap');
 const second=t.root.SVReceiptBootstrapV4.bind(t.root);
 a.equal(second,t.api);
 a.deepEqual(await Promise.all([second.refresh(),t.api.refresh()]),[true,true]);
 a.equal(creates,1);a.equal(t.installed.length,1);
 const port=t.installed[0].instance;
 const before=structuredClone(t.f.tree.sisventas.inventario_operativo.product);
 const handle=await port.prepare(t.f.request);
 a.deepEqual(t.f.tree.sisventas.inventario_operativo.product,before);
 a.equal((await port.commit(handle)).status,'committed');
 a.equal(t.f.writes,1);a.equal(t.f.tree.sisventas.inventario_operativo.product.general,before.general+1);
 second.dispose();second.dispose();
 const fresh=t.root.SVReceiptBootstrapV4.bind(t.root);
 a.equal(await fresh.refresh(),true);a.equal(t.installed.length,2);fresh.dispose();
});
