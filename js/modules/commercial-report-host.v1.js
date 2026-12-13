(function(r){'use strict';
 const pages=['reportes','estadisticas','rentabilidad'],reader=r.SVCommercialReportRead.create(r);let state=null,epoch=0,stop=null,paused=false,publication=null;
 const route=()=>r._svPaginaDesdeRuta?.()||String(r.location.hash).replace(/^#\//,'');
 const iso=d=>r.svFechaLocalISO(d),monthRange=m=>({from:m+'-01',to:iso(new Date(Number(m.slice(0,4)),Number(m.slice(5)),0))});
 function spec(page){const month=r._periodoActualReportes(),range=page==='rentabilidad'?r._rangoFechasPeriodo(r.document.getElementById('rent-periodo')?.value||'mes_actual'):null,out={page,...(range?{from:iso(range.desde),to:iso(range.hasta)}:monthRange(month)),expenses:page!=='estadisticas'};
  if(range){const days=Math.max(1,Math.round((range.hasta.getTime()-range.desde.getTime())/86400000)+1),end=new Date(range.desde.getFullYear(),range.desde.getMonth(),range.desde.getDate()-1,23,59,59,999),start=new Date(end.getFullYear(),end.getMonth(),end.getDate()-days+1);out.from=iso(start);}
  if(page==='estadisticas'){const now=new Date(),p=r.document.getElementById('est-mp-periodo')?.value||'mes';out.payments=p==='todo'?{from:'0000-00-00',to:'9999-12-31'}:{from:p==='anio'?now.getFullYear()+'-01-01':p==='3m'?iso(new Date(now.getFullYear(),now.getMonth()-2,1)):iso(new Date(now.getFullYear(),now.getMonth(),1)),to:iso(new Date(now.getFullYear(),now.getMonth()+1,0))};}return out;
 }
 function identity(){return JSON.stringify([r.currentUserUid,r.currentRole,r.PERMISOS_ROLES?.[r.currentRole],r._svOperacionesSesionEpoch]);}
 function retire(page){const node=r.document.getElementById('page-'+page);if(!node)return;node.querySelectorAll('.metric .m-value,.metric .m-sub,.metric .m-label + strong').forEach(el=>el.textContent='—');node.querySelectorAll('tbody[id],.bar-area,#est-mp-cards,#rep-alerta-responsables,#rent-auditoria-calculos').forEach(el=>el.replaceChildren());node.querySelectorAll('#rep-total-sub,#rent-ingresos-sub,#rent-margen-sub,#est-commission-scope,#est-prod-period,#be-health-title,#be-health-detail,#be-status,#be-current-contribution,#be-contribution-visit,#be-projected-result,#be-projected-label').forEach(el=>el.textContent='—');const panel=r.document.getElementById('rent-break-even');if(page==='rentabilidad'&&panel){panel.style.display='none';panel.querySelectorAll('[id]').forEach(el=>{if(!el.children.length&&!['INPUT','SELECT','BUTTON'].includes(el.tagName))el.textContent='—';});}const bar=r.document.getElementById('be-progress-bar');if(page==='rentabilidad'&&bar)bar.style.width='0';}
 function current(page){try{if(!publication||publication.status!=='ready'||state?.publicationRevision!==publication.revision)return null;if(state&&(state.identity!==identity()||state.user!==r.fbAuth?.currentUser||state.db!==r.fbDB||!reader.allowed(page)))reset();if(route()!==page||!reader.allowed(page)||r.document.hidden||!state||state.status!=='ready'||state.identity!==identity()||state.signature!==JSON.stringify(spec(page))||state.user!==r.fbAuth?.currentUser)return null;return state.data;}catch(_){reset();return null;}}
 function status(page,message,failed){const node=r.document.getElementById('page-'+page);if(!node)return;let box=node.querySelector('[data-commercial-report-status]');if(!box){box=r.document.createElement('div');box.dataset.commercialReportStatus='';box.className='card';box.style.cssText='padding:12px;margin-bottom:14px';box.setAttribute('role','status');node.prepend(box);}box.replaceChildren();box.hidden=false;const label=r.document.createElement('span');label.textContent=message;box.append(label);if(failed){const button=r.document.createElement('button');button.className='btn btn-sm';button.textContent='Reintentar';button.style.marginLeft='12px';button.onclick=()=>{if(publication?.status==='error'&&typeof publication.stop?.retry==='function')return publication.stop.retry();return ensure(page,true);};box.append(button);}else if(!message)box.hidden=true;
  if(message){node.setAttribute('aria-busy',failed?'false':'true');pages.forEach(retire);}else node.removeAttribute('aria-busy');
 }
 function stopPublication(){const old=publication;publication=null;old?.stop?.();}
 function watchPublication(page){
  if(publication&&publication.page===page&&sameActor(publication,page))return publication;
  stopPublication();
  if(!r.SVPurchaseProjectionAvailability?.subscribe)throw Error('Actualizando… No se pudo verificar la disponibilidad del informe.');
  const entry={page,identity:identity(),user:r.fbAuth?.currentUser,db:r.fbDB,status:'checking',revision:''};publication=entry;
  const active=()=>{if(publication!==entry)return false;if(route()!==page||r.document.hidden||!sameActor(entry,page)){reset();return false;}return true;};
  entry.stop=r.SVPurchaseProjectionAvailability.subscribe(r,{current:active,onState(value){
   if(!active())return;entry.status=value.status;entry.revision=value.revision;
   if(value.status!=='ready'){
    epoch++;stop?.();stop=null;state?.closeLoading?.();state={status:value.status,identity:entry.identity,user:entry.user,db:entry.db,verified:false,node:r.document.getElementById('page-'+page)};
    status(page,value.status==='error'?'Actualizando… No se pudo verificar la disponibilidad.':'Actualizando…',value.status==='error');return;
   }
   Promise.resolve().then(()=>{if(!active()||entry.status!=='ready')return;if(state?.publicationRevision===entry.revision&&['ready','loading'].includes(state.status))return;return ensure(page,true);});
  }});return entry;
 }
 function render(page){if(!current(page))return;status(page,'',false);if(page==='reportes')r.renderReportes();if(page==='estadisticas')r.renderEstadisticas();if(page==='rentabilidad')r.calcRentabilidad();}
 function sameActor(entry,page){return !!entry&&entry.identity===identity()&&entry.user===r.fbAuth?.currentUser&&entry.user?.uid===r.currentUserUid&&entry.db===r.fbDB&&!r._impersonacionOriginal&&reader.allowed(page);}
 function canRetainView(page){try{return pages.includes(page)&&route()===page&&sameActor(state,page)&&state.signature===JSON.stringify(spec(page))&&!!state.verified&&state.node===r.document.getElementById('page-'+page);}catch(_){return false;}}
 function monitor(page,entry){const at=epoch,data=entry.data;const valid=()=>{if(at!==epoch||state!==entry||r.document.hidden||route()!==page)return false;if(!sameActor(entry,page)){reset();return false;}return true;};const disposers=[];stop=()=>disposers.forEach(fn=>fn?.());const watch=(ref,changed)=>{const unsubscribe=r.fbOnValue(ref,snap=>{if(valid())changed(snap);},()=>{if(valid()){entry.status='error';entry.verified=false;status(page,'No se pudo mantener actualizado el informe.',true);}});if(valid())disposers.push(unsubscribe);else unsubscribe?.();};if(r.fbOnValue){watch(r.fbRef(r.fbDB,'sv_commercial_pages/v1/coverage'),snap=>{if(snap.val()?.ready!==true||snap.val()?.schema!==1||snap.val()?.generation!==data.generation||snap.val()?.revision!==data.revision)void ensure(page,true);});if(data.employeeFingerprint!=null)watch(r.fbQuery(r.fbRef(r.fbDB,'sisventas/empleados'),r.fbOrderByKey(),r.fbLimitToFirst(1001)),snap=>{if(JSON.stringify(snap.val())!==data.employeeFingerprint)void ensure(page,true);});if(data.expenseFingerprint!==null)watch(r.fbQuery(r.fbRef(r.fbDB,'sisventas/listados_resumen/gastos'),r.fbOrderByKey(),r.fbLimitToFirst(2001)),snap=>{if(JSON.stringify(snap.val())!==data.expenseFingerprint)void ensure(page,true);});}}
 function pause(){stopPublication();const page=route();if(!canRetainView(page)||state.status!=='ready'){reset();return;}epoch++;stop?.();stop=null;paused=true;}
 function resume(){const page=route();if(!pages.includes(page))return;paused=false;return ensure(page,true);}
 function ensure(page,force=false){if(!pages.includes(page)||route()!==page||r.document.hidden)return Promise.resolve(null);let request;try{request=spec(page);}catch(error){reset();status(page,error.message,true);return Promise.resolve(null);}let published;try{published=watchPublication(page);}catch(error){reset();status(page,error.message,true);return Promise.resolve(null);}if(published.status!=='ready')return Promise.resolve(null);if(!force&&current(page))return Promise.resolve(state.data);const signature=JSON.stringify(request),id=identity(),user=r.fbAuth?.currentUser,db=r.fbDB;if(!force&&state?.status==='loading'&&state.signature===signature&&state.identity===id&&state.user===user&&state.db===db)return state.task;
  const retained=!force&&canRetainView(page),previous=retained?state:null;paused=false;const at=++epoch;stop?.();stop=null;const valid=()=>{if(at!==epoch||publication!==published||published.status!=='ready'||published.revision!==entry.publicationRevision)return false;if(identity()!==id||r.fbAuth?.currentUser!==user||r.fbDB!==db||!reader.allowed(page)){reset();return false;}return route()===page&&!r.document.hidden;};state?.closeLoading?.();state={status:'loading',publicationRevision:published.revision,signature,identity:id,user,db,data:previous?.data,verified:retained,node:r.document.getElementById('page-'+page)};const entry=state;
  if(!retained){
   const loading=r.SVScreenLoading;
   status(page,'Actualizando…',false);
   if(loading?.setPending?.(entry.node,page,entry,true)){
    entry.closeLoading=()=>loading.setPending(entry.node,page,entry,false);
   }
  }
  const task=reader.load(request,valid).then(data=>{if(!valid())return null;entry.data=data;entry.status='ready';entry.verified=true;if(!previous||JSON.stringify(previous.data)!==JSON.stringify(data))render(page);monitor(page,entry);return data;}).catch(error=>{if(valid()){entry.status='error';entry.verified=false;status(page,error.name==='AbortError'?'La consulta se canceló. Volvé a actualizar.':error.message,true);}return null;}).finally(()=>entry.closeLoading?.());entry.task=task;return task;
 }
 function reset(){stopPublication();paused=false;epoch++;stop?.();stop=null;state?.closeLoading?.();state=null;pages.forEach(page=>{retire(page);const node=r.document.getElementById('page-'+page);node?.removeAttribute('aria-busy');});}
 r.SVCommercialReportHost=Object.freeze({current,ensure,reset,canRetainView});
 for(const name of ['sisventas:session-changed','sisventas:session-ended','sisventas:role-changed','sisventas:database-changed','sisventas:permissions-changed'])r.document.addEventListener(name,reset);
 r.fbAuth?.onAuthStateChanged?.(reset);
 r.document.addEventListener('sisventas:page-changed',()=>{reset();if(pages.includes(route()))void ensure(route());});
 r.document.addEventListener('visibilitychange',()=>{if(r.document.hidden)pause();else void resume();});
 r.document.addEventListener('sisventas:commercial-write-confirmed',()=>{if(pages.includes(route()))void ensure(route(),true);});
 r.addEventListener?.('sisventas:connection-lost',()=>{if(pages.includes(route())){reset();status(route(),'Sin conexión. Volvé a actualizar cuando se restablezca.',true);}});
 r.addEventListener?.('sisventas:connection-restored',()=>{if(pages.includes(route())&&!r.document.hidden)void ensure(route(),true);});
})(window);
