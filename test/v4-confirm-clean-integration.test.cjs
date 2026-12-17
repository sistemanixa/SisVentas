'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {fixture}=require('./helpers/f8-clean-confirm.cjs');
const {createCoordinatedBackend}=require('./helpers/coordinated-backend.cjs');
const {apply}=require('./helpers/labor-ui-flow.cjs');
const F=require('../cotizador/sale-financial-dependencies-model');
const Model=require('../cotizador/purchase-confirmation-plan');
const Op=require('../cotizador/operational-read-model');
const Business=require('../cotizador/purchase-business-planner');
const stamp=Date.UTC(2026,11,17,15);
const stockPath='sisventas/inventario_operativo/p';
function input(existing=0){
 const item={cod:'P',productoKey:'p',qty:3,punit:100,sub:300,costoUnitarioCompra:10,costoTotalCompra:30};
 const sale={id:'V1',cliente:'Ficticio',total:300,subtotal:300,responsableUid:'u',listaMaterialesId:'list',items:[item]};
 const list={numero:'LM1',estado:'preparacion',ventaId:'V1',ventaFbKey:'sale',items:[{
  linea:0,productoKey:'p',codigo:'P',descripcion:'Material',cantidadNecesaria:3,usarExistente:existing,
  cantidadComprar:3-existing,incluir:true,costoUnitario:10,origenVentaItem:item,proveedorKey:'prov',proveedor:'Proveedor'}]};
 return {list,sale};
}
async function open(initial,existing=0){
 const {sale,list}=input(existing);
 const b=await createCoordinatedBackend({ventas:{sale},listas_materiales:{},pagos:{},clientes:{},proveedores:{prov:{nombre:'Proveedor',activo:true}}});
 apply(b.state,{sv_operational_read_config:{schema:1,ready:true},...Op.plan('sisventas/listas_materiales/list',null,list,'seed-list')});
 if(initial!==null)apply(b.state,Op.plan(stockPath,null,initial,'seed-stock'));
 const fx=await fixture(b.state,'u',stamp);
 const body={listKey:'list',expectedHash:F.sourceDigest(b.get('sisventas/listas_materiales/list'))};
 return {...fx,b,body,confirm:()=>fx.run('confirm','confirm-f8',body)};
}
for(const initial of [null,{general:5,enCompra:0,stockFlowRevision:3}])test('V4 alta de OC limpia, recepción única y recuperación de proyecciones '+(initial?'con saldo':'sin registro'),async()=>{
 const f=await open(initial),g=initial?.general??0,rev=initial?.stockFlowRevision??0;
 const {proposal}=await f.confirm(),row=proposal.records.find(r=>r.path.startsWith('sisventas/ordenes/'));
 const key=row.path.split('/').at(-1),order=await f.read(row.path),stock=await f.read(stockPath);
 a.deepEqual([stock.general,stock.enCompra,stock.stockFlowRevision],[g,3,rev]);
 a.equal(order.total,30);a.equal(order.generacionPendiente,false);
 a.equal((await f.read('sisventas/ventas/sale')).compraEstado,'ordenada');
 a.equal(await f.read('sisventas/listas_materiales/list/stockExistenteReservado'),null);
 await a.rejects(f.confirm(),{statusCode:409});
 const receipt={orderKey:key,expectedHash:F.sourceDigest(order),lines:[{index:0,quantity:3,unitCost:12,providerKey:'prov'}]};
 await f.run('receipt','receive-f8',receipt);
 const end=await f.read(stockPath);
 a.deepEqual([end.general,end.enCompra,end.stockFlowRevision],[g+3,0,rev+1]);
 a.equal(await f.read('sisventas/ventas/sale/costoTotal'),36);
 for(const token of ['reservado','asignaciones','rendicionesOT','consumido'])a.equal(Object.hasOwn(end,token),false);
 await a.rejects(f.run('receipt','receive-f8',receipt),{statusCode:409});
 a.deepEqual(f.writes,['confirm-f8','receive-f8']);
});
test('Sólo existencias sin escritura de saldo, con control de revisión y sin reservar',async()=>{
 const f=await open({general:3,enCompra:0,stockFlowRevision:2},3),before=await f.read(stockPath);
 const {approval}=await f.confirm();
 a.ok(Object.values(approval.preconditions).some(r=>r.path===stockPath+'/stockFlowRevision'&&r.value===2));
 a.deepEqual(await f.read(stockPath),before);a.equal(await f.read('sisventas/ordenes'),null);
 a.equal(await f.read('sisventas/ventas/sale/compraEstado'),'cerrada');
});
test('Rechazo de inventario mixto, inválido o insuficiente y cuerpo que intenta elegir modo',async()=>{
 const f=await open({general:2,enCompra:0,stockFlowRevision:1},3);
 const original=structuredClone(f.b.state);
 await a.rejects(f.confirm(),{statusCode:409});a.deepEqual(f.b.state,original);
 const {sale,list}=input(3);
 for(const bad of [{reservado:0},{consumido:0},{rendicionesOT:{}},{asignaciones:{}},{stockFlowRevision:1.5},{stockFlowRevision:-1},{stockFlowRevision:null},{stockFlowRevision:Number.MAX_SAFE_INTEGER},{general:-1},{enCompra:NaN}]){
  const proposal={operationId:'sample',listKey:'list',list,sales:{sale},inventory:{p:{general:4,enCompra:0,stockFlowRevision:1,...bad}},actor:'u',stamp,date:'2026-12-17'};
  a.throws(()=>Model.planClean(proposal),{code:'SV_PURCHASE_CONFIRM_REVIEW'});
 }
 for(const kind of ['confirm','receipt'])for(const forged of [{stockMode:'clean-v1'},{input:{stockMode:'clean-v1'}}]){
  const request={kind,schema:1,operationId:'attempt1',input:f.body,...forged};
  await a.rejects(Business.plan({request,actor:'u',stamp,read:()=>a.fail('antes de leer')}),{code:'SV_PURCHASE_BUSINESS_REVIEW'});
 }
 a.deepEqual(f.writes,[]);
});
test('Un cambio posterior al plan conserva el nuevo valor y no aplica una OC parcial',async()=>{
 const f=await open({general:3,enCompra:0,stockFlowRevision:1});
 const handle=await f.stage('confirm','race-confirm',f.body);
 f.b.state.sisventas.inventario_operativo.p.stockFlowRevision++;
 const image=structuredClone(f.b.state);
 a.throws(handle.commit,/imagen RAM/);a.deepEqual(f.b.state,image);a.deepEqual(f.writes,[]);
});
test('El materializador detecta la revisión cambiada incluso sin destino de inventario',async()=>{
 const f=await open({general:3,enCompra:0,stockFlowRevision:2},3);
 const operationId='existing-only',proposal=await f.plan('confirm',operationId,f.body);
 a.equal(proposal.records.some(row=>row.path===stockPath),false);
 f.b.state.sisventas.inventario_operativo.p.stockFlowRevision++;
 const image=structuredClone(f.b.state);
 await a.rejects(require('../cotizador/purchase-approval-materializer').prepare({
  ...proposal,operationId,actorUid:'u',authority:{role:'admin',permissionRevision:1,accessVersion:null},
  read:f.read,stamp,approvalSchema:2
 }),{code:'SV_PURCHASE_APPROVAL_ORIGINAL'});
 a.deepEqual(f.b.state,image);a.deepEqual(f.writes,[]);
});
test('Identidad, vínculo y existencias acumuladas por SKU antes de emitir órdenes',()=>{
 const {sale,list}=input(3);
 const before={operationId:'f8-confirm',listKey:'list',list,sales:{sale},inventory:{p:{general:3,enCompra:0,stockFlowRevision:2}},actor:'u',stamp,date:'2026-12-17'};
 for(const change of [
  p=>delete p.sales.sale.listaMaterialesId,p=>p.sales.sale.estadoPago='anulada',
  p=>p.list.simuladorParaguay={},p=>p.list.items.push({...list.items[0]}),
  p=>p.inventory.p.operaciones=[],p=>delete p.inventory.p,
  p=>{p.list.items.push({...list.items[0],linea:1});p.sales.sale.items.push({...sale.items[0]});}
 ]){
  const testCase=structuredClone(before);change(testCase);
  a.throws(()=>Model.planClean(testCase),{code:'SV_PURCHASE_CONFIRM_REVIEW'});
 }
 a.deepEqual(Model.planClean(before).inventory,{});
});
test('Una OC limpia no puede recibirse con un saldo sustituido por el formato anterior',async()=>{
 const f=await open(null);await f.confirm();
 const [orderKey,order]=Object.entries(await f.read('sisventas/ordenes'))[0];
 const body={orderKey,expectedHash:F.sourceDigest(order),lines:[{index:0,quantity:3,unitCost:12,providerKey:'prov'}]};
 const stock=f.b.state.sisventas.inventario_operativo.p;
 delete stock.stockFlowRevision;stock.reservado=0;stock.consumido=0;
 const original=structuredClone(f.b.state);
 await a.rejects(f.plan('receipt','receive-bad',body),{code:'SV_PURCHASE_BUSINESS_REVIEW'});
 a.deepEqual(f.b.state,original);a.deepEqual(f.writes,['confirm-f8']);
});
