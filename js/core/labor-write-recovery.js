(function(root,factory){
 'use strict';const create=factory();
 if(typeof module==='object'&&module.exports)module.exports={create};
 if(root&&!root.SVLaborWriteRecovery)root.SVLaborWriteRecovery=create(root);
})(typeof window==='object'?window:null,function(){
 'use strict';const STORAGE_KEY='sisventas:labor-write-attempts:v1';
 const fail=(code,message)=>Object.assign(Error(message),{code});
 return function create(root){
  const attempts=new Map(),removed=new Set();let loadedUid=null,checking=false,layer=null,previousFocus=null,restoreScroll=null,keyboard=null,focusin=null;
  // La clave histórica corresponde a la única base usada antes de v4.
  const databaseURL=()=>root.fbDB?.app?.options?.databaseURL||root.fbApp?.options?.databaseURL;
  function storageKey(){
   const url=databaseURL();
   if(!url)return STORAGE_KEY;
   const invalid=()=>fail('SV_LABOR_SESSION','Revisá la conexión con la base de datos.');
   let ref;try{ref=new URL(url);}catch(_){throw invalid();}
   if(!['http:','https:'].includes(ref.protocol)||ref.username||ref.password||ref.search||ref.hash||ref.pathname!=='/')throw invalid();
   return ref.origin==='https://nixa-sisventas-default-rtdb.firebaseio.com'?STORAGE_KEY:STORAGE_KEY+':'+ref.origin;
  }
  let scope=null,owner=null;
  function capture(){
   const auth=root.fbAuth?.currentUser,user=uid(),role=root.currentRole,epoch=root._svOperacionesSesionEpoch;
   const revision=root.PERMISOS_ROLES?.[role]?.indiceRevision,view=root._impersonacionOriginal;
   const db=root.fbDB,url=databaseURL();
   return ()=>auth===root.fbAuth?.currentUser&&user===uid()&&role===root.currentRole&&
    revision===root.PERMISOS_ROLES?.[role]?.indiceRevision&&epoch===root._svOperacionesSesionEpoch&&
    view===root._impersonacionOriginal&&db===root.fbDB&&url===databaseURL();
  }
  function uid(){return root.currentUserUid&&root.fbAuth?.currentUser?.uid===root.currentUserUid?root.currentUserUid:null;}
  // Sólo orienta después de un recibo rechazado. Nunca decide el resultado.
  const reasons=Object.freeze({
   inventory:'El inventario requiere conciliación',
   consumption:'El recibo de consumo requiere conciliación',
   reservation:'Los recibos exceden su reserva',
   insufficient:'Los recibos exceden el inventario',
   unsupported:'La confirmación no tiene respaldo de inventario',
   mismatch:'La confirmación no corresponde al estado del material',
   source:'Una fuente de la OT cambió. Volvé a abrirla.',
   linked:'La OT, la venta o sus visitas cambiaron. Volvé a abrirla.',
   pending:'Falta registrar la entrega o rendición de materiales.',
   historic:'El material histórico necesita entrega y consumo verificados.',
   returned:'Las devoluciones requieren recepción administrativa.',
   changed:'La OT cambió. Volvé a abrirla.',
   summary:'El resumen de la OT requiere actualizarse.',
   closed:'La OT ya está cerrada.',
   checks:'Falta completar el checklist.',
   materials:'Hay materiales pendientes de confirmar o registrar.',
   custody:'Revisá la entrega y la rendición de materiales.',
   stock:'Revisá la confirmación de stock de la OT.',
   review:'Revisá los materiales de la OT.',
   difference:'La instalación requiere confirmación de Administración por diferencia de stock.',
   link:'El vínculo de la OT con la venta requiere revisión.',
   approval:'Seleccioná la conformidad del cliente.',
   length:'El texto del acta supera el espacio disponible.'
  });
  function closeReason(error){
   const known=Object.keys(reasons).find(k=>reasons[k]===error.message);
   if(known)return known;
   if(error.code==='SV_OT_STOCK_CONFIRMATION')return 'stock';
   if(error.code==='SV_OT_MATERIAL_REVIEW')return 'review';
  }
  function validReason(h){
   const age=Date.now()-h?.at;
   return typeof h?.code==='string'&&Object.hasOwn(reasons,h.code)&&Number.isSafeInteger(h.at)&&
    age>=0&&age<30*60*1000&&typeof h.binding==='string'&&/^[a-f0-9]{64}$/.test(h.binding);
  }
  async function reasonBinding({uid,id,digest},code,at){
   try{
    const role=root.currentRole,revision=root.PERMISOS_ROLES?.[role]?.indiceRevision;
    if(!role||!Number.isSafeInteger(revision)||revision<1||!databaseURL())return null;
    return await root.SVLaborWrites.hash(['ot-close-v1',storageKey(),uid,id,digest,role,revision,code,at]);
   }catch(_){return null;}
  }
  function metadataRow({uid,id,digest,paymentView,paymentRole,paymentConfirmed,paymentCount,otReason:h}){
   const row={uid,id,digest};
   if(paymentView!==undefined){
    row.paymentView=paymentView;row.paymentRole=paymentRole;row.paymentCount=paymentCount;
    if(paymentConfirmed===true)row.paymentConfirmed=true;
   }
   if(validReason(h))row.otReason={code:h.code,at:h.at,binding:h.binding};
   return row;
  }
  const metadata=()=>[...attempts.values()].map(metadataRow);
  const storageId=attempt=>JSON.stringify([attempt.uid,attempt.id]);
  function stored(){let rows=[];try{rows=JSON.parse(root.sessionStorage.getItem(scope||storageKey())||'[]');}catch(_){return[];}return Array.isArray(rows)?rows.filter(a=>typeof a?.uid==='string'&&a.uid.length>0&&a.uid.length<=128&&/^[a-zA-Z0-9_-]{8,160}$/.test(a.id||'')&&/^[a-f0-9]{64}$/.test(a.digest||'')).map(metadataRow):[];}
  function persist(required=false){try{const all=new Map(stored().filter(a=>!removed.has(storageId(a))).map(a=>[storageId(a),a]));for(const a of metadata())all.set(storageId(a),a);if(all.size)root.sessionStorage.setItem(scope||storageKey(),JSON.stringify([...all.values()]));else root.sessionStorage.removeItem(scope||storageKey());removed.clear();}catch(error){if(required)throw fail('SV_LABOR_RECOVERY_STORAGE','No se pudo preparar el guardado. Reintentá.');}}
  function pending(){if(!owner?.()||root._impersonacionOriginal)return;const current=uid();return [...attempts.values()].find(attempt=>attempt.uid===current&&attempt.status!=='sending');}
  function state(){const attempt=pending();return attempt?{uid:attempt.uid,id:attempt.id,digest:attempt.digest,...(checking?.paymentView!==undefined?{paymentView:true}:{}),status:checking?'checking':attempt.paymentConfirmed?'confirmedWithoutView':'unknown',count:[...attempts.values()].filter(a=>a.uid===attempt.uid&&a.status!=='sending').length}:null;}
  function render(){
   const current=state(),document=root.document;
   if(!current){
    layer?.remove();layer=null;document?.removeEventListener?.('keydown',keyboard,true);document?.removeEventListener?.('focusin',focusin,true);keyboard=null;focusin=null;
    restoreScroll?.();restoreScroll=null;root.svSincronizarPilaModales?.();
    if(previousFocus?.isConnected)previousFocus.focus?.({preventScroll:true});previousFocus=null;return;
   }
   if(!document?.createElement||!document.body)return;
   if(!layer){
    previousFocus=document.activeElement;
    layer=document.createElement('section');layer.id='sv-labor-write-recovery';layer.className='modal-overlay open sv-labor-write-recovery';
    layer.setAttribute('data-sv-modal-behavior','compact');
    layer.setAttribute('role','alertdialog');layer.setAttribute('aria-modal','true');layer.setAttribute('aria-label','Confirmación del guardado');layer.setAttribute('aria-describedby','sv-labor-recovery-status');
    layer.style.cssText='position:fixed;inset:0;z-index:2147483000;display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr);place-items:center!important;padding:16px;box-sizing:border-box;pointer-events:auto;background:rgba(0,0,0,.64);overscroll-behavior:contain';
    const card=document.createElement('div');card.className='sv-data-status';card.style.cssText='pointer-events:auto;width:min(480px,100%);min-width:0;max-height:calc(100dvh - 32px);overflow:auto;padding:24px;margin:0;align-items:center;text-align:center;border:1px solid var(--border,#34425c);border-radius:14px;background:var(--bg2,#111c2e);color:var(--text,#eef0f5);box-sizing:border-box;box-shadow:0 12px 36px #0007';
    card.tabIndex=-1;card.style.overscrollBehavior='contain';
    const message=document.createElement('p');message.id='sv-labor-recovery-status';message.setAttribute('role','status');message.setAttribute('aria-live','polite');
    const button=document.createElement('button');button.type='button';button.className='btn btn-primary';button.style.cssText='align-self:center;background:#f0f2f5;color:#161b24;border:1px solid #f0f2f5;border-radius:8px;padding:10px 16px;font:inherit;font-weight:600;cursor:pointer';button.textContent='Consultar operación';const opened=owner;
    button.onclick=()=>layer?._button===button&&opened===owner&&opened()?check().catch(()=>{}):undefined;
    card.append(message,button);layer.append(card);
    layer._message=message;layer._button=button;layer._card=card;
    const overflow=document.body.style.overflow,htmlOverflow=document.documentElement?.style.overflow;
    document.body.style.overflow='hidden';if(document.documentElement)document.documentElement.style.overflow='hidden';
    restoreScroll=()=>{document.body.style.overflow=overflow;if(document.documentElement)document.documentElement.style.overflow=htmlOverflow;};
    const focus=()=>{(button.disabled?card:button).focus?.({preventScroll:true});};
    keyboard=event=>{if(!layer)return;if(event.key==='Tab'||event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation?.();if(event.key==='Tab')focus();}};
    focusin=event=>{if(layer&&!layer.contains(event.target))focus();};
    document.addEventListener?.('keydown',keyboard,true);document.addEventListener?.('focusin',focusin,true);
    layer.addEventListener?.('click',event=>{event.stopPropagation();if(event.target===layer){event.preventDefault();focus();}});
    layer.addEventListener?.('touchmove',event=>{if(!card.contains(event.target))event.preventDefault();},{passive:false});
   }
   // A view may have removed the layer or closed its native dialog while the
   // durable attempt remains unknown. Re-present that same layer in a live host;
   // never recreate or resend the financial attempt to repair its presentation.
   const native=Array.from(document.querySelectorAll?.('dialog[open]')||[]).filter(node=>node.matches?.(':modal')).pop(),host=native||document.body;
   const moved=layer.parentNode!==host||!layer.isConnected;
   if(moved)host.append(layer);
   const hidden=layer.style.display==='none';
   if(hidden){layer.classList.add('open');layer.style.display='grid';}
   if(document.body.style.overflow!=='hidden')document.body.style.overflow='hidden';
   if(document.documentElement&&document.documentElement.style.overflow!=='hidden')document.documentElement.style.overflow='hidden';
   layer._message.textContent=checking?'Comprobando guardado…':current.status==='confirmedWithoutView'?'El movimiento se guardó. Consultá el saldo para continuar.':'No se pudo confirmar el guardado. Consultá la operación antes de volver a guardar.';
   layer._button.disabled=checking;
   if(moved||hidden){root.svSincronizarPilaModales?.();(checking?layer._card:layer._button).focus?.({preventScroll:true});}
  }
  function emit(){
   try{render();}catch(_){/* La presentación no cambia la confirmación financiera. */}
   try{if(root.CustomEvent)root.document?.dispatchEvent?.(new root.CustomEvent('sisventas:labor-write-recovery',{detail:state()}));}catch(_){}
  }
  function restore(){
   if(owner&&!owner())clear();
   scope=storageKey();owner??=capture();
   const current=uid();
   if(current&&!root._impersonacionOriginal&&loadedUid!==current){
    loadedUid=current;
    for(const item of stored())if(item.uid===current&&!attempts.has(item.id))attempts.set(item.id,{...item,status:'unknown'});
    persist();
   }
   emit();return state();
  }
  function assertAvailable(){restore();if(pending())throw fail('SV_LABOR_PENDING_OPERATION','Hay un guardado sin confirmar. Consultá la operación antes de volver a guardar.');}
  function finish(attempt,result,error){
   if(attempts.get(attempt.id)!==attempt)return;
   attempts.delete(attempt.id);removed.add(storageId(attempt));persist();emit();
   if(!attempt.resolve)return;
   if(!attempt.current())error=fail('SV_LABOR_SESSION','La sesión cambió.');
   else if(!error)try{attempt.validate();}catch(changed){error=changed;}
   if(error)attempt.reject(error);else attempt.resolve(result);
  }
  function uncertain(error,send){
   if(error?.statusCode===409&&error.code==='SV_PAYMENT_ALREADY_ANNULLED'&&send?.isAnnulConflict?.(error)===true)return false;
   if(error?.svOTProductCorrectionRejected===true)return false;
   if(error?.svOTProductCorrection===true&&error?.code==='SV_CAS_CONFLICT')return true;
   if(error?.statusCode===409&&error?.code==='SV_SALE_DELETE_OT_PHYSICAL')return false;
   // El cobro rechaza el ciclo antes de escribir. Si falla la lectura posterior al guardado devuelve 503.
   if(error?.statusCode===409&&error?.code==='SV_PAYMENT_SALE_CHANGED')return false;
   if(error?.statusCode===409&&['SV_BONUS_BATCH_CONFLICT','SV_BONUS_EMPLOYEE_UNAVAILABLE'].includes(error?.code))return false;
   if(['SV_LABOR_BUSY','SV_LABOR_AUTH_CHANGED','SV_LABOR_COMMISSION_LIMIT','SV_LABOR_LEASE_EXPIRED','SV_LABOR_READ_ONLY','SV_PAYMENTS_NOT_ENABLED','SV_PAYMENT_INDEX_INVALID','SV_PAYMENT_INDEX_INPUT','SV_PAYMENT_SCOPE_SIZE','SV_PAYMENT_SALE_MISSING','SV_PAYMENT_BALANCE_CHANGED','SV_PAYMENT_GROUP_EXISTS','SV_PAYMENT_KEY_EXISTS','SV_PAYMENT_WRITER_VERSION','SV_PAYMENT_RELATION_MAINTENANCE_REQUIRED','SV_BONUS_PAYMENT_DISABLED','SV_ADMIN_EXPENSE_DISABLED','SV_GASTO_INDEX_UNREADY','SV_GASTO_INDEX_INVALID','SV_GASTO_DUPLICATE'].includes(error?.code))return false;
   if(error?.svLaborAttempted===false)return false;
   if(error?.code==='SV_LABOR_CANCELLED')return false;
   if(error?.code==='SV_LABOR_COMMIT_UNCONFIRMED')return true;
   if(error?.statusCode===409&&error?.code==='SV_CAS_CONFLICT')return false;
   return ![400,401,403].includes(error?.statusCode);
  }
  async function execute(meta,send,validate){
   validate();assertAvailable();if(!meta.uid||meta.uid!==uid()||root._impersonacionOriginal)throw fail('SV_LABOR_SESSION','La sesión cambió.');
   if(attempts.has(meta.id))throw fail('SV_LABOR_PENDING_OPERATION','El guardado ya está en curso.');
   let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});
   if(meta.paymentView!==undefined&&(!databaseURL()||!root.currentRole||!['registrar','anular'].includes(meta.paymentView)))
    throw fail('SV_LABOR_SESSION','Revisá tu sesión y la base antes de cobrar.');
   const attempt={uid:meta.uid,id:meta.id,digest:meta.digest,status:'sending',current:owner,resolve,reject,validate};
   if(meta.paymentView!==undefined)Object.assign(attempt,{paymentView:meta.paymentView,paymentCount:meta.paymentCount,paymentRole:root.currentRole});
   attempts.set(meta.id,attempt);
   try{persist(true);}catch(error){attempts.delete(meta.id);throw error;}
   // The response can fail after a commit. Keep raw messages only in memory,
   // and report it only after the receipt explicitly confirms rejection.
   Promise.resolve().then(()=>{
    if(attempts.get(meta.id)!==attempt||attempt.current!==owner||!attempt.current())
     throw Object.assign(fail('SV_LABOR_SESSION','La sesión cambió.'),{svLaborAttempted:false});
    attempt.sent=true;return send();
   }).then(result=>finish(attempt,result),async error=>{
    if(attempts.get(attempt.id)!==attempt)return;
    if(!uncertain(error,send)){finish(attempt,null,error);return;}
    attempt.rejectionError=error?.statusCode===409&&/^SV_OT_[A-Z0-9_]+$/.test(error?.code||'')?error:
     Object.assign(fail('SV_LABOR_REJECTED',error?.message||'El intento no se guardó. Podés volver a intentarlo.'),{cause:error});
    if(meta.otClose===true&&error?.statusCode===409&&attempt.current()){
     const code=closeReason(error),at=Date.now();
     const binding=code&&await reasonBinding(attempt,code,at);
     if(attempts.get(attempt.id)!==attempt)return;
     if(binding&&attempt.current()){attempt.otReason={code,at,binding};persist();}
    }
    attempt.status='unknown';emit();
   });
   return promise;
  }
  function paymentViewPending(){
   if(!owner?.()||loadedUid!==uid())restore();
   return [...attempts.values()].some(a=>a.uid===uid()&&a.paymentView!==undefined&&a.status!=='sending');
  }
  function paymentRows(attempt,view){
   if(view?.version!==1||view.uid!==attempt.uid||view.id!==attempt.id||view.digest!==attempt.digest||
      view.kind!==attempt.paymentView||!Array.isArray(view.resultados)||!view.resultados.length||
      view.resultados.length!==attempt.paymentCount||view.resultados.length>(view.kind==='anular'?1:100))return false;
   const sales=new Set(),payments=new Set();
   for(const row of view.resultados){
    const sale=row?.venta,p=row?.pago;
    if(!sale?.fbKey||!p?.fbKey||sales.has(sale.fbKey)||payments.has(p.fbKey)||
       !(p.monto>0)||!Number.isFinite(sale.total)||!Number.isFinite(sale.totalPagado)||
       (p.ventaFbKey||p.ventaKey)!==sale.fbKey||p.conversionId!==sale.conversionId||
       (sale.conversionId!==undefined&&(!sale.presupuestoFbKey||p.presupuestoFbKey!==sale.presupuestoFbKey))||
       (view.kind==='anular'?p.anulado!==true:sale.cobroOperacionId!==attempt.id||p.anulado===true))return false;
    sales.add(sale.fbKey);payments.add(p.fbKey);
   }
   return true;
  }
  async function check(id){
   restore();if(checking)return {status:'pending'};
   const attempt=id?attempts.get(id):pending();if(!attempt)return {status:'none'};
   if(attempt.status==='sending')return {status:'pending'};
   const user=root.fbAuth?.currentUser,current=uid();if(!current||current!==attempt.uid||root._impersonacionOriginal)throw fail('SV_LABOR_SESSION','Volvé a tu cuenta para consultar el guardado.');
   checking=attempt;emit();
   let assertCurrent;
   try{
    const base=(root.SISVENTAS_FUNCTIONS?.cotizadorProveedor||'').replace(/\/$/,'');if(!base)throw Error('Servicio no disponible');
    const opened=owner,valid=root.svCapturarContextoOperacion?.();
    const payment=attempt.paymentView!==undefined;
    const serviceChanged=()=>payment&&base!==(root.SISVENTAS_FUNCTIONS?.cotizadorProveedor||'').replace(/\/$/,'');
    assertCurrent=()=>{if(serviceChanged()||opened!==owner||!opened?.()||attempts.get(attempt.id)!==attempt||uid()!==current||root.fbAuth.currentUser!==user||root._impersonacionOriginal||valid&&!valid())throw fail('SV_LABOR_SESSION','La sesión cambió.');};
    if(payment&&(!databaseURL()||!attempt.paymentRole||attempt.paymentRole!==root.currentRole||
       !['registrar','anular'].includes(attempt.paymentView)))
     throw fail('SV_LABOR_SESSION','Volvé al perfil original para consultar el cobro.');
    const body=JSON.stringify({id:attempt.id,digest:attempt.digest,...(payment?{paymentView:1}:{})});let response;
    for(let refresh=0;refresh<2;refresh++){
     assertCurrent();const headers=await root.SVServiceAuth.headers({'Content-Type':'application/json'},refresh===1);assertCurrent();
     response=await root.fetch(base+'/laboral/operacion',{method:'POST',headers,body,cache:'no-store',signal:AbortSignal.timeout(20000)});assertCurrent();
     if(response.status===401&&refresh===0){await response.body?.cancel?.();continue;}break;
    }
    const data=await response.json();assertCurrent();
    if(!response.ok||data.ok!==true)throw Error(data.mensaje||'No se pudo comprobar el guardado.');
    if(payment){
     if(attempt.paymentConfirmed&&data.status!=='confirmed')return {status:'confirmedWithoutView'};
     if(data.status==='confirmed'||data.status==='rejected'){
      if(data.id!==attempt.id||data.digest!==attempt.digest)throw fail('SV_LABOR_RECOVERY','Revisá el comprobante del cobro.');
      if(data.status==='confirmed'){
       if(!paymentRows(attempt,data.paymentView)){
        attempt.paymentConfirmed=true;persist(true);
        return {status:'confirmedWithoutView'};
       }
       attempt.validate?.();assertCurrent();
       const rows=data.paymentView.resultados;
       finish(attempt,{ok:true,committed:true,resultados:rows});
       if(!attempt.resolve&&opened===owner&&opened()&&(!valid||valid())){
        try{root._svVentaPaymentHistoryReader?.paymentConfirmed?.(rows);}catch(_){}
        try{root.document?.dispatchEvent?.(new root.CustomEvent('sisventas:commercial-write-confirmed'));}catch(_){}
        root.notify?.('Movimiento confirmado. Consultá el saldo actualizado.');
       }
       return {status:'confirmed'};
      }
     }
    }
    if(data.status==='confirmed'){finish(attempt,{ok:true,committed:true,recovered:true});if(!attempt.resolve)root.notify?.('Guardado confirmado.');}
    else if(data.status==='rejected'){
     let message='El intento no se guardó. Podés volver a intentarlo.';
     const hint=attempt.otReason;
     if(!attempt.resolve&&hint&&validReason(hint)){
      const binding=await reasonBinding(attempt,hint.code,hint.at);
      assertCurrent();
      if(binding===hint.binding&&validReason(hint))message='El intento no se guardó. '+reasons[hint.code];
     }
     finish(attempt,null,attempt.rejectionError||fail('SV_LABOR_REJECTED',data.mensaje||message));
     if(!attempt.resolve)root.notify?.(message);
    }
    else if(data.status!=='pending')throw Error('No se recibió una confirmación definitiva.');
    return {status:data.status};
   }catch(error){
    // Las promesas rechazadas tampoco deben entregar errores a otra sesión.
    assertCurrent?.();
    throw error;
   }finally{if(checking===attempt){checking=false;emit();}}
  }
  async function checkReference({id,digest}={}){
   restore();const user=uid();
   if(!user||root._impersonacionOriginal||!/^[A-Za-z0-9_-]{8,160}$/.test(id||'')||!/^[a-f0-9]{64}$/.test(digest||''))throw fail('SV_LABOR_SESSION','La referencia del guardado requiere revisión.');
   const previous=attempts.get(id);if(previous&&(previous.uid!==user||previous.digest!==digest))throw fail('SV_LABOR_SESSION','La referencia del guardado no coincide.');
   if(!previous){attempts.set(id,{uid:user,id,digest,status:'unknown'});try{persist(true);}catch(error){attempts.delete(id);throw error;}}
   return check(id);
  }
  function clear(){
   // Ending the UI/session is not evidence that an in-flight commit failed.
   // Drop optional explanations on session end, retaining the receipt reference.
   const error=fail('SV_LABOR_SESSION','La sesión terminó.');
   for(const attempt of attempts.values()){
    if(attempt.status==='sending'&&!attempt.sent){attempts.delete(attempt.id);removed.add(storageId(attempt));}
    delete attempt.otReason;
    attempt.reject?.(error);
   }
   if(!owner?.())previousFocus=null;
   persist();attempts.clear();loadedUid=null;checking=false;owner=null;emit();
  }
  root.document?.addEventListener?.('sisventas:session-ended',clear);
  root.document?.addEventListener?.('sisventas:session-ready',restore);
  root.document?.addEventListener?.('sisventas:role-changed',restore);
  return {execute,check,checkReference,assertAvailable,restore,state,clear,paymentViewPending,get STORAGE_KEY(){return storageKey();}};
 };
});
