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
    const budget=requireUnchanged&&/^sisventas\/presupuestos\/[^/]+$/.test(path);
    const ignoreUpdated=options?.ignoreUpdatedTimestamp===true && /^sv_listas_paraguay\/[^/]+\/[^/]+$/.test(path);
    const comparable=value=>{const copy=Object.assign({},value);delete copy.fbKey;if(ignoreUpdated)delete copy.actualizadoEn;return budget?persisted(copy):copy;};
    const mergeCurrent=current=>merge(current,ignoreUpdated?{...baseline,actualizadoEn:current?.actualizadoEn}:baseline,changes);
    if(!root.fbDB||typeof root.fbRunTransaction!=='function')throw new Error('No hay conexión segura para guardar');
    // Precargar evita abortar una transacción por la primera llamada con caché vacía.
    const ref=root.fbRef(root.fbDB,path);
    const uid=root.currentUserUid,user=root.fbAuth?.currentUser,role=root.currentRole;
    const sessionChanged=()=>uid!==root.currentUserUid||user!==root.fbAuth?.currentUser||role!==root.currentRole;
    const reuse=requireUnchanged&&/^sisventas\/ventas\/[^/]+$/.test(path)&&
      options?.saleOriginal?.responsableUid&&!options.saleOriginal.fbKey&&
      root.SVLaborWrites?.acceptsSaleOriginal?.()&&equal(baseline,options.saleOriginal);
    if(!reuse)await root.fbGet(ref);
    if(sessionChanged())throw conflict();
    const apply=current=>{
      if(sessionChanged())return undefined;
      if(requireUnchanged){
        const original=comparable(baseline);
        const latest=comparable(current);
        if(!current||!equal(latest,original))return undefined;
      }
      return mergeCurrent(current);
    };
    if(reuse)Object.defineProperty(apply,'svSaleOriginal',{value:options.saleOriginal});
    const result=await root.fbRunTransaction(ref,apply,{applyLocally:false});
    if(!result.committed){
      if(reuse)throw conflict();
      if(sessionChanged())throw conflict();
      // El primer callback también puede contener una caché antigua NO nula.
      // Abortar localmente no prueba que otro editor haya cambiado el servidor.
      // Verificar allí la MISMA base y confirmar con ETag, sin reemplazar la base
      // por los valores nuevos ni sobrescribir modificaciones concurrentes.
      let observed;
      const verified=await restTransaction(ref,current=>{
        if(requireUnchanged){
          const original=comparable(baseline);
          const latest=comparable(current);
          if(!current||!equal(latest,original)){observed=current;return undefined;}
        }
        return mergeCurrent(current);
      });
      if(!verified.committed&&budget&&observed&&!sessionChanged()){
        const reviewed=comparable(observed);
        const allowed=await reviewBudget(comparable(baseline),reviewed,changes,uid);
        if(allowed===true&&!sessionChanged()){
          const retry=await restTransaction(ref,current=>{
            if(sessionChanged()||!equal(comparable(current),reviewed))return undefined;
            return merge(current,reviewed,changes);
          });
          if(retry.committed)return retry.value;
        }
      }
      if(!verified.committed)throw conflict();
      return verified.value;
    }
    return result.snapshot.val();
  }
  async function conditionalUpdate(path,validate,updates){
    if(!root.fbDB||typeof root.fbRunTransaction!=='function')throw new Error('No hay conexión segura para guardar');
    const ref=root.fbRef(root.fbDB,path);
    const uid=root.currentUserUid;
    await root.fbGet(ref);
    if(uid!==root.currentUserUid)throw conflict();
    const result=await root.fbRunTransaction(ref,current=>{
      if(uid!==root.currentUserUid||!current||!validate(current))return undefined;
      const next=JSON.parse(JSON.stringify(current));
      for(const [key,value] of Object.entries(updates)){
        const parts=key.split('/');
        if(parts.some(p=>!p||['__proto__','prototype','constructor'].includes(p)))throw new Error('Ruta inválida');
        const field=parts.pop();let target=next;
        for(const part of parts)target=target[part]||(target[part]={});
        if(value===null)delete target[field];else target[field]=value;
      }
      return next;
    },{applyLocally:false});
    if(!result.committed)throw conflict();
    return result;
  }

  function errorMessage(error){
    return /disconnect|network|failed to fetch|abort|timeout/i.test(String(error?.message||error))
      ? 'Se interrumpió la conexión. No se pudo confirmar la operación. Conservá esta ventana y verificá el estado antes de reintentar.'
      : String(error?.message||'No se pudo completar la operación.');
  }
  // Las operaciones entre ventas y listas necesitan una única escritura condicional.
  // El SDK corta escrituras de más de 16 MB; REST admite hasta 256 MB y preserva
  // concurrencia con ETag. Reservar esto para aplicar/cancelar, nunca para borradores.
  async function restTransaction(ref, transform){
    if(root.SVOperationalWrites?.intersects(ref))return root.SVOperationalWrites.transaction(ref,transform);
    if(root.SVLaborWrites?.intersects(ref))return root.SVLaborWrites.restTransaction(ref,transform);
    if(root.SVRecordListWrites?.intersects(ref))return root.SVRecordListWrites.transaction(ref,transform);
    const user=root.fbAuth?.currentUser,uid=root.currentUserUid,role=root.currentRole;
    if(!user||user.uid!==uid)throw new Error('La sesión cambió. Volvé a ingresar.');
    const token=await user.getIdToken();
    const url=new URL(ref.toString().replace(/\/$/,'')+'.json');
    url.searchParams.set('auth',token);
    const checkSession=()=>{if(root.currentUserUid!==uid||root.fbAuth.currentUser!==user||root.currentRole!==role)throw new Error('La sesión cambió. Volvé a ingresar.');};
    for(let attempt=0;attempt<2;attempt++){
      checkSession();
      const response=await root.fetch(url.href,{headers:{'X-Firebase-ETag':'true'},cache:'no-store',signal:AbortSignal.timeout(90000)});
      if(!response.ok)throw new Error('No se pudo leer la preparación. Revisá la conexión y los permisos.');
      const etag=response.headers.get('etag');
      if(!etag)throw new Error('No se pudo verificar la versión de los datos. Reintentá.');
      const next=transform(await response.json());
      if(next===undefined)return {committed:false};
      if(!next||typeof next!=='object')throw new Error('La operación no produjo datos válidos.');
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
  const api={equal,merge,save,conditionalUpdate,conflict,restTransaction,errorMessage};
  if(typeof module!=='undefined')module.exports=api;
  root.SVGuardedWrites=api;
})(typeof window==='undefined'?globalThis:window);
