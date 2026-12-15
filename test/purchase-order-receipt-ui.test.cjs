'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),vm=require('node:vm');
const root=process.env.SV_STOCK_SOURCE_ROOT||path.resolve(__dirname,'..'),source=fs.readFileSync(process.env.SV_PURCHASE_RECEIPT_UI||path.join(root,'js/modules/purchase-orders.js'),'utf8'),Session=require(path.join(root,'js/core/purchase-order-receipt-session.v1.js')),Policy=require(path.join(root,'js/core/purchase-action-policy.v1.js')),{fixture:store}=require(path.join(root,'test/helpers/purchase-order-receipt-persistence.fixture.cjs'));
function fn(name){const start=source.search(new RegExp('^  (?:async )?function '+name+'\\(','m')),ends=/^  \}/gm;assert(start>=0,name);ends.lastIndex=start;for(let m;m=ends.exec(source);){const s=source.slice(start,m.index+3);try{new vm.Script(s);return s;}catch{}}throw Error(name);}
async function fixture(){const f=await store(),entries=new Map(),notes=[],database={app:{options:{databaseURL:'https://receipt.fixture.invalid'}}},user={uid:'actor'},order={...structuredClone(f.tree.sisventas.ordenes[f.orderKey]),fbKey:f.orderKey},state={activeOrder:order},r={fbDB:database,fbAuth:{currentUser:user},currentUserUid:'actor',currentUser:'Ficticio',currentRole:'admin',PERMISOS_ROLES:{admin:{indiceVersion:2,indiceRevision:1,indiceModulos:{ordenes:true}}},_svOperacionesSesionEpoch:1,SVPurchaseActionPolicy:Policy,SVPurchaseOrderReceiptSession:Session,sessionStorage:{getItem:k=>entries.get(k)??null,setItem:(k,v)=>entries.set(k,v),removeItem:k=>entries.delete(k)},notify:v=>notes.push(v)};let closes=0;const c={window:r,state,structuredClone,document:{querySelector:()=>null},closeOrderDetail:()=>closes++,commercialRun:()=>assert.fail('No server fallback'),applyCommercialPending:()=>{}};vm.createContext(c);for(const name of ['purchaseActionAllowed','purchaseActionError','requirePurchaseAction','captureReadContext','sameReadContext','commercialBusy'])vm.runInContext(fn(name),c);const a=source.indexOf('  var receiptSession=null,'),z=source.indexOf('  function syncManualInputsV2()',a);assert(a>=0&&z>a);vm.runInContext(source.slice(a,z),c);const movements=[{index:0,item:structuredClone(order.items[0]),qty:1,costoUnitarioReal:7,proveedorKey:'provider',proveedor:'Proveedor'}];return {f,c,r,state,order,entries,notes,movements,closes:()=>closes,install:()=>c.installReceiptSession(f.options),send:()=>c.finishReceipt(order,movements)};}
test('UI usa Session real con corte y CAS; recibe una vez y mantiene saldos/espejos',async()=>{const t=await fixture();t.install();const result=await t.send();assert.equal(result.status,'committed');assert.equal(t.f.attempts,1);assert.equal(t.f.writes,1);assert.equal(t.f.tree.sisventas.inventario_operativo.product.general,11);assert.equal(t.f.tree.sisventas.compras_resumen.inventario_operativo.product.general,11);assert.equal(t.closes(),1);assert.equal(t.entries.size,0);});
test('acuse perdido recupera Session recreada sin reenviar ni fallback',async()=>{const t=await fixture();t.install();t.f.mode('lost');await assert.rejects(t.send(),{code:'SV_OC_RECEIPT_UNCONFIRMED'});assert.equal(t.entries.size,1);assert.equal(t.closes(),0);t.install();const result=await t.c.verifyOrderReceipt();assert.equal(result.status,'committed');assert.equal(result.operationId,'fixture-receipt-1');assert.equal(t.f.attempts,1);assert.equal(t.f.writes,1);assert.equal(t.entries.size,0);assert.equal(t.closes(),1);});
test('resultado desconocido conserva intento y segundo click sólo resuelve',async()=>{const t=await fixture();t.install();t.f.mode('not-sent');await assert.rejects(t.send(),{code:'SV_OC_RECEIPT_UNCONFIRMED'});assert.equal(t.f.attempts,1);await assert.rejects(t.send(),{code:'SV_OC_RECEIPT_UNCONFIRMED'});assert.equal(t.f.attempts,1);assert.equal(t.f.writes,0);assert.equal(t.entries.size,1);});
test('sin puerto condicional/corte o permiso vigente no envía',async()=>{const t=await fixture();await assert.rejects(t.send(),{code:'SV_OC_RECEIPT_NOT_READY'});assert.throws(()=>t.c.installReceiptSession({...t.f.options,compareAndUpdate:null}));t.install();t.f.tree.sisventas.config.stockFlow.ready=false;await assert.rejects(t.send());assert.equal(t.f.attempts,0);const u=await fixture();u.install();u.r.PERMISOS_ROLES.admin.acciones={ordenes:{registrarRecepcion:false}};await assert.rejects(u.send(),{code:'SV_PURCHASE_DENIED'});assert.equal(u.f.attempts,0);});
test('conflicto condicional no produce recepción ni mensaje de éxito',async()=>{const t=await fixture();t.install();t.f.between(()=>t.f.tree.sisventas.inventario_operativo.product.general++);await assert.rejects(t.send());assert.equal(t.f.attempts,1);assert.equal(t.f.writes,0);assert.equal(t.closes(),0);assert.equal(t.notes.length,0);});
test('base retirada y doble gesto durante prepare no despachan dos envíos',async()=>{const t=await fixture();t.install();t.r.fbDB={...t.r.fbDB};await assert.rejects(t.send(),{code:'SV_OC_RECEIPT_NOT_READY'});assert.equal(t.f.attempts,0);const u=await fixture();u.install();const first=u.send();await assert.rejects(u.send(),/Ya se está guardando/);await first;assert.equal(u.f.attempts,1);});

test('cambio de actor durante lectura no confirma ni envía recepción',async()=>{const t=await fixture(),read=t.f.options.readFresh;t.c.installReceiptSession({...t.f.options,readFresh:async p=>{const value=await read(p);if(p==='sisventas/ordenes/'+t.f.orderKey)t.r.currentUserUid='other';return value;}});await assert.rejects(t.send(),{code:'SV_OC_RECEIPT_SESSION'});assert.equal(t.f.attempts,0);assert.equal(t.f.writes,0);assert.equal(t.closes(),0);});

test('operator confirm handles a denied conditional write without losing input or resending on Verify',async()=>{
 const t=await fixture(),before=structuredClone(t.f.tree),orderBefore=structuredClone(t.order);
 const provider={value:'provider',selectedIndex:0,options:[{dataset:{name:'Proveedor'}}]};
 const inputs={'.oc-receive-now':{value:'1'},'.oc-real-cost':{value:'7'},'.oc-item-provider':provider};
 const row={dataset:{orderIndex:'0'},querySelector:s=>inputs[s]};
 t.c.document.querySelectorAll=s=>s==='#oc-order-modal-body tr[data-order-index]'?[row]:[];
 vm.runInContext(fn('registerReceipt'),t.c);
 t.f.between(()=>{throw Object.assign(Error('PERMISSION_DENIED'),{code:'PERMISSION_DENIED'});});
 t.install();
 const notice=new Promise(resolve=>{t.r.notify=message=>{t.notes.push(message);resolve(message);};});
 t.c.registerReceipt();
 const timeout=AbortSignal.timeout(1500);
 const message=await Promise.race([notice,new Promise((_,reject)=>timeout.addEventListener('abort',()=>reject(Error('Missing denial notice')),{once:true}))]);
 assert.match(message,/rechaz|permiso/i);
 assert.equal(t.f.attempts,1);assert.equal(t.f.writes,0);
 assert.equal(t.entries.size,0);assert.equal(t.closes(),0);
 assert.equal(t.state.activeOrder,t.order);assert.deepEqual(t.order,orderBefore);
 assert.equal(inputs['.oc-receive-now'].value,'1');assert.equal(inputs['.oc-real-cost'].value,'7');assert.equal(provider.value,'provider');
 assert.deepEqual(t.f.tree,before);
 const recovery=await t.c.verifyOrderReceipt();
 assert.equal(recovery.status,'none');assert.equal(t.f.attempts,1);assert.equal(t.f.writes,0);
 assert.equal(t.closes(),0);assert.deepEqual(t.f.tree,before);
 assert.match(t.notes.at(-1),/No hay una recepción pendiente/);
 assert.ok(t.notes.every(message=>!/recepción (?:registrada|confirmada)|stock.*actualizados/i.test(message)));
});
