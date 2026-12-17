'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {get,set,fixture}=require('./helpers/purchase-order-receipt-persistence.fixture.cjs');
const {capture}=require('./helpers/v4-oc-plan-measure.fixture.cjs');
const {wire}=require('./helpers/v4-oc-lease-local.cjs');
const Adapter=require('../js/core/purchase-order-receipt-adapter.v1'),Projection=require('../js/core/purchase-order-sale-projection.v1'),Joint=require('../js/core/v4/receipt-joint');
const {createLocalTrial}=require('../cotizador/oc-standalone-lease-v4');
const OT=require('../js/core/stock-clean-ot-adapter.v1'),Client=require('../js/core/v4/ot-joint-session'),Service=require('../cotizador/ot-joint-commit-v4');
const G=require('../cotizador/sale-delete-target-index'),F=require('../cotizador/sale-financial-dependencies-model'),Op=require('../cotizador/operational-read-model'),List=require('../cotizador/record-list-model');
const sku='sisventas/inventario_operativo/product',mirror='sisventas/compras_resumen/inventario_operativo/product',ot='sisventas/ordenes_trabajo/ot',order='sisventas/ordenes/order';
const graph=t=>G.prepare(Object.fromEntries(G.roots.map(p=>[p,get(t,p)])),{generation:t.sv_sale_delete_relations.v1.coverage.generation});
const Origin=require('../cotizador/purchase-receipt-identity-v4');
const Receipt=require('../cotizador/purchase-receipt-joint-v4');
const id='fixture-receipt-1',slot=Origin.path(id);
const Report=require('../js/core/commercial-report-read.v1');
async function report(t){
 const range={from:'2026-12-01',to:'2026-12-31'};
 const root={currentUserUid:'actor',fbAuth:{currentUser:{uid:'actor'}},currentRole:'admin',fbDB:{},document:{hidden:false},
  permisoModulo:p=>p==='rentabilidad',svPuedeLeerDominio:d=>d==='ventas',fbRef:(_,p)=>p,
  fbQuery:(p,_,start,end,n)=>({p,start,end,n}),fbOrderByKey:()=>null,fbStartAt:x=>x,fbEndAt:x=>x,fbLimitToFirst:x=>x,
  fbGet:async q=>({val:()=>typeof q==='string'?get(t,q):Object.fromEntries(Object.entries(get(t,q.p)||{})
   .filter(([k])=>k>=q.start&&k<=q.end).sort().slice(0,q.n))})};
 const result=await Report.create(root).load({page:'rentabilidad',...range,payments:range});
 a.equal(result.sales.length,1);a.equal(result.payments.length,1);
 const sale=result.sales[0];
 a.equal(sale.total,100);a.equal(sale.comisionTotal,8);
 a.equal(result.payments[0].monto,100);a.equal(sale._svReportPaidCents,10000);
 a.equal(sale.costoTotal,get(t,'sisventas/ventas/sale').costoTotal);
 return sale.total-sale.costoTotal;
}
async function setup(mode='normal',closing=false){
 let t=wire((await capture('linked')).before),stamp=Date.UTC(2026,11,13);
 if(closing)await addControl(t);
 const now=()=>stamp,readFresh=async p=>get(t,p);
 const actor={uid:'actor',name:'Admin',role:'administrativo',permissionRevision:4,accessVersion:8};
 const role=t.sv_permisos.administrativo;
 role.indiceModulos.ordentrabajo=true;role.acciones.ot={entregarMateriales:true,rendirMateriales:true};
 set(t,'sisventas/productos/product',{service:false,unidad:'Unidad'});
 set(t,ot,{id:'OT-1',estado:'en_curso',...(closing?{ventaId:get(t,'sisventas/ventas/sale').id,checks:Object.fromEntries(Object.entries(Lifecycle.CHECK_COUNTS).map(([k,n])=>[k,Array(n).fill(true)]))}:{}),stockFlowRevision:2,materiales:[{productoKey:'product',vendida:2,entregada:0,instalada:0}],firma:'original',ventaFbKey:'sale'});
 set(t,'sisventas/listados_resumen/ordenes_trabajo/ot',List.summary('ordenes_trabajo',get(t,ot)));
 for(const [p,v]of Object.entries((await graph(t)).patch))set(t,p,v);
 const databaseURL='http://127.0.0.1:9000/?ns=demo-ocot',events=[];
 const apply=(kind,patch)=>{
  const next=structuredClone(t);
  for(const [p,v]of Object.entries(patch))set(next,p,wire(v));
  events.push([kind,get(t,sku).stockFlowRevision,get(next,sku).stockFlowRevision]);
  t=next;
 };
 const server=createLocalTrial({databaseURL,Adapter,Projection,Joint,now,allowAnnul:true,
  businessAuth:{verifyIdToken:async()=>({uid:'actor',svAccessVersion:8})},accessToken:async()=>'synthetic',
  fetchImpl:async(u,o)=>{
   const p=decodeURIComponent(u.pathname.slice(1,-5));
   if(o.method==='GET')return Response.json(get(t,p));
   if(o.method==='PUT')set(t,p,JSON.parse(o.body));
   else if(o.method==='DELETE')delete t.sv_labor_guard;
   else throw Error('Unexpected fallback');
   return new Response(null,{status:204});
  },
  conditionalTrial:d=>{
   const snap=new Map(d.paths.map(p=>[p,get(t,p)]));
   if(events.length===2){
    a.deepEqual([snap.get(sku).stockFlowRevision,snap.get(mirror).stockFlowRevision],[3,3]);
    const refs=d.paths.filter(p=>p.startsWith(G.ROOT+'/refs/'));
    a.equal(refs.length,1);
    a.equal(snap.get(refs[0]),true);
    for(const p of [sku,mirror,...refs]){
     const stale=new Map(snap);
     stale.set(p,p===refs[0]?null:{...snap.get(p),stockFlowRevision:2});
     a.equal(d.apply(stale,now()),null,p);
    }
   }
   a.ok(snap.has(slot));
   if(events.length===0)a.equal(snap.get(slot),null);
   else a.deepEqual(snap.get(slot),get(t,slot));
   const changed=new Map(snap);
   changed.set(slot,{...snap.get(slot),orderKey:'other'});
   a.equal(d.apply(changed,now()),null);
   const patch=d.apply(snap,now());
   a.ok(patch);
   for(const p of [sku,mirror,G.ROOT+'/coverage',G.recordPath(order)]){
    a.ok(snap.has(p));
    const stale=new Map(snap);stale.set(p,{...snap.get(p),changed:true});
    a.equal(d.apply(stale,now()),null);
   }
   if(mode==='stale'&&events.length===2){
    const drift={...get(t,sku),stockFlowRevision:4};
    set(t,sku,drift);set(t,mirror,Op.summary('inventario_operativo',drift));
    a.equal(d.apply(new Map(d.paths.map(p=>[p,get(t,p)])),now()),null);
    throw Error('Conditional conflict');
   }
   apply(events.length?'annul':'receipt',patch);
   if(mode==='lost'&&events.length===3)throw Error('ACK lost');
  }});
 // Independent business composition. The lease tests below still use the full service.
 const local={Adapter,Projection,Joint,readFresh,now,
  authenticatedActor:async()=>({uid:'actor',claims:{uid:'actor',svAccessVersion:8}}),
  atomicCommit:async plan=>{
   for(const [p,v] of Object.entries(plan.preconditions))a.deepEqual(get(t,p),v,p);
   a.ok(Object.hasOwn(plan.preconditions,slot)&&Object.hasOwn(plan.patch,slot));
   apply(events.length?'annul':'receipt',plan.patch);
   return {committed:true,operationId:plan.operationId};
  }};
 const send=(action,intent)=>server({method:'POST',headers:{authorization:'Bearer synthetic'}},'/v4/purchase/receipt/'+action,{databaseURL,cutId:'fixture-cut',intent});
 const f=await fixture(),src=await require('./purchase-order-sale-projection.test.cjs').fixture();
 let status;
 const port=Joint.client(async intent=>{
  if(mode==='business')return Receipt.create(local)(intent);
  const r=await send('confirm',intent);status=r.status;
  if(mode==='occupied')return r.body;
  a.equal(r.status,200);return {committed:true,operationId:r.body.operationId};
 }).create({current:()=>true,actor:f.options.capture(),cutId:'fixture-cut'});
 const client=Adapter.create({...f.options,...port,now,readFresh,projectSale:Projection.create()});
 const handle=await client.prepare({orderKey:src.orderKey,expectedRevision:src.order._svReadRevision||0,lines:src.lines.map(l=>({...l,expectedItem:t.sisventas.ordenes.order.items[l.index]}))});
 if(mode==='occupied'){
  set(t,slot,{orderKey:'other'});
  const before=structuredClone(t);
  a.equal(await report(before),86);
  await a.rejects(client.commit(handle));
  a.equal(status,409);a.deepEqual(t,before);a.equal(events.length,0);
  return {tree:t};
 }
 const receipt=await client.commit(handle);
 const intent={operationId:'annul_1',orderKey:'order',expectedHash:F.sourceDigest(get(t,order)),declaration:{kind:'supplier-return',reason:'Salida física al proveedor del saldo disponible',receiptIds:[receipt.operationId],quantities:[{index:0,quantity:1}],custody:'none-affected',priorEffect:'not-reversed'}};
 const isService=(_,p)=>p.service;
 const confirm=Service.create({Adapter:OT,readFresh,isService,now,authenticatedActor:async()=>actor,
  authorize:async({original})=>({allowed:original.id==='OT-1',closed:false}),atomicCommit:async plan=>{
   for(const [p,v] of Object.entries(plan.preconditions))a.deepEqual(get(t,p),v,p);
   apply(plan.operationId==='rendicion_1'?'custody':'delivery',plan.patch);return {committed:true,operationId:plan.operationId};
  }});
 let operationId="delivery_1";
 const api=OT.create({joint:Client.create(confirm),readFresh,isService,update:a.fail,current:x=>x===actor,capture:()=>actor,operationId:()=>operationId,now});
 return {events,get tree(){return t;},async deliver(quantity=1){
  stamp+=100;
  return api.save(await api.prepare({kind:'delivery',otKey:'ot',expectedRevision:2}),[{rowKey:'0',productKey:'product',quantity}]);
 },async recordInstallation(changes){
  operationId="rendicion_1";
  stamp+=100;
  const session=Bridge.create({adapter:api,readConfirmed:async key=>readFresh('sisventas/ordenes_trabajo/'+key)});
  const current={...get(t,ot),fbKey:'ot'},prepared=await session.prepare(current,{kind:'custody'});
  a.equal(prepared.atomicStock,true);
  return session.save(current,{...current,...changes},{kind:'custody',prepared});
 },annul(){stamp+=100;return mode==='business'?Receipt.cancellation(local)(intent):send('annul',intent);}};
}
async function verify(t,qty,rev,commercial){
 const stock=get(t,sku);
 a.equal(stock._svReadRevision,rev+3);
 a.equal(stock._svReadOperation,({2:'fixture-receipt-1',3:'delivery_1',4:'annul_1'})[rev]);
 a.deepEqual([stock.general,stock.stockFlowRevision,stock.enCompra],[qty,rev,commercial]);
 a.deepEqual(wire(get(t,mirror)),wire(Op.summary('inventario_operativo',stock)));
 a.deepEqual(wire(get(t,'sisventas/compras_resumen/ordenes/order')),wire(Op.summary('ordenes',get(t,order))));
 a.deepEqual(wire(get(t,'sisventas/listados_resumen/ordenes_trabajo/ot')),wire(List.summary('ordenes_trabajo',get(t,ot))));
 for(const p of [order,ot,'sisventas/ventas/sale']){
  G.validateRecord(p,get(t,p),get(t,G.recordPath(p)));
  for(const token of G.image(p,get(t,p)).tokens||[])
   a.equal(get(t,G.ROOT+'/refs/'+token+'/'+F.digest(p)),true);
 }
 a.equal(get(t,G.ROOT+'/coverage').sourceAccumulator,(await graph(t)).coverage.sourceAccumulator);
}
for(const mode of ['normal','lost','business'])test('shared stock: receipt, OT and supplier return '+mode,async()=>{
 const f=await setup(mode);
 await verify(f.tree,11,2,1);
 const sale=structuredClone(f.tree.sisventas.ventas),payments=structuredClone(f.tree.sisventas.pagos);
 const history=structuredClone(get(f.tree,order).recepciones);
 const origin=get(f.tree,slot);
 a.equal(origin.actorUid,'actor');
 a.equal(Origin.verify({orderKey:'order',order:get(f.tree,order),operationId:id,record:origin}),true);
 await f.deliver();
 await verify(f.tree,10,3,1);
 a.deepEqual(get(f.tree,slot),origin);
 const custody=get(f.tree,ot);
 a.equal(custody.materiales[0].entregada,1);
 a.equal(Object.keys(custody.remitosEntrega).length,1);
 a.equal(custody.firma,'original');
 const result=await f.annul();
 a.equal(result.status,mode==='business'?'committed':200);
 await verify(f.tree,9,4,0);
 a.deepEqual(get(f.tree,slot),{...origin,reversedBy:'annul_1'});
 a.deepEqual(f.events,[['receipt',1,2],['delivery',2,3],['annul',3,4]]);
 a.deepEqual(get(f.tree,ot),custody);
 a.deepEqual(get(f.tree,order).recepciones,history);
 a.deepEqual(f.tree.sisventas.ventas,sale);
 a.deepEqual(f.tree.sisventas.pagos,payments);
 const after=structuredClone(f.tree);
 const replay=await f.annul();
 a.equal((mode==='business'?replay:replay.body).status,'replay');
 a.deepEqual(f.tree,after);
 a.equal(f.events.length,3);
});
test('missing order edge blocks before submit',async()=>{
 const f=await setup();await f.deliver();
 const path=G.ROOT+'/refs/'+G.image(order,get(f.tree,order)).tokens[0]+'/'+F.digest(order);
 set(f.tree,path,null);
 const before=structuredClone(f.tree);
 a.equal(await report(before),84);
 a.equal((await f.annul()).status,409);a.deepEqual(f.tree,before);a.equal(f.events.length,2);
 a.equal(await report(f.tree),84);
});
test('new revision at apply preserves concurrent state and OT',async()=>{
 const f=await setup('stale');await f.deliver();
 const before=structuredClone(f.tree);
 a.equal(await report(before),84);
 a.equal((await f.annul()).status,503);
 const stock={...get(before,sku),stockFlowRevision:4};
 set(before,sku,stock);set(before,mirror,Op.summary('inventario_operativo',stock));
 a.deepEqual(f.tree,before);a.equal(f.events.length,2);
 a.equal(await report(f.tree),84);
});
test('business: origin attributed to another order preserves delivery and stock',async()=>{
 const f=await setup('business');
 await f.deliver();
 set(f.tree,slot,{...get(f.tree,slot),orderKey:'other'});
 const before=structuredClone(f.tree);
 a.equal(await report(before),84);
 await a.rejects(f.annul(),{code:'SV_PURCHASE_ANNUL_REVIEW'});
 a.deepEqual(f.tree,before);a.equal(f.events.length,2);
 a.equal(await report(f.tree),84);
 await verify(f.tree,10,3,1);
});
test('rejected receipt preserves previous gross margin',async()=>{
 const f=await setup('occupied');
 a.equal(await report(f.tree),86);
});

const Bridge=require('../js/core/stock-clean-ot-lifecycle-bridge.v1');
const Lifecycle=require('../cotizador/ot-lifecycle-model');
test('Fase 8: recepción parcial, entrega, rendición y cierre de venta cobrada',async t=>{
 const f=await setup('business',true);
 await verify(f.tree,11,2,1);
 const sale=get(f.tree,'sisventas/ventas/sale'),payments=get(f.tree,'sisventas/pagos');
 a.deepEqual([sale.total,sale.costoTotal,sale.comisionTotal,payments.pay.monto],[100,16,8,100]);
 await f.deliver(2);
 await verify(f.tree,9,3,1);
 const plan=(original,kind,changes)=>Lifecycle.plan({kind,before:original,sale:get(f.tree,'sisventas/ventas/sale'),
  others:{ot:original},products:f.tree.sisventas.productos,changes,
  actor:{uid:'actor',name:'Admin',otKey:'ot'},at:'2026-12-13T12:00:00Z'});
 const close=(original=get(f.tree,ot))=>plan(original,'close',{conformidadCliente:'conforme'});
 const before=structuredClone(f.tree);
 a.throws(close,/rendición/);a.deepEqual(f.tree,before);
 const materials=structuredClone(get(f.tree,ot).materiales);
 Object.assign(materials[0],{instalada:2,enTecnico:0,custodiaClasificada:true,estadoCustodia:'instalado'});
 const changes={materiales:materials,custodiaIniciada:true,custodiaRendida:true};
 const reference=plan(get(f.tree,ot),'custody',structuredClone(changes));
 a.equal(close(reference.ot).saleStatus.estadoInst,'instalado');
 const saved=await f.recordInstallation(changes);
 a.equal(saved.confirmed,true);
 a.equal(saved.ot.stockTransition.operationId,'rendicion_1');
 await verify(f.tree,9,3,1);
 a.deepEqual(get(f.tree,sku),get(before,sku));
 a.deepEqual(get(f.tree,ot).remitosEntrega,get(before,ot).remitosEntrega);
 a.equal(get(f.tree,ot).materiales[0].instalada,2);
 a.deepEqual(get(f.tree,'sisventas/ventas/sale'),sale);
 a.deepEqual(get(f.tree,'sisventas/pagos'),payments);
 t.diagnostic(JSON.stringify({instalada:saved.ot.materiales[0].instalada,rendida:saved.ot.custodiaRendida,clasificada:saved.ot.materiales[0].custodiaClasificada,events:f.events}));
 a.deepEqual(f.events.map(([kind])=>kind),["receipt","delivery","custody"]);
 const result=close();
 a.equal(saved.ot.custodiaRendida,true);
 a.equal(saved.ot.materiales[0].custodiaClasificada,true);
 a.equal(result.saleStatus.estadoInst,'instalado');
 a.equal(result.ot.progreso,100);
 await checkClean(f.tree,result,t);
 a.deepEqual(Object.keys(result.saleChanges).sort(),['audit','estadoInst']);
});

const Accounts=require('../cotizador/client-account-projections');
const control={id:'V-OTHER',cliente:'Cliente de control',fecha:'2026-12-12',total:71,subtotal:71,estadoPago:'pago_parcial',responsableUid:'actor',pagos:[{monto:11}]};
const payment={id:'P-OTHER',ventaFbKey:'other',monto:11,medio:'transferencia',fecha:control.fecha};
async function rebuild(tree){
 const {ventas:sales,pagos:payments}=tree.sisventas;
 const built=await Accounts.prepare({sales,payments,customers:{clients:{},index:{},structures:{}},budgets:{},owner:()=> 'actor',generation:'fixture-generation-1'});
 const next={};
 for(const [path,value] of Object.entries(built.patch))set(next,path,value);
 return wire(next.sv_client_accounts);
}
async function addControl(tree){
 set(tree,'sisventas/ventas/other',structuredClone(control));
 set(tree,'sisventas/pagos/other',structuredClone(payment));
 tree.sv_client_accounts=await rebuild(tree);
 const {ventas:sales,pagos:payments}=tree.sisventas;
 const pages=await require('../cotizador/commercial-pages-projections').prepare({sales,payments,owner:()=> 'actor',generation:'fixture-generation-1',nativeCollections:true});
 const index=require('../cotizador/payment-membership-index').buildIndex(payments,{generation:'fixture-payment-index',ready:true});
 for(const built of [pages,index])for(const [p,v] of Object.entries(built.patch))set(tree,p,wire(v));
}
async function checkClean(tree,result,t){
 const data=tree.sisventas,source=data.ventas.sale;
 const key='legacy:'+source.cliente;
 const balances=accounts=>Object.fromEntries(Object.values(accounts.v1.records.all).map(r=>[
  r.identity.accountKey,[r.totalCents,r.paidCents,r.balanceCents,r.salesRecords,r.paymentRecords]
 ]));
 const other={'legacy:Cliente de control':[7100,1100,6000,1,1]};
 const expected={...other,[key]:[10000,10000,0,1,1]};
 a.deepEqual(balances(tree.sv_client_accounts),expected);
 const closed={...source,...result.saleChanges};
 a.equal(closed.estadoInst,'instalado');
 a.equal(result.ot.ventaFbKey,'sale');
 a.equal(result.ot.ventaId,closed.id);
 a.equal(data.pagos.pay.ventaFbKey,'sale');
 a.equal(data.ordenes.order.ventaFbKey,'sale');
 a.deepEqual(data.ventas.other,control);a.deepEqual(data.pagos.other,payment);
 // Project the close in memory only. No claim of a committed close.
 const projected=await rebuild({sisventas:{ventas:{...data.ventas,sale:closed},pagos:data.pagos}});
 a.deepEqual(balances(projected),expected);
 a.equal(projected.v1.totals.all.balanceCents,6000);
 // Disposable fixture only. Never send a deletion or inverse patch to a store.
 const isolated=tree;
 isolated.sisventas.ventas.sale=closed;
 isolated.sisventas.ordenes_trabajo.ot=result.ot;
 const originals=isolated.sisventas;
 for(const [bucket,keys] of Object.entries({
  ventas:['sale'],pagos:['pay'],ordenes:['order'],ordenes_trabajo:['ot'],
  productos:['product'],inventario_operativo:['product']
 })){
  for(const k of keys){a.ok(Object.hasOwn(originals[bucket],k));delete originals[bucket][k];}
  if(!Object.keys(originals[bucket]).length)delete originals[bucket];
 }
 const retained={ventas:{other:control},pagos:{other:payment}};
 a.deepEqual(Object.keys(originals.compras_resumen).sort(),['inventario_operativo','ordenes']);
 a.deepEqual(Object.keys(originals.listados_resumen.ordenes_trabajo),['ot']);
 for(const [domain,id] of [['inventario_operativo','product'],['ordenes','order']])
  a.deepEqual(Object.keys(originals.compras_resumen[domain]),[id]);
 const scratch=['config','compras_resumen','listados_resumen'];
 for(const k of scratch)delete originals[k];
 a.deepEqual(originals,retained);
 const remaining=await rebuild(isolated);
 a.deepEqual(balances(remaining),other);
 a.equal(remaining.v1.totals.all.balanceCents,6000);
 a.deepEqual(remaining,await rebuild({sisventas:structuredClone(retained)}));
 // These namespaces exist only inside this disposable test object.
 for(const k of ['sv_sale_delete_relations','sv_commercial_pages','sv_labor_indexes',
  'sv_commercial_pages_config','sv_client_accounts_config','sv_purchase_exterior_source_shapes',
  'sv_chat_roles','sv_permisos','sv_access_resets','sv_purchase_receipt_origins']){
  a.ok(Object.hasOwn(isolated,k),k);delete isolated[k];
 }
 isolated.sv_client_accounts=remaining;
 a.deepEqual(isolated,{sisventas:retained,sv_client_accounts:remaining});
 t.diagnostic(JSON.stringify({cliente:key,saldo:0,saldoControl:6000,moneda:'centavos',retained:Object.keys(originals)}));
}
