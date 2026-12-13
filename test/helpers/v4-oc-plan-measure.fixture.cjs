'use strict';
const {fixture,set}=require('./purchase-order-receipt-persistence.fixture.cjs');
const {fixture:linked}=require('../purchase-order-sale-projection.test.cjs');
const Adapter=require('../../js/core/purchase-order-receipt-adapter.v1'),Projection=require('../../js/core/purchase-order-sale-projection.v1'),Joint=require('../../js/core/v4/receipt-joint'),Service=require('../../cotizador/purchase-receipt-joint-v4'),G=require('../../cotizador/sale-delete-target-index'),Operational=require('../../js/core/operational-read-model'),F=require('../../cotizador/sale-financial-dependencies-model');
async function capture(kind,configure){
 const f=await fixture(),t=f.tree,plans=[];
 if(configure)await configure(f);
 if(kind==='linked'){
  const src=await linked(),marker=t.sisventas.config.stockFlow;Object.assign(t,structuredClone(src.state));set(t,'sisventas/config/stockFlow',marker);
  for(const c of src.changes){const [,domain,key]=c.path.split('/');if(domain!=='ventas')set(t,'sisventas/compras_resumen/'+domain+'/'+key,Operational.summary(domain,c.before));}
  f.request={orderKey:src.orderKey,expectedRevision:src.order._svReadRevision||0,lines:src.lines};
 }else{
  const graph=await G.prepare(Object.fromEntries(G.roots.map(r=>[r,r==='sisventas/ordenes'?t.sisventas.ordenes:null])),{generation:'fixture-generation'});for(const [p,v]of Object.entries(graph.patch))set(t,p,v);
 }
 set(t,'sv_chat_roles/actor',{activo:true,rol:'administrativo'});set(t,'sv_permisos/administrativo',{indiceVersion:2,indiceRevision:4,indiceModulos:{ordenes:true},acciones:{ordenes:{registrarRecepcion:true,anularRecepcion:true}}});set(t,'sv_access_resets/actor',{version:8});
 const options={Adapter,Joint,Projection,readFresh:f.options.readFresh,now:f.options.now,authenticatedActor:async()=>({uid:'actor',claims:{uid:'actor',svAccessVersion:8}}),atomicCommit:async p=>{const before=structuredClone(t),ack=await f.options.compareAndUpdate(p);plans.push({plan:structuredClone(p),before,after:structuredClone(t)});return ack;}};
 const confirm=Service.create(options),port=Joint.client(confirm).create({current:()=>true,actor:f.options.capture(),cutId:'fixture-cut'}),adapter=Adapter.create({...f.options,...port,projectSale:Projection.create()});
 const receipt=await adapter.commit(await adapter.prepare(f.request));
 if(kind==='annul'){
  const order=t.sisventas.ordenes[f.orderKey];await Service.cancellation({...options,now:()=>300})({operationId:'annul1',orderKey:f.orderKey,expectedHash:F.sourceDigest(order),declaration:{kind:'incorrect-entry',reason:'Ingreso erróneo declarado',receiptIds:[receipt.operationId],quantities:[{index:0,quantity:1}],custody:'none-affected',priorEffect:'not-reversed'}});
 }
 return plans.at(-1);
}
module.exports={capture};
