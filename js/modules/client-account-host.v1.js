(function(root,factory){'use strict';const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.SVClientAccountHost=api.install(root);})(typeof window==='object'?window:globalThis,function(){'use strict';
function install(root){
 const Mode=root.SVClientAccountMode||(typeof module==='object'&&module.exports?require('../core/client-account-mode.v1'):null),WriterProof=root.SVClientAccountWriterProof||(typeof module==='object'&&module.exports?require('../core/client-account-writer-proof.v1'):null);if(!Mode||!WriterProof)throw Error('Falta el modo de guardado de cuentas.');
 const doc=root.document,original={},route=()=>root._svPaginaDesdeRuta?.()||String(root.location?.hash||'').replace(/^#\//,''),target=()=>route()==='cuentacorriente',allowed=()=>!root._impersonacionOriginal&&root.permisoModulo?.('cuentacorriente')===true;
 let enabled=null,boot=null,reader=null,stop=null,epoch=0,pending=null,claimed=false,searchTimer=null,contextKey='',bootContext=null,sourceTokens=[],observed='',totals=null,list={rows:[],cursor:null,stack:[]},detail=null,preparedSales=null,selectedClient=null,paymentRefreshing=false,deferredRefresh=false;
 let writeScope=null,coordinationObserved=false,writeCoordinationObserved=false,opening=null,clientStop=null,clientWatch=null,verifiedList=null,listPending=false,detailSequence=0;
 let suspended=null;
 const Availability=root.SVPurchaseProjectionAvailability||(typeof module==='object'&&module.exports?require('../core/purchase-projection-availability.v1'):null);
 let availabilityStop=null,availabilityStatus='checking',availabilityRevision='',availabilitySequence=0;const retainedProjectionPanels=new Map();let retainedProjectionNotice=null,retainedProjectionLayout=null;
 function retireAvailability(){availabilitySequence++;availabilityStop?.();availabilityStop=null;availabilityStatus='checking';availabilityRevision='';}
 function holdRetainedProjection(){const page=el('page-cuentacorriente');if(!page)return;if(!retainedProjectionLayout){const height=page.getBoundingClientRect?.().height;if(Number.isFinite(height)&&height>0){const value=height+'px';retainedProjectionLayout={page,before:page.style.minHeight,value};page.style.minHeight=value;}}for(const child of [...page.children]){if(child===retainedProjectionNotice)continue;if(!retainedProjectionPanels.has(child))retainedProjectionPanels.set(child,{hidden:child.hidden,inert:child.inert});child.hidden=true;child.inert=true;}if(!retainedProjectionNotice){retainedProjectionNotice=doc.createElement('div');retainedProjectionNotice.className='card';retainedProjectionNotice.setAttribute('role','status');retainedProjectionNotice.setAttribute('aria-live','polite');retainedProjectionNotice.textContent='Actualizando…';page.appendChild(retainedProjectionNotice);}page.setAttribute('aria-busy','true');}
 function revealRetainedProjection(){for(const[node,before]of retainedProjectionPanels){node.hidden=before.hidden;node.inert=before.inert;}retainedProjectionPanels.clear();if(retainedProjectionLayout){const {page,before,value}=retainedProjectionLayout;if(page.style.minHeight===value)page.style.minHeight=before;retainedProjectionLayout=null;}retainedProjectionNotice?.remove();retainedProjectionNotice=null;el('page-cuentacorriente')?.removeAttribute('aria-busy');}
 function withdrawProjection(status){
  cancel();
  if(claimed){claimed=false;root.SVDataReadiness?.invalidate?.(sources());}
  if(status==='updating'||status==='error'){
   claimed=true;
   sourceTokens=sources().map(key=>root.SVDataReadiness?.beginSource?.(key,'client-accounts'));
   if(status==='error')sourceTokens.forEach(token=>token?.error('No se pudo verificar la actualización de cuentas.'));
  }
  totals=null;verifiedList=null;list.rows=[];list.stack=[];list.cursor=null;if(detail){detail.rows=[];detail.revision=null;detail.account=null;}selectedClient=null;root._ccMapActual={};root._ccExtractoActual=null;clear(status==='error'?'Actualizando… No se pudo verificar la actualización. Volvé a intentar.':'Actualizando…');revealRetainedProjection();el('page-cuentacorriente')?.setAttribute('aria-busy','true');}
 function projectionAvailable(){
  if(availabilityStop)return availabilityStatus==='ready';
  const actor=capture(),sequence=++availabilitySequence;let attaching=true;
  if(!Availability?.subscribe){withdrawProjection('error');return false;}
  availabilityStop=Availability.subscribe(root,{current:()=>sequence===availabilitySequence&&target()&&allowed()&&!doc.hidden&&sameWriteActor(actor,capture()),onState:state=>{
   const old=availabilityStatus,revision=availabilityRevision;availabilityStatus=state.status;availabilityRevision=state.revision;
   if(state.status!=='ready'){if(state.status==='checking'&&suspended?.warm&&totals&&verifiedList&&sameWriteActor(suspended.actor,capture()))holdRetainedProjection();else withdrawProjection(state.status);return;}
   if(old==='ready'&&revision===state.revision)return;if(suspended?.warm&&suspended.projectionRevision!==state.revision){suspended.warm=false;withdrawProjection('checking');}
   if(!attaching){const retain=suspended?.warm&&totals&&verifiedList&&sameWriteActor(suspended.actor,capture());if(!retain)withdrawProjection('checking');Promise.resolve().then(()=>{if(sequence===availabilitySequence&&availabilityStatus==='ready'&&target()&&allowed()&&!doc.hidden){if(retain)resumeVisibility();else void enter();}});}
  }});attaching=false;return availabilityStatus==='ready';
 }

 function rolloutEnabled(){const signal=root.SV_CLIENT_ACCOUNTS_ROLLOUT;if(signal===undefined)return false;if(!signal||signal.schema!==1||typeof signal.enabled!=='boolean')throw Object.assign(Error('Actualizá SisVentas para comprobar el modo de cuentas.'),{code:'SV_CLIENT_ACCOUNTS_ROLLOUT_INVALID'});return signal.enabled;}
 let detailOpening=null,detailOpeningSequence=0;
 function closeDetailOpening(){detailOpeningSequence++;detailOpening?.close();detailOpening=null;}
 async function showDetailOpening(action){closeDetailOpening();const sequence=detailOpeningSequence,actor=capture(),page=el('page-cuentacorriente');if(!page||!target()||!allowed()||doc.hidden)return;const wasInert=page.hasAttribute('inert'),finish=root.SVScreenLoading?.start?.(page,'Cargando cuenta…',{dim:true})||(()=>{});page.setAttribute('inert','');let closed=false;const entry={close(){if(closed)return;closed=true;finish();if(!wasInert)page.removeAttribute('inert');if(detailOpening===entry)detailOpening=null;}};detailOpening=entry;try{await new Promise(resolve=>{const frame=root.requestAnimationFrame||((fn)=>root.setTimeout(fn,0));frame(()=>frame(resolve));});if(sequence!==detailOpeningSequence||!target()||!sameWriteActor(actor,capture())||!allowed())return;return await action();}finally{entry.close();}}
 let bootstrapGeneration=null,bootstrapSupported=false;const scopeAttempts=new Set();
 const el=id=>doc.getElementById(id),text=(id,value)=>{if(el(id))el(id).textContent=value;},money=cents=>(cents/100).toLocaleString('es-AR',{style:'currency',currency:'ARS',minimumFractionDigits:2,maximumFractionDigits:2}),esc=value=>root.escapeHTML(String(value??''));
 const adminMetrics=()=>target()&&allowed()&&root.currentRole==='admin';
 function showAdminMetrics(){const node=el('cc-admin-metrics');if(node)node.hidden=!adminMetrics();}
 let ageFilter=null,ageRequest=null;
 function closeAge(){
  ageFilter=null;ageRequest=null;
  el('cc-age-filter')?.setAttribute('aria-pressed','false');
 }
 const currentDate=()=>root.svFechaLocalISO?.()||new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 async function toggleAge(){
  const button=el('cc-age-filter');
  if(!adminMetrics()||!active()||!totals||list.revision==null||!button||ageRequest)return;
  if(ageFilter){closeAge();paintList();return;}
  const actor=capture(),at=epoch,revision=list.revision,summary=totals,today=currentDate(),request={};
  ageRequest=request;button.disabled=true;
  const valid=()=>ageRequest===request&&at===epoch&&adminMetrics()&&sameWriteActor(actor,capture());
  status('cc-contador','Filtrando ventas de más de 30 días…',true);
  try{
   const aged=root.SVClientAccountReader.age(summary,today),clients=[];
   let cursor=null,seen=0,more=true,subtotal=0;
   while(more){
    const page=await reader.page({status:'pending',cursor,expectedRevision:revision});
    if(!valid())return;
    seen+=page.rows.length;
    if(seen>summary.debtors||(page.hasMore&&page.cursor===cursor))throw Error('No se pudo verificar la lista completa.');
    for(const account of page.rows){
     const balance=root.SVClientAccountReader.age(account,today).olderCents;
     if(balance){clients.push(account);subtotal+=balance;}
    }
    cursor=page.cursor;more=page.hasMore;
   }
   if(seen!==summary.debtors||subtotal!==aged.olderCents)throw Error('El listado cambió. Actualizá antes de filtrar.');
   ageFilter={clients,cursor:0,stack:[]};button.setAttribute('aria-pressed','true');paintList();
  }catch(error){if(valid()){paintList();root.notify?.(error.message||'No se pudo aplicar el filtro.');}}
  finally{if(ageRequest===request){ageRequest=null;button.disabled=false;}}
 }
 function listingForPaint(){
  if(!ageFilter)return list;
  const query=el('cc-buscador')?.value||'',matcher=root.SVCollectionSearchModel;
  const clients=ageFilter.clients.filter(account=>root._ccFiltroActual!=='aldia'&&(!query||!!matcher?.matches({number:account.identity.sourceKey,client:account.identity.label},query,'collection')));
  const start=ageFilter.cursor||0,limit=root.SVClientAccountReader.LIMIT||50;
  return Object.assign(ageFilter,{rows:clients.slice(start,start+limit),next:start+limit,hasMore:start+limit<clients.length});
 }
  const capture=()=>({uid:root.currentUserUid,role:root.currentRole,auth:root.fbAuth?.currentUser,db:root.fbDB,permissionRevision:root.PERMISOS_ROLES?.[root.currentRole]?.indiceRevision||0,route:route(),hidden:doc.hidden,viewing:!!root._impersonacionOriginal,canReadAccounts:allowed(),online:root.navigator?.onLine!==false&&root.SVConnectionMonitor?.canSync?.()!==false});
 const key=()=>{const c=capture();return JSON.stringify([c.uid,c.role,c.permissionRevision]);},active=()=>enabled===true&&availabilityStatus==='ready'&&target()&&allowed(),claim=()=>target()&&allowed()&&enabled!==false;
 const sources=()=>['clientAccounts'];
 function status(id,message,loading=false){text(id,message);const node=el(id);if(loading&&node&&root.SisVentas?.carga?.estado)node.innerHTML=root.SisVentas.carga.estado(message);}
 function beginList(){listPending=true;const body=el('cc-tbody');if(body){body.style.visibility='hidden';body.setAttribute('aria-busy','true');body.setAttribute('inert','');}status('cc-contador','Cargando…',true);closeAge();if(el('cc-age-filter'))el('cc-age-filter').disabled=true;for(const button of el('cc-native-pages')?.querySelectorAll('button')||[])button.disabled=true;}
 function endList(){listPending=false;const body=el('cc-tbody');if(body){body.style.visibility='';body.removeAttribute('aria-busy');body.removeAttribute('inert');}}
 function clear(message='Cargando cuentas…'){if(el('cc-age-filter'))el('cc-age-filter').disabled=true;el('cc-tbody')?.replaceChildren();el('cc-movimientos')?.querySelector('tbody')?.replaceChildren();for(const id of ['cc-met-clientes','cc-met-deuda','cc-met-vencidos','cc-total','cc-cobrado','cc-saldo'])text(id,'—');text('cc-contador',message);for(const id of ['cc-nombre','cc-avatar','cc-estado-lbl','cc-extracto-periodo-info','cc-met-clientes-sub','cc-met-vencidos-sub','cc-saldo-lbl'])text(id,'');el('cc-detail')?.setAttribute('inert','');preparedSales=null;}
 function cancel(){closeAge();closeDetailOpening();stopClient();opening=null;boot=null;paymentRefreshing=false;deferredRefresh=false;epoch++;detailSequence++;listPending=false;list.revision=null;if(detail)detail.revision=null;sourceTokens.forEach(s=>s?.cancel());sourceTokens=[];reader?.reset();pending=null;stop?.();stop=null;clearTimeout(searchTimer);searchTimer=null;preparedSales=null;}
 let recoveryView=null;
 function reset(){recoveryView=null;clearPaymentReturn();retireAvailability();if(el('cc-admin-metrics'))el('cc-admin-metrics').hidden=true;suspended=null;writeScope=null;blockedView(false);const wasNative=enabled===true;if(wasNative&&el('modal-pago-cuenta'))root.cerrarPagoCuentaCorriente?.();cancel();enabled=null;boot=null;reader=null;totals=null;verifiedList=null;list={rows:[],cursor:null,stack:[]};detail=null;selectedClient=null;observed='';contextKey='';bootContext=null;bootstrapGeneration=null;bootstrapSupported=false;scopeAttempts.clear();if(wasNative){root._ccMapActual={};root._ccExtractoActual=null;}if(claimed){claimed=false;root.SVDataReadiness?.invalidate?.(sources());}clear('');endList();el('cc-native-pages')?.replaceChildren();revealRetainedProjection();}
 function suspendVisibility(){
  if(bootContext&&(bootContext.auth!==capture().auth||bootContext.db!==capture().db||contextKey!==key()||!allowed())){reset();return;}
  const warm=active()&&!!totals&&!!verifiedList&&!pending&&!listPending&&list.revision!=null&&(!detail||detail.revision!=null)&&!el('modal-pago-cuenta');
  suspended={actor:capture(),warm,projectionRevision:availabilityRevision};retireAvailability();
  if(!warm){cancel();return;}
  closeDetailOpening();stopClient(true);epoch++;detailSequence++;opening=null;boot=null;reader?.reset();stop?.();stop=null;clearTimeout(searchTimer);searchTimer=null;preparedSales=null;
 }
 function resumeVisibility(){if(!projectionAvailable())return;
  const previous=suspended;suspended=null;
  if(previous&&!sameWriteActor(previous.actor,capture())){reset();if(target()&&allowed())void enter();return;}
  if(previous?.warm&&active()&&totals&&verifiedList){watch();if(detail&&selectedClient)watchClient();return;}
  if(target()&&allowed())void enter();
 }
 function canRetainView(pageName){
  const actor=capture(),filter=root._ccFiltroActual||'pendiente',status=filter==='pendiente'?'pending':filter==='aldia'?'settled':'all';
  return pageName==='cuentacorriente'&&active()&&!!bootContext&&sameWriteActor(bootContext,actor)&&actor.route==='cuentacorriente'&&!!totals&&!!verifiedList&&!pending&&!listPending&&list.revision!=null&&(!detail||detail.revision!=null)&&verifiedList.filterKey===JSON.stringify([status,el('cc-buscador')?.value||''])&&!!el('cc-tbody');
 }
 const blockedPanels=new Map();
 function blockedView(blocked){const page=el('page-cuentacorriente');if(!page)return;if(!blocked){for(const[node,state]of blockedPanels){node.style.visibility=state.visibility;node.inert=state.inert;}blockedPanels.clear();return;}
  detail=null;selectedClient=null;preparedSales=null;root._ccMapActual={};root._ccExtractoActual=null;if(el('cc-detail'))el('cc-detail').style.display='none';
  for(const node of [page.querySelector(':scope > .metrics'),page.querySelector(':scope > .card')].filter(Boolean)){if(!blockedPanels.has(node))blockedPanels.set(node,{visibility:node.style.visibility,inert:node.inert});node.style.display='';node.style.visibility='visible';node.inert=true;}
 }
 function reportFailure(error){if(error?.name==='AbortError'||doc.hidden||!target()||!allowed())return;claimed=true;const message=['SV_CLIENT_ACCOUNTS_INCOMPLETE','SV_CLIENT_ACCOUNTS_SCOPE_UNPREPARED'].includes(error?.code)?'No se pudo verificar esta cuenta. Un administrador debe revisar su habilitación.':error?.message||'No se pudo cargar la cuenta. Volvé a intentar.';stopFullSources();sourceTokens.forEach(token=>token?.cancel());sourceTokens=sources().map(key=>root.SVDataReadiness?.beginSource?.(key,'client-accounts'));sourceTokens.forEach(token=>token?.error(message));totals=null;blockedView(true);clear(message);}
 function pager(id,parent,current,next){let node=el(id);if(!node){node=doc.createElement('div');node.id=id;node.style.cssText='display:flex;gap:12px;align-items:center;justify-content:flex-end;padding-top:12px;flex-wrap:wrap';parent.appendChild(node);}node.replaceChildren();for(const[label,disabled,action]of [['Anterior',!current.stack.length,()=>{current.cursor=current.stack.pop();next();}],['Siguiente',!current.hasMore,()=>{current.stack.push(current.cursor);current.cursor=current.next;next();}]]){const button=doc.createElement('button');button.type='button';button.className='btn btn-sm';button.textContent=label;button.disabled=disabled;button.onclick=()=>{if(!pending)action();};node.appendChild(button);}const label=doc.createElement('span');label.id=id+'-status';if(id==='cc-native-ledger-pages'){label.setAttribute('role','status');label.setAttribute('aria-live','polite');label.style.cssText='display:inline-block;min-width:96px;text-align:center;white-space:nowrap';}label.textContent='Página '+(current.stack.length+1);node.insertBefore(label,node.lastChild);}
 function paintList(){if(!active()||!totals||listPending)return;const body=el('cc-tbody');if(!body)return;const shown=listingForPaint();body.innerHTML=shown.rows.map(a=>'<tr class="ccrow" style="cursor:pointer" data-account="'+a.id+'"><td>'+esc(a.identity.label)+'</td><td style="text-align:right">'+money(a.totalCents)+'</td><td style="text-align:right;color:var(--green)">'+money(a.paidCents)+'</td><td style="text-align:right;color:var(--amber)">'+money(a.balanceCents)+'</td><td style="text-align:right">'+esc(a.latestPaymentDate?root._mostrarFecha?.(a.latestPaymentDate)||a.latestPaymentDate:'—')+'</td><td style="text-align:right"><span class="badge '+(a.balanceCents?'b-amber':'b-green')+'">'+(a.balanceCents?'Pendiente':'Al día')+'</span></td><td><i class="ti ti-chevron-right"></i></td></tr>').join('')||'<tr><td colspan="7" style="padding:24px;text-align:center">'+(shown.hasMore?'Hay más registros por revisar. Usá Siguiente o completá la búsqueda.':'Sin cuentas para estos filtros.')+'</td></tr>';for(const node of body.querySelectorAll('[data-account]'))node.onclick=()=>void open(node.dataset.account);text('cc-contador',shown.rows.length+(ageFilter?' clientes con saldo de más de 30 días':' clientes en esta página')+(shown.hasMore?' · hay más':''));
 // No inferir vencimientos contractuales desde la fecha comercial de una venta.
 if(adminMetrics()){
  text('cc-met-clientes',totals.debtors);text('cc-met-clientes-sub',totals.accounts+' cuentas');text('cc-met-deuda',money(totals.balanceCents));
  const aged=root.SVClientAccountReader.age(totals,currentDate());
  text('cc-met-vencidos',money(aged.olderCents));
  text('cc-met-vencidos-sub',aged.unknownCents?'Sin fecha: '+money(aged.unknownCents):'según la fecha de venta');
  const button=el('cc-age-filter');if(button){button.disabled=!!ageRequest;button.onclick=()=>void toggleAge();}
 }
 pager('cc-native-pages',body.closest('.card'),shown,()=>{if(ageFilter)paintList();else void load();});
 }
 function sameWriteActor(a,b){return !!a&&!!b&&a.uid===b.uid&&a.role===b.role&&a.auth===b.auth&&a.auth?.uid===a.uid&&b.auth?.uid===b.uid&&a.db===b.db&&a.permissionRevision===b.permissionRevision&&!b.viewing&&!b.hidden&&b.online!==false;}
 function validActionContext(actor,at,current){const now=capture();return at===epoch&&current===detail&&active()&&sameWriteActor(actor,now)&&now.route===actor.route&&now.canReadAccounts===true;}
 async function prepareWrite(){
  const actor=capture(),at=epoch;if(!actor.uid||!actor.db||!actor.auth||actor.viewing||actor.hidden||actor.online===false)throw Error('Verificá tu sesión y conexión antes de guardar.');
  rolloutEnabled(); // Validate the reader flag without using it to bypass writer metadata.
  const config=(await WriterProof.resolve({read:async path=>(await root.fbGet(root.fbRef(actor.db,path))).val(),installed:writeCoordinationObserved||coordinationObserved||enabled===true||sameWriteActor(writeScope?.actor,actor)&&writeScope.coordinated===true,onCoordinated:()=>{writeCoordinationObserved=true;},valid:()=>at===epoch&&sameWriteActor(actor,capture())})).config;
  if(at!==epoch||!sameWriteActor(actor,capture()))throw Object.assign(Error('La sesión cambió.'),{name:'AbortError'});
  const mode=Mode.classify(config,{installed:writeCoordinationObserved||coordinationObserved||enabled===true||sameWriteActor(writeScope?.actor,actor)&&writeScope.coordinated===true});
  if(mode.coordinated)writeCoordinationObserved=true;
  writeScope={actor,coordinated:mode.coordinated};
  if(mode.state==='paused')throw Object.assign(Error('El guardado está temporalmente en actualización. Tus cambios siguen en el formulario; reintentá cuando termine.'),{code:'SV_CLIENT_ACCOUNTS_PAUSED'});
  return mode.coordinated;
 }
 async function start(){if(!rolloutEnabled()&&!coordinationObserved){enabled=false;return false;}return startEnabled();}
 async function startEnabled(){if(doc.hidden)throw Object.assign(Error('La pantalla no está visible.'),{name:'AbortError'});if(enabled===true)return enabled;if(boot)return boot;const actor=capture(),at=epoch;const task=(async()=>{if(!actor.uid||!actor.db||!actor.auth)throw Error('Iniciá sesión para consultar las cuentas.');const cfg=(await WriterProof.resolve({read:async path=>(await root.fbGet(root.fbRef(actor.db,path))).val(),installed:coordinationObserved,onCoordinated:()=>{coordinationObserved=true;},valid:()=>at===epoch&&sameWriteActor(actor,capture())})).config;if(at!==epoch||!sameWriteActor(actor,capture()))throw Object.assign(Error('La sesión cambió.'),{name:'AbortError'});const mode=Mode.classify(cfg,{installed:coordinationObserved});if(mode.coordinated)coordinationObserved=true;if(mode.state==='paused')throw Error('Las cuentas están temporalmente en actualización. Volvé a intentar cuando termine.');enabled=mode.ready;bootstrapGeneration=cfg?.generation;bootstrapSupported=cfg?.scopeBootstrapVersion===1;contextKey=key();bootContext=actor;if(enabled)reader=root.SVClientAccountReader.create({capture,readiness:root.SVDataReadiness,sdk:{ref:root.fbRef,get:root.fbGet,query:root.fbQuery,orderByKey:root.fbOrderByKey,startAt:root.fbStartAt,startAfter:root.fbStartAfter,endAt:root.fbEndAt,endBefore:root.fbEndBefore,limitToFirst:root.fbLimitToFirst,limitToLast:root.fbLimitToLast}});return enabled;})().finally(()=>{if(boot===task)boot=null;});boot=task;return task;}
 function watch(){if(stop||!active()||doc.hidden)return;const c=capture(),scope=c.role==='admin'?'all':'u_'+c.uid;let live=true;const unsubscribe=root.fbOnValue(root.fbRef(c.db,'sv_client_accounts/v1/coverage/'+scope),snap=>{if(!live||!active()||doc.hidden||!sameWriteActor(c,capture()))return;const v=snap.val(),next=v?.generation+'|'+v?.revision;if(observed&&next!==observed){observed=next;preparedSales=null;void refresh();}else{observed=next;if(retainedProjectionPanels.size&&v?.schema===1&&v.ready===true&&Number.isSafeInteger(v.revision)&&v.revision>=1)revealRetainedProjection();}},()=>{if(!live||!active()||doc.hidden||!sameWriteActor(c,capture()))return;cancel();totals=null;verifiedList=null;clear('No se pudo verificar el acceso a las cuentas.');for(const id of ['cc-met-clientes-sub','cc-met-vencidos-sub'])text(id,'');revealRetainedProjection();});stop=()=>{live=false;unsubscribe?.();};}
 async function prepareScope(error,at){
  if(error?.code!=='SV_CLIENT_ACCOUNTS_SCOPE_UNPREPARED'||!bootstrapSupported||!active()||doc.hidden||capture().role==='admin')return false;
  const actor=capture(),attempt=key()+'|'+bootstrapGeneration;if(scopeAttempts.has(attempt))return false;scopeAttempts.add(attempt);
  const valid=()=>at===epoch&&active()&&!doc.hidden&&actor.auth===capture().auth&&actor.db===capture().db&&actor.uid===capture().uid&&actor.role===capture().role&&actor.permissionRevision===capture().permissionRevision;
  if(!valid())return false;const token=await actor.auth.getIdToken();if(!valid())return false;
  const base=root.SISVENTAS_FUNCTIONS?.cotizadorProveedor;if(!base)throw Error('No se pudo preparar la cuenta. Volvé a intentar.');
  const response=await root.fetch(base+'/cuentas/preparar',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({generation:bootstrapGeneration}),cache:'no-store',signal:AbortSignal.timeout(60000)}),result=await response.json();
  if(!valid())throw Object.assign(Error('La sesión cambió.'),{name:'AbortError'});
  if(!response.ok||result.ok!==true||result.generation!==bootstrapGeneration)throw Object.assign(Error(result.mensaje||'No se pudo verificar esta cuenta. Un administrador debe revisar su habilitación.'),{code:result.code});
  reader.reset();return true;
 }
 async function load(resetPage=false,withLedger=false){if(!active()||doc.hidden||!projectionAvailable())return;blockedView(false);claimed=true;const actor=capture(),previousRows=list.rows,previousTotals=totals;const at=++epoch;(reader.cancel||reader.reset).call(reader);const requestCursor=resetPage?null:list.cursor,requestStack=resetPage?[]:list.stack.slice();beginList();sourceTokens.forEach(s=>s?.cancel());const sourceReady=totals&&(typeof root.SVDataReadiness?.status!=='function'||root.SVDataReadiness.status(sources()).ready===true);const state=sourceTokens=sourceReady?[]:sources().map(k=>root.SVDataReadiness?.beginSource?.(k,'client-accounts'));const filter=root._ccFiltroActual||'pendiente',status=filter==='pendiente'?'pending':filter==='aldia'?'settled':'all',query=el('cc-buscador')?.value||'',filterKey=JSON.stringify([status,query]);
 let joined=false;
 const task=(async()=>{try{
  // En un refresco sin filtros, página y extracto pertenecen al mismo corte.
  const selected=detail,sequence=detailSequence,session=root._svOperacionesSesionEpoch;
  const join=()=>withLedger&&selected&&detail===selected&&sequence===detailSequence&&
   actor.role!=='administrativo'&&sameWriteActor(actor,capture())&&!query&&!requestCursor&&
   session===root._svOperacionesSesionEpoch&&selected.revision==null&&!selected.cursor&&!range().from&&!range().to;
  const readPage=async()=>{if(reader.browse){
   joined=list.revision==null&&join();
   const result=await reader.browse(query,{cursor:requestCursor,status,expectedRevision:list.revision??null},joined?selected.id:null);return[{totals:result.totals,revision:result.revision,generation:result.generation},result];}return Promise.all([reader.totals(),reader.search(query,{cursor:requestCursor,status,expectedRevision:list.revision??null})]);};
  let result;try{result=await readPage();}catch(error){if(!await prepareScope(error,at))throw error;result=await readPage();}
  const[t,p]=result;if(at!==epoch||!active())return;if(p.ledger&&(!sameWriteActor(actor,capture())||session!==root._svOperacionesSesionEpoch||!projectionAvailable())){state.forEach(s=>s?.cancel());return;}
  if(t.revision!==p.revision||t.generation!==p.generation)throw Error('Las cuentas cambiaron. Actualizá para continuar.');
  el('page-cuentacorriente')?.removeAttribute('aria-busy');totals=t.totals;Object.assign(list,{rows:p.rows,cursor:requestCursor,stack:requestStack,next:p.cursor,hasMore:p.hasMore,revision:p.revision,filterKey});verifiedList={...list,stack:list.stack.slice(),rows:list.rows.slice()};observed=p.generation+'|'+p.revision;revealRetainedProjection();state.forEach(s=>s?.ready());listPending=false;paintList();endList();watch();if(detail&&at===epoch&&(!p.ledger||sequence===detailSequence&&selected===detail)){
   const verified=p.ledger&&join()&&p.ledger.account.id===selected.id?p.ledger:null;
   await loadDetail(verified);
  }
 }catch(error){
  if(at!==epoch)return;state.forEach(s=>s?.cancel());
  const denied=[401,403].includes(error.status||error.statusCode)||/permission|denied|unauthorized/i.test(String(error.code||''))||['SV_CLIENT_ACCOUNTS_INCOMPLETE','SV_CLIENT_ACCOUNTS_SCOPE_UNPREPARED','SV_PAGE_CHANGED'].includes(error.code);
  if(!joined&&error.name!=='AbortError'&&previousTotals&&sameWriteActor(actor,capture())&&active()&&!denied){
   if(previousRows.length&&verifiedList?.filterKey===filterKey){Object.assign(list,verifiedList,{stack:verifiedList.stack.slice(),rows:verifiedList.rows.slice()});listPending=false;paintList();text('cc-contador','No se pudo actualizar. Se conserva la página verificada de estos filtros.');}
   else{el('cc-tbody')?.replaceChildren();el('cc-native-pages')?.replaceChildren();text('cc-contador','No se pudo cargar la búsqueda. Volvé a intentar.');}
   root.notify?.(error.message||'No se pudo actualizar la búsqueda.');
  }else if(error.name!=='AbortError')reportFailure(error);else el('cc-tbody')?.replaceChildren();
 }finally{if(at===epoch){pending=null;endList();}}})();pending=task;return task;
 }
 const range=()=>({from:el('cc-extracto-desde')?.value||null,to:el('cc-extracto-hasta')?.value||null});
 async function readStatement(id, options){if(!projectionAvailable())throw Error('Actualizando las cuentas.');
  const actor=capture();
  if(actor.role!=='administrativo')return reader.ledger(id,options);
  const base=root.SISVENTAS_FUNCTIONS?.cotizadorProveedor;
  if(!base)throw Error('El extracto completo no está disponible.');
  const token=await actor.auth.getIdToken();
  const query=new URLSearchParams({accountId:id});
  for(const key of ['from','to','cursor'])if(options[key]!=null)query.set(key,options[key]);
  if(options.statementRevision!=null)query.set('revision',options.statementRevision);
  const response=await root.fetch(base+'/cuentas/extracto?'+query,{headers:{Authorization:'Bearer '+token},cache:'no-store',signal:AbortSignal.timeout(30000)});
  const result=await response.json().catch(()=>null);
  if(!response.ok||!result?.ok)throw Object.assign(Error(result?.mensaje||'No se pudo consultar el extracto completo.'),{status:response.status});
  const {account}=await reader.account(id);
  return {...result,account,statementRevision:result.revision,revision:account.revision,limit:50};
 }

 function movement(row){return{fecha:row.date,concepto:(row.kind==='sale'?'Venta ':'Pago de venta ')+row.saleNumber,tipo:row.kind==='sale'?'Venta':'Pago',pagos:row.paymentKeys||[],comprobantes:[],debe:row.debitCents/100,haber:row.creditCents/100,saldo:row.balanceCents/100,ts:row.date?new Date(row.date+'T12:00:00').getTime():0};}
 function setAccount(a){root._ccNombreActual=a.identity.label;root._ccCuentaKeyActual=a.id;root._ccClienteKeyActual=a.identity.recordKey||'';root._ccMapActual={[a.id]:{key:a.id,nombre:a.identity.label,clienteFbKey:root._ccClienteKeyActual,total:a.totalCents/100,cobrado:a.paidCents/100}};text('cc-avatar',a.identity.label.split(' ').filter(Boolean).slice(0,2).map(s=>s[0]).join('').toUpperCase());text('cc-nombre',a.identity.label);text('cc-estado-lbl',a.balanceCents?'Pendiente':'Al día');text('cc-saldo-lbl','Saldo: '+money(a.balanceCents));text('cc-total',money(a.totalCents));text('cc-cobrado',money(a.paidCents));text('cc-saldo',money(a.balanceCents));}
 async function loadDetail(verifiedLedger=null){if(!active()||!detail||!projectionAvailable())return;const current=detail,at=epoch,sequence=++detailSequence,requestedRange=range();let succeeded=false,retained=false;let controls=el('cc-native-ledger-pages');if(!controls){pager('cc-native-ledger-pages',el('cc-movimientos').closest('.card'),current,()=>void loadDetail());controls=el('cc-native-ledger-pages');controls.style.display='grid';controls.style.gridTemplateColumns='auto auto auto';controls.style.justifyContent='center';}status('cc-native-ledger-pages-status','Cargando…',true);if(controls)for(const button of controls.querySelectorAll('button'))button.disabled=true;const pendingTable=el('cc-movimientos');pendingTable?.setAttribute('aria-busy','true');if(pendingTable)pendingTable.style.visibility='hidden';if(el('cc-extracto-periodo-info'))el('cc-extracto-periodo-info').style.visibility='hidden';el('cc-detail')?.setAttribute('inert','');try{const result=verifiedLedger||await readStatement(current.id,{...requestedRange,order:'desc',cursor:current.cursor,statementRevision:current.cursor?current.statementRevision:null,expectedRevision:current.revision??null});if(at!==epoch||current!==detail||sequence!==detailSequence||!active())return;Object.assign(current,{account:result.account,rows:result.rows,next:result.cursor,hasMore:result.hasMore,revision:result.revision,statementRevision:result.statementRevision});setAccount(result.account);watchClient();root._ccExtractoActual={clienteKey:root._ccClienteKeyActual,nombre:result.account.identity.label,total:result.account.totalCents/100,cobrado:result.account.paidCents/100,saldo:result.account.balanceCents/100,movimientos:result.rows.map(movement)};const table=el('cc-movimientos');table.innerHTML='<thead><tr><th>Fecha</th><th>Concepto</th><th style="text-align:right">Debe</th><th style="text-align:right">Haber</th><th style="text-align:right">Saldo</th><th>Acciones</th></tr></thead><tbody>'+result.rows.map((r,i)=>'<tr><td>'+esc(r.date?root._mostrarFecha?.(r.date)||r.date:'Sin fecha')+'</td><td>'+esc(movement(r).concepto)+'</td><td style="text-align:right">'+(r.debitCents?money(r.debitCents):'—')+'</td><td style="text-align:right;color:var(--green)">'+(r.creditCents?money(r.creditCents):'—')+'</td><td style="text-align:right">'+money(r.balanceCents)+'</td><td style="text-align:right">'+(r.kind==='payment'&&r.paymentKeys?.length&&root.permisoModulo?.('cobranzas')?'<button type="button" class="btn btn-sm" data-cc-payment="'+i+'">Ver cobro</button>':'')+receiptButtons(r,i)+(r.kind==='sale'&&(root.permisoModulo?.('detalle')||root.permisoModulo?.('venta'))?'<button type="button" class="btn btn-sm" data-cc-sale="'+esc(r.saleKey)+'">Ver venta</button>':'')+'</td></tr>').join('')+'</tbody>';for(const button of table.querySelectorAll('[data-cc-payment]'))button.onclick=()=>root.abrirCobroDesdeCuentaCorriente?.(Number(button.dataset.ccPayment));for(const button of table.querySelectorAll('[data-cc-document]'))button.onclick=()=>void documentAction(current.rows[Number(button.dataset.ccDocument)],Number(button.dataset.ccFile),button);for(const button of table.querySelectorAll('[data-cc-sale]'))button.onclick=()=>void openSale(button.dataset.ccSale,button);text('cc-extracto-periodo-info','Saldo anterior: '+money(result.openingCents)+' · Saldo final: '+money(result.closingCents));el('cc-extracto-periodo-info').style.display='';pager('cc-native-ledger-pages',table.closest('.card'),current,()=>void loadDetail());const controls=el('cc-native-ledger-pages');let counter=el('cc-movimientos-contador');if(!counter){counter=doc.createElement('strong');counter.id='cc-movimientos-contador';counter.style.cssText='color:var(--text);font-size:13px;grid-column:1 / -1;text-align:center';}const offset=current.stack.length*result.limit;counter.textContent=result.rows.length?'Mostrando '+(offset+1)+'–'+(offset+result.rows.length)+' de '+result.totalMovements+' movimientos':'Mostrando 0 de '+result.totalMovements+' movimientos';controls.style.display='grid';controls.style.gridTemplateColumns='auto auto auto';controls.style.justifyContent='center';controls.style.marginBottom='0';controls.style.paddingTop='12px';controls.insertBefore(counter,controls.firstChild);table.closest('.card').appendChild(controls);current.verifiedPage={cursor:current.cursor,stack:current.stack.slice(),range:requestedRange};succeeded=true;table.style.visibility='';el('cc-extracto-periodo-info').style.visibility='';el('cc-detail').removeAttribute('inert');restorePaymentRow();}catch(error){if(at===epoch&&current===detail&&sequence===detailSequence&&error.name!=='AbortError'){const denied=[401,403].includes(error.status||error.statusCode)||/permission|denied|unauthorized/i.test(String(error.code||''))||['SV_CLIENT_ACCOUNTS_INCOMPLETE','SV_CLIENT_ACCOUNTS_SCOPE_UNPREPARED','SV_PAGE_CHANGED'].includes(error.code);if(current.verifiedPage&&!denied&&active()&&JSON.stringify(current.verifiedPage.range)===JSON.stringify(requestedRange)){current.cursor=current.verifiedPage.cursor;current.stack=current.verifiedPage.stack.slice();el('cc-extracto-desde').value=current.verifiedPage.range.from||'';el('cc-extracto-hasta').value=current.verifiedPage.range.to||'';retained=true;el('cc-extracto-periodo-info').style.visibility='';el('cc-detail').removeAttribute('inert');}else if(!denied&&active()){el('cc-detail').removeAttribute('inert');}root.notify?.(error.message);}}finally{if(at===epoch&&current===detail&&sequence===detailSequence){if(!succeeded&&!retained){pendingTable?.replaceChildren();root._ccExtractoActual=null;}const status=el('cc-native-ledger-pages-status');if(status)status.textContent=succeeded||retained?'Página '+(current.stack.length+1):'No se pudo cargar';if(pendingTable){pendingTable.removeAttribute('aria-busy');pendingTable.style.visibility='';}const p=el('cc-native-ledger-pages'),buttons=p&&p.querySelectorAll('button');if(buttons&&buttons.length===2&&!el('cc-detail').hasAttribute('inert')){buttons[0].disabled=!current.stack.length;buttons[1].disabled=!current.hasMore;}}}}
 function retirePaymentForm(){
  // La ficha saliente pierde su formulario, no el intento que sigue en verificación.
  if(el('modal-pago-cuenta'))root.cerrarPagoCuentaCorriente?.();
  preparedSales=null;paymentRefreshing=false;
 }
 async function open(id){if(!active())return;retirePaymentForm();return showDetailOpening(()=>openDetail(id));}
 async function openDetail(id){if(!active())return;stopClient();detailSequence++;detail={id,cursor:null,stack:[]};preparedSales=null;selectedClient=null;root._ccMapActual={};root._ccExtractoActual=null;for(const key of ['cc-nombre','cc-avatar','cc-estado-lbl','cc-saldo-lbl','cc-extracto-periodo-info','cc-movimientos-contador'])text(key,'');for(const key of ['cc-total','cc-cobrado','cc-saldo'])text(key,'—');const page=el('page-cuentacorriente');page.querySelector(':scope > .card').style.display='none';page.querySelector(':scope > .metrics').style.display='none';el('cc-detail').style.display='block';await loadDetail();}
 async function openSale(key,button){if(!active()||!detail?.rows.some(r=>r.kind==='sale'&&r.saleKey===key)||!(root.permisoModulo?.('detalle')||root.permisoModulo?.('venta')))return;const at=epoch,actor=capture(),current=detail;button.disabled=true;try{
  const session=root._svOperacionesSesionEpoch,rowsAtClick=current.rows,revision=current.revision;
  const valid=()=>validActionContext(actor,at,current)&&session===root._svOperacionesSesionEpoch&&
   current.rows===rowsAtClick&&current.revision===revision&&current.rows.some(r=>r.kind==='sale'&&r.saleKey===key);
  const direct=root.SISVENTAS_FUNCTIONS?.saleOriginalSDK===true&&actor.role==='admin'&&root.permisoModulo?.('detalle')===true;
  const result=direct?{record:await root.SVCommercialPagesReader.saleOriginal(root,key,actor,valid)}:
   await root.SVCommercialOwnership.request('ventas','registro/'+encodeURIComponent(key));
  if(!valid())return;
  if(!result.record||typeof result.record!=='object'||Array.isArray(result.record))throw Error('No se encontró la venta autorizada.');const record={...result.record,fbKey:key},rows=root.ventasList||(root.ventasList=[]),index=rows.findIndex(v=>v.fbKey===key);if(index<0)rows.push(record);else rows[index]=record;root._ventaDesdeHistorialOrigen='cuentacorriente';root.svNavegarDirecto('detalle',()=>{root.verDetalleVenta(key);root._ventaDesdeHistorialOrigen='cuentacorriente';});}catch(error){if(validActionContext(actor,at,current))root.notify?.(([401,403].includes(error.status||error.statusCode)||(actor.role!=='admin'&&(error.status||error.statusCode)===404))||/sin acceso|permiso|no autoriz/i.test(error.message)?'No tenés permiso para ver esta venta.':error.message);}finally{if(button.isConnected)button.disabled=false;}}
 function documents(row){return[...(row.receiptPaymentKeys||[]).map(paymentKey=>({paymentKey})),...(row.embeddedTokens||[]).map(token=>({saleKey:row.saleKey,token}))];}
 function receiptButtons(row,index){return documents(row).map((_,file)=>'<button type="button" class="btn btn-sm btn-icon" data-cc-document="'+index+'" data-cc-file="'+file+'" title="Ver comprobante'+(file?' '+(file+1):'')+'" aria-label="Ver comprobante'+(file?' '+(file+1):'')+'"><i class="ti ti-paperclip"></i></button>').join('');}
 async function documentAction(row,file,button){if(!active()||!detail||doc.hidden)return;const ref=documents(row)[file];if(!ref)return;const at=epoch,actor=capture(),current=detail,accountId=detail.id;button.disabled=true;try{const token=await actor.auth.getIdToken();if(!validActionContext(actor,at,current))return;const base=root.SISVENTAS_FUNCTIONS?.cotizadorProveedor;if(!base)throw Error('No se pudo abrir el comprobante.');const response=await root.fetch(base+(ref.paymentKey?'/cuentas/comprobante':'/cuentas/comprobante-embebido')+'?'+new URLSearchParams({accountId,...ref}),{headers:{Authorization:'Bearer '+token},cache:'no-store',signal:AbortSignal.timeout(60000)}),result=await response.json();if(!validActionContext(actor,at,current))return;if(!response.ok||!result.ok)throw Error(result.mensaje||'No se pudo abrir el comprobante.');root.abrirVisorComprobanteSistema?.(result.document,'Comprobante de cobro');}catch(error){if(validActionContext(actor,at,current))root.notify?.(error.message);}finally{if(button.isConnected)button.disabled=false;}}
 function clientMeta(){let node=el('cc-client-meta');if(!node&&el('cc-nombre')){node=doc.createElement('div');node.id='cc-client-meta';node.style.cssText='font-size:12px;color:var(--text3);margin-top:4px;overflow-wrap:anywhere';el('cc-nombre').after(node);}return node;}
 function stopClient(preserve=false){clientStop?.();clientStop=null;clientWatch=null;if(preserve)return;selectedClient=null;const node=el('cc-client-meta');if(node)node.textContent='';}
 function clientContext(current,actor,id){return active()&&!doc.hidden&&detail===current&&detail?.account?.identity?.recordKey===id&&root.permisoModulo?.('clientes')===true&&sameWriteActor(actor,capture());}
 function watchClient(){const current=detail,id=current?.account?.identity?.recordKey;if(!id||root.permisoModulo?.('clientes')!==true||!active()||doc.hidden||typeof root.fbOnValue!=='function'){stopClient();return;}if(clientWatch?.id===id&&clientWatch.current===current&&sameWriteActor(clientWatch.actor,capture()))return;stopClient();const actor=capture(),watch={id,current,actor,fingerprint:null};clientWatch=watch;const stopRead=root.fbOnValue(root.fbRef(actor.db,'sisventas/clientes/'+id),snap=>{if(clientWatch!==watch)return;if(!clientContext(current,actor,id)){stopClient();return;}const value=snap.val();if(!value||typeof value!=='object'||Array.isArray(value)){selectedClient=null;const node=clientMeta();if(node)node.textContent='La ficha del cliente ya no está disponible.';return;}const metadata=JSON.stringify([value.nombre||'',value.direccion||'',value.telefono||value.celular||'',value.email||'']),changed=watch.fingerprint!==null&&watch.fingerprint!==metadata;watch.fingerprint=metadata;selectedClient={...value,fbKey:id};const node=clientMeta();if(node)node.textContent=[value.direccion,value.telefono||value.celular,value.email].filter(v=>typeof v==='string'&&v.trim()).join(' · ');if(changed)root.notify?.('Datos del cliente actualizados.');},()=>{if(clientWatch!==watch)return;selectedClient=null;const node=clientMeta();if(node)node.textContent='No se pudo verificar la ficha del cliente. Volvé a abrirla.';});if(clientWatch===watch)clientStop=stopRead;else stopRead?.();}
 async function hydrateClient(){const id=detail?.account?.identity?.recordKey;if(!id||root.permisoModulo?.('clientes')!==true)return null;const current=detail,actor=capture(),at=epoch,value=(await root.fbGet(root.fbRef(actor.db,'sisventas/clientes/'+id))).val();if(!validActionContext(actor,at,current))throw Object.assign(Error('La cuenta cambió.'),{name:'AbortError'});if(!value)throw Error('La ficha del cliente ya no está disponible.');selectedClient={...value,fbKey:id};return selectedClient;}
 async function refresh(){if(!active()||doc.hidden||!projectionAvailable())return;const modal=el('modal-pago-cuenta');if(modal&&root._pagoCuentaGuardando){deferredRefresh=true;return;}preparedSales=null;selectedClient=null;if(detail){detail.cursor=null;detail.stack=[];detail.revision=null;}list.cursor=null;list.stack=[];list.revision=null;const button=modal?.querySelector('#ccp-guardar');if(button){paymentRefreshing=true;button.disabled=true;}const task=load(false,!modal),at=epoch;await task;if(!modal)return;if(at!==epoch||!active()||el('modal-pago-cuenta')!==modal)return;try{if(!totals||detail?.revision!==list.revision)throw Error('No se pudo actualizar la deuda. Volvé a actualizar antes de registrar el pago.');preparedSales=pendingSales(await allMembers('sales'));root.actualizarVistaPagoCuentaCorriente?.();const description=modal.querySelector('#ccp-description');if(description)description.textContent=(detail.account.identity.label||'Cliente')+' · deuda '+money(preparedSales.reduce((sum,sale)=>sum+sale._svAccountBalanceCents,0));if(button)button.disabled=false;}catch(error){preparedSales=null;root.notify?.(error.message);}finally{paymentRefreshing=false;}}
 function wrap(name,handler){if(typeof root[name]!=='function')return;original[name]=root[name];root[name]=function(...args){return claim()?handler.apply(this,args):original[name].apply(this,args);};}
 function stopFullSources(){root.SVCommercialOwnership?.stopDomain?.('ventas');root._svPagosStop?.();root._svPagosStop=null;root._pagosListenerActivo=false;if(typeof root._svClientesStop==='function'){root._svClientesStop();root._svClientesStop=null;root._clientesListenerActivo=false;root._clientesSnapshotToken=(root._clientesSnapshotToken||0)+1;}for(const name of ['clientesUnificados','clientesUnificadosIndice']){const stop=root._svModuleListeners?.[name];if(typeof stop==='function'){stop();if(root._svModuleListeners[name]===stop)delete root._svModuleListeners[name];}}}
 function currentEntry(entry){return !!entry&&entry.at===epoch&&target()&&allowed()&&!doc.hidden&&sameWriteActor(entry.actor,capture())&&capture().route===entry.actor.route;}
 async function enter(legacy){let entry;try{if(!target()||!allowed()||doc.hidden)return;if((rolloutEnabled()||coordinationObserved)&&!projectionAvailable())return;if(bootContext&&(bootContext.auth!==capture().auth||bootContext.db!==capture().db||contextKey!==key()))reset();showAdminMetrics();entry={actor:capture(),at:epoch};if(rolloutEnabled()||coordinationObserved){opening=entry;beginList();}const on=await start();if(!currentEntry(entry))return;if(on){root._fbCargaTodoActiva=true;stopFullSources();if(paymentPoint?.restoring&&validPaymentPoint(paymentPoint)){
   list.cursor=paymentPoint.cursor;list.stack=paymentPoint.stack.slice();list.revision=paymentPoint.revision;
   return pending||load();
  }
  return pending||(el('modal-pago-cuenta')?refresh():load());}endList();
  if(opening===entry){
   opening=null;
   // La pantalla pudo dibujarse esperando clientAccounts antes de elegir las fuentes clásicas.
   root.SVDataReadiness?.render?.();
  }
  // La comprobación de disponibilidad retiró el mapa al entrar. Reanudar sólo el retorno clásico.
  root.SVClientAccountLegacyReconcile?.handoff?.();
  return typeof legacy==='function'?legacy():original.svCargarDatosDePaginaActual?.('cuentacorriente');}catch(error){if(entry&&!currentEntry(entry))return;reportFailure(error);}finally{if(opening===entry)opening=null;}}
 for(const name of ['svCargarDatosDePaginaActual','fbCargarTodo','fbCargarVentas','fbCargarPagos','fbCargarClientes','fbCargarClientesUnificados'])wrap(name,(...args)=>enter(()=>original[name](...args)));
 wrap('actualizarConciliacionComercial',()=>{if(active()&&totals)paintList();});wrap('renderTablaCuentaCorriente',()=>{if(active()&&totals)paintList();});wrap('_ccEsperarFuentesCompletas',()=>!!totals);
 wrap('buscarCC',()=>{if(ageFilter){ageFilter.cursor=0;ageFilter.stack=[];paintList();return;}clearTimeout(searchTimer);epoch++;(reader?.cancel||reader?.reset)?.call(reader);pending=null;beginList();searchTimer=root.setTimeout(()=>{searchTimer=null;if(active()&&!doc.hidden)void load(true);},180);});
 wrap('setFiltroCC',filter=>{if(!['pendiente','todos','aldia'].includes(filter))return;root._ccFiltroActual=filter;for(const f of ['pendiente','todos','aldia'])if(el('cc-filtro-'+f))el('cc-filtro-'+f).className='btn btn-sm'+(f===filter?' btn-primary':'');if(ageFilter){ageFilter.cursor=0;ageFilter.stack=[];paintList();return;}return active()?load(true):enter();});
 if(typeof root.verCuentaClienteReal==='function'){original.verCuentaClienteReal=root.verCuentaClienteReal;root.verCuentaClienteReal=function(...args){return claim()?open(...args):showDetailOpening(()=>original.verCuentaClienteReal.apply(this,args));};}
 wrap('volverListaCuentaCorriente',()=>{retirePaymentForm();clearPaymentReturn();closeDetailOpening();stopClient();detail=null;preparedSales=null;selectedClient=null;el('cc-detail').style.display='none';const page=el('page-cuentacorriente');page.querySelector(':scope > .card').style.display='';page.querySelector(':scope > .metrics').style.display='';paintList();});
 wrap('_ccClienteParaExtracto',()=>selectedClient||{});
 wrap('verClienteDesdeCC',async()=>{try{const client=await hydrateClient();if(!client)throw Error('Esta cuenta no tiene una ficha de cliente verificada o tu rol no permite abrirla.');const rows=root.clientesData||(root.clientesData=[]),at=rows.findIndex(c=>c.fbKey===client.fbKey);if(at<0)rows.push(client);else rows[at]=client;return original.verClienteDesdeCC();}catch(error){if(error?.name!=='AbortError')root.notify?.(error.message);}});
 wrap('abrirCobroDesdeCuentaCorriente',index=>{const row=detail?.rows?.[index];if(!active()||doc.hidden||!row?.paymentKeys?.length||root.permisoModulo?.('cobranzas')!==true)return;const field=id=>el(id)?.value||'',content=doc.querySelector('.content'),retorno={nativeAccount:true,uid:root.currentUserUid,cuenta:detail.id,desde:field('cc-extracto-desde'),hasta:field('cc-extracto-hasta'),busqueda:field('cc-buscador'),filtro:root._ccFiltroActual,scroll:content?.scrollTop||0,scrollPagina:doc.scrollingElement?.scrollTop||0,cobTexto:field('cob-buscador'),cobMedio:field('cob-filtro-medio'),cobFiltro:root._cobFiltroActual,cobPagina:root._cobPaginaActual};const paymentKeys=row.paymentKeys.slice(),actor=capture();
 const point={actor,session:root._svOperacionesSesionEpoch,retorno,paymentKeys,detail,cursor:list.cursor,stack:list.stack.slice(),revision:list.revision,left:el('cc-movimientos')?.parentElement?.scrollLeft};
 root.showPage('cobranzas');if(route()!=='cobranzas'||!validPaymentPoint(point))return;paymentPoint=point;root._ccRetornoCobro=retorno;root._ccCobrosSeleccionados=paymentKeys;root._cobOrigenVentaId=null;if(el('page-cobranzas'))el('page-cobranzas').dataset.ccConsulta='1';if(el('cob-volver-cuenta'))el('cob-volver-cuenta').style.display='';for(const id of ['cob-buscador','cob-filtro-medio'])if(el(id))el(id).value='';root._cobPaginaActual=1;root.setFiltroCob?.('todos');});
 wrap('aplicarFiltroExtractoCuentaCorriente',()=>{if(detail){detail.cursor=null;detail.stack=[];return loadDetail();}});wrap('limpiarFiltroExtractoCuentaCorriente',()=>{for(const id of ['cc-extracto-desde','cc-extracto-hasta'])el(id).value='';if(detail){detail.cursor=null;detail.stack=[];return loadDetail();}});
 // Financial actions and printing are enabled only after their complete client
 // membership has been loaded, never by substituting a visible fifty-row page.
 async function allMembers(kind){if(!projectionAvailable())throw Error('Actualizando las cuentas.');if(!detail?.account)throw Error('Abrí la cuenta antes de continuar.');const current=detail,at=epoch,revision=current.revision,rows=[];let cursor=null;do{const page=await reader.members(current.id,kind,{cursor,expectedRevision:revision});if(at!==epoch||current!==detail||current.revision!==revision||!active())throw Error('La cuenta cambió.');rows.push(...page.rows);cursor=page.hasMore?page.cursor:null;}while(cursor);if(rows.length!==current.account[kind==='sales'?'salesRecords':'paymentRecords'])throw Error('No se pudo verificar el historial completo de esta cuenta.');return rows;}
 function pendingSales(rows){return rows.filter(v=>!v.cancelled&&v.balanceCents>0).map(v=>({...(v.presupuestoFbKey?{presupuestoFbKey:v.presupuestoFbKey}:{}),...(v.conversionId?{conversionId:v.conversionId}:{}),fbKey:v.key,id:v.number,cliente:v.client,clienteFbKey:v.clientRecordKey||'',total:v.totalCents/100,totalPagado:v.paidCents/100,fecha:v.date,_svAccountBalanceCents:v.balanceCents})).sort((a,b)=>a.fecha.localeCompare(b.fecha)||a.fbKey.localeCompare(b.fbKey));}
 wrap('confirmarPagoCuentaCorriente',async()=>{if(paymentRefreshing||!preparedSales){root.notify?.('Esperá a que termine de actualizarse la deuda.');return;}try{return await original.confirmarPagoCuentaCorriente();}finally{if(deferredRefresh){deferredRefresh=false;if(active())await refresh();}}});
 wrap('abrirPagoCuentaCorriente',async()=>{try{preparedSales=pendingSales(await allMembers('sales'));paymentRefreshing=false;return original.abrirPagoCuentaCorriente();}catch(error){preparedSales=null;root.notify?.(error.message);}});
 wrap('_ccVentasPendientesActuales',()=>preparedSales||[]);wrap('_svSaldoPendienteVenta',v=>Number.isSafeInteger(v?._svAccountBalanceCents)?v._svAccountBalanceCents/100:original._svSaldoPendienteVenta(v));
 let paymentPoint=null;
 function validPaymentPoint(point){
  return !!point&&point.detail===detail&&point.session===root._svOperacionesSesionEpoch&&allowed()&&sameWriteActor(point.actor,capture());
 }
 function clearPaymentReturn(){
  paymentPoint=null;
  if(root._ccRetornoCobro?.nativeAccount){root._ccLimpiarCobroSeleccionado?.();root._ccRetornoCobro=null;}
 }
 function resumePayment(){
  const point=paymentPoint,ret=point?.retorno;
  if(!ret||point.restoring)return;
  if(!validPaymentPoint(point)||root._ccRetornoCobro!==ret){clearPaymentReturn();return;}
  point.restoring=true;root._ccLimpiarCobroSeleccionado?.();root._ccRetornoCobro=null;
  for(const[id,value]of Object.entries({'cob-buscador':ret.cobTexto,'cob-filtro-medio':ret.cobMedio,'cc-buscador':ret.busqueda,'cc-extracto-desde':ret.desde,'cc-extracto-hasta':ret.hasta}))if(el(id))el(id).value=value||'';
  root._cobFiltroActual=ret.cobFiltro;root._cobPaginaActual=ret.cobPagina;root._cobUltimaConsulta=JSON.stringify([ret.cobTexto,ret.cobMedio,ret.cobFiltro]);
  root._ccFiltroActual=ret.filtro;
 }
 function restorePaymentRow(){
  const point=paymentPoint;if(!point?.restoring)return;
  paymentPoint=null;if(!active()||!validPaymentPoint(point))return;
  const index=detail.rows.findIndex(row=>row.kind==='payment'&&JSON.stringify(row.paymentKeys)===JSON.stringify(point.paymentKeys));
  if(index<0)return;
  const table=el('cc-movimientos'),content=doc.querySelector('.content');
  table?.querySelector('[data-cc-payment="'+index+'"]')?.focus?.({preventScroll:true});
  if(table?.parentElement&&point.left!=null)table.parentElement.scrollLeft=point.left;
  if(content)content.scrollTop=point.retorno.scroll;
  if(doc.scrollingElement)doc.scrollingElement.scrollTop=point.retorno.scrollPagina;
 }
 const returnFromPayment=root.volverACuentaDesdeCobro;
 if(typeof returnFromPayment==='function')root.volverACuentaDesdeCobro=function(){
  if(!root._ccRetornoCobro?.nativeAccount)return returnFromPayment.apply(this,arguments);
  if(!validPaymentPoint(paymentPoint)||paymentPoint.retorno!==root._ccRetornoCobro||route()!=='cobranzas'){clearPaymentReturn();return;}
  const back=root._svNavegandoAtras;root._svNavegandoAtras=true;
  try{root.showPage('cuentacorriente');}finally{root._svNavegandoAtras=back;}
 };
 wrap('imprimirExtractoCuentaCorriente',async()=>{if(!detail)return;try{const current=detail,at=epoch,revision=current.revision,rows=[];let cursor=null,official;do{const result=await readStatement(current.id,{...range(),order:'desc',cursor,statementRevision:official?.statementRevision,expectedRevision:revision});if(result.statementRevision!=null)official=result;if(at!==epoch||detail!==current||current.revision!==revision||!active())return;rows.push(...result.rows);cursor=result.hasMore?result.cursor:null;}while(cursor);await hydrateClient();if(at!==epoch||detail!==current||current.revision!==revision||!active())return;const previous=root._ccExtractoActual;root._ccExtractoActual={...previous,ordenMovimientos:'desc',movimientos:rows.map(movement),periodoOficial:official};try{return original.imprimirExtractoCuentaCorriente();}finally{root._ccExtractoActual=previous;}}catch(error){root.notify?.(error.message);}});
 doc.addEventListener('sisventas:page-changed',()=>{if(target()&&allowed()&&!doc.hidden){resumePayment();void enter();}else if(claimed||opening||availabilityStop){retireAvailability();claimed=false;cancel();root.SVDataReadiness?.invalidate?.(sources());}});
 doc.addEventListener('sisventas:page-changed',()=>{if(!target()&&(route()!=='cobranzas'||paymentPoint?.restoring))clearPaymentReturn();});
 // A readiness flag can still belong to the previous role or database.
 let retiredDebt=null,debtSnapshot=null;
 const debtInputs=()=>[root.ventasList,root._historialPagosCompleto,root.clientesData];
 function retireDebt(){
  debtSnapshot=null;
  retiredDebt=new WeakSet(debtInputs().filter(value=>value&&typeof value==='object'));
  root._ccMapActual=null;
  root._ccExtractoActual=null;
  text('kpi-deuda','—');text('kpi-deuda-sub','—');
  root.marcarDashboardDatosSucios?.();
 }
 function dashboardDebtReady(reconciled=false,amount,label){
  const actor=capture(),inputs=debtInputs(),generation=root.SVDataReadiness?.snapshotEpoch?.();
  const domains=['ventas','pagos','clientes'];
  if(!allowed()||root.permisoModulo?.('dashboard')!==true||!root.tienePermiso?.('dashboard.metricasGlobales')||
     !actor.db||!actor.uid||actor.auth?.uid!==actor.uid||domains.some(key=>root.svPuedeLeerDominio?.(key)!==true))return false;
  if(retiredDebt&&inputs.some(value=>!value||retiredDebt.has(value)))return false;
  // Firebase marks the source ready after reconciliation returns. Keep only
  // the display values for this exact map, actor and set of inputs.
  if(reconciled)debtSnapshot={actor,inputs,generation,map:root._ccMapActual,amount,label};
  const snapshot=debtSnapshot;
  if(!snapshot||snapshot.generation!==generation||!sameWriteActor(snapshot.actor,actor)||snapshot.map!==root._ccMapActual||
     snapshot.inputs.some((value,i)=>value!==inputs[i]))return false;
  const state=root.SVDataReadiness?.status?.(domains);
  if(!state?.ready||state.errors?.length)return false;
  retiredDebt=null;
  return true;
 }
 function refreshDashboardDebt(){
  if(!debtSnapshot||route()!=='dashboard'||root.SVCommercialPagesHost?.activeRoute())return;
  const ready=dashboardDebtReady();
  const amount=ready?debtSnapshot.amount:'—',label=ready?debtSnapshot.label:'—';
  if(el('kpi-deuda')?.textContent!==amount)text('kpi-deuda',amount);
  if(el('kpi-deuda-sub')?.textContent!==label)text('kpi-deuda-sub',label);
 }
 doc.addEventListener('sisventas:data-state-changed',refreshDashboardDebt);
 doc.addEventListener('sisventas:permissions-changed',()=>{retireDebt();if(!allowed())reset();else clearPaymentReturn();});
 for(const event of ['sisventas:session-ended','sisventas:role-changed','sisventas:session-changed','sisventas:database-changed'])doc.addEventListener(event,()=>{reset();if(event==='sisventas:session-ended')debtSnapshot=null;else retireDebt();});
 // Los cobros verificados ya emiten commercial-write-confirmed incluso tras recargar.
 // Sólo las operaciones anteriores requieren observar el fin de la consulta.
 // La consulta sólo invalida la vista. Los importes siempre salen del lector.
 doc.addEventListener('sisventas:labor-write-recovery',event=>{
  const state=event.detail;
  if(state?.status==='checking'){
   recoveryView=!state.paymentView&&active()&&!doc.hidden&&!root._pagoCuentaGuardando&&state.uid===root.currentUserUid?
    {actor:capture(),epoch,detail,account:root._ccCuentaKeyActual,client:root._ccClienteKeyActual}:null;
   return;
  }
  const view=recoveryView;
  recoveryView=null;
  if(!view||state!==null||!active()||view.epoch!==epoch||view.detail!==detail||
     view.account!==root._ccCuentaKeyActual||view.client!==root._ccClienteKeyActual||
     !sameWriteActor(view.actor,capture()))return;
  void refresh();
 });
 doc.addEventListener('visibilitychange',()=>{if(doc.hidden)suspendVisibility();else{resumeVisibility();refreshDashboardDebt();}});doc.addEventListener('sisventas:commercial-write-confirmed',()=>{if(active()&&!doc.hidden)void refresh();else if(suspended)suspended.warm=false;});
 return Object.freeze({dashboardDebtReady,openLegacyReturn(id,valid){
  return showDetailOpening(()=>{
   if(enabled!==false||!valid()||!original.verCuentaClienteReal)return false;
   original.verCuentaClienteReal.call(root,id);return true;
  });
 },get legacyReady(){return enabled===false&&(!availabilityStop||availabilityStatus==='ready');},get claimed(){return target()&&allowed()&&(claimed||currentEntry(opening));},active,canRetainView,coordinated:()=>writeCoordinationObserved||coordinationObserved||(sameWriteActor(writeScope?.actor,capture())?writeScope.coordinated:enabled===true&&contextKey===key()),prepareWrite,start,ensure(...args){if(availabilityStatus==='error'){availabilityStop?.retry?.();return;}return enter(...args);},refresh(){if(availabilityStatus==='error'){availabilityStop?.retry?.();return;}return refresh();},reset});
}
return Object.freeze({install});
});
