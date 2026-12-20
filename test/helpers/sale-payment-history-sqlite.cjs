'use strict';
// Sólo laboratorio sintético. El identificador adicional distingue incluso
// archivos SQLite creados por el mismo bootstrap de ensayo.
const {DatabaseSync}=require('node:sqlite');
const {randomUUID}=require('node:crypto');
const {isDeepStrictEqual:same}=require('node:util');
const {open:bootstrap,base}=require('./oc-integral-sqlite.cjs');
const {createBackend,apply}=require('./labor-ui-flow.cjs');
const Store=require('../../cotizador/purchase-receipt-sqlite-v4');
const {createLaborGuard,digest}=require('../../cotizador/labor-guard');
const {createLaborWriteGateway}=require('../../cotizador/labor-write-gateway');
const {createPaymentCommands}=require('../../cotizador/payment-commands');
const I=require('../../cotizador/payment-membership-index');
const H=require('../../cotizador/sale-payment-history-projection');
const {check,key,paymentCommand}=require('../../cotizador/sale-payment-history-invalidation');
const Rebuild=require('../../cotizador/sale-payment-history-rebuild-local');
const own='localPaymentLab',lock='sv_labor_guard',receiptPath=id=>'sv_labor_receipts/'+id;
const Scope=require('./sale-payment-history-scope.cjs');
function initialize(file,linked){return seed(file,linked,false);}
function initializeScoped(file,linked){return seed(file,linked,true);}
function seed(file,linked,scoped){
 const ventas={s:{id:'V-001',total:200,totalPagado:20,responsableUid:'u',creadorOriginalUid:'u'},
  other:{id:'V-002',total:100,totalPagado:0,responsableUid:'v',creadorOriginalUid:'v'}};
 const pagos={initial:{ventaFbKey:'s',monto:20}},databaseId=randomUUID();
 const {state}=createBackend({ventas,pagos},{secondCommercialActor:true});
 state.sv_permisos={admin:{indiceVersion:2,indiceRevision:1,indiceModulos:{cobranzas:true,detalle:true,venta:true},
  acciones:{cobranzas:{registrar:true,anular:true}}}};
 const tree=linked?structuredClone(linked):state;
 if(linked){
  check(!tree.sv_labor_config&&!tree.sv_chat_roles?.u&&!tree.sv_chat_roles?.v&&!tree.sv_permisos?.admin);
  tree.sv_labor_config=state.sv_labor_config;
  Object.assign(tree.sv_chat_roles,state.sv_chat_roles);
  Object.assign(tree.sv_permisos,state.sv_permisos);
 }else apply(tree,I.buildIndex(pagos,{generation:randomUUID(),ready:true}).patch);
 check(!tree.sv_sale_payment_history&&!tree[own]);
 apply(tree,H.prepare({sales:tree.sisventas.ventas,payments:tree.sisventas.pagos,index:tree.sv_labor_indexes.paymentRefs_v1}));
 tree[own]={databaseId,revision:1,linked:Boolean(linked)};
 if(scoped){
  Scope.initialize(tree);
  // Los observadores quedan instalados antes de persistir el corte inicial.
  bootstrap(file,{}).close();
  Scope.seal(file);
  const db=Store.open(file,base);
  try{db.atomic(tx=>{
   for(const [k,v] of Object.entries(tree))tx.write(k,v);
   tx.write(Scope.touched,false);
  });}finally{db.close();}
 }else bootstrap(file,tree).close();
 return databaseId;
}
function connect(file,current,hooks={}){
 return localConnection(file,current,hooks,false);
}
// Sólo el bootstrap sintético de este archivo crea localPaymentLab.databaseId.
// Ningún parámetro del comando o de la pantalla selecciona esta vía.
async function openRecovering(file,current,hooks={}){
 return recoverLocal(file,current,hooks,false);
}
async function openScoped(file,current,hooks={}){
 return recoverLocal(file,current,hooks,true);
}
async function recoverLocal(file,current,hooks,scoped){
 const client=localConnection(file,current,hooks,true,scoped);
 try{
  const opening=await client.resume();
  return Object.freeze({...client,opening:Object.freeze(opening)});
 }catch(error){client.close();throw error;}
}
function localConnection(file,current,hooks,recover,scoped=false){
 const session=structuredClone(current());
 const {uid,databaseId,sessionId,permissionRevision}=session;
 key(uid);check(databaseId&&sessionId&&Number.isSafeInteger(permissionRevision));
 const actor={uid,claims:{uid,name:'Operador ficticio'}};
 const writer=Store.open(file,base);
 // Una conexión observadora estable ve también a los escritores de otros
 // módulos, que no incrementan la revisión privada de Cobros. No comparar
 // valores de data_version de conexiones distintas ni tras reiniciar.
 const observer=new DatabaseSync(file,{readOnly:true});
 const version=observer.prepare('PRAGMA data_version');
 const generation=()=>version.get().data_version;
 const epochs=new WeakMap();
 let leaseEpoch;
 const counters={commands:0,business:0,published:0};
 function view(read){
  const v=writer.snapshot();
  try{return read(v);}finally{v.close();}
 }
 function authorize(tx,who,action){
  check(same(current(),session)&&who.uid===uid&&who.claims?.uid===uid&&tx.read(own+'/databaseId')===databaseId);
  const profile=tx.read('sv_chat_roles/'+uid),cfg=tx.read('sv_permisos/admin');
  // Perfil deliberadamente limitado a los administradores del ensayo.
  check(profile?.activo===true&&profile.rol==='admin'&&cfg?.indiceVersion===2&&cfg.indiceRevision===permissionRevision&&
   cfg.indiceModulos?.cobranzas===true&&cfg.indiceModulos.detalle===true&&
   !Object.values(cfg.bloqueados||{}).some(m=>m==='cobranzas'||m==='detalle')&&
   (!action||cfg.acciones?.cobranzas?.[action]===true));
  return cfg;
 }
 function revision(tx){
  const n=tx.read(own+'/revision');check(Number.isSafeInteger(n)&&n>0&&n<Number.MAX_SAFE_INTEGER);return n;
 }
 const read=p=>view(v=>{authorize(v,actor);return v.read(p);});
 const store={
  async exists(p){return read(p)!==null;},
  async read(p){return read(p);},
  async readAsUser(p,who){return view(v=>{authorize(v,who);return v.read(p);});},
  async acquire(lease){
   writer.atomic(tx=>{
    authorize(tx,actor);
    check(lease.actorUid===uid&&lease.mode==='user'&&lease.expiresAt>Date.now());
    if(tx.read(receiptPath(lease.opId)))throw Object.assign(Error('Ya confirmado'),{statusCode:403});
    const busy=tx.read(lock);
    check(busy===null||Number.isSafeInteger(busy.expiresAt)&&busy.expiresAt<=Date.now());
    tx.write(lock,{...lease,revision:revision(tx)});
   });
   // Se fija antes de la primera lectura de negocio cubierta por la guarda.
   leaseEpoch=generation();
  },
  async abort(lease){
   writer.atomic(tx=>{if(tx.read(lock)?.fence===lease.fence)tx.write(lock,null);});
  },
  async commit(patch,lease,who){
   await hooks.beforeBusiness?.();
   writer.atomic(tx=>{
    const kind=who.input.kind,cfg=authorize(tx,who,kind),n=revision(tx),operationId=lease.opId;
    check(leaseEpoch===generation()&&paymentCommand(who)&&who.role==='admin'&&who.permissionDigest===digest(cfg)&&
     who.permissionRevision===permissionRevision&&who.operation==='payment-'+kind&&
     same(tx.read(lock),{...lease,revision:n})&&lease.expiresAt>Date.now());
    const receipt=patch[receiptPath(operationId)],coverage=I.validateCoverage(patch[I.COVERAGE_PATH]);
    check(patch[lock]===null&&!tx.read(receiptPath(operationId))&&receipt?.digest===lease.digest&&
     receipt.actorUid===uid&&receipt.fence===lease.fence&&receipt.result?.committed===true);
    if(scoped)Scope.validate(tx,patch,receipt,kind);
    for(const [p,v] of Object.entries(patch))tx.write(p,v);
    if(scoped)tx.write(Scope.touched,false);
    // Sólo correlación. El recibo y el pago siguen teniendo una sola fuente.
    tx.insert({operationId,kind,uid,databaseId,requestDigest:lease.digest,receiptDigest:digest(receipt),
     generation:coverage.generation,sequence:coverage.sequence});
    tx.write(own+'/last/'+uid,operationId);
    tx.write(own+'/revision',n+1);
    hooks.insideBusiness?.();
   });
   counters.business++;
   try{hooks.afterBusiness?.();}catch(e){throw Object.assign(e,{code:'SV_LABOR_COMMIT_UNCONFIRMED'});}
  }
 };
 function proof(tx,who,id,index=I.validateCoverage(tx.read(I.COVERAGE_PATH))){
  const ack=tx.one(id);
  check(ack&&['registrar','anular'].includes(ack.kind)&&ack.uid===uid&&ack.databaseId===databaseId&&ack.operationId===id&&
   ack.generation===index.generation&&Number.isSafeInteger(ack.sequence)&&ack.sequence>0&&ack.sequence<=index.sequence);
  authorize(tx,who,ack.kind);
  return ack;
 }
 // Un comprobante previo sigue acreditando su propio cobro. No alcanza para
 // publicar la generación de otro operador o una operación más reciente.
 function exact(tx,ack){
  const receipt=tx.read(receiptPath(ack.operationId));
  check(receipt?.result?.committed===true&&receipt.result.ok===true&&receipt.actorUid===uid&&
   receipt.digest===ack.requestDigest&&digest(receipt)===ack.receiptDigest);
  return receipt;
 }
 function meta(tx,who,t){
  const indexCoverage=I.validateCoverage(tx.read(I.COVERAGE_PATH));
  const id=t.operationId,ack=proof(tx,who,id,indexCoverage);
  check(ack.kind===t.kind&&ack.requestDigest===t.requestDigest);
  if(recover)check(tx.read(own+'/last/'+uid)===id&&indexCoverage.sequence===ack.sequence);
  return {databaseId,sessionId,permissionRevision,authorized:true,actorUid:uid,exclusive:true,
   guard:tx.read(lock),complete:true,revision:revision(tx),receipt:recover?exact(tx,ack):tx.read(receiptPath(id)),
   indexCoverage,historyCoverage:tx.read(H.ROOT+'/coverage')};
 }
 const source={
  kind:scoped?'exclusive-synthetic-sqlite-v1':'exclusive-local-v1',
  pendingTicket(who){
   return view(tx=>{
    authorize(tx,who);
    const id=tx.read(own+'/last/'+uid);
    return id===null?null:proof(tx,who,id);
   });
  },
  readExclusive(who,t){
   epochs.set(t,generation());
   return view(tx=>{
    const state=meta(tx,who,t);
    let reads=0,bytes=0;
    const input=!hooks.measure?tx:{read(p){
     const value=tx.read(p);reads++;bytes+=Buffer.byteLength(JSON.stringify(value));return value;
    }};
    const image=scoped?Scope.read(input,state):{...state,index:input.read(I.INDEX_ROOT),sales:input.read('sisventas/ventas'),
     payments:input.read('sisventas/pagos'),previous:input.read(H.ROOT)};
    if(hooks.measure)hooks.measure({sales:Object.keys(image.sales).length,payments:Object.keys(image.payments).length,
     reads,bytes,imageBytes:Buffer.byteLength(JSON.stringify(image))});
    return image;
   });
  },
  async commitExclusive(who,t,decide){
   await hooks.beforePublish?.();
   const result=writer.atomic(tx=>{
    // BEGIN IMMEDIATE ya excluye cualquier cambio posterior al cotejo.
    check(epochs.get(t)===generation());
    epochs.delete(t);
    const state=meta(tx,who,t),patch=decide(state);
    if(scoped)Scope.inspect(tx);
    if(!patch)return {committed:false,revision:state.revision};
    if(hooks.measure)hooks.measure({paths:Object.keys(patch).length,patchBytes:Buffer.byteLength(JSON.stringify(patch))});
    for(const [p,v] of Object.entries(patch)){
     check(p.startsWith(H.ROOT+'/'));
     tx.write(p,v);
     hooks.insidePublish?.();
    }
    if(scoped)tx.write(Scope.touched,false);
    tx.write(own+'/revision',state.revision+1);
    return {committed:true,revision:state.revision+1};
   });
   if(result.committed){counters.published++;hooks.afterPublish?.();}
   return result;
  }
 };
 const db={ref:path=>({get:async()=>({val:()=>read(path)})})};
 try{
  const enrolled=view(tx=>tx.read(Scope.touched)!==null);
  check(enrolled===scoped);
  if(scoped)Scope.triggers(observer);
 }catch(error){observer.close();writer.close();throw error;}
 const linked=view(tx=>tx.read(own+'/linked'))===true;
 const guard=createLaborGuard({store,salePaymentHistory:true,salePaymentHistorySequence:true,operationalSummaries:linked,
  commercialPages:linked,clientAccounts:linked,clientHistory:linked,saleFinancialDependencies:linked,saleDeleteRelations:linked});
 const gateway=createLaborWriteGateway({db,guard,store,enabled:true,auth:{async verifyIdToken(){throw Error('Sin red');}}});
 const commands=createPaymentCommands({authorize:gateway.authorize,db,guard,store,enabled:true});
 const api=Rebuild.create({source,commands:{execute(...args){counters.commands++;return commands.execute(...args);}}});
 function readable(tx,k,index,h){
  if(h?.ready!==true||h.schema!==1||!Number.isSafeInteger(h.revision)||h.revision<=0||
   !['generation','matcherHash','sequence'].every(a=>index[a]===h[a]))return false;
  const sale=tx.read('sisventas/ventas/'+k);
  if(sale?.id==null)return false;
  for(const group of ['current','records']){
   const row=tx.read(H.ROOT+'/'+group+'/'+k);
   if(row?.complete!==true||row.generation!==h.generation||row.revision!==h.revision||
    row.saleId!==sale.id||(row.conversionId??null)!==(sale.conversionId??null))return false;
  }
  return true;
 }
 function readPoint(p){
  return view(tx=>{
   authorize(tx,actor);
   const salePath='sisventas/ventas/',k=key(p.split('/').at(-1));
   if(p===salePath+k)return tx.read(p);
   check(p===H.ROOT+'/current/'+k||p===H.ROOT+'/records/'+k);
   if(scoped)Scope.inspect(tx);
   check(readable(tx,k,I.validateCoverage(tx.read(I.COVERAGE_PATH)),tx.read(H.ROOT+'/coverage')));
   return tx.read(p);
  });
 }
 // La vía automática sólo mira metadatos al abrir una base vigente.
 // Una sola foto completa al detectar una secuencia atrasada. Sin sondeo.
 async function repair(expected){
  const pending=view(tx=>{
   authorize(tx,actor);
   const index=I.validateCoverage(tx.read(I.COVERAGE_PATH)),h=tx.read(H.ROOT+'/coverage');
   check(h?.ready===true&&h.schema===1&&h.generation===index.generation&&h.matcherHash===index.matcherHash&&
    Number.isSafeInteger(h.revision)&&h.revision>0&&Number.isSafeInteger(h.sequence)&&h.sequence>=0&&h.sequence<=index.sequence);
   if(scoped)Scope.inspect(tx);
   if(index.sequence===h.sequence)return null;
   const id=tx.read(own+'/last/'+uid);
   if(id===null||(expected&&expected!==id))return false;
   const ack=proof(tx,actor,key(id),index);
   if(ack.sequence!==index.sequence)return false;
   exact(tx,ack);
   return id;
  });
  if(pending===null)return {status:'none'};
  if(!pending)return {historyStatus:'pending'};
  const result=await api.resume(actor);
  view(tx=>authorize(tx,actor));
  check(result.operationId===pending);
  return result;
 }
 async function checkRecovering(input){
  const body=structuredClone(input);
  check(typeof body?.id==='string'&&typeof body.digest==='string');
  const verify=(tx,index)=>{
   const ack=proof(tx,actor,key(body.id),index);
   check(ack.requestDigest===body.digest);
   return exact(tx,ack);
  };
  view(tx=>{authorize(tx,actor);verify(tx);});
  const result=await gateway.resolve(actor,body);
  if(result.status!=='confirmed')return result;
  try{await repair(body.id);}
  catch{/* La confirmación no depende de que la publicación termine. */}
  // Una venta puede haber sido retirada individualmente sin mover la secuencia.
  // Sólo informar disponibilidad si todas las imputaciones siguen legibles.
  const ready=view(tx=>{
   authorize(tx,actor);
   const index=I.validateCoverage(tx.read(I.COVERAGE_PATH));
   const {links}=verify(tx,index).result,h=tx.read(H.ROOT+'/coverage');
   return (!scoped||tx.read(Scope.touched)===false)&&Array.isArray(links)&&links.length>0&&
    links.every(l=>readable(tx,key(l.ventaKey),index,h));
  });
  return {...result,historyStatus:ready?'ready':'pending'};
 }
 return {execute:body=>api.execute(actor,body),resolve:body=>api.resolve(actor,body),resume:recover?()=>repair():()=>api.resume(actor),
  // Consulta del navegador sólo para un comando ya registrado en este laboratorio.
  checkReceipt(body){
   if(recover)return checkRecovering(body);
   const receipt=read(receiptPath(key(body.id)));
   check(receipt?.actorUid===uid&&receipt.digest===body.digest&&receipt.result?.committed===true);
   return gateway.resolve(actor,body);
  },
  paymentCapability:()=>commands.capability(),
  readPoint,counters,close(){observer.close();writer.close();}};
}
module.exports={initialize,connect,openRecovering,initializeScoped,openScoped};
