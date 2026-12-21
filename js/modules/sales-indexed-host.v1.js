(function(root){'use strict';let preview=null,requestFilters=null;let paused=false,presentation=null,watchGeneration=0,resumingTask=null;let dashboardPresentation=null,bootReady=false,enabled=false,bootTask=null,reader=null,meta=null,recent=[],state=null,epoch=0,pending=null,stop=null,lastRevision=null,lastRoute='',metaContext=null,lastGeneration=null,offlineNotified=false,detailSequence=0,detailIntent=null;const route=()=>root._svPaginaDesdeRuta?.()||String(location.hash).replace(/^#\//,'');const capture=()=>({uid:root.currentUserUid,role:root.currentRole,auth:root.fbAuth?.currentUser,db:root.fbDB,permissionRevision:root.PERMISOS_ROLES?.[root.currentRole]?.indiceRevision||0,route:route(),hidden:document.hidden,viewing:!!root._impersonacionOriginal,online:root.navigator?.onLine!==false&&root.SVConnectionMonitor?.canSync?.()!==false});const target=()=>!root.SVPostventaDemand?.claimsPointView('detalle')&&(route()==='detalle'||route()==='dashboard'&&(root.currentRole==='admin'||root.tienePermiso?.('dashboard.metricasGlobales')===true||root.tienePermiso?.('ventas.verDashboard')===true));const activeRoute=()=>enabled&&target()&&!root._impersonacionOriginal&&root.svPuedeLeerDominio?.('ventas')===true&&(root.permisoModulo?.('detalle')===true||root.permisoModulo?.('venta')===true);const sameActor=(a,b)=>!!a&&!!b&&a.uid===b.uid&&a.role===b.role&&a.auth===b.auth&&a.db===b.db&&a.permissionRevision===b.permissionRevision&&!b.hidden&&!b.viewing&&b.online!==false;const same=(a,b)=>sameActor(a,b)&&a.route===b.route;const text=(id,v)=>{const e=document.getElementById(id);if(e)e.textContent=v;if(id==='ventas-search-status'){const input=document.getElementById('ventas-search');if(v)input?.setAttribute('data-sv-paged-status',v);else input?.removeAttribute('data-sv-paged-status');}};const money=n=>(n/100).toLocaleString('es-AR',{style:'currency',currency:'ARS',minimumFractionDigits:2});
// Only the rendered list is reusable. Detail and write checks stay independent.
const livePages=new Map();
let annual=null,liveConfig=null, liveCoverage=false, background=null;
const firstFilters={text:'',month:'',status:'',cancelled:false};
function discardPages(){
 annual=null;livePages.clear();
 const job=background; background=null;
 job?.reader?.reset(); job?.label?.remove();
}
function isLive(c){
 return stop&&liveCoverage&&activeRoute()&&sameActor(c,capture())&&sameActor(metaContext,capture())&&
  c.auth&&c.db&&liveConfig?.generation===lastGeneration&&meta?.generation===lastGeneration&&
  Number.isSafeInteger(lastRevision)&&lastRevision>0&&meta.revision===lastRevision;
}
function remember(c,f,page){
 if(!page||!isLive(c)||page.revision!==lastRevision||page.generation!==lastGeneration)return;
 const key=JSON.stringify(f);
 livePages.delete(key);
 if(livePages.size>=10)livePages.delete(livePages.keys().next().value);
 livePages.set(key,{context:c,page:JSON.parse(JSON.stringify(page))});
}
function reuse(c,f){
 if(!isLive(c))return null;
 const key=JSON.stringify(f),hit=livePages.get(key);
 if(hit&&sameActor(hit.context,c)&&hit.page.revision===lastRevision&&hit.page.generation===lastGeneration)
  return JSON.parse(JSON.stringify(hit.page));
 if(background?.task&&background.key===key&&sameActor(background.context,c))return background.task;
 return null;
}
function annualMatches(c,f,cursor){
 if(!annual||!isLive(c)||!sameActor(annual.context,c)||annual.year!==root.svFechaLocalISO().slice(0,4)||
   annual.revision!==lastRevision||annual.generation!==lastGeneration)return null;
 return reader.localSales(annual,f,cursor);
}
function scheduleSales(){
 if(!dashboardPresentation||route()!=='dashboard'||background||!root.setTimeout||root.navigator?.connection?.saveData||
   /^(slow-)?2g$/.test(root.navigator?.connection?.effectiveType)||!isLive(capture())||annualMatches(capture(),firstFilters,null))return;
 const c=capture();
 // Both live subscriptions have verified this session and revision after resume.
 const saved=reader.cachedYear?.(root.svFechaLocalISO().slice(0,4),meta);
 if(saved){annual={...saved,context:c};return;}
 const job={key:JSON.stringify(firstFilters),context:c};
 background=job;
 const run=()=>{
  if(background!==job)return;
  if(!same(c,capture())||!isLive(c)||pending||!reader.yearSales){background=null;return;}
  const label=document.createElement?.('div');
  if(label){
   job.label=label;label.setAttribute('role','status');
   label.textContent='Cargando Ventas en segundo plano…';
   label.style.cssText='position:fixed;bottom:calc(12px + env(safe-area-inset-bottom));left:50%;transform:translateX(-50%);pointer-events:none;z-index:50;color:#eef4ff;background:#172335f2;padding:6px 13px;border-radius:16px;font:13px system-ui;white-space:nowrap';
   document.body?.appendChild(label);
  }
  job.reader=root.SVCommercialPagesReader.create({sdk:salesSdk(),capture:()=>({...capture(),route:'sales-preview',hidden:document.hidden||!activeRoute()})});
  const year=root.svFechaLocalISO().slice(0,4);
  job.task=job.reader.page('sales',{expectedRevision:lastRevision}).then(raw=>{
   if(job!==background||!isLive(c))return null;
   const page=raw.rows.some(row=>row.cancelled!==false)?null:raw;
   if(page)remember(c,firstFilters,page);
   if(!raw.scanned){annual={...raw,context:c,year,all:true};return raw;}
   job.reader.yearSales(year,lastRevision,n=>{
    if(label&&background===job)label.textContent='Cargando Ventas de '+year+' en segundo plano · '+n;
   }).then(result=>{
    if(background===job&&isLive(c)&&result.generation===lastGeneration&&result.revision===lastRevision)
     {annual={...result,context:c};if(route()==='detalle'&&state&&!pending&&!preview)updateYearHint();}
   }).catch(()=>{}).finally(()=>{job.label?.remove();if(background===job)background=null;});
   job.continuing=true;return page;
  }).catch(()=>null).finally(()=>{if(job.continuing)return;job.label?.remove();if(background===job)background=null;});
 };
 if(root.requestIdleCallback)root.requestIdleCallback(run,{timeout:1800});else root.setTimeout(run,0);
}
function watchConfig(id,actor){
 liveCoverage=false;liveConfig=null;
 return root.fbOnValue(root.fbRef(actor.db,'sv_commercial_pages_config'),s=>{
  if(id!==watchGeneration||!sameActor(actor,capture()))return;
  const cfg=s.val();
  if(cfg?.schema!==1||cfg.ready!==true||cfg.searchReady!==true||cfg.searchSchema!==1||!cfg.generation){
   discardPages();liveConfig=null;return;
  }
  if(liveConfig?.generation!==cfg.generation)discardPages();
  liveConfig=cfg;scheduleSales();
 },()=>{if(id===watchGeneration){discardPages();liveConfig=null;}});
}
function salesSdk(){return {ref:root.fbRef,get:root.fbGet,query:root.fbQuery,orderByKey:root.fbOrderByKey,startAt:root.fbStartAt,limitToFirst:root.fbLimitToFirst};}
function filters(){const f=root._filtrosVentas||{},today=root.svFechaLocalISO();return{text:f.texto||'',month:f.mes||(f.tab==='mes'?today.slice(0,7):''),status:f.estado||'',cancelled:f.tab==='anuladas',...(f.tab==='hoy'?{day:today}:f.tab==='cobrar'?{pending:true}:f.tab==='instalar'?{installPending:true}:f.tab==='facturadas'?{invoiced:true}:{})};}
function dayTotals(day){return meta?.totals?.days?.[day]||{salesCents:0,netCents:0,paidCents:0,ivaCents:0,sales:0,payments:0};}function monthTotals(month){const out={salesCents:0,netCents:0,paidCents:0,ivaCents:0,sales:0,payments:0};for(const[d,v]of Object.entries(meta?.totals?.days||{}))if(d.startsWith(month))for(const k of Object.keys(out))out[k]+=v[k]||0;return out;}
function paintSalesStats(){if(!activeRoute())return false;if(!meta||!sameActor(metaContext,capture())){for(const k of ['vm-total-mes','vm-cobrado','vm-pendiente','vm-iva'])text(k,capture().online===false?'Sin conexión':'Cargando…');return true;}const m=monthTotals(root.svMesLocalISO()),all=meta.totals;text('vm-total-mes',money(m.salesCents));text('vm-cobrado',money(m.paidCents));text('vm-pendiente',money(all.debtCents));text('vm-iva',money(m.ivaCents));text('vm-total-sub',m.sales+' ventas en el mes');text('vm-cobrado-sub',m.payments+' pagos registrados en el mes');text('vm-pendiente-sub',all.debtorCount+' clientes con saldo');return true;}
function legacy(r){return{...(r.presupuestoFbKey?{presupuestoFbKey:r.presupuestoFbKey}:{}),...(r.conversionId?{conversionId:r.conversionId}:{}),fbKey:r.key,id:r.number,cliente:r.client,clienteFbKey:r.clientRecordKey,fecha:r.date,total:r.totalCents/100,subtotal:r.netCents/100,iva:r.ivaCents/100,totalPagado:r.paidCents/100,montoPagado:r.paidCents/100,estadoPago:r.status,estadoInst:r.installation,anulada:r.cancelled,observaciones:r.notes,creadorOriginalNombre:r.author,creadaPor:r.author,creadaPorUid:r.authorUid,responsableUid:r.ownerUid,responsableNombre:r.assignedName,factura:r.invoiceCae?{cae:r.invoiceCae}:null,notaCredito:r.noteCreditCae?{cae:r.noteCreditCae}:null,_svPageRow:r,_svPagedSummary:true};}
// A verified page is a snapshot of one filter, never a preview of another one.
let heldListLayout=null;
function searchStatus(message,loading=false){
 const feedback=document.getElementById('ventas-buscando');
 if(feedback){
  const show=loading&&!preview?.verified&&!!preview?.waiting&&route()==='detalle'&&!root._svSalesDraftGrid;
  feedback.style.display=show?'flex':'none';
  if(show){feedback.querySelector('span').textContent=preview.inputText?'Buscando ventas…':'Cargando ventas…';text('ventas-search-status','');return;}
 }
 text('ventas-search-status',message);const node=document.getElementById('ventas-search-status');if(loading&&node&&root.SisVentas?.carga?.estado)node.innerHTML=root.SisVentas.carga.estado(message);}
function holdListLayout(){if(heldListLayout)return;const node=document.getElementById('ventas-tbl')?.closest?.('.table-wrap');if(!node?.style||!node.getBoundingClientRect)return;const height=node.getBoundingClientRect().height;if(height>0){heldListLayout={node,minHeight:node.style.minHeight};node.style.minHeight=height+'px';}}
function releaseListLayout(){if(!heldListLayout)return;heldListLayout.node.style.minHeight=heldListLayout.minHeight;heldListLayout=null;}
function previewSearch(value){
 if(route()!=='detalle'||!state||!meta)return;
 if(!activeRoute()||!sameActor(metaContext,capture())){retireVerified();return;}
 if(!pending&&state.filters?.text===String(value||'').trim()&&JSON.stringify(state.filters)===JSON.stringify(filters())){preview=null;paint();return;}
 if(!String(value||'').trim()&&pending&&requestFilters?.text===''){paint();return;}
 // Some callers submit synchronously in their target handler; preserve that exact request.
 if(!pending||requestFilters?.text!==String(value||'').trim()){epoch++;reader.reset({retainPages:true});pending=null;requestFilters=null;document.getElementById('ventas-list-view')?.removeAttribute('aria-busy');}
 const inputText=String(value||'').trim(),currentFilters={...filters(),text:inputText};
 if(JSON.stringify(state.filters)===JSON.stringify(currentFilters)){
  preview={inputText,rows:state.rows,verified:true,waiting:false,message:''};paint();return;
 }
 let hint='';try{if(inputText)root.SVSalesSearchModel?.query(inputText);}catch(e){hint=e.message;}
 preview={inputText,rows:[],waiting:!hint,message:hint||'Cargando…'};paint();
}
document.addEventListener('input',event=>{if(event.target?.id==='ventas-search')previewSearch(event.target.value);});
function pager(){const el=document.getElementById('ventas-paginacion');if(!el||!state)return;el.innerHTML='<button class="btn btn-sm" data-index-prev '+(pending||preview||!state.stack.length?'disabled':'')+'>Anterior</button><span style="font-size:12px;color:var(--text2)">Página '+(state.stack.length+1)+'</span><button class="btn btn-sm" data-index-next '+(pending||preview||!state.hasMore?'disabled':'')+'>Siguiente</button>';el.querySelector('[data-index-prev]').onclick=()=>{if(pending||preview||!state.stack.length)return;state.cursor=state.stack.pop();load(false);};el.querySelector('[data-index-next]').onclick=()=>{if(pending||preview||!state.hasMore)return;state.stack.push(state.cursor);state.cursor=state.next;load(false);};}
function updateYearHint(){
 const count=document.getElementById('ventas-count');
 if(count&&count.textContent&&annual&&isLive(capture())&&!count.textContent.includes(' desde '))count.textContent+=' · '+annual.rows.length+' desde '+annual.year;
}
function paint(){
 if(!state||root._svSalesDraftGrid)return;prepareSalesConnection();if(meta&&!sameActor(metaContext,capture())){retireVerified();return;}
 const list=document.getElementById('ventas-list-view');if(list&&(list.hidden||getComputedStyle(list).display==='none'))return;
 const waiting=!!preview&&!preview.verified;list?.removeAttribute('data-sv-search-provisional');
 if(waiting){holdListLayout();list?.setAttribute('data-sv-search-pending','true');}else{releaseListLayout();list?.removeAttribute('data-sv-search-pending');}
 if(preview?.waiting)list?.setAttribute('aria-busy','true');
 let rows=(preview?.rows||state.rows).slice();const order=root._sortState?.['ventas-tbl'];
 if(order){const field={fecha:'date',total:'totalCents',cliente:'client',observaciones:'notes',pago:'status',instalacion:'installation',creadaPor:'author',id:'number'}[order.col];if(field)rows.sort((a,b)=>{const x=a[field],y=b[field],n=typeof x==='number'?x-y:String(x||'').localeCompare(String(y||''),'es');return order.dir==='desc'?-n:n;});}
 if(!waiting)root.renderVentasTabla(rows.map(legacy),v=>v.estadoPago);const body=document.getElementById('ventas-tbody');
 if(waiting)body?.replaceChildren();
 Array.from(body?.children||[]).forEach((tr,i)=>{if(rows[i])tr.dataset.indexedSale=rows[i].key;});
 text('ventas-count',preview?.waiting?'':rows.length+' ventas en esta página'+(state.hasMore?' · continuar búsqueda':'')+(order&&!(order.col==='fecha'&&order.dir==='desc')?' · orden de esta página':''));
 updateYearHint();searchStatus(preview?.message??(state.rows.length?'':state.hasMore?'Seguimos buscando: usá Siguiente para continuar.':'Sin coincidencias'),!!preview?.waiting);
 const exp=document.querySelector('#ventas-list-view button[onclick*="exportarExcel"]');if(exp)exp.innerHTML='<i class="ti ti-download"></i> Exportar página';
 const input=document.getElementById('ventas-search');if(waiting)input?.removeAttribute('data-sv-paged-count');else input?.setAttribute('data-sv-paged-count',rows.length+' en esta página');input?.setAttribute('placeholder','Buscar por número, cliente u observación…');pager();paintSalesStats();
}
async function load(reset,retain=false){if(!activeRoute())return;const c=capture(),f=route()==='dashboard'?{cancelled:false}:filters();
// A consumer repaint must not revive the previous committed filter while typing.
const intent=preview?.inputText,input=document.getElementById('ventas-search');
if(route()==='detalle'&&state&&meta&&typeof intent==='string'&&String(input?.value||'').trim()===intent&&String(f.text||'').trim()!==intent){paint();return;}
const at=++epoch;if(route()==='detalle'&&state&&meta&&f.text){try{root.SVSalesSearchModel?.query(f.text);}catch(e){previewSearch(f.text);return;}}
reader.reset({retainPages:true});const current=retain&&state?{...state,rows:state.rows,stack:state.stack.slice(),revision:null}:reset||!state?{rows:[],cursor:null,next:null,stack:[],hasMore:false,filters:f,revision:null}:state;
if(!state)state=current;requestFilters=f;
const reusable=!retain&&route()==='detalle'&&!root._svSalesDraftGrid&&current.cursor===null;
const local=!retain&&route()==='detalle'&&!root._svSalesDraftGrid&&annualMatches(c,f,current.cursor);
const hit=(reusable&&reuse(c,f))||(local?.conclusive&&local);
if(route()==='detalle')background?.label?.remove();
if(!retain&&route()==='detalle'&&!root._svSalesDraftGrid){preview=local?.rows.length&&!hit?{inputText:String(f.text||'').trim(),rows:local.rows,verified:true,waiting:true,message:'Buscando en años anteriores…'}:{inputText:String(f.text||'').trim(),rows:[],waiting:true,message:'Cargando…'};paint();}
document.getElementById('ventas-list-view')?.setAttribute('aria-busy','true');searchStatus(retain?'Actualizando…':preview?.message||'Cargando…',true);
const cached=!retain&&meta&&sameActor(metaContext,c)&&lastRevision===meta.revision&&lastGeneration===meta.generation?meta:null;const task=(async()=>{const result=await Promise.all([cached?Promise.resolve(cached):reader.totals(),route()==='detalle'&&root._svSalesDraftGrid?Promise.resolve(null):route()==='dashboard'?reader.page('sales',{take:5,filters:f}):hit?Promise.resolve(hit).then(p=>{if(at!==epoch||!same(c,capture()))return null;if(p&&isLive(c))return p;const opts={text:f.text,cursor:current.cursor,filters:f,expectedRevision:cached?.revision,retained:!!cached};return f.text?reader.searchSales(opts):reader.page('sales',opts);}):f.text?reader.searchSales({text:f.text,cursor:current.cursor,filters:f,expectedRevision:current.revision??cached?.revision,retained:!!cached}):reader.page('sales',{cursor:current.cursor,filters:f,expectedRevision:current.revision??cached?.revision,retained:!!cached})]);if(at!==epoch||!same(c,capture()))return;if(result[1]&&(result[0].revision!==result[1].revision||result[0].generation!==result[1].generation)||stop&&lastGeneration!=null&&(result[0].revision!==lastRevision||result[0].generation!==lastGeneration))throw Object.assign(Error('Los datos cambiaron. Volvé a actualizar.'),{code:'SV_PAGE_CHANGED'});meta=result[0];metaContext=c;if(reusable&&!hit)remember(c,f,result[1]);state=current;preview=null;requestFilters=null;current.rows=result[1]?.rows||[];current.next=result[1]?.cursor||null;current.hasMore=result[1]?.hasMore||false;current.revision=result[0].revision;current.filters=f;presentation={context:c,page:route(),filters:JSON.stringify(f)};root.svMarcarDatoInicialListo?.('ventas');root.svMarcarDatoInicialListo?.('pagos');if(route()==='dashboard'){recent=current.rows.map(legacy);root.marcarDashboardDatosSucios?.();root.solicitarRenderDashboard?.(true);scheduleSales();}else if(root._svSalesDraftGrid){root.svDrafts?.renderGrid('venta');paintSalesStats();}else paint();})().catch(e=>{if(at===epoch&&same(c,capture())&&e.name!=='AbortError'){dashboardPresentation=null;searchStatus(e.message);if(cached&&['unavailable','network-request-failed','deadline-exceeded'].includes(String(e.code||'').replace(/^database\//,''))){preview={inputText:String(f.text||'').trim(),rows:[],waiting:false,message:'No se pudo completar la búsqueda. Volvé a intentar.'};requestFilters=null;paint();return;}if(e.code==='SV_PAGE_CHANGED'&&(cached||!reset)){pending=null;return refresh(retain);}meta=null;metaContext=null;reader.reset();clearRendered();root.SVDataReadiness?.invalidate?.(['ventas','pagos']);root.SVDataReadiness?.beginSource?.('ventas','commercial-pages/verification-failure')?.error(e.message);searchStatus(e.message);}}).finally(()=>{if(at===epoch){pending=null;document.getElementById('ventas-list-view')?.removeAttribute('aria-busy');if(state&&route()==='detalle')pager();}});pending=task;return task;}
let accessTurn=0;
async function start(resume){
 if(!target()||bootReady)return resume();
 const turn=accessTurn;
 if(bootTask)return bootTask.then(()=>turn===accessTurn?resume():undefined);
 const c=capture();
 bootTask=(async()=>{const cfg=(await root.fbGet(root.fbRef(c.db,'sv_commercial_pages_config'))).val();if(turn!==accessTurn||!same(c,capture()))return;enabled=cfg?.ready===true&&cfg.searchReady===true&&cfg.searchSchema===1;bootReady=true;if(enabled)reader=root.SVCommercialPagesReader.create({sdk:salesSdk(),capture,readiness:root.SVDataReadiness,
 liveSales:(c,revision,generation)=>route()==='detalle'&&isLive(c)&&revision===lastRevision&&generation===lastGeneration,
 detailRead:async(kind,id,c)=>{if(c.role==='admin')return(await root.fbGet(root.fbRef(c.db,'sisventas/ventas/'+id))).val();return(await root.SVCommercialOwnership.request('ventas','registro/'+encodeURIComponent(id))).record;}});return resume();})().finally(()=>{if(turn===accessTurn)bootTask=null;});return bootTask;}
function ensure(force=false,resuming=false){if(!activeRoute()||document.hidden)return false;if(capture().online===false){loseConnection();return false;}offlineNotified=false;root._fbCargaTodoActiva=true;if(meta&&!sameActor(metaContext,capture())){meta=null;metaContext=null;state=null;preview=null;requestFilters=null;}if(force){discardPages();meta=null;metaContext=null;}if(!force&&lastRoute===route()&&state&&meta&&stop&&lastRevision===meta.revision&&lastGeneration===meta.generation&&JSON.stringify(state.filters)===JSON.stringify(route()==='dashboard'?{cancelled:false}:filters())){root.svMarcarDatoInicialListo?.('ventas');root.svMarcarDatoInicialListo?.('pagos');if(route()==='detalle'&&!canRetainView(route())){if(root._svSalesDraftGrid)root.svDrafts?.renderGrid('venta');else paint();}return Promise.resolve(meta);}if(force||lastRoute!==route()){epoch++;reader.reset({retainPages:true});pending=null;state=null;preview=null;requestFilters=null;lastRoute=route();}if(!resuming){root.fbCargarClientes?.();root.fbCargarClientesUnificados?.();}root.SVCommercialOwnership?.stopDomain?.('ventas');root._ventasListenerActivo=false;root._svPagosStop?.();root._svPagosStop=null;root._pagosListenerActivo=false;if(!stop&&root.fbOnValue){let initial=true,waitingDashboard=false;const watchId=++watchGeneration,watchActor=capture();const offConfig=watchConfig(watchId,watchActor);const offCoverage=root.fbOnValue(root.fbRef(root.fbDB,'sv_commercial_pages/v1/coverage'),s=>{if(document.hidden||watchId!==watchGeneration||!activeRoute()||!sameActor(watchActor,capture()))return;const coverage=s.val(),revision=coverage?.revision,generation=coverage?.generation;if(coverage?.ready!==true||coverage.schema!==1){
 if(route()==='dashboard'&&coverage?.schema===1&&coverage.ready===false){
  // La proyección invalida temporalmente los datos. Conservar el listener de esta sesión.
  if(!waitingDashboard){
   waitingDashboard=true;liveCoverage=false;discardPages();retireVerified(true);
   root.SVCommercialPagesHost.paintLoading();
   for(const k of ['kpi-ventas-diff','kpi-cobrado-hoy-sub','kpi-deuda-sub'])text(k,'');
  }
  return;
 }
 retireVerified();text('ventas-search-status','No se pudo verificar el listado. Volvé a actualizar.');return;}if(dashboardPresentation&&(coverage?.ready!==true||coverage.schema!==1||revision!==dashboardPresentation.revision||generation!==dashboardPresentation.generation)){dashboardPresentation=null;root.SVDataReadiness?.render?.();}liveCoverage=true;if(waitingDashboard){waitingDashboard=false;initial=false;lastRevision=revision;lastGeneration=generation;return refresh();}if(initial){initial=false;lastRevision=revision;lastGeneration=generation;if(meta&&(meta.revision!==revision||meta.generation!==generation)&&!pending)refresh(true);else scheduleSales();return;}if(revision!==lastRevision||generation!==lastGeneration){lastRevision=revision;lastGeneration=generation;refresh(true);}},()=>{if(document.hidden||watchId!==watchGeneration||!activeRoute()||!sameActor(watchActor,capture()))return;retireVerified();text('ventas-search-status','No se pudo verificar el listado. Volvé a actualizar.');});stop=()=>{offConfig?.();offCoverage?.();liveConfig=null;liveCoverage=false;discardPages();};}return pending||(resuming&&state&&meta?Promise.resolve(meta):load(!state));}
function prepareSalesConnection(){
 const endpoint=root.SISVENTAS_FUNCTIONS?.salePaymentHistoryReader;
 if(endpoint!=='https://sv-sale-payment-read-171899432710.us-central1.run.app'||document.getElementById('sv-sales-preconnect'))return;
 const link=document.createElement('link');link.id='sv-sales-preconnect';link.rel='preconnect';link.crossOrigin='anonymous';link.href=endpoint;document.head?.append(link);
}
function renderList(){if(!activeRoute()||route()!=='detalle'||root._svSalesDraftGrid)return false;const changed=JSON.stringify(requestFilters||state?.filters)!==JSON.stringify(filters());if(changed)return load(true);if(!pending&&String(document.getElementById('ventas-search')?.value||'').trim()===String(state?.filters?.text||''))preview=null;paint();return true;}
function refresh(retain=false){root.SVCommercialPagesReader?.forgetYear?.();discardPages();retain=retain===true&&canRetainView(route());dashboardPresentation=null;if(!activeRoute()||document.hidden)return;if(route()==='detalle'&&!retain){clearRendered(true);state=null;root.SVDataReadiness?.invalidate?.(['ventas','pagos']);}root._svPagedSaleDetail=null;if(!retain){meta=null;metaContext=null;}reader.reset({retainPages:retain});return load(true,retain);}
function canRetainView(page){return ['detalle','dashboard'].includes(page)&&page===route()&&activeRoute()&&!!presentation&&presentation.page===page&&sameActor(presentation.context,capture())&&!!state&&!!meta&&(page==='dashboard'?canRetainDashboard():!root._svSalesDraftGrid&&(!preview||preview.verified)&&presentation.filters===JSON.stringify(filters()));}
function pauseVisible(){resumingTask=null;paused=true;watchGeneration++;cancelSaleOpening();epoch++;reader?.reset({retainPages:true});stop?.();stop=null;pending=null;root._svPagedSaleDetail=null;document.getElementById('ventas-list-view')?.removeAttribute('aria-busy');}
function resumeVisible(){if(resumingTask)return resumingTask;const task=performResume().finally(()=>{if(resumingTask===task)resumingTask=null;});resumingTask=task;return task;}
async function performResume(){
 if(!paused||!canRetainView(route())){paused=false;return ensure(true);}const c=capture(),at=epoch;
 try{const [cfg,snapshot]=await Promise.all(['sv_commercial_pages_config','sv_commercial_pages/v1/coverage'].map(path=>root.fbGet(root.fbRef(c.db,path))));if(at!==epoch||!same(c,capture()))return;const config=cfg.val(),coverage=snapshot.val();
 if(config?.ready!==true||config.schema!==1||config.searchReady!==true||config.searchSchema!==1||coverage?.ready!==true||coverage.schema!==1||!Number.isSafeInteger(coverage.revision)||coverage.revision<1||typeof coverage.generation!=='string'||coverage.generation!==config.generation){retireVerified();searchStatus('No se pudo verificar el listado. Volvé a actualizar.');return;}
 paused=false;lastRevision=coverage.revision;lastGeneration=coverage.generation;ensure(false,true);if(meta&&(coverage.revision!==meta.revision||coverage.generation!==meta.generation))return refresh(true);
 }catch(error){if(at!==epoch||!same(c,capture()))return;retireVerified();searchStatus('No se pudo verificar el listado. Volvé a actualizar.');}
}
async function hydrate(id,intent,resolved){const c=capture(),result=resolved||await (intent?.reader||reader).detail('sales',id);if(!same(c,capture())||intent&&!currentSaleOpening(intent))return null;if(intent?.snapshot&&(result.revision!==intent.snapshot.revision||result.generation!==intent.snapshot.generation))throw Error('El listado cambió. Volvé a abrir la venta.');const record={...result.record,fbKey:id},index=(root.ventasList||[]).findIndex(v=>v.fbKey===id);if(index>=0)root.ventasList[index]=record;else(root.ventasList||(root.ventasList=[])).push(record);root._svPagedSaleDetail=result.summary;return record;}
function clearSaleDetail(message,busy=false,central=false){
 root._ventaDetalleActual=null;root._ventaDetActualId=null;root._svPagedSaleDetail=null;
 const panel=document.getElementById('venta-detalle-view');if(!panel){text('ventas-search-status',message);return;}
 panel.replaceChildren();panel.removeAttribute('data-sale-retired');panel.removeAttribute('inert');panel.inert=false;
 if(busy)panel.setAttribute('aria-busy','true');else panel.removeAttribute('aria-busy');
 const back=document.createElement('button');back.type='button';back.className='btn btn-sm';back.textContent='Volver';
 back.onclick=()=>{if(back.parentNode!==panel)return;cancelSaleOpening();root.volverListaVentas?.();};panel.append(back);
 if(central)return;
 const status=document.createElement('p');status.setAttribute('role','status');
 if(busy){const spinner=document.createElement('i');spinner.className='ti ti-loader-2 ti-spin';spinner.setAttribute('aria-hidden','true');status.append(spinner,document.createTextNode(' '));}
 status.append(document.createTextNode(message));
 panel.append(status);
}
function cancelSaleOpening(){if(!detailIntent)return;detailIntent.close?.();detailIntent.paymentOpening?.cancel();detailIntent.reader?.reset();detailSequence++;detailIntent=null;clearSaleDetail('La apertura se canceló.');}
function currentSaleOpening(intent){return detailIntent===intent&&intent.sequence===detailSequence&&same(intent.context,capture());}
async function openSale(reference){
 if(detailIntent&&detailIntent.reference===reference&&currentSaleOpening(detailIntent))return;
 detailIntent?.close?.();
 detailIntent?.paymentOpening?.cancel();detailIntent?.reader?.reset();
 const intent={sequence:++detailSequence,context:capture(),reference};detailIntent=intent;
 // A separate reader scopes its own cache to this exact opening. Its checks
 // reject a superseded response before it can populate even its detail cache.
 intent.reader=root.SVCommercialPagesReader.create({sdk:{ref:root.fbRef,get:root.fbGet,query:root.fbQuery,orderByKey:root.fbOrderByKey,startAt:root.fbStartAt,limitToFirst:root.fbLimitToFirst},capture:()=>currentSaleOpening(intent)?capture():null,readiness:root.SVDataReadiness,detailRead:async(kind,id)=>intent.started||intent.paymentOpening.read(id)});
 const message='Abriendo venta…';
 intent.close=root.SisVentas?.carga?.mostrar?.(message,{prioridad:true});
 clearSaleDetail(message,true,!!intent.close);
 const panel=document.getElementById('venta-detalle-view');if(panel){panel.style.display='block';const list=document.getElementById('ventas-list-view');if(list)list.style.display='none';}
 try{
  const history=root._svVentaPaymentHistoryReader||(root._svVentaPaymentHistoryReader=root.SVSalePaymentHistory.create(root));
  intent.paymentOpening=history.opening(()=>currentSaleOpening(intent));
  let id=state?.rows.find(r=>[r.key,r.number].includes(reference))?.key;
  // A verified row can start the authorized read while Firebase validates
  // the same generation. Never show the response across revisions.
  if(id&&stop&&!pending&&!preview&&meta&&sameActor(metaContext,intent.context)&&
     state.revision===meta.revision&&lastRevision===meta.revision&&lastGeneration===meta.generation&&
     currentSaleOpening(intent)){
   intent.snapshot={revision:meta.revision,generation:meta.generation};
   intent.started=intent.paymentOpening.read(id);
   intent.started.catch(()=>{});
  }
  let resolved;
  if(!id){const bytes=new TextEncoder().encode(String(reference)),digest=await root.crypto.subtle.digest('SHA-256',bytes);
   if(!currentSaleOpening(intent))return;
   const hash=Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
   if(intent.reader.saleByReference){
    resolved=await intent.reader.saleByReference(reference,hash);
    id=resolved.record.fbKey;
   }else id=(await intent.reader.lookup(reference,hash)).id;
  }
  if(!currentSaleOpening(intent))return;
  const record=await hydrate(id,intent,resolved);
  if(record&&currentSaleOpening(intent)){intent.paymentOpening.commit(record);root._svPagedOpening=true;try{root.verDetalleVenta?.(record.id||record.fbKey);}finally{root._svPagedOpening=false;}panel?.removeAttribute('aria-busy');detailIntent=null;}
 }catch(e){if(detailIntent===intent&&same(intent.context,capture())){clearSaleDetail('No se pudo abrir la venta. Volvé a intentarlo.');if(e.name!=='AbortError')root.notify?.(e.message);}}
 finally{intent.close?.();if(detailIntent===intent){intent.paymentOpening?.cancel();detailIntent=null;clearSaleDetail('No se pudo abrir la venta. Volvé a intentarlo.');}}
}
const actions=new Map();
function installActions(){for(const name of ['imprimirVentaDesdeListado','duplicarVenta','anularVenta','eliminarVenta','abrirResumenFactura','abrirEditorVenta','abrirReasignacionComercial']){const original=root[name];if(typeof original!=='function')continue;root[name]=function(...args){if(!activeRoute()||name==='abrirReasignacionComercial'&&!['venta','ventas'].includes(args[0]))return original.apply(this,args);const ref=args[name==='abrirReasignacionComercial'?1:0],row=state?.rows.find(r=>[r.key,r.number].includes(ref));if(!row)return original.apply(this,args);const c=capture(),key=c.uid+'|'+name+'|'+row.key;if(actions.has(key))return actions.get(key);const button=document.activeElement?.tagName==='BUTTON'?document.activeElement:null,html=button?.innerHTML;if(button){button.disabled=true;button.setAttribute('aria-busy','true');button.innerHTML='<i class="ti ti-loader-2 ti-spin"></i>';}const task=hydrate(row.key).then(record=>{if(record&&same(c,capture()))return original.apply(root,args);}).catch(e=>root.notify?.(e.message)).finally(()=>{actions.delete(key);if(button?.isConnected){button.disabled=false;button.removeAttribute('aria-busy');button.innerHTML=html;}});actions.set(key,task);return task;};}
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',installActions,{once:true});else installActions();
const exportOriginal=root.exportarExcel;if(typeof exportOriginal==='function')root.exportarExcel=async function(title,button){if(activeRoute()&&title==='Listado de ventas'&&!await root.svConfirm('Se exportará esta página de '+(preview?.rows||state?.rows||[]).length+' ventas. ¿Continuar?'))return;return exportOriginal(title,button);};
function clearRendered(preserveDrafts=false){searchStatus('');preview=null;requestFilters=null;releaseListLayout();document.getElementById('ventas-list-view')?.removeAttribute('data-sv-search-pending');document.getElementById('ventas-list-view')?.removeAttribute('data-sv-search-provisional');const body=document.getElementById('ventas-tbody');if(body&&!(preserveDrafts&&root._svSalesDraftGrid))body.replaceChildren();const pager=document.getElementById('ventas-paginacion');if(pager)pager.replaceChildren();text('ventas-count','');for(const id of ['vm-total-mes','vm-cobrado','vm-pendiente','vm-iva'])text(id,capture().online===false?'Sin conexión':'Cargando…');}
function retireVerified(keepWatch=false){if(!keepWatch)watchGeneration++;presentation=null;paused=false;cancelSaleOpening();dashboardPresentation=null;clearRendered(true);epoch++;reader?.reset();if(!keepWatch){stop?.();stop=null;}pending=null;meta=null;metaContext=null;recent=[];state=null;lastRevision=null;lastGeneration=null;root._svPagedSaleDetail=null;root.SVDataReadiness?.invalidate?.(['ventas','pagos']);document.getElementById('ventas-list-view')?.removeAttribute('aria-busy');paintSalesStats();}
function loseConnection(){if(document.hidden){pauseVisible();return;}if(!activeRoute()||offlineNotified)return;offlineNotified=true;retireVerified();text('ventas-search-status','Sin conexión. Los datos no pudieron verificarse.');document.getElementById('ventas-list-view')?.removeAttribute('aria-busy');}
function reset(){watchGeneration++;presentation=null;paused=false;root.SVDataReadiness?.invalidate?.(['ventas','pagos']);cancelSaleOpening();dashboardPresentation=null;clearRendered();offlineNotified=false;lastRevision=null;lastGeneration=null;epoch++;reader?.reset();actions.clear();stop?.();stop=null;pending=null;meta=null;metaContext=null;recent=[];state=null;lastRoute='';bootReady=false;enabled=false;bootTask=null;root._svPagedSaleDetail=null;}
function canRetainDashboard(){return activeRoute()&&route()==='dashboard'&&sameActor(dashboardPresentation?.context,capture());}
function dashboardPainted(){if(activeRoute()&&route()==='dashboard'&&meta&&sameActor(metaContext,capture()))dashboardPresentation={context:{...metaContext},revision:meta.revision,generation:meta.generation};scheduleSales();}
root.SVCommercialPagesHost={canRetainView,canRetainDashboard,dashboardPainted,get ready(){return !target()||bootReady;},activeRoute,start,ensure,renderList,refresh,paintSalesStats,dayTotals,monthTotals,financialState:()=>activeRoute()&&sameActor(metaContext,capture())&&meta?{...meta.totals,recent}:null,paintLoading(){if(canRetainDashboard())return false;for(const k of ['kpi-ventas-hoy','kpi-cobrado-hoy','kpi-deuda'])text(k,'Cargando…');return false;},beforePage(id){if(id!==route())cancelSaleOpening();if(enabled&&['detalle','dashboard'].includes(lastRoute)&&!['detalle','dashboard'].includes(id)){root.SVDataReadiness?.invalidate?.(['ventas','pagos']);lastRoute='';}},openSale,retireSalesList(){epoch++;reader?.reset();stop?.();stop=null;pending=null;state=null;preview=null;requestFilters=null;},exportSales(){if(!activeRoute())return false;root.notify?.('La exportación completa requiere una acción específica; el listado sólo tiene esta página.');return true;}};
root.addEventListener?.('sisventas:connection-lost',loseConnection);root.addEventListener?.('offline',loseConnection);root.addEventListener?.('sisventas:connection-restored',()=>{if(activeRoute()&&!document.hidden){offlineNotified=false;if(paused)void resumeVisible();else ensure();}});root.addEventListener?.('online',()=>{if(activeRoute()&&!document.hidden&&offlineNotified){offlineNotified=false;if(paused)void resumeVisible();else ensure();}});
// El detalle confirmado ya no tiene una apertura pendiente que cancelar.
// Descartar también lo visible, aunque el contexto vuelva al mismo objeto.
function retireSaleContext(event){
 const panel=document.getElementById('venta-detalle-view'),list=document.getElementById('ventas-list-view');
 const retired=detailIntent||root._ventaDetalleActual!=null||root._ventaDetActualId!=null||panel?.hasAttribute?.('data-sale-retired');
 const turn=++accessTurn;
 reset();
 if(!retired)return;
 root._ventaDetalleActual=null;root._ventaDetActualId=null;
 if(!panel)return;
 panel.replaceChildren();panel.removeAttribute('aria-busy');panel.removeAttribute('data-sale-retired');
 const here=()=>route()==='detalle'&&root._svEsPaginaActiva?.('detalle')===true;
 if(event.type==='sisventas:session-ended'||!here()||list?.style.display!=='none')return;
 root.SVSaleReturnV4?.invalidate?.();
 root._ventaDesdeHistorialOrigen=null;
 panel.style.display='block';panel.inert=false;panel.removeAttribute('inert');panel.setAttribute('data-sale-retired','');
 const status=document.createElement('p');status.setAttribute('role','status');
 status.textContent='Se cerró la venta porque cambió tu acceso. Elegí una sección del menú.';
 const back=document.createElement('button');back.type='button';back.className='btn btn-sm';
 const home=()=>root.permisoModulo?.('dashboard')===true;
 back.textContent=home()?'Volver al inicio':'Volver al menú';
 back.onclick=()=>{
  if(turn!==accessTurn||back.parentNode!==panel||!here()||root._ventaDetalleActual||detailIntent)return;
  if(home()){
   root.showPage('dashboard',null);
   if(!here()&&back.parentNode===panel){panel.removeAttribute('data-sale-retired');panel.replaceChildren();panel.style.display='none';}
   return;
  }
  const menu=document.querySelector('.sidebar');
  if(!root.sidebarDesktopActivo?.()&&!menu?.classList.contains('open'))root.toggleSidebar?.();
  if(menu){menu.tabIndex=-1;menu.focus();}
 };
 panel.append(status,back);
}
for(const event of ['sisventas:session-ended','sisventas:role-changed','sisventas:permissions-changed','sisventas:database-changed','sisventas:session-changed'])document.addEventListener(event,retireSaleContext);
document.addEventListener('sisventas:page-changed',()=>{if(activeRoute())ensure();else{cancelSaleOpening();epoch++;reader?.reset({retainPages:true});stop?.();stop=null;pending=null;state=null;preview=null;requestFilters=null;meta=null;metaContext=null;}});document.addEventListener('visibilitychange',()=>{if(document.hidden){pauseVisible();}else if(activeRoute())void resumeVisible();else if(target()&&!bootReady&&root.fbAuth?.currentUser){root.fbCargarVentas?.();root.fbCargarPagos?.();}});document.addEventListener('sisventas:commercial-write-confirmed',refresh);
})(window);
