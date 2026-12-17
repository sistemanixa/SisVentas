'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),crypto=require('node:crypto');
const {readActiveApp}=require('./active-app');
const {createLaborGuard}=require('../../cotizador/labor-guard');
const {createLaborWriteGateway}=require('../../cotizador/labor-write-gateway');
const Index=require('../../cotizador/labor-index');
const active=readActiveApp();
const copy=value=>value==null?null:structuredClone(value);
const at=(root,path)=>path.split('/').filter(Boolean).reduce((value,key)=>value&&Object.hasOwn(value,key)?value[key]:null,root)??null;
function apply(root,patch){for(const [path,value]of Object.entries(patch)){const keys=path.split('/'),last=keys.pop();let node=root;for(const key of keys){if(!Object.hasOwn(node,key)||!node[key]||typeof node[key]!=='object')Object.defineProperty(node,key,{value:{},enumerable:true,configurable:true,writable:true});node=node[key];}if(value===null)delete node[last];else Object.defineProperty(node,last,{value:copy(value),enumerable:true,configurable:true,writable:true});}}
function load(context,names){const source=active.source;for(const name of names){const expression=new RegExp('^(?:async )?function '+name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\(', 'm'),match=expression.exec(source);assert.ok(match,'Función activa: '+name);const tail=source.slice(match.index+match[0].length),next=/\n(?:async )?function [\w$]+\(/.exec(tail),chunk=source.slice(match.index,next?match.index+match[0].length+next.index:source.length);vm.runInContext(chunk,context,{filename:active.filename+':'+name});}}
function createBackend(initial={},options={}){
 const state={sisventas:{empleados:{e:{nombre:'Persona ficticia',activo:true,cargoId:'c'}},gastos:{},ctaemp:{e:{}},ventas:{v:{id:'V-FICTICIA',fbKey:'v',comisionHabilitada:true,subtotal:2000,costoTotal:1000}},haberes:{},config:{maxComisionPct:10,cargos:{c:{valorHora:100}}},sentinel:{privado:'Conservar'},...copy(initial)},sv_labor_config:{ready:true,schema:1},sv_chat_roles:{u:{activo:true,rol:'admin'}}};
 apply(state,Index.buildIndex(state.sisventas));let sequence=0,hook=null,rejectPatch=null,returnCapability={ok:true,revision:'fixture-real',saleReturn:{version:1,enabled:false}};const capabilityCalls=[];
 const reads=[],commits=[],commands=[],direct=[],tokens={u:{uid:'u',name:'Titular ficticio',passwordAccessVersion:1}};
 if(options.secondCommercialActor===true){tokens.v={uid:'v',name:'Segundo ficticio',passwordAccessVersion:1};state.sv_chat_roles.v={activo:true,rol:'admin'};}
 const store={
  async exists(path){reads.push(['exists',path]);return at(state,path)!==null;},
  async read(path){assert.notEqual(path,'sisventas','No descargar la base completa');reads.push(['server',path]);return copy(at(state,path));},
  async readAsUser(path,actor){assert.ok(tokens[actor.uid]);reads.push(['user',path]);return copy(at(state,path));},
  async query(path,field,value){
   const expense=path==='sisventas/gastos';
   if(!expense)assert.match(path,/^sisventas\/ctaemp\/[^/.#$\[\]\x00-\x1f\x7f]+$/,'Consulta de comisión limitada a una cuenta');
   assert.ok((expense?['empleadoId','empleadoFbKey']:['ventaFbKey','ventaId']).includes(field),'Sólo vínculos exactos');
   assert.ok(typeof value==='string'||(expense||field==='ventaId')&&typeof value==='number'&&Number.isFinite(value));
   reads.push(['query',path,field,value]);return copy(Object.fromEntries(Object.entries(at(state,path)||{}).filter(([,row])=>row&&row[field]===value)));
  },
  async acquire(lease){assert.equal(state.sv_labor_guard??null,null);state.sv_labor_guard=copy(lease);},
  async commit(patch,lease,actor){assert.equal(state.sv_labor_guard?.fence,lease.fence);assert.ok(lease.expiresAt>Date.now());if(actor.mode!=='server')assert.equal(state.sv_chat_roles[actor.uid]?.activo,true);else assert.equal(actor.uid,'sv-labor-service');assert.equal(patch.sv_labor_guard,null);assert.ok(patch['sv_labor_receipts/'+lease.opId]);if(rejectPatch)await rejectPatch(patch,actor);commits.push(copy(patch));apply(state,patch);},
  async abort(lease){if(state.sv_labor_guard?.fence===lease.fence)delete state.sv_labor_guard;}
 };
 const guard=createLaborGuard({store,saleDeleteRelations:options.saleDeleteRelations===true,saleDeleteActivity:options.saleDeleteActivity===true,saleFinancialDependencies:true,operationalSummaries:true,commercialPages:options.coordinated===true,clientAccounts:options.coordinated===true,clientHistory:options.coordinated===true&&options.purchaseLabWithoutHistory!==true,uuid:()=> 'fixture-guard-'+(++sequence),delay:async()=>{}}),auth={verifyIdToken:async(token,revoked)=>{assert.equal(revoked,true);if(tokens.v&&token==='fixture-second')return tokens.v;assert.equal(token,'fixture-token');return tokens.u;}},db={ref:path=>({get:async()=>({val:()=>copy(at(state,path))})})};
 const gateway=createLaborWriteGateway({auth,db,store,guard,enabled:true});
 const payment=require('../../cotizador/bonus-payment').createBonusPayment({authorize:gateway.authorize,db,store,guard,enabled:true,expense:true,now:()=>Date.parse('2026-10-20T15:00:00Z')});
 const adjustment=require('../../cotizador/expense-payment-adjustment').createExpensePaymentAdjustment({authorize:gateway.authorize,store,guard,enabled:true});
 function page(){
  const nodes=new Map(),messages=[];let holds=0;
  const node=id=>{if(!nodes.has(id))nodes.set(id,{id,value:'',dataset:{},style:{},innerHTML:'',textContent:'',disabled:false,isConnected:true,remove(){this.isConnected=false;},classList:{add(){},remove(){},toggle(){}}});return nodes.get(id);};
  const ref=(_,path='')=>({key:path.split('/').filter(Boolean).at(-1)||null,toString:()=> 'https://fixture.invalid/'+path});
  const sdk={ref,async get(r){const path=new URL(r.toString()).pathname.replace(/^\//,'');assert.notEqual(path,'sisventas');reads.push(['client',path]);const value=copy(at(state,path));return {val:()=>copy(value),exists:()=>value!==null,key:r.key};},
   set(){direct.push('set');throw Error('No guardar directamente');},update(){direct.push('update');throw Error('No guardar directamente');},remove(){direct.push('remove');throw Error('No guardar directamente');},runTransaction(){direct.push('transaction');throw Error('No guardar directamente');},
   push(r){const child=ref(null,new URL(r.toString()).pathname.slice(1)+'/fixture-push-'+(++sequence));return child;}
  };
  const context={URL,TextEncoder,Uint8Array,AbortSignal,Promise,console,Date,Math,Set,Map,WeakMap,Number,Object,Array,JSON,String,parseFloat,parseInt,setTimeout,clearTimeout,fbDB:{},fbAuth:{currentUser:{uid:'u'}},currentUserUid:'u',currentUser:'Titular ficticio',currentRole:'admin',PERMISOS_ROLES:{admin:{indiceRevision:1}},
   crypto:{subtle:crypto.webcrypto.subtle,randomUUID:()=> 'fixture-browser-'+(++sequence)},SVForegroundSession:{holdDatabase(){holds++;return()=>{holds--;};}},SISVENTAS_FUNCTIONS:{cotizadorProveedor:'https://gateway.invalid'},SVServiceAuth:{headers:async headers=>({...headers,Authorization:'Bearer fixture-token'})},
   document:{getElementById:node,querySelector:()=>null,querySelectorAll:()=>[],addEventListener(){}},notify:message=>messages.push(message),tienePermiso:()=>true,svFechaLocalISO:()=> '2026-10-20',_habRegistroEnCurso:false,_comisionManualGuardando:false,_gastosPagosCache:new WeakMap(),APROBACION_CONFIG:{maxComisionPct:10},ctaEmpActual:null,
   // DOM adapter for these non-clothing financial fixtures. Real clothing inputs
   // and their validation are exercised in expense-clothing-form.test.cjs.
   SVExpenseClothingForm:{collect:()=>null},
   SisVentas:{carga:{mostrar:()=>()=>{}}},empData:{e:{fbKey:'e',nombre:'Persona ficticia',cargoId:'c'}},_habFilasActuales:[],gastosData:[],ventasList:[],_comisionManualVentasMap:{},_gastosFechaImputacionCache:new WeakMap(),
   fetch:async(url,options)=>{assert.ok(['https://gateway.invalid/laboral/escritura','https://gateway.invalid/laboral/gastos/pagar','https://gateway.invalid/laboral/gastos/corregir-pago'].includes(url));const command=JSON.parse(options.body);commands.push(copy(command));try{if(hook)await hook(command);const actor=await gateway.authorize({method:'POST',url:'/laboral/escritura',headers:{authorization:options.headers.Authorization}});const result=url.endsWith('/gastos/pagar')?await payment.execute(actor,command):url.endsWith('/gastos/corregir-pago')?await adjustment.execute(actor,command):await gateway.write(actor,command);return {ok:true,status:200,json:async()=>copy(result)};}catch(error){return {ok:false,status:error.statusCode||503,json:async()=>({ok:false,code:error.code,mensaje:error.message})};}}
  };
  const writeFetch=context.fetch;context.fetch=async(url,options)=>{if(!url.endsWith('/laboral/capacidades'))return writeFetch(url,options);assert.equal(url,'https://gateway.invalid/laboral/capacidades');assert.equal(options.method,'POST');capabilityCalls.push({method:options.method});try{await gateway.authorize({method:'POST',url:'/laboral/capacidades',headers:{authorization:options.headers.Authorization}});return {ok:true,status:200,json:async()=>copy(returnCapability)};}catch(error){return {ok:false,status:error.statusCode||403,json:async()=>({ok:false})};}};
  context.window=context;context.fbGet=sdk.get;context.fbRef=ref;
  vm.createContext(context);vm.runInContext(fs.readFileSync(require.resolve('../../js/core/commercial-money.v1.js'),'utf8'),context);vm.runInContext(fs.readFileSync(require.resolve('../../js/core/labor-writes.js'),'utf8'),context);context.SVLaborWrites.install({sdk});
  for(const filename of ['sale-return-capability.v1.js','sale-budget-transition.v1.js','bonus-payment-model.v1.js','labor-write-recovery.js','bonus-payment.v1.js'])vm.runInContext(fs.readFileSync(require.resolve('../../js/core/'+filename),'utf8'),context);
  context.sessionStorage={getItem:()=>null,setItem(){},removeItem(){}};
  // Business-flow fixtures surface failures; interactive lost-response recovery
  // is exercised separately in bonus-payment-client.test.cjs.
  context.SVLaborWriteRecovery={assertAvailable(){},execute:async(_attempt,send)=>send()};
  load(context,['_adelantoMesSiguiente','_adelantoPeriodoDescuento','_adelantoDescontableEnMes']);
  load(context,['_gastoEstaRetirado','_gastoTieneHistoriaLiquidada','_pagableNormFecha','_pagableNormMonto','_pagableEstadoPendiente','_pagableGastoBase','_claveOperacionConcurrente','pagoGastoEstaAnulado','_gastoPagosArray','totalPagadoGasto','normalizarEstadoGasto','_normalizarComprobantePagoGasto','_movimientosVinculadosGasto','_actualizarCtaEmpPorPagoGasto','_registrarPagosGastosAtomico','_registrarPagoGastoUnitario','_calcularBaseComisionVenta','_generarComisionVentaAtomica','_guardarAguinaldosAtomico']);
  load(context,['_pagoGastoToken','_pagoGastoResumenSimulado','_esGastoAdelanto','_persistirAjustePagoGasto','_svCargaOperacion__persistirAjustePagoGasto','_adelantoEsEntregaLegacy','_adelantoMontoEntregado','_normalizarAdelantoLegacyAlAplicar','_habAdelantoDisponibleRaw','_habPrepararCompensacion','_habDetalleAplicaciones','_registrarHaberesAtomico','_svCargaOperacion_confirmarRegistroHaberes','_bonificacionMesValido','_bonificacionPeriodoComputo','_guardarBonificacionEmpleadoAtomica']);
  load(context,['_movEmpPagosArray','_gastoLaboralDesdeMovimiento','_guardarMovimientoVinculadoAtomico','_crearGastoAdelantoDesdeMovimiento','_crearGastoEmpresaDesdeMovimiento','_buscarEmpleadoPorKeyCta','_comisionNormFecha','_estadoGastoComisionDesdeMovimiento','_crearGastoComisionDesdeMovimiento','_cambiarEstadoGastoVinculadoAtomico']);
  return {context,nodes,node,messages,get holds(){return holds;},load:names=>load(context,names),refresh(){context.gastosData=Object.entries(state.sisventas.gastos||{}).map(([fbKey,g])=>({...copy(g),fbKey}));context.ventasList=Object.entries(state.sisventas.ventas||{}).map(([fbKey,v])=>({...copy(v),fbKey}));}};
 }
 return {state,store,guard,gateway,reads,commits,commands,direct,page,capabilityCalls,setReturnCapability:value=>{returnCapability=copy(value);},get:path=>copy(at(state,path)),setHook:fn=>{hook=fn;},setRejectPatch:fn=>{rejectPatch=fn;}};
}
module.exports={createBackend,load,copy,apply};
