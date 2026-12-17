'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const Chain=require('./helpers/historical-reference-chain.cjs');
const {createCoordinatedBackend}=require('./helpers/coordinated-backend.cjs');
const Payment=require('../cotizador/payment-commands');
for(const [restart,interrupt] of [[false,false],[true,false],[true,true]])test(interrupt?'F8 recepción rechazada, reinicio y bloqueo de instalación sin entrega':restart?'F8 reinicio entre cobros y replay después del saldo cero':'F8 presupuesto, conversión, dos cobros, compra y cierre OT',async t=>{
 const data={clientes:{},ventas:{},pagos:{},presupuestos:{},productos:{},ordenes:{},ordenes_trabajo:{}};
 const other={id:'C-OTHER',nombre:'Control ajeno'};
 if(restart)data.clientes.other=structuredClone(other);
 const open=async()=>{
 const backend=await createCoordinatedBackend(data);
 const cfg=backend.state.sv_client_accounts_config;
 const proof={schema:1,generation:cfg.generation,writerMode:'coordinated-v1',scopeBootstrapVersion:1};
 Object.assign(cfg,proof);backend.state.sv_commercial_pages_config.accountWriter=proof;
 backend.state.sv_usuarios={u:{uid:'u',nombre:'Integrante sintético 0',rol:'admin',activo:true,empleadoFbKey:'syn_employee_00000'}};
 return Chain.create({}, {...backend,synthetic:{data}});
 };
 let f=await open(),first;
 const k=f.keys,read=b=>f.get('sisventas/'+b);
 a.deepEqual(read('ventas'),{});
 a.deepEqual(read('presupuestos'),{});a.deepEqual(read('pagos'),{});
 await f.createBudget();
 const created=read('presupuestos/'+k.budget);
 a.equal(created.clienteFbKey,k.client);a.equal(created.estado,'aceptado');
 a.deepEqual([created.total,created.items[0].costoTotalCompra],[300,30]);
 a.deepEqual(read('ventas'),{});
 a.equal(f.root.SVClientAccountHost.coordinated(),true); const result=await f.convert();
 const sale=()=>read('ventas/'+k.sale);
 const budget=()=>read('presupuestos/'+k.budget);
 a.equal(result.ventaFbKey,'ppto_'+k.budget);
 a.equal(sale().id,'#V-000001');a.equal(sale().clienteFbKey,k.client);
 a.equal(sale().presupuestoFbKey,k.budget);
 a.equal(budget().ventaGeneradaId,sale().id);a.equal(budget().ventaGeneradaFbKey,k.sale);
 const initial=sale(),origin=budget();
 a.deepEqual([initial.items[0].costoUnitarioCompra,initial.items[0].costoTotalCompra,initial.total],[10,30,300]);
 a.equal((await f.convert()).reutilizada,true);
 a.deepEqual(sale(),initial);a.deepEqual(budget(),origin);
 a.deepEqual(Object.keys(read('ventas')),[k.sale]);
 const db={ref:path=>({get:async()=>({val:()=>f.get(path)})})};
 const service=()=>Payment.createPaymentCommands({authorize:f.gateway.authorize,db,store:f.store,guard:f.guard,enabled:true,now:()=>Date.UTC(2026,10,4,15)});
 for(const [n,monto] of [[1,100],[2,200]]){
  const id='f8-payment-'+n,pagoKey='pago-'+n,grupoPago='group-'+n;
  const command={id,kind:'registrar',opciones:{grupoPago,montoTotal:monto,solicitudes:[{ventaFbKey:k.sale,pagoKey,monto,pago:{fecha:'2026-11-04'}}]}};
  if(restart&&n===1)first=structuredClone(command);
  await service().execute(f.actor,command);
  const paid=n===1?100:300,totals=f.get('sv_client_accounts/v1/totals/all');
  a.equal(sale().estadoPago,n===1?'seniado':'pago_total');a.equal(sale().totalPagado,paid);
  a.deepEqual([totals.totalCents,totals.paidCents,totals.balanceCents,totals.paymentRecords],[30000,paid*100,(300-paid)*100,n]);
  const payment=read('pagos/'+pagoKey),group=read('cobros_grupos/'+grupoPago);
  a.equal(payment.ventaFbKey,k.sale);a.equal(payment.monto,monto);
  a.equal(group.commandId,id);a.equal(group.monto,monto);a.deepEqual(group.pagoKeys,{[pagoKey]:true});
  a.ok(f.get('sv_labor_receipts/'+id));
  a.equal(Object.keys(read('pagos')).length,n);a.equal(Object.keys(read('cobros_grupos')).length,n);
  a.deepEqual(sale().items,initial.items);a.deepEqual(budget(),origin);
  if(restart&&n===1){
   const image=JSON.stringify(f.state),old=f;
   f=await open();
   for(const field of ['root','gateway','store','guard','state','actor'])a.notEqual(f[field],old[field],field);
   for(const field of Object.keys(f.state))delete f.state[field];
   Object.assign(f.state,JSON.parse(image));
   a.deepEqual(f.state,old.state);
   a.deepEqual(f.actor,old.actor);
   a.equal(f.commits.length,0);
   a.deepEqual(read('clientes/other'),other);
   a.equal(f.get('sv_client_accounts/v1/totals/all').balanceCents,20000);
   a.equal(sale().totalPagado,100);
   a.ok(f.get('sv_labor_receipts/'+first.id));
  }
  const state=structuredClone(f.state),count=f.commits.length;
  a.equal((await service().execute(f.actor,structuredClone(restart&&n===1?first:command))).replayed,true);
  if(restart&&n===2){
   a.equal((await service().execute(f.actor,first)).replayed,true);
   a.deepEqual(Object.keys(read('pagos')).sort(),['pago-1','pago-2']);
   a.deepEqual(read('clientes/other'),other);
  }
  a.equal(f.commits.length,count);a.deepEqual(f.state,state);
  t.diagnostic(JSON.stringify({id:sale().id,key:k.sale,paid,balance:totals.balanceCents/100,receipts:n}));
 }

 const paidSnapshot=structuredClone(f.state.sisventas);
 a.equal((await f.convert()).reutilizada,true);
 a.deepEqual(f.state.sisventas,paidSnapshot);
 await purchase(f,t,restart?other:null,interrupt);
});

async function purchase(f,t,other,interrupt){
 const {apply}=require('./helpers/labor-ui-flow.cjs');
 const Op=require('../js/core/operational-read-model'),Graph=require('../cotizador/sale-delete-target-index');
 const Shape=require('../cotizador/purchase-exterior-source-shape');
 const k=f.keys,at=Date.UTC(2026,10,4,16),path='sisventas/ventas/'+k.sale;
 const paid=f.get(path),item=paid.items[0],tree=structuredClone(f.state),s=tree.sisventas;
 const [planned]=require('../cotizador/purchase-local-order-generation-plan').plan({
  fbKey:'f8-list',ventaFbKey:k.sale,ventaId:paid.id,cliente:paid.cliente,items:[{
   linea:0,productoKey:item.productoKey,codigo:item.cod,descripcion:item.desc,cantidadNecesaria:item.qty,
   cantidadComprar:item.qty,incluir:true,costoUnitario:item.costoUnitarioCompra,origenVentaItem:item,
   proveedorKey:'prov',proveedor:'Proveedor ficticio'}]},{stamp:at,date:paid.fecha,actor:'u'});
 const {fbKey:orderKey,...order}=planned;
 // Local confirmation boundary, without invoking a purchase writer.
 order.generacionPendiente=false;
 Object.assign(s.ventas[k.sale],{ordenesCompraIds:[orderKey],compraEstado:'ordenada'});
 s.config.stockFlow={schema:1,ready:true,cutId:'trial'};
 const stock={general:0,enCompra:3,stockFlowRevision:1};
 for(const [domain,key,raw] of [['ordenes',orderKey,order],['inventario_operativo',k.product,stock]]){
  const value={...raw,_svReadRevision:1,_svReadOperation:'issue'};
  apply(tree,{['sisventas/'+domain+'/'+key]:value,['sisventas/compras_resumen/'+domain+'/'+key]:Op.summary(domain,value)});
 }
 const {get}=require('./helpers/purchase-order-receipt-persistence.fixture.cjs');
 const graph=await Graph.prepare(Object.fromEntries(Graph.roots.map(p=>[p,get(tree,p)])),{generation:'f8-graph'});
 apply(tree,{...graph.patch,[Shape.recordPath(path)]:Shape.image(path,s.ventas[k.sale])});
 const actor={uid:'u',name:'Integrante sintético 0',role:'admin',permissionRevision:1,accessVersion:null};
 const ports={capture:()=>actor,current:x=>x===actor,readFresh:async p=>get(tree,p),now:()=>at+1000};
 let commits=0;
 const openReceipt=(id,session,extra={})=>require('../js/core/purchase-order-receipt-adapter.v1').create({...ports,
  capture:()=>session,current:x=>x===session,...extra,operationId:()=>id,canReceive:x=>x===session,projectSale:require('../js/core/purchase-order-sale-projection.v1').create(),
  compareAndUpdate:async({patch,preconditions,operationId})=>{
   for(const [p,v] of Object.entries(preconditions))a.deepEqual(get(tree,p),v,p);
   if(operationId==='f8rejected'){
    attempts++;
    a.equal(pending.size,1);
    throw Object.assign(Error('Conflicto antes de aplicar'),{code:'SV_OC_RECEIPT_CONFLICT'});
   }
   apply(tree,patch);commits++;return {committed:true,operationId};
  }});
 const prepare=api=>api.prepare({orderKey,expectedRevision:1,lines:[{index:0,quantity:3,unitCost:12,providerKey:'prov',provider:'Proveedor ficticio',expectedItem:order.items[0]}]});
 let attempts=0;
 const pending=new Map(),storage=()=>({databaseId:'f8demo',pendingStorage:{
  getItem:key=>pending.get(key)??null,setItem:(key,value)=>pending.set(key,value),removeItem:key=>pending.delete(key)
 }});
 if(interrupt){
  const before=structuredClone(tree),first=openReceipt('f8rejected',actor,storage());
  const rejected=await prepare(first);
  a.equal(s.ventas[k.sale].totalPagado,300);
  a.equal(tree.sv_client_accounts.v1.totals.all.balanceCents,0);
  await a.rejects(first.commit(rejected),{code:'SV_STOCK_WRITE_REJECTED'});
  await a.rejects(first.commit(rejected));
  a.equal(attempts,1);a.equal(commits,0);a.equal(pending.size,0);
  a.deepEqual(tree,before);
 }
 const api=openReceipt('f8receipt',interrupt?structuredClone(actor):actor,interrupt?storage():{});
 if(interrupt)a.equal((await api.resolve(orderKey)).status,'none');
 const handle=await prepare(api);
 a.equal((await api.commit(handle)).status,'committed');
 await a.rejects(api.commit(handle));a.equal(commits,1);
 a.equal(pending.size,0);
 const sold=s.ventas[k.sale];
 const stockNow=()=>s.inventario_operativo[k.product];
 a.deepEqual([stockNow().general,stockNow().enCompra,sold.costoTotal],[3,0,36]);
 a.equal(sold.items[0].costoTotalPresupuestado,30);
 a.deepEqual([sold.items[0].costoUnitarioCompra,sold.items[0].costoUnitarioPresupuestado],[12,10]);
 a.equal(s.ordenes[orderKey].totalRealRecibido,36);
 a.deepEqual(Object.keys(s.ventas),[k.sale]);a.deepEqual(Object.keys(s.ordenes),[orderKey]);
 a.equal(s.ordenes[orderKey].recepciones.length,1);
 a.equal(s.ordenes[orderKey].recepciones[0].id,handle.operationId);
 a.equal(s.ordenes[orderKey].ventaFbKey,k.sale);
 const Lifecycle=require('../cotizador/ot-lifecycle-model');
 const options={sale:sold,saleKey:k.sale,customer:s.clientes[k.client],customerKey:k.client,number:'OT-000001',at:at+2000,user:actor.name};
 const ot=require('../cotizador/ot-sale-create-command').build(options);
 a.equal(ot.ventaId,paid.id);a.equal(ot.ventaFbKey,k.sale);
 a.equal(ot.materiales[0].costoTotalCompra,36);
 for(const list of Object.values(ot.checks))list.fill(true);
 const otPath='sisventas/ordenes_trabajo/'+k.ot;
 apply(tree,{[otPath]:ot,['sisventas/listados_resumen/ordenes_trabajo/'+k.ot]:require('../cotizador/record-list-model').summary('ordenes_trabajo',ot)});
 const operations=[];
 const adapter=require('../js/core/stock-clean-ot-adapter.v1').create({...ports,
  now:()=>at+3000+operations.length,operationId:()=> 'f8ot'+operations.length,isService:Lifecycle.service,
  update:async patch=>{apply(tree,patch);operations.push(patch);}});
 const bridge=require('../js/core/stock-clean-ot-lifecycle-bridge.v1').create({adapter,readConfirmed:async key=>get(tree,'sisventas/ordenes_trabajo/'+key)});
 const current=()=>({...get(tree,otPath),fbKey:k.ot});
 async function save(kind,draft){
  const before=current(),prepared=await bridge.prepare(before,{kind});
  const result=await bridge.save(before,draft,{kind,prepared});
  a.equal(result.confirmed,true);a.equal(result.ot.fbKey,k.ot);
 }
 if(interrupt){
  const before=structuredClone(tree),early=current();
  Object.assign(early.materiales[0],{instalada:3,custodiaClasificada:true});early.custodiaRendida=true;
  await a.rejects(save('custody',early),{code:'SV_STOCK_CLEAN_QUANTITY'});
  a.deepEqual(tree,before);a.equal(operations.length,0);
  t.diagnostic('Recepción rechazada sin aplicar, reinicio sin pendientes y un solo ingreso. Instalación anticipada SV_STOCK_CLEAN_QUANTITY, cero escrituras.');
 }
 await save('delivery',{entregas:[{index:0,qty:3}]});
 a.equal(stockNow().general,0);
 const draft=current(),afterDelivery=structuredClone(stockNow());
 Object.assign(draft.materiales[0],{instalada:3,custodiaClasificada:true});draft.custodiaRendida=true;
 await save('custody',draft);
 a.equal(operations.length,2);a.deepEqual(stockNow(),afterDelivery);
 const returned=get(tree,otPath);
 a.equal(Object.keys(returned.remitosEntrega).length,1);
 a.equal(returned.custodiaRendida,true);
 const remito=Object.values(returned.remitosEntrega)[0];
 a.equal(remito.items[0].ventaFbKey,k.sale);
 a.deepEqual([remito.items[0].cantidad,returned.materiales[0].instalada],[3,3]);
 a.deepEqual(s.compras_resumen.inventario_operativo[k.product].general,0);
 const close=Lifecycle.plan({kind:'close',before:returned,changes:{conformidadCliente:'conforme'},
  sale:sold,others:{[k.ot]:returned},products:s.productos,actor:{...actor,otKey:k.ot},at:new Date(at+5000).toISOString()});
 a.equal(close.ot.estado,'completada');a.equal(close.saleStatus.estadoInst,'instalado');
 a.equal(close.saleStatus.saleKey,k.sale);
 const finalSale={...sold,...close.saleChanges};
 a.deepEqual([finalSale.id,finalSale.total,finalSale.totalPagado,finalSale.costoTotal],[paid.id,300,300,36]);
 for(const domain of ['pagos','cobros_grupos','presupuestos'])a.deepEqual(s[domain],f.get('sisventas/'+domain));
 a.deepEqual(tree.sv_labor_receipts,f.state.sv_labor_receipts);
 a.equal(tree.sv_client_accounts.v1.totals.all.balanceCents,0);
 if(other){
  a.deepEqual(s.clientes.other,other);
  a.deepEqual(Object.keys(s.ordenes_trabajo),[k.ot]);
  a.deepEqual(Object.keys(s.ventas),[k.sale]);
  a.deepEqual(Object.keys(s.ordenes),[orderKey]);
  a.deepEqual(Object.keys(s.presupuestos),[k.budget]);
  a.deepEqual(Object.keys(s.cobros_grupos).sort(),['group-1','group-2']);
  a.equal(tree.sv_client_accounts.v1.totals.all.paidCents,30000);
 }
 t.diagnostic(JSON.stringify({orderKey,ot:close.ot.id,sale:close.ot.ventaFbKey,cost:finalSale.costoTotal,stock:stockNow().general,status:close.ot.estado}));
}
