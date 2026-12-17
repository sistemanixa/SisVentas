'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),{getEventListeners}=require('node:events');
const {get,set}=require('./helpers/purchase-order-receipt-persistence.fixture.cjs');
const {install}=require('./helpers/v4-ot-joint-trial.cjs');
const {create}=require('../cotizador/ot-joint-transport-v4');
const G=require('../cotizador/sale-delete-target-index'),List=require('../cotizador/record-list-model');
const otPath='sisventas/ordenes_trabajo/ot',sku='sisventas/inventario_operativo/p';
const databaseURL='https://demo.invalid',cutId='trial',event='sisventas:permissions-changed';
async function fixture(multi=false){
 const t={},storage=new Map(),app={options:{databaseURL}},calls=[],reads=[];
 const actor={uid:'actor',getIdTokenResult:async()=>({token:'synthetic',claims:{}}),getIdToken:async()=>'synthetic'};
 const ot={id:'OT-demo',estado:'en_curso',tecnico:'Personal ficticio',stockFlowRevision:1,ventaFbKey:'sale',
  materiales:[{productoKey:'p',vendida:2,entregada:0,instalada:0,costoUnitarioCompra:19}]};
 const permissions={indiceVersion:2,indiceRevision:1,indiceModulos:{ordentrabajo:true},acciones:{ot:{entregarMateriales:true}}};
 if(multi){
  permissions.acciones.ot.rendirMateriales=true;
  ot.materiales.push({productoKey:multi==='repeat'?'p':'q',vendida:3,entregada:0,instalada:0,costoUnitarioCompra:7});
  set(t,'sisventas/productos/q',{unidad:'Unidad'});
  const stock={general:2,stockFlowRevision:2,_svReadRevision:1,_svReadOperation:'origin'};
  set(t,sku.slice(0,-1)+'q',stock);
  set(t,'sisventas/compras_resumen/inventario_operativo/q',require('../cotizador/operational-read-model').summary('inventario_operativo',stock));
 }
 for(const [p,v] of Object.entries({
  'sv_chat_roles/actor':{rol:'admin',activo:true},'sv_chat_directorio/actor':{nombre:'Actor ficticio'},
  'sv_permisos/admin':permissions,'sisventas/config/stockFlow':{schema:1,cutId,ready:true},
  [otPath]:ot,'sisventas/listados_resumen/ordenes_trabajo/ot':List.summary('ordenes_trabajo',ot),
  'sisventas/ventas/sale':{total:70},'sisventas/productos/p':{unidad:'Unidad'}
 }))set(t,p,v);
 const graph=await G.prepare(Object.fromEntries(G.roots.map(p=>[p,get(t,p)])),{generation:'trial-fixture'});
 for(const [p,v] of Object.entries(graph.patch))set(t,p,v);
 const f={t,storage,calls,reads,writes:0};
 const readFresh=async p=>get(t,p);
 const businessAuth=require('../cotizador/user-access').createBusinessAuth({verifyIdToken:async token=>{
  if(token!=='synthetic')throw Error('invalid');return {uid:actor.uid};
 }},{ref:p=>({get:async()=>({val:()=>get(t,p)})})});
 const handle=create({businessAuth,databaseURL,Adapter:require('../js/core/stock-clean-ot-adapter.v1'),
  isService:require('../js/core/ot-firebase-read.v1').isService,readFresh,readAsUser:readFresh,
  atomicCommit:async({patch,preconditions,operationId})=>{
   for(const [p,v]of Object.entries(preconditions))a.deepEqual(get(t,p),v);
   for(const [p,v]of Object.entries(patch))set(t,p,v);
   f.writes++;return {operationId,committed:true};
  }});
 let seq=0;
 const root=f.root={document:new EventTarget(),fbApp:app,fbDB:{app},fbAuth:{app,currentUser:actor},
  currentUserUid:'actor',currentRole:'admin',currentUser:'Actor ficticio',isAuthenticated:true,
  fetch:a.fail,fbUpdate:a.fail,fbRef:a.fail,SVOTLifecycle:Object.freeze({}),setTimeout,clearTimeout,
  crypto:{randomUUID:()=> 'op-'+(++seq)},PERMISOS_ROLES:{admin:structuredClone(permissions)},
  permisoModulo:m=>root.PERMISOS_ROLES.admin.indiceModulos[m]===true,
  svPuedeLeerDominio:d=>d==='ordenesTrabajo'&&root.permisoModulo('ordentrabajo'),
  tienePermiso:k=>['ot.entregarMateriales','ot.rendirMateriales'].includes(k)&&root.PERMISOS_ROLES.admin.acciones.ot[k.slice(3)]===true,
  svCapturarContextoOperacion:()=>()=>root.fbAuth.currentUser===actor&&root.fbDB.app===app,
  sessionStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)}};
 require('node:vm').runInNewContext(require('node:fs').readFileSync(require.resolve('../js/core/service-auth'),'utf8'),{window:root});
 const options=f.options={verifyCoverage:require('./helpers/ot-coverage-ram.cjs'),cutId,readFresh:async path=>{reads.push(path);return readFresh(path);},
  send:async(raw,authorization,signal)=>{
   signal.throwIfAborted();const body=JSON.parse(raw);calls.push(body);
   const result=await handle({method:'POST',headers:{authorization}},'/v4/ot/materials',body);
   f.lastReply=result;if(f.lost)throw Error('ACK');return result;
  }};
 f.mount=()=>install(root,options);
 f.ot=()=>({...get(t,otPath),fbKey:'ot'});
 f.deliver=trial=>trial.lifecycle.save(f.ot(),{entregas:[{index:0,qty:2}]},{kind:'delivery'});
 return f;
}
test('instalación explícita, sólo una lectura de corte, regularización y reversión con transporte real en RAM',async t=>{
 const f=await fixture(),previous=f.root.SVOTLifecycle;
 a.deepEqual(f.reads,[]);const trial=await f.mount();t.after(trial.dispose);
 a.equal(f.root.SVOTLifecycle,previous);a.deepEqual(f.reads,['sisventas/config/stockFlow']);
 await a.rejects(f.mount(),{code:'SV_OT_TRIAL'});
 const result=await f.deliver(trial);
 a.equal(result.confirmed,true);a.equal(get(f.t,sku).general,0);
 a.equal(result.ot.remitosEntrega['op-1'].ajustesStock[0].regularizado,2);
 const undo=await trial.lifecycle.save(result.ot,{undoDelivery:'op-1'},{kind:'delivery'});
 a.equal(undo.ot.materiales[0].entregada,0);a.equal(undo.ot.materiales[0].costoUnitarioCompra,19);
 a.equal(get(f.t,sku).general,0);a.equal(f.writes,2);a.equal(f.calls.length,2);
 a.deepEqual(f.calls[1].intent.lines,[{undoDelivery:'op-1'}]);
 for(const body of f.calls)a.deepEqual(Object.keys(body.intent).sort(),['at','cutId','expectedRevision','hash','kind','lines','operationId','otKey']);
 trial.dispose();trial.dispose();a.equal(getEventListeners(f.root.document,event).length,0);
 a.throws(()=>trial.lifecycle.route('delivery'),{code:'SV_OT_DIRECT_RETIRED'});
});
test('acuse perdido, remontaje y verificación sin repetir POST',async t=>{
 const f=await fixture(),trial=await f.mount();f.lost=true;
 await a.rejects(f.deliver(trial),{code:'SV_STOCK_WRITE_UNCONFIRMED'});
 trial.dispose();a.equal(f.storage.size,1);
 const next=await f.mount();t.after(next.dispose);
 a.equal((await next.lifecycle.resolve(f.ot())).confirmed,true);
 a.equal(f.storage.size,0);a.equal(f.calls.length,1);a.equal(f.writes,1);
});
test('rechazo remoto sin fallback',async t=>{
 const f=await fixture(),trial=await f.mount();t.after(trial.dispose);
 set(f.t,'sv_permisos/admin/acciones/ot/entregarMateriales',false);
 await a.rejects(f.deliver(trial),{code:'SV_STOCK_WRITE_REJECTED'});
 a.equal(f.calls.length,1);a.equal(f.writes,0);a.equal(f.storage.size,0);
});
for(const [name,change] of Object.entries({
 corte:f=>f.options.cutId='otro',base:f=>f.root.fbApp.options.databaseURL='https://otro.invalid',
 modulo:f=>f.root.PERMISOS_ROLES.admin.indiceModulos.ordentrabajo=false,
 visor:f=>f.root._impersonacionOriginal={uid:'actor'},activo:f=>f.root.SVOTDirectConfig={enabled:true},
 proveedor:f=>f.options.provider=null,puerto:f=>delete f.options.send
}))test('instalación bloqueada por '+name,async()=>{
 const f=await fixture();change(f);await a.rejects(f.mount());
 a.equal(f.calls.length,0);a.equal(f.writes,0);a.equal(getEventListeners(f.root.document,event).length,0);
});
test('retiro durante preparación sin envío ni listeners pendientes',async()=>{
 const f=await fixture();f.options.readFresh=async path=>{
  f.root.document.dispatchEvent(new Event(event));return get(f.t,path);
 };
 await a.rejects(f.mount());a.equal(f.calls.length,0);
 a.equal(getEventListeners(f.root.document,event).length,0);
});
test('revocación después de preparar retira la ruta y prohíbe el envío',async()=>{
 const f=await fixture(),trial=await f.mount(),ot=f.ot();
 const prepared=await trial.lifecycle.prepare(ot,{kind:'delivery'});
 f.root.document.dispatchEvent(new Event(event));
 await a.rejects(trial.lifecycle.save(ot,{entregas:[{index:0,qty:2}]},{kind:'delivery',prepared}));
 a.equal(f.calls.length,0);a.equal(getEventListeners(f.root.document,event).length,0);
});
test('retiro después del commit conserva el intento y sólo permite recuperar con la misma sesión',async t=>{
 const f=await fixture(),controller=new AbortController(),send=f.options.send;
 const trial=await install(f.root,{...f.options,signal:controller.signal,send:async(...args)=>{
  const ack=await send(...args);controller.abort();return ack;
 }});
 await a.rejects(f.deliver(trial),{code:'SV_STOCK_WRITE_UNCONFIRMED'});
 a.equal(trial.current(),false);a.equal(f.writes,1);a.equal(f.storage.size,1);
 a.equal(getEventListeners(f.root.document,event).length,0);
 const next=await f.mount();t.after(next.dispose);
 a.equal((await next.lifecycle.resolve(f.ot())).confirmed,true);
 a.equal(f.storage.size,0);a.equal(f.calls.length,1);
});
for(const [name,change] of [
 ['identidad',root=>root.currentUserUid='nuevo'],
 ['base',root=>root.fbDB={app:root.fbApp}],
 ['revisión',root=>root.PERMISOS_ROLES.admin.indiceRevision++]
])test('cambio silencioso de '+name+' entre preparación y envío',async t=>{
 const f=await fixture(),trial=await f.mount();t.after(trial.dispose);
 const ot=f.ot(),prepared=await trial.lifecycle.prepare(ot,{kind:'delivery'});
 change(f.root);
 await a.rejects(trial.lifecycle.save(ot,{entregas:[{index:0,qty:2}]},{kind:'delivery',prepared}));
 a.equal(trial.current(),false);a.equal(f.calls.length,0);a.equal(f.writes,0);
});
for(const first of [true,false])test('montaje conjunto recupera sólo el remito '+(first?'inicial':'posterior')+' sin reenviar',async t=>{
 const f=await fixture(),trial=await f.mount();t.after(trial.dispose);
 const inv={general:1,stockFlowRevision:2,_svReadRevision:5,_svReadOperation:'oc1',enCompra:1};
 const summary=sku.replace('sisventas/','sisventas/compras_resumen/');
 set(f.t,sku,inv);set(f.t,summary,require('../cotizador/operational-read-model').summary('inventario_operativo',inv));
 const deliver=qty=>trial.lifecycle.save(f.ot(),{entregas:[{index:0,qty}]},{kind:'delivery'});
 await deliver(1);await deliver(1);
 const id=first?'op-1':'op-2',other=first?'op-2':'op-1';
 const before=f.ot(),kept=structuredClone(before.remitosEntrega[other]);
 if(first)kept.stockProof=structuredClone(before.stockTransition);
 a.equal(before.materiales[0].entregada,2);a.equal(get(f.t,sku).general,0);
 a.equal(before.remitosEntrega['op-2'].ajustesStock[0].regularizado,1);
 f.lost=true;
 const undo=()=>trial.lifecycle.save(before,{undoDelivery:id},{kind:'delivery'});
 const both=await Promise.allSettled([undo(),undo()]);
 a.ok(both.every(r=>r.status==='rejected'));
 a.ok(both.some(r=>r.reason.code==='SV_STOCK_WRITE_UNCONFIRMED'));
 a.equal(f.storage.size,1);a.equal(f.calls.length,3);a.equal(f.writes,3);
 trial.dispose();f.lost=false;
 const next=await f.mount();t.after(next.dispose);
 const result=await next.lifecycle.resolve(f.ot());
 a.equal(result.confirmed,true);a.equal(f.storage.size,0);
 a.equal(result.ot.stockTransition.undoDelivery,id);
 a.deepEqual(result.ot.remitosEntrega,{[other]:kept});
 a.equal(result.ot.materiales[0].entregada,1);
 a.equal(result.ot.materiales[0].costoUnitarioCompra,19);
 a.equal(result.ot.audit.filter(x=>x.tipo==='entrega_deshecha'&&x.remito.id===id).length,1);
 for(const p of [sku,summary])a.equal(get(f.t,p).general,first?1:0);
 a.equal(get(f.t,sku).enCompra,1);
 a.equal((await next.lifecycle.resolve(f.ot())).status,'none');
 a.equal(f.calls.length,3);a.equal(f.writes,3);
});
function materialsScreen(f){
 const ot=f.ot(),tbody={innerHTML:''},dialogs=[],notes=[],root=f.root,vm=require('node:vm');
 Object.assign(root,{otData:[ot],otActualId:'ot',SVCommercialMoney:require('../js/core/commercial-money.v1'),
  SVStockCleanOTPatch:require('../js/core/stock-clean-ot-patch.v1'),
  svConfirm:async m=>{dialogs.push(m);return true;},notify:m=>notes.push(m)});
 Object.assign(root.document,{getElementById:id=>id==='ot-materiales'?tbody:null,body:{},documentElement:{}});
 const context={window:root,document:root.document,requestAnimationFrame:()=>{}};
 vm.runInNewContext(require('node:fs').readFileSync(require.resolve('../js/modules/ot-material-custody'),'utf8'),context);
 const render=()=>{root.otCustodiaRenderMateriales(ot);return tbody.innerHTML;};
 return {ot,root,tbody,render,dialogs,notes,vm};
}
test('pantalla de materiales: proveedor vigente, selección por botón y retiro',async t=>{
 const f=await fixture();
 const local=require('../js/core/v4/receipt-transport').create({databaseURL,serviceOrigin:'https://service.invalid'});
 let mounts=0;
 f.options.provider={otMaterials(ctx){mounts++;a.equal(ctx.current(),true);a.equal(ctx.cutId,cutId);return local.otMaterials(ctx);}};
 const trial=await f.mount();a.equal(mounts,1);t.after(trial.dispose);
 for(let i=0;i<2;i++)await trial.lifecycle.save(f.ot(),{entregas:[{index:0,qty:1}]},{kind:'delivery'});
 const {ot,root,tbody,render,dialogs,notes,vm}=materialsScreen(f);
 root.SVOTLifecycle=require('../js/modules/ot-lifecycle').create(root);
 a.doesNotMatch(render(),/Deshacer entrega/);
 await root.otCustodiaDeshacerEntrega(0,'op-1');a.equal(dialogs.length,0);
 root.SVStockCleanOTSession=require('../js/core/stock-clean-ot-session.v1');
 root.SVOTLifecycle.installDirect({readFresh:a.fail,isService:()=>false,accessVersion:()=>null});
 a.equal(root.SVOTLifecycle.route('delivery'),'direct');a.equal(root.SVOTLifecycle.canUndoDelivery(),false);
 a.doesNotMatch(render(),/Deshacer entrega/);
 await root.otCustodiaDeshacerEntrega(0,'op-2');a.equal(dialogs.length,0);a.equal(f.calls.length,2);
 root.SVOTLifecycle.uninstallDirect();
 root.SVOTLifecycle=trial.lifecycle;
 const buttons=[...render().matchAll(/data-remito="([^"]+)" onclick="([^"]+)"/g)];
 a.deepEqual(buttons.map(m=>m[1]),['op-1','op-2']);
 const click=([,remito,onclick])=>vm.runInNewContext( onclick,{dataset:{remito},otCustodiaDeshacerEntrega:root.otCustodiaDeshacerEntrega});
 await click(buttons[1]);
 a.equal(dialogs.length,1);a.equal(f.writes,3,notes.join(' '));
 a.deepEqual(f.calls[2].intent.lines,[{undoDelivery:'op-2'}]);
 a.deepEqual(Object.keys(ot.remitosEntrega),['op-1']);a.equal(ot.materiales[0].entregada,1);
 root.document.dispatchEvent(new Event(event));a.equal(trial.current(),false);await click(buttons[0]);a.doesNotMatch(render(),/Deshacer entrega/);
 a.equal(dialogs.length,1);a.equal(f.calls.length,3);
});
for(const scenario of ['rechazo','saldo','espejo','incompleta','ausencia verificada'])test('pantalla de entrega y regularización: '+scenario,async t=>{
 const f=await fixture(),mirror=sku.replace('sisventas/','sisventas/compras_resumen/');
 const initial={general:5,stockFlowRevision:2,_svReadRevision:5,_svReadOperation:'oc1',enCompra:1};
 if(scenario==='rechazo'){
  set(f.t,sku,initial);set(f.t,mirror,require('../cotizador/operational-read-model').summary('inventario_operativo',initial));
  set(f.t,'sv_permisos/admin/acciones/ot/entregarMateriales',false);
 }
 const read=f.options.readFresh,failed=[];
 f.options.readFresh=async path=>{
  if(path===sku&&scenario==='incompleta'){failed.push(path);return undefined;}
  if(path===sku&&scenario==='saldo'||path===mirror&&scenario==='espejo'){failed.push(path);throw Error('offline');}
  return read(path);
 };
 const trial=await f.mount();t.after(trial.dispose);
 const {ot,root,tbody,render,notes,vm}=materialsScreen(f);
 let choices=0;
 root.SVOTLifecycle=trial.lifecycle;
 root.SVOTDeliverySelection={choose:async({rows,valid})=>{
  choices++;a.equal(valid(),true);a.equal(rows[0].pending,2);return [{index:rows[0].index,qty:1}];
 }};
 const html=render(),state=structuredClone(f.t),prior=structuredClone(ot);
 const button=html.match(/onclick="(otCustodiaEntregar\(0\))"/);
 a.ok(button);
 await vm.runInNewContext(button[1],{otCustodiaEntregar:root.otCustodiaEntregar});
 a.equal(choices,1);a.equal(ot.materiales[0].instalada,0);
 a.equal(f.storage.size,0);
 if(scenario==='ausencia verificada'){
  a.equal(f.writes,1);a.equal(f.calls.length,1);a.equal(ot.materiales[0].entregada,1);
  a.equal(ot.remitosEntrega['op-1'].ajustesStock[0].regularizado,1);
  a.equal(get(f.t,sku).general,0);a.equal(get(f.t,mirror).general,0);
  a.match(notes.at(-1),/Entrega registrada/);return;
 }
 a.equal(f.calls.length,scenario==='rechazo'?1:0);a.equal(f.writes,0);
 if(scenario!=='rechazo')a.deepEqual(failed,[scenario==='espejo'?mirror:sku]);
 if(scenario==='rechazo'){
  a.equal(f.lastReply.status,409);a.equal(f.lastReply.body.status,'rejected');
  a.equal(f.lastReply.body.operationId,f.calls[0].intent.operationId);
 }
 a.deepEqual(f.t,state);a.deepEqual(ot,prior);a.equal(tbody.innerHTML,html);a.equal(render(),html);
 a.match(notes.at(-1),/No se pudo confirmar la entrega/);
 a.doesNotMatch(notes.join(' '),/Entrega registrada|remito generado|✓/);
});

for(const phase of ['dialog','prepare','save'])test('deshacer retira confirmación o progreso al cambiar de sesión en '+phase,async t=>{
 const f=await fixture(),trial=await f.mount();t.after(trial.dispose);
 await f.deliver(trial);
 const {ot,root,tbody,render,dialogs,notes}=materialsScreen(f);
 root.SVOTLifecycle=trial.lifecycle;
 a.match(render(),/data-remito="op-1"/);
 const removed=[],progress=[];
 tbody.querySelectorAll=()=>[{dataset:{otKey:'ot'},remove:()=>removed.push('ot')},{dataset:{otKey:'other'},remove:a.fail}];
 root.SisVentas={carga:{mostrar(m){progress.push(m);return ()=>progress.push('fin');}}};
 const revoke=()=>{root.currentUserUid='other';root.document.dispatchEvent(new Event('sisventas:session-changed'));};
 if(phase==='dialog')root.svConfirm=(m,options)=>new Promise(resolve=>{
  dialogs.push(m);let closed=false;
  options.onConfirmMounted(()=>{closed=true;resolve(false);});
  revoke();a.equal(closed,true);
 });
 else root.SVOTLifecycle={...trial.lifecycle,[phase]:async(...args)=>{
  const value=await trial.lifecycle[phase](...args);
  revoke();return value;
 }};
 await root.otCustodiaDeshacerEntrega(0,'op-1','ot');
 a.deepEqual(removed,['ot']);a.equal(dialogs.length,1);
 a.deepEqual(progress,phase==='dialog'?[]:['Deshaciendo entrega…','fin']);
 a.equal(f.writes,phase==='save'?2:1);a.deepEqual(notes,[]);
 a.ok(ot.remitosEntrega['op-1']);
});
for(const branch of ['complete','undo','lost','revoked'])test('Joint único de dos SKU · '+branch,async t=>{
 const f=await fixture(true),trial=await f.mount();t.after(trial.dispose);
 const save=(draft,kind)=>trial.lifecycle.save(f.ot(),draft,{kind});
 const stock=()=>['p','q'].map(k=>get(f.t,sku.slice(0,-1)+k).general);
 const audit=()=>{
  const ot=get(f.t,otPath);
  a.deepEqual(get(f.t,'sisventas/listados_resumen/ordenes_trabajo/ot'),List.summary('ordenes_trabajo',ot));
  G.validateRecord(otPath,ot,get(f.t,G.recordPath(otPath)));
  a.deepEqual(get(f.t,'sisventas/ventas/sale'),{total:70});
  a.deepEqual(ot.materiales.map(r=>r.costoUnitarioCompra),[19,7]);
 };
 const delivery=await save({entregas:[{index:0,qty:2},{index:1,qty:3}]},'delivery');
 a.equal(delivery.confirmed,true);a.deepEqual(stock(),[0,0]);audit();
 const receipt=delivery.ot.remitosEntrega['op-1'];
 a.deepEqual(receipt.ajustesStock.map(r=>r.regularizado),[2,1]);
 if(branch==='undo'){
  a.equal((await save({undoDelivery:'op-1'},'delivery')).confirmed,true);
  a.deepEqual(stock(),[0,2]);audit();a.equal(f.writes,2);
  await a.rejects(save({undoDelivery:'op-1'},'delivery'));a.equal(f.writes,2);return;
 }
 const draft=f.ot();
 for(const r of draft.materiales)Object.assign(r,{instalada:r.entregada-1,devueltaPendiente:1});
 if(branch==='revoked'){
  set(f.t,'sv_permisos/admin/acciones/ot/rendirMateriales',false);
  const before=structuredClone(f.t);
  await a.rejects(save(draft,'custody'));a.deepEqual(f.t,before);a.equal(f.writes,1);return;
 }
 f.lost=branch==='lost';
 if(f.lost){
  await a.rejects(save(draft,'custody'),{code:'SV_STOCK_WRITE_UNCONFIRMED'});
  trial.dispose();const next=await f.mount();t.after(next.dispose);
  a.equal((await next.lifecycle.resolve(f.ot())).confirmed,true);a.equal(f.writes,2);a.equal(f.calls.length,2);
  a.equal(f.storage.size,0);audit();return;
 }
 a.equal((await save(draft,'custody')).confirmed,true);audit();
 a.equal(f.ot().custodiaRendida,true);a.deepEqual(stock(),[0,0]);
 const back=f.ot();
 for(const r of back.materiales)Object.assign(r,{devueltaPendiente:0,devuelta:1});
 a.equal((await save(back,'return')).confirmed,true);audit();
 a.deepEqual(stock(),[1,1]);a.equal(f.writes,3);a.equal(f.calls.length,3);
 a.deepEqual(f.ot().materiales.map(r=>r.estadoCustodia),['rendido','rendido']);
 a.deepEqual(f.ot().remitosEntrega['op-1'],receipt);
});
test('dos renglones del mismo SKU comparten saldo y revisión en Joint',async t=>{
 const f=await fixture('repeat'),trial=await f.mount();t.after(trial.dispose);
 const save=(draft,kind)=>trial.lifecycle.save(f.ot(),draft,{kind});
 const result=await save({entregas:[{index:0,qty:2},{index:1,qty:3}]},'delivery');
 a.deepEqual(result.ot.remitosEntrega['op-1'].ajustesStock.map(x=>x.regularizado),[5]);
 const draft=f.ot();
 for(const r of draft.materiales)Object.assign(r,{instalada:r.entregada-1,devueltaPendiente:1});
 await save(draft,'custody');
 const back=f.ot();
 for(const r of back.materiales)Object.assign(r,{devueltaPendiente:0,devuelta:1});
 await save(back,'return');
 a.equal(get(f.t,sku).general,2);a.equal(get(f.t,sku).stockFlowRevision,2);
 a.equal(f.writes,3);a.equal(f.calls.length,3);
});
test('acuse pendiente de rendición no confirma si no se retiró la intención',async t=>{
 const f=await fixture(true),trial=await f.mount();
 await trial.lifecycle.save(f.ot(),{entregas:[{index:0,qty:2},{index:1,qty:3}]},{kind:'delivery'});
 const draft=f.ot();for(const r of draft.materiales)r.instalada=r.entregada;
 f.lost=true;
 await a.rejects(trial.lifecycle.save(f.ot(),draft,{kind:'custody'}),{code:'SV_STOCK_WRITE_UNCONFIRMED'});
 trial.dispose();
 const remove=f.root.sessionStorage.removeItem;
 f.root.sessionStorage.removeItem=()=>{};
 const next=await f.mount();t.after(next.dispose);
 const pending=await next.lifecycle.resolve(f.ot());
 a.equal(pending.status,'unknown');a.equal(f.storage.size,1);
 f.root.sessionStorage.removeItem=remove;
 a.equal((await next.lifecycle.resolve(f.ot())).confirmed,true);
 a.equal(f.storage.size,0);a.equal(f.writes,2);a.equal(f.calls.length,2);
});
