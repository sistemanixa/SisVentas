'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=process.env.SV_PURCHASE_SOURCE_ROOT||path.resolve(__dirname,'..'),source=fs.readFileSync(process.env.SV_PURCHASE_ORDERS_PATH||path.join(root,'js/modules/purchase-orders.js'),'utf8').replace(/\r\n/g,'\n'),Policy=require(path.join(root,'js/core/purchase-action-policy.v1'));
function fn(name){const re=new RegExp('^  (?:async )?function '+name+'\\(','m'),match=re.exec(source);assert(match,'Actual UI function '+name);const start=match.index,line=source.slice(start,source.indexOf('\n',start));if(line.endsWith('}')){try{new vm.Script(line);return line;}catch(_){}}const ends=/^  }/gm;ends.lastIndex=start;for(let m;(m=ends.exec(source));){const text=source.slice(start,m.index+3);try{new vm.Script(text);return text;}catch(_){}}throw Error('Incomplete '+name);}
const helpers=['purchaseActionAllowed','purchaseActionError','requirePurchaseAction','canVerifyPurchasePending','uncertainPurchaseError','applyPurchaseActionVisibility','commercialRun','applyCommercialPending','verifyCommercialPending','commercialBusy','captureReadContext','sameReadContext','currentReceiptSession','resolveReceiptForOrder','installReceiptSession','cancellationAvailable','cancellationResult'];
const handlers=['recoverLegacyOrder','changeOrderStatus','saveActiveReconciliation','registerReceipt','finishReceipt','openManualProductPicker','openManualOrderV2','saveManualOrderV2','editActiveOrder','deleteActiveOrder','cancelReceivedOrder'];
function fixture(actions={},role='vendedor'){
 const notes=[],io=[],cfg={indiceVersion:2,indiceRevision:7,indiceModulos:{ordenes:true,balancecompra:true,detalle:true},acciones:{ordenes:{...actions}},bloqueados:{}},state={activeOrder:{fbKey:'order',estado:'borrador',items:[{cantidadOrdenada:2,cantidadRecibida:0}]},manualItems:[],epoch:1,purchaseCommercialPending:false,commercialUncertain:false};
 const document={querySelector(){io.push('DOM');throw Error('Unexpected DOM access');},querySelectorAll(){io.push('DOM');throw Error('Unexpected DOM access');},getElementById(){io.push('DOM');throw Error('Unexpected DOM access');}};
 const c={state,document,structuredClone,cancellationPort:null,cancellationContext:null,receiptSession:null,receiptSessionDatabase:null,approvedReceiptInstalled:false,fbDB:{app:{options:{databaseURL:'https://permissions.fixture.invalid'}}},fbAuth:{currentUser:{uid:'actor'}},currentUserUid:'actor',commercialSnapshots:new Map([['sisventas/ordenes/order',{}]]),PATH_ORDERS:'sisventas/ordenes',currentRole:role,PERMISOS_ROLES:{[role]:cfg},SVPurchaseActionPolicy:Policy,notify:m=>notes.push(m),svConfirm:async()=>{io.push('confirm');return true;},SVPurchaseCommercial:{hasPending:()=>false,canResolvePending:()=>false,execute:async()=>{io.push('write');return{committed:true};},resolvePending:async()=>{io.push('resolve');return{committed:true};}},setTimeout,clearTimeout};c.window=c;vm.createContext(c);for(const name of [...helpers,...handlers])vm.runInContext(fn(name),c);return{c,state,cfg,notes,io,document};
}
const denied=[['create',f=>f.c.openManualOrderV2()],['add',f=>f.c.openManualProductPicker({})],['save-new',f=>f.c.saveManualOrderV2()],['save-edit',f=>{f.state.editingOrderKey='order';return f.c.saveManualOrderV2();}],['edit',f=>f.c.editActiveOrder()],['sent',f=>f.c.changeOrderStatus('enviada')],['cancel',f=>f.c.changeOrderStatus('cancelada')],['receipt',f=>f.c.registerReceipt()],['receipt-direct',f=>assert.rejects(f.c.finishReceipt(f.state.activeOrder,[]),{code:'SV_PURCHASE_DENIED'})],['costs',f=>f.c.saveActiveReconciliation()],['delete',f=>f.c.deleteActiveOrder()],['annul',f=>f.c.cancelReceivedOrder()],['recover-old',f=>f.c.recoverLegacyOrder()],['resolve',f=>f.c.verifyCommercialPending()]];
for(const [label,call]of denied)test('denied '+label+' stops before DOM, confirmation, capture or write',async()=>{const f=fixture();await call(f);assert.deepEqual(f.io,[]);if(label!=='receipt-direct')assert.match(f.notes.at(-1),/No tenés permiso/);});
test('unknown policy/API is fail closed for admin too',async()=>{const f=fixture({},'admin');delete f.c.SVPurchaseActionPolicy;await assert.rejects(f.c.commercialRun('manual-order',{}),{code:'SV_PURCHASE_DENIED'});assert.deepEqual(f.io,[]);});
test('non-admin reception permission does not unlock edit, sent, cancellation, delete, annul or Exterior',()=>{const f=fixture({registrarRecepcion:true});assert.equal(f.c.purchaseActionAllowed('receipt'),true);for(const [kind,input]of [['edit-order',{}],['order-status',{status:'enviada'}],['order-status',{status:'cancelada'}],['order-delete',{}],['order-cancel-received',{}],['close-purchase',{}],['gather-sources',{}]])assert.equal(f.c.purchaseActionAllowed(kind,input),false,kind);});
test('order status maps sent and cancelled to different actions',()=>{const f=fixture({marcarEnviada:true,cancelarBorrador:false});assert.equal(f.c.purchaseActionAllowed('order-status',{status:'enviada'}),true);assert.equal(f.c.purchaseActionAllowed('order-status',{status:'cancelada'}),false);});
test('button visibility follows real policy, including manual edit without create',()=>{const f=fixture({registrarRecepcion:true,editarOrden:true,crearManual:false}),buttons=['manual-order','manual-form','receipt','order-delete','order-cancel-received'].map(kind=>({dataset:{purchaseKind:kind},hidden:false}));f.state.editingOrderKey='order';f.document.querySelectorAll=selector=>{assert.equal(selector,'[data-purchase-kind]');return buttons;};f.c.applyPurchaseActionVisibility();assert.deepEqual(buttons.map(b=>b.hidden),[true,false,false,true,true]);f.cfg.acciones.ordenes.registrarRecepcion=false;f.c.applyPurchaseActionVisibility();assert.equal(buttons[2].hidden,true);});
test('revoking permission while cancel confirmation is open stops before busy DOM/write',async()=>{const f=fixture({cancelarBorrador:true});f.c.svConfirm=async()=>{f.cfg.acciones.ordenes.cancelarBorrador=false;return true;};await f.c.changeOrderStatus('cancelada');assert.deepEqual(f.io,[]);assert.match(f.notes.at(-1),/No tenés permiso/);});
function receiptFixture(code,pending,canResolve=true){const f=fixture({registrarRecepcion:true}),error=Object.assign(Error('Respuesta del servidor'),code?{code}:{}),fields={'.oc-receive-now':{value:'1'},'.oc-real-cost':{value:'12'},'.oc-item-provider':{value:'provider',selectedIndex:0,options:[{dataset:{name:'Proveedor'}}]}},row={dataset:{orderIndex:'0'},querySelector:q=>fields[q]},button={innerHTML:'Registrar',textContent:'Registrar',disabled:false,isConnected:true,dataset:{},setAttribute(){},removeAttribute(){}};f.document.querySelector=()=>button;f.document.querySelectorAll=q=>q==='#oc-order-modal-body tr[data-order-index]'?[row]:[];f.c.SVPurchaseCommercial.hasPending=()=>pending;f.c.SVPurchaseCommercial.canResolvePending=()=>canResolve;f.c.SVPurchaseCommercial.execute=async()=>assert.fail('No commercial/server fallback for direct receipt');f.c.receiptSessionDatabase=f.c.fbDB;f.c.receiptSession={resolve:async()=>{throw error;}};return f;}
for(const code of ['SV_PURCHASE_DENIED','SV_PURCHASE_SESSION','SV_PURCHASE_APPROVAL_REJECTED','SV_PURCHASE_NOT_COMMITTED',null])test('receipt '+code+' is not reported as pending/retry even if another descriptor exists',async()=>{const f=receiptFixture(code,true);f.c.registerReceipt();await new Promise(resolve=>setImmediate(resolve));assert.equal(f.notes.at(-1),'Respuesta del servidor');assert.equal(f.state.commercialUncertain,false);});
for(const code of ['SV_PURCHASE_APPROVAL_PENDING','SV_PURCHASE_REQUEST_UNCONFIRMED'])for(const pending of [false,true])test('commercial uncertainty remains classified, but cannot authorize direct receipt recovery: '+code+' '+pending,async()=>{const f=receiptFixture(code,pending);f.c.registerReceipt();await new Promise(resolve=>setImmediate(resolve));assert.equal(f.c.uncertainPurchaseError({code}),pending);assert.equal(f.state.commercialUncertain,false);assert.equal(f.notes.at(-1),'Respuesta del servidor');assert.equal(/Recepción sin confirmar/.test(f.notes.at(-1)),false);});
test('uncertain receipt does not offer recovery after original permission is revoked',async()=>{const f=receiptFixture('SV_PURCHASE_APPROVAL_PENDING',true,false);f.c.registerReceipt();await new Promise(resolve=>setImmediate(resolve));assert.equal(f.notes.at(-1),'Respuesta del servidor');assert.equal(f.c.canVerifyPurchasePending(),false);});
test('verify UI delegates authorization to fenced canResolvePending, not recover-journal permission',async()=>{const f=fixture({registrarRecepcion:true,recuperarOperacion:false});f.document.querySelector=()=>null;f.document.querySelectorAll=()=>[];f.c.SVPurchaseCommercial.hasPending=()=>true;f.c.SVPurchaseCommercial.canResolvePending=()=>true;f.c.closeOrderDetail=()=>{};await f.c.verifyCommercialPending();assert.deepEqual(f.io,['resolve']);assert.match(f.notes.at(-1),/Guardado confirmado/);});
function manualFixture(actions){const file=path.join(root,'test/purchase-manual-row-identity-ui.test.cjs'),text=fs.readFileSync(file,'utf8'),end=text.indexOf('for(const sameSku of [false,true])');assert(end>0);const Module=require('node:module'),m=new Module(file);m.filename=file;m.paths=Module._nodeModulePaths(path.dirname(file));let prefix=text.slice(0,end).replace("const app=read('js/modules/purchase-orders.js')","const app=fs.readFileSync(process.env.SV_PURCHASE_ORDERS_PATH||require('node:path').join(root,'js/modules/purchase-orders.js'),'utf8')");m._compile(prefix+'\nmodule.exports=fixture;',file);const f=m.exports();Object.assign(f.window,{currentRole:'administrativo',SVPurchaseActionPolicy:Policy,PERMISOS_ROLES:{administrativo:{indiceVersion:2,indiceRevision:1,indiceModulos:{ordenes:true},acciones:{ordenes:{...actions}},bloqueados:{}}}});for(const name of helpers)vm.runInContext(fn(name),f.context);return f;}
test('editing an existing order uses the real form without requiring create permission or changing its origin identities',async()=>{const f=manualFixture({editarOrden:true,crearManual:false});f.context.editActiveOrder();assert.equal(f.state.editingOrderKey,'O1');assert.equal(f.state.manualItems.length,2);const rows=f.state.manualItems;f.context.openManualOrderV2();assert.equal(f.state.manualItems,rows);assert.match(f.notices.at(-1),/No tenés permiso/);await f.context.saveManualOrderV2();assert.equal(f.calls.length,1);assert.equal(f.calls[0].kind,'edit-order');assert.equal(f.calls[0].input.items[0].sourceIndex,0);assert.equal(f.calls[0].input.items[1].sourceIndex,1);assert.equal(f.calls[0].snapshot,f.capture);});
test('create-only permission does not open an existing order for editing',()=>{const f=manualFixture({crearManual:true,editarOrden:false});f.context.editActiveOrder();assert.equal(f.state.editingOrderKey,undefined);assert.equal(f.state.manualItems.length,0);assert.equal(f.calls.length,0);assert.match(f.notices.at(-1),/No tenés permiso/);});
test('allowed reception reaches genuine conditional Session once and reports success after completion',async()=>{
 const data=await require(path.join(root,'test/helpers/purchase-order-receipt-persistence.fixture.cjs')).fixture(),f=receiptFixture(null,false),entries=new Map();
 f.state.activeOrder={...structuredClone(data.tree.sisventas.ordenes[data.orderKey]),fbKey:data.orderKey};
 f.c.SVPurchaseOrderReceiptSession=require(path.join(root,'js/core/purchase-order-receipt-session.v1'));f.c.sessionStorage={getItem:k=>entries.get(k)??null,setItem:(k,v)=>entries.set(k,v),removeItem:k=>entries.delete(k)};
 f.c.closeOrderDetail=()=>f.io.push('close');f.c.installReceiptSession(data.options);let completion;const finish=f.c.finishReceipt;f.c.finishReceipt=(...args)=>(completion=finish(...args));f.c.registerReceipt();await completion;
 assert.equal(data.attempts,1);assert.equal(data.writes,1);assert.deepEqual(f.io,['close']);assert.equal(entries.size,0);
 const received=data.tree.sisventas.ordenes[data.orderKey];assert.equal(received.items[0].cantidadRecibida,1);assert.equal(received.recepciones[0].items[0].costoUnitarioReal,12);assert.equal(received.recepciones[0].items[0].proveedorKey,'provider');assert.equal(data.tree.sisventas.inventario_operativo.product.general,11);assert.match(f.notes.at(-1),/^Recepción registrada/);
});

test('revoking edit permission while picker verification is pending cannot append a row',()=>{const f=manualFixture({editarOrden:true});f.context.editActiveOrder();let picker;f.window.abrirSelectorProductoManual=value=>picker=value;f.context.openManualProductPicker(f.context.document.getElementById('oc-manual-product-search'));const rows=f.state.manualItems,before=JSON.stringify(rows);f.window.PERMISOS_ROLES.administrativo.acciones.ordenes.editarOrden=false;assert.throws(()=>picker.onAdd(null,{productoKey:'new',cantidadOrdenada:1,costoUnitario:99}),/orden cambió/);assert.equal(f.state.manualItems,rows);assert.equal(JSON.stringify(rows),before);});
function renderFixture(actions,{received=false,legacy=false}={}){const f=fixture(actions),document=require(path.join(root,'test/helpers/exterior-tabs-dom.cjs')).createDocument(),modal=document.createElement('div');modal.id='oc-order-modal';modal.innerHTML='<div class="modal"><header class="modal-head"><button type="button">Cerrar</button></header><h3 id="oc-order-modal-title"></h3><div id="oc-order-modal-body"></div></div>';document.body.appendChild(modal);Object.assign(f.c,{document,orderDetailOrigin:null,orderDetailHistory:false,detail:async()=>({fbKey:'order',estado:received?'recepcion_parcial':'borrador',recepcionPendiente:legacy,items:[{codigo:'P',descripcion:'Producto',cantidadOrdenada:2,cantidadRecibida:received?1:0,costoUnitario:12}]}),ensureModal:()=>modal,esc:String,attr:String,money:String,orderProviderSummary:()=> 'Proveedor',findProduct:()=>null,productThumbnail:()=>'',safeProviderUrl:()=>'',providerSelectOptions:()=>'',purchaseDifferenceLabel:()=>'',statusBadge:()=>'',setTimeout(){}});f.state.orders=[{fbKey:'order'}];f.state.detailEpoch=0;vm.runInContext(fn('receiptAmounts'),f.c);vm.runInContext(fn('openOrder'),f.c);return{...f,document,modal};}
test('actual order renderer shows reception inputs only when reception is allowed',async()=>{const f=renderFixture({registrarRecepcion:true});await f.c.openOrder('order');const body=f.document.getElementById('oc-order-modal-body');assert(body.querySelector('.oc-receive-now'));assert.equal(body.querySelector('[data-purchase-kind="receipt"]').hidden,false);assert.equal(body.querySelector('[data-purchase-kind="order-delete"]').hidden,true);assert.equal(body.querySelector('[data-purchase-status="enviada"]').hidden,true);assert.equal(body.querySelector('[data-purchase-status="cancelada"]').hidden,true);});
test('actual order renderer without write grants has no receipt/cost controls or usable mutation buttons',async()=>{const f=renderFixture({});await f.c.openOrder('order');const body=f.document.getElementById('oc-order-modal-body');assert.equal(body.querySelector('.oc-receive-now'),null);assert.equal(body.querySelector('.oc-real-cost'),null);assert(body.querySelectorAll('[data-purchase-kind]').every(button=>button.hidden));});
test('actual order renderer separates cost reconciliation from receipt and annulling stock',async()=>{const f=renderFixture({conciliarCostos:true},{received:true});await f.c.openOrder('order');const body=f.document.getElementById('oc-order-modal-body');assert(body.querySelector('.oc-real-cost'));assert.equal(body.querySelector('.oc-receive-now'),null);assert.equal(body.querySelector('[data-purchase-kind="order-reconcile"]').hidden,false);assert.equal(body.querySelector('[data-purchase-kind="order-cancel-received"]').hidden,true);});
test('actual legacy journal recovery button has its own permission gate',async()=>{for(const allowed of [false,true]){const f=renderFixture({recuperarOperacion:allowed},{legacy:true});await f.c.openOrder('order');const button=f.document.querySelector('[data-purchase-journal]');assert(button);assert.equal(button.hidden,!allowed);}});

test('La recepción y la anulación no se pisan durante resolución ni abren dos declaraciones',async()=>{
 const {c,state}=fixture({anularRecepcion:true,registrarRecepcion:true}),order=state.activeOrder,resolutions=[];let forms=0;
 c.cancellationPort={resolve:()=>new Promise(resolve=>resolutions.push(resolve)),submit:()=>assert.fail('No envío al abrir declaración')};c.cancellationContext=c.captureReadContext();
 c.commercialSnapshots.set('sisventas/ordenes/order',{value:structuredClone(order),expectedHash:'a'.repeat(64)});
 c.openCancellationDeclaration=()=>{forms++;};
 state.receiptBusy=true;await c.cancelReceivedOrder();assert.equal(resolutions.length,0);
 state.receiptBusy=false;const obsolete=c.cancelReceivedOrder();state.receiptBusy=true;resolutions.shift()({status:'none'});await obsolete;assert.equal(forms,0);
 state.receiptBusy=false;const first=c.cancelReceivedOrder(),second=c.cancelReceivedOrder();assert.equal(resolutions.length,1);resolutions.shift()({status:'none'});await Promise.all([first,second]);assert.equal(forms,1);assert.equal(state.orderDeletePending,false);
 state.orderAnnulSending=true;await assert.rejects(c.finishReceipt(order,[]),/anulación/);state.orderAnnulSending=false;state.orderAnnulUnconfirmed=true;state.orderAnnulPendingOrder=order.fbKey;await assert.rejects(c.finishReceipt(order,[]),/anulación/);
});for (const [unidad,whole] of [['Unidad',true],['UNIDADES',true],['Metros',false]]) {
 test('recepción limita al escribir y conserva costo e histórico en '+unidad,async()=>{
  const f=renderFixture({registrarRecepcion:true});
  f.c.SVInventoryBalance=require('../js/core/inventory-balance.v1');
  f.c.SVCommercialMoney=require('../js/core/commercial-money.v1');
  const order=await f.c.detail();
  Object.assign(order.items[0],{unidad,cantidadOrdenada:whole?2:0.3,cantidadRecibida:whole?0.125:0.1});
  const before=structuredClone(order);
  f.c.detail=async()=>order;
  await f.c.openOrder('order');
  const body=f.document.getElementById('oc-order-modal-body');
  const input=body.querySelector('.oc-receive-now'),cost=body.querySelector('.oc-real-cost');
  assert.equal(input.getAttribute('type'),'text');
  assert.equal(input.getAttribute('inputmode'),whole?'numeric':'decimal');
  assert.equal(cost.getAttribute('type'),'number');
  cost.value='17.25';
  const provider={value:'p',selectedIndex:0,options:[{dataset:{name:'Proveedor'}}]};
  const row={dataset:{orderIndex:'0'},querySelector:q=>q==='.oc-item-provider'?provider:body.querySelector(q)};
  f.document.querySelectorAll=()=>[row];
  const sent=[];
  f.c.finishReceipt=async(o,m)=>sent.push(m[0]);
  input.value=whole?'1':'0,20';
  input.fire('input');
  input.selectionStart=input.selectionEnd=input.value.length;
  let blocked=false;
  input.fire('beforeinput',{inputType:'insertText',data:whole?',':'1',preventDefault(){blocked=true;}});
  assert.equal(blocked,true);
  input.value+=whole?',5':'9';
  input.fire('input');
  assert.equal(input.value,whole?'1':'0,20');
  assert.deepEqual(f.notes,[]);
  f.c.registerReceipt();
  assert.equal(sent[0].qty,whole?1:0.2);
  assert.equal(sent[0].costoUnitarioReal,17.25);
  input.value=whole?'2':'0.21';
  f.c.registerReceipt();
  assert.equal(sent.length,1);
  input.value=whole?'1.5':'0.123';
  f.c.registerReceipt();
  assert.equal(sent.length,1);
  if(!whole){input.value='0.20';f.c.registerReceipt();assert.equal(sent[1].qty,0.2);}
  assert.deepEqual(order,before);
 });
}
for(const mode of ['ficha','sesión','error','vigente'])test('F2 · verificación tardía de Compras · '+mode,async()=>{
 const {c,state,document,notes}=fixture({registrarRecepcion:true});
 let closed=0,verified=0;
 c.closeOrderDetail=()=>closed++;
 document.querySelector=()=>null;document.querySelectorAll=()=>[];
 state.commercialUncertain=true;
 Object.assign(c.SVPurchaseCommercial,{hasPending:()=>true,canResolvePending:()=>true,
  resolvePending:async()=>{
   verified++;
   if(mode==='sesión')c._svOperacionesSesionEpoch=(c._svOperacionesSesionEpoch||0)+1;
   if(mode==='ficha'||mode==='error')state.activeOrder={...state.activeOrder};
   if(mode==='error')throw Error('Error de la ficha anterior');
   return {committed:true};
  }});
 await c.verifyCommercialPending();
 assert.equal(verified,1);assert.equal(closed,mode==='vigente'?1:0);
 assert.equal(notes.length,mode==='vigente'?1:0);
 assert.equal(state.commercialUncertain,mode!=='vigente');
});
