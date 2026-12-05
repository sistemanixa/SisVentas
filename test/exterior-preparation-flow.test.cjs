const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {calculateDraft}=require('../js/modules/exterior-preparation');
const src=fs.readFileSync('js/modules/purchase-orders.js','utf8');
const c={window:{},safeKey:String,today:()=> '2026-10-02'};vm.createContext(c);vm.runInContext(src.slice(src.indexOf('  function buildPlannedOrders'),src.indexOf('  async function confirmPlannedPurchase')),c);
const make=()=>({parameters:{usd:1000,payment:'USD',shippingInsuredUSD:30,remoteOther:0,revenue:500000,baseline:300000},chosen:'remote',rows:[{key:'A|0|P',productKey:'A',code:'A',qty:1,needed:1,existing:0,agreed:100,method:'exterior',provider:'Exterior',providerKey:'P',baselineUnit:150000},{key:'B|1|L',productKey:'B',code:'B',qty:1,needed:1,existing:0,agreed:80000,method:'local',provider:'Local',providerKey:'L',baselineUnit:150000}],extras:[{productKey:'X',code:'X',qty:1,agreed:100,destination:'stock',provider:'Exterior',providerKey:'P'}]});
const list={fbKey:'LIST',numero:'Lista',ventaFbKey:'SALE',ventaId:'V1',items:[{productoKey:'A',codigo:'A',linea:0,proveedorKey:'P',incluir:true,cantidadNecesaria:1},{productoKey:'B',codigo:'B',linea:1,proveedorKey:'L',incluir:true,cantidadNecesaria:1}]};
test('órdenes mantienen proveedor exterior/local y separan extras sin duplicar gastos',()=>{const s=calculateDraft(make()),orders=c.buildPlannedOrders(list,s);assert.equal(orders.length,3);assert.equal(orders.reduce((sum,o)=>sum+o.total,0),s.result.orderTotal);assert.equal(orders.find(o=>o.origen==='extra_stock').total,115000);assert.equal(orders.find(o=>o.proveedorKey==='L').total,80000);assert.ok(orders.filter(o=>o.origen==='venta').every(o=>o.ventaFbKey==='SALE'));});
test('pedido sólo con stock no genera órdenes vacías',()=>{const d=make();d.extras=[];d.rows.forEach(r=>r.method='stock');const s=calculateDraft(d);assert.equal(c.buildPlannedOrders(list,s).length,0);});
test('cambio de cantidad de venta invalida confirmación',()=>{const s=calculateDraft(make());assert.throws(()=>c.buildPlannedOrders({...list,items:list.items.map(i=>({...i,cantidadNecesaria:0}))},s),/selección|cantidades/);});
test('recepción utiliza ingreso neto canónico para el margen',async()=>{const sale={items:[{codigo:'A',qty:1,costoUnitarioCompra:100}],subtotal:200,total:242};const ctx={window:{SVPurchaseReceiptCosts:require('../js/core/purchase-receipt-costs.v1'),fbDB:{},_rentIngresoNetoVenta:()=>180,fbRef:(_,p)=>p,fbRunTransaction:async(_,fn)=>{const value=fn(sale);return {committed:value!==undefined,snapshot:{val:()=>value}};}}};vm.createContext(ctx);const start=src.indexOf('  function syncSalePurchaseCosts');vm.runInContext(src.slice(start,src.indexOf('  function ',start+12)),ctx);await ctx.syncSalePurchaseCosts({ventaFbKey:'S'},[{item:{codigo:'A'},qty:1,costoUnitarioReal:90}],true);assert.equal(sale.margenPct,50);assert.equal(sale.total,242);});
test('reintentos de creación usan una única preparación SDK por venta',async t=>{const f=await require('./helpers/purchase-sale-preparation-node-fixture.cjs')();t.after(()=>f.close());const first=f.call({fbKey:'sale'},{silent:true}),second=f.call({fbKey:'sale'},{silent:true});assert.equal(first,second);await f.until(()=>f.descriptor()?.phase==='projecting');await f.project();await Promise.all([first,second]);assert.equal(Object.keys(await f.backend.read('sisventas/listas_materiales')).length,1);assert.equal(f.state.lists.length,1);assert.equal(f.attempts.filter(row=>row.request).length,1);assert.equal(f.attempts.filter(row=>!row.request).length,1);assert.deepEqual(f.legacy,[]);});

test('aplicación acotada mantiene historial antiguo y rechaza preparación obsoleta',async()=>{
 const chain=await require('./helpers/purchase-planned-flow.cjs')({listas_materiales:{L:{estado:'preparacion',ventaFbKey:'S'}},ventas:{S:{subtotal:1000,total:1210,observaciones:'Cambio de otro usuario',audit:{antiguo:{accion:'Venta editada'}},items:[{cod:'A',qty:1,costoUnitarioCompra:500}]}},proveedores:{P:{activo:true,nombre:'P'}}});
 const paths=[],Snapshot=require('../js/core/purchase-source-snapshot.v1'),Operational=require('../cotizador/operational-read-model'),Graph=require('../cotizador/sale-delete-target-index');
 function put(path,value){let node=chain.state,keys=path.split('/');for(const k of keys.slice(0,-1))node=node[k]??={};if(value===null)delete node[keys.at(-1)];else node[keys.at(-1)]=structuredClone(value);}
 const ctx={structuredClone,JSON,Number,Object,Error,PATH_LISTS:'sisventas/listas_materiales',materialListLocked:l=>l.estado==='cerrada',detail:async(path,id)=>({...chain.get(path+'/'+id),fbKey:id}),commercialRun:async(kind,input)=>{paths.push(kind);return chain.commit(kind,input);},window:{currentUserUid:'fixture_admin',fbDB:{},SVPurchaseSourceSnapshot:Snapshot,SVGuardedWrites:{equal:require('../js/core/guarded-writes').equal},fbRef:(_,p)=>p}};
 ctx.window.SVOperationalWrites={purchaseTransaction:async(path,fn)=>{paths.push(path);const before=chain.get(path),after=fn(structuredClone(before));for(const [p,v]of Object.entries(Operational.plan(path,before,after,'fixture_list_edit')))put(p,v);for(const [p,v]of Object.entries((await Graph.prepare(Object.fromEntries(Graph.roots.map(p=>[p,chain.get(p)])),{generation:'fixture-draft-edit'})).patch))put(p,v);return{committed:true};}};
 vm.createContext(ctx);const start=src.indexOf('  async function savePreparationAndSaleCosts');vm.runInContext(src.slice(start,src.indexOf('  function watchMaterialProjection',start)),ctx);
 const list={...chain.get('sisventas/listas_materiales/L'),fbKey:'L'},snapshot={version:6,complete:true,exteriorAppliedAt:123,parameters:{usd:100},rows:[{code:'A',sourceLine:0,needed:1,existing:0,method:'exterior',agreed:2,providerKey:'P',provider:'P'}],extras:[]};
 await ctx.savePreparationAndSaleCosts(list,{...snapshot,exteriorAppliedAt:null,extras:[{code:'EXTRA',qty:1,agreed:164}]},{});assert.equal(paths[0],'sisventas/listas_materiales/L');assert.equal(chain.get('sisventas/listas_materiales/L').simuladorParaguay.extras[0].code,'EXTRA');assert.equal(chain.get('sisventas/ventas/S').costoTotal,undefined);
 await ctx.savePreparationAndSaleCosts(list,snapshot,{});const sale=chain.get('sisventas/ventas/S');assert.equal(sale.costoTotal,200);assert.equal(sale.total,1210);assert.deepEqual(sale.audit.antiguo,{accion:'Venta editada'});const entries=Object.values(sale.audit);assert.equal(entries.length,2);assert.match(entries[1].accion,/Compra exterior aplicada/);assert.equal(sale.observaciones,'Cambio de otro usuario');assert.equal(chain.get('sisventas/listas_materiales/L').simuladorParaguay.rows[0].agreed,2);assert.equal(chain.commits.length,1);assert.equal(chain.get('sisventas/listas_materiales/L').aplicacionExteriorPendiente,undefined);
 const stale=structuredClone(list);chain.state.sisventas.listas_materiales.L.simuladorParaguay.rows[0].agreed=4;await assert.rejects(ctx.savePreparationAndSaleCosts(stale,{...snapshot,rows:[{...snapshot.rows[0],agreed:3}]},{}),/Otro usuario/);assert.equal(chain.get('sisventas/ventas/S').costoTotal,200);assert.equal(chain.commits.length,1);
});

test('aplicar exterior permite guardar sin cambios y sin confirmar órdenes',async()=>{
 const text=fs.readFileSync('js/modules/exterior-preparation.js','utf8'),start=text.indexOf('    function draftSnapshot(');
 let saved,confirmed=false;const ctx={projectionPending:false,projectionError:false,closed:false,refreshSaveState:()=>{},busy:false,frozen:false,dirty:false,status:'',owner:'u',cleanState:'same',editState:()=> 'same',render:()=>({rows:[{method:'exterior',qty:1,providerKey:'P',agreed:10}],parameters:{usd:1000},complete:false}),d:{saved:{}},root:{currentUserUid:'u',currentUser:'Prueba'},ctx:{save:async s=>{saved=s},confirm:async()=>{confirmed=true}},num:v=>Number(v)||0,copy:structuredClone,el:{isConnected:true,contains:()=>false},document:{body:{},activeElement:null},current:()=>true,blocked:()=>ctx.projectionPending||ctx.projectionError,Date,Object,Error};
 vm.createContext(ctx);vm.runInContext(text.slice(start,text.indexOf('    function close(',start)),ctx);await ctx.save(false,true);
 assert.ok(saved.exteriorAppliedAt);assert.equal(saved.exteriorAppliedBy,'u');assert.equal(confirmed,false);assert.match(ctx.status,/aplicada/);
 saved=null;ctx.projectionPending=true;await ctx.save(false,true);assert.equal(saved,null);ctx.projectionPending=false;ctx.projectionError=true;await ctx.save(true);assert.equal(saved,null);assert.equal(confirmed,false);
});

test('compras de exterior incluye ventas pagadas y pendientes, sin cerrar por pago',()=>{
 const ctx={window:{},saleRef:()=>({estadoPago:'pago_total',items:[{origenCompra:'Exterior',costoUnitarioCompra:100}]})};vm.createContext(ctx);
 for(const [name,next] of [['balanceTieneCompraExterior','balancePurchaseTitle'],['balanceFinalizado','balanceIndicadores']]){const start=src.indexOf('  function '+name);vm.runInContext(src.slice(start,src.indexOf('  function '+next,start)),ctx);}
 for(const estadoPago of ['pago_total','pendiente_pago','seniado']){
 const list={estado:'preparacion',estadoPago,simuladorParaguay:{version:6,rows:[{include:true,qty:1}],extras:[]}};
 assert.equal(ctx.balanceTieneCompraExterior(list),true);assert.equal(ctx.balanceFinalizado(list),false);
 }
 assert.equal(ctx.balanceTieneCompraExterior({ventaId:'V1'}),true);
});

test('borrador exterior sin costos aplicados no aparece y no calcula margen válido',()=>{
 const ctx={window:{},saleRef:()=>({items:[{cod:'A'}]})};vm.createContext(ctx);
 for(const [name,next] of [['balanceTieneCompraExterior','balancePurchaseTitle'],['balanceIndicadores','balanceTieneCompraExterior']]){const start=src.indexOf('  function '+name);vm.runInContext(src.slice(start,src.indexOf('  function '+next,start)),ctx);}
 const list={simuladorParaguay:{version:6,complete:false,parameters:{},result:{margin:76.85},rows:[{include:true,method:'exterior',qty:1,agreed:''}]}};
 assert.equal(ctx.balanceTieneCompraExterior(list),false);assert.equal(ctx.balanceIndicadores(list),null);
});
test('preparación conjunta histórica con precios sigue visible sin aplicar costos nuevos',()=>{
 const ctx={window:{},saleRef:()=>({items:[]})};vm.createContext(ctx);const start=src.indexOf('  function balanceTieneCompraExterior');vm.runInContext(src.slice(start,src.indexOf('  function balancePurchaseTitle',start)),ctx);
 const list={origen:'conjunta',sources:[{ventaId:'V1'},{ventaId:'V2'}],simuladorParaguay:{version:4,complete:false,rows:[{include:true,qty:5,providerKey:'flytec',usd:85}]}};
 assert.equal(ctx.balanceTieneCompraExterior(list),true);
 list.simuladorParaguay.rows[0].usd='';assert.equal(ctx.balanceTieneCompraExterior(list),false);
 list.simuladorParaguay.version=6;Object.assign(list.simuladorParaguay.rows[0],{method:'exterior',agreed:85});assert.equal(ctx.balanceTieneCompraExterior(list),true);list.exteriorCanceladoEn=123;assert.equal(ctx.balanceTieneCompraExterior(list),false);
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
