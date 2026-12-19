'use strict';
const a=require('node:assert/strict');
const {createCoordinatedBackend}=require('./coordinated-backend.cjs');
const {coordinate}=require('./commercial-budget-port.cjs');
const {apply}=require('./labor-ui-flow.cjs');
const H=require('./f8-operator.cjs');
const Command=require('./f8-ot-commands.cjs');
const Graph=require('../../cotizador/sale-delete-target-index');
const storage=m=>({getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)});
const databaseURL='https://purchase-fixture.invalid/';

async function purchase(t,quantity,{technician}={}){
 const row={cod:'P-0',productoFbKey:'p0',pid:'p0',desc:'Producto 0',qty:2,punit:100,sub:200,costoUnitarioCompra:20,costoTotalCompra:40,costoVersion:1,unidad:'Unidad'};
 const sale={cliente:'Cliente ficticio',id:'V-0001',total:242,subtotal:200,iva:42,conIva:true,totalPagado:242,estadoPago:'pago_total',fecha:'2026-11-04',clienteFbKey:'c',responsableUid:'u',items:[row]};
 const payment={ventaFbKey:'s',ventaId:sale.id,monto:242,medio:'Efectivo',fecha:sale.fecha,ts:Date.now()};
 const b=await createCoordinatedBackend({productos:{p0:{codigo:'P-0',nombre:'Producto 0'}},ventas:{s:sale},pagos:{p:payment}},{purchaseLabWithoutHistory:true});
 coordinate(b);H.seed(b);
 b.state.sv_permisos=require('../../js/core/permission-index').build({admin:{bloqueados:[],permitidos:[]}});
 const transport={};
 const {f,kinds}=await H.connect(b,{exposeFunction(name,fn){transport[name]=fn;}},t);
 a.equal(H.needsCoordinator(f.get),false);
 const fbApp={options:{databaseURL}};
 const api=require('../../js/core/purchase-commercial').create({fbApp,fbDB:{app:fbApp},fbAuth:{currentUser:{uid:'u',getIdTokenResult:async()=>({claims:{}})}},
  currentUserUid:'u',currentRole:'admin',currentUser:'Admin ficticio',PERMISOS_ROLES:b.state.sv_permisos,crypto,document:new EventTarget(),
  sessionStorage:storage(new Map()),SVPurchaseActionPolicy:require('../../js/core/purchase-action-policy.v1')});
 api.install({...f.sdk,async update(ref,patch){
  a.equal(ref.path,'');const code=await transport.f8Update(patch);if(code)throw Object.assign(Error(code),{code});
 }});
 const run=async(kind,input,path)=>api.execute(kind,input,await api.capture(path));
 const listKey='venta_s',list='sisventas/listas_materiales/'+listKey;
 await run('prepare-sale',{saleKey:'s'},'sisventas/ventas/s');
 await run('save-materials',{listKey,decisions:[{index:0,include:true,existing:0,providerKey:'fixture',unitCost:20}]},list);
 await run('confirm',{listKey},list);
 const orderKey=f.get('sisventas/ventas/s/ordenesCompraIds/0');
 await run('receipt',{orderKey,lines:[{index:0,quantity,unitCost:22,providerKey:'fixture'}]},'sisventas/ordenes/'+orderKey);
 a.deepEqual(kinds,['prepare-sale','save-materials','confirm','receipt']);
 a.deepEqual(f.errors,[]);a.deepEqual(b.get('sisventas/pagos/p'),payment);
 b.actor=await b.gateway.authorize({method:'POST',url:'/laboral/escritura',headers:{authorization:'Bearer fixture-token'}});
 Object.assign(b.state.sv_labor_config,{otLifecycleVersion:1,otDeliveryVersion:1});
 b.state.sisventas.config.stockFlow={schema:1,ready:true,cutId:'f8-clean-ot'};
 const otKey=await Command.create(b,{sale:'s'});
 // Asignación ficticia previa al recorrido, sin simular la acción del operador.
 if(technician){
  const ot=b.state.sisventas.ordenes_trabajo[otKey];
  ot.tecnico=technician;
  b.state.sisventas.listados_resumen.ordenes_trabajo[otKey]=require('../../cotizador/record-list-model').summary('ordenes_trabajo',ot);
 }
 const graph=await Graph.prepare(Object.fromEntries(Graph.roots.map(p=>[p,b.get(p)])),{generation:'f8-returns'});
 apply(b.state,graph.patch);
 return {tree:structuredClone(b.state),otKey,uid:b.actor.uid};
}

const Adapter=require('../../js/core/stock-clean-ot-adapter.v1');
const Joint=require('../../js/core/v4/ot-joint-session');
const Service=require('../../cotizador/ot-joint-commit-v4');
function connection({readTree,writeTree,otKey,uid,name='Titular ficticio'}){
 const get=p=>structuredClone(p.split('/').reduce((o,k)=>o?.[k],readTree())??null);
 const ot='sisventas/ordenes_trabajo/'+otKey,read=()=>({...get(ot),fbKey:otKey});
 const actor={uid,role:get('sv_chat_roles/'+uid+'/rol'),name,permissionRevision:get('sv_permisos/admin/indiceRevision'),accessVersion:null};
 const writes=[],isService=require('../../cotizador/ot-lifecycle-model').service,readFresh=async p=>get(p);
 const joint=Joint.create(Service.create({Adapter,isService,readFresh,authenticatedActor:async()=>actor,
  authorize:async({original,otKey:key,actor:user})=>({allowed:user.uid===uid&&key===otKey&&original.ventaFbKey==='s'&&user.role==='admin',closed:original.estado==='completada'}),
  atomicCommit:async({preconditions,patch,operationId})=>{
   for(const [p,v] of Object.entries(preconditions))a.deepEqual(get(p),v,p);
   const next=structuredClone(readTree());apply(next,patch);writeTree(next);
   writes.push(operationId);return {committed:true,operationId};
  }}));
 return {actor,writes,isService,readFresh,joint,get,ot,read};
}
module.exports={purchase,databaseURL,storage,connection};
