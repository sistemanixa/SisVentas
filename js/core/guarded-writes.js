(function(root){
  'use strict';
  function canonical(value) {
    if (value == null) return 'null';
    if (Array.isArray(value)) return '['+value.map(canonical).join(',')+']';
    if (typeof value === 'object') return '{'+Object.keys(value).filter(k=>value[k]!==undefined).sort().map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}';
    return JSON.stringify(value);
  }
  function equal(a,b){return canonical(a)===canonical(b);}
  function conflict(){const e=new Error('La versión guardada cambió. Conservá tus cambios y revisá la versión guardada antes de continuar.');e.code='SV_CONFLICT';return e;}
  function merge(current,baseline,changes){
    if(!current || !baseline)return undefined;
    const next=Object.assign({},current);
    for(const key of Object.keys(changes)){
      if(key==='fbKey'||changes[key]===undefined)continue;
      if(equal(changes[key],baseline[key]))continue;
      if(!equal(current[key],baseline[key])&&!equal(current[key],changes[key]))return undefined;
      if(changes[key]===null)delete next[key];else next[key]=changes[key];
    }
    return next;
  }
  // Una captura por intento. Las verificaciones posteriores son locales.
  const browserEntry=!!root.document?.currentScript;
  function captureSession(){
    if(root.SVV4Session){
      const session=root.SVV4Session.bind(root),actor=session.capture();
      const active=()=>!actor.viewing&&session.current(actor);
      const check=()=>{if(!active())throw Object.assign(Error('La sesión cambió. Volvé a abrir el registro.'),{code:'SV_SESSION_CHANGED'});};
      check();
      return {db:root.fbDB,active,check};
    }
    if(browserEntry)throw Error('Recargá la aplicación para iniciar la sesión de guardado.');
    // Ejecución sin carga por etiqueta script de consumidores independientes.
    const db=root.fbDB,user=root.fbAuth?.currentUser,uid=root.currentUserUid,role=root.currentRole;
    const epoch=root._svOperacionesSesionEpoch,revision=root.PERMISOS_ROLES?.[role]?.indiceRevision;
    const active=()=>!!uid&&!!user&&user.uid===uid&&root.fbAuth?.currentUser===user&&
      root.currentUserUid===uid&&root.currentRole===role&&root.fbDB===db&&
      root._svOperacionesSesionEpoch===epoch&&root.PERMISOS_ROLES?.[role]?.indiceRevision===revision&&
      !root._impersonacionOriginal;
    const check=()=>{if(!active())throw Object.assign(Error('La sesión cambió. Volvé a abrir el registro.'),{code:'SV_SESSION_CHANGED'});};
    check();
    return {db,active,check};
  }
  const pending=new Map();
  async function transact(path,transform,verifyConflict,remove=false,holdAgenda=false,beforeSend,review,saleOriginal){
    const session=captureSession();
    if(!session.db||typeof root.fbRunTransaction!=='function')throw new Error('No hay conexión segura para guardar');
    const id=String(path).replace(/^\/+|\/+$/g,'');
    if(pending.get(id)?.active())throw Object.assign(Error('Ya se está guardando este registro.'),{code:'SV_SAVE_PENDING'});
    pending.set(id,session);
    let stop;
    try{
      const ref=root.fbRef(session.db,path);
      // El SDK puede iniciar la transacción con una caché vacía.
      if(holdAgenda&&typeof root.fbOnValue==='function'){
        // Mantener la lectura puntual hasta el acuse evita perder la caché al finalizar get().
        let timer;
        try{
          await new Promise((resolve,reject)=>{
            timer=setTimeout(()=>reject(conflict()),15000);
            stop=root.fbOnValue(ref,()=>resolve(),reject);
          });
        }finally{clearTimeout(timer);}
      }else if(!saleOriginal)await root.fbGet(ref);
      session.check();
      const apply=current=>session.active()?transform(current):undefined;
      // La comprobación local acompaña al callback, nunca a los datos de Firebase.
      if(beforeSend!==undefined){
        if(typeof beforeSend!=='function'||beforeSend()!==true)throw conflict();
        Object.defineProperty(apply,'svBeforeSend',{value:beforeSend});
      }
      if(saleOriginal)Object.defineProperty(apply,'svSaleOriginal',{value:saleOriginal});
      const result=await root.fbRunTransaction(ref,apply,{applyLocally:false});
      if(result.committed)return result;
      session.check();
      if(saleOriginal||!verifyConflict)throw conflict();
      // Una caché desactualizada puede abortar localmente. Verificar la misma base
      // mediante ETag sólo ante un aborto definitivo, nunca ante respuesta incierta.
      let observed;
      const verified=await restTransaction(ref,review?current=>{observed=snapshot(current);return apply(current);}:apply,remove);
      if(!verified.committed&&review&&observed){
        session.check();
        const reviewed=await review(observed);
        session.check();
        if(reviewed){
          const guarded=current=>session.active()?reviewed(current):undefined;
          if(beforeSend)Object.defineProperty(guarded,'svBeforeSend',{value:beforeSend});
          const retry=await restTransaction(ref,guarded,remove);
          if(retry.committed)return retry;
        }
      }
      if(!verified.committed){session.check();throw conflict();}
      return verified;
    }finally{if(pending.get(id)===session)pending.delete(id);if(typeof stop==='function')stop();}
  }
  const snapshot=value=>typeof structuredClone==='function'?structuredClone(value):JSON.parse(JSON.stringify(value));
  // Firebase omite nodos vacíos, incluso dentro de los renglones.
  function persisted(value){
    if(!value||typeof value!=='object')return value;
    const out=Array.isArray(value)?[]:{};
    for(const [key,item] of Object.entries(value)){
      const child=persisted(item);
      if(child!=null)out[key]=child;
    }
    return Object.keys(out).length?out:null;
  }
  function reviewBudget(base,current,next,uid){
    if(!uid||!base?.id||!current||!next||current.id!==base.id||next.id!==current.id||typeof root.svConfirm!=='function'||
       root.currentRole!=='admin'||root.fbAuth?.currentUser?.uid!==uid||
       current.aprobadoUid!==uid||next.aprobadoUid!==uid||current.estado!=='aprobado_int'||
       next.estado!==current.estado||base.estado!==current.estado||current.ventaId||next.ventaId||
       !Number.isFinite(current.total)||!Number.isFinite(next.total)||
       !Array.isArray(current.items)||!Array.isArray(next.items)||
       !equal(base.audit,current.audit)||!Array.isArray(next.audit)||
       !equal(next.audit.slice(0,current.audit?.length||0),current.audit||[]))return false;
    // Sólo se ofrece sustituir el contenido comercial revisado en pantalla.
    const editable=new Set(['items','subtotal','descuento','descuentoGeneral','descuentoPct','descuentoAmt','iva','conIva','total','tituloSolucion','observaciones','vence','autorizacionDescuento','aprobadoEn','aprobadoPor','aprobadoUid']);
    const diff=[...new Set([...Object.keys(base),...Object.keys(current)])].filter(k=>!equal(base[k],current[k]));
    if(!diff.length||diff.some(k=>!editable.has(k)||!Object.hasOwn(next,k)))return false;
    const lines=n=>n===1?'1 renglón':n+' renglones';
    const money=n=>n.toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2});
    return Promise.resolve(root.svConfirm('Hay una versión aprobada con tu cuenta por $'+money(current.total)+' ('+lines(current.items.length)+'). ¿Reemplazarla por la edición abierta de $'+money(next.total)+' ('+lines(next.items.length)+')? Si cancelás, seguís editando.',{titulo:'Revisar presupuesto',textoAceptar:'Guardar mi edición',textoCancelar:'Seguir editando'})).then(ok=>{
      if(ok!==true)throw Object.assign(conflict(),{budgetReviewCancelled:true});
      return true;
    });
  }
  async function save(path,baseline,changes,requireUnchanged,options){
    const ignoreUpdated=options?.ignoreUpdatedTimestamp===true && /^sv_listas_paraguay\/[^/]+\/[^/]+$/.test(path);
    const budget=requireUnchanged&&/^sisventas\/presupuestos\/[^/]+$/.test(path);
    const comparable=value=>{const copy=Object.assign({},value);delete copy.fbKey;if(ignoreUpdated)delete copy.actualizadoEn;return budget?persisted(copy):copy;};
    const base=snapshot(baseline),draft=snapshot(changes);
    const reuse=requireUnchanged&&/^sisventas\/ventas\/[^/]+$/.test(path)&&
      options?.saleOriginal?.responsableUid&&!options.saleOriginal.fbKey&&
      root.SVLaborWrites?.acceptsSaleOriginal?.()&&equal(baseline,options.saleOriginal);
    const result=await transact(path,current=>{
      if(requireUnchanged&&(!current||!equal(comparable(current),comparable(base))))return undefined;
      return merge(current,ignoreUpdated?{...base,actualizadoEn:current?.actualizadoEn}:base,draft);
    },true,false,false,options?.beforeSend,budget?async observed=>{
      const reviewed=comparable(observed);
      if(!await reviewBudget(comparable(base),reviewed,draft,root.currentUserUid))return null;
      return current=>equal(comparable(current),reviewed)?merge(current,reviewed,draft):undefined;
    }:undefined,reuse?snapshot(options.saleOriginal):undefined);
    return result.snapshot?result.snapshot.val():result.value;
  }
  async function conditionalUpdate(path,validate,updates,beforeSend){
    const fields=snapshot(updates);
    return transact(path,current=>{
      if(!current||!validate(current))return undefined;
      const next=JSON.parse(JSON.stringify(current));
      for(const [key,value] of Object.entries(fields)){
        const parts=key.split('/');
        if(parts.some(p=>!p||['__proto__','prototype','constructor'].includes(p)))throw new Error('Ruta inválida');
        const field=parts.pop();let target=next;
        for(const part of parts)target=target[part]||(target[part]={});
        if(value===null)delete target[field];else target[field]=value;
      }
      return next;
    },false,false,false,beforeSend);
  }

  async function independent(path,record,allowed,remove){
    const route=/^\/?sisventas\/(agenda|presupuestos|kits)\/([^/.#$\[\]\x00-\x1f\x7f]{1,160})$/.exec(path);
    const budget=route?.[1]==='presupuestos';
    if(!route||(budget||route[1]==='kits')&&!remove||!budget&&!/^[-_a-zA-Z0-9]{1,160}$/.test(route[2])||
       ['__proto__','constructor','prototype'].includes(route[2])||!record||typeof record!=='object'||Array.isArray(record)||
       (record.fbKey!==undefined&&record.fbKey!==route[2])||
       (budget&&['_svPagedSummary','_svListSummary','_svPagedCollectionRecord','_svPageRow'].some(key=>record[key]))||typeof allowed!=='function')
      throw new Error('Revisá el registro y sus permisos antes de guardar.');
    if(budget && remove && (record.estado==='convertido' ||
       ['ventaFbKey','ventaGeneradaFbKey','ventaId','ventaGeneradaId'].some(k=>record[k]!=null&&record[k]!=='')))
      throw Object.assign(Error('No se puede eliminar un presupuesto vinculado a una venta.'),{code:'SV_BUDGET_LINKED'});
    const data=snapshot(record);
    delete data.fbKey;
    if(!Object.keys(data).some(k=>data[k]!=null))throw Error('Faltan datos del registro.');
    const denied=()=>Object.assign(Error('No tenés permiso para esta operación.'),{code:'SV_DENIED'});
    let refused=false;
    const result=await transact(path,current=>{
      if(allowed(snapshot(current))!==true){refused=true;return undefined;}
      if(remove)return current&&equal(current,data)?null:undefined;
      return current===null?data:undefined;
    },budget,budget,remove&&route[1]==='agenda',budget&&remove?()=>allowed(snapshot(data))===true:undefined).catch(err=>{
      if(refused&&err.code==='SV_CONFLICT')throw denied();
      throw err;
    });
    return {committed:result.committed};
  }
  const createRecord=(path,record,allowed)=>independent(path,record,allowed,false);
  const removeRecord=(path,baseline,allowed)=>independent(path,baseline,allowed,true);
  function errorMessage(error){
    return /disconnect|network|failed to fetch|abort|timeout/i.test(String(error?.message||error))
      ? 'Se interrumpió la conexión. No se pudo confirmar la operación. Conservá esta ventana y verificá el estado antes de reintentar.'
      : String(error?.message||'No se pudo completar la operación.');
  }
  // Las operaciones entre ventas y listas necesitan una única escritura condicional.
  // El SDK corta escrituras de más de 16 MB; REST admite hasta 256 MB y preserva
  // concurrencia con ETag. Reservar esto para aplicar/cancelar, nunca para borradores.
  async function restTransaction(ref, transform, remove=false){
    const {check:checkSession}=captureSession();
    if(root.SVOperationalWrites?.intersects(ref))return root.SVOperationalWrites.transaction(ref,transform);
    if(root.SVLaborWrites?.intersects(ref))return root.SVLaborWrites.restTransaction(ref,transform);
    if(root.SVRecordListWrites?.intersects(ref))return root.SVRecordListWrites.transaction(ref,transform);
    const user=root.fbAuth.currentUser;
    const token=await user.getIdToken();
    const url=new URL(ref.toString().replace(/\/$/,'')+'.json');
    url.searchParams.set('auth',token);
    for(let attempt=0;attempt<2;attempt++){
      checkSession();
      const response=await root.fetch(url.href,{headers:{'X-Firebase-ETag':'true'},cache:'no-store',signal:AbortSignal.timeout(90000)});
      if(!response.ok)throw new Error('No se pudo leer la preparación. Revisá la conexión y los permisos.');
      const etag=response.headers.get('etag');
      if(!etag)throw new Error('No se pudo verificar la versión de los datos. Reintentá.');
      const value=await response.json();
      checkSession();
      const next=transform(value);
      if(next===undefined)return {committed:false};
      if((next===null&&!remove)||(next!==null&&typeof next!=='object'))throw new Error('La operación no produjo datos válidos.');
      const body=JSON.stringify(next);
      if(new TextEncoder().encode(body).byteLength>128*1024*1024)throw new Error('La operación requiere procesamiento del servidor. No se guardaron cambios.');
      checkSession();
      // Las escrituras condicionales deben conservar la respuesta normal.
      const write=await root.fetch(url.href,{method:'PUT',headers:{'if-match':etag,'Content-Type':'application/json'},body,signal:AbortSignal.timeout(90000)});
      if(write.ok)return {committed:true,value:await write.json().catch(()=>null)};
      if(write.status===412){url.searchParams.delete('print');continue;}
      if(write.status===401||write.status===403)throw new Error('No tenés permiso para completar esta operación.');
      const detail=await write.json().catch(()=>({}));
      console.warn('[GuardedWrite]',write.status,String(detail.error||'').slice(0,200));
      throw new Error('No se pudo confirmar la operación (HTTP '+write.status+'). Verificá el estado antes de reintentar.');
    }
    throw conflict();
  }
  const api={equal,merge,createRecord,removeRecord,save,conditionalUpdate,conflict,restTransaction:(ref,transform)=>restTransaction(ref,transform),errorMessage};
  if(typeof module!=='undefined')module.exports=api;
  root.SVGuardedWrites=api;
})(typeof window==='undefined'?globalThis:window);
