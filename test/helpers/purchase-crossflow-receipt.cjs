'use strict';
// Shared RAM transport only: real client, business planner, materializer, Wire
// and projections. This does not replace native Rules/Guard acceptance tests.
const assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const Commercial=require('../../js/core/purchase-commercial'),F=require('../../cotizador/sale-financial-dependencies-model'),Operational=require('../../cotizador/operational-read-model'),Graph=require('../../cotizador/sale-delete-target-index'),Business=require('../../cotizador/purchase-business-planner'),Materializer=require('../../cotizador/purchase-approval-materializer'),Projection=require('../../cotizador/purchase-commercial-projections');
const {apply}=require('./labor-ui-flow.cjs');
const Permissions=require('../../js/core/permission-index');
module.exports=async function receivePurchase(f,{loseAckBeforeProjection=false}={}){
 const read=async p=>structuredClone(F.normalizeRtdb(f.get(p))),query=async(p,field,value)=>Object.fromEntries(Object.entries(await read(p)||{}).filter(([,row])=>field.split('/').reduce((v,k)=>v?.[k],row)===value));
 for(const domain of Operational.domains)for(const [id,row]of Object.entries(f.state.sisventas[domain]||{}))apply(f.state,Operational.plan('sisventas/'+domain+'/'+id,null,row,'crossflow-seed'));
 apply(f.state,{'sisventas/proveedores/supplier':{nombre:'Proveedor ficticio',activo:true},sv_purchase_protocol:{config:{schema:1,ready:true,approvalSchema:2}}});
 apply(f.state,(await Graph.prepare(Object.fromEntries(await Promise.all(Graph.roots.map(async p=>[p,await read(p)]))),{generation:'crossflow-receipt'})).patch);
 const permissions=Permissions.build({admin:{acciones:{ordenes:{registrarRecepcion:true}}}});
 const initial=structuredClone(f.state.sisventas),sdkPatches=[],requests=[],projectionPatches=[],listeners=new Map(),storage=new Map();
 let ackLost=false,projectionTask,operationId;
 const snapshot=p=>({val:()=>structuredClone(F.normalizeRtdb(f.get(p)))});
 function notify(error){for(const [p,rows]of listeners)for(const row of [...rows])error?row.error(error):row.next(snapshot(p));}
 async function project(id){const result=await Projection.prepare({operationId:id,read});assert(!Object.keys(result.patch).some(p=>p.startsWith('sisventas/')),'projector must not execute business');projectionPatches.push(structuredClone(result.patch));apply(f.state,result.patch);notify();}
 const sdk={ref:(_db,p='')=>p,get:async p=>snapshot(p),onValue(p,next,error){const rows=listeners.get(p)||new Set(),row={next,error};listeners.set(p,rows);rows.add(row);queueMicrotask(()=>{if(rows.has(row))next(snapshot(p));});return()=>rows.delete(row);},async update(root,patch){
  assert.equal(root,'');const entry=Object.entries(patch).find(([p])=>p.startsWith('sv_purchase_requests/'));
  if(entry){assert.equal(Object.keys(patch).length,1);const request=entry[1];requests.push(structuredClone(request));apply(f.state,patch);
   try{const plan=await Business.plan({request,read,query,actor:request.actorUid,stamp:Date.now()}),result=await Materializer.prepare({operationId:request.operationId,actorUid:request.actorUid,authority:{role:'admin',permissionRevision:permissions.admin.indiceRevision,accessVersion:null},...plan,read,stamp:Date.now(),approvalSchema:2});apply(f.state,{['sv_purchase_approvals/'+request.operationId]:result.approval,['sv_purchase_approval_sources/'+request.operationId]:result.privateSource});}
   catch(error){apply(f.state,{['sv_purchase_approvals/'+request.operationId]:{schema:1,operationId:request.operationId,actorUid:request.actorUid,status:'rejected',message:error.message}});}
   notify();return;
  }
  assert.equal(sdkPatches.length,0,'business may commit only once');operationId=patch.sv_purchase_commercial_active;assert.equal(typeof operationId,'string');assert.equal(patch['sv_purchase_receipts/'+operationId].committed,true);
  assert(Object.keys(patch).some(p=>p.startsWith('sisventas/inventario_operativo/p/')));assert(Object.keys(patch).some(p=>p.startsWith('sisventas/ordenes/o/')));assert(Object.keys(patch).some(p=>p.startsWith('sisventas/ventas/s/')));
  sdkPatches.push(structuredClone(patch));for(const [p,v]of Object.entries(patch))apply(f.state,{[p]:v&&v['.sv']==='timestamp'?Date.now():v});notify();
  projectionTask=new Promise((resolve,reject)=>setImmediate(()=>project(operationId).then(resolve,reject)));projectionTask.catch(error=>notify(error));
  if(loseAckBeforeProjection){ackLost=true;assert.equal(f.get('sv_purchase_pending/'+operationId),true);assert.equal(projectionPatches.length,0);throw Error('FICTITIOUS_PURCHASE_ACK_LOST_BEFORE_PROJECTION');}
 }};
 const root={fbDB:{},fbAuth:{currentUser:{uid:'u',getIdTokenResult:async()=>({claims:{}})}},currentUserUid:'u',currentRole:'admin',PERMISOS_ROLES:permissions,crypto:{randomUUID},sessionStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)}};
 root.fbApp={options:{databaseURL:'https://purchase-fixture.invalid/'}};root.fbDB.app=root.fbApp;
 const client=Commercial.create(root);client.install(sdk);const captured=await client.capture('sisventas/ordenes/o'),input={orderKey:'o',lines:[{index:0,quantity:2,unitCost:12,providerKey:'supplier'}]},tick=performance.now();
 try{
  const receipt=await client.execute('receipt',input,captured);await projectionTask;
  assert.equal(receipt.operationId,operationId);assert.equal(ackLost,loseAckBeforeProjection);assert.equal(sdkPatches.length,1);assert.equal(projectionPatches.length,1);assert.equal(requests.length,1);assert.equal(requests[0].operationId,operationId);assert.equal(client.hasPending(),false);assert.equal(f.get('sv_purchase_pending/'+operationId),null);
  const after=structuredClone(f.state.sisventas);await assert.rejects(client.execute('receipt',input,captured),error=>error.code==='SV_PURCHASE_APPROVAL_REJECTED');assert.deepEqual(f.state.sisventas,after);assert.equal(sdkPatches.length,1,'stale capture cannot repeat stock/costs');
  assert.equal(f.get('sisventas/ordenes/o/estado'),'recepcion_parcial');assert.equal(f.get('sisventas/ordenes/o/items/0/cantidadRecibida'),2);assert.equal(f.get('sisventas/ordenes/o/recepciones').length,1);assert.equal(f.get('sisventas/ventas/s/items/0/costoTotalCompra'),24+(initial.ventas.s.items[0].qty-2)*10);assert.equal(f.get('sisventas/ventas/s/items/0/costoTotalPresupuestado'),initial.ventas.s.items[0].qty*10);
  for(const domain of ['pagos','comisiones','gastos','ctaemp','productos'])assert.deepEqual(f.get('sisventas/'+domain),initial[domain]);
  return{initial,receiptMs:performance.now()-tick,commits:f.commits.length,commands:[],sdkPatches,requests,projectionPatches,operationId,ackLost,ackLostBeforeProjection:ackLost,finalAckLost:false,notes:[]};
 }finally{listeners.clear();}
};
