'use strict';
// Full HTTP / native BusinessAuth / gateway / Guard / RESTStore. Memory is only
// the RTDB/Auth transport boundary; this is not a Rules or writer-closure proof.
const http=require('node:http'),path=require('node:path'),{createRequire}=require('node:module'),a=require('node:assert/strict');
async function create({sourceRoot=path.resolve(__dirname,'../..'),input={},mode='indexed',claimDelete=false,offlineClaim=false,offlinePaymentHistory=false}={}){
 if(!['indexed','live-originals','targeted'].includes(mode))throw TypeError('Unknown sale-delete lab mode');
 const live=mode==='live-originals',targeted=mode==='targeted',withoutHistory=live||targeted;
 const at=createRequire(path.join(sourceRoot,'cotizador/index.js')),Guard=at('./labor-guard'),Financial=at('./sale-financial-dependencies-model');
 const originals={ventas:{sale:{id:'V-LAB-0001',fecha:'2026-11-26',clienteFbKey:'client',responsableUid:'u',presupuestoFbKey:'budget',subtotal:100,total:100,items:[{cod:'LAB',qty:1,punit:100,costoUnitarioCompra:20}]}},pagos:{payment:{ventaFbKey:'sale',monto:20,fecha:'2026-11-26'}},ordenes_trabajo:{ot:{id:'OT-LAB-1',ventaFbKey:'sale',clienteFbKey:'client',responsableUid:'u'}},presupuestos:{budget:{id:'P-LAB-1',ventaGeneradaId:'V-LAB-0001',clienteFbKey:'client',responsableUid:'u',items:[{qty:1,costo:20}],audit:[]}},clientes:{client:{id:'C-LAB',nombre:'Ficticio'}},gastos:{},ctaemp:{},comisiones_generacion:{},comisiones:{unrelated:{monto:7,estado:'aprobada'}},stock:{unrelated:{cantidad:9}},comprobantesVenta:{unrelated:{cae:'FAKE-FISCAL',ventaConciliadaFbKey:'other'}},...input};
 const indexedClaim=offlineClaim&&mode==='indexed';
 // El reclamo desvinculado sin autor no adquiere al administrador de la prueba.
 const historyOwner=(row,domain)=>at('./commercial-ownership').owner(row,domain,[])||'';
 const prepared=await at('../test/helpers/coordinated-backend.cjs').createCoordinatedBackend(originals,indexedClaim?{historyOwner}:{});let state=prepared.state;
 const get=p=>structuredClone(Guard.child(state,Guard.parts(p))),set=(p,v)=>{state=Guard.put(state,Guard.parts(p),structuredClone(v));};
 set('sv_usuarios',{profile:{uid:'u',nombre:'Admin ficticio',rol:'admin',activo:true}});set('sv_chat_roles',{u:{activo:true,rol:'admin',nombre:'Admin ficticio'}});set('sv_access_resets/u',{required:false,version:'lab-v1'});
 set('sv_permisos/admin',{indiceVersion:2,indiceRevision:1,indiceModulos:{venta:true,detalle:true,presupuesto:true,cobranzas:true,ordentrabajo:true,cuentacorriente:true},acciones:{ventas:{eliminar:true},ot:{eliminar:true}}});set('sv_labor_config',{schema:1,ready:true,writerSchema:2});
 async function prepareFinancial(){const sources={ventas:get('sisventas/ventas'),gastos:get('sisventas/gastos'),ctaemp:get('sisventas/ctaemp'),comisiones_generacion:get('sisventas/comisiones_generacion'),sv_commission_generation:get('sv_commission_generation')||{}};const result=await Financial.prepare(sources,{generation:'delete-http-lab-financial'});for(const [p,v]of Object.entries(result.patch))set(p,v);return result;}
 if(withoutHistory){set('sv_client_history',null);set('sv_client_history_config',null);set('sv_sale_financial_dependencies',null);}
 else await prepareFinancial();
 let TargetIndex;
 async function prepareTargetIndex(){
  TargetIndex||=at('./sale-delete-target-index');const result=await TargetIndex.prepare(Object.fromEntries(TargetIndex.roots.map(p=>[p,get(p)])),{generation:'delete-http-lab-targeted'});at('../test/helpers/labor-ui-flow.cjs').apply(state,result.patch);return result;
 }
 if(targeted||indexedClaim){
  const RecordList=at('./record-list-model');set('sv_record_list_config',{schema:1,ready:true});for(const domain of RecordList.domains)for(const[id,row]of Object.entries(get('sisventas/'+domain)||{}))set(RecordList.index+'/'+domain+'/'+id,RecordList.summary(domain,row));
  await prepareTargetIndex();
 }
 const calls=[],commits=[],httpCalls=[],authCalls=[],adminReads=[],control={revoked:false,loseAck:false,beforeRead:null};
 const fetchImpl=async(target,options)=>{
  const url=new URL(target);a.equal(url.origin,'http://127.0.0.1:1');a.equal(url.searchParams.get('ns'),'demo-sale-delete-native-http-lab');const p=decodeURIComponent(url.pathname).slice(1,-5),override=JSON.parse(url.searchParams.get('auth_variable_override')||'null'),body=options.body===undefined?undefined:JSON.parse(options.body),call={method:options.method,path:p,override:structuredClone(override),query:url.searchParams.has('orderBy'),shallow:url.searchParams.get('shallow')==='true',requestBytes:Buffer.byteLength(url.pathname+url.search)+Buffer.byteLength(options.body||''),responseBytes:4};calls.push(call);
  if(options.method==='GET'){await control.beforeRead?.(p);let value=get(p);if(url.searchParams.get('shallow')==='true'&&value!==null&&typeof value==='object')value=Object.fromEntries(Object.keys(value).map(key=>[key,true]));if(url.searchParams.has('orderBy')){const field=JSON.parse(url.searchParams.get('orderBy')),equal=JSON.parse(url.searchParams.get('equalTo'));value=Object.fromEntries(Object.entries(value||{}).filter(([,row])=>row?.[field]===equal));}call.responseBytes=Buffer.byteLength(JSON.stringify(value));return new Response(JSON.stringify(value));}
  a(override?.token,'Native Store must generate every write override');
  if(options.method==='PUT'){a.equal(p,'sv_labor_guard');const current=get(p);if(current?.expiresAt>Date.now()||get('sv_labor_receipts/'+body.opId))return new Response('null',{status:403});set(p,body);}
  else if(options.method==='DELETE'){a.equal(p,'sv_labor_guard');set(p,null);}
  else if(options.method==='PATCH'){a.equal(p,'');commits.push({patch:structuredClone(body),override:structuredClone(override),before:structuredClone(state)});for(const [destination,value]of Object.entries(body))set(destination,value);}
  else a.fail('Unexpected native Store method');return new Response('null');
 };
 const db={ref:p=>({toString:()=> 'http://127.0.0.1:1/'+p,get:async()=>{const value=get(p);adminReads.push({path:p,responseBytes:Buffer.byteLength(JSON.stringify(value))});return{val:()=>value};}})};
 const firebaseAuth={verifyIdToken:async(token,checkRevoked)=>{authCalls.push({checkRevoked});a.equal(checkRevoked,true);if(token!=='FICTITIOUS_DELETE_LAB'||control.revoked)throw Error('Fixture Auth rejected');return{uid:'u',svAccessVersion:'lab-v1'};}};
 const businessAuth=at('./user-access').createBusinessAuth(firebaseAuth,db);
 if(offlinePaymentHistory){
  a.ok(offlineClaim&&claimDelete);
  const H=at('./sale-payment-history-projection'),I=at('./payment-membership-index');
  const sales=get('sisventas/ventas'),payments=get('sisventas/pagos')||{};
  const {apply}=at('../test/helpers/labor-ui-flow.cjs');
  apply(state,H.prepare({sales,payments,index:get(I.INDEX_ROOT)}));
 }
 const runtime=at('./labor-runtime').createLaborRuntime({...(offlinePaymentHistory?{salePaymentHistory:true}:{}),db,databaseURL:'http://127.0.0.1:1/?ns=demo-sale-delete-native-http-lab',accessToken:async()=>'FIXTURE_ONLY',fetchImpl,enabled:true,commercialPages:true,clientAccounts:true,clientHistory:!withoutHistory,operationalSummaries:true,saleFinancialDependencies:!withoutHistory,saleDeleteActivity:true,...(live?{saleDeleteEvidenceMode:'live-originals'}:{}),...(targeted?{saleDeleteEvidenceMode:'targeted',saleDeleteRelations:true}:indexedClaim?{saleDeleteRelations:true}:{})});
 a.equal(typeof runtime.store.saleDeleteFinancialEvidence,'function');
 // Explicit lab preparation declarations; not evidence of deployed Rules/closure.
 runtime.store.saleDeleteFenceReady=true;
 const gateway=at('./labor-write-gateway').createLaborWriteGateway({auth:businessAuth,db,guard:runtime.guard,store:runtime.store,enabled:true});
 const Adapter=at(claimDelete?'./claim-delete-http-adapter':'./sale-delete-http-adapter'),adapter=(claimDelete?Adapter.create:Adapter.createSaleDeleteHttpAdapter)({authorize:gateway.authorize,guard:runtime.guard,store:runtime.store,enabled:true});
 if(offlineClaim===true){
  a.equal(claimDelete,true);
  const request=command=>adapter.handle({method:'POST',url:Adapter.PATH,headers:{authorization:'Bearer FICTITIOUS_DELETE_LAB'}},command);
  return {get,set,commits,request};
 }
 const server=http.createServer(async(req,res)=>{try{const url=new URL(req.url,'http://localhost');if(url.pathname!==Adapter.PATH){res.writeHead(404);res.end('{}');return;}let raw='';for await(const chunk of req){raw+=chunk;if(Buffer.byteLength(raw)>2048)throw Object.assign(Error('Fixture body limit'),{statusCode:413});}const body=JSON.parse(raw);httpCalls.push({method:req.method,path:url.pathname,body:structuredClone(body)});const reply=await adapter.handle(req,body);if(control.loseAck){control.loseAck=false;res.writeHead(503,{'Content-Type':'application/json'});res.end(JSON.stringify({ok:false,code:'FIXTURE_POSTCOMMIT_ACK_LOST'}));return;}res.writeHead(reply.statusCode,reply.headers);res.end(JSON.stringify(reply.body));}catch(error){res.writeHead(error.statusCode||503,{'Content-Type':'application/json'});res.end(JSON.stringify({ok:false,code:error.code||'LAB_FAILURE'}));}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port;
 const body=()=>{const sale=get('sisventas/ventas/sale');delete sale.fbKey;return{id:'delete-http-lab-operation',ventaKey:'sale',expectedHash:Guard.digest(sale)};};
 const metrics=()=>{const reads=calls.filter(c=>c.method==='GET'),roots=reads.filter(c=>/^sisventas\/[^/]+$/.test(c.path)),rootCounts={};for(const call of roots)rootCounts[call.path]=(rootCounts[call.path]||0)+1;return{storeGets:reads.length,pointGets:reads.filter(c=>!c.query&&!/^sisventas\/[^/]+$/.test(c.path)).length,collectionReads:roots.length,queries:reads.filter(c=>c.query).length,rootCounts,adminPointReads:adminReads.length,responseJsonBytes:calls.reduce((sum,c)=>sum+c.responseBytes,0)+adminReads.reduce((sum,c)=>sum+c.responseBytes,0),requestModelBytes:calls.reduce((sum,c)=>sum+c.requestBytes,0),businessCommits:commits.length,commitJsonBytes:commits.reduce((sum,c)=>sum+Buffer.byteLength(JSON.stringify(c.patch)),0),financialPatchPaths:commits.reduce((sum,c)=>sum+Object.keys(c.patch).filter(p=>p.startsWith(Financial.ROOT+'/')).length,0)};};
 return{get,set,prepareFinancial,prepareTargetIndex,TargetIndex,control,calls,commits,httpCalls,authCalls,adminReads,metrics,runtime,gateway,adapter,body,Financial,request:async command=>{const response=await fetch(base+Adapter.PATH,{method:'POST',headers:{authorization:'Bearer FICTITIOUS_DELETE_LAB','Content-Type':'application/json'},body:JSON.stringify(command)});return{status:response.status,body:await response.json()};},close:async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}};
}
module.exports={create};
