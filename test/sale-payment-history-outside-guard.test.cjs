'use strict';
// Sólo archivos de prueba del repositorio. Reutilizar semillas sin registrar
// los tests originales ni crear rutas activas.
const {test}=require('node:test'),a=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const H=require('../cotizador/sale-payment-history-projection');
const I=require('../cotizador/payment-membership-index');
const {apply}=require('./helpers/labor-ui-flow.cjs');
const {check}=require('../cotizador/sale-payment-history-invalidation');
function load(file,end,result){
 const src=fs.readFileSync(require.resolve('./'+file+'.test.cjs'),'utf8').replaceAll('\r\n','\n');
 const at=src.indexOf('\n'+end);
 a.ok(at>0,file);
 return vm.compileFunction(src.slice(0,at)+'\nreturn '+result,['require'])(require);
}
// El receptor del ensayo no modifica un lote ya emitido. La falta de un
// destino de retiro obliga a detenerse, aunque los precios sigan intactos.
function verify(patch){
 const delta=H.invalidate(patch);
 for(const [p,v]of Object.entries(delta))check(patch[p]===v);
 return Object.keys(delta);
}
test('Exterior, el cierre cambia venta y debe verificar su retiro antes de admitir la vía directa',async()=>{
 const {fixture,Wire}=load('purchase-exterior-direct-wire','function set(', '{fixture,Wire}');
 const f=await fixture(),{patch}=await Wire.build(f.args);
 const before=structuredClone(patch),required=H.ROOT+'/current/S/complete';
 a.deepEqual(H.invalidate(patch),{[required]:false});
 a.equal(Object.hasOwn(patch,required),false);
 a.throws(()=>verify(patch),{code:'SV_HISTORY_REVIEW'});
 a.deepEqual(patch,before);
});
test('Conversión experimental, retiro condicional en el único lote y recibo reutilizado',async()=>{
 const {fixture,req}=load('budget-sale-command-v4',"test('single commit",'{fixture,req}');
 for(const on of [false,true]){
  const {b,body,cmd,restart}=await fixture({guardOptions:{salePaymentHistory:on}});
  const result=await cmd.execute(req,body);
  const flag=H.ROOT+'/current/ppto_demo/complete',p=b.commits[0];
  a.equal(p[flag],on?false:undefined);
  if(on)a.deepEqual(verify(p),[flag]);
  else a.throws(()=>verify(p),{code:'SV_HISTORY_REVIEW'});
  a.deepEqual(await restart().resolve(req,body),result);
  a.equal(b.commits.length,1);
 }
});
test('Política de borrador de OC enlazada produce venta y requiere retiro del guard separado',()=>{
 const Policy=require('../cotizador/purchase-draft-delete-policy');
 const input={order:{fbKey:'O',estado:'borrador',ventaFbKey:'s',items:[{productoKey:'P',cantidadOrdenada:2,cantidadRecibida:0}]},
  inventoryByKey:{P:{general:5,enCompra:2,stockFlowRevision:1}},sale:{id:'V',ordenesCompraIds:['O'],totalPagado:20}};
 const {patch}=Policy.plan(input);
 a.equal(patch['sisventas/ventas/s'].totalPagado,20);
 a.equal(patch['sisventas/inventario_operativo/P'].general,5);
 a.equal(patch['sisventas/inventario_operativo/P'].enCompra,0);
 a.deepEqual(H.invalidate(patch),{[H.ROOT+'/current/s/complete']:false});
 a.throws(()=>verify(patch),{code:'SV_HISTORY_REVIEW'});
 delete input.order.ventaFbKey;
 a.deepEqual(verify(Policy.plan(input).patch),[]);
});
test('Eliminación local con tres ventas, dos ajenas, retira cobertura y restaura la imagen exacta',async t=>{
 const {make,sales,local}=load('local-admin-delete-v4','for(const scope of','{make,sales,local}');
 const data=make();sales(data);
 const payments=data.row('pagos'),salesMap=data.row('ventas'),tree={};
 apply(tree,I.buildIndex(payments,{ready:true,generation:'demo-versions'}).patch);
 Object.assign(data.seed.originals,H.prepare({sales:salesMap,payments,index:tree.sv_labor_indexes.paymentRefs_v1}));
 const {db}=await local(t,data),old=db.inspect().raw;
 const preview=await db.prepare(data.target),result=await db.confirm(preview);
 a.equal(result.status,'committed');
 const h=db.inspect().raw[H.ROOT];
 a.equal(h.coverage.ready,false);a.equal(h.coverage.saleCount,2);
 for(const k of ['records','current']){
  a.equal(h[k].second,undefined);
  for(const id of ['first','other'])a.deepEqual(h[k][id],old[H.ROOT][k][id]);
 }
 a.deepEqual(await db.confirm(preview),result);
 a.equal((await db.restore({id:preview.id,receiptHash:result.receipt.hash})).status,'restored');
 a.deepEqual(db.inspect().raw,old);
});

for(const operation of ['delete','cancel'])test('Comando de Compras con guard independiente, operación '+operation,async()=>{
 const {createLaborGuard,digest}=require('../cotizador/labor-guard');
 const {createCoordinatedBackend}=require('./helpers/coordinated-backend.cjs');
 const {createPurchaseOrderDelete}=require('../cotizador/purchase-order-delete');
 const Policy=require('../cotizador/purchase-draft-delete-policy');
 for(const on of [false,true]){
  const order={estado:'borrador',ventaFbKey:'s',items:[{productoKey:'p',cantidadOrdenada:2,cantidadRecibida:0}]};
  const sale={id:'V-demo',fecha:'2026-12-01',responsableUid:'u',ordenesCompraIds:['O'],total:50,totalPagado:20};
  const data={ordenes:{O:order},inventario_operativo:{p:{general:7,enCompra:2,stockFlowRevision:1}},
   ventas:{s:sale},pagos:{initial:{ventaFbKey:'s',monto:20}}};
  if(operation==='cancel'){
   order.estado='recibida';
   order.items[0].cantidadRecibida=2;
   data.inventario_operativo.p={general:7,enCompra:0,reservado:2,asignaciones:{s:{reservado:2}}};
   Object.assign(sale,{subtotal:50,costoTotal:24,items:[{productoKey:'p',qty:2,cantidadCompraReal:2,
    costoTotalCompra:24,costoUnitarioCompra:12,costoTotalPresupuestado:14,costoUnitarioPresupuestado:7}]});
  }
  const b=await createCoordinatedBackend(data,{purchaseLabWithoutHistory:true});
  apply(b.state,{sv_operational_read_config:{ready:true,schema:1},'sv_labor_config/writerSchema':2,
   'sv_permisos/admin':{indiceVersion:2,indiceRevision:1,indiceModulos:{ordenes:true},acciones:{ordenes:{eliminar:true}}},
   ...H.prepare({sales:data.ventas,payments:data.pagos,index:b.get(I.INDEX_ROOT)})});
  const options={operationalSummaries:true,commercialPages:true,clientAccounts:true,saleDeleteRelations:true};
  const guard=createLaborGuard({...options,store:b.store,salePaymentHistory:on});
  const review=Policy.create({operation,runtime:()=>({...options,coordinated:true,readOnly:false})});
  const api=createPurchaseOrderDelete({operation,guard,store:b.store,authorize:b.gateway.authorize,enabled:true,review});
  const req={method:'POST',headers:{authorization:'Bearer fixture-token'}};
  const body={id:'purchase-delete-fiction',orderKey:'O',expectedHash:digest(order)};
  if(operation==='cancel'){
   body.operation='cancel';
   await a.rejects(api.handle(req,body),{statusCode:403,message:/permiso para corregir el costo/});
   a.equal(b.commits.length,0);
   a.equal(b.get(H.ROOT+'/current/s/complete'),true);
   a.equal(b.get('sisventas/ventas/s/costoTotal'),24);
   apply(b.state,{'sv_permisos/admin/indiceModulos/detalle':true,'sv_permisos/admin/indiceRevision':2});
  }
  await api.handle(req,body);
  await api.handle(req,body);
  a.equal(b.commits.length,1);
  const flag=H.ROOT+'/current/s/complete';
  if(operation==='cancel'){
   a.equal(b.get('sisventas/ordenes/O/estado'),'cancelada');
   a.equal(b.get('sisventas/ventas/s/costoTotal'),14);
   a.equal(b.get('sisventas/inventario_operativo/p/general'),7);
  }else a.equal(b.get('sisventas/ordenes/O'),null);
  a.equal(b.get('sisventas/ventas/s/compraEstado'),'preparacion');
  a.equal(b.get('sisventas/ventas/s/totalPagado'),20);
  a.equal(b.get(flag),!on);
  if(on)a.deepEqual(verify(b.commits[0]),[flag]);
  else a.throws(()=>verify(b.commits[0]),{code:'SV_HISTORY_REVIEW'});
 }
});

test('Cobros admite el candidato 1001 pero la proyección no lo publica parcialmente',async t=>{
 const {createBackend}=require('./helpers/labor-ui-flow.cjs');
 const {createLaborGuard}=require('../cotizador/labor-guard');
 const {createPaymentCommands}=require('../cotizador/payment-commands');
 const {create}=require('../cotizador/sale-payment-history-rebuild-local');
 const sales={s:{id:'V1',responsableUid:'u',total:2000,totalPagado:1000}};
 const payments=Object.fromEntries(Array.from({length:1000},(_,i)=>['p'+i,{ventaFbKey:'s',monto:1}]));
 const b=createBackend({ventas:sales,pagos:payments});
 apply(b.state,I.buildIndex(payments,{generation:'test-limit-index',ready:true}).patch);
 apply(b.state,H.prepare({sales,payments,index:b.get(I.INDEX_ROOT)}));
 const guard=createLaborGuard({store:b.store,salePaymentHistory:true,salePaymentHistorySequence:true});
 const db={ref:p=>({get:async()=>({val:()=>b.get(p)})})};
 const commands=createPaymentCommands({authorize:b.gateway.authorize,db,store:b.store,enabled:true,guard});
 const actor={uid:'u',claims:{uid:'u'}};
 const body={kind:'registrar',id:'payment-limit-one',opciones:{grupoPago:'payment_1001',montoTotal:1,
  solicitudes:[{ventaFbKey:'s',pagoKey:'next',monto:1,pago:{fecha:'2026-12-01'}}]}};
 let attempts=0;
 const api=create({commands,source:{kind:'exclusive-local-v1',readExclusive(){
  return {exclusive:true,guard:b.get('sv_labor_guard'),databaseId:'demo',sessionId:'x',actorUid:'u',authorized:true,
   permissionRevision:1,revision:b.commits.length,complete:true,receipt:b.get('sv_labor_receipts/'+body.id),
   previous:b.get(H.ROOT),sales:b.get('sisventas/ventas'),payments:b.get('sisventas/pagos'),index:b.get(I.INDEX_ROOT)};
 },commitExclusive(){attempts++;throw Error('No se debe intentar publicar');}}});
 const result=await api.execute(actor,body);
 a.equal(result.committed,true);a.equal(result.historyStatus,'pending');a.equal(attempts,0);
 a.equal(b.get(I.COVERAGE_PATH).sequence,1);
 a.equal(b.get(H.ROOT+'/coverage').sequence,0);
 a.equal(b.get(H.ROOT+'/records/s/paymentHistory/count'),1000);
 a.equal(b.get('sisventas/ventas/s/totalPagado'),1001);
 a.throws(()=>H.prepare({sales:b.get('sisventas/ventas'),payments:b.get('sisventas/pagos'),index:b.get(I.INDEX_ROOT)}),{code:'SV_HISTORY_REVIEW'});
 a.equal((await api.resolve(actor,body)).historyStatus,'pending');
 a.equal(b.commits.length,1);a.equal(attempts,0);
 t.diagnostic(JSON.stringify({candidates:1001,business:b.commits.length,published:attempts}));
});
for(const count of [8999,9000])test('Límite efectivo de destinos con '+count+' ventas',async t=>{
 const {setup,request,u}=load('sale-payment-history-rebuild-local',"test('Registro y",'{setup,request,u}');
 const f=setup({extra:count-1}),previous=f.get(H.ROOT);
 const r=await f.api.execute(u,request());
 const size=Buffer.byteLength(JSON.stringify({sales:f.get('sisventas/ventas'),payments:f.get('sisventas/pagos'),
  index:f.get(I.INDEX_ROOT),previous}));
 a.ok(size<8*1024*1024);
 a.equal(r.committed,true);a.equal(r.historyStatus,count===8999?'ready':'pending');
 a.equal(f.commits.length,1);a.equal(f.get('sisventas/ventas/s/totalPagado'),50);
 const paths=Object.keys(f.state.writes[0]||{}).length;
 a.equal(paths,count===8999?17999:0);
 t.diagnostic(JSON.stringify({sales:count,inputBytes:size,projectedPaths:paths,business:f.commits.length}));
});
