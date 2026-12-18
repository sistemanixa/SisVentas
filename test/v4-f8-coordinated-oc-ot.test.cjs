'use strict';
// F8 local. Parte de una venta con un pago y una OT abierta. El único arranque de índices
// ocurre antes de preparar la compra. Los escenarios comparten el circuito, nunca datos.
// Ambas operaciones se confirman sobre las mismas filas SQLite. En este laboratorio
// la tabla local del cliente está separada de oc_data y oc_ack en el mismo archivo.
const {test}=require('node:test'),a=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createCoordinatedBackend}=require('./helpers/coordinated-backend.cjs');
const {coordinate}=require('./helpers/commercial-budget-port.cjs');
const {apply}=require('./helpers/labor-ui-flow.cjs');
const H=require('./helpers/f8-operator.cjs');
const storage=m=>({getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)});
const databaseURL='https://purchase-fixture.invalid/';
const {open}=require('./helpers/oc-integral-sqlite.cjs'),{local}=require('./helpers/oc-durable-client.cjs');
const F=require('../cotizador/sale-financial-dependencies-model');
const Graph=require('../cotizador/sale-delete-target-index');
const {get,Lists,Op}=require('./helpers/qa-ot-screen.cjs');
const cutId='fixture-cut',listOT='sisventas/listados_resumen/ordenes_trabajo/ot';
const databaseId=require('./helpers/oc-durable-client.cjs').base;
const identity={uid:'u',claims:{uid:'u'}},current=()=>true;
const Receipt=require('../js/core/purchase-order-receipt-adapter.v1');
const Joint=require('../js/core/v4/receipt-joint');
const Projection=require('../js/core/purchase-order-sale-projection.v1');
const otPath='sisventas/ordenes_trabajo/ot',sku='sisventas/inventario_operativo/p0';
const OTStore=require('./helpers/f8-coordinated-sqlite.cjs');
const fileFor=dir=>path.join(dir,'client.sqlite');
const OTService=require('../cotizador/ot-coordinated-delivery-local-v4');
const OTJoint=require('../js/core/v4/ot-joint-session');
const OTAdapter=require('../js/core/stock-clean-ot-adapter.v1');

async function purchase(t,quantity,paid){
 const row={cod:'P-0',productoFbKey:'p0',pid:'p0',desc:'Producto 0',qty:2,punit:100,sub:200,costoUnitarioCompra:20,costoTotalCompra:40,costoVersion:1,unidad:'Unidad'};
 const sale={cliente:'Cliente ficticio',id:'V-0001',total:242,subtotal:200,iva:42,conIva:true,totalPagado:paid,estadoPago:paid===242?'pago_total':'seniado',fecha:'2026-11-04',clienteFbKey:'c',responsableUid:'u',items:[row]};
 const payment={ventaFbKey:'s',ventaId:sale.id,monto:paid,medio:'Efectivo',fecha:sale.fecha,ts:Date.now()};
 const ot={id:'OT-1',estado:'en_curso',ventaFbKey:'s',stockFlowRevision:1,tecnico:'T',
  materiales:[{productoKey:'p0',vendida:2,entregada:0,instalada:0,punit:100,costoUnitarioCompra:20}]};

 const b=await createCoordinatedBackend({ordenes_trabajo:{ot},productos:{p0:{service:false,unidad:'Unidad',codigo:'P-0',nombre:'Producto 0'}},ventas:{s:sale},pagos:{p:payment}},{purchaseLabWithoutHistory:false});
 coordinate(b);H.seed(b);
 b.state.sv_permisos=require('../js/core/permission-index').build({admin:{bloqueados:[],permitidos:[]}});
 apply(b.state,{
  'sisventas/config/stockFlow':{schema:1,ready:true,cutId},
  [listOT]:Lists.summary('ordenes_trabajo',ot),
  'sisventas/listados_resumen/ordenes_trabajo/_svCoverage':{schema:1,ready:true,baselineCount:1,
   sourceHash:require('../cotizador/labor-guard').digest({ot})},
  'sv_labor_config/otLifecycleVersion':1,'sv_labor_config/otDeliveryVersion':1,
  'sv_chat_directorio/u':{nombre:'QA'},
  fixtureFence:{schema:1,verified:true,canonicalOT:true,inventory:true,rulesDigest:'f'.repeat(64)}
 });
 const {ventas,gastos,ctaemp}=b.state.sisventas;
 const initial=await F.prepare({ventas,gastos,ctaemp,comisiones_generacion:{},
  sv_commission_generation:{}},{generation:'demo-fin'});
 apply(b.state,initial.patch);
 const transport={};
 const {f,kinds,denied}=await H.connect(b,{exposeFunction(name,fn){transport[name]=fn;}},t);
 a.equal(H.needsCoordinator(f.get),true);
 b.state.sv_operational_read_config.generation='fixture-op';
 b.state.sv_record_list_config.generation='fixture-ot';
 const fbApp={options:{databaseURL}};
 const api=require('../js/core/purchase-commercial').create({fbApp,fbDB:{app:fbApp},fbAuth:{currentUser:{uid:'u',getIdTokenResult:async()=>({claims:{}})}},
  currentUserUid:'u',currentRole:'admin',currentUser:'Admin ficticio',PERMISOS_ROLES:b.state.sv_permisos,crypto,document:new EventTarget(),
  sessionStorage:storage(new Map()),SVPurchaseActionPolicy:require('../js/core/purchase-action-policy.v1')});
 api.install({...f.sdk,async update(ref,patch){
  a.equal(ref.path,'');const code=await transport.f8Update(patch);if(code)throw Object.assign(Error(code),{code});
 }});
 account(b.state,paid);
 const run=async(kind,input,path)=>{
  const previous=b.state.sv_sale_financial_dependencies.v1.coverage.revision;
  const old=F.sourceDigest(b.state.sisventas.ventas.s);
  await api.execute(kind,input,await api.capture(path));
  account(b.state,paid);
  a.equal(b.state.sv_sale_financial_dependencies.v1.coverage.revision,
   previous+Number(old!==F.sourceDigest(b.state.sisventas.ventas.s)),kind);
 };
 const listKey='venta_s',list='sisventas/listas_materiales/'+listKey;
 await run('prepare-sale',{saleKey:'s'},'sisventas/ventas/s');
 await run('save-materials',{listKey,decisions:[{index:0,include:true,existing:0,providerKey:'fixture',unitCost:20}]},list);
 await run('confirm',{listKey},list);
 const orderKey=f.get('sisventas/ventas/s/ordenesCompraIds/0');

 a.equal(H.needsCoordinator(f.get),true);
 a.deepEqual(kinds,['prepare-sale','save-materials','confirm']);
 a.deepEqual(denied,[]);
 a.deepEqual(f.errors,[]);
 a.equal(f.get('sv_purchase_commercial_active'),null);
 const before=F.normalizeRtdb(b.state);
 a.deepEqual(before.sisventas.pagos,{p:payment});
 const stock=get(before,sku);
 a.deepEqual([stock.general,stock.enCompra,stock.stockFlowRevision],[0,2,0]);
 const order=before.sisventas.ordenes[orderKey];
 const request={orderKey,expectedRevision:order._svReadRevision,lines:[{index:0,quantity,expectedItem:order.items[0],unitCost:22,providerKey:'fixture',provider:'Proveedor ficticio'}]};
 return {before,request};
}

function account(state,paid){
 const balance=[24200,paid*100,24200-paid*100];
 const salePath='sisventas/ventas/s',sale=state.sisventas.ventas.s;
 const image=F.image(salePath,sale);
 for(const root of [F.ROOT,Graph.FINANCIAL_ROOT]){
  const cover=F.validateCoverage(get(state,root+'/coverage'));
  a.equal(cover.unresolved,0);
  a.deepEqual(get(state,root+'/sales/s'),{generation:cover.generation,sourceHash:F.sourceDigest(sale)},root);
  a.deepEqual(get(state,root+'/records/'+F.digest(salePath)),image,root);
  for(const token of image.tokens){
   a.equal(get(state,root+'/aliases/'+token+'/s'),true);
   a.equal(get(state,root+'/references/'+token+'/'+F.digest(salePath)),true);
  }
 }
 Graph.validateConfig(get(state,Graph.CONFIG),get(state,Graph.ROOT+'/coverage'));
 const records=state.sv_commercial_pages.v1.records;
 a.deepEqual([records.sales.s.totalCents,records.sales.s.paidCents,records.sales.s.balanceCents],balance);
 a.equal(records.payments.p.amountCents,paid*100);
 a.equal(records.sales.s.paymentSource,'global');
 a.equal(records.sales.s.status,paid===242?'pago_total':'seniado');
 a.deepEqual(Object.keys(records.payments),['p']);
 const rows=state.sv_client_history.v1.sources;
 a.deepEqual([rows.ventas.s.row.totalCents,rows.ventas.s.row.paidCents,rows.ventas.s.row.balanceCents],balance);
 a.equal(rows.pagos.p.row.receivedCents,paid*100);
 a.equal(rows.pagos.p.row.saleKey,'s');
 a.equal(rows.ordenes_trabajo.ot.row.saleKey,'s');
 const totals=Object.values(state.sv_client_accounts.v1.totals);
 a.ok(totals.length);
 for(const row of totals)a.deepEqual([row.totalCents,row.paidCents,row.balanceCents,row.paymentRecords],[...balance,1]);
 a.equal(state.sisventas.ventas.s.totalPagado,paid);
 a.equal(state.sisventas.ventas.s.total,242);
 a.equal(state.sisventas.ventas.s.estadoPago,paid===242?'pago_total':'seniado');
 a.equal(state.sisventas.pagos.p.monto,paid);
 a.equal(state.sv_client_accounts_config.ready,true);
 a.equal(state.sv_commercial_pages_config.ready,true);
 a.equal(state.sv_client_history_config.ready,true);
 a.equal(state.sv_client_history.v1.state.ready,true);
 a.equal(state.sv_sale_financial_dependencies.v1.coverage.ready,true);
}

function check(state,orderKey,quantity,general,paid){
 account(state,paid);
 const data=state.sisventas,stock=get(state,sku),ot=get(state,otPath);
 a.deepEqual(F.normalizeRtdb(get(state,listOT)),F.normalizeRtdb(Lists.summary('ordenes_trabajo',ot)));
 a.deepEqual(data.compras_resumen.inventario_operativo.p0,Op.summary('inventario_operativo',stock));
 a.deepEqual(data.compras_resumen.ordenes[orderKey],Op.summary('ordenes',data.ordenes[orderKey]));
 a.equal(data.ordenes[orderKey].items[0].cantidadRecibida,quantity);
 a.equal(data.ordenes[orderKey].recepciones.length,1);
 a.equal(data.ventas.s.costoTotal,40+2*quantity);
 a.equal(data.ventas.s.items[0].punit,100);
 a.equal(data.ventas.s.items[0].qty,2);
 a.equal(require('../cotizador/purchase-receipt-identity-v4').verify({orderKey,order:data.ordenes[orderKey],
  operationId:'receipt01',record:state.sv_purchase_receipt_origins.v1.receipt01}),true);
 for(const p of [otPath,'sisventas/ventas/s','sisventas/ordenes/'+orderKey])
  Graph.validateRecord(p,get(state,p),get(state,Graph.recordPath(p)));
 a.equal(stock.general,general);
 a.equal(stock.enCompra,2-quantity);
 for(const field of ['reservado','consumido','asignaciones','rendicionesOT'])a.equal(Object.hasOwn(stock,field),false);
 const shape=require('../cotizador/purchase-exterior-source-shape'),salePath='sisventas/ventas/s';
 a.deepEqual(get(state,shape.recordPath(salePath)),shape.image(salePath,data.ventas.s));
}

function receiptSession(dir,orderKey,{submit=false,beforeApply,onSend=()=>{},onResult=()=>{}}={}){
  const db=open(fileFor(dir)),client=local(dir);
  let proof;
  const port=db.connect({identity,databaseId,cutId,current,beforeApply});
  async function readFresh(p){
   if(submit)return db.point(p);
   proof??=await port.evidence('receipt',orderKey,'receipt01');
   return proof.readFresh(p);
  }
  const joint=Joint.client(async intent=>{
   onSend(intent);
   const ack=await port.send('receipt',intent);
   a.equal(ack.committed,true);
   onResult(ack);
   return ack;
  },q=>readFresh('sv_purchase_receipt_origins/v1/'+q.operationId)).create({actor:identity,current,cutId});
  const pendingStorage={...client.pendingStorage,removeItem:k=>submit?client.pendingStorage.removeItem(k):
   proof.clear(()=>client.pendingStorage.removeItem(k))};
  const adapter=Receipt.create({...joint,current,databaseId,cutId,capture:()=>identity,
   operationId:()=>'receipt01',canReceive:current,pendingStorage,readFresh,projectSale:Projection.create()});
  const pending=()=>client.pendingStorage.getItem('sv.oc.receipt.pending.v1:'+databaseId+':u:'+orderKey);
  return {db,pending,adapter,close(){db.close();client.close();}};
}

async function receive(dir,before,request,lost){
 const {orderKey}=request;
 let sends=0,receiptAckLost=false;
 const s=receiptSession(dir,orderKey,{
  submit:true,onSend(){sends++;},onResult(){
   if(lost){
    receiptAckLost=true;
    throw Error('ACK de recepción perdido');
   }
  }
 });
 let committed;
 try{
  const {_f8,...original}=s.db.load();
  a.equal(_f8.version,1);
  a.deepEqual(original,before);
  account(s.db.load(),before.sisventas.pagos.p.monto);
  const h=await s.adapter.prepare(request);
  const save=s.adapter.commit(h);
  if(lost)await a.rejects(save,{code:'SV_OC_RECEIPT_UNCONFIRMED'});
  else a.deepEqual(await save,{status:'committed',operationId:'receipt01',orderKey});
  a.equal(receiptAckLost,lost);
  a.equal(s.db.count(),1);
  a.equal(!!s.pending(),lost);
  committed=s.db.load();
 }finally{s.close();}
 const r=receiptSession(dir,orderKey,{onSend:a.fail});
 try{
  a.deepEqual(r.db.load(),committed);
  if(lost){
   await a.rejects(r.adapter.prepare(request),{code:'SV_OC_RECEIPT_UNCONFIRMED'});
   a.deepEqual(await r.adapter.resolve(orderKey),{status:'committed',operationId:'receipt01',orderKey,recovered:true});
  }
  a.equal((await r.adapter.resolve(orderKey)).status,'none');
  a.equal(r.pending(),null);
  a.equal(sends,1);
  a.equal(r.db.count(),1);
  const ack=r.db.one('receipt01');
  a.ok(ack.committed&&ack.indexProof);
  // Linked V4 receipts bind both metadata fields on the full sale.
  const sale=r.db.load().sisventas.ventas.s;
  a.equal(sale._svReadRevision,(before.sisventas.ventas.s._svReadRevision??0)+1);
  a.equal(sale._svReadOperation,'receipt01');
  a.deepEqual(sale,committed.sisventas.ventas.s);
  a.deepEqual([ack.actorUid,ack.orderKey,ack.cutId],['u',orderKey,cutId]);
  a.deepEqual(r.db.load(),committed);
  const {_f8,...data}=r.db.load();
  a.equal(_f8.version,2);
  return data;
 }finally{r.close();}
}

function otSession(dir,operationId,{checkpoint,onSend=()=>{},onResult=()=>{}}={}){
  const actor={uid:'u',role:'admin',name:'QA',permissionRevision:1,accessVersion:null};
  const isService=(_,product)=>product.service;
  const store=OTStore.open(fileFor(dir),{checkpoint});
  const service=OTService.create({mode:'v4-fictional',store,session:()=>identity,isService});
  const client=local(dir);
  const adapter=OTAdapter.create({pendingStorage:client.pendingStorage,databaseId,readFresh:store.read,
   capture:()=>actor,current:who=>who===actor,operationId:()=>operationId,isService,update:a.fail,
   joint:OTJoint.create(async body=>{
    onSend(body);
    const result=await service.execute(body);
    a.equal(result.committed,true);
    onResult(body,result);
    return result;
   })});
  return {store,service,adapter,client,close(){client.close();store.close();}};
}

async function deliverAndUndo(dir,state,orderKey,quantity,lost){
 const file=fileFor(dir);
 const commands=new Map(),receipts=new Map();
 let sends=0;
 function session(operationId){
  return otSession(dir,operationId,{
   onSend(body){sends++;commands.set(body.operationId,structuredClone(body));},
   onResult(body,result){
    receipts.set(body.operationId,result);
    if(lost)throw Error('ACK de OT perdido');
   }
  });
 }
 const original=state;
 const delivery='delivery-f8-01',undo='undo-f8-01';
 for(const id of [delivery,undo]){
  const forward=id===delivery;
  const s=session(id);
  const before=s.store.inspect();
  let saved;
  try{
   a.deepEqual(before.data,state);
   const args={otKey:'ot',kind:'delivery',expectedRevision:s.store.read(otPath).stockFlowRevision};
   const handle=await s.adapter.prepare(args);
   const save=s.adapter.save(handle,forward?[{rowKey:'0',productKey:'p0',quantity:2}]:[{undoDelivery:delivery}]);
   if(lost)await a.rejects(save,{code:'SV_STOCK_WRITE_UNCONFIRMED'});
   else a.deepEqual(await save,{status:'committed',operationId:id});
   saved=s.store.inspect();
   a.equal(saved.seq,before.seq+1);
   a.equal(receipts.has(id),true);
   a.equal(!!s.client.pending(),lost);
  }finally{s.close();}
  const r=session();
  try{
   a.deepEqual(r.store.inspect(),saved);
   // El arnés conserva el mensaje enviado para cotejarlo con el comprobante.
   // La recuperación del adaptador usa sólo el pendiente persistido y lecturas.
   const receipt=await r.service.resolve(commands.get(id));
   a.equal(receipt.committed,true);
   a.equal(receipt.operationId,id);
   a.equal(receipt.backupHash,F.digest(r.store.readBackup(id)));
   a.deepEqual(receipt,receipts.get(id));
   a.deepEqual(r.store.readBackup(id).originals[sku],get(state,sku));
   a.deepEqual(r.store.readBackup(id).originals[otPath],get(state,otPath));
   if(lost){
    await a.rejects(r.adapter.prepare({otKey:'ot',kind:'delivery',expectedRevision:r.store.read(otPath).stockFlowRevision}),
     {code:'SV_STOCK_WRITE_UNCONFIRMED'});
    const result=await r.adapter.resolve({otKey:'ot'},async()=>r.store.read(otPath));
    a.equal(result.status,'committed');
    a.equal(result.operationId,id);
    a.deepEqual(result.ot,r.store.read(otPath));
   }
   a.equal((await r.adapter.resolve({otKey:'ot'})).status,'none');
   a.equal(r.client.pending(),undefined);
   a.deepEqual(r.store.inspect(),saved);
   a.equal(sends,forward?1:2);
   const prev=state;
   state=saved.data;
   a.equal(get(state,sku).stockFlowRevision,get(prev,sku).stockFlowRevision+1);
   a.equal(get(state,otPath).stockFlowRevision,get(prev,otPath).stockFlowRevision+1);
   a.equal(get(state,sku).stockTransition.operationId,id);
   a.equal(get(state,otPath).stockTransition.operationId,id);
   check(state,orderKey,quantity,forward?0:quantity,original.sisventas.pagos.p.monto);
   const ot=get(state,otPath);
   a.equal(ot.materiales[0].entregada,forward?2:0);
   a.equal(ot.materiales[0].custodiaActiva,forward);
   if(forward){
    const slip=ot.remitosEntrega[delivery];
    a.equal(slip.ajustesStock?.[0]?.regularizado??0,2-quantity);
    a.deepEqual(slip.items.map(i=>[i.productoKey,i.ventaFbKey,i.cantidad]),[['p0','s',2]]);
   }else{
    const event=ot.audit.at(-1);
    a.equal(event.tipo,'entrega_deshecha');
    a.equal(event.operationId,undo);
    a.deepEqual([event.reintegro,event.ajusteAnulado],[quantity,2-quantity]);
    const slip=structuredClone(get(prev,otPath).remitosEntrega[delivery]);
    delete slip.stockProof;
    a.deepEqual(event.remito,slip);
    a.equal(ot.remitosEntrega?.[delivery],undefined);
   }
   for(const key of ['ventas','pagos','ordenes','listas_materiales'])
    a.deepEqual(state.sisventas[key],original.sisventas[key],key);
   for(const key of ['sv_client_history','sv_client_accounts','sv_commercial_pages',
    'sv_sale_financial_dependencies','sv_purchase_receipt_origins','sv_purchase_exterior_source_shapes'])
    a.deepEqual(state[key],original[key],key);
  }finally{r.close();}
 }
 // El puntero físico ya es el de reversión. Resolver el acuse anterior por su
 // comprobante y respaldo originales no debe reinstalar el remito ni reenviar.
 const last=session();
 try{
  const before=last.store.inspect();
  a.equal(before.seq,4);
  a.deepEqual(before.data,state);
  for(const [id,command] of commands)a.deepEqual(await last.service.resolve(command),receipts.get(id));
  a.equal((await last.adapter.resolve({otKey:'ot'})).status,'none');
  a.deepEqual(last.store.inspect(),before);
  a.equal(sends,2);
  const oc=open(file);
  try{
   const {_f8,...data}=oc.load();
   a.equal(_f8.version,4);
   a.deepEqual(data,before.data);
   a.deepEqual(Object.keys(_f8.archive).sort(),[delivery,undo].sort());
   a.equal(_f8.guard,undefined);
   a.equal(oc.count(),1);
   a.equal(oc.one('receipt01').committed,true);
  }finally{oc.close();}
 }finally{last.close();}
}

for(const [quantity,lost,paid] of [[1,true,242],[2,false,242],[2,true,100]]){
 test('F8 venta con pago de $'+paid+', OC y OT, revertir entrega tras recepción '+(quantity===1?'parcial':'total')+(lost?' con acuses perdidos':''),async t=>{
  const {before,request}=await purchase(t,quantity,paid);
  const dir=workspace(t,before);
  const state=await receive(dir,before,request,lost);
  a.equal(state.sv_sale_financial_dependencies.v1.coverage.revision,before.sv_sale_financial_dependencies.v1.coverage.revision+1);
  a.deepEqual(state.sisventas.pagos,before.sisventas.pagos);
  a.equal(get(state,sku).stockFlowRevision,1);
  check(state,request.orderKey,quantity,quantity,paid);
  await deliverAndUndo(dir,state,request.orderKey,quantity,lost);
  t.diagnostic(JSON.stringify({paid,balance:242-paid,cost:40+2*quantity,stock:[0,quantity,0,quantity],
   adjustment:2-quantity,receipts:1,deliveries:1,reversals:1,lost}));
 });
}

function workspace(t,before){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v4-oc-ot-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 OTStore.init(fileFor(dir),before);
 local(dir,true).close();
 return dir;
}

test('F8 dos conexiones: gana la recepción, la entrega preparada en revisión 1 no toca la 2',async t=>{
 const {before,request}=await purchase(t,2,100);
 const dir=workspace(t,before),id='delivery-concurrent-01';
 let winner,command,sends=0;
 const stale=otSession(dir,id,{
  onSend(body){sends++;command=structuredClone(body);},
  async checkpoint(stage){
   a.equal(stage,'ready');
   a.equal(stale.store.read(sku).general,0);
   // La instantánea OT ya fijó su revisión y su ajuste desde saldo cero.
   // La otra conexión confirma la OC, pierde el acuse y se recupera por lectura.
   winner=await receive(dir,before,request,true);
   a.equal(stale.store.read(sku).general,0);
   a.equal(get(winner,sku).general,2);
  }
 });
 try{
  const h=await stale.adapter.prepare({otKey:'ot',kind:'delivery',expectedRevision:1});
  await a.rejects(stale.adapter.save(h,[{rowKey:'0',productKey:'p0',quantity:2}]),err=>{
   a.equal(err.code,'SV_STOCK_WRITE_UNCONFIRMED');
   a.equal(err.cause?.code,'F8_STALE');
   a.deepEqual([err.cause.expected,err.cause.actual],[1,2]);
   return true;
  });
  a.ok(winner);
  a.equal(stale.store.readBackup(id),null);
  a.deepEqual(stale.store.inspect(),{seq:2,data:winner});
 }finally{stale.close();}
 const r=otSession(dir,undefined,{onSend:a.fail});
 try{
  a.deepEqual(await r.service.resolve(command),{operationId:id,committed:false,status:'unconfirmed'});
  a.deepEqual(await r.adapter.resolve({otKey:'ot'}),{status:'unknown',operationId:id});
  await a.rejects(r.adapter.prepare({otKey:'ot',kind:'delivery',expectedRevision:1}),{code:'SV_STOCK_WRITE_UNCONFIRMED'});
  a.equal(JSON.parse(r.client.pending()).operationId,id);
  a.equal(r.store.read('sv_labor_receipts/'+id),null);
  a.equal(r.store.readBackup(id),null);
  a.deepEqual(r.store.read(otPath),get(before,otPath));
  a.deepEqual(r.store.inspect(),{seq:2,data:winner});
  a.equal(sends,1);
  check(winner,request.orderKey,2,2,100);
 }finally{r.close();}
 const peer=open(fileFor(dir));
 try{
  a.deepEqual(peer.load(),{...winner,_f8:{version:2}});
  a.equal(peer.count(),1);
 }finally{peer.close();}
});

test('F8 dos conexiones: gana la entrega regularizada y la OC rechaza su plan anterior',async t=>{
 const {before,request}=await purchase(t,2,100);
 const dir=workspace(t,before),id='delivery-before-receipt';
 let winner,sends=0,deliveries=0;
 const stale=receiptSession(dir,request.orderKey,{
  submit:true,onSend(){sends++;},
  async beforeApply(){
   const other=otSession(dir,id,{onSend(){deliveries++;}});
   try{
    a.equal(other.store.inspect().seq,1);
    const h=await other.adapter.prepare({otKey:'ot',kind:'delivery',expectedRevision:1});
    a.deepEqual(await other.adapter.save(h,[{rowKey:'0',productKey:'p0',quantity:2}]),
     {status:'committed',operationId:id});
    a.equal(other.store.inspect().seq,2);
    winner=stale.db.load();
   }finally{other.close();}
  }
 });
 try{
  const h=await stale.adapter.prepare(request);
  await a.rejects(stale.adapter.commit(h),err=>{
   a.equal(err.code,'SV_STOCK_WRITE_REJECTED');
   a.equal(err.cause?.cause?.code,'SV_OC_RECEIPT_CONFLICT');
   return true;
  });
  a.equal(sends,1);
  a.equal(deliveries,1);
  a.deepEqual(stale.db.load(),winner);
  a.equal(stale.db.count(),0);
  a.equal(stale.pending(),null);
 }finally{stale.close();}
 const reopened=receiptSession(dir,request.orderKey,{onSend:a.fail});
 try{
  a.equal((await reopened.adapter.resolve(request.orderKey)).status,'none');
  a.deepEqual(reopened.db.load(),winner);
  a.equal(reopened.db.point('sv_purchase_receipt_origins/v1/receipt01'),null);
  a.equal(reopened.db.one('receipt01'),null);
 }finally{reopened.close();}
 const {_f8,...data}=winner;
 a.equal(_f8.version,2);
 a.equal(_f8.guard,undefined);
 a.deepEqual(Object.keys(_f8.archive),[id]);
 account(data,100);
 for(const key of ['ventas','pagos','ordenes','listas_materiales'])a.deepEqual(data.sisventas[key],before.sisventas[key],key);
 const stock=get(data,sku),ot=get(data,otPath);
 a.deepEqual([stock.general,stock.enCompra,stock.stockFlowRevision],[0,2,1]);
 a.equal(ot.materiales[0].entregada,2);
 a.equal(ot.remitosEntrega[id].ajustesStock[0].regularizado,2);
 a.deepEqual(data.sisventas.compras_resumen.inventario_operativo.p0,Op.summary('inventario_operativo',stock));
 a.deepEqual(F.normalizeRtdb(get(data,listOT)),F.normalizeRtdb(Lists.summary('ordenes_trabajo',ot)));
 Graph.validateRecord(otPath,ot,get(data,Graph.recordPath(otPath)));
});

for(const [quantity,paid,scenario] of [[1,100,'partial'],[2,242,'full'],[1,100,'stale'],[2,242,'race'],[1,100,'tokens']])test('F8 anulación vinculada con ambos índices '+scenario,async t=>{
 const {before,request}=await purchase(t,quantity,paid),{orderKey}=request;
 const dir=workspace(t,before),received=await receive(dir,before,request,true);
 const field=scenario==='tokens'?F.ROOT+'/records/'+F.digest('sisventas/ventas/s')+'/tokens':F.ROOT+'/sales/s/sourceHash';
 const invalid=['stale','tokens','race'].includes(scenario);
 const id='annul01',order=received.sisventas.ordenes[orderKey];
 let sends=0;
 const reads=new Map();
 function connect(submit){
  const db=open(fileFor(dir)),client=local(dir);
  const port=db.connect({identity,databaseId,cutId,current,observe(phase,path){
   if(submit&&path.startsWith(F.ROOT+'/')){
    const name=phase+':'+path;
    reads.set(name,(reads.get(name)||0)+1);
   }
  },beforeApply(){
   if(scenario==='race')db.mutate(field,'concurrent');
  }});
  let proof;
  const session=require('../js/core/v4/receipt-annul-session').create({
   databaseId,cutId,current,capture:()=>identity,operationId:()=>id,
   storage:{...client.pendingStorage,removeItem:key=>submit?client.pendingStorage.removeItem(key):proof.clear(()=>client.pendingStorage.removeItem(key))},
   async readFresh(p){
    if(submit)return db.point(p);
    proof??=await port.evidence('annul',orderKey,id);
    return proof.readFresh(p);
   },
   async sendIntent(body){
    a.ok(submit);a.equal(++sends,1);
    const result=await port.send('annul',body);
    a.equal(result.status,'committed');throw Error('lost');
   }
  });
  return {db,session,close(){client.close();db.close();}};
 }
 const first=connect(true),snapshot=first.db.load();
 try{
  if(invalid&&scenario!=='race')first.db.mutate(field,'concurrent');
  await a.rejects(first.session.submit({orderKey,expectedHash:F.sourceDigest(order),declaration:{
   kind:'incorrect-entry',reason:'Ingreso equivocado de prueba',receiptIds:['receipt01'],
   quantities:[{index:0,quantity}],custody:'none-affected',priorEffect:'not-reversed'
  }}),e=>{
   if(invalid)a.equal(e.code,'SV_OC_RECEIPT_CONFLICT',e.cause?.stack||e.stack);
   else a.equal(e.cause?.message,'lost',e.cause?.stack||e.stack);
   return true;
  });
  if(invalid){
   const expected=structuredClone(snapshot);
   apply(expected,{[field]:'concurrent'});
   a.equal(sends,1);a.equal(first.db.count(),1);a.deepEqual(first.db.load(),expected);
   return;
  }
 }finally{first.close();}
 const next=connect(false);
 try{
  const state=next.db.load(),sale=state.sisventas.ventas.s;
  for(const phase of ['snapshot','atomic'])for(const point of ['sales/s','records/'+F.digest('sisventas/ventas/s')]){
   a.equal(reads.get(phase+':'+F.ROOT+'/'+point),1,phase+' '+point);
  }
  account(state,paid);
  a.deepEqual(state.sisventas.compras_resumen.inventario_operativo.p0,Op.summary('inventario_operativo',get(state,sku)));
  a.deepEqual(state.sisventas.compras_resumen.ordenes[orderKey],Op.summary('ordenes',state.sisventas.ordenes[orderKey]));
  a.equal(sale.costoTotal,40);a.equal(sale._svReadOperation,id);
  a.equal(sale._svReadRevision,received.sisventas.ventas.s._svReadRevision+1);
  a.deepEqual(state.sisventas.pagos,before.sisventas.pagos);
  a.deepEqual(get(state,otPath),get(before,otPath));
  a.equal(get(state,sku).general,0);a.equal(get(state,sku).enCompra,0);
  a.equal(state.sv_purchase_receipt_origins.v1.receipt01.reversedBy,id);
  a.equal((await next.session.resolve(orderKey)).status,'committed');
  a.equal((await next.session.resolve(orderKey)).status,'none');
  a.equal(sends,1);a.equal(next.db.count(),2);a.deepEqual(next.db.load(),state);
 }finally{next.close();}
});
