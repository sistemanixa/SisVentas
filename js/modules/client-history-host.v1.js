(function(root,factory){'use strict';const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.SVClientHistoryHost=api;})(typeof window==='object'?window:null,function(){
 'use strict';
 const bodies={ventas:'hc-ventas-body',pagos:'hc-pagos-body',presupuestos:'hc-ppto-body',tickets:'hc-tickets-body',equipos:'hc-eq-body',timeline:'hc-timeline-body'};
 function install(root,{reader,resolveClient,navigateOriginal,getAllowedDomains=()=>[],onReset=()=>{},onResolved=()=>{},openCredentials,canReadCredentials=()=>false,canRetainCredentials=canReadCredentials,returnCredentialScope=canRetainCredentials,timelineReader,ticketReader,canNavigateOriginal=domain=>['ventas','presupuestos'].includes(domain)}={}){
  if(root.SV_CLIENT_HISTORY_ROLLOUT?.schema!==1||root.SV_CLIENT_HISTORY_ROLLOUT.enabled!==true)return {claimed:false};
  if(typeof reader?.page!=='function'||typeof reader?.reset!=='function'||typeof resolveClient!=='function')throw Error('Falta la consulta autorizada del historial.');
  const document=root.document,previous={open:root.verHistorialCliente,tab:root.switchHistTab,address:root.seleccionarDomicilioHistorial};
  let epoch=0,client=null,clientId=null,address=null,tab='ventas',pages={},actor=null,disposed=false,opening=false,onHistory=false,currentTask=Promise.resolve(false),identityToken=null,paused=false,verified=false,view=null;const requests={},rendered={};
  const node=id=>document.getElementById(id),text=(id,value)=>{const target=node(id);if(target)target.textContent=value;};

  const Availability=root.SVPurchaseProjectionAvailability||(typeof module==='object'&&module.exports?require('../core/purchase-projection-availability.v1'):null);
  let availabilityStop=null,availabilityStatus='checking',availabilityRevision='',availabilitySequence=0;const heldProjectionNodes=new Map();let heldProjectionNotice=null,heldProjectionFocus=null;
  function retireAvailability(){availabilitySequence++;availabilityStop?.();availabilityStop=null;availabilityStatus='checking';availabilityRevision='';}
  function holdProjectionView(){
   const focused=document.activeElement;if(!heldProjectionFocus&&focused&&focused!==document.body&&node('page-historialcliente')?.contains?.(focused))heldProjectionFocus={element:focused,actor:session(),clientId,address,tab};
   for(const element of [...Object.values(bodies).map(node),...['hc-total','hc-saldo','hc-equipos','hc-tel','hc-email','hc-dir','hc-estado-badge','hc-avatar','hc-nombre','hc-titulo','hc-sedes','hc-saldo-sub','hc-garantia-sub'].map(node),...document.querySelectorAll('[data-sv-history-controls]')]){if(!element)continue;if(!heldProjectionNodes.has(element))heldProjectionNodes.set(element,{visibility:element.style.visibility,inert:element.inert});element.style.visibility='hidden';element.inert=true;}
   const page=node('page-historialcliente');if(page&&!heldProjectionNotice){heldProjectionNotice=document.createElement('div');heldProjectionNotice.setAttribute('role','status');heldProjectionNotice.setAttribute('aria-live','polite');heldProjectionNotice.textContent='Actualizando…';page.appendChild(heldProjectionNotice);}
  }
  function releaseProjectionHold(restoreFocus=false){
   for(const[element,before]of heldProjectionNodes){element.style.visibility=before.visibility;element.inert=before.inert;}heldProjectionNodes.clear();heldProjectionNotice?.remove();heldProjectionNotice=null;
   const focus=heldProjectionFocus;heldProjectionFocus=null;
   if(restoreFocus&&focus&&verified&&!document.hidden&&availabilityStatus==='ready'&&sameActor(focus.actor)&&focus.clientId===clientId&&focus.address===address&&focus.tab===tab&&focus.element.isConnected===true&&(!document.activeElement||document.activeElement===document.body||document.activeElement===focus.element)){
    try{focus.element.focus({preventScroll:true});}catch(_){} // A retired or refused focus never authorizes another view.
   }
  }
  function withdrawProjection(status){epoch++;verified=false;view=null;pages={};client=null;reader.reset();timelineReader?.reset();ticketReader?.reset();onReset();identityToken?.cancel();identityToken=null;for(const name of Object.keys(rendered))delete rendered[name];clear();releaseProjectionHold();const message=status==='error'?'Actualizando… No se pudo verificar la actualización. Volvé a intentar.':'Actualizando…';for(const name of Object.keys(bodies))messageProjection(name,message);text('hc-titulo',message);}
  function messageProjection(name,value){message(name,value);}
  function projectionAvailable(){
   if(availabilityStop)return availabilityStatus==='ready';const captured=session(),sequence=++availabilitySequence;let attaching=true;
   if(!Availability?.subscribe){withdrawProjection('error');return false;}
   availabilityStop=Availability.subscribe(root,{current:()=>sequence===availabilitySequence&&!disposed&&onHistory&&!document.hidden&&sameActor(captured),onState:state=>{const old=availabilityStatus,revision=availabilityRevision;availabilityStatus=state.status;availabilityRevision=state.revision;if(state.status!=='ready'){if(state.status==='checking'&&paused&&view&&sameActor(view.actor))holdProjectionView();else withdrawProjection(state.status);return;}if(old==='ready'&&revision===state.revision)return;if(!attaching){const retain=paused&&!!view&&sameActor(view.actor);if(!retain)withdrawProjection('checking');currentTask=Promise.resolve().then(()=>{if(sequence===availabilitySequence&&availabilityStatus==='ready'&&onHistory&&!document.hidden&&clientId)return retain?resume():open(clientId);return false;});}}});attaching=false;return availabilityStatus==='ready';
  }
  const money=value=>(value/100).toLocaleString('es-AR',{style:'currency',currency:'ARS'});
  function session(){return {uid:root.currentUserUid,auth:root.fbAuth?.currentUser,db:root.fbDB,role:root.currentRole,revision:root.PERMISOS_ROLES?.[root.currentRole]?.indiceRevision,epoch:root._svOperacionesSesionEpoch,route:root.location?.hash,permissions:JSON.stringify(root.PERMISOS_ROLES?.[root.currentRole]||null),domains:JSON.stringify(allowed()),credentials:canRetainCredentials()};}
  function valid(captured,at){if(disposed||!onHistory||at!==epoch||document.hidden||availabilityStatus!=='ready')return false;if(!sameActor(captured)){reset();return false;}return true;}
  function message(name,value){const body=node(bodies[name]);if(!body)return;body.replaceChildren();const item=document.createElement(name==='timeline'?'div':'tr'),cell=name==='timeline'?item:document.createElement('td');cell.textContent=value;if(name!=='timeline'){cell.colSpan=6;item.appendChild(cell);}body.appendChild(item);}
  function retireDeleteAction(){
   const action=node('hc-eliminar-cliente');
   if(!action)return;
   action.style.display='none';
   action.disabled=true;
   delete action.dataset?.cid;
   delete action.dataset?.alcance;
   delete action._svHistorialVigente;
  }
  function clear(){retireDeleteAction();for(const name of Object.keys(bodies))message(name,'Historial pendiente de verificar.');for(const id of ['hc-total','hc-saldo','hc-equipos','hc-tel','hc-email','hc-dir','hc-estado-badge','hc-avatar','hc-nombre'])text(id,'—');text('hc-titulo','Consultando historial…');node('hc-sedes')?.replaceChildren();if(node('hc-sedes'))node('hc-sedes').style.display='none';text('hc-saldo-sub','Pendiente de verificar');text('hc-garantia-sub','');for(const id of ['hc-agregar-domicilio','hc-editar-cliente']){const action=node(id);if(action)action.style.display='none';}document.querySelectorAll('[data-sv-history-controls]').forEach(element=>element.remove());}
  function allowed(){const domains=getAllowedDomains();return Array.isArray(domains)?[...new Set(domains.concat(ticketReader&&domains.includes('reclamos')?['tickets']:[]))].filter(name=>bodies[name]&&name!=='timeline'):[];}
  function sameActor(captured){const now=session();return !disposed&&onHistory&&!root._impersonacionOriginal&&captured?.uid&&captured.auth?.uid===captured.uid&&Object.keys(now).every(key=>now[key]===captured[key]);}
  function rememberView(){view={actor:session(),nodes:Object.values(bodies).map(id=>node(id))};verified=true;}
  function canRetainView(pageName){return pageName==='historialcliente'&&!!view&&sameActor(view.actor)&&tab!=='credenciales'&&!!rendered[tab]&&Object.values(bodies).every((id,index)=>node(id)===view.nodes[index]);}
  function pause(){retireAvailability();if(!canRetainView('historialcliente')){reset();if(tab==='credenciales')tab=allowed()[0]||'ventas';return;}epoch++;paused=true;verified=false;reader.reset();timelineReader?.reset();ticketReader?.reset();onReset();identityToken?.cancel();identityToken=null;}
  function reset({keepAvailability=false}={}){if(!keepAvailability)retireAvailability();paused=false;verified=false;view=null;for(const name of Object.keys(rendered))delete rendered[name];epoch++;timelineReader?.reset();ticketReader?.reset();onReset();identityToken?.cancel();identityToken=null;root.SVDataReadiness?.invalidate?.(['historialcliente']);reader.reset();pages={};clear();releaseProjectionHold();}
  function publishError(error){if(error?.name==='AbortError')return;const token=root.SVDataReadiness?.beginSource?.('historialcliente','client-history/error');token?.error(error.message||'No se pudo verificar el historial.');token?.cancel();}
  function select(name){document.querySelectorAll('.hist-sec').forEach(element=>element.classList.toggle('active',element.id==='hist-'+name));document.querySelectorAll('.hist-tab-btn').forEach(element=>element.classList.toggle('active',String(element.getAttribute('onclick')||'').includes("'"+name+"'")));}
  let returnPoint=null,openSequence=0;
  // El retorno se valida antes de cambiar de pantalla. La lectura sigue exigiendo Historial activo.
  function returnSession(){return {...session(),credentials:returnCredentialScope()};}
  function follow(domain,key){
   const content=document.querySelector?.('.content'),body=node(bodies[tab]);
   const page=pages[tab];
   returnPoint={actor:returnSession(),clientId,accountId:client.accountId,address,tab,domain,key,
    page:page?.cursors?{...page,cursors:page.cursors.slice()}:null,
    scroll:content?.scrollTop,top:document.scrollingElement?.scrollTop,left:body?.parentElement?.parentElement?.scrollLeft};
   return navigateOriginal(domain,key,{clientId,address,tab});
  }
  function restore(point){
   const body=node(bodies[tab]),content=document.querySelector?.('.content');
   const button=Array.from(body?.querySelectorAll?.('button')||[]).find(b=>b.historyKey===point.key&&b.historyDomain===point.domain);
   if(!button)return;
   button.focus?.({preventScroll:true});
   if(content&&point.scroll!=null)content.scrollTop=point.scroll;
   if(document.scrollingElement&&point.top!=null)document.scrollingElement.scrollTop=point.top;
   if(body.parentElement?.parentElement&&point.left!=null)body.parentElement.parentElement.scrollLeft=point.left;
  }
  function render(result,name,position){
   const body=node(bodies[name]);if(!body)return;body.replaceChildren();
   for(const row of result.rows){const line=document.createElement('tr');line.setAttribute('data-history-key',row.key);const amount=row.amountKnown===false?'Sin importe confirmado':money(row.totalCents),values=name==='pagos'?[row.date||'—',row.saleNumber||'—',row.medium||'—',row.amountKnown===false?'Sin importe confirmado':money(row.receivedCents??row.totalCents),Number.isSafeInteger(row.balanceAfterCents)?money(row.balanceAfterCents):'—']:name==='tickets'?[(row.sourceDomain==='reclamos'?'Reclamo · ':'Ticket · ')+(row.number||'—'),row.description||'—',row.priority||'—',row.status||'—']:name==='equipos'?[row.description||'—',row.serial||'—',row.date||'—',row.warrantyEnd||'—',row.status||'—']:[row.number||'—',row.date||'—',amount,(name==='ventas'?row.paymentStatus:row.status)||'—',...(name==='ventas'?[row.installationStatus||'—']:[])];for(const value of values){const cell=document.createElement('td');cell.textContent=value;line.appendChild(cell);}const actions=['ventas','presupuestos','tickets','equipos'].includes(name)?document.createElement('td'):null;
    if(actions&&!row.embedded&&canNavigateOriginal(row.sourceDomain||name)&&typeof navigateOriginal==='function'){const button=document.createElement('button');button.type='button';button.className='btn btn-sm';button.textContent='Ver';button.historyKey=row.key;button.historyDomain=row.sourceDomain||tab;const originClient=clientId,originAddress=address;button.onclick=()=>{if(verified&&valid(actor,epoch)&&clientId===originClient&&address===originAddress&&tab===name&&line.parentElement===node(bodies[name]))return follow(row.sourceDomain||name,row.key);};actions.appendChild(button);}if(actions)line.appendChild(actions);body.appendChild(line);
   }
   if(!result.rows.length)message(name,'Sin registros autorizados.');
   const holder=document.createElement('div');holder.setAttribute('data-sv-history-controls',name);holder.className='flex-end';
   const info=document.createElement('span');info.textContent=result.totalRows+' registros · Página '+(position+1)+(result.completeAmounts?'':' · Importes incompletos');holder.appendChild(info);
   for(const [label,enabled,target]of [['Anterior',position>0,position-1],['Siguiente',result.hasMore,position+1]]){const button=document.createElement('button');button.type='button';button.className='btn btn-sm';button.textContent=label;button.disabled=!enabled;button.onclick=()=>load(name,target);holder.appendChild(button);}body.closest('table')?.parentElement?.appendChild(holder);
   if(name==='ventas'){text('hc-total',result.completeAmounts?money(result.totals.totalCents):'Incompleto');text('hc-saldo',result.completeAmounts?money(result.totals.balanceCents):'Incompleto');text('hc-saldo-sub',!result.completeAmounts?'Importes sin confirmar':result.totals.balanceCents>0?'Pendiente de cobro':'Sin saldo pendiente');}if(name==='equipos')text('hc-equipos',String(result.totalRows));
  }
  function renderTimeline(result,position){
   const body=node(bodies.timeline);body.replaceChildren();const labels={ventas:'Venta',pagos:'Cobro',presupuestos:'Presupuesto',ordenes_trabajo:'Orden de trabajo',reclamos:'Reclamo',tickets:'Ticket',equipos:'Equipo'};
   for(const row of result.rows){const item=document.createElement('div');item.className='card';const title=document.createElement('div');title.textContent=(labels[row.sourceDomain]||'Registro')+' '+(row.number||'')+' · '+(row.date||'Sin fecha');item.appendChild(title);if(row.description){const description=document.createElement('div');description.textContent=row.description;item.appendChild(description);}if(['ventas','pagos','presupuestos'].includes(row.sourceDomain)){const amount=document.createElement('div');amount.textContent=row.amountKnown===false?'Sin importe confirmado':money(row.sourceDomain==='pagos'?row.receivedCents??row.totalCents:row.totalCents);item.appendChild(amount);}if(!row.embedded&&canNavigateOriginal(row.sourceDomain)&&typeof navigateOriginal==='function'){const button=document.createElement('button');button.type='button';button.className='btn btn-sm';button.textContent='Ver';button.historyKey=row.key;button.historyDomain=row.sourceDomain||tab;const originClient=clientId,originAddress=address;button.onclick=()=>verified&&valid(actor,epoch)&&clientId===originClient&&address===originAddress&&tab==='timeline'&&item.parentElement===node(bodies.timeline)&&follow(row.sourceDomain,row.key);item.appendChild(button);}body.appendChild(item);}
   if(!result.rows.length){const empty=document.createElement('div');empty.textContent='Sin eventos autorizados.';body.appendChild(empty);}const controls=document.createElement('div');controls.setAttribute('data-sv-history-controls','timeline');controls.className='flex-end';const info=document.createElement('span');info.textContent=result.totalRows+' eventos · Página '+(position+1);controls.appendChild(info);for(const [label,enabled,target]of [['Anterior',position>0,position-1],['Siguiente',result.hasMore,position+1]]){const button=document.createElement('button');button.type='button';button.className='btn btn-sm';button.textContent=label;button.disabled=!enabled;button.onclick=()=>load('timeline',target);controls.appendChild(button);}body.appendChild(controls);
  }
  function showResult(result,name,position,background){
   const signature=JSON.stringify([clientId,address,position,result]);
   if(!background||rendered[name]!==signature){document.querySelectorAll('[data-sv-history-controls="'+name+'"]').forEach(element=>element.remove());if(name==='timeline')renderTimeline(result,position);else render(result,name,position);}
   rendered[name]=signature;rememberView();releaseProjectionHold(true);
  }
  async function load(name,position=0,background=false){if(!projectionAvailable())return false;
   if(!background){view=null;verified=false;}
   if(name==='tickets'&&ticketReader){if(!client||!allowed().includes('tickets'))return false;const captured=actor,at=epoch,request=(requests.tickets||0)+1;requests.tickets=request;select(name);tab=name;if(!valid(captured,at)){reset();return false;}if(!background)message(name,'Consultando historial…');try{const result=await ticketReader.page(client.accountId,{address,position});if(!valid(captured,at)||tab!==name||requests.tickets!==request)return false;pages.tickets={position};showResult({...result,completeAmounts:true},name,position,background);return result;}catch(error){if(at===epoch&&requests.tickets===request){reset();publishError(error);message(name,error.message||'No se pudo consultar el historial.');}return false;}}

   if(name==='timeline'&&timelineReader){if(!client)return false;const captured=actor,at=epoch,request=(requests.timeline||0)+1;requests.timeline=request;select(name);tab=name;if(!valid(captured,at)){reset();return false;}if(!background)message(name,'Consultando historial…');try{const result=await timelineReader.page(client.accountId,{address,position});if(!valid(captured,at)||tab!==name||requests.timeline!==request)return false;pages.timeline={position};showResult(result,name,position,background);return result;}catch(error){if(at===epoch&&requests.timeline===request){reset();publishError(error);message(name,error.message||'No se pudo consultar el historial.');}return false;}}

   if(name==='credenciales'){if(!client||!canReadCredentials()||typeof openCredentials!=='function')return false;const at=epoch,captured=actor;select(name);tab=name;if(!valid(captured,at)){reset();return false;}try{const result=await openCredentials();return valid(captured,at)?result:false;}catch(error){if(at===epoch){reset();publishError(error);}return false;}}
   if(!client||!bodies[name])return;if(!allowed().includes(name)){message(name,'Esta solapa no está disponible para tu cuenta.');return;}
   const at=epoch,captured=actor,selectedClient=client,request=(requests[name]||0)+1;requests[name]=request;select(name);tab=name;
   if(!valid(captured,at)){reset();return;}
   const state=pages[name]||{cursors:[null],revision:null,generation:null};if(position<0||position>=state.cursors.length)return;
   if(!background){document.querySelectorAll('[data-sv-history-controls="'+name+'"]').forEach(element=>element.remove());message(name,'Consultando historial…');}
   try{const result=await reader.page(selectedClient.accountId,name,{address,cursor:state.cursors[position],expectedRevision:background?null:state.revision,expectedGeneration:background?null:state.generation});if(!valid(captured,at)||tab!==name||requests[name]!==request)return;state.revision=result.revision;state.generation=result.generation;if(result.hasMore)state.cursors[position+1]=result.cursor;state.position=position;pages[name]=state;showResult(result,name,position,background);return result;}catch(error){if(at!==epoch||requests[name]!==request)return;reset();publishError(error);message(name,error.name==='AbortError'?'La consulta fue cancelada. Volvé a abrir el historial.':error.message||'No se pudo verificar el historial.');return false;}
  }
  async function performOpen(id){
   const point=returnPoint;
   const now=returnSession(),same=clientId===id&&(!point||(!root._impersonacionOriginal&&point.actor.uid&&Object.keys(now).every(k=>k==='route'||now[k]===point.actor[k])));
   if(!same)returnPoint=null;
   reset({keepAvailability:true});let at;client=null;root.clienteActualId=null;if(!same){address=undefined;tab='ventas';}clientId=id;let token;
   document.querySelectorAll('.hist-tab-btn').forEach(element=>{const action=String(element.getAttribute('onclick')||'');for(const name of Object.keys(bodies))if(action.includes("'"+name+"'"))element.style.display=allowed().includes(name)?'':'none';if(action.includes("'timeline'"))element.style.display=timelineReader?'':'none';if(action.includes("'credenciales'"))element.style.display=canReadCredentials()?'':'none';});
   opening=true;try{root.showPage?.('historialcliente',null);onHistory=true;}finally{opening=false;}actor=session();if(!projectionAvailable())return false;returnPoint=null;at=epoch;token=root.SVDataReadiness?.beginSource?.('historialcliente','client-history/identity');identityToken=token;
   try{const resolved=await resolveClient(id);if(!valid(actor,at))return;if(!resolved||!/^[a-f0-9]{64}$/.test(resolved.accountId)||!Array.isArray(resolved.addresses))throw Error('No se pudo verificar la identidad del cliente.');client=resolved;const target=resolved.identity?.recordKey;if(typeof target==='string'&&target&&!/[.#$\[\]\/\x00-\x1f]/.test(target)&&!['__proto__','constructor','prototype'].includes(target))root.clienteActualId=target;text('hc-nombre',resolved.identity?.label||'Cliente');text('hc-titulo','Historial — '+(resolved.identity?.label||'Cliente'));
    if(address===undefined)address=resolved.selectedClientKey===id&&target&&target!==id?id:null;
    const matched=address===null?[]:resolved.addresses.filter(item=>item.key===address);
    if(address!==null&&matched.length!==1)throw Error('No se pudo verificar el domicilio seleccionado. Volvé a abrir el cliente.');
    const selected=matched[0],container=node('hc-sedes');
    if(container){
     container.style.display=resolved.addresses.length?'':'none';container.replaceChildren();
     for(const item of [{key:null,label:'Todas las direcciones'},...resolved.addresses]){
      const button=document.createElement('button');button.type='button';button.className='btn btn-sm';
      button.textContent=item.label||'Sin dirección';
      button.setAttribute('aria-pressed',String(item.key===address));
      button.setAttribute('data-sede-key',item.key??'');
      button.onclick=()=>!paused&&Array.from(container.children).includes(button)&&chooseAddress(item.key,button);
      container.appendChild(button);
     }
    }
    onResolved(resolved,address);if(tab==='credenciales'?!canReadCredentials():tab==='timeline'?!timelineReader:!allowed().includes(tab))tab=allowed()[0]||'ventas';const back=same&&point&&point.clientId===id&&point.accountId===resolved.accountId&&point.address===address&&point.tab===tab;
    if(back&&point.page)pages[tab]=point.page;
    const result=await load(tab,pages[tab]?.position||0);if(result&&valid(actor,at)){if(back)restore(point);for(const [id,field]of [['hc-tel','telefono'],['hc-email','email']])text(id,typeof resolved.contact?.[field]==='string'&&resolved.contact[field]?resolved.contact[field]:'—');text('hc-dir',(selected?selected.label:resolved.contact?.direccion)||'—');token?.ready();return result;}token?.cancel();return false;
   }catch(error){if(at===epoch){reset();publishError(error);message(tab,error.message||'No se pudo verificar el cliente.');}return false;}
  }
  async function resume(){if(!projectionAvailable())return false;
   if(!paused)return clientId?open(clientId):false;
   if(!canRetainView('historialcliente')){reset({keepAvailability:true});return clientId?open(clientId):false;}
   paused=false;const at=epoch,captured=session(),id=clientId,oldClient=client;actor=captured;
   const token=root.SVDataReadiness?.beginSource?.('historialcliente','client-history/identity');identityToken=token;
   try{const resolved=await resolveClient(id);if(!valid(captured,at))return false;
    if(!resolved||resolved.accountId!==oldClient.accountId||!Array.isArray(resolved.addresses)||JSON.stringify(resolved.identity)!==JSON.stringify(oldClient.identity)||JSON.stringify(resolved.contact)!==JSON.stringify(oldClient.contact)||JSON.stringify(resolved.addresses)!==JSON.stringify(oldClient.addresses))return open(id);
    client=resolved;onResolved(resolved,address);const result=await load(tab,pages[tab]?.position||0,true);
    if(result&&valid(captured,at)){token?.ready();return result;}token?.cancel();return false;
   }catch(error){if(at===epoch){reset();publishError(error);message(tab,error.message||'No se pudo verificar el cliente.');}return false;}
  }
  function open(id){
   if(disposed)return Promise.resolve(false);
   retireDeleteAction();
   const start=session(),requested=++openSequence;
   currentTask=Promise.resolve().then(()=>{
    const now=session();
    if(disposed||requested!==openSequence||Object.keys(now).some(k=>now[k]!==start[k]))return false;
    return performOpen(id);
   });
   return currentTask;
  }
  async function chooseAddress(value,source){
   if(!client||!valid(actor,epoch)||value!==null&&!client.addresses.some(item=>item.key===value))return;
   const restoreFocus=source&&(!document.activeElement||document.activeElement===document.body||document.activeElement===source);
   address=value;
   const result=await open(clientId);
   if(result&&restoreFocus&&address===value&&valid(actor,epoch)&&(!document.activeElement||document.activeElement===document.body||document.activeElement===source)){
    const button=Array.from(node('hc-sedes')?.children||[]).find(el=>el.getAttribute('data-sede-key')===(value??''));
    // La cabecera puede seguir oculta durante la transición de carga.
    const captured=actor,at=epoch,sequence=openSequence;
    let framesLeft=60;
    function focusSeat(){
     if(!button||button.isConnected===false||sequence!==openSequence||address!==value||
        (document.activeElement&&document.activeElement!==document.body&&document.activeElement!==source)||!valid(captured,at))return;
     if(root.getComputedStyle?.(button)?.visibility==='hidden'){
      if(framesLeft-- > 0)root.requestAnimationFrame?.(focusSeat);
      return;
     }
     button.focus?.({preventScroll:true});
    }
    focusSeat();
   }
   return result;
  }
  function switchTab(name){if(name==='timeline'&&timelineReader)return load(name,pages.timeline?.position||0);if(name==='credenciales'&&canReadCredentials())return load(name);if(!bodies[name]){root.notify?.('Esta sección necesita verificar su contexto antes de abrirse. No se mostraron credenciales anteriores.');return;}return load(name,pages[name]?.position||0);}
  root.verHistorialCliente=open;root.switchHistTab=switchTab;root.seleccionarDomicilioHistorial=value=>chooseAddress(value||null);
  const visibility=()=>{if(document.hidden)pause();else if(onHistory&&clientId){currentTask=Promise.resolve().then(resume);return currentTask;}},changed=()=>{openSequence++;returnPoint=null;clientId=null;address=null;tab="ventas";reset();},pageChanged=event=>{if(opening)return;const wasHistory=onHistory,page=event.detail?.page;onHistory=page==='historialcliente';if(!onHistory){openSequence++;reset();}else if(!wasHistory&&clientId)return open(clientId);};
  const events=[['visibilitychange',visibility],['sisventas:session-changed',changed],['sisventas:session-ended',changed],['sisventas:role-changed',changed],['sisventas:permissions-changed',changed],['sisventas:page-changed',pageChanged]];events.forEach(([name,handler])=>document.addEventListener(name,handler));const unsubscribe=root.fbAuth?.onAuthStateChanged?.(changed);
  const instance={claimed:true,open,load,reset,canRetainView,ensure:()=>currentTask,refresh:()=>{if(availabilityStatus==='error'){availabilityStop?.retry?.();return currentTask;}return clientId?open(clientId):Promise.resolve(false);},dispose(){disposed=true;reset();unsubscribe?.();events.forEach(([name,handler])=>document.removeEventListener(name,handler));if(root.verHistorialCliente===open)root.verHistorialCliente=previous.open;if(root.switchHistTab===switchTab)root.switchHistTab=previous.tab;root.seleccionarDomicilioHistorial=previous.address;if(root.SVClientHistoryRuntime===instance)delete root.SVClientHistoryRuntime;}};root.SVClientHistoryRuntime=instance;return instance;
 }
 return {install};
});
