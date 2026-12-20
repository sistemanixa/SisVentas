'use strict';
// Real client/issuer/Guard/RESTStore/projector; RAM/Auth/SDK transport only.
// This does not evaluate RTDB Rules or certify deployed writer authority.
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const F=require('../../cotizador/sale-financial-dependencies-model'),G=require('../../cotizador/labor-guard'),Graph=require('../../cotizador/sale-delete-target-index'),Operational=require('../../cotizador/operational-read-model'),Pages=require('../../cotizador/commercial-pages-projections'),Accounts=require('../../cotizador/client-account-projections'),Membership=require('../../cotizador/payment-membership-index'),Wire=require('../../js/core/purchase-approved-wire.v1');
const root=path.resolve(__dirname,'../..'),clone=v=>structuredClone(v);
function timestamp(v){if(v&&typeof v==='object'&&v['.sv']==='timestamp')return Date.now();if(Array.isArray(v))return v.map(timestamp);if(v&&typeof v==='object')return Object.fromEntries(Object.entries(v).map(([k,x])=>[k,timestamp(x)]));return v;}
async function create({beforePointRead,databaseOrigin,receiptExclusion,partial=false,financial=false,operatorBackend,nativeProfile,aligned=false,hundred=false,newSku=false,stockMode,standalone=false,history=false,cleanStock=false,failProjection=false,historical=false,loseBusinessAck=false,loseProjectionAck=false,prepareLinked=false}={}){
 const item={codigo:'P',productoKey:'P',cantidadOrdenada:1,cantidadRecibida:0,costoUnitario:12},order={numero:'OC-FIXTURE',estado:historical?'borrador':'ordenada',ventaFbKey:'s',ventaId:'V-0001',items:[item],...(historical?{recepcionPendiente:{id:'historical-journal'}}:{})},sale={...(aligned?{cliente:'Cliente ficticio'}:{}),id:'V-0001',total:100,subtotal:100,iva:0,conIva:false,fecha:'2026-11-01',clienteFbKey:'c',responsableUid:'u',ordenesCompraIds:['o'],items:[{cod:'P',codigo:'P',productoKey:'P',qty:1,punit:100,sub:100,costoUnitarioCompra:12,costoTotalCompra:12,costoUnitarioPresupuestado:12,costoTotalPresupuestado:12,costoVersion:1}]};
 let state={sisventas:{ventas:{s:sale},ordenes:{o:order},inventario_operativo:{P:cleanStock?{enCompra:1,general:10,stockFlowRevision:3,_svReadRevision:6,_svReadOperation:'prior'}:{enCompra:1,reservado:0,general:0}},proveedores:{fixture:{nombre:'Proveedor ficticio',activo:true}},clientes:{c:{nombre:'Cliente ficticio'}},pagos:{},gastos:{},ctaemp:{},comisiones_generacion:{},comisiones:{untouched:{monto:7}}},sv_chat_roles:{u:{activo:true,rol:'admin'}},sv_permisos:{admin:{indiceVersion:2,indiceRevision:1,indiceModulos:{venta:true,detalle:true,ordenes:true,balancecompra:true,cuentacorriente:true},acciones:{ventas:{eliminar:true,corregirCosto:true},ordenes:{eliminar:true}}}},sv_access_resets:{u:{required:false,version:1}},sv_labor_config:{schema:1,ready:true,writerSchema:2},sv_operational_read_config:{schema:1,ready:true},sv_record_list_config:{schema:1,ready:true},sv_purchase_protocol:{config:{schema:1,ready:true,approvalSchema:2}}};
 if(receiptExclusion)state.sv_purchase_protocol.config.receiptExclusion=receiptExclusion;
 if(partial){
  item.cantidadOrdenada=2;
  state.sisventas.inventario_operativo.P.enCompra=2;
  Object.assign(sale.items[0],{qty:2,punit:50,costoTotalCompra:24,costoTotalPresupuestado:24});
 }
 if(standalone){delete state.sisventas.ventas.s;delete order.ventaFbKey;delete order.ventaId;}
 const get=p=>clone(F.normalizeRtdb(G.child(state,G.parts(p)))),set=(p,v)=>{if(operatorBackend)require('./labor-ui-flow.cjs').apply(state,{[p]:v});else state=G.put(state,G.parts(p),clone(v));},apply=patch=>{for(const[p,v]of Object.entries(patch))set(p,v);};
 if(nativeProfile!==undefined){
  state.sv_chat_roles.u.rol='administrativo';
  state.sv_permisos.administrativo=structuredClone(nativeProfile);
 }
 if(hundred){
  for(let i=1;i<100;i++){
   const id='P'+i;
   order.items.push({...item,codigo:id,productoKey:id});
   state.sisventas.inventario_operativo[id]={...state.sisventas.inventario_operativo.P};
  }
 }
 if(newSku){
  state.sisventas.ordenes={};
  if(!prepareLinked)Object.assign(state.sisventas.ventas.s.items[0],{productoKey:'OTHER',codigo:'OTHER',cod:'OTHER'});
  state.sisventas.inventario_operativo={};
  state.sisventas.productos={P:{codigo:'P',nombre:'SKU ficticio nuevo',activo:true}};
  if(prepareLinked){
   delete sale.ordenesCompraIds;
   sale.items[0].desc='SKU ficticio nuevo';
   state.sisventas.productos.P.proveedores=[{proveedorKey:'fixture',nombre:'Proveedor ficticio',precio:12,disponibilidad:'disponible'}];
  }
 }
 if(operatorBackend){
  a.equal(stockMode,'clean-v1');
  a.equal(operatorBackend.get('sv_chat_roles/u/rol'),'admin');
  const {sv_purchase_protocol,sv_operational_read_config,sv_record_list_config}=state;
  state=operatorBackend.state;
  Object.assign(state,{sv_purchase_protocol,sv_operational_read_config,sv_record_list_config});
  state.sv_labor_config.writerSchema=2;
  for(const domain of Operational.domains){
   a.equal(get('sisventas/'+domain),null);
   set('sisventas/compras_resumen/'+domain+'/_svCoverage',{schema:1,ready:true,baselineCount:0,sourceHash:G.digest({})});
  }
 }
 if(!operatorBackend)for(const domain of Operational.domains)for(const[id,row]of Object.entries(get('sisventas/'+domain)||{}))apply(Operational.plan('sisventas/'+domain+'/'+id,null,row,'fixture_seed'));
 if(!operatorBackend)apply({...((await Pages.prepare({sales:standalone?{}:get('sisventas/ventas'),payments:{},owner:()=> 'u',generation:'receipt-pages',nativeCollections:true})).patch),...((await Accounts.prepare({sales:standalone?{}:get('sisventas/ventas'),payments:{},customers:{clients:get('sisventas/clientes'),structures:{},index:{}},owner:()=> 'u',generation:'receipt-accounts'})).patch),...Membership.buildIndex({},{generation:'receipt-membership',ready:true}).patch,sv_commercial_pages_config:{schema:1,ready:true,generation:'receipt-pages',nativeCollectionsReady:true,nativeCollectionsSchema:1},sv_client_accounts_config:{schema:1,ready:true,generation:'receipt-accounts'}});
 apply((await Graph.prepare(Object.fromEntries(Graph.roots.map(p=>[p,get(p)])),{generation:'receipt-graph'})).patch);
 if(financial){
  const sources=Object.fromEntries(['ventas',...F.domains].map(d=>[d,get(d==='sv_commission_generation'?d:'sisventas/'+d)||{}]));
  apply((await F.prepare(sources,{generation:'receipt-financial'})).patch);
 }
 if(history){
  const H=require('../../cotizador/client-history-model');
  apply({...(await H.prepare({records:Object.fromEntries(H.domains.map(d=>[d,get('sisventas/'+d)||{}])),customers:{clients:get('sisventas/clientes'),structures:{},index:{}},owner:()=> 'u',generation:'receipt-history'})).patch,sv_client_history_config:{schema:1,ready:true,generation:'receipt-history',writerSchema:1}});
 }
 const listeners=new Map(),sdkWrites=[],serverWrites=[],claims=[],errors=[],requests=[],beforeBarrierErrors=[];let businessAckLost=false,projectionAckLost=false;
 function emit(){for(const[p,callbacks]of listeners)for(const fn of callbacks)queueMicrotask(()=>{if(callbacks.has(fn))fn({val:()=>get(p)});});}
 const db={ref:p=>({toString:()=> 'http://127.0.0.1:1/'+p,get:async()=>({val:()=>get(p)})})};
 let openReads=0,waves=0;
 function countWave(){
  if(!openReads++)waves++;
  queueMicrotask(()=>openReads--);
 }
 const fetchImpl=async(target,options)=>{const url=new URL(target);a.equal(url.origin,'http://127.0.0.1:1');const p=decodeURIComponent(url.pathname).replace(/^\//,'').replace(/\.json$/,''),override=JSON.parse(url.searchParams.get('auth_variable_override')||'null'),body=options.body===undefined?undefined:JSON.parse(options.body);requests.push({method:options.method,path:p});if(options.method==='GET')countWave();if(options.method==='GET'){beforePointRead?.(p,set);let v=get(p);if(url.searchParams.get('shallow')==='true'&&v&&typeof v==='object')v=Object.fromEntries(Object.keys(v).map(k=>[k,true]));if(url.searchParams.has('orderBy')){const field=JSON.parse(url.searchParams.get('orderBy')),equal=JSON.parse(url.searchParams.get('equalTo'));v=Object.fromEntries(Object.entries(v||{}).filter(([,row])=>field.split('/').reduce((n,k)=>n?.[k],row)===equal));}return new Response(JSON.stringify(v));}a(override?.token,'RESTStore generates the override');if(options.method==='PUT'){a.equal(p,'sv_labor_guard');if(get(p)?.expiresAt>Date.now()||get('sv_labor_receipts/'+body.opId))return new Response('null',{status:403});set(p,body);}else if(options.method==='DELETE'){a.equal(p,'sv_labor_guard');set(p,null);}else{a.equal(options.method,'PATCH');a.equal(p,'');if(failProjection&&override.token.svPurchaseCommercialProjectionOperationId){failProjection=false;throw Error('Projection unavailable');}claims.push(clone(override.token));serverWrites.push({patch:clone(body),actor:clone(override)});apply(body);emit();if(loseProjectionAck&&!projectionAckLost&&override.token.svPurchaseCommercialProjectionOperationId){projectionAckLost=true;throw Error('FICTITIOUS_PROJECTOR_ACK_LOST');}}return new Response('null');};
 const runtime=require('../../cotizador/labor-runtime').createLaborRuntime({db,databaseURL:'http://127.0.0.1:1/?ns=demo-purchase-interleave',accessToken:async()=> 'FICTITIOUS',fetchImpl,enabled:true,operationalSummaries:true,commercialPages:true,clientAccounts:true,clientHistory:false,saleFinancialDependencies:false,dashboardActivity:false,dashboardBudgets:false,dashboardPolicyRenewal:false,saleDeleteRelations:true,saleDeleteActivity:true,saleDeleteEvidenceMode:'targeted',purchaseProjections:true,purchaseCommercialWrites:true,deleteEnvironment:{}});
 // RAM lab fence declaration, not a remote Rules/writer-closure proof.
 runtime.store.saleDeleteFenceReady=true;
 const auth={verifyIdToken:async(token,revoked)=>{a.equal(token,'fixture-token');a.equal(revoked,true);return{uid:'u',svAccessVersion:1};}},gateway=require('../../cotizador/labor-write-gateway').createLaborWriteGateway({auth,db,guard:runtime.guard,store:runtime.store,enabled:true});
 const businessPlan=require('../../cotizador/purchase-business-planner').plan;
 const describe=(stage,error)=>({stage,name:error?.name,code:error?.code,message:error?.message});
 const issuer=require('../../cotizador/purchase-commercial-issuer').create({guard:runtime.guard,store:runtime.store,databaseOrigin,
  planner:async args=>{try{return await businessPlan(stockMode===undefined?args:{...args,stockMode});}catch(error){beforeBarrierErrors.push(describe('planner',error));throw error;}},enabled:true}),projector=require('../../cotizador/purchase-commercial-projector').create({guard:runtime.guard,store:runtime.store,enabled:true});
 const saleDelete=require('../../cotizador/sale-delete-http-adapter').createSaleDeleteHttpAdapter({authorize:gateway.authorize,guard:runtime.guard,store:runtime.store,enabled:true}),review=require('../../cotizador/purchase-draft-delete-policy').create({runtime:()=>({coordinated:true,readOnly:false,commercialPages:true,clientAccounts:true,operationalSummaries:true,saleDeleteRelations:runtime.guard.saleDeleteRelations===true})}),orderDelete=require('../../cotizador/purchase-order-delete').createPurchaseOrderDelete({authorize:gateway.authorize,guard:runtime.guard,store:runtime.store,enabled:true,review});
 let sequence=0,operationId,projectionTask,reach,release;const reached=new Promise(r=>{reach=r;}),released=new Promise(r=>{release=r;});
 const ref=(_db,p='')=>({path:p}),sdk={ref,get:async r=>({val:()=>get(r.path)}),onValue(r,fn){const set=listeners.get(r.path)||new Set();listeners.set(r.path,set);set.add(fn);queueMicrotask(()=>{if(set.has(fn))fn({val:()=>get(r.path)});});return()=>set.delete(fn);},async update(r,patch){a.equal(r.path,'');sdkWrites.push(clone(patch));const request=Object.entries(patch).find(([p])=>p.startsWith('sv_purchase_requests/'));if(request){a.equal(Object.keys(patch).length,1);operationId=request[1].operationId;set(request[0],request[1]);try{await issuer.process(operationId);}catch(error){beforeBarrierErrors.push(describe('issuer',error));throw error;}emit();return;}const approval=get('sv_purchase_approvals/'+operationId);a.deepEqual(patch,Wire.buildPatch(approval),'genuine finite SDK Wire patch');if(get('sv_purchase_receipts/'+operationId))throw Error('RAM_CAS_RECEIPT_EXISTS');for(const record of Object.values(approval.records)){
 if(record.beforePresent===false)a.equal(get(record.path),null,'RAM CAS absent original');
 else a.equal(F.sourceDigest(get(record.path)),record.beforeSourceHash,'RAM CAS original');
}for(const condition of Object.values(approval.preconditions)){const current=get(condition.path);a(condition.present?F.digest(current)===F.digest(condition.value):current===null,'RAM CAS scalar');}apply(Object.fromEntries(Object.entries(patch).map(([p,v])=>[p,timestamp(v)])));emit();reach();projectionTask=(async()=>{await released;return projector.process(operationId);})();projectionTask.catch(e=>errors.push(e));if(loseBusinessAck&&!businessAckLost){businessAckLost=true;throw Error('FICTITIOUS_BUSINESS_ACK_LOST');}}};
 const storage=new Map(),events=new EventTarget(),client={fbDB:{},fbAuth:{currentUser:{uid:'u',getIdTokenResult:async()=>({claims:{svAccessVersion:1}})}},currentUserUid:'u',currentRole:'admin',currentUser:'Admin ficticio',PERMISOS_ROLES:{admin:{indiceRevision:1}},crypto:{subtle:crypto.webcrypto.subtle,randomUUID:()=> 'receipt-interleave-'+(++sequence)},sessionStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},document:{querySelector:()=>null,querySelectorAll:()=>[],getElementById:()=>null,addEventListener:events.addEventListener.bind(events),removeEventListener:events.removeEventListener.bind(events)}};
 require('./purchase-action-ui-fixture.cjs').configure(client,nativeProfile);
 client.fbApp={options:{databaseURL:'https://purchase-fixture.invalid/'}};client.fbDB.app=client.fbApp;
 const sdkCounts={get:0,onValue:0,update:0};
 for(const method of Object.keys(sdkCounts)){
  const call=sdk[method];sdk[method]=(...args)=>{sdkCounts[method]++;return call(...args);};
 }
 const commercial=require('../../js/core/purchase-commercial').create(client);commercial.install(sdk);client.SVPurchaseCommercial=commercial;
 const source=fs.readFileSync(path.join(root,'js/modules/purchase-orders.js'),'utf8').replace(/\r\n/g,'\n');function extract(name){const start=source.search(new RegExp('  (?:async )?function '+name+'\\('));a(start>=0,name);const next=source.slice(start+3).search(/\n  (?:async )?function /);return source.slice(start,next<0?undefined:start+3+next);}
 const snapshots=new Map(),context={window:client,commercialSnapshots:snapshots,state:{orders:[{...get('sisventas/ordenes/o'),fbKey:'o'}]},document:client.document,PATH_ORDERS:'sisventas/ordenes',PATH_LISTS:'sisventas/listas_materiales'};vm.createContext(context);require('./purchase-action-ui-fixture.cjs').install(context,source,nativeProfile);vm.runInContext(['commercialBusy','commercialRun','applyCommercialPending'].map(extract).join('\n'),context);if(!newSku&&!operatorBackend)snapshots.set('sisventas/ordenes/o',await commercial.capture('sisventas/ordenes/o'));
 function reopen(deliver){
  const next=require('../../js/core/purchase-commercial').create({...client});
  next.install({...sdk,async update(r,patch){
   a.equal(r.path,'');a.equal(Object.keys(patch).length,1);
   const [[p,v]]=Object.entries(patch);a.equal(v.kind,'resolve');a.equal(p,'sv_purchase_requests/'+v.operationId);
   sdkWrites.push(clone(patch));set(p,v);await deliver(v.operationId);emit();
  }});
  return next;
 }
 function visibleReceipt(){
  Object.assign(context,{structuredClone,captureReadContext:()=>client,sameReadContext:x=>x===client,closeOrderDetail:()=>{context.state.activeOrder=null;},receiptSession:null,receiptSessionDatabase:null,approvedReceiptInstalled:false});
  const sourceNames=['installApprovedReceiptSession','currentReceiptSession','resolveReceiptForOrder','finishReceipt'];
  vm.runInContext(sourceNames.map(extract).join('\n'),context);
  const order={...get('sisventas/ordenes/o'),fbKey:'o'};context.state.activeOrder=order;
  context.installApprovedReceiptSession({guard:key=>a.equal(key,'o')});
  let message,elapsed;
  client.notify=value=>{message=value;elapsed=performance.now()-start;};
  const start=performance.now();
  return context.finishReceipt(order,[{index:0,qty:1,costoUnitarioReal:20,proveedorKey:'fixture',proveedor:'Proveedor ficticio',item:order.items[0]}]).then(result=>({result,message,elapsed,waves}));
 }
 return{sdkCounts,visibleReceipt,execute:async(kind,input,p)=>commercial.execute(kind,input,kind==="manual-order"?undefined:await commercial.capture(p)),sdk,reopen,issuer,emit,endSession:()=>events.dispatchEvent(new Event('sisventas:session-ended')),get,state:()=>clone(F.normalizeRtdb(state)),runtime,saleDelete,orderDelete,sdkWrites,serverWrites,claims,requests,commercial,reached,errors,beforeBarrier(){
  const approval=operationId?get('sv_purchase_approvals/'+operationId):null;
  return {operationId,approvalStatus:approval?.status,approvalMessage:approval?.message,
   requests:requests.map(({method,path})=>({method,path})),beforeBarrierErrors};
 },get operationId(){return operationId;},get businessAckLost(){return businessAckLost;},get projectionAckLost(){return projectionAckLost;},async close(){release();await projectionTask?.catch(()=>{});listeners.clear();},async project(){release();const result=await projectionTask;emit();return result;},receive(){return context.commercialRun('receipt',{orderKey:'o',lines:(hundred?[0,99]:[0]).map(index=>({index,quantity:1,unitCost:20,providerKey:'fixture'}))},'sisventas/ordenes/o');},async retryProjection(){const before=serverWrites.length,result=await projector.process(operationId);a.equal(serverWrites.length,before);return result;},async replay(){const before=serverWrites.length;await issuer.process(operationId);await projector.process(operationId);a.equal(serverWrites.length,before);},async deleteSale(id='sale-delete-interleave'){return saleDelete.handle({method:'POST',url:'/comerciales/ventas/eliminar',headers:{authorization:'Bearer fixture-token'}},{id,ventaKey:'s',expectedHash:G.digest(get('sisventas/ventas/s'))});},async deleteOrder(id='order-delete-interleave'){return orderDelete.handle({method:'POST',url:'/compras/ordenes/eliminar',headers:{authorization:'Bearer fixture-token'}},{id,orderKey:'o',expectedHash:G.digest(get('sisventas/ordenes/o'))});}};
}
module.exports={create};
