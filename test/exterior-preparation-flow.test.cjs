const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const path=require('node:path'),{createRequire}=require('node:module'),sourceRoot=path.resolve(process.env.SV_PURCHASE_SOURCE_ROOT||path.join(__dirname,'..')),load=createRequire(path.join(sourceRoot,'test/exterior-preparation-flow.test.cjs'));
const {calculateDraft}=load('../js/modules/exterior-preparation');
const src=fs.readFileSync(path.join(sourceRoot,'js/modules/purchase-orders.js'),'utf8');
function exteriorClassificationFixture(sale){
 const user={uid:'fictitious-reader'},window={fbAuth:{currentUser:user},currentUserUid:user.uid,fbDB:{},currentRole:'admin',PERMISOS_ROLES:{admin:{indiceRevision:1}},_svOperacionesSesionEpoch:1};
 const ctx={window,saleRef:()=>sale};vm.createContext(ctx);
 function loadSection(start,next){const a=src.indexOf(start),z=src.indexOf(next,a);assert.ok(a>=0&&z>a,'actual classification helper must be present');vm.runInContext(src.slice(a,z),ctx);}
 loadSection('  function captureReadContext()','  function canReadPurchases()');
 loadSection('  var exteriorDraftViews=','  function exteriorCurrentVisible()');
 loadSection('  function exteriorDraftView(','  var exteriorDraftCardObserver=');
 loadSection('  function exteriorDraftStatus(','  function stopExteriorDraftStatuses(');
 loadSection('  function balanceExplicitExteriorList(','  function balanceTieneCompraExterior(');
 return ctx;
}

const c={window:{},safeKey:String,today:()=> '2026-10-02'};vm.createContext(c);vm.runInContext(src.slice(src.indexOf('  function buildPlannedOrders'),src.indexOf('  async function confirmPlannedPurchase')),c);
const make=()=>({parameters:{usd:1000,payment:'USD',shippingInsuredUSD:30,remoteOther:0,revenue:500000,baseline:300000},chosen:'remote',rows:[{key:'A|0|P',productKey:'A',code:'A',qty:1,needed:1,existing:0,agreed:100,method:'exterior',provider:'Exterior',providerKey:'P',baselineUnit:150000},{key:'B|1|L',productKey:'B',code:'B',qty:1,needed:1,existing:0,agreed:80000,method:'local',provider:'Local',providerKey:'L',baselineUnit:150000}],extras:[{productKey:'X',code:'X',qty:1,agreed:100,destination:'stock',provider:'Exterior',providerKey:'P'}]});
const list={fbKey:'LIST',numero:'Lista',ventaFbKey:'SALE',ventaId:'V1',items:[{productoKey:'A',codigo:'A',linea:0,proveedorKey:'P',incluir:true,cantidadNecesaria:1},{productoKey:'B',codigo:'B',linea:1,proveedorKey:'L',incluir:true,cantidadNecesaria:1}]};
test('órdenes mantienen proveedor exterior/local y separan extras sin duplicar gastos',()=>{const s=calculateDraft(make()),orders=c.buildPlannedOrders(list,s);assert.equal(orders.length,3);assert.equal(orders.reduce((sum,o)=>sum+o.total,0),s.result.orderTotal);assert.equal(orders.find(o=>o.origen==='extra_stock').total,115000);assert.equal(orders.find(o=>o.proveedorKey==='L').total,80000);assert.ok(orders.filter(o=>o.origen==='venta').every(o=>o.ventaFbKey==='SALE'));});
test('pedido sólo con stock no genera órdenes vacías',()=>{const d=make();d.extras=[];d.rows.forEach(r=>r.method='stock');const s=calculateDraft(d);assert.equal(c.buildPlannedOrders(list,s).length,0);});
test('cambio de cantidad de venta invalida confirmación',()=>{const s=calculateDraft(make());assert.throws(()=>c.buildPlannedOrders({...list,items:list.items.map(i=>({...i,cantidadNecesaria:0}))},s),/selección|cantidades/);});
test('recepción utiliza ingreso neto canónico para el margen',async()=>{const sale={items:[{codigo:'A',qty:1,costoUnitarioCompra:100}],subtotal:200,total:242};const ctx={window:{SVPurchaseReceiptCosts:load('../js/core/purchase-receipt-costs.v1'),fbDB:{},_rentIngresoNetoVenta:()=>180,fbRef:(_,p)=>p,fbRunTransaction:async(_,fn)=>{const value=fn(sale);return {committed:value!==undefined,snapshot:{val:()=>value}};}}};vm.createContext(ctx);const start=src.indexOf('  function syncSalePurchaseCosts');vm.runInContext(src.slice(start,src.indexOf('  function ',start+12)),ctx);await ctx.syncSalePurchaseCosts({ventaFbKey:'S'},[{item:{codigo:'A'},qty:1,costoUnitarioReal:90}],true);assert.equal(sale.margenPct,50);assert.equal(sale.total,242);});
test('reintentos de creación usan una única preparación SDK por venta',async t=>{const f=await load('./helpers/purchase-sale-preparation-node-fixture.cjs')();t.after(()=>f.close());const first=f.call({fbKey:'sale'},{silent:true}),second=f.call({fbKey:'sale'},{silent:true});assert.equal(first,second);await f.until(()=>f.descriptor()?.phase==='projecting');await f.project();await Promise.all([first,second]);assert.equal(Object.keys(await f.backend.read('sisventas/listas_materiales')).length,1);assert.equal(f.state.lists.length,1);assert.equal(f.attempts.filter(row=>row.request).length,1);assert.equal(f.attempts.filter(row=>!row.request).length,1);assert.deepEqual(f.legacy,[]);});

 test('borrador acotado conserva originales y cierre único aplica costos sin reescribir pagos ni historial',async()=>{
 const f=await load('./helpers/exterior-functional-fixture.cjs').fixture(),ctx=await f.open(),before=structuredClone(f.business),snapshot=structuredClone(f.snapshot);
 await ctx.saveDraft({...snapshot,extras:[]});assert.equal(f.draft().simulator.rows[0].agreed,2);assert.deepEqual(f.business,before);assert.equal(f.commits.length,0);assert.equal(f.business.ventas.S.costoTotal,undefined);
 await ctx.closeExteriorPurchase(snapshot);const sale=f.business.ventas.S;
 assert.equal(sale.costoTotal,200);assert.equal(sale.total,1210);assert.equal(sale.items[0].costoUnitarioCompra,200);assert.equal(sale.items[0].costoUnitarioPresupuestado,500);assert.equal(sale.items[0].punit,1000);assert.equal(sale.items[0].qty,1);
 assert.deepEqual(sale.audit,before.ventas.S.audit);assert.equal(sale.observaciones,'Cambio de otro usuario');assert.deepEqual(sale.pagos,before.ventas.S.pagos);assert.deepEqual(sale.comisionados,before.ventas.S.comisionados);assert.deepEqual(f.business.pagos,before.pagos);assert.deepEqual(f.business.comisiones,before.comisiones);
 assert.equal(f.commits.length,1);assert.equal(f.commits[0].schema,4);assert.equal(f.commits[0].kind,'exterior-close');assert.equal(f.commits[0].receipt.committed,true);assert.equal(f.draft().status,'committed');assert.equal(f.draft().simulator.rows[0].agreed,2);assert.equal(f.business.listas_materiales.L.aplicacionExteriorPendiente,undefined);
 assert.deepEqual(f.calls.map(call=>call.action),['saveDraft','closeExteriorPurchase']);
 });
 test('revisión obsoleta no reemplaza un borrador nuevo ni aplica costos o stock',async()=>{
 const f=await load('./helpers/exterior-functional-fixture.cjs').fixture(),ctx=await f.open(),before=structuredClone(f.business);await ctx.saveDraft(f.snapshot);f.setDraft({...f.draft(),revision:2,operationId:'concurrent_operation',simulator:{...f.snapshot,rows:[{...f.snapshot.rows[0],agreed:4}]}});
 await assert.rejects(ctx.saveDraft({...f.snapshot,rows:[{...f.snapshot.rows[0],agreed:3}]}),/preparación cambió/);assert.deepEqual(f.business,before);assert.equal(f.draft().simulator.rows[0].agreed,4);assert.equal(f.commits.length,0);
 });
 test('guardar preparación no genera marcadores de aplicación ni confirma órdenes',async()=>{
 const f=await load('./helpers/exterior-functional-fixture.cjs').fixture(),ctx=await f.open(),before=structuredClone(f.business);await ctx.saveDraft(f.snapshot);assert.equal(f.draft().simulator.exteriorAppliedAt,undefined);assert.equal(f.draft().simulator.exteriorAppliedBy,undefined);assert.equal(f.draft().status,'draft');assert.deepEqual(f.business,before);assert.equal(f.commits.length,0);assert.deepEqual(f.calls.map(call=>call.action),['saveDraft']);
 });

test('compras de exterior incluye ventas pagadas y pendientes, sin cerrar por pago',()=>{
 const ctx=exteriorClassificationFixture({estadoPago:'pago_total',items:[{origenCompra:'Exterior',costoUnitarioCompra:100}]});
 for(const [name,next] of [['balanceTieneCompraExterior','balancePurchaseTitle'],['balanceFinalizado','balanceIndicadores']]){const start=src.indexOf('  function '+name);vm.runInContext(src.slice(start,src.indexOf('  function '+next,start)),ctx);}
 for(const estadoPago of ['pago_total','pendiente_pago','seniado']){
 const list={estado:'preparacion',estadoPago,simuladorParaguay:{version:6,rows:[{include:true,method:'exterior',providerKey:'supplier',agreed:100,qty:1}],extras:[]}};
 assert.equal(ctx.balanceTieneCompraExterior(list),true);assert.equal(ctx.balanceFinalizado(list),false);
 }
 assert.equal(ctx.balanceTieneCompraExterior({ventaId:'V1'}),false);
});

test('venta genérica no inventa compra ni margen; borrador explícito guardado queda visible sin aplicar costos',()=>{
 const ctx=exteriorClassificationFixture({items:[{cod:'A'}]});
 for(const [name,next] of [['balanceTieneCompraExterior','balancePurchaseTitle'],['balanceIndicadores','balanceTieneCompraExterior']]){const start=src.indexOf('  function '+name);vm.runInContext(src.slice(start,src.indexOf('  function '+next,start)),ctx);}
 const list={simuladorParaguay:{version:6,complete:false,parameters:{},result:{margin:76.85},rows:[{include:true,method:'exterior',qty:1,agreed:''}]}};
 assert.equal(ctx.balanceTieneCompraExterior(list),false);assert.equal(ctx.balanceIndicadores(list),null);
 const candidate={...list,fbKey:'known_sale_list',origen:'venta',estado:'preparacion'};assert.equal(ctx.balanceTieneCompraExterior(candidate),false);assert.equal(ctx.balanceIndicadores(candidate),null);
 ctx.exteriorDraftStatusViews.set(candidate.fbKey,{context:ctx.captureReadContext(),known:true,error:false,status:'draft'});
 assert.equal(ctx.balanceTieneCompraExterior(candidate),true);assert.equal(ctx.balanceIndicadores(candidate),null);
 ctx.window.PERMISOS_ROLES.admin.indiceRevision++;assert.equal(ctx.balanceTieneCompraExterior(candidate),false,'status from a revoked permission context is not current evidence');
});
test('preparación conjunta histórica con precios sigue visible sin aplicar costos nuevos',()=>{
 const ctx=exteriorClassificationFixture({items:[]});const start=src.indexOf('  function balanceTieneCompraExterior');vm.runInContext(src.slice(start,src.indexOf('  function balancePurchaseTitle',start)),ctx);
 const list={origen:'conjunta',sources:[{ventaId:'V1'},{ventaId:'V2'}],simuladorParaguay:{version:4,complete:false,rows:[{include:true,qty:5,providerKey:'flytec',usd:85}]}};
 assert.equal(ctx.balanceTieneCompraExterior(list),true);
 list.simuladorParaguay.rows[0].usd='';assert.equal(ctx.balanceTieneCompraExterior(list),false);
 list.simuladorParaguay.version=6;Object.assign(list.simuladorParaguay.rows[0],{method:'exterior',agreed:85});assert.equal(ctx.balanceTieneCompraExterior(list),true);list.exteriorCanceladoEn=123;assert.equal(ctx.balanceTieneCompraExterior(list),true);assert.equal(ctx.balancePurchaseBucket(list),'discarded');
});

test('proveedor con pesos y cotización histórica conserva referencia USD sin presentarla como lectura directa',()=>{
 const ctx={window:{},providerMaster:()=>({nombre:'COMPRAS PARAGUAY',fbKey:'P'})};vm.createContext(ctx);
 const start=src.indexOf('  function providersFor('),end=src.indexOf('\n  function ',start+12);vm.runInContext(src.slice(start,end),ctx);
 const p=ctx.providersFor({proveedores:[{nombre:'COMPRAS PARAGUAY',precio:198660,dolarUsado:1540}]})[0];
 assert.equal(p.usd,129);assert.equal(p.usdConverted,true);
 const exact=ctx.providersFor({proveedores:[{nombre:'COMPRAS PARAGUAY',precio:198660,dolarUsado:1540,monedaOriginal:'USD',precioOriginal:130}]})[0];
 assert.equal(exact.usd,130);assert.equal(exact.usdConverted,false);
 const absent=ctx.providersFor({proveedores:[{nombre:'COMPRAS PARAGUAY',precio:198660}]})[0];assert.equal(absent.usd,0);
});
