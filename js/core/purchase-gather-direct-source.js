(function(root,factory){'use strict';const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.SVPurchaseGatherDirectSource=api;})(typeof globalThis==='object'?globalThis:this,function(){
 'use strict';
 const key=v=>typeof v==='string'&&/^[-A-Za-z0-9_]{1,120}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v);
 const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
 const fail=(code,message)=>Object.assign(Error(message),{code:'SV_PURCHASE_GATHER_'+code});
 const review=()=>fail('REVIEW','La preparación o los orígenes cambiaron. Volvé a consultar.');
 const denied=()=>fail('DENIED','Cambió tu sesión o permiso. Volvé a abrir Compras.');
 const forbidden=()=>fail('FORBIDDEN','El acceso a estos orígenes no está habilitado. Revisá los permisos de Compras y del origen elegido.');
 const SALE_PAGES='sv_commercial_pages/v1/pages/all/sales',SORT=/^[0-9]{8}_[a-f0-9]+$/;
 const roots={sale:'sisventas/ventas',budget:'sisventas/presupuestos'};
 const moduleAllowed=(p,m)=>p?.indiceModulos?.[m]===true&&!Object.values(p.bloqueados||{}).includes(m);
 function create({root:app=globalThis,fetchImpl=app.fetch?.bind(app),snapshot=app.SVPurchaseSourceSnapshot,draftView=app.SVPurchaseGatherDraftView,simulator=app.SVPurchaseSimulatorDTO,state=app.SVPurchaseGatherListState,compareKeys=app.SVFirebaseKeyOrder?.compareKeys,now=Date.now,newCursor=()=>app.crypto.randomUUID(),requestMs=20000}={}){
  if(typeof fetchImpl!=='function'||typeof snapshot?.digest!=='function'||typeof state?.create!=='function'||typeof compareKeys!=='function'||typeof newCursor!=='function'||!Number.isInteger(requestMs)||requestMs<1||requestMs>20000)throw TypeError('Falta el lector directo de orígenes.');
  const model=state.create({draftView,simulator}),cursors=new Map();let lastSession=null;
  const clear=()=>cursors.clear();
  function session(kind){
   const user=app.fbAuth?.currentUser,uid=app.currentUserUid,role=app.currentRole,epoch=app._svOperacionesSesionEpoch??0,revision=app.PERMISOS_ROLES?.admin?.indiceRevision,db=app.fbDB;
   if(!user||user.uid!==uid||!key(uid)||role!=='admin'||!db||app._impersonacionOriginal||!Number.isSafeInteger(epoch)||epoch<0||!Number.isSafeInteger(revision)||revision<0)throw denied();
   const base=new URL(app.fbApp?.options?.databaseURL);
   if(base.protocol!=='https:'||base.username||base.password||base.pathname!=='/'||base.search||base.hash)throw denied();
   if(typeof user.getIdToken!=='function')throw denied();
   return{user,uid,role,epoch,revision,db,base:base.href,kind};
  }
  async function list({kind,preparationKey=null,cursor=null,limit=25,signal:callerSignal}={}){
   if(!Object.hasOwn(roots,kind)||preparationKey!==null&&!key(preparationKey)||!Number.isInteger(limit)||limit<1||limit>25||cursor!==null&&(!key(cursor)))throw review();
   const captured=session(kind),controller=new AbortController(),signal=controller.signal;
   if(lastSession&&['user','uid','db','epoch','revision','base'].some(k=>lastSession[k]!==captured[k]))clear();lastSession=captured;
   const abort=()=>controller.abort(callerSignal.reason);
   if(callerSignal?.aborted)abort();else callerSignal?.addEventListener('abort',abort,{once:true});
   const timeout=setTimeout(()=>controller.abort(fail('TIMEOUT','La consulta de orígenes demoró demasiado. Volvé a intentar.')),requestMs);
   let rejectAbort;const aborted=new Promise((_resolve,reject)=>{rejectAbort=()=>reject(signal.reason);});signal.addEventListener('abort',rejectAbort,{once:true});
   const check=()=>{if(signal.aborted)throw signal.reason;const s=session(kind);if(s.user!==captured.user||s.uid!==captured.uid||s.db!==captured.db||s.epoch!==captured.epoch||s.revision!==captured.revision||s.base!==captured.base)throw denied();};
   let bytes=0;
   try{
    check();
    const token=await Promise.race([captured.user.getIdToken(),aborted]);check();if(typeof token!=='string'||!token)throw denied();
    async function get(path,query){
     check();
     const own=['sv_chat_roles/'+captured.uid,'sv_permisos/admin','sv_commercial_pages_config','sv_commercial_pages/v1/coverage'];
     const point=own.includes(path)||/^sisventas\/(ventas|presupuestos|listas_materiales)\/[-A-Za-z0-9_]{1,120}$/.test(path)||/^sv_purchase_exterior_drafts\/[-A-Za-z0-9_]{1,120}\/(revision|schema|flow|status|sourceReadRevision|simulator)$/.test(path)||/^sv_purchase_exterior_draft_counters\/[-A-Za-z0-9_]{1,120}\/revision$/.test(path);
     if(query){if(path===SALE_PAGES){if(query.limitToFirst!==limit+1||query.orderBy!=='$key'||Object.keys(query).some(k=>!['orderBy','limitToFirst','startAt'].includes(k))||query.startAt!==undefined&&(!query.startAt.endsWith(' ')||!SORT.test(query.startAt.slice(0,-1))||query.startAt.length>769))throw review();}else if(path!==roots.budget||query.limitToLast!==limit+1||query.orderBy!=='$key'||Object.keys(query).some(k=>!['orderBy','limitToLast','endAt'].includes(k))||query.endAt!==undefined&&!key(query.endAt))throw review();}else if(!point)throw review();
     const url=new URL(path+'.json',captured.base);url.searchParams.set('auth',token);for(const[k,v]of Object.entries(query||{}))url.searchParams.set(k,JSON.stringify(v));
     const response=await Promise.race([fetchImpl(url.href,{method:'GET',cache:'no-store',credentials:'omit',redirect:'error',signal}),aborted]);check();
     if(!response.ok){void response.body?.cancel().catch(()=>{});throw response.status===401?denied():response.status===403?forbidden():fail('READ','No se pudieron consultar los orígenes.');}
     if(!response.body||Number(response.headers.get('content-length'))>2*1024*1024)throw review();
     const reader=response.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let text='';
     try{for(;;){const chunk=await Promise.race([reader.read(),aborted]);check();if(chunk.done)break;bytes+=chunk.value.byteLength;if(bytes>2*1024*1024)throw review();text+=decoder.decode(chunk.value,{stream:true});}text+=decoder.decode();}
     finally{void reader.cancel().catch(()=>{});reader.releaseLock();}
     let value;try{value=JSON.parse(text);}catch{throw review();}check();return value;
    }
    const readAuthority=async()=>{
     const [profile,permission]=await Promise.all([get('sv_chat_roles/'+captured.uid),get('sv_permisos/admin')]);
     // Reset/access-version enforcement belongs to the existing Rules on every
     // authenticated read. This reader never acquires access to private resets.
     if(profile?.activo!==true||profile.rol!=='admin'||permission?.indiceVersion!==2||permission.indiceRevision!==captured.revision)throw denied();
     if(!['balancecompra','ordenes','detalle',...(kind==='budget'?['presupuesto']:[])].every(m=>moduleAllowed(permission,m))||
      permission.acciones?.ventas?.corregirCosto===false)throw forbidden();
     return snapshot.digest([profile,permission]);
    };
    const authorityHash=await readAuthority();check();
    async function pageAuthority(){const [config,coverage]=await Promise.all([get('sv_commercial_pages_config'),get('sv_commercial_pages/v1/coverage')]);if(config?.schema!==1||config.ready!==true||coverage?.schema!==1||coverage.ready!==true||!key(coverage.generation)||config.generation!==coverage.generation||!Number.isSafeInteger(coverage.revision)||coverage.revision<0)throw fail('INDEX','El listado de ventas requiere actualizarse antes de continuar.');return {generation:coverage.generation,revision:coverage.revision};}
    const index=kind==='sale'?await pageAuthority():null;
    const drafts=new Map();
    async function validateList(listKey,list){
     model.structural(list);
     const p='sv_purchase_exterior_drafts/'+listKey,revision=await get(p+'/revision');let draft=null;
     if(revision!==null){const names=['schema','flow','status','sourceReadRevision','simulator'],values=await Promise.all(names.map(name=>get(p+'/'+name)));draft={revision,...Object.fromEntries(names.map((n,i)=>[n,values[i]]))};}
     const c='sv_purchase_exterior_draft_counters/'+listKey+'/revision',counter=await get(c);
     model.resolve({list,draft,counter:counter===null?null:{revision:counter}});
     if(await get(p+'/revision')!==revision||await get(c)!==counter)throw review();
     const prior=drafts.get(listKey);if(prior&&(prior.revision!==revision||prior.counter!==counter))throw review();drafts.set(listKey,{revision,counter});
    }
    const parent=preparationKey?await get('sisventas/listas_materiales/'+preparationKey):null;
    if(preparationKey)await validateList(preparationKey,parent);
    const preparationHash=preparationKey?await snapshot.digest(parent):null;check();
    const bind=await snapshot.digest([captured.uid,captured.base,captured.epoch,captured.revision,authorityHash,kind,preparationKey,preparationHash,limit,kind==='sale'?'commercial-date-ascending':'key-descending',index]);check();
    for(const[id,value]of cursors)if(value.expires<=now())cursors.delete(id);
    const previous=cursor===null?null:cursors.get(cursor);
    if(cursor!==null&&(!previous||previous.bind!==bind||previous.expires<=now()))throw review();
    const last=previous?.last,block=kind==='sale'?await get(SALE_PAGES,{orderBy:'$key',limitToFirst:limit+1,...(last?{startAt:last+' '}:{})}):await get(roots.budget,{orderBy:'$key',limitToLast:limit+1,...(last?{endAt:last}:{})});
    if(block!==null&&!plain(block)||Object.keys(block||{}).length>limit+1)throw review();
    const candidates=kind==='sale'?Object.entries(block||{}).sort(([a],[b])=>a<b?-1:a>b?1:0).filter(([k])=>!last||k>last):Object.entries(block||{}).sort(([a],[b])=>compareKeys(b,a)).filter(([k])=>!last||compareKeys(k,last)<0),batch=candidates.slice(0,limit),results=Array(batch.length);
    const end=batch.length?batch[batch.length-1][0]:last,scanned=batch.length;let position=0;
    async function candidate(id,row){
     check();if(!plain(row))throw review();
     if(kind==='sale'){
      if(!SORT.test(id)||id.length>768||row.sort!==id||!key(row.key)||typeof row.installation!=='string')throw fail('INDEX','El listado de ventas requiere revisión.');
      if(['instalado','con_garantia'].includes(row.installation.trim().toLowerCase())||row.cancelled===true)return null;
      const summary=row;id=summary.key;row=await get(roots.sale+'/'+id);if(!plain(row))throw fail('INDEX','Una venta del listado ya no está disponible.');
      if(String(row.estadoInst||'').trim().toLowerCase()!==summary.installation.trim().toLowerCase())throw fail('INDEX','Cambió el estado de instalación. Actualizá los orígenes.');
     }else if(!key(id))throw review();
     try{if(kind==='budget')model.validBudget(row);else{
      if(row.eliminado||row.anulado||row.anulada||['instalado','con_garantia'].includes(String(row.estadoInst||'').trim().toLowerCase()))return null;
      // Discovery is read-only: preparing materials, quotations and CAS belong to the selected-sale command.
      // Existing preparation state is deliberately not an admission condition for showing a sale.
     }}catch(error){if(error?.code==='SV_PURCHASE_GATHER_REVIEW')return null;throw error;}
     if(parent?.gatherSources?.some(s=>s.kind===kind&&s.key===id)||kind==='sale'&&(parent?.ventaFbKey===id||parent?.sources?.some(s=>s.ventaFbKey===id)))return null;
     const label=String(row.id||row.numero||id),detail=String(row.cliente||row.nombreCliente||'');if(label.length>160||detail.length>256)return null;
     const products=Array.isArray(row.items)?row.items.slice(0,200).filter(plain).map(item=>{
      const name=[item.descripcion,item.nombre,item.name,item.desc,item.codigo,item.cod].find(value=>typeof value==='string'&&value.trim());
      const quantity=Number(item.qty??item.cantidad??item.cant);
      return name?{name:name.trim().slice(0,160),quantity:Number.isFinite(quantity)&&quantity>0?quantity:null}:null;
     }).filter(Boolean):[];
     return{source:{kind,key:id},label,detail,sourceHash:await snapshot.digest(row),products};
    }
    await Promise.all(Array.from({length:Math.min(3,batch.length)},async()=>{while(position<batch.length){const i=position++;results[i]=await candidate(...batch[i]);}}));
    const items=results.filter(Boolean);
    if(preparationKey&&await snapshot.digest(await get('sisventas/listas_materiales/'+preparationKey))!==preparationHash)throw review();
    for(const[listKey,value]of drafts)if(await get('sv_purchase_exterior_drafts/'+listKey+'/revision')!==value.revision||await get('sv_purchase_exterior_draft_counters/'+listKey+'/revision')!==value.counter)throw review();
    if(kind==='sale'&&await snapshot.digest(await pageAuthority())!==await snapshot.digest(index))throw fail('INDEX','El listado de ventas cambió. Volvé a consultar.');
    if(await readAuthority()!==authorityHash)throw denied();check();
    const hasMore=candidates.length>limit||scanned===limit||last&&Object.keys(block||{}).length===limit+1;let nextCursor=null;
    if(hasMore&&end){const id=newCursor();if(!key(id)||cursors.has(id))throw review();while(cursors.size>=64)cursors.delete(cursors.keys().next().value);cursors.set(id,{bind,last:end,expires:now()+300000});nextCursor=id;}
    return{items,nextCursor,...(preparationKey?{preparationHash}:{})};
   }catch(error){controller.abort(error);throw error;}finally{clearTimeout(timeout);signal.removeEventListener('abort',rejectAbort);callerSignal?.removeEventListener('abort',abort);}
  }
  return Object.freeze({list,clear});
 }
 return Object.freeze({create});
});
