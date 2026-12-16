'use strict';
const assert=require('node:assert/strict'),crypto=require('node:crypto');
const {fixture:store,set}=require('./purchase-order-receipt-persistence.fixture.cjs');
const {fixture:linked}=require('../purchase-order-sale-projection.test.cjs');
const Adapter=require('../../js/core/purchase-order-receipt-adapter.v1'),Projection=require('../../js/core/purchase-order-sale-projection.v1'),Joint=require('../../js/core/v4/receipt-joint'),Service=require('../../cotizador/purchase-receipt-joint-v4'),Session=require('../../js/core/v4/receipt-annul-session'),Operational=require('../../js/core/operational-read-model');
const clone=v=>structuredClone(v);
async function fixture({received=true,partialTrial=false}={}){
 const f=await store(),src=await linked({partialTrial}),tree=f.tree,marker=clone(tree.sisventas.config.stockFlow);
 Object.assign(tree,clone(src.state));set(tree,'sisventas/config/stockFlow',marker);
 for(const row of src.changes){const [,domain,key]=row.path.split('/');if(domain!=='ventas')set(tree,'sisventas/compras_resumen/'+domain+'/'+key,Operational.summary(domain,row.before));}
 set(tree,'sisventas/proveedores/provider',{nombre:'Proveedor',activo:true});
 set(tree,'sv_chat_roles/actor',{activo:true,rol:'administrativo'});
 set(tree,'sv_permisos/administrativo',{indiceVersion:2,indiceRevision:4,indiceModulos:{ordenes:true},acciones:{ordenes:{registrarRecepcion:true,anularRecepcion:true}}});
 set(tree,'sv_access_resets/actor',{version:8});
 // Actual commercial capture still checks this protocol before taking the
 // read-only original snapshot. Its legacy writer is never admitted here.
 set(tree,'sv_purchase_protocol/config',{schema:1,ready:true,approvalSchema:2});
 const options={Adapter,Joint,Projection,readFresh:f.options.readFresh,now:()=>200,authenticatedActor:async()=>({uid:'actor',claims:{uid:'actor',svAccessVersion:8}}),atomicCommit:f.options.compareAndUpdate};
 const receive=Service.create(options),port=Joint.client(receive).create({current:()=>true,actor:f.options.capture(),cutId:'fixture-cut'});
 const adapter=Adapter.create({...f.options,...port,projectSale:Projection.create()});
 const receipt=received?await adapter.commit(await adapter.prepare({orderKey:'order',expectedRevision:2,lines:src.lines})):null;
 const before=clone(tree),cache=new Map();let calls=0,request=null,hold=false,release,applied;
 const written=new Promise(r=>applied=r),storage={getItem:k=>cache.get(k)??null,setItem:(k,v)=>cache.set(k,v),removeItem:k=>cache.delete(k)};
 const cancel=Service.cancellation({...options,now:()=>300,atomicCommit:async r=>{const ack=await f.options.compareAndUpdate(r);applied();if(hold)await new Promise(resolve=>release=resolve);return ack;}});
 const ports={databaseId:'demo_db',cutId:'fixture-cut',capture:f.options.capture,current:f.options.current,storage,operationId:()=> 'ui-annul-1',now:()=>300,digestText:async text=>crypto.createHash('sha256').update(text).digest('hex'),readFresh:f.options.readFresh,sendIntent:async b=>{calls++;request=clone(b);return cancel(JSON.parse(JSON.stringify(b)));}};
 return {f,tree,before,receipt,cache,storage,ports,written,sendReceipt:receive,createSession:extra=>Session.create({...ports,...extra}),read:p=>f.options.readFresh(p),get calls(){return calls;},get request(){return request;},holdAck:()=>hold=true,releaseAck:()=>{assert.ok(release,'No held ACK');release();},lostAck:()=>f.mode('lost')};
}
module.exports={fixture};
