'use strict';
// One fictitious state shared by current purchase receipt, OT, collection and
// commission services. Real source/Guard/projections; RAM/Auth/fence are fixtures.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createCoordinatedBackend}=require('./coordinated-backend.cjs'),{apply}=require('./labor-ui-flow.cjs'),Guard=require('../../cotizador/labor-guard'),Index=require('../../cotizador/record-list-model');
async function create(){
 const item={cod:'P-FICTICIO',codigo:'P-FICTICIO',productoKey:'p',productoFbKey:'p',qty:3,punit:100,sub:300,costoUnitarioCompra:10,costoTotalCompra:30,costoUnitarioPresupuestado:10,costoTotalPresupuestado:30,costoVersion:1};
 const sale={id:'V-FICTICIA',clienteFbKey:'c',responsableUid:'original-owner',empleadoFbKey:'e',empleado:'Comisionado ficticio',comisionHabilitada:true,otId:'ot',fecha:'2026-10-20',subtotal:300,total:300,iva:0,conIva:false,totalPagado:0,estadoPago:'pendiente_pago',items:[item]};
 const material={cod:item.cod,desc:'Producto ficticio',productoKey:'p',vendida:3,entregada:0,instalada:0,devuelta:0,custodiaActiva:false},ot={id:'OT-FICTICIA',origen:'venta',ventaFbKey:'s',ventaId:sale.id,clienteFbKey:'c',estado:'en_curso',materiales:[material],audit:[]};
 const orderItem={codigo:item.cod,productoKey:'p',descripcion:'Producto ficticio',cantidadOrdenada:3,cantidadRecibida:0,costoUnitario:10},order={numero:'OC-FICTICIA',ventaFbKey:'s',ventaId:sale.id,estado:'ordenada',items:[orderItem],recepciones:[]};
 const f=await createCoordinatedBackend({ventas:{s:sale},pagos:{},ordenes_trabajo:{ot},ordenes:{o:order},productos:{p:{codigo:item.cod,nombre:'Producto ficticio'}},inventario_operativo:{p:{general:4,reservado:5,consumido:0,enCompra:3,_svReadRevision:1,asignaciones:{foreign:{reservado:5,consumido:0}}}},empleados:{e:{nombre:'Comisionado ficticio',activo:true,cargoId:'cargo'}},config:{maxComisionPct:25,comisionesEmpleados:{e:{pct:25}},cargos:{cargo:{comisionPct:25}}},comisiones:{sentinel:{monto:7}}},{saleDeleteRelations:true});
 const set=(p,v)=>apply(f.state,{[p]:v});
 set('sv_client_history',null);set('sv_client_history_config',null);set('sv_sale_financial_dependencies',null);
 set('sv_labor_config',{schema:1,ready:true,writerSchema:2,otLifecycleVersion:1,otDeliveryVersion:1});set('sv_operational_read_config',{schema:1,ready:true,generation:'crossflow-stock'});set('sv_record_list_config',{schema:1,ready:true});
 set('sv_permisos/admin',{indiceVersion:2,indiceRevision:1,indiceModulos:{ordentrabajo:true,detalle:true,ordenes:true,venta:true,cobranzas:true,comisiones:true,empleados:true,gastos:true,ctaemp:true},acciones:{ventas:{corregirCosto:true},ot:{entregarMateriales:true,rendirMateriales:true,corregirMateriales:true},comisiones:{crear:true,aprobar:true}}});
 const list=await require('../../scripts/lib/record-list-activation.cjs').scan(async(p,o)=>o?.shallow?Object.fromEntries(Object.keys(f.get(p)||{}).map(k=>[k,true])):f.get(p));set('sisventas/listados_resumen',list.indexes);
 const Graph=require('../../cotizador/sale-delete-target-index');apply(f.state,(await Graph.prepare(Object.fromEntries(Graph.roots.map(p=>[p,f.get(p)])),{generation:'crossflow-relations'})).patch);
 const requests=[],claims=[];let loseAck=false;
 const wire=require('../../cotizador/labor-rtdb-store').createLaborRtdbStore({databaseURL:'https://fixture.invalid/',accessToken:async()=>'FICTION_ONLY',verifyOTDeliveryFence:async()=>({schema:1,verified:true,canonicalOT:true,inventory:true,rulesDigest:'f'.repeat(64)}),fetchImpl:async(url,options)=>{
  const u=new URL(url);assert.equal(u.origin,'https://fixture.invalid');const p=decodeURIComponent(u.pathname).replace(/^\//,'').replace(/\.json$/,'');requests.push({method:options.method,path:p});
  if(options.method==='GET'){assert(p,'No full database read');let value=f.get(p);if(u.searchParams.has('orderBy')){const field=JSON.parse(u.searchParams.get('orderBy')),equal=JSON.parse(u.searchParams.get('equalTo'));value=Object.fromEntries(Object.entries(value||{}).filter(([,r])=>r?.[field]===equal));}return new Response(JSON.stringify(value));}
  assert.equal(options.method,'PATCH');const patch=JSON.parse(options.body),override=JSON.parse(u.searchParams.get('auth_variable_override'));claims.push(override.token);f.commits.push(structuredClone(patch));apply(f.state,patch);if(loseAck){loseAck=false;throw Error('FICTITIOUS_CROSSFLOW_ACK_LOST');}return new Response('null');
 }});
 for(const method of ['read','readAsUser','query','commit','verifyOTDeliveryFence'])f.store[method]=wire[method];
 const guard=Guard.createLaborGuard({store:f.store,operationalSummaries:true,commercialPages:true,clientAccounts:true,clientHistory:false,saleFinancialDependencies:false,saleDeleteRelations:true,saleDeleteActivity:true,delay:async()=>{}});
 const raw={ref(p=''){
  const live=require('./private-finance-fixtures.cjs').memoryDB(f.state).ref(p);
  return {...live,key:p.split('/').at(-1)||null,toString:()=> 'https://fixture.invalid/'+p,
   orderByChild(field){return {equalTo(value){return {get:async()=>({val:()=>Object.fromEntries(Object.entries(f.get(p)||{}).filter(([,row])=>row?.[field]===value))})};}};}
  };
 }};
 const db=require('../../cotizador/labor-db').createLaborDb({db:raw,guard}),auth={verifyIdToken:async(token,revoked)=>{assert.equal(token,'fixture-token');assert.equal(revoked,true);return {uid:'u'};}},gateway=require('../../cotizador/labor-write-gateway').createLaborWriteGateway({auth,db:raw,guard,store:f.store,enabled:true});
 const lifecycle=require('../../cotizador/ot-lifecycle').createOTLifecycle({db:raw,store:f.store,guard,enabled:true,commercialPages:true,now:()=>1792530000000}),payments=require('../../cotizador/payment-commands').createPaymentCommands({authorize:gateway.authorize,db:raw,guard,store:f.store,enabled:true,now:()=>1792530000000});
 const commercial=require('../../cotizador/commercial-ownership').createCommercialOwnership({db,auth,enabled:true}),commissions=require('../../cotizador/commission-generation').createCommissionGeneration({db,commercial,enabled:true,from:1,now:()=>1792530001000,beforeCommit:fn=>guard.current().beforeCommit(fn)});
 // Reuse the exact existing receipt runner, excluding its browser fixture. Its
 // SDK bridge remains observable; a test must not call it a Guard write.
 const helper=require.resolve('./commercial-partial-chain.cjs'),source=fs.readFileSync(helper,'utf8'),end=source.indexOf('async function fixture('),Module=require('node:module'),extracted=new Module(helper);assert(end>0);extracted.filename=helper;extracted.paths=Module._nodeModulePaths(path.dirname(helper));extracted._compile(source.slice(0,end)+'\nmodule.exports=receivePurchase;',helper);
 const receive=()=>extracted.exports({...f,guard,gateway},order,orderItem);
 const identity={uid:'u',claims:{uid:'u'}},body=(kind,changes,id)=>({id,otKey:'ot',expectedOTHash:Guard.digest(f.get('sisventas/ordenes_trabajo/ot')),kind,changes,action:'Acción ficticia'});
 return {...f,guard,gateway,db,lifecycle,payments,commissions,identity,body,receive,requests,claims,set,loseNextAck:()=>{loseAck=true;},generate:()=>guard.run({uid:'sv-labor-service',mode:'server',operation:'crossflow-generation'},()=>commissions.systemGenerate('s'))};
}
module.exports={create};
