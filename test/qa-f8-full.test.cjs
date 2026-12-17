'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const Chain=require('./helpers/historical-reference-chain.cjs');
const {createCoordinatedBackend}=require('./helpers/coordinated-backend.cjs');
const Payment=require('../cotizador/payment-commands');
for(const [restart,interrupt,late,lost,complete] of [[false,false],[true,false],[true,true],[true,false,true],[true,false,true,true],[true,false,true,true,true]])test(complete?'F8 integrado con compra limpia y alta y cierre OT por comandos':lost?'F8 acuse final perdido, comisión y sesión recreada, recuperación OC/OT y arqueo':late?'F8 pago final tras recepción con comisión histórica única':interrupt?'F8 recepción rechazada, reinicio y bloqueo de instalación sin entrega':restart?'F8 reinicio entre cobros y replay después del saldo cero':'F8 presupuesto, conversión, dos cobros, compra y cierre OT',async t=>{
 const data={clientes:{},ventas:{},pagos:{},presupuestos:{},productos:{},ordenes:{},ordenes_trabajo:{}};
 if(late){
  data.empleados={syn_employee_00000:{nombre:'Integrante sintético 0',activo:true,estado:'Activo'}};
  data.config={maxComisionPct:25,comisionesEmpleados:{syn_employee_00000:{pct:25}}};
 }
 const other={id:'C-OTHER',nombre:'Control ajeno'};
 if(restart)data.clientes.other=structuredClone(other);
 let clientKey;
 const open=async()=>{
 const backend=await createCoordinatedBackend(data);
 const cfg=backend.state.sv_client_accounts_config;
 const proof={schema:1,generation:cfg.generation,writerMode:'coordinated-v1',scopeBootstrapVersion:1};
 Object.assign(cfg,proof);backend.state.sv_commercial_pages_config.accountWriter=proof;
 backend.state.sv_usuarios={u:{uid:'u',nombre:'Integrante sintético 0',rol:'admin',activo:true,empleadoFbKey:'syn_employee_00000'}};
 const chain=await Chain.create({clientKey}, {...backend,synthetic:{data}});
 if(lost)chain.root.crypto.randomUUID=require('node:crypto').randomUUID;
 return chain;
 };
 let f=await open(),first;
 async function reopen(){
   const image=JSON.stringify(f.state),old=f;
   f=await open();
   for(const field of ['root','gateway','store','guard','state','actor'])a.notEqual(f[field],old[field],field);
   for(const field of Object.keys(f.state))delete f.state[field];
   Object.assign(f.state,JSON.parse(image));
   a.deepEqual(f.state,old.state);
   a.deepEqual(f.actor,old.actor);
   a.equal(f.commits.length,0);
   a.deepEqual(f.get('sisventas/clientes/other'),other);
 }
 if(lost){
  require('./helpers/qa-f8-cash.cjs').start(t,()=>f);
  const root=f.root;
  require('./helpers/f8-client-atomic.cjs').install(f);
  const customer={nombre:'Cliente cadena sintética',id:'SYN-CHAIN-C',activo:true,dir:'FICTICIA 123'};
  const start=f.commits.length;
  const created=await root.fbGuardarCliente(customer);
  a.equal(f.commits.length,start+1,'ficha, índice y sede en el mismo guardado');
  a.equal(created.pendientes.length,0);
  clientKey=created.cliente.fbKey;a.ok(clientKey);
  a.equal(f.get('sisventas/clientes/'+clientKey).dir,customer.dir);
  const ref=f.get('sisventas/clientes_unificados_indice/'+clientKey);
  a.ok(ref?.clienteKey&&ref.sedeKey);
  require('./helpers/f8-operator.cjs').checkClientCommit(f,clientKey,ref.clienteKey);
  const path='sisventas/clientes_unificados/'+ref.clienteKey+'/sedes/'+ref.sedeKey;
  const site=f.get(path);
  a.equal(site.legacyFbKey,clientKey);a.equal(site.direccion,customer.dir);
  await reopen();
  a.deepEqual(f.get('sisventas/clientes_unificados_indice/'+clientKey),ref);
  a.deepEqual(f.get(path),site);
 }
 const k=f.keys,read=b=>f.get('sisventas/'+b);
 a.deepEqual(read('ventas'),{});
 a.deepEqual(read('presupuestos'),{});a.deepEqual(read('pagos'),{});
 const originalClient=lost&&f.get('sisventas/clientes/'+clientKey);
 await f.createBudget();
 if(lost)a.deepEqual(f.get('sisventas/clientes/'+clientKey),originalClient);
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
 let hour=15;
 const service=()=>Payment.createPaymentCommands({authorize:f.gateway.authorize,db,store:f.store,guard:f.guard,enabled:true,now:()=>Date.UTC(2026,10,4,hour)});
 for(const [n,monto] of [[1,100],[2,200]]){
  const id='f8-payment-'+n,pagoKey='pago-'+n,grupoPago='group-'+n;
  const command={id,kind:'registrar',opciones:{grupoPago,montoTotal:monto,solicitudes:[{ventaFbKey:k.sale,ventaId:initial.id,presupuestoFbKey:initial.presupuestoFbKey,conversionId:initial.conversionId,pagoKey,monto,pago:{fecha:'2026-11-04',...(lost?{medio:'Efectivo'}:{}),...(late?{ts:Date.UTC(2026,10,4,n===1?15:17)}:{})}}]}};
  if(late&&n===2){
   a.equal(sale().comisionHabilitada,true);
   a.equal((await commission(f)).status,'pendiente_cobro');
   a.deepEqual(read('gastos'),{});
   a.equal(f.get('sv_commission_generation/'+k.sale),null);
   await purchase(f,t,other,false,async()=>{
    hour=17;
    const items=sale().items;
    a.equal(items[0].costoTotalCompra,36);
    a.equal((await commission(f)).status,'pendiente_cobro');
    a.deepEqual(read('gastos'),{});
    const firstReceipt=f.get('sv_labor_receipts/'+first.id);
    const attempt=JSON.stringify(command);
    if(lost){
     const writes=f.commits.length;
     const transport=async()=>{
      const response=await service().execute(f.actor,JSON.parse(attempt));
      a.equal(response.committed,true);a.equal(response.replayed,false);
      throw Object.assign(Error('Acuse descartado tras confirmar'),{code:'QA_ACK_LOST'});
     };
     await a.rejects(transport(),{code:'QA_ACK_LOST'});
     a.equal(f.commits.length,writes+1);
    }else await service().execute(f.actor,command);
    a.deepEqual(read('pagos/pago-2').monto,200);
    a.deepEqual(read('pagos/pago-2').ventaFbKey,k.sale);
    a.equal(read('cobros_grupos/group-2').commandId,command.id);
    const lastReceipt=f.get('sv_labor_receipts/'+command.id);
    a.ok(firstReceipt&&lastReceipt);
    a.deepEqual([sale().totalPagado,sale().estadoPago],[300,'pago_total']);
    a.equal(f.get('sv_client_accounts/v1/totals/all').balanceCents,0);
    const result=await commission(f);
    a.equal(result.status,'generada');a.equal(result.reutilizada,false);
    const before=structuredClone(f.state.sisventas),job=f.get('sv_commission_generation/'+k.sale);
    if(lost){
     const image=structuredClone(f.state);
     await reopen();
     const retry=await service().execute(f.actor,JSON.parse(attempt));
     a.equal(retry.replayed,true);a.equal(retry.currentView,true);
     a.equal(f.commits.length,0);a.deepEqual(f.state,image);
     const totals=f.get('sv_client_accounts/v1/totals/all');
     a.deepEqual([totals.paymentRecords,totals.paidCents,totals.balanceCents],[2,30000,0]);
     a.deepEqual([sale().estadoPago,sale().totalPagado],['pago_total',300]);
     t.diagnostic('Acuse descartado tras un commit. Sesión nueva, mismo comando, cero commits al recuperar.');
    }
    for(const cmd of [first,command])a.equal((await service().execute(f.actor,structuredClone(cmd))).replayed,true);
    a.equal((await commission(f)).reutilizada,true);
    a.deepEqual(f.state.sisventas,before);a.deepEqual(f.get('sv_commission_generation/'+k.sale),job);
    a.deepEqual(f.get('sv_labor_receipts/'+first.id),firstReceipt);
    a.deepEqual(f.get('sv_labor_receipts/'+command.id),lastReceipt);
    a.equal(job.estado,'completada');
    for(const domain of ['gastos','ctaemp/syn_employee_00000','comisiones_generacion']){
     const entries=Object.values(read(domain));
     a.equal(entries.length,1,domain);
     a.deepEqual([entries[0].ventaFbKey,entries[0].monto,entries[0].generacionServidorId],[k.sale,67.5,job.generacionServidorId]);
    }
    a.equal(sale().audit.filter(x=>x.tipo==='comision_generada').length,1);
    a.deepEqual(sale().items,items);a.deepEqual(budget(),origin);
    a.deepEqual([items[0].punit,items[0].costoUnitarioPresupuestado,items[0].costoUnitarioCompra],[100,10,12]);
    a.deepEqual(Object.keys(read('pagos')).sort(),['pago-1','pago-2']);
    t.diagnostic('Comisión única (300 - 30) × 25% = 67,50. Costo recibido 36.');
    return f;
   },complete);
   if(complete){
    await reopen();
    const ot=read('ordenes_trabajo/'+sale().otId),stock=read('inventario_operativo/'+k.product);
    a.deepEqual([sale().estadoInst,sale().totalPagado,sale().costoTotal],['instalado',300,36]);
    a.equal(ot.estado,'completada');a.equal(ot.materiales[0].instalada,3);
    a.equal(Object.keys(ot.remitosEntrega).length,1);
    a.deepEqual([stock.general,stock.enCompra,stock.stockFlowRevision],[0,0,2]);
    a.equal(read('compras_resumen/inventario_operativo/'+k.product).general,0);
    a.deepEqual(Object.keys(read('pagos')).sort(),['pago-1','pago-2']);
    a.deepEqual(Object.values(read('comisiones_generacion')).map(row=>row.monto),[67.5]);
    a.equal(f.get('sv_client_accounts/v1/totals/all/balanceCents'),0);
    a.equal(read('clientes/'+k.client).activo,false);a.deepEqual(budget(),origin);
    a.equal(f.commits.length,0);
    t.diagnostic('Reapertura sin escrituras. Cliente inactivo, saldo cero, dos cobros, una comisión, una OT cerrada y un remito.');
   }
   return;
  }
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
   await reopen();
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

async function commission(f){
 const raw={ref:(p='')=>({key:p.split('/').at(-1),toString:()=> 'https://fixture.invalid/'+p,
  get:async()=>({val:()=>f.get(p)}),orderByChild:field=>({equalTo:value=>({get:async()=>({
   val:()=>Object.fromEntries(Object.entries(f.get(p)||{}).filter(([,r])=>r[field]===value))
  })})})})};
 const db=require('../cotizador/labor-db').createLaborDb({db:raw,guard:f.guard});
 return f.guard.run({uid:'sv-labor-service',mode:'server',operation:'historical-chain-commission'},scope=>
  require('../cotizador/commission-generation').createCommissionGeneration({
   db,beforeCommit:scope.beforeCommit,enabled:true,from:Date.UTC(2026,10,4,14),now:()=>Date.UTC(2026,10,4,17,1)
  }).systemGenerate(f.keys.sale));
}

async function purchase(f,t,other,interrupt,settle,complete=false){
 const {apply}=require('./helpers/labor-ui-flow.cjs');
 const Op=require('../js/core/operational-read-model'),Graph=require('../cotizador/sale-delete-target-index');
 const Shape=require('../cotizador/purchase-exterior-source-shape');
 const k={...f.keys},at=Date.UTC(2026,10,4,16),path='sisventas/ventas/'+k.sale;
 const paid=f.get(path),item=paid.items[0];
 let tree=settle?f.state:structuredClone(f.state),s=tree.sisventas;
 let orderKey,order;
 const {get}=require('./helpers/purchase-order-receipt-persistence.fixture.cjs');
 s.config.stockFlow={schema:1,ready:true,cutId:'trial'};
 if(complete){
  const F=require('../cotizador/sale-financial-dependencies-model');
  const policy=require('../js/core/purchase-action-policy.v1');
  const profile=f.get('sv_chat_roles/'+f.actor.uid);
  a.equal(profile.activo,true);
  for(const kind of ['prepare-sale','confirm'])
   a.equal(policy.allowed({role:profile.rol,permissions:f.get('sv_permisos'),kind}),true,kind);
  const beforePayment=structuredClone(s.pagos),budget=structuredClone(s.presupuestos);
  s.proveedores={prov:{nombre:'Proveedor ficticio',activo:true,pais:'Argentina'}};
  Object.assign(s.productos[k.product],{activo:true,proveedores:[{proveedorKey:'prov',nombre:'Proveedor ficticio',precio:10,disponibilidad:'disponible'}]});
  const fx=await require('./helpers/f8-clean-confirm.cjs').fixture(tree,f.actor.uid,at);
  await fx.run('prepare-sale','f8-prepare-sale',{saleKey:k.sale,expectedHash:F.sourceDigest(paid)});
  const listKey=get(tree,path+'/listaMaterialesId');
  const list=get(tree,'sisventas/listas_materiales/'+listKey);
  a.equal(list.items[0].cantidadComprar,3);
  const confirm={listKey,expectedHash:F.sourceDigest(list)};
  await fx.run('confirm','f8-confirm-sale',confirm);
  await a.rejects(fx.run('confirm','f8-confirm-retry',confirm),{statusCode:409});
  a.deepEqual(fx.writes,['f8-prepare-sale','f8-confirm-sale']);
  orderKey=get(tree,path+'/ordenesCompraIds/0');order=get(tree,'sisventas/ordenes/'+orderKey);
  a.equal(order.total,30);a.equal(order.generacionPendiente,false);
  a.deepEqual(get(tree,'sisventas/pagos'),beforePayment);a.deepEqual(get(tree,'sisventas/presupuestos'),budget);
  a.equal(get(tree,'sv_client_accounts/v1/totals/all/balanceCents'),20000);
  s=tree.sisventas;
  const stock=s.inventario_operativo[k.product];
  a.deepEqual([stock.general,stock.enCompra,stock.stockFlowRevision],[0,3,0]);
  a.equal(Object.hasOwn(stock,'reservado'),false);
  t.diagnostic('Preparación y confirmación con proyecciones, saldo 200, en compra 3, General 0.');
 }else{
 const [planned]=require('../cotizador/purchase-local-order-generation-plan').plan({
  fbKey:'f8-list',ventaFbKey:k.sale,ventaId:paid.id,cliente:paid.cliente,items:[{
   linea:0,productoKey:item.productoKey,codigo:item.cod,descripcion:item.desc,cantidadNecesaria:item.qty,
   cantidadComprar:item.qty,incluir:true,costoUnitario:item.costoUnitarioCompra,origenVentaItem:item,
   proveedorKey:'prov',proveedor:'Proveedor ficticio'}]},{stamp:at,date:paid.fecha,actor:'u'});
 ({fbKey:orderKey,...order}=planned);
 // Local confirmation boundary, without invoking a purchase writer.
 order.generacionPendiente=false;
 Object.assign(s.ventas[k.sale],{ordenesCompraIds:[orderKey],compraEstado:'ordenada'});
 const stock={general:0,enCompra:3,stockFlowRevision:1};
 for(const [domain,key,raw] of [['ordenes',orderKey,order],['inventario_operativo',k.product,stock]]){
  const value={...raw,_svReadRevision:1,_svReadOperation:'issue'};
  apply(tree,{['sisventas/'+domain+'/'+key]:value,['sisventas/compras_resumen/'+domain+'/'+key]:Op.summary(domain,value)});
 }
 const graph=await Graph.prepare(Object.fromEntries(Graph.roots.map(p=>[p,get(tree,p)])),{generation:'f8-graph'});
 apply(tree,{...graph.patch,[Shape.recordPath(path)]:Shape.image(path,s.ventas[k.sale])});
 }
 const actor={uid:'u',name:'Integrante sintético 0',role:'admin',permissionRevision:1,accessVersion:null};
 const ports={capture:()=>actor,current:x=>x===actor,readFresh:async p=>get(tree,p),now:()=>at+1000};
 const recover=!!settle&&k.client!==Chain.keys.client;
 let commits=0;
 const openReceipt=(id,session,extra={})=>require('../js/core/purchase-order-receipt-adapter.v1').create({...ports,
  capture:()=>session,current:x=>x===session,...extra,operationId:()=>id,
  canReceive:x=>x===session&&(!complete||require('../js/core/purchase-action-policy.v1').allowed({role:x.role,permissions:f.get('sv_permisos'),kind:'receipt'})),
  projectSale:require('../js/core/purchase-order-sale-projection.v1').create(),
  compareAndUpdate:async({patch,preconditions,operationId})=>{
   for(const [p,v] of Object.entries(preconditions))a.deepEqual(get(tree,p),v,p);
   if(operationId==='f8rejected'){
    attempts++;
    a.equal(pending.size,1);
    throw Object.assign(Error('Conflicto antes de aplicar'),{code:'SV_OC_RECEIPT_CONFLICT'});
   }
   apply(tree,patch);commits++;
   if(recover)throw Error('Acuse de recepción perdido después de aplicar');
   return {committed:true,operationId};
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
 const api=openReceipt('f8receipt',interrupt?structuredClone(actor):actor,(interrupt||recover)?storage():{});
 if(interrupt)a.equal((await api.resolve(orderKey)).status,'none');
 const handle=await prepare(api);
 if(recover){
  await a.rejects(api.commit(handle),{code:'SV_OC_RECEIPT_UNCONFIRMED'});
  const image=structuredClone(tree);
  a.equal(pending.size,1);a.equal(commits,1);
  const restored=openReceipt('neverResend',structuredClone(actor),storage());
  await a.rejects(prepare(restored),{code:'SV_OC_RECEIPT_UNCONFIRMED'});
  const ack=await restored.resolve(orderKey);
  a.deepEqual([ack.status,ack.recovered,ack.operationId],['committed',true,handle.operationId]);
  a.equal((await restored.resolve(orderKey)).status,'none');
  a.deepEqual(tree,image);
  t.diagnostic('Recepción con acuse perdido. Adaptador recreado, mismo ID, un ingreso.');
 }else a.equal((await api.commit(handle)).status,'committed');
 await a.rejects(api.commit(handle));a.equal(commits,1);
 a.equal(pending.size,0);
 if(settle){
  f=await settle();
  tree=k.client!==Chain.keys.client?f.state:structuredClone(f.state);s=tree.sisventas;
 }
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
 if(complete){
  k.ot=await require('./helpers/f8-ot-commands.cjs').create(f,k);
  a.equal(get(tree,'sisventas/ordenes_trabajo/'+k.ot+'/materiales/0/costoTotalCompra'),36);
 }else{
 const options={sale:sold,saleKey:k.sale,customer:s.clientes[k.client],customerKey:k.client,number:'OT-000001',at:at+2000,user:actor.name};
 const ot=require('../cotizador/ot-sale-create-command').build(options);
 a.equal(ot.ventaId,paid.id);a.equal(ot.ventaFbKey,k.sale);
 a.equal(ot.materiales[0].costoTotalCompra,36);
 for(const list of Object.values(ot.checks))list.fill(true);
 const otPath='sisventas/ordenes_trabajo/'+k.ot;
 apply(tree,{[otPath]:ot,['sisventas/listados_resumen/ordenes_trabajo/'+k.ot]:require('../cotizador/record-list-model').summary('ordenes_trabajo',ot)});
 }
 const otPath='sisventas/ordenes_trabajo/'+k.ot;
 const operations=[];
 const sessionStorage=require('./helpers/cash-storage.cjs').create();
 const otPorts={...ports,
  readConfirmed:async key=>get(tree,'sisventas/ordenes_trabajo/'+key),
  now:()=>at+3000+operations.length,operationId:()=> 'f8ot'+operations.length,isService:Lifecycle.service,
  update:async patch=>{
   apply(tree,patch);operations.push(patch);
   if(recover&&operations.length===1)throw Error('Acuse de entrega perdido después de aplicar');
  }};
 const openOT=()=>require('../js/core/stock-clean-ot-session.v1').create({...otPorts,databaseURL:'https://f8.invalid',sessionStorage});
 let bridge;
 if(recover)bridge=openOT();
 else{
  const adapter=require('../js/core/stock-clean-ot-adapter.v1').create(otPorts);
  bridge=require('../js/core/stock-clean-ot-lifecycle-bridge.v1').create({adapter,readConfirmed:otPorts.readConfirmed});
 }
 const current=()=>({...get(tree,otPath),fbKey:k.ot});
 async function save(kind,draft){
  const before=current(),prepared=await bridge.prepare(before,{kind});
  const task=bridge.save(before,draft,{kind,prepared});
  if(recover&&kind==='delivery'){
   await a.rejects(task,{code:'SV_STOCK_WRITE_UNCONFIRMED'});
   const image=structuredClone(tree);
   a.equal(sessionStorage.length,1);
   bridge=openOT();
   const ack=await bridge.resolve(before);
   a.deepEqual([ack.status,ack.confirmed,ack.ot.fbKey,ack.ot.stockTransition.operationId],['committed',true,k.ot,'f8ot0']);
   a.equal((await bridge.resolve(before)).status,'none');
   a.equal(sessionStorage.length,0);a.equal(operations.length,1);
   a.deepEqual(tree,image);
   t.diagnostic('Entrega con acuse perdido. Sesión OT recreada, una salida y un remito.');
   return;
  }
  const result=await task;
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
 let close,finalSale;
 if(complete){
  const originals=structuredClone(s);
  const result=await require('./helpers/f8-ot-commands.cjs').finish(f,k);
  close={ot:result.ot};finalSale=result.sale;
  for(const domain of ['pagos','cobros_grupos','presupuestos','gastos','comisiones_generacion','ctaemp','inventario_operativo','ordenes'])
   a.deepEqual(s[domain],originals[domain],domain);
  a.equal(finalSale.otId,k.ot);
  t.diagnostic('Alta de OT y cierre por comando, ambas con replay. Checklist real. Una entrega, un remito, cero segundo descuento.');
 }else{
 close=Lifecycle.plan({kind:'close',before:returned,changes:{conformidadCliente:'conforme'},
  sale:sold,others:{[k.ot]:returned},products:s.productos,actor:{...actor,otKey:k.ot},at:new Date(at+5000).toISOString()});
 a.equal(close.ot.estado,'completada');a.equal(close.saleStatus.estadoInst,'instalado');
 a.equal(close.saleStatus.saleKey,k.sale);
 finalSale={...sold,...close.saleChanges};
 }
 a.deepEqual([finalSale.id,finalSale.total,finalSale.totalPagado,finalSale.costoTotal],[paid.id,300,300,36]);
 for(const domain of ['pagos','cobros_grupos','presupuestos'])a.deepEqual(s[domain],f.get('sisventas/'+domain));
 a.deepEqual(tree.sv_labor_receipts,f.state.sv_labor_receipts);
 a.equal(tree.sv_client_accounts.v1.totals.all.balanceCents,0);
 if(other){
  if(settle){
   for(const d of ['gastos','comisiones_generacion','ctaemp'])a.deepEqual(s[d],f.get('sisventas/'+d));
   a.deepEqual(tree.sv_commission_generation,f.state.sv_commission_generation);
   a.deepEqual(finalSale.items,f.get(path).items);
  }
  a.deepEqual(s.clientes.other,other);
  a.deepEqual(Object.keys(s.ordenes_trabajo),[k.ot]);
  a.deepEqual(Object.keys(s.ventas),[k.sale]);
  a.deepEqual(Object.keys(s.ordenes),[orderKey]);
  a.deepEqual(Object.keys(s.presupuestos),[k.budget]);
  a.deepEqual(Object.keys(s.cobros_grupos).sort(),['group-1','group-2']);
  a.equal(tree.sv_client_accounts.v1.totals.all.paidCents,30000);
 }
 if(k.client!==Chain.keys.client){
  // Sólo en los recorridos previos se materializa el cierre del modelo en RAM.
  if(!complete){s.ordenes_trabajo[k.ot]=close.ot;s.ventas[k.sale]=finalSale;}
  a.equal(close.ot.clienteFbKey,k.client);
  await require('./helpers/qa-f8-cash.cjs').close(t,f,k);
  const before=structuredClone(s),root=f.root;
  root.FB_PATHS.clientes='sisventas/clientes';
  root.clientesData=[{...s.clientes[k.client],fbKey:k.client}];
  root.clientesUnificadosIndice=s.clientes_unificados_indice;
  root.SVGuardedWrites=require('../js/core/guarded-writes');
  root.fbOnValue=(ref,next)=>{queueMicrotask(()=>next({val:()=>f.get(ref.path)}));return ()=>{};};
  require('./helpers/app-functions.cjs').load(root,['rolActualNormalizado','esAdmin','esAdministrativo','esAdminOAdministrativo','svCapturarContextoOperacion','svPostventaEsperar','svTransaccionConEstadoActual','toggleActivoCliente']);
  await require('./helpers/f8-cascade.cjs')(t,f,k,false,{normalized:complete});
  const count=f.commits.length,job=structuredClone(tree.sv_commission_generation);
  const priorReceipts=structuredClone(tree.sv_labor_receipts);
  const result=await root.toggleActivoCliente(k.client);
  a.equal(result?.committed,true);a.equal(f.commits.length,count+1);
  before.clientes[k.client].activo=false;
  before.clientes[k.client].activoRevision=1;
  const binding=s.clientes_unificados_indice[k.client],group=s.clientes_unificados[binding.clienteKey];
  const office=group.sedes[binding.sedeKey];
  a.equal(office.activo,false);
  const prior=before.clientes_unificados[binding.clienteKey];
  prior.sedes[binding.sedeKey].activo=false;
  a.ok(Number.isSafeInteger(group.actualizadoEn));prior.actualizadoEn=group.actualizadoEn;
  t.diagnostic('Estado de la sede tras baja de cliente: '+office.activo);
  a.deepEqual(f.state.sisventas,before);
  a.deepEqual(tree.sv_commission_generation,job);
  for(const [id,value] of Object.entries(priorReceipts))a.deepEqual(tree.sv_labor_receipts[id],value);
  const persisted=structuredClone(f.state);
  a.equal((await root.toggleActivoCliente(k.client)).committed,false);
  a.equal(f.commits.length,count+1);a.deepEqual(f.state,persisted);
  await require('./helpers/f8-cascade.cjs')(t,f,k,true,{normalized:complete});
  a.equal(tree.sv_client_accounts.v1.totals.all.balanceCents,0);
 }
 t.diagnostic(JSON.stringify({orderKey,ot:close.ot.id,sale:close.ot.ventaFbKey,cost:finalSale.costoTotal,stock:stockNow().general,status:close.ot.estado}));
}
