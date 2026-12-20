'use strict';
const {createCoordinatedBackend}=require('./coordinated-backend.cjs');
const {coordinate}=require('./commercial-budget-port.cjs');
const {apply}=require('./labor-ui-flow.cjs');
const H=require('./f8-operator.cjs');
const storage=m=>({getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)});
const databaseURL='https://purchase-fixture.invalid/';
const F=require('../../cotizador/sale-financial-dependencies-model');
const Graph=require('../../cotizador/sale-delete-target-index');
const {get,Lists,Op}=require('./qa-ot-screen.cjs');
const cutId='fixture-cut',listOT='sisventas/listados_resumen/ordenes_trabajo/ot';
const otPath='sisventas/ordenes_trabajo/ot',sku='sisventas/inventario_operativo/p0';
const a=require('node:assert/strict');
async function purchase(t,quantity,paid,{shared=false,onBusiness,paymentHistoryDemo}={}){
 const row={cod:'P-0',productoFbKey:'p0',pid:'p0',desc:'Producto 0',qty:2,punit:100,sub:200,costoUnitarioCompra:20,costoTotalCompra:40,costoVersion:1,unidad:'Unidad'};
 const sale={cliente:'Cliente ficticio',id:'V-0001',total:242,subtotal:200,iva:42,conIva:true,totalPagado:paid,estadoPago:paid===242?'pago_total':'seniado',fecha:'2026-11-04',clienteFbKey:'c',responsableUid:'u',items:[row]};
 const payment={ventaFbKey:'s',ventaId:sale.id,monto:paid,medio:'Efectivo',fecha:sale.fecha,ts:Date.now()};
 const ot={id:'OT-1',estado:'en_curso',ventaFbKey:'s',stockFlowRevision:1,tecnico:'T',
  materiales:[{productoKey:'p0',vendida:2,entregada:0,instalada:0,punit:100,costoUnitarioCompra:20}]};

 const b=await createCoordinatedBackend({ordenes_trabajo:{ot},productos:{p0:{service:false,unidad:'Unidad',codigo:'P-0',nombre:'Producto 0'}},ventas:{s:sale},pagos:{p:payment}},{purchaseLabWithoutHistory:false});
 coordinate(b);H.seed(b);
 const admin={bloqueados:[],permitidos:[]};
 if(shared){
  admin.acciones={ordenes:{registrarRecepcion:true,anularRecepcion:true,recuperarOperacion:true},
   clientes:{editar:true,eliminar:true},ventas:{crear:true},presupuestos:{editar:true},
   ot:{entregarMateriales:true,editar:true,editarDatosAdministrativos:true}};
  b.state.sv_access_resets={u:{required:false,version:1}};
 }
 b.state.sv_permisos=require('../../js/core/permission-index').build({admin});
 apply(b.state,{
  'sisventas/config/stockFlow':{schema:1,ready:true,cutId},
  [listOT]:Lists.summary('ordenes_trabajo',ot),
  'sisventas/listados_resumen/ordenes_trabajo/_svCoverage':{schema:1,ready:true,baselineCount:1,
   sourceHash:require('../../cotizador/labor-guard').digest({ot})},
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
 const api=require('../../js/core/purchase-commercial').create({fbApp,fbDB:{app:fbApp},fbAuth:{currentUser:{uid:'u',getIdTokenResult:async()=>({claims:shared?{svAccessVersion:1}:{}})}},
  currentUserUid:'u',currentRole:'admin',currentUser:'Admin ficticio',PERMISOS_ROLES:b.state.sv_permisos,crypto,document:new EventTarget(),
  sessionStorage:storage(new Map()),SVPurchaseActionPolicy:require('../../js/core/purchase-action-policy.v1')},{paymentHistoryDemo});
 api.install({...f.sdk,async update(ref,patch){
  a.equal(ref.path,'');
  if(onBusiness&&!Object.keys(patch).some(p=>p.startsWith('sv_purchase_requests/'))){
   const approval=f.get('sv_purchase_approvals/'+f.operationId);
   onBusiness({approval,patch:structuredClone(patch),before:F.normalizeRtdb(b.state)});
  }
  const code=await transport.f8Update(patch);if(code)throw Object.assign(Error(code),{code});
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
 a.equal(require('../../cotizador/purchase-receipt-identity-v4').verify({orderKey,order:data.ordenes[orderKey],
  operationId:'receipt01',record:state.sv_purchase_receipt_origins.v1.receipt01}),true);
 for(const p of [otPath,'sisventas/ventas/s','sisventas/ordenes/'+orderKey])
  Graph.validateRecord(p,get(state,p),get(state,Graph.recordPath(p)));
 a.equal(stock.general,general);
 a.equal(stock.enCompra,2-quantity);
 for(const field of ['reservado','consumido','asignaciones','rendicionesOT'])a.equal(Object.hasOwn(stock,field),false);
 const shape=require('../../cotizador/purchase-exterior-source-shape'),salePath='sisventas/ventas/s';
 a.deepEqual(get(state,shape.recordPath(salePath)),shape.image(salePath,data.ventas.s));
}
module.exports={purchase,check,account};
