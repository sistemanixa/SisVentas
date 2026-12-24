(function(root,factory){
 'use strict';
 const create=factory();
 if(typeof module==='object'&&module.exports)module.exports={create};
 if(root&&!root.SVLaborWrites)root.SVLaborWrites=create(root);
})(typeof window==='object'?window:null,function(){
 'use strict';
 const watched=['empleados','hsextra_solicitudes','gastos','ctaemp','haberes','aguinaldos','gastos_periodicos_emp','pagos_realizados','auditoria_pagos','comisiones_generacion','gastos_adjuntos','ventas','pagos','reclamos','equipos','tickets','agenda','remitos','ordenesTrabajo','ordenes','listas_materiales'].map(key=>'sisventas/'+key).concat(['cargos','maxComisionPct','comisiones','comisionesEmpleados'].map(key=>'sisventas/config/'+key));
 const fail=(code,message)=>Object.assign(Error(message),{code});
 function canonical(value){
  if(value==null)return 'null';
  if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
  if(typeof value==='object')return '{'+Object.keys(value).filter(key=>value[key]!==undefined).sort().map(key=>JSON.stringify(key)+':'+canonical(value[key])).join(',')+'}';
  return JSON.stringify(value);
 }
 function pathOf(ref){
  let path=String(ref?.toString?ref.toString():ref??'');
  if(/^https?:\/\//.test(path))path=decodeURIComponent(new URL(path).pathname);
  path=path.replace(/^\/+|\/+$/g,'');
  if(path&&path.split('/').some(key=>!key||/[.#$\[\]\x00-\x1f\x7f]/.test(key)))throw fail('SV_LABOR_PATH','Ruta de escritura inválida.');
  return path;
 }
 const serviceOnly=path=>/^(?:sv_labor_|sv_commission_|sv_client_accounts(?:_|$)|sv_sale_delete_relations$)/.test(path.split('/')[0]||'');
 const identityRoots=['clientes','clientes_unificados','clientes_unificados_indice','presupuestos'].map(key=>'sisventas/'+key);
 const otRoot='sisventas/ordenes_trabajo';
 const otIntersects=path=>path===otRoot||path.startsWith(otRoot+'/')||!path||otRoot.startsWith(path+'/');
 const identityIntersects=path=>identityRoots.some(base=>path===base||path.startsWith(base+'/')||!path||base.startsWith(path+'/'));
 const identityWatched=root=>root.SVClientAccountHost?.coordinated?.()===true?identityRoots.concat(otRoot):[];
 const baseIntersects=path=>serviceOnly(path)||watched.some(base=>path===base||path.startsWith(base+'/')||!path||base.startsWith(path+'/'));
 const baseAncestor=path=>watched.some(base=>base.startsWith(path+'/'))||!path;
 const copy=value=>value==null?null:JSON.parse(JSON.stringify(value));
 function validateJSON(value,parents=new Set()){
  if(value===undefined||['function','symbol','bigint'].includes(typeof value)||typeof value==='number'&&!Number.isFinite(value))throw fail('SV_LABOR_VALUE','Datos de escritura inválidos.');
  if(!value||typeof value!=='object')return;
  if(parents.has(value))throw fail('SV_LABOR_VALUE','Datos de escritura inválidos.');parents.add(value);
  for(const [key,child]of Object.entries(value)){
   if(key!=='.sv'&&/[.#$\[\]\/\x00-\x1f\x7f]/.test(key))throw fail('SV_LABOR_VALUE','Clave de escritura inválida.');
   validateJSON(child,parents);
  }
  parents.delete(value);
 }
 return function create(root){
  const intersectsPath=path=>baseIntersects(path)||identityWatched(root).some(base=>path===base||path.startsWith(base+'/')||!path||base.startsWith(path+'/'));
  const ancestor=path=>baseAncestor(path)||identityWatched(root).some(base=>base.startsWith(path+'/'));
  let installed=false,sdk,settings,wrappers;
  function capture(){
   const user=root.fbAuth?.currentUser,uid=root.currentUserUid,role=root.currentRole,epoch=root._svOperacionesSesionEpoch||0;
   const revision=root.PERMISOS_ROLES?.[role]?.indiceRevision,valid=root.svCapturarContextoOperacion?.();
   return function check(){
    if(root._impersonacionOriginal)throw fail('SV_LABOR_PREVIEW','Volvé a tu cuenta para guardar.');
    if(!uid||!user||user.uid!==uid||root.currentUserUid!==uid||root.fbAuth?.currentUser!==user||root.currentRole!==role||(root._svOperacionesSesionEpoch||0)!==epoch||root.PERMISOS_ROLES?.[role]?.indiceRevision!==revision||valid&&!valid())throw fail('SV_LABOR_SESSION','La sesión cambió. Verificá el estado antes de reintentar.');
   };
  }
  async function held(task){
   return task();
  }
  async function network(task){
   let release;try{release=root.SVForegroundSession?.holdDatabase?.();return await task();}
   finally{try{release?.();}catch(_){/* La liberación visual no cambia un commit confirmado. */}}
  }
  function available(){root.SVLaborWriteRecovery?.assertAvailable();}
  async function read(ref,check){
   if(root.SVForegroundSession?.waitVisible)await root.SVForegroundSession.waitVisible();check();
   return network(()=>sdk.get(ref));
  }
  function prepareValue(value){validateJSON(value);return copy(value);}
  function prepareIdentity(paths,action){
   const host=root.SVClientAccountHost;
   if(typeof host?.start!=='function'||!paths.some(path=>identityIntersects(path)||otIntersects(path)))return action();
   const check=capture();check();
   return Promise.resolve().then(()=>typeof host.prepareWrite==='function'?host.prepareWrite():host.start()).then(async()=>{
    check();const direct=host.coordinated?.()!==true;
    try{return await action();}catch(error){
     // RTDB rejects the complete SDK write. Only a definite permission denial
     // can be diagnosed; uncertain network failures are never replayed.
     if(!direct||typeof host.prepareWrite!=='function'||!['PERMISSION_DENIED','database/permission-denied','permission-denied'].includes(error?.code))throw error;
     try{await host.prepareWrite();check();}catch(modeError){if(modeError?.code==='SV_CLIENT_ACCOUNTS_PAUSED')throw modeError;throw error;}
     if(host.coordinated?.()===true)throw fail('SV_CLIENT_ACCOUNTS_MODE_CHANGED','SisVentas se actualizó durante el guardado. No se guardaron cambios; reintentá con el mismo formulario.');
     throw error;
    }
   });
  }
  function requireScoped(path){
   if(serviceOnly(path))throw fail('SV_LABOR_SERVICE_ONLY','Esta información sólo puede actualizarla el servidor.');
   if(ancestor(path))throw fail('SV_LABOR_SCOPED_REQUIRED','Esta operación requiere un guardado por registros. No se guardaron cambios.');
  }
  function uuid(){
   if(typeof root.crypto?.randomUUID==='function')return root.crypto.randomUUID();
   if(typeof root.crypto?.getRandomValues!=='function')throw fail('SV_LABOR_CRYPTO','No se pudo identificar el guardado.');
   const bytes=root.crypto.getRandomValues(new Uint8Array(16));bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
   const h=Array.from(bytes,value=>value.toString(16).padStart(2,'0')).join('');return h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20);
  }
  async function hash(value){
   if(!root.crypto?.subtle)throw fail('SV_LABOR_CRYPTO','No se pudo verificar el guardado.');
   const digest=await root.crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical(value)));
   return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
  }
  async function send(command,check,onTransmit,beforeSend){
   available();const recovery=root.SVLaborWriteRecovery;
   if(!recovery){onTransmit?.();return transmit(command,check,beforeSend);}
   const digest=await hash(command);check();return recovery.execute({uid:root.currentUserUid,id:command.id,digest},()=>{onTransmit?.();return transmit(command,check,beforeSend);},check);
  }
  async function transmit(command,check,beforeSend){
   let requestStarted=false;try{
   check();const base=typeof settings.endpoint==='function'?settings.endpoint():settings.endpoint||(root.SISVENTAS_FUNCTIONS?.cotizadorProveedor||'').replace(/\/$/,'')+'/laboral/escritura';
   if(!base||base==='/laboral/escritura')throw fail('SV_LABOR_ENDPOINT','No se pudo conectar con el guardado seguro.');
   const body=JSON.stringify(command);
   if(new TextEncoder().encode(body).byteLength>16*1024*1024)throw fail('SV_LABOR_SIZE','El guardado supera el tamaño permitido. No se enviaron cambios.');
   const headers=await (settings.headers||((base)=>root.SVServiceAuth.headers(base)))({'Content-Type':'application/json'});check();
   const {response,data}=await network(async()=>{
    // Sólo antes del POST. Una vez iniciado, resolver el acuse aun si cambió la vista.
    if(beforeSend&&beforeSend()!==true)throw fail('SV_LABOR_CANCELLED','La ficha cambió antes de guardar.');
    requestStarted=true;const response=await root.fetch(base,{method:'POST',headers,body,cache:'no-store',...(typeof AbortSignal!=='undefined'&&AbortSignal.timeout?{signal:AbortSignal.timeout(90000)}:{})});return {response,data:await response.json().catch(()=>({}))};});check();
   if(!response.ok||data.ok!==true||data.committed!==true){
    const error=fail(data.code||'SV_LABOR_UNCONFIRMED',data.mensaje||data.message||'No se pudo confirmar el guardado. Verificá el estado antes de reintentar.');
    error.statusCode=response.status;error.httpStatus=response.status;error.operationId=command.id;throw error;
   }
   return data;
   }catch(error){if(error&&typeof error==='object')error.svLaborAttempted=requestStarted;throw error;}
  }
  function snapshot(ref,value){
   const saved=copy(value),parts=pathOf(ref).split('/'),key=parts.at(-1)||null;
   const read=path=>String(path).split('/').filter(Boolean).reduce((node,part)=>node&&Object.hasOwn(node,part)?node[part]:null,saved)??null;
   return {key,ref,val:()=>copy(saved),exists:()=>saved!==null,toJSON:()=>copy(saved),exportVal:()=>copy(saved),getPriority:()=>null,
    child:path=>snapshot(sdk.ref(root.fbDB,[pathOf(ref),path].filter(Boolean).join('/')),read(path)),hasChild:path=>read(path)!==null,hasChildren:()=>!!saved&&typeof saved==='object'&&Object.keys(saved).length>0,
    size:saved&&typeof saved==='object'?Object.keys(saved).length:0,
    forEach(action){for(const child of Object.keys(saved&&typeof saved==='object'?saved:{})){if(action(this.child(child))===true)return true;}return false;}};
  }
  function set(ref,value){
   const path=pathOf(ref);return prepareIdentity([path],()=>setReady(ref,value,path));
  }
  function setReady(ref,value,path){
   if(coordinatedOT(path))return throughOT(()=>sdk.set(ref,value));
   if(!intersectsPath(path))return sdk.set(ref,value);
   return held(async()=>{const check=capture();check();available();requireScoped(path);const prepared=prepareValue(value);await send({id:uuid(),kind:'set',path,value:prepared},check);});
  }
  function flattenPatch(path,value){
   if(!value||typeof value!=='object'||Array.isArray(value))throw fail('SV_LABOR_VALUE','Cambios de escritura inválidos.');
   const result=Object.create(null);
   for(const [relative,data]of Object.entries(value)){
    if(!relative||relative.startsWith('/')||relative.endsWith('/'))throw fail('SV_LABOR_PATH','Ruta de escritura inválida.');
    const full=pathOf([path,relative].filter(Boolean).join('/'));result[full]=data;
   }
   const paths=Object.keys(result).sort();
   for(let i=1;i<paths.length;i++)if(paths[i].startsWith(paths[i-1]+'/'))throw fail('SV_LABOR_PATH','Los cambios contienen rutas superpuestas.');
   return result;
  }
  function update(ref,value){
   const path=pathOf(ref),flat=flattenPatch(path,value);
   return prepareIdentity(Object.keys(flat),()=>{if(Object.keys(flat).some(coordinatedOT))return throughOT(()=>sdk.update(ref,value));if(!Object.keys(flat).some(intersectsPath))return sdk.update(ref,value);
   return held(async()=>{const check=capture();check();available();for(const key of Object.keys(flat))if(intersectsPath(key))requireScoped(key);
    const prepared=Object.create(null);for(const [key,data]of Object.entries(flat))prepared[key]=prepareValue(data);
    await send({id:uuid(),kind:'patch',path:'',value:prepared},check);});});
  }
  function remove(ref){const path=pathOf(ref);return prepareIdentity([path],()=>intersectsPath(path)?setReady(ref,null,path):sdk.remove(ref));}
  function push(ref,value){
   if(serviceOnly(pathOf(ref)))throw fail('SV_LABOR_SERVICE_ONLY','Esta información sólo puede actualizarla el servidor.');
   if(value==null||!intersectsPath(pathOf(ref))&&!(typeof root.SVClientAccountHost?.start==='function'&&identityIntersects(pathOf(ref))))return arguments.length<2?sdk.push(ref):sdk.push(ref,value);
   // El SDK genera la clave localmente sin guardar ni resolver la nueva promesa
   // con el mismo ThenableReference (eso produciría un ciclo de resolución).
   const child=sdk.push(ref),plain=sdk.ref(root.fbDB,pathOf(child)),pending=set(plain,value).then(()=>plain);
   child.then=pending.then.bind(pending);child.catch=pending.catch.bind(pending);child.finally=pending.finally.bind(pending);return child;
  }
  function compare(ref,transform,equipmentCreation){
   return held(async()=>{
    const check=capture();check();available();const path=pathOf(ref);requireScoped(path);
    if(typeof transform!=='function')throw fail('SV_LABOR_CALLBACK','El guardado requiere una transformación válida.');
    for(let attempt=0;attempt<3;attempt++){
     // Tras un conflicto siempre se vuelve a Firebase.
     check();const original=attempt===0&&/^sisventas\/ventas\/[^/]+$/.test(path)&&transform.svSaleOriginal;
     const current=original?snapshot(ref,original):await read(ref,check);
     check();const value=current.val(),expectedHash=await hash(value);check();
     if(equipmentCreation&&value!==null)return {committed:false,snapshot:current};
     const next=transform(copy(value));
     if(next&&typeof next.then==='function'){Promise.resolve(next).catch(()=>{});throw fail('SV_LABOR_CALLBACK','La transformación del guardado debe ser síncrona.');}
     if(next===undefined)return {committed:false,snapshot:current};
     const prepared=prepareValue(next);check();
     const command={id:equipmentCreation?equipmentCreation.operationId:uuid(),kind:'compare',path,value:prepared,expectedHash};
     if(equipmentCreation){await equipmentCreation.onPlan(command);check();}
     let transmitted=false;
     try{const data=await send(command,check,equipmentCreation?()=>{transmitted=true;}:undefined,transform.svBeforeSend);
      if(!Object.hasOwn(data,'value')&&!root.SVLaborWriteRecovery)throw fail('SV_LABOR_UNCONFIRMED','No se recibió el resultado confirmado del guardado.');
      return {committed:true,snapshot:snapshot(ref,Object.hasOwn(data,'value')?data.value:prepared)};
     }catch(error){if(equipmentCreation&&!transmitted&&error&&typeof error==='object')error.svLaborAttempted=false;if(error.statusCode===409&&error.code==='SV_CAS_CONFLICT'&&attempt<2){check();continue;}throw error;}
    }
   });
  }
  function equipmentPhotos(rows){
   if(!rows||typeof rows!=='object'||Array.isArray(rows)||!Object.keys(rows).length)return false;
   return Object.keys(rows).every((_,i)=>{
    const photo=rows['foto_'+i],file=photo?.adjunto;
    if(!file||Object.keys(photo).sort().join(',')!=='adjunto,fecha,metodo,tecnico,url'||Object.keys(file).sort().join(',')!=='data,metodo,nombre,optimizada,tamano,tamanoOriginal,tipo,ts')return false;
    if(photo.metodo!=='adjunto_base64'||file.metodo!==photo.metodo||file.data!==photo.url||
       typeof photo.fecha!=='string'||!photo.fecha||typeof photo.tecnico!=='string'||typeof file.nombre!=='string'||typeof file.optimizada!=='boolean'||
       !Number.isSafeInteger(file.ts)||file.ts<1||!Number.isSafeInteger(file.tamanoOriginal)||file.tamanoOriginal<1||file.tamanoOriginal>25*1024*1024||
       !Number.isSafeInteger(file.tamano)||file.tamano<1||file.tamano>900000||typeof file.tipo!=='string'||!/^image\/[a-zA-Z0-9.+-]+$/.test(file.tipo))return false;
    const prefix='data:'+file.tipo+';base64,';
    if(typeof file.data!=='string'||!file.data.startsWith(prefix))return false;
    const encoded=file.data.slice(prefix.length);
    return encoded.length===4*Math.ceil(file.tamano/3)&&/^[a-zA-Z0-9+/]+={0,2}$/.test(encoded)&&
      encoded.length*3/4-(encoded.endsWith('==')?2:encoded.endsWith('=')?1:0)===file.tamano;
   });
  }
  async function createEquipment({key,value,operationId,onPlan}={}){
   const fields=['categoria','modelo','descripcion','serie','serie2','cliente','dir','tecnico','fechaInstalacion','garantiaMeses','estado','venta','obs','ts'];
   const photos=!!value&&Object.hasOwn(value,'fotos');
   if(!installed||!/^eqserie_[a-f0-9]{64}$/.test(key||'')||!/^[A-Za-z0-9_-]{8,160}$/.test(operationId||'')||typeof onPlan!=='function'||!value||Array.isArray(value)||Object.keys(value).length!==fields.length+Number(photos)||fields.some(field=>!Object.hasOwn(value,field))||fields.some(field=>field!=='ts'&&typeof value[field]!=='string')||!Number.isSafeInteger(value.ts)||value.ts<1||!value.serie.trim())throw fail('SV_EQUIPMENT_CREATE_INPUT','La identidad del alta de equipo requiere revisión.');
   if(photos&&!equipmentPhotos(value.fotos))throw fail('SV_EQUIPMENT_CREATE_INPUT','Revisá las fotos antes de guardar el equipo.');
   const check=capture(),snapshot=copy(value);check();
   if('eqserie_'+await hash(['equipo-serie',snapshot.serie.trim().toUpperCase()])!==key)throw fail('SV_EQUIPMENT_CREATE_INPUT','La serie y su identidad no coinciden.');check();
   const path='sisventas/equipos/'+key;
   return prepareIdentity([path],()=>compare(sdk.ref(root.fbDB,path),current=>current===null?snapshot:undefined,{operationId,onPlan}));
  }
  function atomic({paths,build,purpose,originalBudgetPath,readOriginal,firstOriginals,clientSnapshot}={}){
   return held(async()=>{
    const check=capture();check();available();
    if(readOriginal!==undefined&&typeof readOriginal!=='function')throw fail('SV_LABOR_ATOMIC','La consulta original no es válida.');
    if(!Array.isArray(paths)||!paths.length||paths.length>128||typeof build!=='function'||purpose!==undefined&&!['relationship-normalization','expense-removal','employee-bonus-batch','employee-sac-batch','employee-sac-migration','sale-cost-correction','sale-return-to-budget','commission-participant','sale-commission-assignment','ot-additional-products'].includes(purpose))throw fail('SV_LABOR_ATOMIC','El guardado requiere hasta 128 registros y una transformación.');
    const selected=paths.map(pathOf);if(new Set(selected).size!==selected.length)throw fail('SV_LABOR_ATOMIC','Hay registros repetidos en el guardado.');
    // Este comando siempre va al guardado coordinado; no decide entre escritura
    // directa y servidor consultando una configuración privada de Cta. corriente.
    // El servidor conserva el bloqueo, la sesión y los permisos del comando.
    if(purpose!=='sale-return-to-budget')await prepareIdentity(selected,()=>undefined);check();
    for(const path of selected)requireScoped(path);
    for(let attempt=0;attempt<3;attempt++){
     const initial=attempt===0&&!purpose&&!readOriginal&&!firstOriginals&&typeof clientSnapshot==='function'?clientSnapshot():null;
     check();const values=Object.create(null),expectedHashes=Object.create(null);let cursor=0,failure;
     await Promise.all(Array.from({length:Math.min(6,selected.length)},async()=>{
      while(!failure&&cursor<selected.length){const path=selected[cursor++];try{
       // La primera propuesta conserva el hash original. Un conflicto obliga a releer por SDK.
       const known=attempt===0&&!readOriginal&&firstOriginals&&Object.hasOwn(firstOriginals,path)&&
        (purpose==='sale-return-to-budget'?originalBudgetPath&&(path===originalBudgetPath||/^sisventas\/ventas\/[^/]+$/.test(path)):
         !purpose&&/^sisventas\/presupuestos\/[^/]+$/.test(path)&&firstOriginals[path]?.conversionEnCurso?.token);
       const localClient=initial&&Object.hasOwn(initial,path)&&/^sisventas\/(clientes|clientes_unificados|clientes_unificados_indice)\/[^/]+$/.test(path);
       if((known||localClient)&&root.SVForegroundSession?.waitVisible){await root.SVForegroundSession.waitVisible();check();}
       const value=localClient?initial[path]:known?firstOriginals[path]:purpose==='sale-return-to-budget'&&path!==originalBudgetPath&&/^sisventas\/presupuestos\/desde_venta_[^/]+$/.test(path)?null:readOriginal?await readOriginal(path):(await read(sdk.ref(root.fbDB,path),check)).val();check();values[path]=copy(value);expectedHashes[path]=await hash(value);check();
      }catch(error){if(purpose==='sale-return-to-budget')root.console?.warn?.('[Retorno presupuesto] leer_registro',path.split('/')[1]);failure||=error;}}
     }));
     if(failure)throw failure;check();const changes=build(copy(values));
     if(changes&&typeof changes.then==='function'){Promise.resolve(changes).catch(()=>{});throw fail('SV_LABOR_CALLBACK','La transformación del guardado debe ser síncrona.');}
     if(changes===undefined)return {committed:false};
     const flat=flattenPatch('',changes),prepared=Object.create(null);
     if(!Object.keys(flat).length)throw fail('SV_LABOR_ATOMIC','El guardado no tiene cambios.');
     for(const [path,value]of Object.entries(flat)){
      if(purpose||intersectsPath(path)){
       requireScoped(path);
       const servidorVerificaSAC=purpose==='employee-sac-batch'&&/^sisventas\/gastos\/aguinaldo_[^/]+$/.test(path);
       if(!servidorVerificaSAC&&!selected.some(before=>path===before||path.startsWith(before+'/')))throw fail('SV_LABOR_ATOMIC','Falta verificar un registro del guardado.');
      }
      prepared[path]=prepareValue(value);
     }
     check();try{const id=uuid();await send({id,kind:'atomic',path:'',value:prepared,expectedHashes,...(purpose?{purpose}:{})},check);return {committed:true,value:copy(prepared),operationId:id};}
     catch(error){if(error.statusCode===409&&error.code==='SV_CAS_CONFLICT'&&attempt<2){check();continue;}throw error;}
    }
   });
  }
  // Notes are independent children: keep server CAS, authorization and the
  // atomic summary update without downloading/reposting the entire OT.
  async function writeOTNote({otKey,otId,archived,noteKey,before,after,id}={}){
   const validKey=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(value);
   if(!installed||!validKey(otKey)||!validKey(noteKey)||!validKey(id)||id.length<8||!['string','number'].includes(typeof otId)||!String(otId).trim()||typeof otId==='number'&&!Number.isFinite(otId))throw fail('SV_OT_NOTE_INPUT','No se pudo identificar la nota y su OT.');
   if(after!==null){
    if(!after||Array.isArray(after)||typeof after!=='object'||typeof after.texto!=='string'||!after.texto.trim())throw fail('SV_OT_NOTE_INPUT','La nota necesita texto.');
    if(before===null){if(Object.keys(after).some(k=>!['texto','autor','rol','ts','_firebaseKey'].includes(k))||after._firebaseKey!==noteKey)throw fail('SV_OT_NOTE_INPUT','La nota nueva contiene campos inválidos.');}
    else {
     if(!before||typeof before!=='object'||Array.isArray(before)||after.texto===before.texto)throw fail('SV_OT_NOTE_INPUT','No hay un cambio de texto.');
     const oldFields=copy(before),newFields=copy(after);delete oldFields.texto;delete newFields.texto;
     if(canonical(oldFields)!==canonical(newFields))throw fail('SV_OT_NOTE_INPUT','Editar sólo permite cambiar el texto de la nota.');
    }
   }
   if(after===null&&(!before||typeof before!=='object'||Array.isArray(before)))throw fail('SV_OT_NOTE_INPUT','La nota ya no está disponible.');
   const base=otRoot+'/'+otKey,path=base+'/notasTecnico/'+noteKey,check=capture();check();
   return prepareIdentity([path],async()=>{
    check();if(!coordinatedOT(path))return {installed:false};available();
    const value=prepareValue(after),expectedHashes={[base+'/id']:await hash(otId),[path]:await hash(before)};
    if(archived!==undefined){
     if(archived!==null&&archived!==false)throw fail('SV_CAS_CONFLICT','La OT está archivada. Conservá el borrador.');
     expectedHashes[base+'/eliminado']=await hash(archived);
    }
    check();
    const result=await send({id,kind:'atomic',path:'',value:{[path]:value},expectedHashes},check);check();
    return {installed:true,committed:true,operationId:id};
   });
  }
  // Delegate concrete OT paths through the installed record-list adapter. Never
  // delegate an ancestor replacement: that would reach an unscoped SDK write.
  const coordinatedOT=path=>root.SVClientAccountHost?.coordinated?.()===true&&(path===otRoot||path.startsWith(otRoot+'/'));
  function throughOT(action){
   if(typeof root.SVRecordListWrites?.records!=='function'||typeof root.SVRecordListWrites?.transaction!=='function')throw fail('SV_OT_COORDINATED_WRITER','No está listo el guardado coordinado de OT. Recargá la aplicación.');
   return action();
  }
  async function prepareOT(paths){await prepareIdentity(paths,()=>undefined);return paths.some(coordinatedOT);}
  function runTransaction(ref,transform,options){const path=pathOf(ref);return prepareIdentity([path],()=>coordinatedOT(path)?throughOT(()=>sdk.runTransaction(ref,transform,options)):intersectsPath(path)?compare(ref,transform):sdk.runTransaction(ref,transform,options));}
  async function restTransaction(ref,transform){
   await prepareIdentity([pathOf(ref)],()=>undefined);
   if(coordinatedOT(pathOf(ref))){const result=await throughOT(()=>root.SVRecordListWrites.transaction(ref,transform));return {committed:result.committed,...(result.committed?{value:result.snapshot.val()}:{})};}
   if(!intersectsPath(pathOf(ref)))throw fail('SV_LABOR_PATH','La operación no pertenece al guardado laboral.');
   const result=await compare(ref,transform);return {committed:result.committed,...(result.committed?{value:result.snapshot.val()}:{})};
  }
  // Integración explícita después de inicializar Firebase y antes de offline-core:
  // install({sdk:{set,update,push,remove,runTransaction,get,ref}}).
  // Las rutas ajenas mantienen el SDK; nunca hay fallback directo tras un fallo.
  function install(options={}){
   if(installed)return api;
   settings=options;sdk=options.sdk||Object.fromEntries(['set','update','push','remove','runTransaction','get','ref'].map(name=>[name,root['fb'+name[0].toUpperCase()+name.slice(1)]]));
   for(const name of ['set','update','push','remove','runTransaction','get','ref'])if(typeof sdk[name]!=='function')throw fail('SV_LABOR_SDK','No está listo el guardado seguro.');
   wrappers={fbSet:set,fbUpdate:update,fbPush:push,fbRemove:remove,fbRunTransaction:runTransaction};
   Object.assign(root,wrappers);installed=true;return api;
  }
  const api={install,canonical,hash,pathOf,acceptsSaleOriginal:()=>installed&&root.fbRunTransaction===wrappers.fbRunTransaction,intersects:ref=>intersectsPath(pathOf(ref)),restTransaction,atomic,createEquipment,prepareOT,writeOTNote};return api;
 };
});
