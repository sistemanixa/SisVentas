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
for(const interrupt of [false,true])test('explicit approved UI with lost ACK, interrupted='+interrupt,async()=>{
 const Clean=require('./purchase-receipt-clean-commercial.test.cjs');
 const seed=await Clean.fixture(false);
 const Commercial=require('../js/core/purchase-commercial');
 const Project=require('../cotizador/purchase-commercial-projections');
 const t=await fixture(),tree=seed.tree;
 Object.assign(t.order,structuredClone(tree.sisventas.ordenes.order),{fbKey:'order'});
 t.movements[0].item=structuredClone(t.order.items[0]);
 t.r.fbAuth.currentUser.getIdTokenResult=async()=>({claims:{}});
 let ids=0, commits=0, requests=0, resolution=0, operationId, releaseBusiness;
 t.r.crypto={randomUUID:()=> 'fixture_receipt_'+(++ids)};
 const callbacks=new Map(),sessionEnds=new Set();
 t.r.document={addEventListener:(name,fn)=>{if(name==='sisventas:session-ended')sessionEnds.add(fn);},removeEventListener:(_name,fn)=>sessionEnds.delete(fn)};
 const write=(p,v)=>Clean.put(tree,p,v);
 const read=async p=>seed.read(p);
 const emit=async()=>{for(const [p,fns]of callbacks)for(const fn of [...fns])fn({val:()=>p.split('/').reduce((x,k)=>x?.[k],tree)??null});};
 write('sisventas/proveedores/provider',{nombre:'Proveedor',activo:true});
 write('sv_purchase_protocol/config',{schema:1,ready:true,approvalSchema:2});
 const commercial=Commercial.create(t.r);t.r.SVPurchaseCommercial=commercial;
 commercial.install({ref:(_db,p='')=>p,get:async p=>({val:()=>structuredClone(p.split('/').reduce((x,k)=>x?.[k],tree)??null)}),
  onValue:(p,f)=>{const set=callbacks.get(p)||new Set();set.add(f);callbacks.set(p,set);queueMicrotask(emit);return()=>set.delete(f);},
  update:async(_ref,patch)=>{
   const entry=Object.entries(patch).find(([p])=>p.startsWith('sv_purchase_requests/'));
   if(entry){
    const [p,body]=entry;write(p,body);
    if(body.kind==='resolve'){
     resolution++;assert.equal(body.input.targetOperationId,operationId);
     write('sv_purchase_approvals/'+body.operationId,{schema:1,role:body.role,permissionRevision:body.permissionRevision,accessVersion:body.accessVersion,status:'resolved',operationId:body.operationId,actorUid:'actor',targetOperationId:operationId,committed:true});await emit();return;
    }
    requests++;operationId=body.operationId;
    const planned=await require('../cotizador/purchase-business-planner').plan({request:body,read,actor:'actor',stamp:200});
    const r=await require('../cotizador/purchase-approval-materializer').prepare({operationId,actorUid:'actor',authority:{role:'admin',permissionRevision:1,accessVersion:null},...planned,read,stamp:200,approvalSchema:2});
    write('sv_purchase_approvals/'+operationId,r.approval);write('sv_purchase_approval_sources/'+operationId,r.privateSource);
   }else{
    commits++;for(const [p,v]of Object.entries(patch))write(p,v?.['.sv']==='timestamp'?200:v);
    releaseBusiness();throw Error('simulated lost business ACK');
   }
   await emit();
  }});
 const applied=new Promise(r=>releaseBusiness=r);
 t.c.installApprovedReceiptSession();
 const confirming=t.send();
 await Promise.race([applied,confirming.then(()=>assert.fail('premature success'))]);
 assert.equal(tree.sisventas.inventario_operativo.product.general,11);
 assert.equal(await read('sv_commercial_pages_config/ready'),false);
 assert.equal(await read('sv_client_accounts_config/ready'),false);
 assert.equal(t.closes(),0);
 assert.equal(commits,1);
 if(interrupt){for(const fn of [...sessionEnds])fn();await assert.rejects(confirming,{code:'SV_PURCHASE_SESSION'});assert.equal(t.closes(),0);assert.equal(t.entries.size,1);}
 const projection=await Project.prepare({operationId,read});
 for(const [p,v]of Object.entries(projection.patch))write(p,v);
 await emit();
 assert.equal((await (interrupt?t.c.verifyOrderReceipt():confirming)).status,'committed');
 assert.equal(await read('sv_commercial_pages_config/ready'),true);
 assert.equal(await read('sv_client_accounts_config/ready'),true);
 assert.equal(requests,1);assert.equal(commits,1);assert.equal(resolution,interrupt?1:0);assert.equal(t.entries.size,0);
 assert.equal(t.closes(),1);
});
test('operator denial preserves the receipt draft and Verify resolves without a second business update',async()=>{
 const Clean=require('./purchase-receipt-clean-commercial.test.cjs');
 const seed=await Clean.fixture(false),tree=seed.tree,t=await fixture();
 const Commercial=require('../js/core/purchase-commercial');
 Object.assign(t.order,structuredClone(tree.sisventas.ordenes.order),{fbKey:'order'});
 const before=structuredClone(t.order),rawBefore=structuredClone(tree.sisventas);
 const provider={value:'provider',selectedIndex:0,options:[{dataset:{name:'Proveedor'}}]};
 const fields={'.oc-receive-now':{value:'1'},'.oc-real-cost':{value:'7'},'.oc-item-provider':provider};
 t.c.document.querySelectorAll=()=>[{dataset:{orderIndex:'0'},querySelector:key=>fields[key]}];
 vm.runInContext(fn('registerReceipt'),t.c);
 t.r.fbAuth.currentUser.getIdTokenResult=async()=>({claims:{}});
 let id=0,requests=0,business=0,verifies=0,operationId,readsReceipt=0;
 t.r.crypto={randomUUID:()=> 'fixture_denial_'+(++id)};
 const read=p=>structuredClone(p.split('/').reduce((x,k)=>x?.[k],tree)??null);
 const write=(p,v)=>Clean.put(tree,p,v);
 write('sv_purchase_protocol/config',{schema:1,ready:true,approvalSchema:2});
 write('sisventas/proveedores/provider',{nombre:'Proveedor',activo:true});
 rawBefore.proveedores=structuredClone(tree.sisventas.proveedores);
 const commercial=Commercial.create(t.r);t.r.SVPurchaseCommercial=commercial;
 commercial.install({ref:(_db,p='')=>p,get:async p=>({val:()=>read(p)}),
  onValue:(p,callback)=>{if(p.startsWith('sv_purchase_receipts/'))readsReceipt++;queueMicrotask(()=>callback({val:()=>read(p)}));return()=>{};},
  update:async(_ref,patch)=>{
   const entry=Object.entries(patch).find(([p])=>p.startsWith('sv_purchase_requests/'));
   if(!entry){business++;throw Object.assign(Error('fixture explicit denial'),{code:'PERMISSION_DENIED'});}
   const [p,body]=entry;write(p,body);
   if(body.kind==='resolve'){
    verifies++;assert.equal(body.input.targetOperationId,operationId);
    write('sv_purchase_approvals/'+body.operationId,{schema:1,role:body.role,permissionRevision:body.permissionRevision,accessVersion:body.accessVersion,status:'resolved',operationId:body.operationId,actorUid:'actor',targetOperationId:operationId,committed:false});
    write('sv_purchase_receipts/'+operationId,{schema:1,approvalId:operationId,operationId,actorUid:'actor',committed:false,rejected:true});
   }else{
    requests++;operationId=body.operationId;
    const planned=await require('../cotizador/purchase-business-planner').plan({request:body,read,actor:'actor',stamp:200});
    const r=await require('../cotizador/purchase-approval-materializer').prepare({operationId,actorUid:'actor',authority:{role:'admin',permissionRevision:1,accessVersion:null},...planned,read,stamp:200,approvalSchema:2});
    write('sv_purchase_approvals/'+operationId,r.approval);
   }
  }});
 t.c.installApprovedReceiptSession();
 const notice=new Promise(resolve=>{t.r.notify=message=>{t.notes.push(message);resolve(message);};});
 let timer;
 try{
  t.c.registerReceipt();
  const message=await Promise.race([notice,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Denial waited for receipt')),1500);})]);
  assert.match(message,/Verificar guardado/);
 }finally{clearTimeout(timer);}
 assert.equal(readsReceipt,0,'explicit denial does not wait on the receipt listener');
 assert.equal(t.closes(),0);
 assert.equal(t.state.activeOrder,t.order);
 assert.deepEqual(t.order,before);
 assert.equal(fields['.oc-receive-now'].value,'1');
 assert.equal(fields['.oc-real-cost'].value,'7');
 assert.equal(provider.value,'provider');
 assert.equal(commercial.canResolvePending(),true);
 assert.equal(t.entries.size,1);
 assert.deepEqual(tree.sisventas,rawBefore);
 const verified=await t.c.verifyOrderReceipt();
 assert.equal(verified.status,'rejected');
 assert.equal(t.entries.size,0);
 assert.equal(t.closes(),0);
 assert.deepEqual(tree.sisventas,rawBefore);
 assert.equal(requests,1);assert.equal(business,1);assert.equal(verifies,1);
 assert.match(t.notes.at(-1),/no se guardó/);
});
