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
async function setup(mode='normal'){
 let t=wire((await capture('linked')).before),stamp=Date.UTC(2026,11,13);
 const now=()=>stamp,readFresh=async p=>get(t,p);
 const actor={uid:'actor',name:'Admin',role:'administrativo',permissionRevision:4,accessVersion:8};
 const role=t.sv_permisos.administrativo;
 role.indiceModulos.ordentrabajo=true;role.acciones.ot={entregarMateriales:true,rendirMateriales:true};
 set(t,'sisventas/productos/product',{service:false,unidad:'Unidad'});
 set(t,ot,{id:'OT-1',stockFlowRevision:2,materiales:[{productoKey:'product',vendida:2,entregada:0,instalada:0}],firma:'original',ventaFbKey:'sale'});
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
 const send=(action,intent)=>server({method:'POST',headers:{authorization:'Bearer synthetic'}},'/v4/purchase/receipt/'+action,{databaseURL,cutId:'fixture-cut',intent});
 const f=await fixture(),src=await require('./purchase-order-sale-projection.test.cjs').fixture();
 const port=Joint.client(async intent=>{
  const r=await send('confirm',intent);a.equal(r.status,200);return {committed:true,operationId:r.body.operationId};
 }).create({current:()=>true,actor:f.options.capture(),cutId:'fixture-cut'});
 const client=Adapter.create({...f.options,...port,now,readFresh,projectSale:Projection.create()});
 const handle=await client.prepare({orderKey:src.orderKey,expectedRevision:src.order._svReadRevision||0,lines:src.lines.map(l=>({...l,expectedItem:t.sisventas.ordenes.order.items[l.index]}))});
 const receipt=await client.commit(handle);
 const intent={operationId:'annul_1',orderKey:'order',expectedHash:F.sourceDigest(get(t,order)),declaration:{kind:'supplier-return',reason:'Salida física al proveedor del saldo disponible',receiptIds:[receipt.operationId],quantities:[{index:0,quantity:1}],custody:'none-affected',priorEffect:'not-reversed'}};
 const isService=(_,p)=>p.service;
 const confirm=Service.create({Adapter:OT,readFresh,isService,now,authenticatedActor:async()=>actor,
  authorize:async({original})=>({allowed:original.id==='OT-1',closed:false}),atomicCommit:async plan=>{
   for(const [p,v] of Object.entries(plan.preconditions))a.deepEqual(get(t,p),v,p);
   apply('delivery',plan.patch);return {committed:true,operationId:plan.operationId};
  }});
 const api=OT.create({joint:Client.create(confirm),readFresh,isService,update:a.fail,current:x=>x===actor,capture:()=>actor,operationId:()=> 'delivery_1',now});
 return {events,get tree(){return t;},async deliver(){
  stamp+=100;
  return api.save(await api.prepare({kind:'delivery',otKey:'ot',expectedRevision:2}),[{rowKey:'0',productKey:'product',quantity:1}]);
 },annul(){stamp+=100;return send('annul',intent);}};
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
for(const mode of ['normal','lost'])test('shared stock: receipt, OT and supplier return '+mode,async()=>{
 const f=await setup(mode);
 await verify(f.tree,11,2,1);
 const sale=structuredClone(f.tree.sisventas.ventas),payments=structuredClone(f.tree.sisventas.pagos);
 const history=structuredClone(get(f.tree,order).recepciones);
 await f.deliver();
 await verify(f.tree,10,3,1);
 const custody=get(f.tree,ot);
 a.equal(custody.materiales[0].entregada,1);
 a.equal(Object.keys(custody.remitosEntrega).length,1);
 a.equal(custody.firma,'original');
 a.equal((await f.annul()).status,200);
 await verify(f.tree,9,4,0);
 a.deepEqual(f.events,[['receipt',1,2],['delivery',2,3],['annul',3,4]]);
 a.deepEqual(get(f.tree,ot),custody);
 a.deepEqual(get(f.tree,order).recepciones,history);
 a.deepEqual(f.tree.sisventas.ventas,sale);
 a.deepEqual(f.tree.sisventas.pagos,payments);
 const after=structuredClone(f.tree);
 a.equal((await f.annul()).body.status,'replay');
 a.deepEqual(f.tree,after);
 a.equal(f.events.length,3);
});
test('missing order edge blocks before submit',async()=>{
 const f=await setup();await f.deliver();
 const path=G.ROOT+'/refs/'+G.image(order,get(f.tree,order)).tokens[0]+'/'+F.digest(order);
 set(f.tree,path,null);
 const before=structuredClone(f.tree);
 a.equal((await f.annul()).status,409);a.deepEqual(f.tree,before);a.equal(f.events.length,2);
});
test('new revision at apply preserves concurrent state and OT',async()=>{
 const f=await setup('stale');await f.deliver();
 const before=structuredClone(f.tree);
 a.equal((await f.annul()).status,503);
 const stock={...get(before,sku),stockFlowRevision:4};
 set(before,sku,stock);set(before,mirror,Op.summary('inventario_operativo',stock));
 a.deepEqual(f.tree,before);a.equal(f.events.length,2);
});
