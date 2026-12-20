const { normalizarFicha, fichaDesdeApi, extraerFichaPagina, validarUrlFicha, identidadAlta, protegerNavegacionFicha } = require('./ficha-producto');
const http = require('http');
const commercialAdmission=require('./commercial-admission');
const commercialAdmissionPaused=commercialAdmission.isPaused(process.env.SV_COMMERCIAL_ADMISSION_PAUSED);
const crypto = require('crypto');
const {sendCommercial}=require('./commercial-response');
const commissionPublic=require('./commission-public-response');
const { adquirirNavegador } = require('./navegador-compartido');
const { crearCache, claveConsulta } = require('./consulta-cache');
const { consultarPrecioMercadoLibreOmkar } = require('./mercado-libre-omkar');
const cacheConsultas = crearCache();
const admin = require('firebase-admin');

const PORT = parseInt(process.env.PORT || '8080', 10);
const FRONTEND_KEY = process.env.FRONTEND_KEY || '';
const DATABASE_URL = process.env.FIREBASE_DATABASE_URL || 'https://nixa-sisventas-default-rtdb.firebaseio.com';
const ALLOW_ORIGIN = process.env.ALLOW_ORIGIN || 'https://ventas.sistemanixa.com';
// Puertos usados por la vista local de SisVentas. Se mantienen restringidos a
// loopback para no abrir el cotizador a sitios de terceros durante desarrollo.
const LOCAL_DEVELOPMENT_ORIGINS = new Set([
  'http://127.0.0.1:8080', 'http://localhost:8080',
  'http://127.0.0.1:4173', 'http://localhost:4173',
  'http://127.0.0.1:8765', 'http://localhost:8765',
  'http://127.0.0.1:8766', 'http://localhost:8766'
]);
const REQUIRE_FIREBASE_AUTH = process.env.REQUIRE_FIREBASE_AUTH !== 'false';
const ML_CLIENT_ID = process.env.ML_CLIENT_ID || '';
const ML_CLIENT_SECRET = process.env.ML_CLIENT_SECRET || '';
const ML_REDIRECT_URI = process.env.ML_REDIRECT_URI || 'https://cotizador-171899432710.southamerica-east1.run.app/mercadolibre/oauth/callback';
const ML_TOKEN_KEY = process.env.ML_TOKEN_KEY || '';
const ML_TOKEN_PATH = 'sisventas/_integraciones_server/mercadolibre/oauth';

if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.applicationDefault(),
    databaseURL: DATABASE_URL
  });
}

const laborScopedEnabled=process.env.LABOR_SCOPED_ENABLED==='true';
if(laborScopedEnabled&&process.env.COMMISSION_OBSERVER_ENABLED==='true')throw Error('El circuito acotado requiere el observador periódico apagado');
const laborRuntime=require('./labor-runtime').createLaborRuntime({db:admin.database(),databaseURL:DATABASE_URL,enabled:laborScopedEnabled,commercialPages:process.env.COMMERCIAL_PAGES_ENABLED==='true',dashboardBudgets:process.env.DASHBOARD_BUDGETS_ENABLED==='true',dashboardActivity:process.env.DASHBOARD_COMMERCIAL_ACTIVITY_ENABLED==='true',dashboardPolicyRenewal:process.env.DASHBOARD_BUDGET_POLICY_RENEWAL_ENABLED==='true',operationalSummaries:process.env.OPERATIONAL_SUMMARIES_ENABLED==='true',readOnly:process.env.LABOR_SCOPED_READ_ONLY==='true',accessToken:async()=>(await admin.app().options.credential.getAccessToken()).access_token});
const db = laborRuntime.db;
// Resolve Auth only when handling an authenticated operation. Importing pure
// parsers (or their tests) must not instantiate extra SDK services.
const firebaseAuth = Object.fromEntries(['verifyIdToken','getUser','updateUser','setCustomUserClaims','revokeRefreshTokens'].map(method => [method,(...args)=>admin.auth()[method](...args)]));
const businessAuth = require('./user-access').createBusinessAuth(firebaseAuth, db);
const dashboardReadsEnabled=process.env.DASHBOARD_READS_ENABLED==='true';
// REST avoids Admin get() reusing an active listener cache between fresh checks.
const dashboardReadDb=dashboardReadsEnabled?require('./dashboard-rtdb-read-db').create({store:laborRuntime.store}):null;
const dashboardLegacyContext=Object.freeze({timeZone:'America/Argentina/Buenos_Aires',sourceLocale:'es-AR'});
if(dashboardReadsEnabled){const c=laborRuntime.capabilities();if(!c.coordinated||!c.commercialPages||process.env.DASHBOARD_BUDGETS_ENABLED!=='true'||process.env.DASHBOARD_COMMERCIAL_ACTIVITY_ENABLED!=='true')throw Error('Las lecturas de Dashboard requieren ambos escritores coordinados y Pages.');}
const dashboardAsOfDay=()=>{const p=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:dashboardLegacyContext.timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).filter(v=>v.type!=='literal').map(v=>[v.type,v.value]));return p.year+'-'+p.month+'-'+p.day;};
const dashboardBudgetActivity=dashboardReadsEnabled?require('./dashboard-budget-activity-reader-proposal').createActivityReader({auth:firebaseAuth,db:dashboardReadDb,enabled:true,getAsOfDay:dashboardAsOfDay,getLegacyContext:()=>dashboardLegacyContext}):null;
const dashboardBudgetNotices=dashboardReadsEnabled?require('./dashboard-budget-notice-candidates-proposal').create({auth:firebaseAuth,db:dashboardReadDb,enabled:true}):null;
const dashboardCommercialActivity=dashboardReadsEnabled?require('./dashboard-commercial-activity-reader-proposal').createReader({auth:firebaseAuth,db:dashboardReadDb,enabled:true,getLegacyContext:()=>dashboardLegacyContext,getAsOfDay:dashboardAsOfDay}):null;
const userDirectory = require('./user-directory').createUserDirectory({auth:businessAuth,db,enabled:process.env.USER_DIRECTORY_ENABLED==='true'});
const chatOperations = require('./chat-operations').createChatOperations({auth:businessAuth,db,enabled:process.env.USER_DIRECTORY_ENABLED==='true',headerStore:process.env.CHAT_HEADERS_ENABLED==='true'?require('./chat-header-store').createChatHeaderStore({databaseURL:DATABASE_URL,isReady:async()=>(await db.ref('sv_chat_headers_config/ready').get()).val()===true,accessToken:async()=>(await admin.app().options.credential.getAccessToken()).access_token}):null});
const productPickerService=require('./product-picker-runtime').create({auth:businessAuth,databaseURL:DATABASE_URL,accessToken:async()=>(await admin.app().options.credential.getAccessToken()).access_token,enabled:process.env.PRODUCT_PICKER_ENABLED==='true',cursorKey:/^[A-Za-z0-9+/]{43}=$/.test(process.env.PRODUCT_PICKER_CURSOR_KEY_BASE64||'')?Buffer.from(process.env.PRODUCT_PICKER_CURSOR_KEY_BASE64,'base64'):undefined});
const distributorDocuments=require('./distributor-documents').createDistributorDocuments({auth:businessAuth,db,enabled:process.env.DISTRIBUTOR_DOCUMENTS_ENABLED==='true'});
const clientAccountScope=require('./client-account-scope').create({auth:firebaseAuth,db,guard:laborRuntime.guard,queryReader:laborRuntime.store.query,enabled:process.env.CLIENT_ACCOUNTS_ENABLED==='true'});
const clientAccountDocuments=require('./client-account-documents').create({auth:businessAuth,db,enabled:process.env.CLIENT_ACCOUNTS_ENABLED==='true'});
const clientAccountStatement=require('./client-account-statement').create({auth:businessAuth,db,enabled:process.env.CLIENT_ACCOUNT_STATEMENTS_ENABLED==='true'});
const clientHistoryAccess=require('./client-history-access').create({auth:businessAuth,db,readAsUser:laborRuntime.store.readAsUser});
const clientHistoryClient=require('./client-history-client').create({access:clientHistoryAccess,read:laborRuntime.store.read,readClientAsUser:clientHistoryAccess.readClient,queryClientMembers:async(group,limit)=>(await db.ref('sv_client_accounts/v1/directory/index').orderByChild('clienteKey').equalTo(group).limitToFirst(limit).get()).val()||{}});
const clientHistoryService=require('./client-history-http-adapter').create({access:clientHistoryAccess,read:laborRuntime.store.read,resolveClient:clientHistoryClient.resolve,query:async(path,{after,limit})=>{let ref=db.ref(path).orderByKey();if(after)ref=ref.startAt(after+'\u0000');return (await ref.limitToFirst(limit).get()).val();},enabled:laborRuntime.capabilities().clientHistory&&process.env.CLIENT_HISTORY_READ_ENABLED==='true'});
const commercialCollectionReader=require('./commercial-collection-reader').createCommercialCollectionReader({databaseURL:DATABASE_URL,compressOverflow:true,accessToken:async()=>(await admin.app().options.credential.getAccessToken()).access_token});
const projects = require('./projects').createProjects({auth:businessAuth,db,collectionReader:commercialCollectionReader,scopedReads:process.env.COMMERCIAL_SCOPED_READS_ENABLED==='true',queryReader:laborRuntime.store.query,enabled:process.env.PROJECTS_ENABLED==='true',storage:()=>require('firebase-admin').storage(),bucketName:process.env.PROJECTS_MEDIA_BUCKET,listStore:process.env.PROJECT_LISTS_ENABLED==='true'?require('./projects-list-store').createProjectListStore(db):undefined});
const commercialOwnership=require('./commercial-ownership').createCommercialOwnership({auth:businessAuth,db,collectionReader:commercialCollectionReader,listReadConcurrency:16,scopedReads:process.env.COMMERCIAL_SCOPED_READS_ENABLED==='true',queryReader:laborRuntime.store.query,readAsUser:(path,actor)=>laborRuntime.store.readAsUser(path,actor),enabled:process.env.COMMERCIAL_OWNERSHIP_ENABLED==='true'});
// Bucket dedicado, privado y sin enlaces de Firebase Storage. Nunca reutilizar
// el bucket compartido de adjuntos: sus reglas no pertenecen a este dominio.
const personalBucket=process.env.PERSONAL_FINANCE_BUCKET||'';
const privateFinanceDocuments=require('./private-finance-storage').createPrivateDocuments({storage:()=>admin.storage(),bucketName:personalBucket});
const privateFinance=require('./private-finance').createPrivateFinance({auth:businessAuth,db,ownerUid:process.env.PERSONAL_FINANCE_OWNER_UID||'',enabled:process.env.PERSONAL_FINANCE_ENABLED==='true',documents:privateFinanceDocuments});
const userAccess = require('./user-access').createUserAccess({auth:firebaseAuth,db,enabled:process.env.USER_ACCESS_ENABLED==='true',emailConfigured:!!process.env.FIREBASE_WEB_API_KEY,sendResetEmail:require('./password-email').createPasswordEmail({apiKey:process.env.FIREBASE_WEB_API_KEY})});
const oauthAuthorization = require('./oauth-authorization').createOAuthAuthorization({auth:businessAuth, db});
const laborTransaction = laborRuntime.transaction;
const laborWriteGateway=require('./labor-write-gateway').createLaborWriteGateway({auth:businessAuth,db,guard:laborRuntime.guard,store:laborRuntime.store,enabled:laborScopedEnabled,purchaseCommercialWrites:process.env.PURCHASE_COMMERCIAL_WRITES_ENABLED==='true'});
laborRuntime.store.saleDeleteFenceReady=process.env.SALE_DELETE_FENCE_READY==='true';
const saleDeleteAuthorize=require('./sale-delete-authorization').create({auth:firebaseAuth,db:admin.database(),enabled:laborScopedEnabled});
const clientGroupCommercial=require('./client-group-commercial-v4').create({
  authorize:saleDeleteAuthorize,store:laborRuntime.store,databaseURL:DATABASE_URL,
  enabled:laborScopedEnabled&&process.env.LABOR_SCOPED_READ_ONLY!=='true'
});
function installClientGroupCommercial({source,cutId,databaseId}){
  const authority=require('./client-group-authority-v4').create({databaseURL:DATABASE_URL,cutId,source});
  const name=process.env.CLIENT_GROUP_BACKUP_BUCKET;
  if(!name||!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(name)||name===admin.app().options.storageBucket)
    throw Error('Falta el depósito privado dedicado a Clientes.');
  const storage=require('./client-group-vault-v4').createClientGroupVault({bucket:admin.storage().bucket(name),databaseId,cutId});
  clientGroupCommercial.install({databaseId,cutId,authority,storage});
}
if(process.env.CLIENT_GROUP_COMMIT_V1==='true'){
  const cutId=process.env.CLIENT_GROUP_CUT_ID,databaseId=new URL(DATABASE_URL).hostname.split('.')[0];
  const source=require('./client-group-source-v4').create({databaseURL:DATABASE_URL,databaseId,cutId,store:laborRuntime.store,accessToken:async()=>(await admin.app().options.credential.getAccessToken()).access_token});
  installClientGroupCommercial({source,cutId,databaseId});
}
const saleWithdrawalMount=require('./sale-withdrawal-mount-v4').create({
  authorize:saleDeleteAuthorize,guard:laborRuntime.guard,store:laborRuntime.store,databaseURL:DATABASE_URL,
  enabled:laborScopedEnabled&&process.env.SALE_DELETE_READY==='true'
});
const {saleDeleteService,claimDeleteService,saleWithdrawalService}=saleWithdrawalMount;
const saleDeletePreparation=require('./sale-delete-target-preparation-http').create({authorize:saleDeleteAuthorize,guard:laborRuntime.guard,store:laborRuntime.store,enabled:laborScopedEnabled&&process.env.SALE_DELETE_RELATIONS_ENABLED==='true'});
const purchaseDeleteReview=require('./purchase-order-delete-review').create({env:process.env,runtime:()=>({
 ...laborRuntime.capabilities(),operationalSummaries:process.env.OPERATIONAL_SUMMARIES_ENABLED==='true'
})});
const purchaseDeleteService=require('./purchase-order-delete').createPurchaseOrderDelete({
 authorize:laborWriteGateway.authorize,guard:laborRuntime.guard,store:laborRuntime.store,review:purchaseDeleteReview,enabled:laborScopedEnabled
});
const otDeleteAuthority=require('./ot-delete-authority').createOTDeleteAuthority({auth:firebaseAuth,readServer:async path=>(await admin.database().ref(path).get()).val(),guard:laborRuntime.guard,store:laborRuntime.store,enabled:laborScopedEnabled});
async function readOTDeletePrepareBody(req){let bytes=0;const count=chunk=>{bytes+=Buffer.byteLength(chunk);if(bytes>256)req.destroy(Object.assign(Error('Solicitud demasiado grande'),{statusCode:413,code:'SV_OT_DELETE_INPUT'}));};req.on('data',count);try{return await readBody(req,256);}finally{req.off('data',count);}}
const otDeleteStockVersion=process.env.OT_DELETE_STOCK_READY==='true'?1:0;
const otDeleteService=require('./ot-delete-http-adapter').createOTDeleteHttpAdapter({authorize:otDeleteAuthority.authorize,store:laborRuntime.store,guard:laborRuntime.guard,enabled:laborScopedEnabled&&process.env.OT_DELETE_OPERATIONAL_READY==='true',...(otDeleteStockVersion===1?{compoundOTDeleteStockVersion:1}:{})});
const otDeleteLegacyService=otDeleteStockVersion===1?require('./ot-delete-http-adapter').createOTDeleteHttpAdapter({authorize:otDeleteAuthority.authorize,store:laborRuntime.store,guard:laborRuntime.guard,enabled:laborScopedEnabled&&process.env.OT_DELETE_OPERATIONAL_READY==='true'}):otDeleteService;
async function otDeleteCapabilityDetails(req){try{const {ok,...details}=await otDeleteService.preflight(req);return details;}catch{return {version:2,enabled:false,prepare:false,unlinkPaidSale:false,heldStockReversal:false,installedConsumptionPreserved:false};}}
const otSaleCreateEnabled=laborScopedEnabled&&process.env.OT_LIFECYCLE_ENABLED==='true'&&!laborRuntime.capabilities().readOnly;
const otSaleCreateOptions={store:laborRuntime.store,guard:laborRuntime.guard,enabled:otSaleCreateEnabled,reserveNumber:async minimum=>{const result=await admin.database().ref('sisventas/contadores/ordenTrabajo').transaction(value=>{if(value!==null&&(!Number.isSafeInteger(value)||value<0))return;const next=Math.max(value||0,minimum)+1;return Number.isSafeInteger(next)?next:undefined;});if(!result.committed)throw Object.assign(Error('No se pudo reservar el número de OT.'),{statusCode:409});return result.snapshot.val();}};
const officeStock=require('./office-stock').create({authorize:laborWriteGateway.authorize,store:laborRuntime.store,guard:laborRuntime.guard,enabled:laborScopedEnabled&&process.env.OFFICE_STOCK_ENABLED==='true'&&process.env.OPERATIONAL_SUMMARIES_ENABLED==='true',queryPage:async(path,o)=>{let ref=db.ref(path);ref=o.orderBy?ref.orderByChild(o.orderBy):ref.orderByKey();if(Object.hasOwn(o,'equalTo'))ref=ref.equalTo(o.equalTo);else if(Object.hasOwn(o,'startAt'))ref=o.after?ref.startAt(o.startAt,o.after):ref.startAt(o.startAt);else if(o.after)ref=ref.startAt(o.after+'\u0000');return (await (o.last?ref.limitToLast(o.limit):ref.limitToFirst(o.limit)).get()).val();}});
const otOfficeCount=require('./ot-office-count').createOTOfficeCount({db,store:laborRuntime.store,guard:laborRuntime.guard,enabled:laborScopedEnabled&&process.env.OT_OFFICE_COUNT_ENABLED==='true'});
const installedProductCorrectionModule=require('./ot-installed-product-command');
const installedProductCorrection=installedProductCorrectionModule.create({
  guard:laborRuntime.guard,store:laborRuntime.store,
  enabled:laborScopedEnabled&&!laborRuntime.capabilities().readOnly&&process.env.OT_INSTALLED_PRODUCT_CORRECTION_ENABLED==='true',
  stockPlan:args=>require('./ot-material-correction-stock-model').plan(args),
  quoteProduct:(product,options)=>require('./commercial-models/ot-product-quote.v1').quoteProduct(product,options)
});
const otLifecycle=require('./ot-lifecycle').createOTLifecycle({requireDeliveryStockProof:true,db,store:laborRuntime.store,guard:laborRuntime.guard,enabled:laborScopedEnabled&&process.env.OT_LIFECYCLE_ENABLED==='true',commercialPages:process.env.COMMERCIAL_PAGES_ENABLED==='true'});
const expenseReimbursement=require('./bonus-payment').createBonusPayment({authorize:laborWriteGateway.authorize,db,guard:laborRuntime.guard,store:laborRuntime.store,enabled:laborScopedEnabled,reimbursement:true});
const expensePaymentAdjustment=require('./expense-payment-adjustment').createExpensePaymentAdjustment({authorize:laborWriteGateway.authorize,guard:laborRuntime.guard,store:laborRuntime.store,enabled:laborScopedEnabled});
const expensePayment=require('./bonus-payment').createBonusPayment({authorize:laborWriteGateway.authorize,db,guard:laborRuntime.guard,store:laborRuntime.store,enabled:laborScopedEnabled,expense:true});
const bonusPayment=require('./bonus-payment').createBonusPayment({authorize:laborWriteGateway.authorize,db,guard:laborRuntime.guard,store:laborRuntime.store,enabled:laborScopedEnabled});
const paymentCommands=require('./payment-commands').createPaymentCommands({authorize:laborWriteGateway.authorize,db,guard:laborRuntime.guard,store:laborRuntime.store,enabled:laborScopedEnabled&&process.env.PAYMENT_SCOPED_ENABLED==='true',paymentView:process.env.PAYMENT_RECEIPT_VIEW_V1==='true'});
const adminExpenseCreate=require('./admin-expense-create').createAdminExpenseCreate({authorize:laborWriteGateway.authorize,db,guard:laborRuntime.guard,enabled:laborScopedEnabled&&process.env.ADMIN_EXPENSE_SCOPED_ENABLED==='true'});
const adminExpenseEdit=require('./admin-expense-edit').createAdminExpenseEdit({authorize:laborWriteGateway.authorize,store:laborRuntime.store,guard:laborRuntime.guard,enabled:laborScopedEnabled&&process.env.ADMIN_EXPENSE_SCOPED_ENABLED==='true'});
const laborOperations = require('./labor-operations').createLaborOperations({auth:businessAuth,db,transaction:laborTransaction});
const laborSubmissions = require('./labor-submissions').createLaborSubmissions({auth:businessAuth,db,transaction:laborTransaction});
const employeeAvailability = require('./employee-availability').createEmployeeAvailability({auth:businessAuth,db,queryFrom:laborRuntime.store.queryFrom});
const employeeDirectory = require('./employee-directory').createEmployeeDirectory({auth:businessAuth,db,queryReader:laborRuntime.store.query});
const personalHoursReader = require('./personal-hours-reader').createPersonalHoursReader({auth:businessAuth,db});
const personalExpenses = require('./personal-expenses').createPersonalExpenses({authorize:laborSubmissions.authorize,transaction:laborTransaction});
const supplierDirectory = require('./supplier-directory').createSupplierDirectory({authorize:employeeDirectory.authorizeSupplier,db});
const commissionOperations = require('./commission-operations').createCommissionOperations({auth:businessAuth,db,transaction:laborTransaction});
const commissionGenerationBase = require('./commission-generation').createCommissionGeneration({db,commercial:commercialOwnership,beforeCommit:fn=>{const scope=laborRuntime.guard.current();if(!scope)throw Object.assign(Error('Falta el contexto de cobro confirmado'),{statusCode:503});scope.beforeCommit(fn);},enabled:process.env.COMMISSION_GENERATION_ENABLED==='true',from:Date.parse(process.env.COMMISSION_GENERATION_FROM||''),logger:status=>console.log(JSON.stringify(status))});
const commissionGeneration={...commissionGenerationBase,
 generate:(actor,body)=>laborRuntime.run(actor,'generate-commission',body,()=>commissionGenerationBase.generate(actor,body)),
 systemGenerate:id=>laborRuntime.run(null,'system-commission',{id},()=>commissionGenerationBase.systemGenerate(id),{system:true}),
 retryPending:id=>laborRuntime.run(null,'retry-commission',{id:id??null},()=>commissionGenerationBase.retryPending(id),{system:true})};
let commissionEventOidc;
const commissionEvent=require('./commission-event').createCommissionEvent({db,commissions:commissionGeneration,enabled:process.env.COMMISSION_EVENT_ENABLED==='true',audience:process.env.COMMISSION_EVENT_AUDIENCE,caller:process.env.COMMISSION_EVENT_CALLER,instance:process.env.COMMISSION_EVENT_INSTANCE,probeRef:process.env.COMMISSION_EVENT_PROBE_REF||'',readEventBody:req=>readBody(req,16*1024*1024),verifyToken:async(token,audience)=>{
  commissionEventOidc ||= new (require('google-auth-library').OAuth2Client)();
  return (await commissionEventOidc.verifyIdToken({idToken:token,audience})).getPayload();
},coordinate:(event,work)=>laborRuntime.run(null,'commission-event',event,work,{system:true}),logger:status=>console.log(JSON.stringify(status))});
const purchaseProjectionEventsEnabled=process.env.PURCHASE_PROJECTION_EVENT_ENABLED==='true';
const purchaseProjector=purchaseProjectionEventsEnabled?require('./purchase-relations-projector').create({guard:laborRuntime.guard,store:laborRuntime.store,stageProjection:({scope,plan})=>scope.projectPurchaseRelations(plan),actor:operationId=>({uid:'sv-labor-service',mode:'server',operation:'purchase-relations-project',opId:'purchase_projection_'+operationId,input:{operationId}})}):null;
let purchaseProjectionOidc;
const purchaseProjectionEvent=require('./purchase-projection-event').create({observe:meta=>{if(meta.event==='purchase_probe')console.info(JSON.stringify(meta));else console.warn('[PurchaseProjection]',meta);},enabled:purchaseProjectionEventsEnabled,contract:process.env.PURCHASE_COMMERCIAL_WRITES_ENABLED==='true'?'purchase-changes':'joint',projector:{process:operationId=>purchaseChangeDispatcher.process(operationId)},audience:process.env.PURCHASE_PROJECTION_EVENT_AUDIENCE,caller:process.env.PURCHASE_PROJECTION_EVENT_CALLER,instance:process.env.PURCHASE_PROJECTION_EVENT_INSTANCE,source:process.env.PURCHASE_PROJECTION_EVENT_SOURCE,readEventBody:(req,limit)=>readBody(req,limit),verifyToken:async(token,audience)=>{purchaseProjectionOidc ||= new (require('google-auth-library').OAuth2Client)();return (await purchaseProjectionOidc.verifyIdToken({idToken:token,audience})).getPayload();}});
const purchaseCommercialEventsEnabled=process.env.PURCHASE_COMMERCIAL_WRITES_ENABLED==='true';
const purchaseGatherEnabled=process.env.PURCHASE_GATHER_ENABLED==='true';
const purchaseGatherService=require('./purchase-gather-runtime').create({auth:businessAuth,databaseURL:DATABASE_URL,accessToken:async()=>(await admin.app().options.credential.getAccessToken()).access_token,readAuthority:path=>laborRuntime.store.read(path),enabled:purchaseGatherEnabled&&purchaseCommercialEventsEnabled&&laborScopedEnabled&&process.env.LABOR_SCOPED_READ_ONLY!=='true',cursorKey:/^[A-Za-z0-9+/]{43}=$/.test(process.env.PRODUCT_PICKER_CURSOR_KEY_BASE64||'')?Buffer.from(process.env.PRODUCT_PICKER_CURSOR_KEY_BASE64,'base64'):undefined});
const purchaseCommercialIssuer=purchaseCommercialEventsEnabled?require('./purchase-commercial-issuer').create({guard:laborRuntime.guard,store:laborRuntime.store,planner:input=>require('./purchase-business-planner').plan({...input,gatherEnabled:purchaseGatherEnabled}),enabled:true}):null;
const purchaseCommercialProjector=purchaseCommercialEventsEnabled?(process.env.PURCHASE_RECEIPT_RECOVERY_V4==='true'
 ?require('./purchase-receipt-projection-recovery-v4')
 :require('./purchase-commercial-projector')).create({guard:laborRuntime.guard,store:laborRuntime.store,enabled:true}):null;
const purchaseChangeDispatcher=purchaseProjectionEventsEnabled?(purchaseCommercialEventsEnabled?require('./purchase-change-dispatcher').create({store:laborRuntime.store,joint:purchaseProjector,commercial:purchaseCommercialProjector,enabled:true}):purchaseProjector):null;
function purchaseCommercialEvent(contract,projector){return require('./purchase-projection-event').create({observe:meta=>{if(meta.event==='purchase_probe')console.info(JSON.stringify(meta));},enabled:purchaseCommercialEventsEnabled,contract,projector,audience:process.env.PURCHASE_COMMERCIAL_EVENT_AUDIENCE||process.env.PURCHASE_PROJECTION_EVENT_AUDIENCE,caller:process.env.PURCHASE_COMMERCIAL_EVENT_CALLER||process.env.PURCHASE_PROJECTION_EVENT_CALLER,instance:process.env.PURCHASE_PROJECTION_EVENT_INSTANCE,source:process.env.PURCHASE_PROJECTION_EVENT_SOURCE,readEventBody:(req,limit)=>readBody(req,limit),verifyToken:async(token,audience)=>{purchaseProjectionOidc ||= new (require('google-auth-library').OAuth2Client)();return (await purchaseProjectionOidc.verifyIdToken({idToken:token,audience})).getPayload();}});}
const purchaseApprovalProvider=purchaseCommercialEventsEnabled&&process.env.PURCHASE_RECEIPT_RECOVERY_V4==='true'
 ?purchaseCommercialProjector.withIssuer(purchaseCommercialIssuer):purchaseCommercialIssuer;
const purchaseCommercialApprovalEvent=purchaseCommercialEvent('commercial-request',purchaseApprovalProvider),purchaseCommercialProjectionEvent=purchaseCommercialEvent('commercial-commit',purchaseCommercialProjector);
const catalogRequests = require('./catalog-request').createCatalogRequest({db,periodsAPI:require('./catalog-promotions')});
const { consultarAutomatico, firmaAcceso, aplicarCondicionComercial } = require('./proveedor-automatico');
const { esProveedorPublicoComprasParaguay } = require('./compras-paraguay');
const verificacionesProveedor = new Map();
const { convertirPrecioProveedor, referenciaDolar, validarGuarani } = require('./conversion-proveedor');
let consultaGuarani;
async function obtenerGuarani(forzar=false) {
  if (consultaGuarani) return consultaGuarani;
  consultaGuarani=(async()=>{
    const ref=db.ref('sisventas/config/guarani');
    const guardada=(await ref.get()).val();
    if(!forzar && guardada && Date.now()-guardada.consultadoEn<86400000) {
      try { validarGuarani({base:'USD',quote:'PYG',rate:guardada.pygPorUsd,date:guardada.fecha}); return guardada; } catch(_) {}
    }
    const res=await fetch('https://api.frankfurter.dev/v2/rate/USD/PYG?providers=BCP',{signal:AbortSignal.timeout(15000)});
    if(!res.ok) throw new Error('No se pudo consultar la cotización web del guaraní');
    const datos=validarGuarani(await res.json());
    const saved=await ref.transaction(current=>{
      // Una respuesta tardía no debe sustituir una referencia más reciente.
      if(current?.fecha>datos.fecha||
         (current?.fecha===datos.fecha&&current.consultadoEn!==guardada?.consultadoEn))return;
      return datos;
    });
    if(!saved.committed)throw new Error('La cotización del guaraní cambió. Volvé a consultarla.');
    return saved.snapshot.val();
  })();
  try {return await consultaGuarani;} finally {consultaGuarani=null;}
}
async function convertirMonedaProveedor(resultado) {
  if (!resultado || !resultado.requiereConversion) return resultado;
  const config=(await db.ref('sisventas/config/comprasParaguay').get()).val();
  if (!config?.habilitado) return convertirPrecioProveedor(resultado,config);
  const tipoCambio=(await db.ref('sisventas/config/tipoCambio').get()).val();
  const guarani=resultado.moneda==='PYG'?await obtenerGuarani():null;
  const dolar=referenciaDolar(tipoCambio);
  const convertido=convertirPrecioProveedor(resultado,{...config,arsPorUsd:dolar.valor,pygPorUsd:guarani?.pygPorUsd||0});
  convertido.conversion.dolarTipo=dolar.tipo;
  convertido.conversion.fuenteFecha=dolar.fuenteFecha;
  if(guarani) convertido.conversion.guarani=guarani;
  return convertido;
}
async function verificarProveedor(body) {
  const key = String(body.proveedorKey || '');
  if (!key || /[.#$\[\]\/]/.test(key)) throw new Error('Proveedor inválido');
  if (verificacionesProveedor.has(key)) return verificacionesProveedor.get(key);
  const trabajo = (async () => {
    const ref = db.ref('sisventas/proveedores/' + key);
    const proveedor = (await ref.get()).val();
    if (!proveedor || proveedor.activo === false) throw new Error('Proveedor inexistente o inactivo');
    let url = String(body.url || proveedor.conexionAutomatica?.urlPrueba || '');
    // La pantalla envía un ejemplo del catálogo ya cargado. No descargar
    // todos los productos desde Firebase para verificar un solo proveedor.
    if (!url) throw new Error('Indicá una URL exacta de producto para verificar este proveedor.');
    let estado;
    try {
      const tipo = tipoProveedor(proveedor, '');
      let resultado = tipo && url ? await cotizar({proveedorKey:key,url,incluirFicha:true,altaProducto:true},proveedor) : await consultarAutomatico(proveedor,url);
      if (resultado.requiereConversion) {
        try { resultado=await convertirMonedaProveedor(resultado); } catch(e) { resultado.conversionPendiente=e.message; }
      }
      if (!tipo) resultado=aplicarCondicionComercial(resultado,proveedor.condicionComercial);
      estado = {estado:resultado.ok ? 'verificado' : 'requiere_url',mensaje:resultado.ok ? 'Acceso y producto de prueba verificados' : 'Acceso comprobado. Falta una URL exacta de producto para verificar la cotización',urlPrueba:url,verificadoEn:Date.now(),firma: firmaAcceso(proveedor),automatico:!tipo};
      if (resultado.requiereConversion) {
        estado.estado='requiere_conversion';
        estado.mensaje='Lectura comprobada: ' + resultado.precioOriginal.toFixed(2) + ' ' + resultado.moneda + '. ' + (resultado.conversionPendiente || 'Conversión a pesos pendiente de configurar');
        estado.muestra={nombre:resultado.tituloProveedor,precioOriginal:resultado.precioOriginal,moneda:resultado.moneda};
      } else if (resultado.ok) estado.muestra = {nombre:resultado.ficha && resultado.ficha.nombre || resultado.tituloProveedor || '',precioArs:resultado.precioArs,moneda:resultado.moneda,sinIva:resultado.sinIva};
      if (resultado.condicionComercialAplicada) Object.assign(estado.muestra,{precioPublicadoArs:resultado.precioPublicadoArs,descuentoPorcentaje:resultado.descuentoProveedorPorcentaje});
      if (resultado.conversion) Object.assign(estado.muestra,{precioOriginal:resultado.precioOriginal,monedaOriginal:resultado.monedaOriginal,conversion:resultado.conversion});
    } catch (e) {
      estado = {estado:'requiere_revision',mensaje:String(e.message || 'No se pudo verificar el proveedor').slice(0,500),urlPrueba:url,verificadoEn:Date.now(),firma:firmaAcceso(proveedor)};
    }
    const actual = (await ref.get()).val();
    if (!actual || actual.activo === false || tipoProveedor(actual,'') !== tipoProveedor(proveedor,'') || firmaAcceso(actual) !== firmaAcceso(proveedor)) throw new Error('Los accesos cambiaron durante la prueba. Volvé a verificar');
    await ref.child('conexionAutomatica').set(estado);
    return {ok:true,conexion:estado};
  })();
  verificacionesProveedor.set(key,trabajo);
  try { return await trabajo; } finally { verificacionesProveedor.delete(key); }
}

function send(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

function sendHtml(res, status, html) {
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(html);
}

function origenCorsPermitido(origen) {
  const valor = String(origen || '').trim();
  if (!valor) return ALLOW_ORIGIN;
  if (valor === ALLOW_ORIGIN || LOCAL_DEVELOPMENT_ORIGINS.has(valor)) return valor;
  return '';
}

function cors(req, res) {
  const origen = origenCorsPermitido(req && req.headers && req.headers.origin);
  if (origen) res.setHeader('Access-Control-Allow-Origin', origen);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Frontend-Key, Authorization, If-None-Match');
}

const DOMINIOS_IMAGEN_PRODUCTO = [
  /^bucket-prod\.us-ord-10\.linodeobjects\.com$/,
  /(^|\.)flytec\.com\.py$/,
  /(^|\.)mitiendanube\.com$/,
  /(^|\.)biosegur\.com\.ar$/,
  /(^|\.)ciardi\.com\.ar$/,
  /(^|\.)compragamer\.com$/,
  /(^|\.)free-electron\.com\.ar$/,
  /(^|\.)garnet\.com\.ar$/,
  /(^|\.)gstatic\.com$/,
  /(^|\.)licenciaspccl\.net$/,
  /(^|\.)mlstatic\.com$/,
  /(^|\.)rosarioseguridad\.com\.ar$/,
  /(^|\.)tecnoprices\.com$/,
  /(^|\.)sistemanixa\.com$/
];

function urlImagenProductoPermitida(valor) {
  try {
    const destino = new URL(String(valor || '').trim());
    return destino.protocol === 'https:' && DOMINIOS_IMAGEN_PRODUCTO.some((patron) => patron.test(destino.hostname.toLowerCase()))
      ? destino
      : null;
  } catch (_) {
    return null;
  }
}

async function servirImagenProducto(requestUrl, req, res) {
  const destino = urlImagenProductoPermitida(requestUrl.searchParams.get('url'));
  if (!destino) {
    send(res, 400, { ok:false, error:true, mensaje:'URL de imagen no permitida' });
    return;
  }
  const clave = String(req.headers['x-frontend-key'] || requestUrl.searchParams.get('key') || '');
  if (FRONTEND_KEY && clave !== FRONTEND_KEY) {
    send(res, 401, { ok:false, error:true, mensaje:'No autorizado' });
    return;
  }
  const controlador = new AbortController();
  const timeout = setTimeout(() => controlador.abort(), 12000);
  try {
    const respuesta = await fetch(destino, {
      redirect:'follow',
      signal:controlador.signal,
      headers:{ 'User-Agent':'SisVentas/2.2 (+https://ventas.sistemanixa.com)' }
    });
    const destinoFinal = urlImagenProductoPermitida(respuesta.url || destino.href);
    const tipo = String(respuesta.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!respuesta.ok || !destinoFinal || !tipo.startsWith('image/')) {
      send(res, 502, { ok:false, error:true, mensaje:'No se pudo recuperar una imagen válida' });
      return;
    }
    const contenido = Buffer.from(await respuesta.arrayBuffer());
    if (!contenido.length || contenido.length > 5 * 1024 * 1024) {
      send(res, 413, { ok:false, error:true, mensaje:'La imagen supera el tamaño permitido' });
      return;
    }
    res.writeHead(200, {
      'Content-Type': tipo,
      'Content-Length': contenido.length,
      'Cache-Control': 'public, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
      'Access-Control-Allow-Origin': origenCorsPermitido(req.headers.origin),
      'Vary': 'Origin'
    });
    res.end(contenido);
  } finally {
    clearTimeout(timeout);
  }
}

function claveMercadoLibre() {
  if (!ML_TOKEN_KEY) throw new Error('Falta configurar ML_TOKEN_KEY');
  return crypto.createHash('sha256').update(ML_TOKEN_KEY, 'utf8').digest();
}

function cifrarTokenMercadoLibre(payload) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', claveMercadoLibre(), iv);
  cipher.setAAD(Buffer.from('sisventas-mercadolibre-oauth-v1'));
  const contenido = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()]);
  return {
    v: 1,
    iv: iv.toString('base64url'),
    tag: cipher.getAuthTag().toString('base64url'),
    data: contenido.toString('base64url'),
    actualizadoEn: Date.now()
  };
}

function descifrarTokenMercadoLibre(registro) {
  if (!registro || registro.v !== 1 || !registro.iv || !registro.tag || !registro.data) return null;
  const decipher = crypto.createDecipheriv('aes-256-gcm', claveMercadoLibre(), Buffer.from(registro.iv, 'base64url'));
  decipher.setAAD(Buffer.from('sisventas-mercadolibre-oauth-v1'));
  decipher.setAuthTag(Buffer.from(registro.tag, 'base64url'));
  const contenido = Buffer.concat([decipher.update(Buffer.from(registro.data, 'base64url')), decipher.final()]);
  return JSON.parse(contenido.toString('utf8'));
}

function asegurarConfiguracionMercadoLibre() {
  if (!ML_CLIENT_ID || !ML_CLIENT_SECRET || !ML_REDIRECT_URI || !ML_TOKEN_KEY) {
    const error = new Error('La conexión con Mercado Libre todavía no está configurada');
    error.statusCode = 503;
    throw error;
  }
}

function firmarEstadoOAuthMercadoLibre() {
  asegurarConfiguracionMercadoLibre();
  const contenido = `${Date.now()}.${crypto.randomBytes(18).toString('base64url')}`;
  const firma = crypto.createHmac('sha256', claveMercadoLibre()).update(contenido).digest('base64url');
  return `${contenido}.${firma}`;
}

function validarEstadoOAuthMercadoLibre(estado) {
  const partes = String(estado || '').split('.');
  if (partes.length !== 3) return false;
  const contenido = `${partes[0]}.${partes[1]}`;
  const esperada = crypto.createHmac('sha256', claveMercadoLibre()).update(contenido).digest();
  let recibida;
  try { recibida = Buffer.from(partes[2], 'base64url'); } catch (_) { return false; }
  const emitidoEn = Number(partes[0]);
  return recibida.length === esperada.length &&
    crypto.timingSafeEqual(recibida, esperada) &&
    Number.isFinite(emitidoEn) &&
    Math.abs(Date.now() - emitidoEn) < 10 * 60 * 1000;
}

async function solicitarTokenMercadoLibre(parametros) {
  asegurarConfiguracionMercadoLibre();
  const response = await fetch('https://api.mercadolibre.com/oauth/token', {
    method: 'POST',
    headers: { 'content-type':'application/x-www-form-urlencoded', accept:'application/json' },
    body: new URLSearchParams(parametros)
  });
  const datos = await response.json().catch(() => ({}));
  if (!response.ok || !datos.access_token) {
    const detalle = datos.message || datos.error_description || datos.error || `HTTP ${response.status}`;
    throw new Error(`Mercado Libre rechazó la autorización: ${detalle}`);
  }
  return {
    access_token: String(datos.access_token),
    refresh_token: String(datos.refresh_token || parametros.refresh_token || ''),
    token_type: String(datos.token_type || 'bearer'),
    user_id: Number(datos.user_id) || 0,
    scope: String(datos.scope || ''),
    expires_at: Date.now() + Math.max(60, Number(datos.expires_in) || 21600) * 1000
  };
}

async function guardarTokenMercadoLibre(token) {
  await db.ref(ML_TOKEN_PATH).set(cifrarTokenMercadoLibre(token));
}

async function cargarTokenMercadoLibre() {
  const snap = await db.ref(ML_TOKEN_PATH).get();
  return descifrarTokenMercadoLibre(snap.val());
}

async function obtenerAccessTokenMercadoLibre() {
  asegurarConfiguracionMercadoLibre();
  let token = await cargarTokenMercadoLibre();
  if (!token || !token.access_token) throw new Error('Mercado Libre necesita autorizarse una vez desde /mercadolibre/oauth/start');
  if (Number(token.expires_at) > Date.now() + 2 * 60 * 1000) return token.access_token;
  if (!token.refresh_token) throw new Error('Mercado Libre requiere una nueva autorización');
  token = await solicitarTokenMercadoLibre({
    grant_type: 'refresh_token',
    client_id: ML_CLIENT_ID,
    client_secret: ML_CLIENT_SECRET,
    refresh_token: token.refresh_token
  });
  await guardarTokenMercadoLibre(token);
  return token.access_token;
}

async function estadoOAuthMercadoLibre() {
  const configurado = !!(ML_CLIENT_ID && ML_CLIENT_SECRET && ML_REDIRECT_URI && ML_TOKEN_KEY);
  if (!configurado) return { configurado:false, autorizado:false, mensaje:'Falta configurar OAuth de Mercado Libre en el servicio' };
  try {
    const token = await cargarTokenMercadoLibre();
    const venceEn = Number(token && token.expires_at) || 0;
    return {
      configurado:true,
      autorizado:!!(token && token.access_token),
      vigente:venceEn > Date.now() + 2 * 60 * 1000,
      venceEn:venceEn || null,
      mensaje:token && token.access_token ? 'OAuth de Mercado Libre disponible' : 'Mercado Libre requiere autorización'
    };
  } catch (error) {
    return { configurado:true, autorizado:false, vigente:false, mensaje:'No se pudo leer la autorización de Mercado Libre' };
  }
}

async function iniciarOAuthMercadoLibre(req, res) {
  const uid = await oauthAuthorization.authorize(req);
  const state = firmarEstadoOAuthMercadoLibre();
  await oauthAuthorization.register(state, uid);
  const destino = new URL('https://auth.mercadolibre.com.ar/authorization');
  destino.searchParams.set('response_type', 'code');
  destino.searchParams.set('client_id', ML_CLIENT_ID);
  destino.searchParams.set('redirect_uri', ML_REDIRECT_URI);
  destino.searchParams.set('state', state);
  res.writeHead(302, { Location: destino.toString(), 'Cache-Control':'no-store' });
  res.end();
}

async function completarOAuthMercadoLibre(url, res) {
  asegurarConfiguracionMercadoLibre();
  const code = String(url.searchParams.get('code') || '');
  const state = String(url.searchParams.get('state') || '');
  if (!code || !validarEstadoOAuthMercadoLibre(state)) throw new Error('La autorización de Mercado Libre no es válida o venció');
  await oauthAuthorization.consume(state);
  const token = await solicitarTokenMercadoLibre({
    grant_type: 'authorization_code',
    client_id: ML_CLIENT_ID,
    client_secret: ML_CLIENT_SECRET,
    code,
    redirect_uri: ML_REDIRECT_URI
  });
  await guardarTokenMercadoLibre(token);
  sendHtml(res, 200, '<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Mercado Libre conectado</title><body style="margin:0;background:#0f1117;color:#f5f7fb;font:16px system-ui;display:grid;place-items:center;min-height:100vh"><main style="max-width:560px;padding:36px;border:1px solid #303644;border-radius:18px;background:#1a1e29;text-align:center"><h1 style="color:#39d98a">Mercado Libre conectado</h1><p>SisVentas ya puede consultar precios mediante la API oficial y renovar el acceso automáticamente.</p><p>Podés cerrar esta pestaña.</p></main></body></html>');
}

function extraerTokenBearer(authorization) {
  const match = String(authorization || '').match(/^Bearer\s+([^\s]+)$/i);
  return match ? match[1] : '';
}

async function autenticarSolicitud(req) {
  if (!REQUIRE_FIREBASE_AUTH) return null;
  const token = extraerTokenBearer(req.headers.authorization);
  if (!token) {
    const error = new Error('Sesión Firebase requerida');
    error.statusCode = 401;
    throw error;
  }
  try {
    return await businessAuth.verifyIdToken(token, true);
  } catch (causa) {
    console.error('[auth-verificacion]', String(causa.code || 'sin-codigo'));
    const error = new Error('Sesión Firebase inválida o vencida');
    error.statusCode = 401;
    throw error;
  }
}

function readBody(req, limit = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > limit) {
        reject(new Error('Solicitud demasiado grande'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try { resolve(body ? JSON.parse(body) : {}); }
      catch (e) { reject(new Error('JSON inválido')); }
    });
    req.on('error', reject);
  });
}

function normalizarTexto(v) {
  return String(v || '').trim().toLowerCase();
}

function normalizarUrl(url) {
  const u = String(url || '').trim();
  if (!u) return '';
  return /^https?:\/\//i.test(u) ? u : `https://${u}`;
}

function tipoProveedor(proveedor, url) {
  const txt = `${proveedor.nombre || ''} ${proveedor.web || ''} ${url || ''}`.toLowerCase();
  if (txt.includes('biosegur')) return 'biosegur';
  if (txt.includes('free-electron') || txt.includes('free electron')) return 'free_electron';
  if (txt.includes('tecnoprices')) return 'tecnoprices';
  if (txt.includes('mercadolibre.com.ar') || txt.includes('mercado libre') || txt.includes('mercadolibre') || txt.includes('meli.la')) return 'mercado_libre';
  return '';
}

function esUrlMercadoLibre(url) {
  try {
    const host = new URL(normalizarUrl(url)).hostname.toLowerCase();
    return /(^|\.)mercadolibre\.com\.ar$/.test(host) || host === 'meli.la';
  }
  catch (_) { return false; }
}

function esDestinoMercadoLibreArgentina(url) {
  try { return /(^|\.)mercadolibre\.com\.ar$/.test(new URL(normalizarUrl(url)).hostname.toLowerCase()); }
  catch (_) { return false; }
}

function idsMercadoLibreDesdeUrl(url) {
  try {
    const parsed = new URL(normalizarUrl(url));
    const normalizarId = (valor) => String(valor || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const esCatalogo = (valor) => /^MLA[A-Z]*\d{6,}$/.test(valor);
    // Mercado Libre puede dejar wid luego del # en enlaces compartidos desde
    // resultados. Aunque no viaje al servidor web, sí identifica el item que
    // el usuario quiso cotizar y debe priorizarse sobre el catálogo genérico.
    const parametrosFragmento = new URLSearchParams(String(parsed.hash || '').replace(/^#/, ''));
    // Las publicaciones antiguas suelen redirigir a /up/MLAU... y Mercado
    // Libre conserva el artículo concreto dentro de pdp_filters=item_id:MLA….
    // Es el mismo rol que wid: no debe perderse al consultar el catálogo.
    const filtroItem = [
      parsed.searchParams.get('pdp_filters'),
      parsed.searchParams.get('filters'),
      parsed.searchParams.get('filter')
    ].filter(Boolean).join(' ').match(/item_id\s*[:=]\s*(MLA-?\d{6,})/i);
    const itemQuery = normalizarId(
      parsed.searchParams.get('wid') || parsed.searchParams.get('item_id') ||
      parametrosFragmento.get('wid') || parametrosFragmento.get('item_id') ||
      (filtroItem && filtroItem[1])
    );
    const productoPath = normalizarId((parsed.pathname.match(/\/(?:p|up)\/(MLA[A-Z]*-?\d{6,})/i) || [])[1]);
    // Una URL /p/MLA... identifica un producto de catálogo, no un item.
    // El mismo número no debe enviarse a /items porque Mercado Libre responde 403.
    const itemPath = productoPath ? '' : normalizarId((parsed.pathname.match(/\/(MLA-?\d{6,})/i) || [])[1]);
    return {
      itemId: /^MLA\d{6,}$/.test(itemQuery) ? itemQuery : (/^MLA\d{6,}$/.test(itemPath) ? itemPath : ''),
      productoId: esCatalogo(productoPath) ? productoPath : ''
    };
  } catch (_) {
    return { itemId:'', productoId:'' };
  }
}

function itemIdMercadoLibreDesdeHtml(html, productoId = '') {
  const texto = String(html || '')
    .replace(/&quot;/gi, '"')
    .replace(/\\u0026/gi, '&')
    .replace(/%3A/gi, ':')
    .replace(/%3D/gi, '=')
    .replace(/%2F/gi, '/');
  const producto = String(productoId || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const patrones = [];
  if (/^MLA\d{6,}$/.test(producto)) {
    patrones.push(new RegExp(`itemId=(MLA-?\\d{6,})[^"'<>]{0,180}productId=${producto}`, 'i'));
  }
  patrones.push(
    /\/noindex\/services\/(MLA-?\d{6,})\/payments/i,
    /["']item_id["']\s*:\s*["'](MLA-?\d{6,})["']/i,
    /(?:itemId|item_id)=(MLA-?\d{6,})/i
  );
  for (const patron of patrones) {
    const match = texto.match(patron);
    const id = String(match && match[1] || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (/^MLA\d{6,}$/.test(id)) return id;
  }
  return '';
}

async function descubrirItemMercadoLibreDesdePagina(urlExacta, productoId) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(normalizarUrl(urlExacta), {
      headers: {
        accept:'text/html,application/xhtml+xml',
        'accept-language':'es-AR,es;q=0.9',
        'user-agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/132 Safari/537.36'
      },
      redirect:'follow',
      signal:controller.signal
    });
    if (!response.ok) throw new Error(`La página de Mercado Libre respondió ${response.status}`);
    const itemId = itemIdMercadoLibreDesdeHtml(await response.text(), productoId);
    if (!itemId) throw new Error('La página no informó la publicación vigente');
    return itemId;
  } finally {
    clearTimeout(timer);
  }
}

function filtrosMercadoLibreDesdeUrl(url) {
  try {
    const parsed = new URL(normalizarUrl(url));
    const filtros = [
      parsed.searchParams.get('pdp_filters'),
      parsed.searchParams.get('filters'),
      parsed.searchParams.get('filter')
    ].filter(Boolean).join(' ');
    const tienda = String(filtros).match(/official_store\s*[:=]\s*(\d+)/i);
    return { officialStoreId: tienda ? Number(tienda[1]) : 0 };
  } catch (_) {
    return { officialStoreId:0 };
  }
}

function publicacionesCompatiblesMercadoLibre(resultados, productoId, officialStoreId) {
  const productoNormalizado = String(productoId || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const tienda = Number(officialStoreId) || 0;
  return (Array.isArray(resultados) ? resultados : []).filter((item) => {
    if (!item || !(Number(item.price) > 0)) return false;
    if (item.currency_id && String(item.currency_id).toUpperCase() !== 'ARS') return false;
    if (item.status && String(item.status).toLowerCase() !== 'active') return false;
    const catalogo = String(item.catalog_product_id || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (productoNormalizado && catalogo && catalogo !== productoNormalizado) return false;
    const tiendaItem = Number(item.official_store_id || (item.seller && item.seller.official_store_id)) || 0;
    if (tienda && tiendaItem !== tienda) return false;
    return true;
  });
}

function seleccionarPublicacionMercadoLibre(resultados, productoId, officialStoreId, ordenarPorPrecio = true) {
  const compatibles = publicacionesCompatiblesMercadoLibre(resultados, productoId, officialStoreId);
  if (ordenarPorPrecio) compatibles.sort((a, b) => Number(a.price) - Number(b.price));
  return compatibles[0] || null;
}

function seleccionarPublicacionConsensoMercadoLibre(resultados, productoId, officialStoreId) {
  const compatibles = publicacionesCompatiblesMercadoLibre(resultados, productoId, officialStoreId);
  if (!compatibles.length) return null;
  const frecuencias = new Map();
  compatibles.forEach((item, indice) => {
    const clave = Number(item.price).toFixed(2);
    const grupo = frecuencias.get(clave) || { cantidad:0, primerIndice:indice };
    grupo.cantidad += 1;
    frecuencias.set(clave, grupo);
  });
  const precioConsenso = [...frecuencias.entries()].sort((a, b) =>
    b[1].cantidad - a[1].cantidad || a[1].primerIndice - b[1].primerIndice
  )[0][0];
  return compatibles.find((item) => Number(item.price).toFixed(2) === precioConsenso) || compatibles[0];
}

async function resolverGanadorMercadoLibre(publicacion, trace, apiGet = obtenerJsonMercadoLibre) {
  const itemId = String(publicacion && (publicacion.item_id || publicacion.id) || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (!/^MLA\d{6,}$/.test(itemId)) return publicacion || null;
  try {
    const competencia = await apiGet(`/items/${encodeURIComponent(itemId)}/price_to_win?siteId=MLA&version=v2`);
    const ganador = competencia && competencia.winner;
    const ganadorId = String(ganador && (ganador.item_id || ganador.id) || '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
    if (!ganador || !(Number(ganador.price) > 0) || !/^MLA\d{6,}$/.test(ganadorId)) return publicacion;
    const detalle = await apiGet(`/items/${encodeURIComponent(ganadorId)}`).catch(() => null);
    trace.push({ step:'mercado_libre_ganador_competencia', at:new Date().toISOString(), itemId:ganadorId, precioArs:Number(ganador.price) });
    // Mantener los metadatos de la publicación de catálogo (en especial
    // catalog_product_id): price_to_win puede traer sólo id/precio.
    return { ...publicacion, ...(detalle || {}), ...ganador, id:ganadorId, item_id:ganadorId, price:Number(ganador.price) };
  } catch (errorCompetencia) {
    trace.push({ step:'mercado_libre_ganador_competencia_fallo', at:new Date().toISOString(), mensaje:errorCompetencia.message || String(errorCompetencia) });
    return publicacion;
  }
}

function numeroPrecioMercadoLibre(valor) {
  const numero = Number(valor);
  return Number.isFinite(numero) && numero > 0 ? numero : 0;
}

function datosMercadoLibreDesdeFuente(fuente, producto) {
  if (!fuente) return null;
  const oferta = fuente.sale_price && typeof fuente.sale_price === 'object' ? fuente.sale_price : {};
  // En publicaciones con promoción Mercado Libre puede dejar el precio vigente
  // exclusivamente en sale_price.amount; price/base_price representan el valor
  // de lista. Siempre se toma primero el importe final de la oferta.
  const precioActualArs = numeroPrecioMercadoLibre(
    oferta.amount || oferta.price || fuente.price || fuente.base_price || fuente.original_price
  );
  const moneda = String(oferta.currency_id || fuente.currency_id || fuente.currency || '').toUpperCase();
  if (!precioActualArs) return null;
  if (moneda && moneda !== 'ARS') throw new Error(`La publicación informa moneda ${moneda}; no se guardará como pesos argentinos`);
  let precioOriginalArs = numeroPrecioMercadoLibre(
    oferta.regular_amount || oferta.original_amount || fuente.original_price || fuente.base_price || fuente.price
  ) || precioActualArs;
  if (precioOriginalArs < precioActualArs) precioOriginalArs = precioActualArs;
  const descuentoInformado = Number(oferta.discount_rate || oferta.discount_percentage || fuente.discount_rate) || 0;
  const porcentajeDescuento = descuentoInformado > 0
    ? descuentoInformado
    : precioOriginalArs > precioActualArs
      ? Math.round(((precioOriginalArs - precioActualArs) / precioOriginalArs) * 10000) / 100
      : 0;
  const enPromocion = precioOriginalArs > precioActualArs + 0.005 || porcentajeDescuento > 0;
  const estado = String(fuente.status || '').toLowerCase();
  const cantidad = Number(fuente.available_quantity);
  const disponibilidad = estado && estado !== 'active'
    ? 'sin_stock'
    : Number.isFinite(cantidad) && cantidad <= 0
      ? 'sin_stock'
      : Number.isFinite(cantidad) && cantidad > 0
        ? 'disponible'
        : 'no_verificado';
  return {
    ficha:fichaDesdeApi(fuente, producto || {}),
    // precioArs se conserva para los consumidores actuales del cotizador.
    precioArs:precioActualArs,
    precioActualArs,
    precioOriginalArs,
    enPromocion,
    porcentajeDescuento,
    disponibilidad,
    titulo:String(fuente.title || fuente.name || (producto && producto.name) || ''),
    moneda:moneda || 'ARS',
    itemId:String(fuente.id || fuente.item_id || ''),
    catalogProductId:String(fuente.catalog_product_id || (producto && producto.id) || '')
  };
}

function validarIdentidadMercadoLibreOficial(urlExacta, productoSolicitado, datos) {
  const titulo = String(datos && datos.titulo || '').trim();
  if (titulo) return validarIdentidadProducto(productoSolicitado, titulo);
  const ids = idsMercadoLibreDesdeUrl(urlExacta);
  const diagnostico = datos && datos.diagnosticoMercadoLibre || {};
  const normalizarId = (valor) => String(valor || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const itemCoincide = !!ids.itemId && normalizarId(diagnostico.itemIdUtilizado || datos && datos.itemId) === ids.itemId;
  const catalogoCoincide = !!ids.productoId && normalizarId(diagnostico.catalogProductId || datos && datos.catalogProductId) === ids.productoId;
  // En respuestas resumidas de la API oficial puede faltar el título. La
  // identidad sigue siendo comprobable cuando la API confirmó el item concreto
  // (wid) o el catálogo solicitado; no se aplica a la lectura visual ni a otros
  // proveedores.
  if (itemCoincide || catalogoCoincide) {
    return { ok:true, confianza:1, fuente:'mercado_libre_api_identificador_oficial' };
  }
  return {ok:false,mensaje:'La API no confirmó el identificador de la URL solicitada'};
}

async function obtenerJsonMercadoLibre(ruta) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const consultar = async (endpoint, accessToken) => fetch(`https://api.mercadolibre.com${endpoint}`, {
      headers: {
        accept:'application/json',
        'accept-language':'es-AR,es;q=0.9',
        'user-agent':'SisVentas-Nixa/2.0',
        ...(accessToken ? { authorization:`Bearer ${accessToken}` } : {})
      },
      signal:controller.signal
    });
    // Los datos públicos de ítems, catálogos y búsquedas no requieren OAuth.
    // Así una autorización vencida no desvía un precio válido al navegador.
    let response = await consultar(ruta, '');
    if ((response.status === 401 || response.status === 403) && !controller.signal.aborted) {
      const accessToken = await obtenerAccessTokenMercadoLibre();
      response = await consultar(ruta, accessToken);
    }
    // Mercado Libre mantiene oficialmente el endpoint multiget. Algunas
    // configuraciones rechazan /items/{id}, pero permiten la misma lectura
    // por /items?ids=...; sólo se usa para el mismo ID solicitado.
    const itemMatch = String(ruta || '').match(/^\/items\/(MLA\d{6,})$/i);
    if (!response.ok && itemMatch && !controller.signal.aborted) {
      const itemId = String(itemMatch[1]).toUpperCase();
      let multi = await consultar(`/items?ids=${encodeURIComponent(itemId)}&attributes=id,title,price,original_price,sale_price,currency_id,status,available_quantity,catalog_product_id,official_store_id,attributes,pictures,secure_thumbnail`, '');
      if ((multi.status === 401 || multi.status === 403) && !controller.signal.aborted) {
        const accessToken = await obtenerAccessTokenMercadoLibre();
        multi = await consultar(`/items?ids=${encodeURIComponent(itemId)}&attributes=id,title,price,original_price,sale_price,currency_id,status,available_quantity,catalog_product_id,official_store_id,attributes,pictures,secure_thumbnail`, accessToken);
      }
      if (multi.ok) {
        const lote = await multi.json();
        const entrada = Array.isArray(lote) ? lote[0] : null;
        if (entrada && Number(entrada.code) === 200 && entrada.body) return entrada.body;
      }
    }
    if (!response.ok) {
      // Mercado Libre suele acompañar un 401/403 con el motivo real en JSON.
      // Conservarlo permite diferenciar token rechazado, aplicación sin permiso
      // o publicación restringida, sin exponer nunca el access token.
      const detalle = await response.text().catch(() => '');
      const detalleSeguro = String(detalle || '')
        .replace(/[\r\n\t]+/g, ' ')
        .replace(/Bearer\s+[^\s"']+/gi, 'Bearer [oculto]')
        .slice(0, 320);
      throw new Error(`API Mercado Libre respondió ${response.status}${detalleSeguro ? `: ${detalleSeguro}` : ''}`);
    }
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

function puntajeProductoMercadoLibre(urlExacta, producto) {
  let destino = '';
  try {
    destino = decodeURIComponent(new URL(normalizarUrl(urlExacta)).pathname);
  } catch (_) {
    destino = String(urlExacta || '');
  }
  const limpiar = (valor) => String(valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ');
  const tokens = [...new Set(limpiar(`${producto && producto.name || ''} ${producto && producto.family_name || ''}`)
    .split(' ')
    .filter((token) => token.length > 2))];
  const textoDestino = limpiar(destino);
  return tokens.reduce((total, token) => total + (textoDestino.includes(token) ? 1 : 0), 0);
}

async function buscarGanadorEnHijosMercadoLibre(producto, urlExacta, officialStoreId, trace) {
  const idsPickers = (producto && producto.pickers || []).flatMap((picker) =>
    (picker && picker.products || []).map((variante) => variante && variante.product_id)
  );
  const ids = [...new Set([...(producto && producto.children_ids || []), ...idsPickers]
    .map((id) => String(id || '').toUpperCase().replace(/[^A-Z0-9]/g, ''))
    .filter((id) => /^MLA\d{6,}$/.test(id)))].slice(0, 24);
  if (!ids.length) return null;

  trace.push({ step:'mercado_libre_api_hijos', at:new Date().toISOString(), cantidad:ids.length });
  const hijos = (await Promise.all(ids.map((id) =>
    obtenerJsonMercadoLibre(`/products/${encodeURIComponent(id)}`).catch(() => null)
  )))
    .filter(Boolean)
    .sort((a, b) => puntajeProductoMercadoLibre(urlExacta, b) - puntajeProductoMercadoLibre(urlExacta, a));

  for (const hijo of hijos) {
    const ganador = hijo && hijo.buy_box_winner;
    const itemId = String(ganador && (ganador.item_id || ganador.id) || '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
    if (!/^MLA\d{6,}$/.test(itemId)) continue;
    const candidato = await obtenerJsonMercadoLibre(`/items/${encodeURIComponent(itemId)}`).catch(() => ganador || null);
    if (officialStoreId && Number(candidato && candidato.official_store_id) !== Number(officialStoreId)) continue;
    trace.push({
      step:'mercado_libre_ganador_hijo',
      at:new Date().toISOString(),
      productoId:hijo.id || '',
      itemId
    });
    return { item:candidato, producto:hijo };
  }
  return null;
}

async function extraerProductoMercadoLibreApi(urlExacta, trace = [], apiGet = obtenerJsonMercadoLibre) {
  const ids = idsMercadoLibreDesdeUrl(urlExacta);
  const filtros = filtrosMercadoLibreDesdeUrl(urlExacta);
  const diagnostico = {
    catalogProductId:ids.productoId || '',
    wid:ids.itemId || '',
    itemIdUtilizado:'',
    precioObtenidoPorApi:0,
    precioOriginalArs:0,
    enPromocion:false,
    porcentajeDescuento:0,
    causaFallo:''
  };
  trace.push({
    step:'mercado_libre_ids_resueltos',
    at:new Date().toISOString(),
    catalogProductId:diagnostico.catalogProductId,
    wid:diagnostico.wid
  });
  let item = null;
  let producto = null;

  if (ids.itemId) {
    trace.push({ step:'mercado_libre_api_item_prioritario', at:new Date().toISOString(), itemId:ids.itemId, wid:ids.itemId });
    try {
      item = await apiGet(`/items/${encodeURIComponent(ids.itemId)}`);
      const catalogoItem = String(item && item.catalog_product_id || '').toUpperCase();
      if (ids.productoId && catalogoItem && catalogoItem !== ids.productoId) {
        trace.push({ step:'mercado_libre_wid_catalogo_distinto', at:new Date().toISOString(), wid:ids.itemId, catalogProductId:ids.productoId, catalogProductIdItem:catalogoItem });
        item = null;
      } else {
        diagnostico.itemIdUtilizado = String(item && item.id || ids.itemId);
      }
    } catch (errorItem) {
      diagnostico.causaFallo = `No se pudo consultar wid ${ids.itemId}: ${errorItem.message || String(errorItem)}`;
      trace.push({ step:'mercado_libre_api_item_fallo', at:new Date().toISOString(), itemId:ids.itemId, mensaje:errorItem.message || String(errorItem) });
    }
  }

  if (!item && ids.productoId) {
    trace.push({ step:'mercado_libre_api_publicaciones_producto', at:new Date().toISOString(), productoId:ids.productoId, officialStoreId:filtros.officialStoreId || 0 });
    try {
      const publicaciones = await apiGet(`/products/${encodeURIComponent(ids.productoId)}/items`);
      trace.push({
        step:'mercado_libre_publicaciones_candidatas',
        at:new Date().toISOString(),
        candidatas:(Array.isArray(publicaciones && publicaciones.results) ? publicaciones.results : []).slice(0, 12).map((candidato) => ({
          itemId:candidato && (candidato.item_id || candidato.id) || '',
          precioArs:Number(candidato && candidato.price) || 0,
          tipo:candidato && candidato.listing_type_id || '',
          nivel:candidato && candidato.tier || '',
          tienda:Number(candidato && candidato.official_store_id) || 0,
          etiquetas:Array.isArray(candidato && candidato.tags) ? candidato.tags.slice(0, 8) : []
        }))
      });
      const candidatasCompatibles = publicacionesCompatiblesMercadoLibre(publicaciones && publicaciones.results, ids.productoId, filtros.officialStoreId);
      // Si /items/{wid} fue restringido, el catálogo sigue informando la misma
      // publicación concreta. Preferirla evita reemplazar el enlace pedido por
      // otra oferta del mismo catálogo.
      item = candidatasCompatibles.find((candidata) => String(candidata && (candidata.id || candidata.item_id) || '')
        .toUpperCase().replace(/[^A-Z0-9]/g, '') === ids.itemId) ||
        seleccionarPublicacionConsensoMercadoLibre(candidatasCompatibles, ids.productoId, filtros.officialStoreId);
      if (item) {
        // /products/{catalogo}/items ya garantiza el catálogo de origen, pero
        // algunas respuestas resumidas omiten catalog_product_id.
        if (!item.catalog_product_id) item = { ...item, catalog_product_id:ids.productoId };
        item = await resolverGanadorMercadoLibre(item, trace, apiGet);
        // price_to_win también puede devolver un winner sin catalog_product_id;
        // conservar el catálogo confirmado por el endpoint de publicaciones.
        if (!item.catalog_product_id) item = { ...item, catalog_product_id:ids.productoId };
        producto = await apiGet(`/products/${encodeURIComponent(ids.productoId)}`).catch(() => null);
        trace.push({
          step:'mercado_libre_publicacion_producto_encontrada',
          at:new Date().toISOString(),
          itemId:item.id || item.item_id || '',
          precioArs:Number(item.price) || 0
        });
      } else {
        trace.push({ step:'mercado_libre_api_publicaciones_sin_resultado', at:new Date().toISOString() });
      }
    } catch (errorPublicaciones) {
      trace.push({ step:'mercado_libre_api_publicaciones_fallo', at:new Date().toISOString(), mensaje:errorPublicaciones.message || String(errorPublicaciones) });
    }
  }

  if (!item && ids.productoId) {
    const params = new URLSearchParams({ catalog_product_id:ids.productoId, limit:'50' });
    if (filtros.officialStoreId) params.set('official_store_id', String(filtros.officialStoreId));
    trace.push({ step:'mercado_libre_api_catalogo', at:new Date().toISOString(), productoId:ids.productoId, officialStoreId:filtros.officialStoreId || 0 });
    try {
      const busqueda = await apiGet(`/sites/MLA/search?${params.toString()}`);
      item = seleccionarPublicacionMercadoLibre(busqueda && busqueda.results, ids.productoId, filtros.officialStoreId);
      if (item) {
        trace.push({ step:'mercado_libre_publicacion_encontrada', at:new Date().toISOString(), itemId:item.id || '', precioArs:Number(item.price) || 0 });
      }
    } catch (errorBusqueda) {
      trace.push({ step:'mercado_libre_api_catalogo_fallo', at:new Date().toISOString(), mensaje:errorBusqueda.message || String(errorBusqueda) });
    }
  }

  if (!item && ids.productoId) {
    trace.push({ step:'mercado_libre_descubrir_publicacion', at:new Date().toISOString(), productoId:ids.productoId });
    try {
      const itemId = await descubrirItemMercadoLibreDesdePagina(urlExacta, ids.productoId);
      const candidato = await apiGet(`/items/${encodeURIComponent(itemId)}`);
      if (filtros.officialStoreId && Number(candidato && candidato.official_store_id) !== filtros.officialStoreId) {
        throw new Error('La publicación encontrada no pertenece a la tienda oficial indicada');
      }
      item = candidato;
      trace.push({ step:'mercado_libre_publicacion_descubierta', at:new Date().toISOString(), itemId });
    } catch (errorDescubrimiento) {
      trace.push({ step:'mercado_libre_descubrimiento_fallo', at:new Date().toISOString(), mensaje:errorDescubrimiento.message || String(errorDescubrimiento) });
    }
  }

  if (!item && ids.productoId) {
    trace.push({ step:'mercado_libre_api_producto_respaldo', at:new Date().toISOString(), productoId:ids.productoId });
    try {
      producto = await apiGet(`/products/${encodeURIComponent(ids.productoId)}`);
      const ganador = producto && producto.buy_box_winner;
      const itemIdGanador = String(ganador && (ganador.item_id || ganador.id) || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (/^MLA\d{6,}$/.test(itemIdGanador)) {
        item = await apiGet(`/items/${encodeURIComponent(itemIdGanador)}`).catch(() => ganador || null);
      }
      if (!item) {
        const hallazgo = await buscarGanadorEnHijosMercadoLibre(producto, urlExacta, filtros.officialStoreId, trace);
        if (hallazgo) {
          item = hallazgo.item;
          producto = hallazgo.producto;
        }
      }
    } catch (errorProducto) {
      trace.push({ step:'mercado_libre_api_producto_fallo', at:new Date().toISOString(), mensaje:errorProducto.message || String(errorProducto) });
    }
  }

  const fuente = item || (producto && producto.buy_box_winner) || producto || null;
  const datos = datosMercadoLibreDesdeFuente(fuente, producto);
  if (!datos) {
    diagnostico.causaFallo = diagnostico.causaFallo || 'La API oficial no informó precio vigente para el item/catálogo resuelto';
    const error = new Error('La API oficial no informó un precio vigente');
    error.diagnosticoMercadoLibre = diagnostico;
    throw error;
  }
  diagnostico.itemIdUtilizado = datos.itemId || diagnostico.itemIdUtilizado || ids.itemId || '';
  diagnostico.catalogProductId = datos.catalogProductId || ids.productoId || '';
  diagnostico.precioObtenidoPorApi = datos.precioActualArs || datos.precioArs || 0;
  diagnostico.precioOriginalArs = datos.precioOriginalArs || diagnostico.precioObtenidoPorApi;
  diagnostico.enPromocion = !!datos.enPromocion;
  diagnostico.porcentajeDescuento = Number(datos.porcentajeDescuento) || 0;
  datos.fuente = 'mercado_libre_api_oficial';
  datos.diagnosticoMercadoLibre = diagnostico;
  return datos;
}

function precioMercadoLibreDesdeOgTitle(ogTitle) {
  const matchOg = String(ogTitle || '').match(/(?:^|\s[-–—]\s*)\$\s*([0-9]{1,3}(?:\.[0-9]{3})*(?:,[0-9]{1,2})?|[0-9]+(?:,[0-9]{1,2})?)(?:\s|$)/);
  if (!matchOg) return 0;
  const valorOg = matchOg[1];
  return /^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(valorOg)
    ? Number(valorOg.replace(/\./g, '').replace(',', '.'))
    : Number(valorOg.replace(',', '.'));
}

function metaMercadoLibreDesdeHtml(html, propiedad) {
  const texto = String(html || '');
  const nombre = String(propiedad || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const patrones = [
    new RegExp(`<meta[^>]+(?:property|name)=["']${nombre}["'][^>]+content=["']([^"']+)["']`, 'i'),
    new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${nombre}["']`, 'i')
  ];
  for (const patron of patrones) {
    const match = texto.match(patron);
    if (match && match[1]) return match[1].replace(/&quot;/gi, '"').replace(/&amp;/gi, '&').trim();
  }
  return '';
}

function datosEstructuradosMercadoLibreDesdeHtml(html) {
  const scripts = String(html || '').matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
  const buscarProducto = (valor) => {
    if (!valor || typeof valor !== 'object') return null;
    if (String(valor['@type'] || '').toLowerCase() === 'product' && valor.offers) return valor;
    for (const clave of Object.keys(valor)) {
      const hallazgo = buscarProducto(valor[clave]);
      if (hallazgo) return hallazgo;
    }
    return null;
  };
  for (const script of scripts) {
    try {
      const producto = buscarProducto(JSON.parse(script[1]));
      if (!producto) continue;
      const oferta = Array.isArray(producto.offers) ? producto.offers[0] : producto.offers;
      const precioArs = Number(oferta && (oferta.price || oferta.lowPrice)) || 0;
      if (precioArs <= 0) continue;
      return {
        ficha:normalizarFicha({ nombre:producto.name || '', marca:typeof producto.brand === 'string' ? producto.brand : producto.brand && producto.brand.name || '', detalle:producto.description || '', imagenUrl:typeof producto.image === 'string' ? producto.image : Array.isArray(producto.image) ? (typeof producto.image[0] === 'string' ? producto.image[0] : producto.image[0] && producto.image[0].url) : producto.image && producto.image.url, fuente:'producto_jsonld' }),
        precioArs,
        titulo:String(producto.name || '').trim(),
        moneda:String(oferta && oferta.priceCurrency || 'ARS').toUpperCase(),
        disponibilidad:/instock/i.test(String(oferta && oferta.availability || '')) ? 'disponible' : 'no_verificado',
        catalogProductId:String(producto.productID || producto.sku || '').toUpperCase()
      };
    } catch (_) {}
  }
  return null;
}

async function extraerProductoMercadoLibreSeo(urlExacta) {
  const agentesSeo = [
    'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
    'Googlebot/2.1 (+http://www.google.com/bot.html)'
  ];
  let ultimoError = null;
  for (const userAgent of agentesSeo) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(normalizarUrl(urlExacta), {
        headers: {
          accept:'text/html,application/xhtml+xml',
          'accept-language':'es-AR,es;q=0.9',
          // Los agentes de vista previa reciben los metadatos públicos de la
          // ficha sin necesitar la sesión de compra del usuario.
          'user-agent':userAgent
        },
        redirect:'follow',
        signal:controller.signal
      });
      if (!response.ok) throw new Error(`La página de Mercado Libre respondió ${response.status}`);
      const html = await response.text();
      if (/captcha|comprobemos que eres humano|verificaci[oó]n de seguridad|account-verification/i.test(html)) {
        const error = new Error('Mercado Libre bloqueó la consulta automática con una verificación de seguridad. No se pudo obtener la ficha ni el precio. Podés abrir la publicación y cargar los datos manualmente.');
        error.codigo = 'ML_VERIFICACION_SEGURIDAD';
        throw error;
      }
      if (/publicaci[oó]n pausada|publicaci[oó]n finalizada|producto no disponible/i.test(html)) {
        throw new Error('La publicación de Mercado Libre no está disponible');
      }
      const tituloOg = metaMercadoLibreDesdeHtml(html, 'og:title');
      const estructurado = datosEstructuradosMercadoLibreDesdeHtml(html);
      const precioOg = precioMercadoLibreDesdeOgTitle(tituloOg);
      const precioArs = precioOg || Number(estructurado && estructurado.precioArs) || 0;
      if (!precioArs) throw new Error('La ficha SEO no informó un precio vigente');
      return {
        precioArs,
        precioActualArs:precioArs,
        precioOriginalArs:precioArs,
        enPromocion:false,
        porcentajeDescuento:0,
        disponibilidad:estructurado && estructurado.disponibilidad === 'disponible'
          ? 'disponible'
          : (/stock disponible|comprar ahora|agregar al carrito/i.test(html) ? 'disponible' : extraerDisponibilidadProveedor(html)),
        titulo:(estructurado && estructurado.titulo) || tituloOg.replace(/\s[-–—]\s*\$\s*[\d.,]+\s*$/, '').trim(),
        moneda:(estructurado && estructurado.moneda) || metaMercadoLibreDesdeHtml(html, 'product:price:currency') || 'ARS',
        catalogProductId:estructurado && estructurado.catalogProductId || '',
        ficha:normalizarFicha({ ...(estructurado && estructurado.ficha || {}), nombre:estructurado && estructurado.titulo || tituloOg.replace(/\s[-–—]\s*\$\s*[\d.,]+\s*$/, '').trim(), detalle:estructurado && estructurado.ficha && estructurado.ficha.detalle || metaMercadoLibreDesdeHtml(html, 'og:description'), imagenUrl:estructurado && estructurado.ficha && estructurado.ficha.imagenUrl || metaMercadoLibreDesdeHtml(html, 'og:image'), fuente:'mercado_libre_seo' }, urlExacta),
        fuente:'mercado_libre_seo',
        selectorPrecio:precioOg ? 'meta[property="og:title"]' : 'script[type="application/ld+json"]'
      };
    } catch (error) {
      if (error.codigo === 'ML_VERIFICACION_SEGURIDAD') throw error;
      ultimoError = error;
    } finally {
      clearTimeout(timer);
    }
  }
  throw ultimoError || new Error('La ficha SEO no informó un precio vigente');
}

async function extraerProductoMercadoLibre(page) {
  // En las fichas actuales el SEO de Mercado Libre ya contiene el precio
  // vigente en la respuesta inicial. Priorizarlo evita esperar el DOM de
  // compra, que a veces se demora o se entrega reducido a automatizaciones.
  const ogTitle = await page.locator('meta[property="og:title"]').first().getAttribute('content').catch(() => '');
  const precioOpenGraph = precioMercadoLibreDesdeOgTitle(ogTitle);
  if (precioOpenGraph > 0) {
    const textoInicial = await page.locator('body').innerText({ timeout:4000 }).catch(() => '');
    if (/captcha|comprobemos que eres humano|verificaci[oó]n de seguridad/i.test(textoInicial)) throw new Error('Mercado Libre solicitó una verificación de seguridad');
    if (/publicaci[oó]n pausada|publicaci[oó]n finalizada|producto no disponible/i.test(textoInicial)) throw new Error('La publicación de Mercado Libre no está disponible');
    const tituloOg = String(ogTitle || '').replace(/\s[-–—]\s*\$\s*[\d.,]+\s*$/, '').trim();
    return {
      precioArs:precioOpenGraph,
      disponibilidad:/stock disponible|cantidad:\s*\d+|comprar ahora|agregar al carrito/i.test(textoInicial) ? 'disponible' : extraerDisponibilidadProveedor(textoInicial),
      titulo:tituloOg,
      moneda:'ARS',
      fuente:'mercado_libre_pagina',
      selectorPrecio:'meta[property="og:title"]'
    };
  }
  const bodyText = await page.locator('body').innerText({ timeout:10000 });
  if (/captcha|comprobemos que eres humano|verificaci[oó]n de seguridad/i.test(bodyText)) throw new Error('Mercado Libre solicitó una verificación de seguridad');
  if (/publicaci[oó]n pausada|publicaci[oó]n finalizada|producto no disponible/i.test(bodyText)) throw new Error('La publicación de Mercado Libre no está disponible');
  const selectoresPrecio = [
    '.ui-pdp-price__main-container .andes-money-amount',
    '.ui-pdp-price__second-line .andes-money-amount',
    '.ui-pdp-container__row--price .andes-money-amount',
    '[data-testid="price-part"] .andes-money-amount',
    '[itemprop="offers"].andes-money-amount',
    '.ui-pdp-price__part.andes-money-amount',
    // Algunas fichas nuevas dibujan el importe como imagen accesible
    // (alt="5399 pesos") y no exponen el nodo andes-money-amount.
    'main img[alt*="pesos" i], main [aria-label*="pesos" i]'
  ];
  await page.locator(selectoresPrecio.join(', ')).first().waitFor({ state:'attached', timeout:12000 }).catch(() => {});
  let precioArs = 0;
  let selectorPrecio = '';
  for (const selector of selectoresPrecio) {
    const candidatos = page.locator(selector);
    const cantidad = Math.min(await candidatos.count().catch(() => 0), 8);
    for (let i = 0; i < cantidad; i += 1) {
      const candidato = candidatos.nth(i);
      if (!await candidato.isVisible().catch(() => false)) continue;
      precioArs = await candidato.evaluate((el) => {
        const fraccion = el.querySelector('.andes-money-amount__fraction');
        const centavos = el.querySelector('.andes-money-amount__cents');
        const entero = String(fraccion ? fraccion.textContent : '').replace(/[^0-9]/g, '');
        const decimal = String(centavos ? centavos.textContent : '').replace(/[^0-9]/g, '').slice(0, 2);
        if (entero) return Number(entero + (decimal ? '.' + decimal : ''));
        const texto = String(el.getAttribute('aria-label') || el.getAttribute('alt') || el.textContent || '');
        const match = texto.match(/([\d][\d.,\s]*)\s*pesos/i);
        if (!match) return 0;
        const valor = match[1].replace(/\s/g, '');
        if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(valor)) return Number(valor.replace(/\./g, '').replace(',', '.'));
        return Number(valor.replace(/,/g, '')) || 0;
      }).catch(() => 0);
      if (precioArs > 0) {
        selectorPrecio = selector;
        break;
      }
    }
    if (precioArs > 0) break;
  }
  let schema = null;
  if (!precioArs) {
    precioArs = await page.locator('meta[property="product:price:amount"], meta[itemprop="price"]').first().getAttribute('content')
      .then((valor) => parseFloat(String(valor || '').replace(',', '.')) || 0)
      .catch(() => 0);
  }
  if (!precioArs) {
    schema = await page.locator('script[type="application/ld+json"]').evaluateAll((scripts) => {
      const recorrer = (v) => {
        if (!v || typeof v !== 'object') return null;
        if (String(v['@type'] || '').toLowerCase() === 'product' && v.offers) return v;
        for (const k of Object.keys(v)) { const encontrado = recorrer(v[k]); if (encontrado) return encontrado; }
        return null;
      };
      for (const script of scripts) {
        try { const encontrado = recorrer(JSON.parse(script.textContent || '{}')); if (encontrado) return encontrado; } catch (_) {}
      }
      return null;
    }).catch(() => null);
    const oferta = schema && schema.offers ? (Array.isArray(schema.offers) ? schema.offers[0] : schema.offers) : null;
    precioArs = parseFloat(oferta && (oferta.price || oferta.lowPrice)) || 0;
  }
  if (!precioArs) {
    // Las fichas actuales de Mercado Libre siempre publican el precio vigente
    // en og:title ("Producto - $ 5.399"), aun cuando el DOM de compra se
    // entregue de forma reducida a un navegador automatizado. Es un respaldo
    // público, acotado a la ficha principal y no a precios de sugerencias.
    precioArs = precioMercadoLibreDesdeOgTitle(await page.locator('meta[property="og:title"]').first().getAttribute('content').catch(() => ''));
    if (precioArs > 0) {
      selectorPrecio = 'meta[property="og:title"]';
    }
  }
  if (!precioArs) throw new Error('No se encontró el precio principal de la publicación');
  const ofertaSchema = schema && schema.offers ? (Array.isArray(schema.offers) ? schema.offers[0] : schema.offers) : null;
  const moneda = await page.locator('meta[itemprop="priceCurrency"]').first().getAttribute('content').catch(() => '')
    || (ofertaSchema && ofertaSchema.priceCurrency)
    || '';
  if (moneda && String(moneda).toUpperCase() !== 'ARS') {
    throw new Error(`La publicación informa moneda ${moneda}; no se guardará como pesos argentinos`);
  }
  const disponibilidad = /stock disponible|cantidad:\s*\d+|comprar ahora|agregar al carrito/i.test(bodyText) ? 'disponible' : extraerDisponibilidadProveedor(bodyText);
  const titulo = await page.locator('h1.ui-pdp-title').first().innerText({ timeout:3000 }).catch(() => '');
  return { precioArs, disponibilidad, titulo:titulo || (schema && schema.name) || '', moneda:moneda || 'ARS', fuente:'mercado_libre_pagina', selectorPrecio };
}

function respuestaRevisionIdentidadMercadoLibre({ proveedor, urlExacta, codigo, producto, datos, identidad, trace, debug }) {
  const precioCandidatoArs = Number(datos && (datos.precioActualArs || datos.precioArs)) || 0;
  const diagnosticoMercadoLibre = datos && datos.diagnosticoMercadoLibre || undefined;
  return {
    ok:false,
    error:false,
    codigo:'PRODUCT_IDENTITY_REQUIRES_CONFIRMATION',
    requiereConfirmacionIdentidad:true,
    mensaje:'Mercado Libre informó un precio, pero no permitió comprobar automáticamente que la publicación corresponda al producto. Abrí la página y confirmalo antes de actualizar.',
    motivoIdentidad:identidad && identidad.mensaje || 'No se pudo verificar el título del producto',
    proveedor:proveedor && proveedor.nombre || 'MERCADO LIBRE',
    codigoProducto:codigo || '',
    producto:producto || '',
    productoEncontrado:String(datos && datos.titulo || ''),
    url:urlExacta,
    urlConfirmacion:urlExacta,
    precioCandidatoArs,
    precioActualArs:precioCandidatoArs,
    precioOriginalArs:Number(datos && datos.precioOriginalArs) || precioCandidatoArs,
    moneda:String(datos && datos.moneda || 'ARS'),
    disponibilidadProveedor:datos && datos.disponibilidad || 'no_verificado',
    disponibilidadProveedorTexto:datos && datos.disponibilidad === 'disponible' ? 'Disponible' : datos && datos.disponibilidad === 'sin_stock' ? 'Sin stock' : 'No verificado',
    fuente:datos && datos.fuente || 'mercado_libre_revision_manual',
    diagnosticoMercadoLibre,
    identidad:identidad || { ok:false, confianza:0 },
    debug:debug ? { trace:trace || [], titulo:String(datos && datos.titulo || ''), fuente:datos && datos.fuente || '', diagnosticoMercadoLibre, identidad:identidad || null } : undefined
  };
}

async function cotizarMercadoLibre({ proveedor, url, codigo, producto, debug, confirmarIdentidadManual, incluirFicha = false, altaProducto = false }) {
  const urlExacta = normalizarUrl(url);
  if (!esUrlMercadoLibre(urlExacta)) throw new Error('La URL no corresponde a Mercado Libre Argentina');
  const trace = [{ step:'mercado_libre_inicio', at:new Date().toISOString(), urlExacta }];
  let browser = null, context = null;
  let errorApiMercadoLibre = null;
  try {
    const omkarKey = (process.env.OMKAR_MERCADO_LIBRE_API_KEY || '').trim();
    let datos = omkarKey
      ? await consultarPrecioMercadoLibreOmkar(urlExacta, idsMercadoLibreDesdeUrl(urlExacta), omkarKey)
      : await extraerProductoMercadoLibreApi(urlExacta, trace).catch((errorApi) => {
        errorApiMercadoLibre = errorApi;
        trace.push({ step:'mercado_libre_api_sin_resultado', at:new Date().toISOString(), mensaje:errorApi.message || String(errorApi) });
        return null;
      });
    if (!datos) {
      datos = await extraerProductoMercadoLibreSeo(urlExacta).catch((errorSeo) => {
        trace.push({ step:'mercado_libre_respaldo_seo_sin_resultado', at:new Date().toISOString(), mensaje:errorSeo.message || String(errorSeo) });
        if (errorSeo.codigo === 'ML_VERIFICACION_SEGURIDAD') throw errorSeo;
        return null;
      });
      if (datos) trace.push({ step:'mercado_libre_respaldo_seo_ok', at:new Date().toISOString(), precioArs:datos.precioArs });
    }
    if (!datos) {
      trace.push({ step:'mercado_libre_respaldo_visual', at:new Date().toISOString() });
      browser = await adquirirNavegador();
      context = await browser.newContext({
        locale:'es-AR',
        timezoneId:'America/Argentina/Buenos_Aires',
        userAgent:'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
        extraHTTPHeaders:{ 'accept-language':'es-AR,es;q=0.9' }
      });
      if (incluirFicha) await protegerNavegacionFicha(context, 'mercado_libre');
      const page = await context.newPage();
      page.setDefaultTimeout(10000);
      page.setDefaultNavigationTimeout(20000);
      // El respaldo Open Graph llega en la respuesta inicial; no esperar la
      // hidratación completa de Mercado Libre evita demoras por cada artículo.
      await page.goto(urlExacta, { waitUntil:'commit', timeout:15000 });
      if (!esDestinoMercadoLibreArgentina(page.url())) throw new Error('La URL redirigió fuera de Mercado Libre Argentina');
      // Una URL histórica puede redirigir a un catálogo actual. Reintentar la
      // API con la URL final conserva catalogo + item_id antes de leer el DOM.
      datos = await extraerProductoMercadoLibreApi(page.url(), trace).catch(() => null);
      if (!datos) datos = await extraerProductoMercadoLibre(page);
      if (incluirFicha) datos.ficha = await extraerFichaPagina(page);
      trace.push({ step:'mercado_libre_respaldo_visual_ok', at:new Date().toISOString(), precioArs:datos.precioArs, selectorPrecio:datos.selectorPrecio || '' });
    }
    const ids = idsMercadoLibreDesdeUrl(urlExacta);
    const itemExacto = String(datos.itemId || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const catalogoExacto = String(datos.catalogProductId || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    // La API oficial puede omitir title en algunos resultados de catálogo. Si
    // la URL trajo a la vez catálogo + wid y ambos coinciden con el item
    // consultado, esa referencia oficial es una validación de identidad más
    // fuerte que un título inexistente; no se debe descartar su precio válido.
    let identidad = !datos.titulo && ids.itemId && ids.productoId &&
      itemExacto === ids.itemId && catalogoExacto === ids.productoId
      ? { ok:true, confianza:1, metodo:'mercado_libre_wid_catalogo' }
      : identidadAlta(producto, datos.titulo, altaProducto, validarIdentidadProducto);
    if (!identidad.ok) {
      if (!confirmarIdentidadManual) {
        trace.push({ step:'mercado_libre_identidad_requiere_confirmacion', at:new Date().toISOString(), mensaje:identidad.mensaje || '' });
        return respuestaRevisionIdentidadMercadoLibre({ proveedor, urlExacta, codigo, producto, datos, identidad, trace, debug });
      }
      identidad = {
        ok:true,
        confianza:1,
        metodo:'confirmacion_manual_usuario',
        manual:true,
        motivoOriginal:identidad.mensaje || ''
      };
    }
    trace.push({ step:'mercado_libre_validado', at:new Date().toISOString(), precioArs:datos.precioArs, itemId:datos.itemId || '', metodo:identidad.metodo || 'titulo' });
    const diagnosticoMercadoLibre = datos.diagnosticoMercadoLibre || {
      catalogProductId:ids.productoId || '', wid:ids.itemId || '', itemIdUtilizado:datos.itemId || '',
      precioObtenidoPorApi:datos.precioActualArs || datos.precioArs || 0,
      precioOriginalArs:datos.precioOriginalArs || datos.precioArs || 0,
      enPromocion:!!datos.enPromocion, porcentajeDescuento:Number(datos.porcentajeDescuento) || 0,
      causaFallo:datos.fuente === 'mercado_libre_pagina' ? 'API oficial sin resultado; se usó respaldo visual' : ''
    };
    const ficha = incluirFicha ? normalizarFicha({ ...(datos.ficha || {}), nombre: datos.titulo || (datos.ficha && datos.ficha.nombre) || '' }, urlExacta) : undefined;
    return { ficha, ok:true, proveedor:proveedor.nombre || 'MERCADO LIBRE', codigo:codigo || '', producto:datos.titulo || producto || '', url:urlExacta, precioArs:datos.precioArs, precioActualArs:datos.precioActualArs || datos.precioArs, precioOriginalArs:datos.precioOriginalArs || datos.precioArs, enPromocion:!!datos.enPromocion, porcentajeDescuento:Number(datos.porcentajeDescuento) || 0, sinIva:false, ivaAlicuota:21, disponibilidadProveedor:datos.disponibilidad, disponibilidadProveedorTexto:datos.disponibilidad === 'disponible' ? 'Disponible' : datos.disponibilidad === 'sin_stock' ? 'Sin stock' : 'No verificado', fuente:datos.fuente || 'mercado_libre_url_exacta', fecha:new Date().toISOString(), tituloProveedor:datos.titulo, urlFinal:urlExacta, textoPrecio:`ARS ${datos.precioArs}`, selectorPrecio:datos.fuente || 'mercado_libre', moneda:datos.moneda || 'ARS', identidad, diagnosticoMercadoLibre, debug:debug ? { trace, titulo:datos.titulo, fuente:datos.fuente || '', itemId:datos.itemId || '', diagnosticoMercadoLibre, identidad } : undefined };
  } catch (error) {
    if (errorApiMercadoLibre && error.codigo !== 'ML_VERIFICACION_SEGURIDAD') {
      error.diagnosticoMercadoLibre = errorApiMercadoLibre.diagnosticoMercadoLibre;
      error.message = 'API oficial: ' + errorApiMercadoLibre.message + '. Respaldo visual: ' + error.message;
    }
    error.trace = trace.concat([{ step:'mercado_libre_error', at:new Date().toISOString(), mensaje:error.message || String(error) }]);
    throw error;
  } finally {
    if (context) await context.close().catch(() => {});
    if (browser) await browser.close().catch(() => {});
  }
}

function parsePrecioArs(texto) {
  const s = String(texto || '');
  const matches = [...s.matchAll(/\$\s*([0-9][0-9.,\s]*)/g)];
  const valores = matches.map((m) => {
    let token = String(m[1] || '').replace(/\s/g, '').replace(/[.,]+$/, '');
    if (!token) return 0;
    const ultimaComa = token.lastIndexOf(',');
    const ultimoPunto = token.lastIndexOf('.');
    let separadorDecimal = '';

    if (ultimaComa >= 0 && ultimoPunto >= 0) {
      separadorDecimal = ultimaComa > ultimoPunto ? ',' : '.';
    } else if (ultimaComa >= 0) {
      const decimales = token.length - ultimaComa - 1;
      if (decimales > 0 && decimales <= 2) separadorDecimal = ',';
    } else if (ultimoPunto >= 0) {
      const decimales = token.length - ultimoPunto - 1;
      const cantidadPuntos = (token.match(/\./g) || []).length;
      if (decimales > 0 && decimales <= 2 && cantidadPuntos === 1) separadorDecimal = '.';
    }

    if (!separadorDecimal) return parseFloat(token.replace(/[.,]/g, '')) || 0;
    const posicionDecimal = token.lastIndexOf(separadorDecimal);
    const entero = token.slice(0, posicionDecimal).replace(/[.,]/g, '');
    const decimal = token.slice(posicionDecimal + 1).replace(/[.,]/g, '');
    return parseFloat(`${entero || '0'}.${decimal || '0'}`) || 0;
  }).filter((n) => n > 0 && Number.isFinite(n));
  return valores.length ? valores[0] : 0;
}

function validarIdentidadProducto(productoSolicitado, tituloProveedor) {
  if (!String(tituloProveedor || "").trim()) return {ok:false,mensaje:"El proveedor no mostró un título de producto verificable"};
  // La URL cargada determina la publicación; el nombre del catálogo no la bloquea.
  return { ok:true, metodo:'url_exacta_sin_comparacion_nombre' };
}

async function textoVisiblePrimero(page, selectors) {
  for (const selector of selectors) {
    try {
      const locator = page.locator(selector).first();
      if (!await locator.count()) continue;
      const texto = String(await locator.innerText({ timeout:2500 })).trim();
      if (texto) return { texto, selector };
      const atributo = await locator.getAttribute('content');
      const content = atributo == null ? '' : String(atributo).trim();
      if (content) return { texto:`$ ${content}`, selector };
    } catch (_) {}
  }
  return { texto:'', selector:'' };
}

async function tituloVisibleProducto(page, tipo) {
  const selectores = tipo === 'mercado_libre'
    ? ['h1.ui-pdp-title']
    : ['h1.product-title', 'h1.h1', '.product-detail-name h1', '.product-name h1', '.product-name', 'main h1', 'h1'];
  const encontrado = await textoVisiblePrimero(page, selectores);
  return encontrado.texto || await page.title().catch(() => '');
}

function extraerPrecioEtiquetado(texto) {
  const body = String(texto || '');
  const patrones = [
    /(?:precio\s*(?:gremio|especial|web|contado|lista|sin\s+iva)?|contado|mayorista)[^\n\r$]{0,90}\$\s*([0-9][0-9.,\s]*)/i,
    /\$\s*([0-9][0-9.,\s]*?)\s*(?:\+\s*IVA|sin\s+IVA|impuestos?\s+incluidos?)/i
  ];
  for (const patron of patrones) {
    const coincidencia = body.match(patron);
    if (coincidencia) return parsePrecioArs(`$ ${coincidencia[1]}`);
  }
  return 0;
}

function extraerCondicionIva(texto) {
  const body = String(texto || '');
  const patronesAlicuota = [
    /IVA\s*[:(]?\s*([0-9]{1,2}(?:[.,][0-9]{1,2})?)\s*%/i,
    /([0-9]{1,2}(?:[.,][0-9]{1,2})?)\s*%\s*(?:de\s*)?IVA/i
  ];
  let ivaAlicuota = null;
  for (const patron of patronesAlicuota) {
    const coincidencia = body.match(patron);
    if (!coincidencia) continue;
    const valor = Number(String(coincidencia[1]).replace(',', '.'));
    if (Number.isFinite(valor) && valor >= 0 && valor <= 100) {
      ivaAlicuota = Math.round(valor * 100) / 100;
      break;
    }
  }
  const declaraSinIva = /precio\s+sin\s+iva|\+\s*iva|sin\s+iva/i.test(body);
  const declaraIncluido = /iva\s+incluido|impuestos?\s+incluidos?|precio\s+final(?:es)?\s+en\s+pesos/i.test(body);
  return {
    sinIva: declaraSinIva ? true : (declaraIncluido ? false : null),
    ivaAlicuota
  };
}

function validarMonedaPrecio(texto, monedaDeclarada) {
  const moneda = String(monedaDeclarada || '').trim().toUpperCase();
  if (moneda && moneda !== 'ARS') {
    return { ok:false, mensaje:`El proveedor informa moneda ${moneda}; no se guardará como pesos argentinos` };
  }
  if (/(?:US\$|U\$S|USD|D[ÓO]LARES?)/i.test(String(texto || ''))) {
    return { ok:false, mensaje:'El precio visible está expresado en dólares; no se guardará como pesos argentinos' };
  }
  return { ok:true, moneda:'ARS' };
}

async function extraerPrecioPaginaProveedor(page, tipo, bodyText) {
  const selectores = tipo === 'free_electron'
    ? [
        '.product-prices .product-price',
        '.current-price .price',
        '[itemprop="price"]',
        'meta[itemprop="price"]',
        'meta[property="product:price:amount"]'
      ]
    : [
        '.product-price',
        '.precio-producto',
        '.precio',
        '[itemprop="price"]',
        'meta[itemprop="price"]',
        'meta[property="product:price:amount"]'
      ];
  const encontrado = await textoVisiblePrimero(page, selectores);
  const textoPrecio = encontrado.texto;
  const monedaDeclarada = await page.locator('meta[itemprop="priceCurrency"], meta[property="product:price:currency"]').first()
    .getAttribute('content').catch(() => '');
  const monedaValida = validarMonedaPrecio(textoPrecio, monedaDeclarada);
  if (!monedaValida.ok) throw new Error(monedaValida.mensaje);
  const precioArs = parsePrecioArs(textoPrecio) || extraerPrecioEtiquetado(bodyText);
  if (!precioArs) {
    throw new Error('No se encontró un precio principal verificable; se conservó el valor anterior');
  }
  return {
    precioArs,
    textoPrecio:textoPrecio || 'Precio identificado por etiqueta',
    selectorPrecio:encontrado.selector || 'etiqueta_de_precio',
    moneda:'ARS'
  };
}

function validarSaltoPrecio(precioNuevo, precioAnterior) {
  const nuevo = Number(precioNuevo) || 0;
  const anterior = Number(precioAnterior) || 0;
  if (!(nuevo > 0)) return { ok:false, mensaje:'El proveedor devolvió un precio inválido' };
  if (!(anterior > 0)) return { ok:true };
  const relacion = nuevo / anterior;
  // Un actualizador diario nunca debe reemplazar silenciosamente un costo por
  // otro que cuadruplica (o reduce a la cuarta parte) el valor anterior. Esos
  // casos quedan para revisión manual y conservan el precio conocido.
  if (relacion > 4 || relacion < (1 / 4)) {
    return {
      ok:false,
      codigo:'PRICE_VARIATION_REQUIRES_APPROVAL',
      precioAnteriorArs:anterior,
      precioCandidatoArs:nuevo,
      relacion,
      mensaje:`Precio bloqueado por variación anormal: anterior ARS ${anterior.toFixed(2)}, recibido ARS ${nuevo.toFixed(2)}`
    };
  }
  return { ok:true };
}

function validarResultadoPrecioIndividual(resultado, precioAnterior) {
  const validacion = validarSaltoPrecio(resultado && resultado.precioArs, precioAnterior);
  if (!validacion.ok) {
    const error = new Error(validacion.mensaje);
    Object.assign(error, validacion);
    throw error;
  }
  return resultado;
}

async function clickSiExiste(page, selectors, timeout = 2500) {
  for (const selector of selectors) {
    try {
      const locator = page.locator(selector).first();
      await locator.waitFor({ state: 'visible', timeout });
      await locator.click();
      return true;
    } catch (_) {}
  }
  return false;
}

async function completarLoginBiosegur(page, proveedor) {
  const usuario = proveedor.usuario || proveedor.user || proveedor.email || '';
  const password = proveedor.password || proveedor.pass || proveedor.clave || '';
  if (!usuario || !password) {
    throw new Error('El proveedor BIOSEGUR no tiene usuario y contraseña cargados');
  }

  const loginAbierto = await clickSiExiste(page, [
    'a[onclick*="ajaxLogin"]:visible',
    '#login_sup a:has-text("Ingresar"):visible',
    'a:has-text("Ingresar"):visible',
    'button:has-text("Ingresar"):visible'
  ], 5000);
  if (!loginAbierto) {
    throw new Error('No se encontró el acceso visible para iniciar sesión en Biosegur');
  }
  await page.waitForTimeout(800);

  const passInput = page.locator('#ModalLogin input[type="password"]:visible, input[type="password"]:visible').first();
  await passInput.waitFor({ state: 'visible', timeout: 15000 });

  const userInput = page.locator(
    '.modal:visible input:not([type="password"]):not([type="hidden"]), ' +
    '[role="dialog"]:visible input:not([type="password"]):not([type="hidden"]), ' +
    'form:has(input[type="password"]) input:not([type="password"]):not([type="hidden"]), ' +
    'input[name*="usuario" i]:visible, input[name*="user" i]:visible, input[type="email"]:visible'
  ).first();

  await userInput.waitFor({ state: 'visible', timeout: 10000 });
  await userInput.fill(usuario);
  await passInput.fill(password);

  const clicked = await clickSiExiste(page, [
    'button:has-text("Login")',
    'input[type="submit"]',
    'button:has-text("Ingresar")',
    'text=/Login/i'
  ], 4000);

  if (!clicked) {
    await passInput.press('Enter');
  }

  // Estas tiendas mantienen conexiones de analítica abiertas y muchas veces
  // nunca alcanzan networkidle. DOM + una pausa breve es la señal útil.
  await page.waitForLoadState('domcontentloaded', { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(700);

  const body = await page.locator('body').innerText({ timeout: 10000 }).catch(() => '');
  if (/usuario.*clave|login/i.test(body) && !/mi cuenta|salir/i.test(body)) {
    throw new Error('No se pudo confirmar el inicio de sesión en Biosegur');
  }
}

function extraerPrecioBiosegur(texto) {
  const body = String(texto || '');
  const precioPrincipal = body.match(/\$\s*([0-9]{1,3}(?:[.\s][0-9]{3})*,[0-9]{2})\s*(?:\n|\r|\s)*\+\s*IVA/i);
  if (precioPrincipal) return parsePrecioArs(`$ ${precioPrincipal[1]}`);
  const precioGremio = body.match(/(?:precio|gremio|lista)[^\n\r$]{0,80}\$\s*([0-9]{1,3}(?:[.\s][0-9]{3})*,[0-9]{2})/i);
  if (precioGremio) return parsePrecioArs(`$ ${precioGremio[1]}`);
  return 0;
}

function extraerDisponibilidadProveedor(texto) {
  const body = normalizarTexto(texto);
  if (/sin\s+stock|agotado|no\s+disponible|fuera\s+de\s+stock/.test(body)) return 'sin_stock';
  if (/producto\s+con\s+stock|hay\s+stock|en\s+stock|disponible/.test(body)) return 'disponible';
  return 'no_verificado';
}

function extraerDisponibilidadFreeElectron(textoProductoPrincipal) {
  const principal = normalizarTexto(textoFichaSinRelacionados(textoProductoPrincipal));
  if (!principal) return 'no_verificado';
  if (/sin\s+stock|agotado|no\s+disponible|fuera\s+de\s+stock/.test(principal)) return 'sin_stock';
  // Free Electron sólo agrega el cartel "Sin Stock" al artículo agotado. Si
  // la ficha principal existe con su referencia/precio y no contiene ese
  // cartel, el producto está publicado con stock.
  if (/referencia|impuestos\s+incluidos|consultar\s+disponibilidad/.test(principal)) return 'disponible';
  return 'no_verificado';
}

function textoFichaSinRelacionados(texto) {
  return String(texto || '').split(/(?:\d+\s+otros\s+productos\s+en\s+la\s+misma\s+categor[ií]a\s*:|(?:^|\n)\s*(?:productos\s+relacionados|productos\s+similares|tambi[eé]n\s+te\s+puede|m[aá]s\s+vendidos|otros\s+productos)(?:\s|:|$))/i)[0];
}

function extraerDisponibilidadTecnoprices(texto, titulo) {
  const ficha = textoFichaSinRelacionados(texto);
  const nombre = String(titulo || '').trim();
  const inicio = nombre ? ficha.indexOf(nombre) : -1;
  // No atribuir al producto carteles del menú, listados o recomendaciones.
  if (inicio < 0) return 'no_verificado';
  const principal = normalizarTexto(ficha.slice(inicio + nombre.length));
  const sinStock = /\b(?:sin\s+stock|agotado|no\s+disponible|fuera\s+de\s+stock)\b/.test(principal);
  const conStock = /\b(?:en\s+stock|hay\s+stock|stock\s+disponible)\b/.test(principal);
  if (sinStock && conStock) return 'no_verificado';
  return sinStock ? 'sin_stock' : conStock ? 'disponible' : 'no_verificado';
}

async function extraerDisponibilidadPaginaProveedor(page, tipo, bodyText) {
  if (tipo === 'tecnoprices') return extraerDisponibilidadTecnoprices(bodyText, await tituloVisibleProducto(page, tipo));
  if (tipo !== 'free_electron') return extraerDisponibilidadProveedor(bodyText);
  const textoPrincipal = await page.locator('.main-product-wrapper').first().innerText({ timeout:3000 }).catch(() => '');
  const disponibilidadPrincipal = extraerDisponibilidadFreeElectron(textoPrincipal);
  if (disponibilidadPrincipal !== 'no_verificado') return disponibilidadPrincipal;
  // La plantilla autenticada puede no conservar la clase del contenedor. El
  // encabezado del carrusel es el límite semántico estable de la ficha.
  const fichaSinRelacionados = String(bodyText || '').split(/\d+\s+otros\s+productos\s+en\s+la\s+misma\s+categor[ií]a\s*:/i)[0];
  return extraerDisponibilidadFreeElectron(fichaSinRelacionados);
}

const SESION_PROVEEDOR_TTL_MS = 15 * 60 * 1000;
const sesionesProveedorManual = new Map();

function claveSesionProveedorManual(proveedorKey, tipo) {
  return `${tipo}:${String(proveedorKey || '').replace(/[^a-zA-Z0-9_-]/g, '')}`;
}

function respuestaRevisionIdentidadProveedor({ proveedor, urlExacta, codigo, producto, datos, identidad, trace, debug }) {
  const precioCandidatoArs = Number(datos && datos.precioArs) || 0;
  return {
    ok:false, error:false, codigo:'PRODUCT_IDENTITY_REQUIRES_CONFIRMATION',
    requiereConfirmacionIdentidad:true,
    mensaje:'El proveedor informó un precio, pero el nombre publicado requiere confirmación humana.',
    motivoIdentidad:identidad && identidad.mensaje || 'No se pudo verificar automáticamente la identidad del producto',
    proveedor:proveedor && proveedor.nombre || 'PROVEEDOR', codigoProducto:codigo || '',
    producto:producto || '', productoEncontrado:String(datos && datos.tituloProveedor || ''),
    tituloProveedor:String(datos && datos.tituloProveedor || ''), url:urlExacta, urlConfirmacion:urlExacta,
    precioCandidatoArs, precioActualArs:precioCandidatoArs, moneda:String(datos && datos.moneda || 'ARS'),
    ...(datos && datos.conversion ? {conversion:datos.conversion,precioOriginal:datos.precioOriginal,monedaOriginal:datos.monedaOriginal} : {}),
    disponibilidadProveedor:datos && datos.disponibilidadProveedor || 'no_verificado',
    disponibilidadProveedorTexto:datos && datos.disponibilidadProveedorTexto || 'No verificado',
    fuente:datos && datos.fuente || 'proveedor_revision_manual', sinIva:datos && datos.sinIva,
    ivaAlicuota:datos && datos.ivaAlicuota, identidad:identidad || { ok:false, confianza:0 },
    debug:debug ? { trace:trace || [], tituloProveedor:String(datos && datos.tituloProveedor || ''), identidad:identidad || null } : undefined
  };
}

function firmaCredencialesProveedor(usuario, password) {
  return crypto.createHash('sha256').update(`${usuario}\u0000${password}`).digest('hex');
}

function sesionProveedorManualVigente(clave, firma) {
  const sesion = sesionesProveedorManual.get(clave);
  if (!sesion || sesion.expiraEn <= Date.now() || sesion.firma !== firma) {
    sesionesProveedorManual.delete(clave);
    return null;
  }
  return sesion;
}

async function cotizarProveedorConLogin({ proveedor, proveedorKey, url, codigo, producto, debug, tipo, confirmarIdentidadManual, incluirFicha = false, altaProducto = false }) {
  const trace = [];
  const addTrace = (step, data = {}) => trace.push({ step, at:new Date().toISOString(), ...data });
  let browser = null;
  let context = null;
  try {
    const usuario = proveedor.usuario || proveedor.user || proveedor.email || '';
    const password = proveedor.password || proveedor.pass || proveedor.clave || '';
    if (!usuario || !password) throw new Error('El proveedor no tiene usuario y contraseña cargados');
    const claveSesion = claveSesionProveedorManual(proveedorKey, tipo);
    const firmaCredenciales = firmaCredencialesProveedor(usuario, password);
    let sesionGuardada = sesionProveedorManualVigente(claveSesion, firmaCredenciales);
    const urlExacta = normalizarUrl(url);
    if (/large_default|\.jpe?g(?:\?|$)|\.png(?:\?|$)|\.webp(?:\?|$)/i.test(urlExacta)) {
      throw new Error('La URL cargada corresponde a una imagen. Cambiala por la página exacta del producto');
    }
    browser = await adquirirNavegador();
    context = await browser.newContext({
      locale:'es-AR',
      timezoneId:'America/Argentina/Buenos_Aires',
      ...(tipo === 'tecnoprices' ? {userAgent:'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/' + browser.version() + ' Safari/537.36'} : {}),
      ...(sesionGuardada ? { storageState:sesionGuardada.storageState } : {})
    });
    if (tipo === 'tecnoprices') context.setDefaultTimeout(2500);
    if (incluirFicha) await protegerNavegacionFicha(context, tipo);
    const page = await context.newPage();
    async function iniciarSesionProveedor() {
      addTrace('iniciando_sesion', { tipo, urlExacta });
      if (tipo === 'free_electron') {
        await page.goto('https://www.free-electron.com.ar/mi-cuenta', { waitUntil:'domcontentloaded', timeout:30000 });
        await page.locator('form[action*="iniciar-sesion"] input[name="email"]').fill(usuario);
        await page.locator('form[action*="iniciar-sesion"] input[name="password"]').fill(password);
        await page.locator('form[action*="iniciar-sesion"] #submit-login').click();
      } else {
        await page.goto('https://www.tecnoprices.com/ingresar', { waitUntil:'domcontentloaded', timeout:30000 });
        await require('./tecnoprices-login').login(page, usuario, password);
      }
      await page.waitForLoadState('domcontentloaded', { timeout:5000 }).catch(() => {});
      await page.waitForTimeout(500);
      addTrace('sesion_iniciada', { urlActual:page.url() });
      const storageState = await context.storageState();
      sesionesProveedorManual.set(claveSesion, {
        storageState,
        firma:firmaCredenciales,
        expiraEn:Date.now() + SESION_PROVEEDOR_TTL_MS
      });
    }
    if (sesionGuardada) addTrace('sesion_reutilizada', { tipo, expiraEn:new Date(sesionGuardada.expiraEn).toISOString() });
    else await iniciarSesionProveedor();
    await page.goto(urlExacta, { waitUntil:'domcontentloaded', timeout:30000 });
    await page.waitForTimeout(350);
    const dominioFinal = new URL(page.url()).hostname.toLowerCase();
    const dominioValido = tipo === 'free_electron'
      ? /(^|\.)free-electron\.com\.ar$/.test(dominioFinal)
      : /(^|\.)tecnoprices\.com$/.test(dominioFinal);
    if (!dominioValido) throw new Error('La página redirigió fuera del proveedor esperado');
    let bodyText = await page.locator('body').innerText({ timeout:15000 });
    if (/iniciar sesi[oó]n para ver precios|ingresar para ver precios|usuario.*clave/i.test(bodyText) && !/mi cuenta|salir/i.test(bodyText)) {
      if (!sesionGuardada) throw new Error('No se pudo iniciar sesión o la cuenta no permite ver precios');
      sesionesProveedorManual.delete(claveSesion);
      sesionGuardada = null;
      addTrace('sesion_cache_expirada', { tipo });
      await iniciarSesionProveedor();
      await page.goto(urlExacta, { waitUntil:'domcontentloaded', timeout:30000 });
      await page.waitForTimeout(350);
      bodyText = await page.locator('body').innerText({ timeout:15000 });
      if (/iniciar sesi[oó]n para ver precios|ingresar para ver precios/i.test(bodyText)) throw new Error('No se pudo iniciar sesión o la cuenta no permite ver precios');
    }
    if (tipo === 'tecnoprices') await require('./tecnoprices-login').assertSession(page);
    const evidenciaPrecio = await extraerPrecioPaginaProveedor(page, tipo, bodyText);
    const precioArs = evidenciaPrecio.precioArs;
    const disponibilidad = await extraerDisponibilidadPaginaProveedor(page, tipo, bodyText);
    const condicionIva = extraerCondicionIva(bodyText);
    const tituloProveedor = await tituloVisibleProducto(page, tipo);
    const ficha = incluirFicha ? await extraerFichaPagina(page) : undefined;
    let identidad = identidadAlta(producto, tituloProveedor, altaProducto, validarIdentidadProducto);
    const datosResultado = {
      ok:true, proveedor:proveedor.nombre || (tipo === 'free_electron' ? 'FREE ELECTRON' : 'TECNOPRICES'),
      codigo:codigo || '', producto:producto || await page.title().catch(() => ''), url:urlExacta,
      precioArs,
      sinIva:condicionIva.sinIva == null ? tipo === 'tecnoprices' : condicionIva.sinIva,
      ivaAlicuota:condicionIva.ivaAlicuota,
      disponibilidadProveedor:disponibilidad,
      disponibilidadProveedorTexto:disponibilidad === 'disponible' ? 'Disponible' : disponibilidad === 'sin_stock' ? 'Sin stock' : 'No verificado',
      fuente:tipo + '_login_url_exacta', fecha:new Date().toISOString(),
      tituloProveedor,
      ficha,
      urlFinal:page.url(),
      textoPrecio:evidenciaPrecio.textoPrecio,
      selectorPrecio:evidenciaPrecio.selectorPrecio,
      moneda:evidenciaPrecio.moneda,
      identidad,
      debug:debug ? { trace, tituloProveedor, evidenciaPrecio, identidad } : undefined
    };
    if (!identidad.ok && !confirmarIdentidadManual) {
      addTrace('identidad_requiere_confirmacion', { tituloProveedor, mensaje:identidad.mensaje || '' });
      return respuestaRevisionIdentidadProveedor({ proveedor, urlExacta, codigo, producto, datos:datosResultado, identidad, trace, debug });
    }
    if (!identidad.ok) {
      identidad = { ok:true, confianza:1, metodo:'confirmacion_manual_usuario', manual:true, motivoOriginal:identidad.mensaje || '' };
      datosResultado.identidad = identidad;
      if (datosResultado.debug) datosResultado.debug.identidad = identidad;
    }
    return datosResultado;
  } catch (e) {
    if (tipo === 'tecnoprices') {
      sesionesProveedorManual.delete(claveSesionProveedorManual(proveedorKey, tipo));
      throw Object.assign(new Error('No se pudo consultar Tecnoprices. Revisá el acceso al proveedor antes de reintentar.'), { code:'TECNOPRICES_LOOKUP_FAILED' });
    }
    e.trace = trace;
    throw e;
  } finally {
    if (context) await context.close().catch(() => {});
    if (browser) await browser.close().catch(() => {});
  }
}

async function cotizarBiosegur({ proveedor, proveedorKey, url, codigo, producto, debug, confirmarIdentidadManual, incluirFicha = false, altaProducto = false }) {
  const trace = [];
  const addTrace = (step, data = {}) => {
    trace.push({ step, at: new Date().toISOString(), ...data });
  };
  let browser = null;
  let context = null;
  let page = null;

  try {
    const firmaSesion = firmaCredencialesProveedor(proveedor.usuario || proveedor.user || proveedor.email || '', proveedor.password || proveedor.pass || proveedor.clave || '');
    const claveSesion = claveSesionProveedorManual(proveedorKey || firmaSesion, 'biosegur');
    const sesion = sesionProveedorManualVigente(claveSesion, firmaSesion);
    addTrace('navegador_iniciando', { playwright: require('playwright/package.json').version });
    browser = await adquirirNavegador();
    addTrace('navegador_iniciado');
    context = await browser.newContext({
      locale: 'es-AR',
      timezoneId: 'America/Argentina/Buenos_Aires',
      ...(sesion ? {storageState:sesion.storageState} : {})
    });
    if (incluirFicha) await protegerNavegacionFicha(context, 'biosegur');
    page = await context.newPage();
    const home = normalizarUrl(proveedor.web || 'https://www.biosegur.com.ar/');
    const urlExacta = normalizarUrl(url);
    if (!urlExacta) throw new Error('Falta URL exacta del producto');
    addTrace('inicio', {
      proveedor: proveedor.nombre || 'BIOSEGUR',
      home,
      urlExacta,
      tieneUsuario: !!(proveedor.usuario || proveedor.user || proveedor.email),
      tienePassword: !!(proveedor.password || proveedor.pass || proveedor.clave)
    });

    async function autenticarBiosegur() {
      await page.goto(home, { waitUntil: 'domcontentloaded', timeout: 20000 });
      await completarLoginBiosegur(page, proveedor);
      sesionesProveedorManual.set(claveSesion,{firma:firmaSesion,storageState:await context.storageState(),expiraEn:Date.now()+SESION_PROVEEDOR_TTL_MS});
      addTrace('login_completado', { urlActual: page.url() });
    }
    if (!sesion) await autenticarBiosegur();
    else addTrace('sesion_reutilizada');

    await page.goto(urlExacta, { waitUntil: 'domcontentloaded', timeout: 30000 });
    if (sesion && await page.locator('input[type="password"]:visible').count()) {
      sesionesProveedorManual.delete(claveSesion);
      await autenticarBiosegur();
      await page.goto(urlExacta,{waitUntil:'domcontentloaded',timeout:20000});
    }
    await page.waitForTimeout(400);
    addTrace('url_producto_abierta', { urlActual: page.url(), titulo: await page.title().catch(() => '') });
    if (!/(^|\.)biosegur\.com\.ar$/.test(new URL(page.url()).hostname.toLowerCase())) {
      throw new Error('La página redirigió fuera de Biosegur');
    }

    const bodyText = await page.locator('body').innerText({ timeout: 15000 });
    if (/el\s+art[ií]culo\s+solicitado\s+no\s+existe|producto\s+no\s+encontrado|no\s+existe\s+o\s+fue\s+desactivado|p[aá]gina\s+no\s+encontrada|error\s*404/i.test(bodyText)) {
      const errorProducto = new Error('El producto ya no existe en Biosegur');
      errorProducto.codigo = 'PRODUCT_NOT_FOUND';
      throw errorProducto;
    }
    addTrace('texto_leido', {
      caracteres: bodyText.length,
      muestra: bodyText.slice(0, 900)
    });
    if (/usuario.*clave|login/i.test(bodyText) && !/mi cuenta|salir/i.test(bodyText)) {
      throw new Error('La URL exacta abrió sin sesión activa; no se puede leer el precio gremio');
    }

    const precioArs = extraerPrecioBiosegur(bodyText);
    const condicionIva = extraerCondicionIva(bodyText);
    const disponibilidad = extraerDisponibilidadProveedor(bodyText);
    addTrace('precio_extraido', { precioArs });
    if (!precioArs) {
      throw new Error('No se encontró precio visible en la URL exacta luego del login');
    }

    const title = await tituloVisibleProducto(page, 'biosegur');
    const ficha = incluirFicha ? await extraerFichaPagina(page) : undefined;
    let identidad = identidadAlta(producto, title, altaProducto, validarIdentidadProducto);
    const datosResultado = {
      ok: true,
      proveedor: proveedor.nombre || 'BIOSEGUR',
      codigo: codigo || '',
      producto: (typeof producto === 'string' && producto.trim()) ? producto : (title || ''),
      url: urlExacta,
      precioArs,
      sinIva: condicionIva.sinIva == null ? true : condicionIva.sinIva,
      ivaAlicuota: condicionIva.ivaAlicuota,
      precioConIva: Math.round(precioArs * (1 + ((condicionIva.ivaAlicuota == null ? 21 : condicionIva.ivaAlicuota) / 100)) * 100) / 100,
      disponibilidadProveedor: disponibilidad,
      disponibilidadProveedorTexto: disponibilidad === 'disponible' ? 'Disponible' : disponibilidad === 'sin_stock' ? 'Sin stock' : 'No verificado',
      fuente: 'biosegur_login_url_exacta',
      fecha: new Date().toISOString(),
      tituloProveedor:title,
      ficha,
      urlFinal:page.url(),
      textoPrecio:`$ ${precioArs.toLocaleString('es-AR', { minimumFractionDigits:2, maximumFractionDigits:2 })} + IVA`,
      selectorPrecio:'precio_biosegur_mas_iva',
      moneda:'ARS',
      identidad,
      debug: debug ? { trace, tituloProveedor:title, identidad } : undefined
    };
    if (!identidad.ok && !confirmarIdentidadManual) {
      addTrace('identidad_requiere_confirmacion', { tituloProveedor:title, mensaje:identidad.mensaje || '' });
      return respuestaRevisionIdentidadProveedor({ proveedor, urlExacta, codigo, producto, datos:datosResultado, identidad, trace, debug });
    }
    if (!identidad.ok) {
      identidad = { ok:true, confianza:1, metodo:'confirmacion_manual_usuario', manual:true, motivoOriginal:identidad.mensaje || '' };
      datosResultado.identidad = identidad;
      if (datosResultado.debug) datosResultado.debug.identidad = identidad;
    }
    return datosResultado;
  } catch (e) {
    e.trace = trace;
    throw e;
  } finally {
    if (context) await context.close().catch(() => {});
    if (browser) await browser.close().catch(() => {});
  }
}

async function cotizarLote(reqBody) {
  const proveedorKey = String(reqBody.proveedorKey || '').trim();
  if (!proveedorKey) throw new Error('Falta proveedorKey');
  const snap = await db.ref(`sisventas/proveedores/${proveedorKey}`).get();
  const proveedor = snap.val();
  if (!proveedor) throw new Error('Proveedor no encontrado en Firebase');
  if (proveedor.activo === false) throw new Error('Proveedor inactivo');
  const tipoLote = tipoProveedor(proveedor, '');
  {
    const items = Array.isArray(reqBody.items) ? reqBody.items : [];
    if (!items.length || items.length > 4) throw new Error('El lote automático requiere entre 1 y 4 productos');
    const conexion=proveedor.conexionAutomatica || {};
    if (!tipoLote && !esProveedorPublicoComprasParaguay(proveedor) && (conexion.estado !== 'verificado' || conexion.firma !== firmaAcceso(proveedor))) throw new Error('Verificá nuevamente la conexión del proveedor');
    const resultados=new Array(items.length);
    const jobId=String(reqBody.jobId || '');
    const progreso=/^[\w-]{1,80}$/.test(jobId) ? db.ref('sisventas/procesos/cotizador/' + jobId) : null;
    let siguiente=0, completados=0;
    // Keep progress writes ordered even when supplier responses arrive out of order.
    let escritura=Promise.resolve();
    function informar(item) {
      const datos={estado:'procesando',proveedor:proveedor.nombre || '',producto:item.producto || '',codigo:item.codigo || '',url:item.url || '',procesados:(Number(reqBody.offset)||0)+completados,total:Number(reqBody.total)||items.length,actualizadoEn:Date.now()};
      escritura=escritura.then(()=>progreso ? progreso.update(datos) : undefined);
      return escritura;
    }
    async function trabajador() {
      while(siguiente<items.length) {
        const i=siguiente++, item=items[i];
        await informar(item);
        try {
          const r=await cotizar({...item,proveedorKey,incluirFicha:item.incluirFicha === true,altaProducto:false},proveedor);
          resultados[i]={...r,codigoProducto:item.codigo || '',producto:r.tituloProveedor || item.producto || '',textoPrecio:'ARS ' + r.precioArs};
        } catch(e) { resultados[i]={ok:false,url:item.url || '',codigoProducto:item.codigo || '',mensaje:e.message,diagnosticoMercadoLibre:e.diagnosticoMercadoLibre,precioAnteriorArs:Number(e.precioAnteriorArs)||0,precioCandidatoArs:Number(e.precioCandidatoArs)||0,relacion:Number(e.relacion)||0}; }
        completados++;
        await informar(item);
      }
    }
    // Two isolated queries at a time; retain the four-item batch and provider boundaries.
    const trabajadores=await Promise.allSettled(Array.from({length:Math.min(2,items.length)},()=>trabajador()));
    const fallo=trabajadores.find(r=>r.status==='rejected');
    if(fallo) throw fallo.reason;
    return {ok:true,proveedor:proveedor.nombre,total:items.length,actualizados:resultados.filter(r=>r.ok).length,fallidos:resultados.filter(r=>!r.ok).length,resultados};
  }
}

async function cotizar(reqBody, proveedorLote) {
  const proveedor = proveedorLote || (await db.ref('sisventas/proveedores/' + String(reqBody.proveedorKey)).get()).val();
  if (!proveedor || proveedor.activo === false) throw new Error('Proveedor inexistente o inactivo');
  const consulta = {url:reqBody.url || reqBody.urlProducto || '',producto:reqBody.producto || '',codigo:reqBody.codigo || '',incluirFicha:reqBody.incluirFicha===true,altaProducto:reqBody.altaProducto===true,confirmarIdentidadManual:reqBody.confirmarIdentidadManual===true,precioAnteriorArs:reqBody.precioAnteriorArs || 0,debug:!!reqBody.debug,proveedorKey:reqBody.proveedorKey};
  const resultado = await convertirMonedaProveedor(await cacheConsultas.consultar(claveConsulta(proveedor,consulta),()=>cotizarSinCondicion(reqBody,proveedor)));
  const final = aplicarCondicionComercial(resultado,proveedor && proveedor.condicionComercial);
  return final && final.requiereConfirmacionIdentidad ? final : validarResultadoPrecioIndividual(final,reqBody.precioAnteriorArs);
}

async function cotizarSinCondicion(reqBody, proveedorLeido) {
  const proveedorKey = String(reqBody.proveedorKey || '').trim();
  const url = reqBody.url || reqBody.urlProducto || '';
  if (!proveedorKey) throw new Error('Falta proveedorKey');
  if (!url) throw new Error('Falta URL exacta del producto');

  const proveedor = proveedorLeido || (await db.ref(`sisventas/proveedores/${proveedorKey}`).get()).val();
  if (!proveedor) throw new Error('Proveedor no encontrado en Firebase');
  if (proveedor.activo === false) throw new Error('Proveedor inactivo');

  // La cuenta pertenece al proveedor registrado; la URL no puede cambiar
  // su identidad y enviar sus credenciales a otro comercio.
  const tipo = tipoProveedor(proveedor, '');
  const incluirFicha = reqBody.incluirFicha === true;
  const altaProducto = incluirFicha && reqBody.altaProducto === true;
  if (!tipo) {
    const conexion = proveedor.conexionAutomatica || {};
    if (!esProveedorPublicoComprasParaguay(proveedor) && (conexion.estado !== 'verificado' || conexion.firma !== firmaAcceso(proveedor))) throw new Error('Verificá primero la conexión automática del proveedor');
    const resultado = await convertirMonedaProveedor(await consultarAutomatico(proveedor,url));
    resultado.identidad = identidadAlta(reqBody.producto || '', resultado.tituloProveedor, altaProducto, validarIdentidadProducto);
    if (!resultado.identidad.ok && reqBody.confirmarIdentidadManual !== true) {
      return respuestaRevisionIdentidadProveedor({proveedor,urlExacta:url,codigo:reqBody.codigo,producto:reqBody.producto,datos:aplicarCondicionComercial(resultado,proveedor.condicionComercial),identidad:resultado.identidad});
    }
    if (reqBody.confirmarIdentidadManual === true) resultado.identidad={ok:true,manual:true,metodo:'confirmacion_manual_guardada'};
    return resultado;
  }
  validarUrlFicha(url, tipo);
  if (tipo === 'biosegur') {
    return cotizarBiosegur({
      proveedor,
      proveedorKey,
      url,
      incluirFicha, altaProducto,
      codigo: reqBody.codigo || '',
      producto: reqBody.producto || '',
      debug: !!reqBody.debug,
      confirmarIdentidadManual:reqBody.confirmarIdentidadManual === true
    }).then((resultado) => resultado && resultado.requiereConfirmacionIdentidad ? resultado : validarResultadoPrecioIndividual(resultado, reqBody.precioAnteriorArs));
  }

  if (tipo === 'free_electron' || tipo === 'tecnoprices') {
    return cotizarProveedorConLogin({ incluirFicha, altaProducto, proveedor, proveedorKey, url, codigo:reqBody.codigo || '', producto:reqBody.producto || '', debug:!!reqBody.debug, tipo, confirmarIdentidadManual:reqBody.confirmarIdentidadManual === true })
      .then((resultado) => resultado && resultado.requiereConfirmacionIdentidad ? resultado : validarResultadoPrecioIndividual(resultado, reqBody.precioAnteriorArs));
  }

  if (tipo === 'mercado_libre') {
    return cotizarMercadoLibre({
      proveedor,
      url,
      incluirFicha, altaProducto,
      codigo:reqBody.codigo || '',
      producto:reqBody.producto || '',
      debug:!!reqBody.debug,
      confirmarIdentidadManual:reqBody.confirmarIdentidadManual === true
    }).then((resultado) => resultado && resultado.requiereConfirmacionIdentidad
      ? resultado
      : validarResultadoPrecioIndividual(resultado, reqBody.precioAnteriorArs));
  }

  throw new Error(`Proveedor no soportado todavía: ${proveedor.nombre || proveedorKey}`);
}

const budgetPresentationTrial = require('./budget-presentation-trial').create({auth:businessAuth,db,storage:()=>admin.storage(),bucketName:process.env.PROJECTS_MEDIA_BUCKET});
const server = http.createServer(async (req, res) => {
  cors(req, res);
  const requestUrl = new URL(req.url, 'http://localhost');
  const pathname = requestUrl.pathname;
  if(pathname==='/presupuestos/presentacion-proyecto'&&req.method!=='OPTIONS'){res.setHeader('Cache-Control','private, no-store');try{const body=await readBody(req,2048);const result=await budgetPresentationTrial.handle(req,body);send(res,200,result);}catch(error){send(res,error.statusCode||503,{ok:false,code:error.code||'PRESENTATION_UNAVAILABLE',mensaje:error.statusCode?error.message:'No se pudo preparar la presentación.'});}return;}


  if (req.method === 'OPTIONS') {
    res.writeHead(204);res.end();return;
  }

  if(/^\/commercial\/dashboard\/(?:presupuestos\/(?:actividad-v2|avisos)|(?:ventas|pagos|ordenes_trabajo)\/actividad-v2)$/.test(pathname)){
    res.setHeader('Cache-Control','private, no-store');res.setHeader('Vary','Authorization, Origin');res.setHeader('X-Content-Type-Options','nosniff');
    try{
      if(req.method!=='GET')throw Object.assign(Error('Método no permitido.'),{statusCode:405});
      if(!dashboardReadsEnabled)throw Object.assign(Error('Lecturas de Dashboard deshabilitadas.'),{statusCode:503});
      require('./dashboard-budget-reader-proposal').selection(req,pathname);
      const result=pathname==='/commercial/dashboard/presupuestos/actividad-v2'?await dashboardBudgetActivity.read(req):pathname==='/commercial/dashboard/presupuestos/avisos'?await dashboardBudgetNotices.read(req):await dashboardCommercialActivity.read(req,pathname.split('/')[3]);
      send(res,200,result);
    }catch(error){send(res,[400,401,403,405,409,503].includes(error.statusCode)?error.statusCode:503,{error:'Dashboard no verificable.',code:error.code||'SV_DASHBOARD_READ_UNAVAILABLE'});}return;
  }

  if(pathname.startsWith('/privado/finanzas')){
    res.setHeader('Cache-Control','private, no-store');res.setHeader('Vary','Authorization, Origin');res.setHeader('X-Content-Type-Options','nosniff');
    try{
      const actor=await privateFinance.authorize(req);let result;
      if(req.method==='GET'&&pathname==='/privado/finanzas/acceso')result={allowed:true};
      else if(req.method==='GET'&&pathname==='/privado/finanzas')result=await privateFinance.get(actor);
      else if(req.method==='POST'&&pathname==='/privado/finanzas/guardar')result=await privateFinance.save(actor,await readBody(req,2*1024*1024));
      else if(req.method==='POST'&&pathname==='/privado/finanzas/documentos')result=await privateFinance.upload(actor,await readBody(req,22*1024*1024));
      else if(req.method==='GET'&&/^\/privado\/finanzas\/documentos\/[a-f0-9]{64}$/.test(pathname)){
        const file=await privateFinance.download(actor,pathname.split('/').at(-1));res.writeHead(200,{'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="resumen.pdf"','Content-Length':file.bytes.length});res.end(file.bytes);return;
      }else{send(res,405,{ok:false,mensaje:'Método no permitido'});return;}
      send(res,200,{ok:true,...result});
    }catch(e){send(res,e.statusCode||503,{ok:false,mensaje:e.statusCode?e.message:'No se pudo confirmar el espacio privado. Conservá el formulario y reintentá.'});}return;
  }

  if(pathname==='/internal/purchase-projection-event'){
    res.setHeader('Cache-Control','private, no-store');
    try{const result=await purchaseProjectionEvent.handle(req);send(res,200,{ok:true,...result});}
    catch(error){send(res,error.statusCode||503,{ok:false,code:error.code||'SV_PURCHASE_EVENT',mensaje:error.statusCode?error.message:'No se pudo completar la proyección.'});}return;
  }
  if(pathname==='/internal/purchase-commercial-approval-event'||pathname==='/internal/purchase-commercial-projection-event'){
    res.setHeader('Cache-Control','private, no-store');
    try{const handler=pathname==='/internal/purchase-commercial-approval-event'?purchaseCommercialApprovalEvent:purchaseCommercialProjectionEvent;send(res,200,await handler.handle(req));}
    catch(error){send(res,error.statusCode||503,{ok:false,code:error.code||'SV_PURCHASE_EVENT',mensaje:error.statusCode?error.message:'No se pudo completar el evento de compra.'});}return;
  }

  if(commercialAdmissionPaused&&((req.method==='POST'&&!commercialAdmission.allowsPausedRead(pathname))||(req.method==='GET'&&pathname==='/proyectos'&&requestUrl.searchParams.get('resumen')==='1'))){
    res.setHeader('Cache-Control','private, no-store');
    if(pathname==='/laboral/operacion'){
      try{const body=await readBody(req,2048);send(res,200,await commercialAdmission.resolveReadOnly({gateway:laborWriteGateway,read:laborRuntime.store.read,req,body}));}
      catch(error){send(res,error.statusCode||503,{ok:false,mensaje:error.statusCode?error.message:'No se pudo consultar el intento. Conservá su identificador.'});}return;
    }
    res.setHeader('Retry-After','5');
    send(res,503,{ok:false,code:'SV_COMMERCIAL_ADMISSION_PAUSED',retryable:true,mensaje:'Guardados temporalmente pausados. Conservá el formulario y reintentá.'});return;
  }

  if(pathname==='/internal/commission-event'||pathname==='/internal/commission-event-probe'){
    // Native change metadata is read only after authenticating its delivery.
    if(pathname.endsWith('-probe'))req.resume();res.setHeader('Cache-Control','no-store');
    try{const result=await (pathname.endsWith('-probe')?commissionEvent.probe(req):commissionEvent.handle(req));send(res,200,{ok:true,...result});}
    catch(error){send(res,error.statusCode||503,{ok:false,mensaje:error.statusCode?error.message:'No se pudo completar el evento'});}
    return;
  }

  if(pathname==='/compras/ordenes/eliminar'){
    res.setHeader('Cache-Control','private, no-store');
    try{const body=await readBody(req,2048);send(res,200,await purchaseDeleteService.handle(req,body));}
    catch(error){send(res,error.statusCode||503,{ok:false,mensaje:error.statusCode?error.message:'No se pudo confirmar la compra. Consultá la operación antes de repetirla.',...(error.code?{code:error.code}:{})});}return;
  }
  if(pathname==='/comerciales/ventas/eliminacion/preparar'){
    res.setHeader('Cache-Control','private, no-store');
    try{const result=await saleDeletePreparation.handle(req,await readBody(req,2048));send(res,result.statusCode,result.body);}
    catch(error){send(res,error.statusCode||503,{ok:false,mensaje:error.statusCode?error.message:'No se pudo confirmar la preparación. Consultá la operación antes de repetirla.',...(error.code?{code:error.code}:{})});}return;
  }
  if(pathname==='/comerciales/reclamos/eliminar'){
    res.setHeader('Cache-Control','private, no-store');
    try{const result=await claimDeleteService.handle(req,await readBody(req,2048));send(res,result.statusCode,result.body);}
    catch(error){send(res,error.statusCode||503,{ok:false,mensaje:error.statusCode?error.message:'No se pudo confirmar el borrado. Consultá la operación antes de repetirla.',...(error.code?{code:error.code}:{})});}return;
  }
  if(clientGroupCommercial.matches(pathname)){
    res.setHeader('Cache-Control','private, no-store');
    try{const result=await clientGroupCommercial.handle(req,await readBody(req,65536));send(res,200,result);}
    catch(error){
      const conflict=error?.code==='SV_CLIENT_DELETE_REVIEW';
      const reason=String(error?.reason||'');
      const issue=!conflict?'':reason.startsWith('external:')||['site-reference','business'].includes(reason)?'linked':
        ['shared','other-owner','outside-child','alias'].includes(reason)?'shared':'review';
      send(res,conflict?409:[400,401,403,405,409].includes(error.statusCode)?error.statusCode:503,
        {ok:false,issue,mensaje:'Revisá la autorización, los vínculos y el respaldo de Clientes.'});
    }
    return;
  }
  if(Object.values(saleWithdrawalService.paths).includes(pathname)){
    res.setHeader('Cache-Control','private, no-store');
    try{const result=await saleWithdrawalService.handle(req,await readBody(req,2048));send(res,result.statusCode,result.body);}
    catch(error){send(res,error.statusCode||503,{ok:false,mensaje:'No se pudo verificar el retiro. Consultá el estado antes de repetir.',code:error.code||'SV_SALE_WITHDRAWAL'});}return;
  }
  if(pathname==='/comerciales/ventas/eliminar'){
    res.setHeader('Cache-Control','private, no-store');
    try{const body=await readBody(req,2048),result=await saleDeleteService.handle(req,body);send(res,result.statusCode,result.body);}
    catch(error){send(res,error.statusCode||503,{ok:false,mensaje:error.statusCode?error.message:'No se pudo confirmar la eliminación. Consultá la operación antes de repetirla.',...(error.code?{code:error.code}:{})});}return;
  }
  if(pathname.startsWith('/comerciales/')){
    res.setHeader('Cache-Control','private, no-store');res.setHeader('Vary','Authorization, Origin');
    try{
      const match=pathname.match(/^\/comerciales\/(ventas|presupuestos)(?:\/(opciones|reasignar|preparar|registro)(?:\/([^/]+))?)?$/);
      if(!match){send(res,404,{ok:false,mensaje:'Operación no disponible'});return;}
      const view=new URL(req.url,'http://localhost').searchParams.get('verComo');
      const actor=await commercialOwnership.authorize(req,match[1],view);let result;
      if(req.method==='GET'&&match[1]==='ventas'&&match[2]==='registro'&&match[3]&&requestUrl.searchParams.get('para')==='materiales-ot'){result=await commercialOwnership.otMaterialRecord(actor,decodeURIComponent(match[3]),requestUrl.searchParams.get('ot'));}
      else if(req.method==='GET'&&match[2]==='registro'&&match[3]){const id=decodeURIComponent(match[3]);if(new URL(req.url,'http://localhost').searchParams.get('para')==='pagos'&&(match[1]!=='ventas'||actor.viewing))throw Object.assign(Error('Sin acceso al historial de pagos'),{statusCode:403});const records=await (new URL(req.url,'http://localhost').searchParams.get('para')==='pagos'?commercialOwnership.readAuthorizedRecordsByIds(actor,match[1],[id]):commercialOwnership.visibleRecordsByIds(actor,match[1],[id]));if(!records[id])throw Object.assign(Error('Registro no disponible'),{statusCode:404});const commissionDetail=new URL(req.url,'http://localhost').searchParams.get('para')==='comision';if(commissionDetail&&(match[1]!=='ventas'||actor.role!=='admin'||actor.viewing))throw Object.assign(Error('Sin acceso al detalle de comisión'),{statusCode:403});/* sale-payment-history-v1 */ if(new URL(req.url,'http://localhost').searchParams.get('para')==='pagos'){if(match[1]!=='ventas'||actor.viewing)throw Object.assign(Error('Sin acceso al historial de pagos'),{statusCode:403});const detail=await require('./commercial-sale-payments').create({ownership:commercialOwnership,store:laborRuntime.store}).load({req,actor,saleKey:id,record:records[id]});result={...detail,record:{...detail.record,fbKey:id}};}else{result={record:{...(commissionDetail?require('./commission-detail-projection').project(records[id]):records[id]),fbKey:id},...(commissionDetail?{projection:'commission-economic-v1'}:{})};}}
      else if(req.method==='GET'&&!match[2])result=await commercialOwnership.list(actor);
      else if(req.method==='GET'&&match[2]==='opciones')result=await commercialOwnership.options(actor);
      else if(req.method==='POST'&&['reasignar','preparar'].includes(match[2])){const body=await readBody(req,16384),method=match[2]==='reasignar'?'assign':'prepare';result=await laborRuntime.commercialMutation(actor,method,body,()=>commercialOwnership[method](actor,body));}
      else{send(res,405,{ok:false,mensaje:'Método no permitido'});return;}
      if(req.method==='GET'&&!match[2])await sendCommercial(req,res,{ok:true,...result});
      else send(res,200,{ok:true,...result});
    }catch(e){send(res,e.statusCode||503,{ok:false,mensaje:e.statusCode?e.message:'No se pudo confirmar la operación comercial'});}return;
  }

  if (req.method === 'GET' && pathname === '/mercadolibre/oauth/start') {
    try { await iniciarOAuthMercadoLibre(req, res); }
    catch (e) { sendHtml(res, e.statusCode || 500, `<h1>No se pudo iniciar la conexión</h1><p>${String(e.message || e).replace(/[<>&]/g, '')}</p>`); }
    return;
  }

  if(pathname==='/chat/mensaje'){
    res.setHeader('Cache-Control','no-store');
    try{if(req.method!=='POST'){send(res,405,{ok:false,mensaje:'Método no permitido'});return;}
      const body=await readBody(req,25000),actor=await chatOperations.authorize(req,body.channel,body.action);
      send(res,200,{ok:true,...await chatOperations.modify(actor,body)});
    }catch(e){send(res,e.statusCode||503,{ok:false,mensaje:e.statusCode?e.message:'No se pudo confirmar el mensaje'});}return;
  }
  if(['/usuarios/perfil','/usuarios/directorio','/usuarios/administracion'].includes(pathname)){
    res.setHeader('Cache-Control','no-store');
    try{
      if(req.method!=='GET'){send(res,405,{ok:false,mensaje:'Método no permitido'});return;}
      const actor=await userDirectory.authorize(req);
      const result=pathname==='/usuarios/perfil'?await userDirectory.profile(actor):await userDirectory.directory(actor,pathname==='/usuarios/administracion');
      send(res,200,{ok:true,...result});
    }catch(e){send(res,e.statusCode||503,{ok:false,mensaje:e.statusCode?e.message:'No se pudo cargar el directorio protegido. Reintentá.'});}
    return;
  }

  if(['/clientes/historial','/clientes/historial/cliente'].includes(pathname)){
    res.setHeader('Cache-Control','private, no-store');res.setHeader('Vary','Authorization, Origin');res.setHeader('X-Content-Type-Options','nosniff');
    try{if(req.method!=='POST'){send(res,405,{ok:false,mensaje:'Método no permitido'});return;}const reply=await clientHistoryService.handle(req,await readBody(req,2048));send(res,reply.statusCode,reply.body);}
    catch(error){send(res,error.statusCode||503,{ok:false,code:error.code,mensaje:error.statusCode?error.message:'No se pudo verificar el historial. Volvé a actualizar.'});}return;
  }

  if(pathname==='/cuentas/extracto'){
    res.setHeader('Cache-Control','private, no-store');
    try{const result=await clientAccountStatement.load(req,Object.fromEntries(requestUrl.searchParams));send(res,200,{ok:true,...result});}
    catch(e){send(res,e.statusCode||503,{ok:false,code:e.code,mensaje:e.statusCode?e.message:'No se pudo consultar el extracto.'});}
    return;
  }

  if(pathname==='/cuentas/preparar'){
    res.setHeader('Cache-Control','no-store');
    try{const result=await clientAccountScope.execute(req,await readBody(req,1024));send(res,200,result);}
    catch(e){send(res,e.statusCode||503,{ok:false,code:e.code,mensaje:e.statusCode?e.message:'No se pudo preparar la cuenta. Volvé a intentar.'});}
    return;
  }

  if(['/cuentas/comprobante-embebido','/cuentas/comprobante'].includes(pathname)){
    res.setHeader('Cache-Control','no-store');
    try{const result=await clientAccountDocuments[pathname==='/cuentas/comprobante'?'loadPayment':'load'](req,Object.fromEntries(requestUrl.searchParams));send(res,200,{ok:true,...result});}
    catch(e){send(res,e.statusCode||503,{ok:false,mensaje:e.statusCode?e.message:'No se pudo abrir el comprobante. Volvé a intentarlo.'});}
    return;
  }

  if(['/proyectos','/proyectos/detalle','/proyectos/opciones','/proyectos/guardar','/proyectos/fotos','/proyectos/fotos/recuperar'].includes(pathname)){
    res.setHeader('Cache-Control','no-store');
    try{
      const actor=await projects.authorize(req,pathname);let result;
      if(req.method==='GET'&&pathname==='/proyectos')result=await projects.list(actor,requestUrl.searchParams.get('cursor')||'',requestUrl.searchParams.get('resumen')==='1');
      else if(req.method==='GET'&&pathname==='/proyectos/detalle')result=await projects.detail(actor,requestUrl.searchParams.get('id')||'');
      else if(req.method==='POST'&&pathname==='/proyectos/fotos/recuperar')result=await projects.recoverPhoto(actor,await readBody(req,10000));
      else if(req.method==='POST'&&pathname==='/proyectos/fotos')result=await projects.uploadPhoto(actor,await readBody(req,3100000));
      else if(req.method==='GET'&&pathname==='/proyectos/fotos'){const photo=await projects.photo(actor,Object.fromEntries(requestUrl.searchParams));res.setHeader('Content-Type',photo.type);res.end(photo.bytes);return;}
      else if(req.method==='GET'&&pathname==='/proyectos/opciones')result=await projects.options(actor,requestUrl.searchParams.get('proyecto')||'',requestUrl.searchParams.get('kind')||'all');
      else if(req.method==='POST'&&pathname==='/proyectos/guardar')result=await projects.save(actor,await readBody(req,60000));
      else {send(res,405,{ok:false,mensaje:'Método no permitido'});return;}
      send(res,200,{ok:true,...result});
    }catch(e){send(res,e.statusCode||503,{ok:false,mensaje:e.statusCode?e.message:'No se pudo confirmar Proyectos. Conservá tu formulario y reintentá.'});}
    return;
  }

  if(['/distribuidora/comprobantes','/distribuidora/comprobantes/opciones','/distribuidora/comprobantes/emitir','/distribuidora/comprobantes/anular'].includes(pathname)){
    res.setHeader('Cache-Control','no-store');
    try{
      const actor=await distributorDocuments.authorize(req);let result;
      if(req.method==='GET'&&pathname==='/distribuidora/comprobantes')result=await distributorDocuments.list(actor);
      else if(req.method==='GET'&&pathname.endsWith('/opciones'))result=await distributorDocuments.options(actor);
      else if(req.method==='POST'&&pathname.endsWith('/emitir'))result=await distributorDocuments.issue(actor,await readBody(req,40000));
      else if(req.method==='POST'&&pathname.endsWith('/anular'))result=await distributorDocuments.cancel(actor,await readBody(req,2000));
      else {send(res,405,{ok:false,mensaje:'Método no permitido'});return;}
      send(res,200,{ok:true,...result});
    }catch(e){send(res,e.statusCode||503,{ok:false,mensaje:e.statusCode?e.message:'No se pudo confirmar el comprobante. Conservá el formulario y reintentá.'});}return;
  }

  if(req.method==='GET' && pathname==='/usuarios/acceso/estado'){
    res.setHeader('Cache-Control','no-store');
    try {send(res,200,{ok:true,...await userAccess.status(req)});}
    catch(e){send(res,e.statusCode||503,{ok:false,mensaje:e.statusCode?e.message:'No se pudo verificar la gestión de acceso'});}
    return;
  }
  if(req.method==='POST' && ['/usuarios/acceso/temporal','/usuarios/acceso/correo','/usuarios/acceso/completar'].includes(pathname)){
    res.setHeader('Cache-Control','no-store');
    try {
      const method={'/usuarios/acceso/temporal':'temporary','/usuarios/acceso/correo':'email','/usuarios/acceso/completar':'complete'}[pathname];
      const body=await readBody(req,4096);
      send(res,200,{ok:true,...await userAccess[method](req,body)});
    } catch(e) {send(res,e.statusCode||503,{ok:false,mensaje:e.statusCode?e.message:'No se pudo gestionar el acceso. No se repetirá automáticamente'});}
    return;
  }

  if(['/comisiones/generacion/revisar','/comisiones/generacion/generar'].includes(pathname)){
    res.setHeader('Cache-Control','private, no-store');
    try{
      if(req.method!=='POST'){send(res,405,{ok:false,mensaje:'Método no permitido'});return;}
      if(requestUrl.searchParams.has('verComo')){send(res,403,{ok:false,mensaje:'Volvé a tu cuenta para generar comisiones'});return;}
      const actor=await commissionGeneration.authorize(req),body=await readBody(req,4096);
      if(Object.keys(body||{}).some(k=>!['ventaFbKey','digest','cobroOperacionId'].includes(k)))throw Object.assign(Error('Solicitud inválida'),{statusCode:400});
      const result=pathname.endsWith('/revisar')?await commissionGeneration.inspect(actor,body.ventaFbKey):await commissionGeneration.generate(actor,body);
      send(res,200,{ok:true,...commissionPublic.response(result)});
    }catch(e){send(res,e.statusCode||503,{ok:false,mensaje:commissionPublic.errorMessage(e)});}
    return;
  }
  if(['/laboral/bonificaciones/pagar','/laboral/gastos/reembolsar','/laboral/gastos/pagar','/laboral/gastos/corregir-pago'].includes(pathname)){
    const paymentService=pathname==='/laboral/gastos/corregir-pago'?expensePaymentAdjustment:pathname==='/laboral/gastos/pagar'?expensePayment:pathname==='/laboral/gastos/reembolsar'?expenseReimbursement:bonusPayment;
    res.setHeader('Cache-Control','private, no-store');
    try{const actor=await paymentService.authorize(req),body=await readBody(req,4*1024*1024);send(res,200,await paymentService.execute(actor,body));}
    catch(error){send(res,error.statusCode||503,{ok:false,mensaje:error.statusCode?error.message:'No se pudo confirmar el pago. Consultá la operación antes de repetirla.',...(error.code?{code:error.code}:{})});}return;
  }
  if(['/laboral/capacidades','/laboral/gastos/crear-administrativo','/laboral/gastos/editar-administrativo','/cobranzas/operacion'].includes(pathname)){
    res.setHeader('Cache-Control','private, no-store');
    try{
      const service=pathname==='/laboral/gastos/editar-administrativo'?adminExpenseEdit:pathname==='/cobranzas/operacion'?paymentCommands:pathname==='/laboral/gastos/crear-administrativo'?adminExpenseCreate:laborWriteGateway;
      const actor=await service.authorize(req),body=await readBody(req,pathname==='/laboral/capacidades'?128:16*1024*1024);
      if(pathname==='/laboral/capacidades'){
        if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length)throw Object.assign(Error('Solicitud inválida'),{statusCode:400});
        const coordination=laborRuntime.capabilities();
        const saleReturn=require('./sale-return-to-budget').capability({enabled:process.env.SALE_RETURN_ECONOMICS_READY==='true',coordinated:coordination.coordinated&&!coordination.readOnly,rulesDigest:process.env.SALE_RETURN_RULES_DIGEST||'',originalBudget:true});
        const revision=process.env.K_REVISION||'local';
        if(req.headers.accept==='application/vnd.sisventas.sale-return.v1+json, application/json'){
          send(res,200,{ok:true,saleReturn,revision});
          return;
        }
        send(res,200,{ok:true,payments:{enabled:paymentCommands.capability(),version:1,...(paymentCommands.recoverView?{recoveryVersion:1}:{})},adminExpense:adminExpenseCreate.capability(),saleDelete:{version:1,enabled:saleDeleteService.capability()},orderDelete:{version:1,enabled:await purchaseDeleteService.capability()},otDelete:{version:1,enabled:otDeleteLegacyService.capability()},...(otDeleteStockVersion===1?{otDeletePrepared:await otDeleteCapabilityDetails(req)}:{}),otCreate:{version:1,enabled:otSaleCreateEnabled},coordination,saleReturn,revision});
      }else send(res,200,await service[['/cobranzas/operacion','/laboral/gastos/editar-administrativo'].includes(pathname)?'execute':'create'](actor,body));
    }catch(error){send(res,error.statusCode||503,{ok:false,mensaje:error.statusCode?error.message:'No se pudo confirmar el guardado. Comprobá el intento antes de repetirlo.',...(error.code?{code:error.code}:{})});}return;
  }
  if(pathname==='/operaciones/ot/disponible'){
    res.setHeader('Cache-Control','private, no-store');
    try{if(req.method!=='POST')throw Object.assign(Error('Método no permitido.'),{statusCode:405});const body=await readBody(req,128);if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length)throw Object.assign(Error('Solicitud inválida.'),{statusCode:400});send(res,200,await otDeleteLegacyService.preflight(req));}
    catch(error){send(res,error.statusCode||503,{ok:false,code:error.code||'SV_OT_DELETE_PREFLIGHT',mensaje:error.statusCode?error.message:'No se pudo comprobar la eliminación de OT.'});}return;
  }
  if(pathname==='/operaciones/ot/conservar-vinculo'){
    res.setHeader('Cache-Control','private, no-store');
    try{if(req.method!=='POST'||requestUrl.search)throw Object.assign(Error('Solicitud de vínculo OT inválida.'),{statusCode:400});const body=await readBody(req,2048),actor=await otDeleteAuthority.authorize(req);const verifyActor=async expected=>{const fresh=await otDeleteAuthority.authorize(req);if(fresh.uid!==expected.uid||fresh.claims?.uid!==expected.uid)throw Object.assign(Error('La sesión cambió.'),{statusCode:403});};const result=await require('./ot-duplicate-relink').create({store:laborRuntime.store,guard:laborRuntime.guard,verifyActor,enabled:laborScopedEnabled&&process.env.OT_DELETE_OPERATIONAL_READY==='true'}).execute(actor,body);send(res,200,{...result,committed:true});}
    catch(error){send(res,error.statusCode||503,{ok:false,mensaje:error.statusCode?error.message:'No se pudo confirmar el vínculo. No se eliminó ninguna OT.',...(error.code?{code:error.code}:{})});}return;
  }
  if(pathname===installedProductCorrectionModule.PATH){
    try{if(req.method!=='POST'||requestUrl.search)throw Object.assign(Error('Solicitud de corrección inválida.'),{statusCode:400,code:'SV_OT_INSTALLED_PRODUCT_INPUT'});const actor=await laborWriteGateway.authorize(req),body=await readBody(req,4096);send(res,200,await installedProductCorrection.execute(actor,body));}
    catch(error){send(res,error.statusCode||503,{ok:false,mensaje:error.statusCode?error.message:'No se pudo confirmar la corrección. Revisá su estado antes de reintentar.',...(error.code?{code:error.code}:{}),...(error.svLaborAttempted===false?{svLaborAttempted:false}:{})});}return;
  }
  if(pathname==='/operaciones/ot/crear-desde-venta'){
    res.setHeader('Cache-Control','private, no-store');
    try{if(req.method!=='POST'||requestUrl.search)throw Object.assign(Error('Solicitud de creación OT inválida.'),{statusCode:400});const body=await readBody(req,2048),actor=await otDeleteAuthority.authorize(req);const verifyActor=async expected=>{const fresh=await otDeleteAuthority.authorize(req);if(fresh.uid!==expected.uid||fresh.claims?.uid!==expected.uid)throw Object.assign(Error('La sesión cambió.'),{statusCode:403});};const result=await require('./ot-sale-create-command').create({...otSaleCreateOptions,verifyActor}).execute(actor,body);send(res,200,{...result,committed:true});}
    catch(error){send(res,error.statusCode||503,{ok:false,mensaje:error.statusCode?error.message:'No se pudo confirmar la OT. Revisá la venta antes de reintentar.',...(error.code?{code:error.code}:{})});}return;
  }
  if(otDeleteStockVersion===1&&pathname==='/operaciones/ot/eliminar/preparar'){
    res.setHeader('Cache-Control','private, no-store');
    try{if(req.method!=='POST')throw Object.assign(Error('Método no permitido.'),{statusCode:405,code:'SV_OT_DELETE_METHOD'});if(requestUrl.search)throw Object.assign(Error('Solicitud inválida.'),{statusCode:400,code:'SV_OT_DELETE_INPUT'});const body=await readOTDeletePrepareBody(req).catch(error=>{if(error.message==='Solicitud demasiado grande')throw Object.assign(error,{statusCode:413,code:'SV_OT_DELETE_INPUT'});if(error.message==='JSON inválido')throw Object.assign(error,{statusCode:400,code:'SV_OT_DELETE_INPUT'});throw error;});if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==1||!Object.hasOwn(body,'otKey')||typeof body.otKey!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(body.otKey)||['__proto__','constructor','prototype'].includes(body.otKey))throw Object.assign(Error('Seleccioná una OT conocida.'),{statusCode:400,code:'SV_OT_DELETE_INPUT'});send(res,200,await otDeleteService.handle(req,body));}
    catch(error){send(res,error.statusCode||503,{ok:false,code:error.code||'SV_OT_DELETE_PREPARATION',mensaje:error.statusCode?error.message:'No se pudo preparar la eliminación. No se envió ningún cambio.'});}return;
  }
  if(pathname==='/operaciones/ot/eliminar'){
    res.setHeader('Cache-Control','private, no-store');
    try{const body=await readBody(req,2048);send(res,200,await otDeleteService.handle(req,body));}
    catch(error){send(res,error.statusCode||503,{ok:false,code:error.code||'SV_OT_DELETE_COMMAND',mensaje:error.statusCode?error.message:'No se pudo confirmar la eliminación. Consultá el intento antes de repetirlo.'});}return;
  }
  if(['/stock-oficina/listar','/stock-oficina/detalle','/stock-oficina/historial','/stock-oficina/ajustar'].includes(pathname)){
    res.setHeader('Cache-Control','private, no-store');
    try{const actor=await officeStock.authorize(req),body=await readBody(req,4096),method={'/stock-oficina/listar':'list','/stock-oficina/detalle':'detail','/stock-oficina/historial':'history','/stock-oficina/ajustar':'save'}[pathname];send(res,200,{ok:true,...await officeStock[method](actor,body)});}
    catch(error){send(res,error.statusCode||503,{ok:false,mensaje:error.statusCode?error.message:'No se pudo confirmar el ajuste. Consultá la operación antes de repetirlo.',...(error.code?{code:error.code}:{}),...(error.svLaborAttempted===false?{svLaborAttempted:false}:{})});}return;
  }
  if(pathname==='/ot/ciclo/disponible'){
    res.setHeader('Cache-Control','private, no-store');
    try{if(req.method!=='GET')throw Object.assign(Error('Método no permitido'),{statusCode:405});const actor=await laborWriteGateway.authorize({method:'POST',url:req.url,headers:req.headers});send(res,200,await otLifecycle.available(actor,{otKey:requestUrl.searchParams.get('otKey'),stockIndex:requestUrl.searchParams.get('stockIndex'),kind:requestUrl.searchParams.get('kind')||'custody'}));}
    catch(error){send(res,error.statusCode||503,{ok:false,mensaje:error.statusCode?error.message:'No se pudo comprobar el circuito de OT.',...(error.code?{code:error.code}:{}),svLaborAttempted:false});}return;
  }
  if(pathname==='/ot/ciclo'){
    res.setHeader('Cache-Control','private, no-store');
    try{if(req.method!=='POST')throw Object.assign(Error('Método no permitido'),{statusCode:405});const actor=await laborWriteGateway.authorize(req),body=await readBody(req,2*1024*1024);send(res,200,await otLifecycle.execute(actor,body));}
    catch(error){send(res,error.statusCode||503,{ok:false,mensaje:error.statusCode?error.message:'No se pudo confirmar el circuito de OT. Revisá su estado antes de reintentar.',...(error.code?{code:error.code}:{}),...(error.svLaborAttempted===false||error.code==='SV_OT_LIFECYCLE_DISABLED'?{svLaborAttempted:false}:{})});}return;
  }
  if(purchaseGatherService.paths.includes(pathname)){
    res.setHeader('Cache-Control','private, no-store');
    const controller=new AbortController(),abort=()=>controller.abort(),close=()=>{if(!res.writableEnded)abort();};
    req.once('aborted',abort);res.once('close',close);
    try{if(req.method!=='POST')throw Object.assign(Error('Método no permitido'),{statusCode:405});const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(19000)]),body=await readBody(req,8192);send(res,200,await purchaseGatherService.handle({method:req.method,path:pathname,query:Object.fromEntries(requestUrl.searchParams),headers:req.headers,signal,body}));}
    catch(error){if(!res.destroyed)send(res,error.statusCode||503,{ok:false,code:error.code||'SV_PURCHASE_GATHER_READ',mensaje:error.statusCode?error.message:'No se pudieron consultar los orígenes de compra.'});}
    finally{req.removeListener('aborted',abort);res.removeListener('close',close);}return;
  }
  if(productPickerService.paths.includes(pathname)){
    res.setHeader('Cache-Control','private, no-store');
    const controller=new AbortController(),abort=()=>controller.abort(),close=()=>{if(!res.writableEnded)abort();};
    req.once('aborted',abort);res.once('close',close);
    try{const body=await readBody(req,8192),signal=AbortSignal.any([controller.signal,AbortSignal.timeout(19000)]);send(res,200,await productPickerService.handle({method:req.method,url:req.url,headers:req.headers,signal},body));}
    catch(error){if(!res.destroyed)send(res,error.statusCode||503,{ok:false,code:error.code||'SV_PRODUCT_PICKER_REMOTE',mensaje:error.statusCode?error.message:'No se pudo completar la consulta de productos.'});}
    finally{req.removeListener('aborted',abort);res.removeListener('close',close);}return;
  }
  if(pathname==='/inventario/contar-desde-ot'){
    res.setHeader('Cache-Control','private, no-store');
    try{if(req.method!=='POST')throw Object.assign(Error('Método no permitido'),{statusCode:405});const actor=await laborWriteGateway.authorize(req),body=await readBody(req,4096);send(res,200,await otOfficeCount.execute(actor,body));}
    catch(error){send(res,error.statusCode||503,{ok:false,mensaje:error.statusCode?error.message:'No se pudo confirmar el ajuste. Revisá su estado antes de repetirlo.'});}return;
  }
  if(['/laboral/escritura','/laboral/operacion'].includes(pathname)){
    res.setHeader('Cache-Control','private, no-store');
    try{const actor=await laborWriteGateway.authorize(req),body=await readBody(req,pathname.endsWith('/operacion')?2048:16*1024*1024);send(res,200,pathname.endsWith('/operacion')?await laborWriteGateway.resolve(actor,body,paymentCommands.recoverView):await laborWriteGateway.write(actor,body));}
    catch(error){send(res,error.statusCode||503,{ok:false,mensaje:error.statusCode?error.message:'No se pudo confirmar el guardado. Comprobá el intento antes de repetirlo.',...(error.code?{code:error.code}:{})});}return;
  }
  if(req.method==='POST' && pathname==='/comisiones/redistribuir'){
    try{const identity=await commissionOperations.authorize(req);const body=await readBody(req,2000000);send(res,200,{ok:true,...await commissionOperations.redistribute(identity,body)});}catch(e){send(res,e.statusCode||503,{ok:false,mensaje:e.statusCode?e.message:'No se pudo confirmar la distribución'});}return;
  }
  if(req.method==='POST' && pathname==='/laboral/solicitar-horas'){
    try{const identity=await laborSubmissions.authorize(req);const body=await readBody(req,25000);send(res,200,{ok:true,...await laborSubmissions.submit(identity,body)});}catch(e){send(res,e.statusCode||503,{ok:false,mensaje:e.statusCode?e.message:'No se pudo guardar la solicitud de horas'});}return;
  }
  if(pathname==='/laboral/horas-propias'){
    res.setHeader('Cache-Control','private, no-store');
    try{send(res,200,{ok:true,...await personalHoursReader.read(req)});}
    catch(error){send(res,error.statusCode||503,{ok:false,mensaje:error.statusCode?error.message:'No se pudieron consultar tus horas extra.'});}
    return;
  }
  if(req.method==='GET' && pathname==='/laboral/disponibilidad'){
    try{await employeeAvailability.authorize(req);res.setHeader('Cache-Control','no-store');send(res,200,{ok:true,periodos:await employeeAvailability.read(requestUrl.searchParams.has('fecha')?requestUrl.searchParams.get('fecha'):undefined),fecha:requestUrl.searchParams.get('fecha')||undefined});}catch(e){send(res,e.statusCode||503,{ok:false,mensaje:e.statusCode?e.message:'No se pudo consultar disponibilidad'});}return;
  }
  if(req.method==='POST' && pathname==='/laboral/vinculo-propio'){
    res.setHeader('Cache-Control','private, no-store');
    try{if(requestUrl.searchParams.has('verComo'))throw Object.assign(Error('Volvé a tu cuenta'),{statusCode:403});const identity=await employeeDirectory.authorize(req),body=await readBody(req,1024);if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length)throw Object.assign(Error('Solicitud inválida'),{statusCode:400});send(res,200,{ok:true,...await employeeDirectory.prepare(identity)});}catch(e){send(res,e.statusCode||503,{ok:false,mensaje:e.statusCode?e.message:'No se pudo preparar tu acceso personal'});}return;
  }
  if(req.method==='GET' && pathname==='/laboral/directorio'){
    try{const identity=await employeeDirectory.authorize(req);res.setHeader('Cache-Control','no-store');send(res,200,{ok:true,...await employeeDirectory.read(identity)});}catch(e){send(res,e.statusCode||503,{ok:false,code:e.code,mensaje:e.statusCode?e.message:'No se pudo consultar directorio'});}return;
  }
  if(req.method==='POST' && pathname==='/laboral/solicitar-gasto'){
    try{const identity=await personalExpenses.authorize(req);const body=await readBody(req,8000000);send(res,200,{ok:true,...await personalExpenses.submit(identity,body)});}catch(e){send(res,e.statusCode||503,{ok:false,mensaje:e.statusCode?e.message:'No se pudo guardar el gasto'});}return;
  }
  if(req.method==='GET' && pathname==='/compras/proveedores'){
    try{const identity=await supplierDirectory.authorize(req);res.setHeader('Cache-Control','no-store');send(res,200,{ok:true,proveedores:await supplierDirectory.read(identity)});}catch(e){send(res,e.statusCode||503,{ok:false,mensaje:e.statusCode?e.message:'No se pudo consultar proveedores'});}return;
  }
  if(req.method==='POST' && pathname==='/laboral/aprobar-horas'){
    try{const identity=await laborOperations.authorize(req);const body=await readBody(req,25000);send(res,200,{ok:true,...await laborOperations.approve(identity,body)});}catch(e){send(res,e.statusCode||503,{ok:false,mensaje:e.statusCode?e.message:'No se pudo confirmar la operación laboral'});}return;
  }

  if(req.method==='POST' && ['/catalogo/cotizar','/catalogo/solicitar'].includes(pathname)){
    try{
      const body=await readBody(req,25000);
      if(pathname==='/catalogo/cotizar'){
        await catalogRequests.limit('quotes','all',1000);
        send(res,200,{ok:true,items:await catalogRequests.quote(body)});
      }else{
        await catalogRequests.submit(body);
        send(res,200,{ok:true,id:body.id});
      }
    }catch(e){send(res,e.statusCode||503,{ok:false,mensaje:e.statusCode?e.message:'No se pudo verificar el pedido. Tu lista queda conservada.'});}
    return;
  }

  if (req.method === 'GET' && pathname === '/mercadolibre/oauth/callback') {
    try { await completarOAuthMercadoLibre(requestUrl, res); }
    catch (e) { sendHtml(res, e.statusCode || 500, `<h1>No se pudo conectar Mercado Libre</h1><p>${String(e.message || e).replace(/[<>&]/g, '')}</p>`); }
    return;
  }

  if (req.method === 'GET' && pathname === '/mercadolibre/oauth/status') {
    send(res, 200, await estadoOAuthMercadoLibre());
    return;
  }

  if (req.method === 'GET' && pathname === '/imagen-producto') {
    try { await servirImagenProducto(requestUrl, req, res); }
    catch (e) {
      console.error('[imagen-producto]', e);
      send(res, 502, { ok:false, error:true, mensaje:'No se pudo recuperar la imagen' });
    }
    return;
  }

  if (req.method !== 'POST') {
    send(res, 405, { ok: false, error: true, mensaje: 'Método no permitido' });
    return;
  }

  if (FRONTEND_KEY && req.headers['x-frontend-key'] !== FRONTEND_KEY) {
    send(res, 401, { ok: false, error: true, mensaje: 'No autorizado' });
    return;
  }

  try {
    const identity = await autenticarSolicitud(req);
    if (identity) {
      const role = (await db.ref('sv_chat_roles/'+identity.uid).get()).val();
      if (role && role.rol === 'compras_paraguay') {
        send(res, 403, {ok:false,mensaje:'Este rol solo puede consultar su catálogo y listas de Paraguay'});
        return;
      }
    }
    const body = await readBody(req);
    if (pathname !== '/' && pathname !== '/cotizar' && pathname !== '/biosegur' && pathname !== '/cotizar-lote' && pathname !== '/verificar-proveedor' && pathname !== '/cotizacion-guarani') {
      send(res, 404, { ok: false, error: true, mensaje: 'Ruta no encontrada' });
      return;
    }
    const resultado = pathname === '/cotizacion-guarani' ? {ok:true,cotizacion:await obtenerGuarani(body.forzar===true)} : pathname === '/verificar-proveedor' ? await verificarProveedor(body) : pathname === '/cotizar-lote' ? await cotizarLote(body) : await cotizar(body);
    send(res, 200, resultado);
  } catch (e) {
    console.error('[cotizador]', e);
    send(res, e.statusCode || 200, {
      ok: false,
      error: true,
      codigo: e.codigo || '',
      mensaje: e.message || 'Error cotizando proveedor',
      precioAnteriorArs: Number(e.precioAnteriorArs) || 0,
      precioCandidatoArs: Number(e.precioCandidatoArs) || 0,
      relacion: Number(e.relacion) || 0,
      diagnosticoMercadoLibre: e.diagnosticoMercadoLibre || undefined,
      debug: { trace: e.trace || [] }
    });
  }
});

if (require.main === module) {
  if(process.env.COMMISSION_OBSERVER_ENABLED==='true')throw Error('El observador periódico de comisiones fue retirado. Usá eventos o acciones explícitas.');
  if(process.env.COMMISSION_GENERATION_ENABLED==='true'&&process.env.COMMISSION_EVENT_ENABLED!=='true')throw Error('La generación de comisiones requiere habilitar el receptor de eventos');

  server.listen(PORT, () => {
    console.log(`Cotizador NIXA listo en puerto ${PORT}`);
  });
}

module.exports = {
  installClientGroupCommercial,
  installLocalSaleWithdrawal: saleWithdrawalMount.installLocal,
  verificarProveedor,
  cotizarLote,
  cotizarBiosegur,
  cotizarProveedorConLogin,
  parsePrecioArs,
  extraerPrecioBiosegur,
  extraerPrecioEtiquetado,
  extraerCondicionIva,
  extraerDisponibilidadFreeElectron,
  extraerDisponibilidadTecnoprices,
  idsMercadoLibreDesdeUrl,
  itemIdMercadoLibreDesdeHtml,
  filtrosMercadoLibreDesdeUrl,
  seleccionarPublicacionMercadoLibre,
  seleccionarPublicacionConsensoMercadoLibre,
  datosMercadoLibreDesdeFuente,
  validarIdentidadMercadoLibreOficial,
  respuestaRevisionIdentidadMercadoLibre,
  respuestaRevisionIdentidadProveedor,
  obtenerJsonMercadoLibre,
  estadoOAuthMercadoLibre,
  precioMercadoLibreDesdeOgTitle,
  metaMercadoLibreDesdeHtml,
  datosEstructuradosMercadoLibreDesdeHtml,
  extraerProductoMercadoLibreSeo,
  extraerProductoMercadoLibreApi,
  puntajeProductoMercadoLibre,
  validarIdentidadProducto,
  validarMonedaPrecio,
  validarSaltoPrecio,
  validarResultadoPrecioIndividual,
  extraerTokenBearer,
  cifrarTokenMercadoLibre,
  descifrarTokenMercadoLibre,
  firmarEstadoOAuthMercadoLibre,
  validarEstadoOAuthMercadoLibre,
  origenCorsPermitido,
  urlImagenProductoPermitida
};
