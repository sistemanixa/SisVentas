'use strict';
const crypto=require('node:crypto'),{AsyncLocalStorage}=require('node:async_hooks');
const Index=require('./labor-index');
const PaymentIndex=require('./payment-membership-index');
const {validateExpenseRemovals}=require('./expense-removal-guard');
const {validateBonusBatch}=require('./labor-bonus-batch');
const {validateSACWrites}=require('./labor-sac-batch');
const {validateAdvanceDiscount}=require('./labor-advance-discount');
const failure=(statusCode,message,code)=>Object.assign(Error(message),{statusCode,code});
const copy=v=>v==null?null:structuredClone(v);
function canonical(v){if(v==null)return 'null';if(Array.isArray(v))return '['+v.map(canonical).join(',')+']';if(typeof v==='object')return '{'+Object.keys(v).filter(k=>v[k]!==undefined).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';return JSON.stringify(v);}
const digest=v=>crypto.createHash('sha256').update(canonical(v)).digest('hex');
function parts(path){if(typeof path!=='string'||!path||path.length>2048)throw failure(400,'Ruta inválida');const out=path.split('/');if(out.some(p=>!p||Buffer.byteLength(p)>768||/[.#$\[\]\x00-\x1f\x7f]/.test(p)))throw failure(400,'Ruta inválida');return out;}
function child(value,path){let node=value;for(const p of path){if(!node||typeof node!=='object'||!Object.hasOwn(node,p))return null;node=node[p];}return copy(node);}
function put(value,path,next){if(!path.length)return copy(next);let root=value&&typeof value==='object'?copy(value):{},node=root;const assign=(target,key,value)=>Object.defineProperty(target,key,{value,writable:true,enumerable:true,configurable:true});for(const p of path.slice(0,-1)){if(!Object.hasOwn(node,p)||!node[p]||typeof node[p]!=='object')assign(node,p,{});node=node[p];}if(next==null)delete node[path.at(-1)];else assign(node,path.at(-1),copy(next));return root;}
const domains=new Set(['empleados','gastos','gastos_adjuntos','ctaemp','hsextra_solicitudes','haberes','aguinaldos','comisiones_generacion','pagos_realizados','auditoria_pagos','gastos_periodicos_emp','ventas','pagos']);
const config=new Set(['cargos','maxComisionPct','comisiones','comisionesEmpleados']);
function jsonValue(value,depth){
 if(depth>32||value===undefined||typeof value==='number'&&!Number.isFinite(value)||!['object','string','number','boolean'].includes(typeof value))throw failure(400,'Valor de guardado inválido');
 if(value&&typeof value==='object'){
  if(!Array.isArray(value)&&![Object.prototype,null].includes(Object.getPrototypeOf(value)))throw failure(400,'Valor de guardado inválido');
  for(const [key,next]of Object.entries(value)){parts(key);jsonValue(next,depth+1);}
 }
}
function affected(path){const p=parts(path);return ['sv_commission_generation','sv_commission_events'].includes(p[0])||p[0]==='sisventas'&&(p.length===1||domains.has(p[1])||p[1]==='config'&&(p.length===2||config.has(p[2])));}
function validateFinancialContext(actor,profile,permissions,lease,patch){
 if(profile?.activo!==true)throw failure(403,'Usuario sin acceso');
 if(profile.rol!==actor.role)throw failure(409,'La sesión cambió. Volvé a revisar la operación.','SV_LABOR_AUTH_CHANGED');
 if(actor.financialAction==='stock.ajustar'){
  const policy=require('./office-stock-policy');
  if(actor.operation!=='office-stock-adjustment'||policy.token(actor,lease).svOfficeStockVersion!==1)throw failure(403,'Falta el plan de conteo de oficina.');
  const context=require('./office-stock').context(profile,permissions);
  if(context.role!==actor.role||context.permissionRevision!==actor.permissionRevision||context.permissionDigest!==actor.permissionDigest)throw failure(409,'Los permisos cambiaron. Volvé a revisar el conteo.','SV_LABOR_AUTH_CHANGED');
  policy.validate(actor,lease,patch);return;
 }
 const actions={'soporte.resolver':['soporte','soporte','resolver',['admin']],'soporte.eliminar':['soporte','soporte','eliminar',['admin']],'ventas.eliminar':['venta','ventas','eliminar',['admin']],'ordenes.eliminar':['ordenes','ordenes','eliminar',['admin']],'ventas.moverPresupuesto':['venta','ventas','moverPresupuesto',['admin']],'ot.ajustarStockOficina':['ordentrabajo','ot','ajustarStockOficina',['admin']],'cobranzas.registrar':['cobranzas','cobranzas','registrar',['admin','administrativo']],'cobranzas.anular':['cobranzas','cobranzas','anular',['admin']],'gastos.administrar':['gastos','gastos','administrar',['admin','administrativo']],'gastos.eliminar':['gastos','gastos','eliminar',['admin']],'mantenimiento.normalizar':['configuracion','mantenimiento','normalizar',['admin']],'mantenimiento.migrar':['configuracion','mantenimiento','migrar',['admin']],'empleados.bonificar':['empleados','empleados','bonificar',['admin']],'empleados.registrarHaberes':['empleados','empleados','registrarHaberes',['admin']]},action=actor.financialAction==='ventas.eliminar.preparar'?['configuracion','mantenimiento','migrar',['admin']]:actions[actor.financialAction];
 if(!action||['gastos.eliminar','mantenimiento.migrar'].includes(actor.financialAction)&&profile.rol!=='admin')throw failure(403,'Acción financiera no autorizada');
 const [module,group,name,defaults]=action,cfg=permissions||{},override=cfg.acciones?.[group]?.[name];
 if(Object.values(cfg.bloqueados||{}).includes(module)||permissions&&(cfg.indiceVersion!==2||cfg.indiceModulos?.[module]!==true)||(typeof override==='boolean'?!override:!defaults.includes(profile.rol)))throw failure(403,'El permiso de la operación ya no está habilitado');
 if((cfg.indiceRevision??null)!==(actor.permissionRevision??null)||digest(cfg)!==actor.permissionDigest)throw failure(409,'Los permisos cambiaron. Volvé a revisar la operación.','SV_LABOR_AUTH_CHANGED');
}
function createLaborGuard({store,now=Date.now,uuid=crypto.randomUUID,leaseMs=30000,readOnly=false,operationalSummaries=false,commercialPages=false,salePaymentHistory=false,salePaymentHistorySequence=false,dashboardBudgets=false,dashboardActivity=false,clientAccounts=false,clientHistory=false,saleFinancialDependencies=false,saleDeleteActivity=false,saleDeleteRelations=false,purchaseProjections=false,purchaseCommercialWrites=false,otDeleteOperational=false,delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))}){
 if(!store||!Number.isFinite(leaseMs)||leaseMs<1000||leaseMs>60000)throw Error('Configuración de coordinación inválida');
 if(typeof salePaymentHistory!=='boolean')throw Error('El historial de pagos requiere una opción explícita.');
 if(typeof salePaymentHistorySequence!=='boolean'||salePaymentHistorySequence&&!salePaymentHistory)throw Error('La secuencia requiere historial coordinado.');
 const history=salePaymentHistory?require('./sale-payment-history-invalidation'):null;
 if(dashboardBudgets&&(dashboardBudgets.enabled!==true||typeof dashboardBudgets.augment!=='function'||typeof dashboardBudgets.affects!=='function'))throw Error('El proyector de Presupuestos debe habilitarse explícitamente.');
 if(dashboardActivity&&(!commercialPages||typeof dashboardActivity.augment!=='function'))throw Error('La actividad requiere Pages coordinado y un proyector explícito.');
 if(typeof saleDeleteActivity!=='boolean'||saleDeleteActivity&&(!clientAccounts||!commercialPages))throw Error('El cierre de actividad requiere proyecciones coordinadas completas.');
 if(typeof otDeleteOperational!=='boolean')throw Error('La coordinación OT debe habilitarse explícitamente.');
 if(typeof saleDeleteRelations!=='boolean'||saleDeleteRelations&&(!clientAccounts||!commercialPages))throw Error('Los vínculos requieren el guardado comercial coordinado.');
 if(typeof purchaseProjections!=='boolean'||purchaseProjections&&!saleDeleteRelations)throw Error('Compras requiere el índice de relaciones coordinado.');
 if(typeof purchaseCommercialWrites!=='boolean'||purchaseCommercialWrites&&(!purchaseProjections||!commercialPages||!clientAccounts||clientHistory||saleFinancialDependencies||dashboardActivity||dashboardBudgets))throw Error('La candidata comercial de Compras requiere sus proyecciones verificadas.');
 const historyPath=path=>/^sv_sale_payment_history(\/|$)/.test(path)||salePaymentHistory&&history.indexPath(path);
 const context=new AsyncLocalStorage();let tail=Promise.resolve();
 function operation(actor){
  if(!actor||typeof actor.uid!=='string'||!actor.uid||!['command','user','server','bootstrap'].includes(actor.mode))throw failure(403,'Operación no autorizada');
  if(readOnly&&!(actor.mode==='user'&&actor.operation==='resolve'))throw failure(503,'Los guardados están temporalmente en revisión. No se modificaron datos.','SV_LABOR_READ_ONLY');
  const opId=actor.opId||uuid();if(!/^[A-Za-z0-9_-]{8,160}$/.test(opId))throw failure(400,'Identificador de operación inválido');
  const requestDigest=(actor.mode==='user'||actor.mode==='command'&&actor.recoverReceipt===true)&&actor.transportDigest!==undefined?actor.transportDigest:digest({uid:actor.uid,mode:actor.mode,operation:actor.operation||'',input:actor.input??null});
  if(!/^[a-f0-9]{64}$/.test(requestDigest))throw failure(400,'Identificador de comprobación inválido');
  const projectionReplay=actor.mode==='server'&&actor.uid==='sv-labor-service'&&(actor.operation==='purchase-relations-project'&&opId==='purchase_projection_'+actor.input?.operationId||purchaseCommercialWrites&&actor.operation==='purchase-commercial-project'&&opId===require('./purchase-commercial-projector').opId(actor.input?.operationId));
  return {opId,requestDigest,recover:(actor.mode==='user'||actor.mode==='command'&&actor.recoverReceipt===true||projectionReplay)&&!!actor.opId};
 }
 async function confirmed(actor,op){
  if(!op.recover)return null;
  const receipt=await store.read('sv_labor_receipts/'+op.opId);if(!receipt)return null;
  if(receipt.actorUid!==actor.uid||receipt.digest!==op.requestDigest)throw failure(409,'El identificador corresponde a otra operación');
  return {result:copy(receipt.result)};
 }
 async function execute(actor,work,op){
  const {opId,requestDigest}=op;
  // Initial metadata preparation is a bounded maintenance operation; normal
  // saves and deletes retain their existing lease duration.
  const operationLeaseMs=actor.mode==='user'&&actor.operation==='sale-delete-target-preparation'&&actor.financialAction==='ventas.eliminar.preparar'?60000:leaseMs;
  const lease={fence:uuid(),opId,digest:requestDigest,expiresAt:now()+operationLeaseMs,actorUid:actor.uid,mode:actor.mode};
  for(let attempt=0;;attempt++){
   lease.expiresAt=now()+operationLeaseMs;
   try{await store.acquire(lease,{clientAccountsWriterVersion:clientAccounts&&commercialPages?1:0,clientHistoryWriterVersion:clientHistory?1:0,saleFinancialWriterVersion:saleFinancialDependencies?1:0});break;}
   catch(error){
    // Las reglas niegan adquirir si el recibo ya existe. Otra instancia pudo
    // confirmar tras la lectura inicial: recuperar sólo ese recibo propio.
    // Sin él, un 403 sigue denegado y un 423 conserva su reintento limitado.
    if([403,423].includes(error.statusCode)){const receipt=await confirmed(actor,op);if(receipt)return receipt.result;}
    if(error.statusCode!==423||attempt>=4)throw error;await delay(100*2**attempt);
   }
  }
  let financialInstalled=false,financialCoverage=null,relationsPrepared=false,purchaseProjectionOperationId=null,purchaseCommercialOperationId=null,purchaseCommercialProjectionProof=null,purchaseApprovalOperationId=null,purchaseApprovalProof=null,sourceShapePatch=null;
  const staged=new Map(),reads=new Map(),authReads=new Map(),authorizedSnapshots=new Map(),readTree={children:new Map(),path:null};let completed=false,phase='working';
  const authenticatedActor=actor.mode==='user'&&actor.claims?.uid===actor.uid?{uid:actor.uid,claims:copy(actor.claims)}:null;
  function live(){if(phase==='closed')throw failure(409,'Este guardado ya terminó.','SV_LABOR_SCOPE_CLOSED');if(now()>=lease.expiresAt)throw failure(409,'El plazo del guardado terminó. Revisá el estado antes de reintentar.','SV_LABOR_LEASE_EXPIRED');}
  function working(){live();if(phase!=='working')throw failure(409,'El guardado ya se está confirmando.','SV_LABOR_SCOPE_CLOSED');}
  function rememberRead(path,promise){reads.set(path,promise);let node=readTree;for(const part of parts(path)){if(!node.children.has(part))node.children.set(part,{children:new Map(),path:null});node=node.children.get(part);}node.path=path;}
  function overlappingReadPaths(path){
   const matches=[];let node=readTree;
   for(const part of parts(path)){node=node.children.get(part);if(!node)return matches;if(node.path)matches.push(node.path);}
   const pending=[...node.children.values()];while(pending.length){const next=pending.pop();if(next.path)matches.push(next.path);for(const child of next.children.values())pending.push(child);}
   return matches;
  }
  async function raw(path){
   const keys=parts(path);live();
   if(!reads.has(path)){
    // A successfully authorized ancestor belongs to this UID and this fence.
    // It supplies data only; getAsUser still performs every expected live read.
    let base='';for(let i=keys.length-1;i>0;i--){const candidate=keys.slice(0,i).join('/');if(authorizedSnapshots.has(candidate)){base=candidate;break;}}
    rememberRead(path,base?Promise.resolve(child(authorizedSnapshots.get(base),keys.slice(parts(base).length))):Promise.resolve().then(()=>store.read(path)));
   }
   const value=await reads.get(path);live();return copy(value);
  }
  function overlay(path,value){for(const [p,v]of staged){if(p===path)value=copy(v);else if(path.startsWith(p+'/'))value=child(v,parts(path.slice(p.length+1)));else if(p.startsWith(path+'/'))value=put(value,parts(p.slice(path.length+1)),v);}return copy(value);}
  async function get(path){return overlay(path,await raw(path));}
  async function getAsUser(path){
   parts(path);working();
   if(!authenticatedActor||typeof store.readAsUser!=='function')throw failure(403,'Esta lectura requiere la sesión verificada del usuario');
   if(!authReads.has(path))authReads.set(path,Promise.resolve().then(async()=>{
    const value=copy(await store.readAsUser(path,authenticatedActor));working();
    // A service snapshot is not authorization. Compare any overlapping earlier
    // snapshot only AFTER the real user read has succeeded, then reuse its data.
    for(const cached of overlappingReadPaths(path)){
     const promise=reads.get(cached);
     if(cached===path||path.startsWith(cached+'/')){const before=await promise;working();if(canonical(cached===path?before:child(before,parts(path.slice(cached.length+1))))!==canonical(value))throw failure(409,'El registro cambió durante la verificación de acceso','SV_CAS_CONFLICT');}
     else if(cached.startsWith(path+'/')){const before=await promise;working();if(canonical(before)!==canonical(child(value,parts(cached.slice(path.length+1)))))throw failure(409,'El registro cambió durante la verificación de acceso','SV_CAS_CONFLICT');}
    }
    if(!reads.has(path))rememberRead(path,Promise.resolve(copy(value)));authorizedSnapshots.set(path,copy(value));return value;
   }));
   const value=await authReads.get(path);working();return overlay(path,copy(value));
  }
  async function update(patch){
   working();if(!patch||typeof patch!=='object'||Array.isArray(patch))throw failure(400,'Cambios inválidos');
   const entries=Object.entries(patch);if(financialInstalled)for(const [path]of entries)require('./sale-financial-dependencies-projections').originalPath(path);if(entries.length>20000)throw failure(400,'Demasiados cambios en una operación');
   PaymentIndex.paymentKeysForPatch(Object.fromEntries(entries.filter(([path])=>path==='sisventas'||path==='sisventas/pagos'||path.startsWith('sisventas/pagos/'))));
   for(const [path,value]of entries){jsonValue(value,parts(path).length);const branch=path.split('/')[0];if((['sv_labor_guard','sv_labor_receipts','sv_sale_payment_history','sv_labor_indexes','sv_labor_config','sv_commercial_pages','sv_commercial_pages_config','sv_client_accounts','sv_client_accounts_config','sv_client_history','sv_client_history_config','sv_sale_financial_dependencies','sv_sale_delete_relations','sv_purchase_requests','sv_purchase_approvals','sv_purchase_approval_sources','sv_purchase_receipts','sv_purchase_protocol','sv_purchase_commercial_active','sv_purchase_exterior_drafts','sv_purchase_exterior_draft_ops','sv_purchase_exterior_receipts','sv_purchase_exterior_source_shapes'].includes(branch)||dashboardBudgets&&branch==='sv_dashboard_budget_proposal'||dashboardActivity&&branch==='sv_dashboard_commercial_activity_proposal')&&!(actor.mode==='bootstrap'&&['sv_labor_indexes','sv_labor_config'].includes(branch)))throw failure(400,'La coordinación no se modifica desde los datos');}
   for(const [path,value]of entries){let merged=false;for(const [parent,old]of staged){if(path===parent||parent.startsWith(path+'/'))staged.delete(parent);else if(path.startsWith(parent+'/')){staged.set(parent,put(old,parts(path.slice(parent.length+1)),value));merged=true;break;}}if(!merged)staged.set(path,copy(value));}
  }
  const finalChecks=[];
  const scope={beforeCommit:fn=>{working();if(typeof fn!=='function')throw failure(400,'Verificación inválida');finalChecks.push(fn);},assertActive:working,get:async path=>{working();const value=await get(path);working();return value;},getAsUser,update,lease:Object.freeze({...lease}),actor:Object.freeze({...actor}),query:async(path,field,value)=>{
   parts(path);parts(field);working();const rows=await store.query(path,field,value),candidate=Object.assign(Object.create(null),copy(rows)||{});
   for(const [p,v]of staged){if(p===path){for(const k of Object.keys(candidate))delete candidate[k];Object.assign(candidate,copy(v)||{});}else if(p.startsWith(path+'/')){const relative=parts(p.slice(path.length+1)),id=relative.shift();const before=Object.hasOwn(candidate,id)?candidate[id]:await raw(path+'/'+id);const next=put(before,relative,v);if(next==null)delete candidate[id];else candidate[id]=next;}}
   working();return Object.fromEntries(Object.entries(candidate).filter(([,r])=>canonical(child(r,parts(field)))===canonical(value)));
  }};
  Object.defineProperty(scope,'installSaleDeleteRelations',{value:async plan=>{
   working();if(!saleDeleteRelations||relationsPrepared||staged.size)throw failure(409,'La preparación debe confirmar únicamente sus vínculos.');
   const preparation=require('./sale-delete-target-preparation'),{patch,hashes,streamedToken}=preparation.consume(plan,actor,lease,scope);
   for(const [path,value]of Object.entries(patch)){if(!path.startsWith('sv_sale_delete_relations/'))throw failure(400,'Preparación fuera de alcance');staged.set(path,copy(value));}
   relationsPrepared=true;
   finalChecks.push(async({readFresh,assertActive})=>{
    const model=require('./sale-delete-target-index');assertActive();
    if(await store.exists('sv_sale_delete_relations')!==false||await readFresh(model.CONFIG)!==null)throw model.fail('La preparación cambió antes de confirmar.');
    await require('./payment-snapshot').pool(model.roots.filter(root=>!['sisventas/ordenes_trabajo','sisventas/reclamos'].includes(root)),async root=>{const row=await readFresh(root);assertActive();if(digest(row)!==hashes[root])throw model.fail('Un original cambió durante la preparación.');});
    await preparation.assertStreamedFresh(streamedToken,{assertActive});
    if(await store.exists('sv_sale_delete_relations')!==false||await readFresh(model.CONFIG)!==null)throw model.fail('La preparación cambió antes de confirmar.');assertActive();
   });
  }});
  if(purchaseProjections)Object.defineProperty(scope,'projectPurchaseRelations',{value:plan=>{
   working();if(staged.size||purchaseProjectionOperationId||actor.uid!=='sv-labor-service'||actor.mode!=='server'||actor.operation!=='purchase-relations-project')throw failure(403,'La proyección de compras requiere su operación interna.');
   const prepared=require('./purchase-relations-projector').consume(plan,scope);
   if(opId!=='purchase_projection_'+prepared.operationId)throw failure(403,'La proyección no coincide con la operación.');
   for(const[path,value]of Object.entries(prepared.patch)){
    if(!(require('./purchase-exterior-source-shape').isProjectionEntry(path,value)||path.startsWith('sv_sale_delete_relations/v1/')||path==='sv_sale_delete_relations/config/ready'&&value===true||path==='sv_purchase_pending/'+prepared.operationId&&value===null))throw failure(400,'La proyección sólo puede actualizar sus relaciones.');
    jsonValue(value,parts(path).length);staged.set(path,copy(value));
   }
   sourceShapePatch=require('./purchase-exterior-source-shape-authority').entries(prepared.patch);
   purchaseProjectionOperationId=prepared.operationId;
  }});
  if(purchaseCommercialWrites)Object.defineProperty(scope,'projectPurchaseCommercial',{value:plan=>{
   working();if(staged.size||purchaseProjectionOperationId||purchaseCommercialOperationId||actor.uid!=='sv-labor-service'||actor.mode!=='server'||actor.operation!=='purchase-commercial-project')throw failure(403,'La proyección comercial requiere su operación interna.');
   const projector=require('./purchase-commercial-projector'),prepared=projector.consume(plan,scope);
   if(opId!==projector.opId(prepared.operationId))throw failure(403,'La proyección no coincide con la operación.');
   for(const [path,value]of Object.entries(prepared.patch)){if(!projector.allowedPath(path,value,prepared.operationId))throw failure(400,'La proyección comercial sólo actualiza índices.');jsonValue(value,parts(path).length);staged.set(path,copy(value));}
   sourceShapePatch=require('./purchase-exterior-source-shape-authority').entries(prepared.patch);
   purchaseCommercialOperationId=prepared.operationId;purchaseCommercialProjectionProof=prepared.commitProof;
  }});
  if(purchaseCommercialWrites)Object.defineProperty(scope,'issuePurchaseApproval',{value:plan=>{
   working();if(staged.size||purchaseProjectionOperationId||purchaseCommercialOperationId||purchaseApprovalOperationId||actor.mode!=='command'||actor.operation!=='purchase-commercial-approve')throw failure(403,'La aprobación requiere su validador interno.');
   const issuer=require('./purchase-commercial-issuer'),prepared=issuer.consume(plan,scope);
   if(opId!==issuer.opId(prepared.operationId))throw failure(403,'La aprobación no coincide con la operación.');
   for(const [path,value]of Object.entries(prepared.patch)){if(!issuer.allowedPath(path,prepared.operationId,prepared.resolutionTarget))throw failure(400,'La aprobación no modifica originales.');jsonValue(value,parts(path).length);staged.set(path,copy(value));}
   purchaseApprovalOperationId=prepared.operationId;purchaseApprovalProof=prepared.commitProof;
  }});
  Object.freeze(scope);
  try{
   return await context.run(scope,async()=>{
    if(actor.mode==='command'||actor.mode==='user'&&actor.financialAction){
     if(!actor.role||!/^[a-f0-9]{64}$/.test(actor.permissionDigest||''))throw failure(403,'Falta verificar el permiso de esta operación');
     const permissions=await raw('sv_permisos/'+actor.role);
     if(digest(permissions||{})!==actor.permissionDigest)throw failure(409,'Los permisos cambiaron. Volvé a revisar la operación.','SV_LABOR_AUTH_CHANGED');
     if(actor.mode==='user'){
      const profile=await raw('sv_chat_roles/'+actor.uid);
      if(profile?.activo!==true||profile.rol!==actor.role)throw failure(409,'La sesión cambió. Volvé a revisar la operación.','SV_LABOR_AUTH_CHANGED');
     }
    }
    if(actor.requiresClientHistory===true){if(!clientHistory||!clientAccounts||!commercialPages)throw failure(503,'La operación requiere el historial coordinado.','SV_CLIENT_HISTORY_INCOMPLETE');const cfg=await get('sv_client_history_config'),historyState=await get('sv_client_history/v1/state');if(cfg?.ready!==true||cfg.schema!==1||cfg.writerSchema!==1||historyState?.ready!==true||historyState.schema!==1||historyState.generation!==cfg.generation)throw failure(503,'El historial está temporalmente en actualización.','SV_CLIENT_HISTORY_INCOMPLETE');}
    if(saleFinancialDependencies){const Financial=require('./sale-financial-dependencies-model');financialCoverage=await raw(Financial.ROOT+'/coverage');if(financialCoverage!=null){Financial.validateCoverage(financialCoverage);financialInstalled=true;}else{if(typeof store.exists!=='function'||await store.exists(Financial.ROOT)!==false)throw Financial.fail('Existe el índice financiero sin cobertura completa o no se pudo verificar su ausencia.');}if(financialInstalled)finalChecks.push(async({readFresh})=>{if(digest(await readFresh(Financial.ROOT+'/coverage'))!==digest(financialCoverage))throw Financial.fail('La cobertura financiera cambió durante el guardado.');});}
    const result=await work(scope);live();
    if(purchaseCommercialWrites)await require('./purchase-split-write-guard').protect({patch:Object.fromEntries(staged),read:raw,beforeCommit:scope.beforeCommit});
    phase='committing';
    const ready=await get('sv_labor_config');if(actor.mode!=='bootstrap'&&(ready?.ready!==true||ready.schema!==Index.VERSION))throw failure(503,'El circuito de guardado todavía no está habilitado');
    const records=new Set();
    for(const path of staged.keys())for(const domain of ['gastos','hsextra_solicitudes']){
     const root='sisventas/'+domain;if(path===root||root.startsWith(path+'/')){const [before,after]=await Promise.all([raw(root),get(root)]);for(const key of new Set([...Object.keys(before||{}),...Object.keys(after||{})]))records.add(domain+'/'+key);}
     else if(path.startsWith(root+'/'))records.add(domain+'/'+parts(path.slice(root.length+1))[0]);
    }
    const changes=[];for(const record of records){const slash=record.indexOf('/'),domain=record.slice(0,slash),key=record.slice(slash+1),path='sisventas/'+record;changes.push({domain,key,before:await raw(path),after:await get(path)});}
    const patch=Object.fromEntries(staged);
    if(purchaseProjectionOperationId&&Object.keys(patch).some(path=>!(sourceShapePatch&&Object.hasOwn(sourceShapePatch,path)&&require('./purchase-exterior-source-shape').isProjectionEntry(path,patch[path])&&digest(sourceShapePatch[path])===digest(patch[path])||path.startsWith('sv_sale_delete_relations/v1/')||path==='sv_sale_delete_relations/config/ready'&&patch[path]===true||path==='sv_purchase_pending/'+purchaseProjectionOperationId&&patch[path]===null)))throw failure(400,'La proyección no puede modificar registros de negocio.');
    let returnCoverage;
    const queryRaw=async(path,field,value)=>{parts(path);parts(field);live();const rows=await store.query(path,field,value);live();return copy(rows);};
    await require('./ot-sale-create-command').validateWrites({actor,patch,raw,get});await require('./sale-economics-validation').validate({patch,raw,get});await require('./ot-closed-products').validate({actor,lease,patch,raw,get,canonical,beforeCommit:fn=>finalChecks.push(fn)});await require('./sale-return-to-budget').validate({actor,patch,raw,query:queryRaw,
     readReturnIndex:typeof store.readReturnIndex==='function'&&typeof store.commitReturnConditional==='function'?async(tokens,bytes)=>{
      live();const result=await store.readReturnIndex(tokens,bytes);live();
      returnCoverage=copy(result?.coverage);return result;
     }:undefined,
     beforeCommit:fn=>finalChecks.push(fn),digest});await require('./sale-cost-correction').validateChangedCosts({actor,patch,raw,get,digest,beforeCommit:fn=>finalChecks.push(fn)});await validateExpenseRemovals({actor,raw,changes,patch});await validateSACWrites({actor,raw,get,query:queryRaw,changes,patch,digest});await validateBonusBatch({actor,raw,get,changes,patch,digest});
    if(relationsPrepared&&Object.keys(patch).some(path=>!path.startsWith('sv_sale_delete_relations/')))throw failure(400,'La preparación no modifica registros de negocio.');
    const revalidateAdvancePeriod=await validateAdvanceDiscount({actor,raw,get,changes,patch,digest,readFresh:path=>store.read(path)});
    await require('./labor-commission-limit').validateCommissionLimit({raw,get,changes,patch});Object.assign(patch,Index.planIndexDelta(changes));
    const paymentKeys=PaymentIndex.paymentKeysForPatch(Object.fromEntries([...staged].filter(([path])=>path.startsWith('sisventas/pagos/'))));
    const sequenceOnly=salePaymentHistorySequence&&history.paymentCommand(actor);
    let previousCoverage;
    if(paymentKeys.length){
     const coverage=await get(PaymentIndex.COVERAGE_PATH);
     // Absence deliberately preserves the unoptimized published circuit. An
     // existing invalid/not-ready generation never masquerades as an empty index.
     if(coverage!==null){
      previousCoverage=PaymentIndex.validateCoverage(coverage);
      const paymentChanges=[];
      for(const key of paymentKeys){const path='sisventas/pagos/'+key;paymentChanges.push({key,before:await raw(path),after:await get(path),reverseBefore:await raw(PaymentIndex.reversePath(key))});}
      if(actor.mode==='user'&&String(actor.operation||'').startsWith('legacy-')){
       const summaryTouched=[...staged].some(([path])=>{const p=parts(path);return p[0]==='sisventas'&&p[1]==='ventas'&&(p.length<=3||['totalPagado','estadoPago'].includes(p[3]));});
       const economicFields=['monto','importe','montoOriginal','montoUSD','tipoCambio','moneda','anulado','estado'],relationFields=[...PaymentIndex.TECHNICAL_FIELDS,...PaymentIndex.BUSINESS_FIELDS];
       for(const change of paymentChanges){
        const before=PaymentIndex.normalizeRecord(change.before),after=PaymentIndex.normalizeRecord(change.after);if(after===null)continue;
        const changed=fields=>fields.some(field=>canonical(before?.[field]??null)!==canonical(after[field]??null));
        if(before===null||changed(economicFields)||summaryTouched&&changed(relationFields))throw failure(409,'Actualizá la aplicación para registrar o anular cobros con el circuito protegido','SV_PAYMENT_WRITER_VERSION');
        if(changed(relationFields)){
         const body=actor.input||{},path='sisventas/pagos/'+change.key,expected=body.kind==='atomic'?body.expectedHashes?.[path]:body.kind==='compare'&&body.path===path?body.expectedHash:null;
         const role=await raw('sv_chat_roles/'+actor.uid),permissions=await raw('sv_permisos/admin');
         if(body.purpose!=='relationship-normalization'||role?.activo!==true||role.rol!=='admin'||permissions?.acciones?.mantenimiento?.normalizar===false||!/^[a-f0-9]{64}$/.test(expected||'')||digest(change.before)!==expected)throw failure(409,'La normalización de referencias de pagos requiere un mantenimiento de administrador con comparación del registro completo','SV_PAYMENT_RELATION_MAINTENANCE_REQUIRED');
        }
       }
      }
      Object.assign(patch,PaymentIndex.planIndexDelta(paymentChanges,{coverage}).patch);
     }
    }
    // Incluso UNCHANGED confirma el fence, el recibo y la liberación en un PATCH.
    // Los comandos vuelven a validar su estado al repetirlos y no recuperan
    // payloads desde el recibo. No duplicar una venta/factura comercial completa.
    if(!purchaseCommercialOperationId&&!purchaseApprovalOperationId){
    await require('./operational-projections').augment({patch,raw,get,enabled:operationalSummaries,actor,result,operationId:opId});
    await require('./record-list-projections').augment({patch,raw,get,enabled:operationalSummaries,actor,result,operationId:opId});
    if(clientAccounts&&!commercialPages)throw failure(503,'Las cuentas requieren el listado comercial coordinado.','SV_CLIENT_ACCOUNTS_INCOMPLETE');
    const pageSnapshots=new Map(),pageRaw=async path=>{const value=await raw(path);pageSnapshots.set(path,digest(value));return value;},pageGet=async path=>{await pageRaw(path);return get(path);};
    if(commercialPages)await require('./commercial-pages-projections').augment({patch,raw:dashboardActivity?pageRaw:raw,get:dashboardActivity?pageGet:get,targetDelete:saleDeleteRelations&&actor.operation==='sale-delete'});
    if(dashboardActivity&&pageSnapshots.size)finalChecks.push(async({readFresh})=>{for(const[path,hash]of pageSnapshots)if(digest(await readFresh(path))!==hash)throw failure(409,'Las fuentes o estadísticas de Pages cambiaron antes del commit.','SV_COMMERCIAL_ACTIVITY_RECONCILE');});
    if(dashboardActivity)await dashboardActivity.augment({patch,raw,get,beforeCommit:fn=>finalChecks.push(fn)});
    if(dashboardBudgets)await dashboardBudgets.augment({patch,raw,get,beforeCommit:fn=>finalChecks.push(fn)});
    if(clientAccounts){await require('./client-account-projections').augment({patch,raw,get});await require('./client-account-scope-plan').augment({actor,patch,raw});}
    if(clientHistory){if(!clientAccounts||!commercialPages)throw failure(503,'El historial requiere las fuentes financieras coordinadas.','SV_CLIENT_HISTORY_INCOMPLETE');await require('./client-history-projections').augment({patch,raw,get,enabled:true});}
    }
    const financialMaintenance=saleFinancialDependencies?await require('./sale-financial-dependencies-projections').augment({patch,raw,get,exists:async()=>financialInstalled}):{maintained:false};
    const relationsMaintenance=purchaseApprovalOperationId?{maintained:false}:relationsPrepared||purchaseProjectionOperationId||purchaseCommercialOperationId?{maintained:true}:saleDeleteRelations?await require('./sale-delete-target-projections').augment({patch,raw,get,exists:path=>store.exists(path)}):{maintained:false};
    // Derivar sólo del lote final, incluidos los cambios del índice. Un reintento
    // con recibo propio confirmado nunca vuelve a invalidar un corte posterior.
    if(history&&!sequenceOnly)Object.assign(patch,history.invalidate(patch));
    const receiptResult=['admin-expense-create','admin-expense-edit'].includes(actor.operation)?{ok:true,committed:true,key:result.key}:purchaseProjectionOperationId||purchaseCommercialOperationId||purchaseApprovalOperationId||['user','bootstrap'].includes(actor.mode)?copy(result):{ok:true,committed:true};
    patch['sv_labor_receipts/'+opId]={fence:lease.fence,digest:requestDigest,actorUid:actor.uid,result:receiptResult,confirmedAt:now()};patch.sv_labor_guard=null;
    if((actor.mode==='user'||actor.mode==='command')&&actor.financialAction&&actor.financialAction!=='ventas.eliminar'){
     const checked=await Promise.allSettled([store.read('sv_chat_roles/'+actor.uid),store.read('sv_permisos/'+actor.role)]),failed=checked.find(value=>value.status==='rejected');live();
     if(failed)throw failed.reason;validateFinancialContext(actor,checked[0].value,checked[1].value,lease,patch);
    }
    if(revalidateAdvancePeriod)await revalidateAdvancePeriod();
    for(const check of finalChecks){live();await check({assertActive:live,readFresh:path=>store.read(path),readFreshAsUser:path=>store.readAsUser(path,{uid:actor.uid,claims:actor.claims}),queryFresh:(...args)=>store.query(...args)});live();}
    if((actor.mode==='user'||actor.mode==='command')&&['ventas.eliminar','ventas.eliminar.preparar'].includes(actor.financialAction)){
     const checked=await Promise.allSettled([store.read('sv_chat_roles/'+actor.uid),store.read('sv_permisos/'+actor.role)]),failed=checked.find(value=>value.status==='rejected');live();
     if(failed)throw failed.reason;validateFinancialContext(actor,checked[0].value,checked[1].value,lease,patch);
    }
    const purchaseSourceShapeProof=require('./purchase-exterior-source-shape-authority').prepare(sourceShapePatch??relationsMaintenance.sourceShapePatch??{},patch,lease);
    const commit=returnCoverage?
     (patch,lease,actor)=>store.commitReturnConditional(patch,lease,actor,returnCoverage):
     (patch,lease,actor)=>store.commit(patch,lease,actor);
    if(sequenceOnly)history.requireAdvance(patch,previousCoverage,paymentKeys);
    live();await commit(patch,lease,{...actor,purchaseProjectionOperationId,purchaseCommercialProjectionProof,purchaseApprovalProof,purchaseSourceShapeProof,clientAccountsWriterVersion:clientAccounts&&commercialPages?1:0,clientHistoryWriterVersion:clientHistory?1:0,saleFinancialWriterVersion:financialMaintenance.maintained?1:0,saleDeleteRelationsWriterVersion:relationsMaintenance.maintained?1:0});completed=true;return result;
   });
  }finally{phase='closed';if(!completed)await store.abort(lease).catch(()=>{});}
 }
 async function run(actor,work){
  const active=context.getStore();if(active){active.assertActive();if(actor.uid!==active.actor.uid&&actor.mode==='user')throw failure(403,'La sesión cambió');return work(active);}
  const op=operation(actor);
  // Un recibo inmutable y propio ya confirmado no necesita esperar una venta
  // independiente. La ausencia NO significa rechazo: conserva cola y fence.
  const receipt=await confirmed(actor,op);if(receipt)return receipt.result;
  const previous=tail;let release;tail=new Promise(resolve=>{release=resolve;});await previous;
  try{return await execute(actor,work,op);}finally{release();}
 }
 return {run,clientAccounts,clientHistory,saleFinancialDependencies,saleDeleteRelations,get saleDeleteActivity(){return saleDeleteActivity;},affects:path=>historyPath(path)||saleDeleteRelations&&require('./sale-delete-target-projections').affects(path)||affected(path)||saleDeleteActivity&&/^sisventas\/(agenda|ordenes|listas_materiales|remitos|equipos|tickets|ordenesTrabajo)(\/|$)/.test(path)||otDeleteOperational&&/^sisventas\/(ordenes_trabajo|reclamos|ventas|pagos|equipos|tickets|remitos)(\/|$)/.test(path)||dashboardActivity&&/^sisventas\/(ventas|pagos|ordenes_trabajo)(\/|$)/.test(path)||dashboardBudgets&&dashboardBudgets.affects(path)||clientHistory&&/^sisventas\/(ventas|pagos|presupuestos|ordenes_trabajo|reclamos|tickets|equipos)(\/|$)/.test(path)||clientAccounts&&/^sisventas\/(clientes|clientes_unificados|clientes_unificados_indice|presupuestos)(\/|$)/.test(path),current:()=>{const active=context.getStore();active?.assertActive();return active;}};
}
module.exports={createLaborGuard,canonical,digest,affected,parts,child,put,domains,config};
