'use strict';
const reads=require('./domain-read-policy');
const fail=(statusCode,message)=>Object.assign(Error(message),{statusCode});
const roles=['admin','administrativo','vendedor','tecnico_vendedor','tecnico'];
const key=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v);
// Las identidades siguen siendo ASCII; las claves de registros heredados admiten
// espacios y Unicode como Proyectos, sin permitir segmentos ni propiedades especiales.
const recordKey=v=>typeof v==='string'&&v.length>0&&v.length<=128&&!/[.#$\[\]\/\x00-\x1f\x7f]/.test(v)&&!['__proto__','constructor','prototype','hasOwnProperty'].includes(v);
function linkedBudgetKey(value){
 if(!value||!['string','number','boolean'].includes(typeof value))return null;
 const id=String(value);
 return id&&Buffer.byteLength(id)<=768&&!/[.#$\[\]\/\x00-\x1f\x7f]/.test(id)&&!['__proto__','constructor','prototype','hasOwnProperty'].includes(id)?id:null;
}
const normalize=v=>String(v||'').trim().normalize('NFC').toLocaleLowerCase('es');
const role=v=>normalize(v).replace(/^administrador$/,'admin').replace(/^tecnico-vendedor$/,'tecnico_vendedor');
function moduleAllowed(r,m,permissions){
 if(!roles.includes(r))return false;
 const cfg=permissions?.[r];
 if(cfg)return cfg.indiceVersion===2&&cfg.indiceModulos?.[m]===true&&!Object.values(cfg.bloqueados||{}).includes(m);
 return !reads.restrictedDefaults[m]||reads.restrictedDefaults[m].includes(r);
}
function eligible(r,domain,permissions){return (domain==='ventas'?['venta','detalle']:['presupuesto']).some(m=>moduleAllowed(r,m,permissions));}
function validateCommercialActor(actor,profile,permissions){
 if(actor?.mode!=='user'||actor.commercialContext!==true||!['ventas','presupuestos'].includes(actor.domain)||!actor.uid||actor.claims?.uid!==actor.uid||actor.claims?.svPasswordChangeRequired===true||profile?.activo!==true||profile.rol!==actor.role||!roles.includes(actor.role))throw Object.assign(fail(403,'La sesión comercial cambió. Volvé a ingresar.'),{code:'SV_LABOR_AUTH_CHANGED'});
 if((permissions?.indiceRevision??null)!==(actor.permissionRevision??null)||require('./labor-guard').digest(permissions||{})!==actor.permissionDigest)throw Object.assign(fail(409,'Los permisos cambiaron. Volvé a revisar la operación.'),{code:'SV_LABOR_AUTH_CHANGED'});
 if(!(actor.domain==='ventas'?moduleAllowed(actor.role,'venta',{[actor.role]:permissions}):eligible(actor.role,'presupuestos',{[actor.role]:permissions}))||actor.operation==='commercial-assign'&&actor.role!=='admin')throw fail(403,'El módulo de ventas ya no está habilitado para esta operación');
}
function profiles(users,identities){
 const counts={};for(const u of Object.values(users||{}))if(key(u.uid))counts[u.uid]=(counts[u.uid]||0)+1;
 return Object.entries(users||{}).filter(([,u])=>counts[u.uid]===1&&u.activo!==false&&identities?.[u.uid]?.activo===true&&role(u.rol)===identities[u.uid].rol&&roles.includes(identities[u.uid].rol)).map(([id,u])=>({uid:u.uid,id,name:String(u.nombre||u.login||'Usuario').slice(0,160),role:identities[u.uid].rol,aliases:[u.nombre,u.login,u.email,u.mail,u.empleadoFbKey,u.empleadoId,u.empFbKey].filter(Boolean).map(normalize)}));
}
function owner(record,domain,people){
 if(!record)return null;
 if(Object.hasOwn(record,'responsableUid'))return key(record.responsableUid)?record.responsableUid:null;
 const explicit=['creadaPorUid','creadoPorUid','usuarioUid','empleadoUid'].map(k=>record[k]).filter(Boolean);
 if(explicit.length){const unique=[...new Set(explicit)];return unique.length===1&&key(unique[0])?unique[0]:null;}
 // Un comisionado o vendedor no prueba autoría. No usar empleado/vendedor de ventas.
 const names=(domain==='ventas'?[record.creadaPor,record.creadoPor,record.createdBy,record.usuario]:[record.creadoPor,record.usuario,record.empleado]).filter(Boolean).map(normalize);
 if(!names.length)return null;
 const matches=new Set();for(const name of names){const found=people.filter(p=>p.aliases.includes(name));if(found.length!==1)return null;matches.add(found[0].uid);}
 return matches.size===1?[...matches][0]:null;
}
function ownerSource(r,domain,budgets){if(Object.hasOwn(r,'responsableUid'))return{record:r,domain};const sourceKey=domain==='ventas'?linkedBudgetKey(r.presupuestoFbKey):null,source=sourceKey?budgets?.[sourceKey]:null;return{record:source||r,domain:source?'presupuestos':domain};}
function recordOwner(r,domain,c,budgets){const source=ownerSource(r,domain,budgets);return owner(source.record,source.domain,c.people);}
function originalAuthor(record,domain,budgets){
 const sourceKey=domain==='ventas'?linkedBudgetKey(record.presupuestoFbKey):null,source=sourceKey?budgets?.[sourceKey]:null;
 const candidate=source||record;
 const created=Object.values(candidate.audit||{}).find(a=>/^(?:presupuesto\s+creado|venta\s+(?:adicional\s+)?creada|creado\b)/i.test(a.accion||'')&&a.usuario);
 return {name:String(candidate.creadorOriginalNombre||created?.usuario||candidate.creadaPor||candidate.creadoPor||candidate.usuario||candidate.empleado||'Sin registrar'),uid:candidate.creadorOriginalUid||candidate.creadaPorUid||candidate.creadoPorUid||candidate.empleadoUid||''};
}
function historicalConversionAudit(record,budgets){
 const sourceKey=linkedBudgetKey(record.presupuestoFbKey),source=sourceKey?budgets?.[sourceKey]:null;if(!source)return null;
 if(Object.values(record.audit||{}).some(e=>e.tipo==='conversion_presupuesto_venta'))return null;
 const events=Object.values(source.audit||{}).filter(e=>e.usuario&&e.fecha&&(/Cliente considerado visto y aceptado al convertir a venta/i.test(e.accion||'')||e.tipo==='conversion_presupuesto_venta'));
 if(events.length!==1)return null;
 const event=events[0],author=originalAuthor(record,'ventas',budgets);
 return {tipo:'conversion_presupuesto_venta',fecha:event.fecha,usuario:event.usuario,accion:'Conversión histórica de '+(source.id||'presupuesto de origen')+' a '+(record.id||'venta')+' · Creador original: '+author.name+' · Según auditoría del presupuesto',referenciaHistorica:true};
}
function createCommercialOwnership({auth,db,enabled=false,now=Date.now,collectionReader,scopedReads=false,queryReader,listReadConcurrency=6,readAsUser}){
 if(!Number.isInteger(listReadConcurrency)||listReadConcurrency<1||listReadConcurrency>16)throw Error('La concurrencia de lectura debe estar entre 1 y 16.');
 if(scopedReads&&typeof queryReader!=='function')throw Error('La lectura acotada requiere consultas indexadas');
 // Instantánea privada, de un solo uso dentro de la petición que autorizó al actor.
 // No es una caché entre consultas: cada authorize vuelve a verificar Auth y roles.
 const budgetGets=new WeakMap(),requestContexts=new WeakMap(),requestBindings=new WeakMap(),authorizedOriginals=new WeakMap();
 const actorBinding=actor=>require('./labor-guard').digest({uid:actor.uid,realUid:actor.realUid,role:actor.role,domain:actor.domain,viewing:actor.viewing,claims:actor.claims,permissionRevision:actor.permissionRevision,permissionDigest:actor.permissionDigest});
 const read=async p=>(await db.ref(p).get()).val();
 async function readCollection(p,conditional,actor){
  if(scopedReads&&actor&&actor.role!=='admin'){
   // El índice pertenece al campo canónico, no a una copia que deba repararse
   // cada vez que guarda un escritor. null incluye los históricos sin vínculo.
   const values=await Promise.allSettled([actor.uid,null].map(async uid=>{
    try{return await queryReader(p,'responsableUid',uid)||{};}
    catch(_){throw fail(503,'No se pudo consultar el listado. Reintentá más tarde');}
   }));
   const error=values.find(r=>r.status==='rejected');if(error)throw error.reason;
   const result=Object.create(null);
   for(const {value}of values)for(const [id,r]of Object.entries(value)){
    if(Object.hasOwn(result,id)&&require('./labor-guard').canonical(result[id])!==require('./labor-guard').canonical(r))throw fail(409,'Cambió la asignación del registro. Volvé a actualizar');
    Object.defineProperty(result,id,{value:r,writable:true,enumerable:true,configurable:true});
   }
   return Object.fromEntries(Object.keys(result).sort().map(id=>[id,result[id]]));
  }
  return conditional&&collectionReader&&typeof collectionReader.read==='function'&&['sisventas/ventas','sisventas/presupuestos'].includes(p)?collectionReader.read(p):read(p);
 }
 async function context(uid){
  if(scopedReads&&uid){
   if(!key(uid))throw fail(403,'Identidad inválida');
   const values=await Promise.allSettled([(async()=>{
    const identity=await read('sv_chat_roles/'+uid);
    if(identity?.activo!==true||!roles.includes(identity.rol))throw fail(403,'Acceso inactivo');
    return {identity,cfg:await read('sv_permisos/'+identity.rol)};
   })(),(async()=>{
    try{return await queryReader('sv_usuarios','uid',uid);}
    catch(_){throw fail(503,'No se pudo verificar tu acceso. Reintentá más tarde');}
   })()]);
   const error=values.find(r=>r.status==='rejected');if(error)throw error.reason;
   const [{identity,cfg},users]=values.map(r=>r.value);
   const identities={[uid]:identity},people=profiles(users,identities);
   if(people.length!==1)throw fail(403,'La cuenta requiere revisión de identidad');
   return {people,identities,permissions:cfg?{[identity.rol]:cfg}:{},scoped:true};
  }
  const results=await Promise.allSettled([read('sv_usuarios'),read('sv_chat_roles'),read('sv_permisos')]);
  const failure=results.find(result=>result.status==='rejected');if(failure)throw failure.reason;
  const [users,identities,permissions]=results.map(result=>result.value);
  return {people:profiles(users,identities),identities:identities||{},permissions:permissions||{}};
 }
 function assertReadContext(actor,domain,c){
  if(!c.scoped)return;
  if(c.identities[actor.uid]?.rol!==actor.role)throw fail(409,'El rol cambió. Volvé a ingresar');
  if(!reads.allows(domain,actor.role,m=>moduleAllowed(actor.role,m,c.permissions),a=>{
   const [group,name]=a.split('.'),value=c.permissions[actor.role]?.acciones?.[group]?.[name];return typeof value==='boolean'?value:actor.role==='admin';
  }))throw fail(403,'Módulo no habilitado para este rol');
 }
 function needsDirectory(candidate){
  return !Object.hasOwn(candidate,'responsableUid')&&!['creadaPorUid','creadoPorUid','usuarioUid','empleadoUid'].some(k=>candidate[k]);
 }
 async function legacyPeople(c,candidate){
  if(!c.scoped||!needsDirectory(candidate))return;
  if(!c.peopleTask)c.peopleTask=(async()=>{
   const values=await Promise.allSettled([read('sv_usuarios'),read('sv_chat_roles')]),error=values.find(r=>r.status==='rejected');if(error)throw error.reason;
   c.people=profiles(values[0].value,values[1].value);
  })();
  await c.peopleTask;
 }
 async function authorize(req,domain,viewUid){
  if(!['ventas','presupuestos'].includes(domain))throw fail(404,'Módulo no disponible');
  const token=String(req.headers.authorization||'').match(/^Bearer\s+(\S+)$/i);if(!token)throw fail(401,'Sesión requerida');
  let u,c;
  if(enabled&&typeof auth.verifyIdTokenWithContext==='function'){
   // The trusted auth wrapper invokes this only after real token verification.
   // Keep context errors distinct from authentication failures.
   const result=await auth.verifyIdTokenWithContext(token[1],async identity=>{
    try{return {value:await context(identity.uid)};}catch(error){return {error};}
   }).catch(()=>{throw fail(401,'Sesión inválida');});
   u=result.identity;if(result.context.error)throw result.context.error;c=result.context.value;
  }else{
   try{u=await auth.verifyIdToken(token[1],true);}catch(_){throw fail(401,'Sesión inválida');}
  }
  if(!enabled)throw fail(503,'La privacidad comercial todavía no está habilitada');
  c=c||await context(u.uid);const own=c.identities[u.uid];if(!key(u.uid)||own?.activo!==true||!roles.includes(own.rol))throw fail(403,'Acceso inactivo');
  if(viewUid&&viewUid!==u.uid){if(own.rol!=='admin'||!key(viewUid))throw fail(403,'Contexto no autorizado');}
  const uid=viewUid||u.uid;if(scopedReads&&uid!==u.uid)c=await context(uid);
  const identity=c.identities[uid],person=c.people.find(p=>p.uid===uid);
  if(identity?.activo!==true||!person)throw fail(403,'La cuenta requiere revisión de identidad');
  const canRead=reads.allows(domain,identity.rol,m=>moduleAllowed(identity.rol,m,c.permissions),a=>{
   const [group,name]=a.split('.'),v=c.permissions[identity.rol]?.acciones?.[group]?.[name];return typeof v==='boolean'?v:identity.rol==='admin';
  });
  if(!canRead)throw fail(403,'Módulo no habilitado para este rol');
  const actor={uid,realUid:u.uid,role:identity.rol,name:person.name,domain,viewing:uid!==u.uid};
  Object.defineProperty(actor,'claims',{value:u});
  Object.defineProperty(actor,'permissionRevision',{value:c.permissions[identity.rol]?.indiceRevision??null});
  Object.defineProperty(actor,'permissionDigest',{value:require('./labor-guard').digest(c.permissions[identity.rol]||{})});
  requestContexts.set(actor,c);requestBindings.set(actor,actorBinding(actor));
  if(domain==='presupuestos'&&!actor.viewing&&req.method==='GET'){
   const match=/^\/comerciales\/presupuestos\/registro\/([^/?]+)$/.exec(String(req.url).split('?')[0]);
   if(match)budgetGets.set(actor,decodeURIComponent(match[1]));
  }
  return actor;
 }
 async function linkedBudgets(records,concurrency=6){
  const ids=[...new Set(Object.values(records||{}).map(record=>linkedBudgetKey(record?.presupuestoFbKey)).filter(Boolean))],budgets=Object.create(null);
  let cursor=0,failed=false,failure;
  await Promise.all(Array.from({length:Math.min(concurrency,ids.length)},async()=>{
   while(!failed&&cursor<ids.length){
    const id=ids[cursor++];
    try{budgets[id]=await read('sisventas/presupuestos/'+id);}
    catch(error){if(!failed){failed=true;failure=error;}}
   }
  }));
  if(failed)throw failure;return budgets;
 }
 async function recordsContext(domain,authorizedContext,useCollectionReader=false,actor){
  const results=await Promise.allSettled([authorizedContext||context(scopedReads?actor?.uid:undefined),readCollection('sisventas/'+domain,useCollectionReader,actor)]);
  const failure=results.find(result=>result.status==='rejected');if(failure)throw failure.reason;
  let [c,loaded]=results.map(result=>result.value);
  if(actor)assertReadContext(actor,domain,c);
  // La propiedad explícita prevalece sobre el presupuesto de origen. No leer
  // fichas de origen de ventas ajenas que nunca podrán integrar esta respuesta.
  // Las ventas antiguas sin responsable conservan la resolución histórica.
  const records=actor&&actor.role!=='admin'?Object.fromEntries(Object.entries(loaded||{}).filter(([,r])=>!Object.hasOwn(r,'responsableUid')||r.responsableUid===actor.uid)):loaded||{};
  // Only complete list reads opt into a wider bounded pool. Point lookups and
  // write validation retain their existing six-reader limit and fresh reads.
  const budgets=domain==='ventas'?await linkedBudgets(
   // list también publica autor original y conversión. visibleRecords sólo resuelve propiedad.
   useCollectionReader?records:actor.role==='admin'?{}:Object.values(records).filter(r=>!Object.hasOwn(r,'responsableUid')),
   useCollectionReader?listReadConcurrency:6):null;
  if(c.scoped)for(const r of Object.values(records)){
   if(Object.hasOwn(r,'responsableUid'))continue;
   const candidate=ownerSource(r,domain,budgets).record;
   if(!needsDirectory(candidate))continue;
   // Una sola espera por el directorio completo de esta petición. También
   // cubre las filas históricas siguientes y la detección de homónimos.
   await legacyPeople(c,candidate);
   break;
  }
  return {c,records,budgets};
 }
 async function list(actor){const authorizedContext=requestContexts.get(actor);requestContexts.delete(actor);const {c,records,budgets}=await recordsContext(actor.domain,authorizedContext,true,actor);const result={};for(const [id,r]of Object.entries(records)){const uid=recordOwner(r,actor.domain,c,budgets);if(actor.role==='admin'||uid===actor.uid){result[id]={...r,_svOwnerUid:uid||'',_svOriginalAuthor:originalAuthor(r,actor.domain,budgets)};const event=actor.domain==='ventas'?historicalConversionAudit(r,budgets):null;if(event)result[id]._svConversionAudit=event;}}return {records:result};}
 async function options(actor){if(actor.role!=='admin'||actor.viewing)throw fail(403,'Solo el administrador puede reasignar');const c=await context();return {users:c.people.filter(p=>eligible(p.role,actor.domain,c.permissions)).map(p=>({uid:p.uid,nombre:p.name,rol:p.role})).sort((a,b)=>a.nombre.localeCompare(b.nombre,'es'))};}
 async function mutate(actor,body,assign){
  // Preparar consume una sola vez la instantánea de esta misma petición,
  // obtenida por authorize. Otra operación requiere un contexto fresco;
  // reasignar conserva su revalidación propia y nunca utiliza esta instantánea.
  const authorizedContext=!assign?requestContexts.get(actor):null;if(!assign)requestContexts.delete(actor);
  if(actor.viewing)throw fail(403,'Volvé a tu cuenta para modificar el responsable');
  if(assign&&actor.role!=='admin')throw fail(403,'Solo el administrador puede reasignar');
  if(!key(body?.id))throw fail(400,'Registro inválido');
  const c=authorizedContext&&!authorizedContext.scoped?authorizedContext:await context(),budgets=actor.domain==='ventas'?Object.create(null):null;let target;
  if(assign){target=c.people.find(p=>p.uid===body.uid);if(!target||!eligible(target.role,actor.domain,c.permissions))throw fail(403,'La persona ya no tiene habilitado este módulo');}
  const ref=db.ref('sisventas/'+actor.domain+'/'+body.id),stamp=now(),authorDirectory=new Map();let error,listener,initial;
  try{
   await new Promise((resolve,reject)=>{listener=snapshot=>{initial=snapshot.val();resolve();};ref.on('value',listener,reject);});
   if(budgets)Object.assign(budgets,await linkedBudgets([initial]));
   if(actor.domain==='ventas'&&actor.role==='admin'&&initial&&(assign||!initial.responsableUid)&&!Object.hasOwn(initial,'creadorOriginalUid')){
    const source=originalAuthor(initial,actor.domain,budgets),matches=c.people.filter(p=>p.aliases.includes(normalize(source.name))),authorUid=source.uid||(matches.length===1?matches[0].uid:null);
    if(key(authorUid))authorDirectory.set(authorUid,await read('sv_chat_directorio/'+authorUid));
   }
   for(let attempt=0;attempt<3;attempt++){
   let missingSource,missingAuthor,authorReview=false;
   const result=await ref.transaction(current=>{
    try{
     error=null;missingSource=null;missingAuthor=null;authorReview=false;if(!current)throw fail(404,'Registro no disponible');
     const sourceKey=actor.domain==='ventas'?linkedBudgetKey(current.presupuestoFbKey):null;
     // Si cambió la referencia durante la preparación, no decidir propiedad
     // ni autoría con otro presupuesto. Cargar esa ficha y revalidar el mismo
     // registro en una transacción nueva, con un límite por solicitud.
     if(sourceKey&&!Object.hasOwn(budgets,sourceKey)){missingSource=sourceKey;return;}
     const currentOwner=recordOwner(current,actor.domain,c,budgets);
     if(!assign){if(actor.role!=='admin'&&currentOwner!==actor.uid)throw fail(403,'Este registro no está asignado a tu cuenta');if(current.responsableUid)return current;if(actor.domain==='ventas'&&actor.role!=='admin')throw fail(403,'Un administrador debe vincular el responsable de este registro histórico antes de editarlo');target=c.people.find(p=>p.uid===currentOwner);if(!target)return current;}
     if(assign&&(Number(body.revision||0)!==Number(current.responsableRevision||0)||String(body.owner||'')!==String(current.responsableUid||'')))throw fail(409,'Cambió el responsable. Actualizá antes de reasignar');
     if(current.responsableUid===target.uid)return current;
     const source=originalAuthor(current,actor.domain,budgets),matches=c.people.filter(p=>p.aliases.includes(normalize(source.name))),resolvedAuthor=source.uid||(matches.length===1?matches[0].uid:null),authorUid=actor.domain==='ventas'&&!key(resolvedAuthor)?null:resolvedAuthor,canAddAuthor=actor.domain==='ventas'?!Object.hasOwn(current,'creadorOriginalUid'):!current.creadorOriginalUid;
     const original={};if(canAddAuthor&&authorUid){
      if(actor.domain!=='ventas'){original.creadorOriginalUid=authorUid;original.creadorOriginalNombre=source.name;}
      else{
       if(!authorDirectory.has(authorUid)){missingAuthor=authorUid;return;}
       const directoryName=authorDirectory.get(authorUid)?.nombre;
       if(typeof directoryName==='string'&&directoryName&&(current.creadorOriginalNombre===undefined||current.creadorOriginalNombre===directoryName)){
        original.creadorOriginalUid=authorUid;if(current.creadorOriginalNombre===undefined)original.creadorOriginalNombre=directoryName;
       }else authorReview=true;
      }
     }else if(actor.domain==='ventas'&&canAddAuthor&&(current.creadorOriginalNombre!==undefined||source.uid))authorReview=true;
     if((actor.domain==='ventas'?!Object.hasOwn(current,'creadoEn'):!current.creadoEn)&&Number.isFinite(current.ts))original.creadoEn=current.ts;
     const audit=Object.values(current.audit||{}).concat([{fecha:new Date(stamp).toISOString(),ts:stamp,usuario:actor.name,actorUid:actor.realUid,accion:assign?'Reasignación comercial':'Vinculación de identidad histórica',responsableAnterior:currentOwner||null,responsableNuevo:target.uid,...(authorReview?{autorOriginalPendiente:true}:{})}]);
     return {...current,...original,responsableUid:target.uid,responsableNombre:target.name,responsableRol:target.role,responsableRevision:Number(current.responsableRevision||0)+1,responsableActualizadoEn:stamp,audit};
    }catch(e){error=e;return;}
   },undefined,false);
   if(missingSource){if(attempt===2)throw fail(409,'Cambió el presupuesto de origen. Actualizá el registro');Object.assign(budgets,await linkedBudgets([{presupuestoFbKey:missingSource}]));continue;}
   if(missingAuthor){if(attempt===2)throw fail(409,'Cambió la autoría original. Actualizá el registro');authorDirectory.set(missingAuthor,await read('sv_chat_directorio/'+missingAuthor));continue;}
   if(error)throw error;if(!result.committed)throw fail(409,'No se pudo confirmar. Actualizá el registro');return {record:result.snapshot.val(),...(authorReview?{warnings:[{code:'SV_COMMERCIAL_AUTHOR_REVIEW',mensaje:'Se conservó la autoría histórica sin agregar una identidad que no coincide con el directorio.'}]}:{})};
   }
  }finally{if(listener)ref.off('value',listener);}
 }
 async function visibleRecords(actor,domain){const {c,records,budgets}=await recordsContext(domain,undefined,false,actor);return Object.fromEntries(Object.entries(records).filter(([,r])=>actor.role==='admin'||recordOwner(r,domain,c,budgets)===actor.uid));}
 async function authorizedRecord(actor,domain,record,c,readSource=read){
  if(!record||typeof record!=='object'||Array.isArray(record))throw fail(404,'Registro no disponible');
  const budgets=Object.create(null),source=linkedBudgetKey(record.presupuestoFbKey);
  if(actor.role!=='admin'&&domain==='ventas'&&!Object.hasOwn(record,'responsableUid')&&source)budgets[source]=await readSource('sisventas/presupuestos/'+source);
  if(actor.role!=='admin')await legacyPeople(c,Object.hasOwn(record,'responsableUid')?record:budgets[source]||record);
  if(actor.role!=='admin'&&recordOwner(record,domain,c,budgets)!==actor.uid)throw fail(404,'Registro no disponible');
  return record;
 }
 async function otMaterialRecord(actor,id,otKey){
  const seal=requestBindings.get(actor);requestBindings.delete(actor);requestContexts.delete(actor);
  if(!seal||actorBinding(actor)!==seal||actor.domain!=='ventas'||actor.viewing||actor.realUid!==actor.uid||!['admin','administrativo'].includes(actor.role)||!recordKey(id)||!recordKey(otKey)||typeof readAsUser!=='function')throw fail(403,'Sin acceso a los materiales de esta OT');
  const hash=value=>require('./labor-guard').digest(value),c=await context(actor.uid),cfg=c.permissions[actor.role]||{};
  const action=(group,name)=>typeof cfg.acciones?.[group]?.[name]==='boolean'?cfg.acciones[group][name]:actor.role==='admin';
  if(c.identities[actor.uid]?.activo!==true||c.identities[actor.uid]?.rol!==actor.role||hash(cfg)!==actor.permissionDigest||!moduleAllowed(actor.role,'ordentrabajo',c.permissions)||!moduleAllowed(actor.role,'venta',c.permissions)||!action('ot','corregirMateriales')||!action('ventas','editar'))throw fail(403,'No tenés permiso para agregar materiales a esta OT');
  const otPath='sisventas/ordenes_trabajo/'+otKey,ot=await readAsUser(otPath,actor),sale=await read('sisventas/ventas/'+id);
  if(!ot||!sale||sale.fbKey&&sale.fbKey!==id||ot.fbKey&&ot.fbKey!==otKey||ot.ventaFbKey!==id||ot.ventaKey&&ot.ventaKey!==id||ot.ventaId&&ot.ventaId!==sale.id)throw fail(409,'El vínculo entre la OT y la venta requiere revisión');
  if(actor.role!=='admin'&&['completada','completado','finalizada','finalizado','con_observaciones','cerrada','cerrado','terminada','terminado'].includes(String(ot.estado||'').toLowerCase()))throw fail(403,'Sólo el administrador puede corregir una OT completada');
  const claimKey=ot.reclamoKey||ot.reclamoFbKey;let claim=null;
  if(ot.origen==='reclamo'||claimKey){
   if(!recordKey(claimKey))throw fail(409,'Falta verificar el reclamo de origen');
   claim=await readAsUser('sisventas/reclamos/'+claimKey,actor);
   if(!claim||claim.fbKey&&claim.fbKey!==claimKey||[ot.reclamoKey,ot.reclamoFbKey,sale.reclamoKey,sale.reclamoFbKey].filter(v=>v!==undefined&&v!==null&&v!=='').some(v=>v!==claimKey)||[claim.ventaFbKey,claim.ventaKey].filter(v=>v!==undefined&&v!==null&&v!=='').some(v=>v!==id)||(claim.ventaFbKey||claim.ventaKey)!==id||claim.otKey!==otKey||claim.otFbKey&&claim.otFbKey!==otKey||(sale.reclamoKey||sale.reclamoFbKey)!==claimKey)throw fail(409,'Los vínculos del reclamo requieren revisión');
  }else if((sale.otKey||sale.otFbKey)!==otKey)throw fail(409,'La venta no acredita esta OT');
  const [freshOT,freshSale,freshCfg,freshProfile,freshClaim]=await Promise.all([readAsUser(otPath,actor),read('sisventas/ventas/'+id),read('sv_permisos/'+actor.role),read('sv_chat_roles/'+actor.uid),claimKey?readAsUser('sisventas/reclamos/'+claimKey,actor):null]);
  if(hash(freshOT)!==hash(ot)||hash(freshSale)!==hash(sale)||hash(freshCfg||{})!==hash(cfg)||freshProfile?.activo!==true||freshProfile.rol!==actor.role||hash(freshClaim)!==hash(claim))throw fail(409,'La OT, la venta o tus permisos cambiaron. Volvé a abrir el formulario');
  return {record:{...sale,fbKey:id},projection:'ot-material-origin-v1'};
 }
 async function assertRecord(actor,domain,id){
  if(!['ventas','presupuestos'].includes(domain)||!recordKey(id))throw fail(404,'Registro no disponible');
  // Comprobar una ficha no necesita construir todo el listado comercial.
  // El contexto se relee por operación; no se reutiliza una autorización vieja.
  const results=await Promise.allSettled([context(scopedReads?actor.uid:undefined),read('sisventas/'+domain+'/'+id)]);
  const failure=results.find(result=>result.status==='rejected');if(failure)throw failure.reason;
  const [c,record]=results.map(result=>result.value);
  assertReadContext(actor,domain,c);
  return authorizedRecord(actor,domain,record,c);
 }
 async function selectedRecords(actor,domain,ids,c,asUser=false,pointRead=read){
  if(!['ventas','presupuestos'].includes(domain)||!Array.isArray(ids))throw fail(404,'Registros no disponibles');
  const selected=[...new Set(ids.filter(recordKey))],result=Object.create(null);
  if(!selected.length)return result;
  // Un contexto fresco para este conjunto exacto, nunca para otra operación.
  assertReadContext(actor,domain,c);let cursor=0,error;
  // Una sola promesa por origen en este lote de lectura. Nunca entre solicitudes
  // ni para originales que se usan como evidencia de cobros.
  const sources=new Map();
  function readSource(path){
   if(!sources.has(path))sources.set(path,read(path));
   return sources.get(path);
  }
  await Promise.all(Array.from({length:Math.min(6,selected.length)},async()=>{
   while(!error&&cursor<selected.length){
    const id=selected[cursor++];
    try{const path='sisventas/'+domain+'/'+id,original=asUser?await readAsUser(path,actor):await pointRead(path);result[id]=await authorizedRecord(actor,domain,original,c,asUser?read:readSource);if(asUser)authorizedOriginals.set(result[id],{actor,domain,id,binding:actorBinding(actor),hash:require('./labor-guard').digest(result[id])});}
    catch(e){if(e.statusCode!==404)error=e;}
   }
  }));
  if(error)throw error;
  return result;
 }
 async function visibleRecordsByIds(actor,domain,ids){
  if(!['ventas','presupuestos'].includes(domain)||!Array.isArray(ids))throw fail(404,'Registros no disponibles');
  if(!ids.some(recordKey))return Object.create(null);
  // Sólo la ficha individual de una petición autenticada por esta instancia.
  // Solapar las dos lecturas como assertRecord. Validar el contexto fresco
  // antes de procesar el original. No reutilizar autorización ni datos.
  const budgetGet=domain==='presupuestos'&&budgetGets.get(actor)===ids[0];
  if(domain==='presupuestos')budgetGets.delete(actor);
  if((domain==='ventas'||budgetGet)&&ids.length===1&&actor.domain===domain&&requestContexts.has(actor)&&requestBindings.get(actor)===actorBinding(actor)){
   const id=ids[0];
   const [fresh,point]=await Promise.allSettled([context(scopedReads?actor.uid:undefined),read('sisventas/'+domain+'/'+id)]);
   if(fresh.status==='rejected')throw fresh.reason;
   return selectedRecords(actor,domain,[id],fresh.value,false,async()=>{
    if(point.status==='rejected')throw point.reason;
    return point.value;
   });
  }
  return selectedRecords(actor,domain,ids,await context(scopedReads?actor.uid:undefined));
 }
 // Only an actor just issued by this exact authorizer can consume its private
 // context once. No client flag, serialized actor or cross-request cache.
 async function readAuthorizedRecordsByIds(actor,domain,ids){
  const c=requestContexts.get(actor),seal=requestBindings.get(actor);
  requestContexts.delete(actor);requestBindings.delete(actor);
  if(!c||!seal||domain!==actor.domain||actorBinding(actor)!==seal||typeof readAsUser!=='function')throw fail(403,'La autorización de esta consulta ya no está disponible');
  return selectedRecords(actor,domain,ids,c,true);
 }

 function consumeAuthorizedRecordRead(actor,domain,id,record){
  const proof=authorizedOriginals.get(record);authorizedOriginals.delete(record);
  if(!proof||proof.actor!==actor||proof.domain!==domain||proof.id!==id||proof.binding!==actorBinding(actor)||proof.hash!==require('./labor-guard').digest(record))throw fail(403,'Falta la lectura autorizada original de esta consulta');
  return {path:'sisventas/'+domain+'/'+id,record:structuredClone(record)};
 }

 return {authorize,list,options,otMaterialRecord,assign:(a,b)=>mutate(a,b,true),prepare:(a,b)=>mutate(a,b,false),visibleRecords,assertRecord,visibleRecordsByIds,readAuthorizedRecordsByIds,consumeAuthorizedRecordRead};
}
module.exports={createCommercialOwnership,moduleAllowed,eligible,profiles,owner,ownerSource,recordOwner,linkedBudgetKey,originalAuthor,validateCommercialActor};
