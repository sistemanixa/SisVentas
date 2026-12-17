(function(root,factory){'use strict';const create=factory();if(typeof module==='object'&&module.exports)module.exports={create};else {root.SVOperationalWritesFactory=create;root.SVOperationalWrites=create(root);}})(typeof window==='object'?window:null,function(){
 'use strict';return function create(root,model){
  const M=model||root.SVOperationalReadModel;let sdk,installed=false;const unresolvedPurchases=new Map(),activePurchases=new Set(),activeStockCreates=new Set();
  const conflict=()=>Object.assign(Error('La compra o el stock cambió. Actualizá el detalle antes de reintentar.'),{code:'SV_OPERATIONAL_CONFLICT'});
  function phaseError(error,phase,outcome,cause){
   const value=error&&typeof error==='object'&&Object.isExtensible(error)?error:Object.assign(Error('No se pudo completar el guardado.'),{cause:error,code:error?.code});
   Object.assign(value,{svOperationalPhase:phase,svOperationalOutcome:outcome});if(cause&&cause!==value&&value.cause===undefined)value.cause=cause;
   const code=typeof value.code==='string'&&/^[A-Za-z0-9_/-]{1,80}$/.test(value.code)?value.code:'UNKNOWN';
   root.console?.warn?.('[Compras]',{phase,outcome,code});return value;
  }
  function capture(){const user=root.fbAuth?.currentUser,uid=root.currentUserUid,role=root.currentRole;return ()=>{if(!user||uid!==user.uid||root.fbAuth?.currentUser!==user||root.currentUserUid!==uid||root.currentRole!==role||root._impersonacionOriginal)throw Error('La sesión cambió. Volvé a abrir la operación.');};}
  function child(value,parts){for(const key of parts)value=value?.[key];return value??null;}
  function put(value,parts,next){if(!parts.length)return M.clone(next);const out=M.clone(value)||{};let target=out;for(const key of parts.slice(0,-1)){if(!M.key(key))throw Error('Ruta inválida.');target=target[key]||(target[key]={});}const key=parts.at(-1);if(!M.key(key))throw Error('Ruta inválida.');if(next===null)delete target[key];else target[key]=M.clone(next);return out;}
  function snapshot(reference,value){const saved=M.clone(value);return {ref:reference,key:reference.key||M.path(reference).split('/').at(-1),val:()=>M.clone(saved),exists:()=>saved!==null};}
  async function records(paths,transform,extra={},options={}){
   const check=capture();check();const operation=options.operationId||root.crypto.randomUUID();if(options.operationId!==undefined&&(!options.purchaseChange||typeof operation!=='string'||!/^[A-Za-z0-9_-]{8,160}$/.test(operation)))throw Error('Identificador de compra inválido.');paths=[...new Set(paths)];if(paths.some(path=>M.recordPath(path)!==path))throw Error('Seleccioná registros concretos para guardar.');
   const routingPaths=paths.concat(Object.keys(extra||{}));
   if(routingPaths.some(path=>path==='sisventas/ordenes_trabajo'||path.startsWith('sisventas/ordenes_trabajo/'))&&await root.SVLaborWrites?.prepareOT?.(routingPaths)){
    // The installed SDK was captured before LaborWrites. Use its one atomic
    // transport instead of that stale SDK; the server owns summary revisions.
    check();let before,next,cancelled=false,unchanged=false;
    const selected=[...new Set(routingPaths)].filter((path,_,all)=>!all.some(parent=>parent!==path&&path.startsWith(parent+'/')));
    const result=await root.SVLaborWrites.atomic({paths:selected,build:values=>{
     check();before=Object.fromEntries(paths.map(path=>[path,M.clone(values[path])]));next=transform(M.clone(before));cancelled=next===undefined;unchanged=false;
     if(cancelled)return undefined;
     if(!next||typeof next!=='object'||Array.isArray(next)||typeof next.then==='function'){if(next?.then)Promise.resolve(next).catch(()=>{});throw Error('La operación debe devolver los registros seleccionados.');}
     if(paths.some(path=>!Object.hasOwn(next,path))||Object.keys(next).some(path=>!paths.includes(path)))throw Error('Falta un registro seleccionado o se intentó guardar uno no seleccionado.');
     const patch={...extra};for(const path of paths){if(JSON.stringify(before[path])===JSON.stringify(next[path]))continue;M.plan(path,before[path],next[path],operation);patch[path]=M.clone(next[path]);}
     unchanged=!Object.keys(patch).length;return unchanged?undefined:patch;
    }});check();
    if(cancelled||unchanged)return {committed:!cancelled,values:before};
    const confirmed={};for(const path of paths)confirmed[path]=Object.hasOwn(result.value,path)?M.plan(path,before[path],next[path],result.operationId)[path]:before[path];
    return {committed:result.committed,values:confirmed};
   }
   for(let attempt=0;attempt<3;attempt++){
    let values;try{values=await Promise.all(paths.map(async path=>{const snap=await sdk.get(sdk.ref(root.fbDB,path));return [path,snap.val()];}));}catch(error){check();throw phaseError(error,'read','not-started');}check();
    const before=Object.fromEntries(values);if(options.purchaseChange?.kind==='joint-create'&&Object.values(before).some(row=>row&&(row.splitBase||row.splitManifest)))throw Error('Prepará los productos separados antes de reunirlos otra vez.');const next=transform(M.clone(before));if(next===undefined)return {committed:false,values:before};
    if(!next||typeof next!=='object'||Array.isArray(next)||typeof next.then==='function')throw Error('La operación debe devolver los registros seleccionados.');
    const patch={...extra},confirmed={};for(const path of paths){if(!Object.hasOwn(next,path))throw Error('Falta un registro en el guardado.');if(JSON.stringify(before[path])===JSON.stringify(next[path])){confirmed[path]=before[path];continue;}const delta=M.plan(path,before[path],next[path],operation);Object.assign(patch,delta);confirmed[path]=delta[path];}
    if(Object.keys(next).some(path=>!paths.includes(path)))throw Error('La operación intentó guardar un registro no seleccionado.');
    if(!Object.keys(patch).length)return {committed:true,values:before};
    if(options.purchaseChange?.kind==='list-edit'){
     const change=options.purchaseChange,path='sisventas/listas_materiales/'+change.jointKey;
     if(model||paths.length!==1||paths[0]!==path||!before[path]||!confirmed[path]||before[path].compraConfirmacion||before[path].splitBase||before[path].splitManifest||before[path].compraConjuntaId||before[path].desagrupada||before[path].aplicacionExteriorPendiente||before[path].cancelacionExteriorPendiente||before[path].cancelacionExteriorBloqueo||!['preparacion','borrador'].includes(before[path].estado))throw Error('Esta preparación no admite cambios directos.');
     const allowed=['nombreLista','simuladorParaguay','comprobantesCompra','actualizadoEn','actualizadoPor'],fields=[...new Set([...Object.keys(before[path]),...Object.keys(confirmed[path])])].filter(field=>![M.revision,M.operation].includes(field)&&JSON.stringify(before[path][field])!==JSON.stringify(confirmed[path][field]));
     if(fields.some(field=>!allowed.includes(field)))throw Error('El borrador no puede modificar ventas, productos, órdenes ni stock.');
     if(confirmed[path].nombreLista!==undefined&&(typeof confirmed[path].nombreLista!=='string'||confirmed[path].nombreLista.length>160))throw Error('Nombre de compra inválido.');
     if(fields.includes('simuladorParaguay')){const draft=confirmed[path].simuladorParaguay;if(!draft||typeof draft!=='object'||Array.isArray(draft)||draft.version!==6||typeof draft.complete!=='boolean'||!draft.parameters||typeof draft.parameters!=='object'||Array.isArray(draft.parameters)||!Object.keys(draft.parameters).length)throw Error('El borrador no tiene un formato válido.');}
     if(fields.includes('comprobantesCompra')){const documents=confirmed[path].comprobantesCompra;if(!documents||typeof documents!=='object'||Array.isArray(documents)||!Object.keys(documents).length)throw Error('Los comprobantes no tienen un formato válido.');}
     if(JSON.stringify(confirmed[path].simuladorParaguay?.exteriorAppliedAt??null)!==JSON.stringify(before[path].simuladorParaguay?.exteriorAppliedAt??null))throw Error('Aplicar costos requiere su operación de compra.');
     confirmed[path].purchaseProjectionOperationId=operation;
     delete patch[path];for(const field of fields.concat(M.revision,M.operation,'purchaseProjectionOperationId'))patch[path+'/'+field]=confirmed[path][field]??null;
     patch['sv_purchase_changes/'+operation]={schema:1,kind:'list-edit',operationId:operation,actorUid:root.currentUserUid,at:{'.sv':'timestamp'},jointKey:change.jointKey,records:{[change.jointKey]:{beforeRevision:before[path][M.revision]??0,afterRevision:confirmed[path][M.revision]}}};
     patch['sv_purchase_pending/'+operation]=true;patch.sv_purchase_head=operation;patch['sv_sale_delete_relations/config/ready']=false;
    }else if(options.purchaseChange?.kind==='stock-create'){
     const change=options.purchaseChange,path='sisventas/listas_materiales/'+change.jointKey,row=confirmed[path],fields=['numero','origen','cliente','estado','items','ordenesIds','fecha','ts','usuario',M.revision,M.operation];
     if(model||paths.length!==1||paths[0]!==path||change.jointKey!=='ST_'+operation||before[path]!==null||!row||Object.keys(row).some(k=>!fields.includes(k))||row.origen!=='stock_paraguay'||row.cliente!=='Stock general'||row.estado!=='preparacion'||!/^ST-[0-9]{8}$/.test(row.numero)||!/^\d{4}-\d{2}-\d{2}$/.test(row.fecha)||typeof row.usuario!=='string'||row.usuario.length>200||!Array.isArray(row.items)||row.items.length||!Array.isArray(row.ordenesIds)||row.ordenesIds.length||!Number.isSafeInteger(row.ts)||row.ts<=0)throw Error('La preparación inicial de stock no es válida.');
     row.purchaseOperationId=operation;row.purchaseProjectionOperationId=operation;
     patch[path]=M.clone(row);
     patch['sv_purchase_changes/'+operation]={schema:1,kind:'stock-create',operationId:operation,actorUid:root.currentUserUid,at:{'.sv':'timestamp'},jointKey:change.jointKey,records:{[change.jointKey]:{beforeRevision:0,afterRevision:1}}};
     patch['sv_purchase_pending/'+operation]=true;patch.sv_purchase_head=operation;patch['sv_sale_delete_relations/config/ready']=false;
    }else if(options.purchaseChange){
     const change=options.purchaseChange,joint='sisventas/listas_materiales/'+change.jointKey,sources=paths.filter(path=>path!==joint);
     if(model||change.kind!=='joint-create'||!M.key(change.jointKey)||!paths.includes(joint)||sources.length<2||sources.length>20||paths.some(path=>!path.startsWith('sisventas/listas_materiales/'))||before[joint]!==null||confirmed[joint]?.origen!=='conjunta')throw Error('La selección de la compra conjunta cambió. Volvé a abrirla.');
     const entries={};for(const path of paths){if(!Object.hasOwn(patch,path))throw Error('Falta confirmar una preparación de la compra conjunta.');entries[path.split('/').at(-1)]={beforeRevision:before[path]?.[M.revision]??0,afterRevision:confirmed[path][M.revision],...(path===joint?{}:{sourceIndex:String(sources.indexOf(path))})};}
     patch[joint].purchaseOperationId=operation;confirmed[joint].purchaseOperationId=operation;
     patch['sv_purchase_changes/'+operation]={schema:1,kind:'joint-create',operationId:operation,actorUid:root.currentUserUid,at:{'.sv':'timestamp'},jointKey:change.jointKey,records:entries};
     patch['sv_purchase_pending/'+operation]=true;
     patch.sv_purchase_head=operation;
     patch['sv_sale_delete_relations/config/ready']=false;
     for(const path of sources){
      const expected={...M.clone(before[path]),compraConjuntaId:change.jointKey};
      const actual=M.clone(confirmed[path]);delete actual[M.revision];delete actual[M.operation];delete expected[M.revision];delete expected[M.operation];
      if(JSON.stringify(actual)!==JSON.stringify(expected))throw Error('Reunir compras no puede modificar los productos de las preparaciones.');
      delete patch[path];for(const field of ['compraConjuntaId',M.revision,M.operation])patch[path+'/'+field]=confirmed[path][field];
     }
    }
    try{check();await sdk.update(sdk.ref(root.fbDB),patch);check();return {committed:true,values:confirmed,...(options.purchaseChange?{operationId:operation}:{})};}
    catch(error){check();let fresh;try{fresh=await Promise.all(paths.map(async path=>(await sdk.get(sdk.ref(root.fbDB,path))).val()));}catch(verification){check();throw Object.assign(phaseError(verification,'verification','unknown',error),options.purchaseChange?{svPurchaseOperationId:operation}:{});}check();
     const changed=paths.filter(path=>Object.keys(patch).some(key=>key===path||key.startsWith(path+'/')));
     if(changed.length&&changed.every(path=>{const value=fresh[paths.indexOf(path)];return patch[path]===null?value===null:value?.[M.operation]===operation;}))return {committed:true,values:Object.fromEntries(paths.map((path,i)=>[path,fresh[i]])),...(options.purchaseChange?{operationId:operation}:{})};
     if(attempt===2||!/permission.?denied/i.test(String(error.code||''))||!fresh.some((v,i)=>(v?.[M.revision]??0)!==(before[paths[i]]?.[M.revision]??0)))throw Object.assign(phaseError(error,'write',/permission.?denied/i.test(String(error.code||''))?'rejected':'unknown'),options.purchaseChange?{svPurchaseOperationId:operation}:{});
    }
   }throw conflict();
  }
  async function transaction(reference,fn,options={}){
   const path=M.path(reference),record=M.recordPath(path);if(!record)throw Error('La operación requiere registros concretos.');const relative=path.slice(record.length).split('/').filter(Boolean);
   const result=await records([record],values=>{const next=fn(M.clone(child(values[record],relative)));if(next===undefined)return undefined;if(next&&typeof next.then==='function')throw Error('La operación debe ser síncrona.');values[record]=put(values[record],relative,next);return values;},{},options);
   const value=child(result.values[record],relative);return {committed:result.committed,value,snapshot:snapshot(reference,value),...(result.operationId?{operationId:result.operationId}:{})};
  }
  function waitPurchaseProjection(operationId,{timeoutMs=30000}={}){
   if(!/^[A-Za-z0-9_-]{8,160}$/.test(operationId)||!Number.isFinite(timeoutMs)||timeoutMs<=0||timeoutMs>120000)return Promise.reject(Error('Operación de compra inválida.'));
   const check=capture();check();return new Promise((resolve,reject)=>{
    let done=false,stop=null,timer=null;const events=['sisventas:session-ended','sisventas:session-changed','sisventas:role-changed'];
    const finish=error=>{if(done)return;done=true;clearTimeout(timer);for(const event of events)root.document?.removeEventListener(event,retire);try{stop?.();}catch{}if(error){error.svPurchaseOperationId=operationId;error.svOperationalOutcome='committed-projection-pending';reject(error);}else resolve();};
    const retire=()=>finish(Object.assign(Error('La sesión cambió. La compra conserva su actualización pendiente.'),{code:'SV_PURCHASE_SESSION_CHANGED'}));
    for(const event of events)root.document?.addEventListener(event,retire);
    timer=setTimeout(()=>finish(Object.assign(Error('La compra se guardó y sus vínculos siguen pendientes. Volvé a comprobar esta misma operación.'),{code:'SV_PURCHASE_PROJECTION_PENDING'})),timeoutMs);
    try{if(typeof root.fbOnValue!=='function')throw Error('No se pudo comprobar la actualización de la compra.');stop=root.fbOnValue(sdk.ref(root.fbDB,'sv_purchase_pending/'+operationId),snap=>{if(done)return;try{check();const value=snap.val();if(value===null)finish();else if(value!==true)throw Error('No se pudo verificar el estado de la compra.');}catch(error){finish(error);}},()=>finish(Object.assign(Error('No se pudo comprobar la actualización de la compra. Conservá el intento actual.'),{code:'SV_PURCHASE_PROJECTION_UNAVAILABLE'})));if(done)stop?.();}catch(error){finish(error);}
   });
  }
  async function purchaseTransaction(reference,fn,options={}){
   const path=M.path(reference),parts=path.split('/');if(parts.length!==3||parts[0]!=='sisventas'||parts[1]!=='listas_materiales'||!M.key(parts[2]))throw Error('Seleccioná una preparación concreta.');
   const check=capture();check();if(activePurchases.has(path))throw Object.assign(Error('Esta preparación ya tiene un guardado en curso.'),{code:'SV_PURCHASE_BUSY'});activePurchases.add(path);
   try{
   const recover=unresolvedPurchases.get(path);if(recover){const intent=(await sdk.get(sdk.ref(root.fbDB,'sv_purchase_changes/'+recover))).val();check();if(intent===null){unresolvedPurchases.delete(path);throw Object.assign(Error('La actualización anterior no se guardó. Revisá la preparación antes de volver a guardar.'),{code:'SV_PURCHASE_NOT_COMMITTED',svPurchaseOperationId:recover});}if(intent.operationId!==recover||intent.jointKey!==parts[2]||intent.actorUid!==root.currentUserUid||intent.kind!=='list-edit')throw Error('No se pudo verificar el intento anterior.');await waitPurchaseProjection(recover,options);check();unresolvedPurchases.delete(path);throw Object.assign(Error('La actualización anterior ya terminó. Revisá la preparación antes de guardar otro cambio.'),{code:'SV_PURCHASE_RECOVERED',svPurchaseOperationId:recover});}
   const before=(await sdk.get(reference)).val(),previous=before?.purchaseProjectionOperationId||before?.purchaseOperationId;
   check();if(previous)await waitPurchaseProjection(previous,options);check();
   const result=await transaction(reference,fn,{purchaseChange:{kind:'list-edit',jointKey:parts[2]}});
   if(result.operationId){unresolvedPurchases.set(path,result.operationId);await waitPurchaseProjection(result.operationId,options);unresolvedPurchases.delete(path);}
   check();return result;
   }catch(error){if(error?.svPurchaseOperationId&&['unknown','committed-projection-pending'].includes(error.svOperationalOutcome))unresolvedPurchases.set(path,error.svPurchaseOperationId);throw error;}finally{activePurchases.delete(path);}
  }
  async function purchaseCreateStock({fecha,usuario}={},options={}){
   const check=capture();check();const uid=root.currentUserUid,storageKey='sisventas:purchase-stock-create:v1:'+uid;
   if(root.currentRole!=='admin')throw Error('No tenés permiso para crear compras.');
   if(!/^\d{4}-\d{2}-\d{2}$/.test(fecha||'')||typeof usuario!=='string'||usuario.length>200)throw Error('Revisá los datos de la preparación.');
   if(activeStockCreates.has(uid))throw Object.assign(Error('Ya se está creando una preparación.'),{code:'SV_PURCHASE_BUSY'});
   activeStockCreates.add(uid);let attempt;
   try{
    let storage,stored;try{storage=root.sessionStorage;if(!storage?.getItem||!storage.setItem||!storage.removeItem)throw Error();stored=storage.getItem(storageKey);attempt=stored!==null?JSON.parse(stored):null;if(stored!==null&&(!attempt||typeof attempt!=='object'||Array.isArray(attempt)))throw Error();}catch{throw Error('No se pudo conservar el intento de compra. No se inició otra preparación.');}
    if(attempt){if(Object.keys(attempt).sort().join(',')!=='fecha,id,key,numero,uid'||attempt.uid!==uid||typeof attempt.id!=='string'||!/^[A-Za-z0-9_-]{8,120}$/.test(attempt.id)||attempt.key!=='ST_'+attempt.id||!/^ST-[0-9]{8}$/.test(attempt.numero)||!/^\d{4}-\d{2}-\d{2}$/.test(attempt.fecha))throw Error('El intento anterior requiere revisión antes de crear otra compra.');}
    else{const id=root.crypto.randomUUID();if(typeof id!=='string'||!/^[A-Za-z0-9_-]{8,120}$/.test(id))throw Error('No se pudo identificar la preparación.');attempt={uid,id,key:'ST_'+id,numero:'ST-'+Date.now().toString().slice(-8),fecha};try{const value=JSON.stringify(attempt);storage.setItem(storageKey,value);if(storage.getItem(storageKey)!==value)throw Error();}catch{throw Error('No se pudo conservar el intento de compra. No se inició otra preparación.');}}
    const path='sisventas/listas_materiales/'+attempt.key,reference=sdk.ref(root.fbDB,path),draft={numero:attempt.numero,origen:'stock_paraguay',cliente:'Stock general',estado:'preparacion',items:[],ordenesIds:[],fecha:attempt.fecha,ts:Date.now(),usuario};
    const result=await records([path],values=>{if(values[path]!==null)return undefined;values[path]=draft;return values;},{},{operationId:attempt.id,purchaseChange:{kind:'stock-create',jointKey:attempt.key}});check();
    if(!result.committed&&result.values[path]?.purchaseOperationId!==attempt.id)throw Error('La clave de preparación ya tiene otro registro. Revisá el intento anterior.');
    const intent=(await sdk.get(sdk.ref(root.fbDB,'sv_purchase_changes/'+attempt.id))).val();check();
    if(!intent||intent.kind!=='stock-create'||intent.operationId!==attempt.id||intent.actorUid!==uid||intent.jointKey!==attempt.key)throw Error('No se pudo verificar la creación anterior. Conservá este intento.');
    await waitPurchaseProjection(attempt.id,options);check();const value=(await sdk.get(reference)).val();check();
    if(!value||value.purchaseOperationId!==attempt.id||value.origen!=='stock_paraguay')throw Error('No se pudo abrir la preparación confirmada. Revisá la lista de compras.');
    storage.removeItem(storageKey);return {key:attempt.key,value,snapshot:snapshot(reference,value),operationId:attempt.id};
   }catch(error){if(attempt&&error?.svOperationalOutcome==='rejected')try{root.sessionStorage.removeItem(storageKey);}catch{}throw error;}finally{activeStockCreates.delete(uid);}
  }
  function isCollection(path){return M.domains.some(domain=>path==='sisventas/'+domain);}
  function set(reference,value){const path=M.path(reference);if(isCollection(path))throw Error('No se reemplaza un historial completo.');return M.recordPath(path)?transaction(reference,()=>value).then(()=>{}):sdk.set(reference,value);}
  function update(reference,value){
   const base=M.path(reference),flat=Object.fromEntries(Object.entries(value).map(([key,v])=>[[base,key].filter(Boolean).join('/'),v])),operational=Object.keys(flat).filter(path=>M.recordPath(path)||isCollection(path));
   if(!operational.length)return sdk.update(reference,value);
   if(!model&&operational.length!==Object.keys(flat).length)throw Error('Este guardado combinado necesita su circuito protegido.');
   const extra=Object.fromEntries(Object.entries(flat).filter(([path])=>!operational.includes(path)));
   if(operational.some(isCollection))throw Error('No se reemplaza un historial completo.');
   const paths=[...new Set(operational.map(M.recordPath))];return records(paths,records=>{for(const [path,value]of Object.entries(flat)){const record=M.recordPath(path);if(!record)continue;if(path!==record&&records[record]===null)throw Error('El registro ya no existe. Volvé a abrir la lista.');records[record]=put(records[record],path.slice(record.length).split('/').filter(Boolean),value);}return records;},extra).then(()=>{});
  }
  function push(reference,value){if(arguments.length<2)return sdk.push(reference);const base=M.path(reference);if(!isCollection(base))return sdk.push(reference,value);const child=sdk.push(reference),plain=sdk.ref(root.fbDB,base+'/'+child.key),pending=set(plain,value).then(()=>plain);child.then=pending.then.bind(pending);child.catch=pending.catch.bind(pending);child.finally=pending.finally.bind(pending);return child;}
  async function multi(domain,ids,fn,options={}){if(!M.domains.includes(domain)||new Set(ids).size!==ids.length||ids.some(id=>!M.key(id)))throw Error('Selección inválida.');const paths=ids.map(id=>'sisventas/'+domain+'/'+id),result=await records(paths,records=>{const map=Object.fromEntries(ids.map((id,i)=>[id,records[paths[i]]]));const next=fn(map);if(next===undefined)return undefined;if(!next||typeof next!=='object'||Array.isArray(next)||ids.some(id=>!Object.hasOwn(next,id)||next[id]===undefined))throw Error('Falta un registro seleccionado; no se guardaron cambios.');return Object.fromEntries(ids.map((id,i)=>[paths[i],next[id]]));},{},options);const value=Object.fromEntries(ids.map((id,i)=>[id,result.values[paths[i]]]));return {committed:result.committed,snapshot:{val:()=>M.clone(value)}};}
  function install(options){if(installed)return;sdk=options.sdk;Object.assign(root,{fbSet:set,fbUpdate:update,fbPush:push,fbRemove:reference=>set(reference,null),fbRunTransaction:(reference,fn,options)=>{const path=M.path(reference);return M.recordPath(path)||isCollection(path)?transaction(reference,fn):sdk.runTransaction(reference,fn,options);}});installed=true;}
  // Solo saldos existentes. Las reglas verifican ambas revisiones en el mismo update.
  function recount(id,intent){return recountTracked(id,intent,()=>{});}
  async function recountTracked(id,intent,beforeSend){
   const check=capture(),db=root.fbDB,command=M.clone(intent);
   const session=root.SVV4Session.bind(root),actor=session.capture();
   function current(){
    check();
    if(db!==root.fbDB||!session.current(actor)||actor.role!=='admin'||actor.viewing||
       command.uid!==actor.uid||!root.permisoModulo('ordenes')||!root.permisoModulo('productos'))throw Error('No tenés permiso para hacer el recuento.');
   }
   current();
   const initial=command.expectedRevision===null;
   if(!M.key(id)||!/^[-a-zA-Z0-9_]{1,100}$/.test(command.id)||command.expectedRevision===undefined||
      (initial&&(command.expectedGeneral!==0||command.expectedReadRevision!==null||command.expectedReadOperation!==null)))throw conflict();
   const domain='inventario_operativo',source='sisventas/'+domain+'/'+id,mirror=M.index+'/'+domain+'/'+id;
   const read=async()=>{
    current();
    const [row,summary]=await Promise.all([source,mirror].map(async p=>(await sdk.get(sdk.ref(db,p))).val()));
    current();
    if(initial&&row===null&&summary===null)return null;
    if(!row||!summary||!Number.isSafeInteger(row[M.revision])||row[M.revision]<0||
       row[M.revision]>=Number.MAX_SAFE_INTEGER||['general','stockFlowRevision',M.revision,M.operation].some(k=>row[k]!==summary[k]))throw conflict();
    return row;
   };
   const result=row=>({committed:true,value:{...M.summary(domain,row),_svSummary:true}});
   const before=await read();
   if(initial&&before===null){
    const product=(await sdk.get(sdk.ref(db,'sisventas/productos/'+id))).val();
    current();
    if(!product||product.service===true||product.esManoDeObra===true||root.esProductoManoDeObra?.(product)||
       /SERVICIO|MANO DE OBRA/i.test([product.tipo,product.categoria].join(' '))||
       typeof product.unidad!=='string'||!product.unidad.trim())throw conflict();
    command.unitCount=/^(unidad|unidades|u|un|ud|uds)$/i.test(product.unidad.trim());
   }
   const planned=root.SVInventoryCountModel.plan(before,command);
   const path='ajustesConteo',event=planned[path][command.id];
   if(Object.hasOwn(before?.[path]||{},command.id)){
    if(event.fecha!==command.ts||event.cantidadAnterior!==command.expectedGeneral||event.tipo!=='conteo_oficina')throw conflict();
    return result(before);
   }
   if(!initial&&(before[M.revision]!==command.expectedReadRevision||before[M.operation]!==command.expectedReadOperation))throw conflict();
   const fields={general:planned.general,stockFlowRevision:planned.stockFlowRevision,
    [M.revision]:initial?1:before[M.revision]+1,[M.operation]:command.id};
   const patch={[source+'/actualizadoEn']:command.ts,[source+'/'+path+'/'+command.id]:event};
   for(const p of [source,mirror])for(const [k,value] of Object.entries(fields))patch[p+'/'+k]=value;
   current();
   beforeSend();
   current();
   try{await sdk.update(sdk.ref(db),patch);}
   catch(error){
    const fresh=await read();
    if(root.SVGuardedWrites.equal(fresh?.[path]?.[command.id],event))return result(fresh);
    if(fresh?.[M.revision]!==before?.[M.revision]||fresh?.stockFlowRevision!==before?.stockFlowRevision)throw conflict();
    throw error;
   }
   current();
   return result({...before,...fields});
  }
  return Object.freeze({install,recount,recountTracked,transaction,purchaseTransaction,purchaseCreateStock,waitPurchaseProjection,multi,records,intersects:reference=>!!M.recordPath(reference)});
 };
});
