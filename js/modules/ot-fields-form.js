(function(root){'use strict';
var ids={tecnico:'ot-det-tecnico',fecha:'ot-det-fecha',hora:'ot-det-hora',duracion:'ot-det-duracion',tipoVisita:'ot-det-tipovisita',dir:'ot-det-dir',obs:'ot-det-obs',obsTecnico:'ot-det-obs-tecnico',prioridad:'ot-det-prioridad'},bound=null,returnToOT=null,stepObserver=null,watchStop=null,watchSignature='',agendaRows=[],watchState='idle',watchEpoch=0;
var groups={tecnico:'tecnico',fecha:'programacion',hora:'programacion',duracion:'programacion',tipoVisita:'tipoVisita',dir:'direccion',obs:'obs',obsTecnico:'obsTecnico',prioridad:'prioridad'};
function q(id){return root.document.getElementById(id);}function val(field){var e=q(ids[field]);return field==='prioridad'?!!e?.checked:String(e?.value||'');}
function current(){return (root.otData||[]).find(function(o){return o.fbKey===root.otActualId||o.id===root.otActualId;});}
function actor(){return {uid:root.currentUserUid,user:root.fbAuth?.currentUser,auth:root.fbAuth,db:root.fbDB,role:root.currentRole,revision:root.PERMISOS_ROLES?.[root.currentRole]?.indiceRevision,epoch:root._svOperacionesSesionEpoch||0};}
function same(a){return !!a&&a.uid===root.currentUserUid&&a.user===root.fbAuth?.currentUser&&a.auth===root.fbAuth&&a.db===root.fbDB&&a.role===root.currentRole&&a.revision===root.PERMISOS_ROLES?.[root.currentRole]?.indiceRevision&&a.epoch===(root._svOperacionesSesionEpoch||0)&&!root._impersonacionOriginal;}
function visible(){return !!bound&&same(bound.actor)&&!root.document.hidden&&current()?.fbKey===bound.key&&q('page-ordentrabajo')?.classList.contains('active')&&q('ot-detalle-view')?.style.display!=='none';}
function status(field,text,error){var input=q(ids[field]),host=input?.closest('.fg')||input?.parentElement;if(!host)return;var node=host.querySelector('[data-ot-save-status="'+field+'"]');if(!node){node=root.document.createElement('small');node.dataset.otSaveStatus=field;node.setAttribute('role','status');node.setAttribute('aria-live','polite');node.style.cssText='display:block;font-size:11px;margin-top:4px';host.appendChild(node);}node.textContent=text;node.style.color=error?'var(--amber)':'var(--text3)';}
function values(field,row){var g=groups[field];if(g==='programacion'){var date=val('fecha'),hour=val('hora'),duration=val('duracion'),canonical={30:'30 min',60:'1 hora',90:'1,5 horas',120:'2 horas',180:'3 horas',240:'4 horas',360:'6 horas'},durationMinutes=root.SVAgendaTimeLayout.durationMinutes(duration),base=root.SVAgendaTimeLayout.interval(row),effective=duration||((base.known&&field!=='duracion')?base.durationMinutes/60:''),range=root.SVAgendaTimeLayout.interval({fecha:date,hora:hour,duracion:effective}),end=range.known?String(Math.floor((range.endMinute%1440)/60)).padStart(2,'0')+':'+String(range.endMinute%60).padStart(2,'0'):'';return {fecha:date,hora:hour,duracion:canonical[durationMinutes]||duration,horaFin:end};}if(g==='tecnico'){var name=val(field),matches=Object.values(root.empData||{}).filter(function(e){return e.activo!==false&&String(e.nombre||'')===name;});if(name&&matches.length!==1)throw Error('Seleccioná un técnico activo e identificado.');return {tecnico:name,tecnicoFbKey:name?String(matches[0].fbKey||''):''};}if(g==='direccion'){var address=val('dir').trim(),original=typeof root._otResolverDireccionCliente==='function'?root._otResolverDireccionCliente(row):'',norm=function(s){return String(s||'').trim().toLocaleUpperCase('es-AR');};return {dir:address,direccion:address,direccionPersonalizada:!!address&&!!original&&norm(address)!==norm(original)};}return {[g]:g==='prioridad'?val(field):val(field)};}
function updateRecord(saved){var i=(root.otData||[]).findIndex(function(o){return o.fbKey===saved.fbKey;});if(i<0)return null;var row=root.otData[i];if((row._svListRevision||0)>(saved._svListRevision||0))return row;for(var f of root.SVOTFieldsModel.fields.concat(root.SVOTFieldsModel.markers,root.SVOTFieldsModel.listFields))if(Object.prototype.hasOwnProperty.call(saved,f))row[f]=saved[f];root._otDetalleHuella=root.otHuellaDetalle?.(row);var warn=q('ot-aviso-cambio-externo');if(warn)warn.style.display='none';return row;}
async function change(field){var row=current(),initial=bound,desired;if(!visible()||!row||!groups[field])return;try{desired=values(field,row);status(field,'Guardando…');if(['fecha','tecnico'].includes(field)&&val('fecha')&&typeof root.svConsultarDisponibilidadVacaciones==='function'){await root.svConsultarDisponibilidadVacaciones(val('fecha'));if(!visible()||bound!==initial)return;var vacation=root.periodoVacacionesPara?.(val('tecnico'),val('fecha'));if(vacation)throw Object.assign(Error('El técnico está de vacaciones en esa fecha. Elegí otra fecha o técnico.'),{code:'SV_OT_FIELDS_REVIEW'});}await root.SVOTFields.save(row.fbKey,groups[field],desired);if(!same(initial.actor))return;var saved; // Only acknowledged metadata is copied; physical and financial fields are never repainted.
 saved=await root.SVOTFields.current(row.fbKey);var next=updateRecord(saved);if(!visible()||bound!==initial)return;initial.historyLoaded=false;status(field,'Guardado');if(field==='tecnico')q(ids.tecnico).dataset.previousValue=desired.tecnico;if(field==='prioridad'&&q('ot-det-prioridad-badge'))q('ot-det-prioridad-badge').style.display=desired.prioridad?'':'none';if(field==='dir'){root._otDireccionActual=desired.dir;if(q('ot-det-dir-maps-btn'))q('ot-det-dir-maps-btn').style.display=desired.dir?'':'none';}root.otWizardRefrescar?.();refreshConflicts();}
 catch(error){if(!same(initial?.actor)||!visible())return;status(field,error.code==='SV_OT_FIELDS_CONFLICT'?error.message:error.code==='SV_OT_FIELDS_REVIEW'?error.message:'No se pudo guardar este campo. Revisá la conexión o volvé a intentarlo.',true);}}
function stopWatch(){
 watchEpoch++;
 watchStop?.();
 watchStop=null;
 watchSignature='';
 q('ot-programacion-aviso-detalle')?.remove();
}
function dayShift(date,amount){var d=new Date(date+'T12:00:00');d.setDate(d.getDate()+amount);return root.svFechaLocalISO(d);}
function activityCaption(value){
 if(typeof value!=='string')return '';
 var label=value.trim().replace(/\s+/g,' ');
 return label.length>80?label.slice(0,77).trimEnd()+'…':label;
}
function paintActivityDetails(box,button,lines){
 var list=q('ot-programacion-aviso-detalle');
 if(!lines.length){list?.remove();return;}
 if(list&&list.children.length===lines.length&&lines.every(function(line,i){return list.children[i].textContent===line;}))return;
 if(!list){
  list=root.document.createElement('ul');
  list.id='ot-programacion-aviso-detalle';
  list.style.cssText='margin:6px 0 8px;padding-inline-start:18px;min-width:0;overflow-wrap:anywhere';
  box.insertBefore(list,button);
 }
 list.textContent='';
 for(var line of lines){
  var item=root.document.createElement('li');
  item.textContent=line;
  list.appendChild(item);
 }
}
function paintConflicts(){
 if(!visible()){q('ot-programacion-aviso-detalle')?.remove();return;}
 var box=q('ot-programacion-aviso'),message=q('ot-programacion-aviso-texto'),button=q('ot-programacion-agenda');if(!box||!message)return;
 var row=current(),draft;try{draft={...row,...values('hora',row)};}catch(_){paintActivityDetails(box,button,[]);return;}
 var api=root.SVAgendaTimeLayout,range=api.interval(draft);
 var others=(root.agGetTodosEventos?.(true)||[]).filter(function(e){return !!e.ref&&String(e.fbKey)!==String(row.fbKey);}).concat(agendaRows.filter(function(e){
  var description=String(e.descripcion||'');
  return !((e.ventaId||e.ventaFbKey)&&(String(e.tipo||'').toLowerCase()==='instalacion'||description.indexOf('Instalación pendiente')===0));
 }).map(function(e){
  return {fecha:e.fecha,hora:e.hora,horaFin:e.horaFin,duracion:e.duracion,tipo:e.tipo==='reclamo'?'reclamo':'interno',titulo:e.descripcion};
 }));
 var collisions=range.valid&&others.filter(function(e){return api.overlaps(range,e);})||[];
 var canOpen=root.permisoModulo?.('agenda')===true,summary='',lines=[];
 if(collisions.length){
  summary='Ya existe una actividad en ese horario'+(collisions.length>1?' ('+collisions.length+')':'')+'.';
  if((!root._otWizardStep||root._otWizardStep==='cliente')&&canOpen&&root.svPuedeLeerDominio?.('agenda')===true){
   var readable=collisions.filter(function(e){return e.ref||watchState==='ready';});
   lines=readable.slice(0,3).map(function(e){
    var time=api.interval(e),day=time.date!==range.date?time.date.slice(8,10)+'/'+time.date.slice(5,7)+' · ':'';
    var visit=e.ref?.tipoVisita;
    var type=e.tipo==='reclamo'||visit==='Reclamo post-venta'||e.ref?.reclamoKey?'Reclamo':
     ['Instalación nueva','Mantenimiento','Devolución'].includes(visit)?visit:e.ref?'Orden de trabajo':'Actividad interna';
    var label=activityCaption(e.ref?e.otId:e.titulo);
    return day+time.timeLabel+' · '+type+(label?' · '+label:'');
   });
   var more=readable.length-lines.length;
   if(more>0)lines.push(more===1?'1 actividad más':more+' actividades más');
  }
 }else if(watchState==='error')summary='No se pudieron comprobar los horarios. Podés revisar Agenda.';
 else if(watchState==='loading')summary='Comprobando actividades en ese horario…';
 box.style.display=summary?'':'none';
 if(message.textContent!==summary)message.textContent=summary;
 paintActivityDetails(box,button,lines);
 if(button)button.disabled=!canOpen;
}
function refreshHistory(force){
 var initial=bound,row=current();if(!visible()||root._otWizardStep!=='historial'||!row||!root.SVOTFields?.ready(row)||(initial.historyRequest||!force&&initial.historyLoaded))return;
 initial.historyRequest=(async function(){await root.SVOTFields.idle(row.fbKey);if(bound!==initial||!visible()||root._otWizardStep!=='historial')return;var host=q('ot-audit');if(!host)return;var box=host.querySelector('[data-ot-fields-history]');if(!box){box=root.document.createElement('section');box.setAttribute('data-ot-fields-history','');host.prepend(box);}box.textContent='Cargando cambios de la ficha…';box.setAttribute('role','status');
 try{var rows=await root.SVOTFields.loadHistory(row);if(bound!==initial||!visible()||root._otWizardStep!=='historial'||q('ot-audit')!==host||!box.isConnected)return;initial.historyLoaded=true;box.textContent='';if(!rows.length){box.remove();return;}var title=root.document.createElement('strong');title.textContent='Últimos cambios de la ficha';box.appendChild(title);for(var event of rows.slice().reverse()){var item=root.document.createElement('div'),action=root.document.createElement('div'),detail=root.document.createElement('small');item.style.cssText='padding:8px 0;border-bottom:1px solid var(--border)';action.textContent=event.accion;detail.textContent=event.usuario+' · '+event.fecha;detail.style.color='var(--text3)';item.append(action,detail);box.appendChild(item);}}
 catch(_){if(bound!==initial||!visible()||!box.isConnected)return;box.textContent='No se pudieron cargar los cambios de la ficha. ';var retry=root.document.createElement('button');retry.type='button';retry.className='btn btn-sm';retry.textContent='Reintentar';retry.onclick=function(){refreshHistory(true);};box.appendChild(retry);}
 })().catch(function(){}).finally(function(){if(bound===initial)initial.historyRequest=null;});
}
function refreshConflicts(){if(visible()&&root._otWizardStep==='historial')refreshHistory();if(!visible()||root._otWizardStep&&root._otWizardStep!=='cliente'){stopWatch();return;}if(!root.SVAgendaTimeLayout)return;var date=val('fecha');if(!root.SVOTFieldsModel.validateValues){return;}if(!/^\d{4}-\d{2}-\d{2}$/.test(date)){stopWatch();watchState='idle';agendaRows=[];paintConflicts();return;}var signature=[bound.key,date,bound.actor.uid,bound.actor.revision].join('|');if(signature===watchSignature){paintConflicts();return;}stopWatch();watchSignature=signature;watchState='loading';agendaRows=[];var epoch=watchEpoch;try{watchStop=root.SVOTFields.watchAgenda(dayShift(date,-1),dayShift(date,1),function(rows){if(epoch!==watchEpoch||!visible())return;agendaRows=rows;watchState='ready';paintConflicts();},function(){if(epoch!==watchEpoch||!visible())return;watchState='error';paintConflicts();});}catch(_){watchState='error';}paintConflicts();}
function bind(row){stopWatch();stepObserver?.disconnect();stepObserver=null;bound={key:row.fbKey,actor:actor()};for(var [field,id]of Object.entries(ids)){var element=q(id);if(!element)continue;var enabled=root.SVOTFields?.ready(row)&&root.SVOTFields.allowed(row,groups[field]);if(element.tagName==='SELECT'||['date','time','checkbox'].includes(element.type))element.disabled=!enabled;else element.readOnly=!enabled;element.onchange=function(){change(this.dataset.otField);};element.dataset.otField=field;status(field,'');}var retry=q('ot-fields-retry');if(retry)retry.style.display=root.SVOTFields?.ready(row)?'none':'';var card=q(ids.fecha)?.closest('.card');if(card&&root.MutationObserver){stepObserver=new root.MutationObserver(refreshConflicts);stepObserver.observe(card,{attributes:true,attributeFilter:['style','class','hidden']});var auditCard=q('ot-audit')?.closest('.card');if(auditCard&&auditCard!==card)stepObserver.observe(auditCard,{attributes:true,attributeFilter:['style','class','hidden']});}refreshConflicts();}
async function retry(){var row=current();if(!row||!visible())return;try{var fresh=await root.SVOTFields.load(row);if(!visible())return;updateRecord(fresh);for(var [field,id]of Object.entries(ids)){var input=q(id);if(input){if(field==='prioridad')input.checked=!!fresh[field];else input.value=fresh[field]||'';}}bind(current());}catch(_){root.notify?.('No se pudieron cargar los campos. Volvé a intentarlo.');}}
function returnButton(){var page=q('page-agenda'),button=q('ag-volver-ot');if(!page)return;if(!returnToOT||!same(returnToOT.actor)||!page.classList.contains('active')){if(button)button.remove();return;}if(!button){button=root.document.createElement('button');button.id='ag-volver-ot';button.type='button';button.className='btn btn-sm';button.style.cssText='margin-bottom:12px';button.onclick=back;page.prepend(button);}button.textContent='← Volver a '+returnToOT.number;root.SVBackNavigation?.sync?.();}
async function goAgenda(){var row=current();if(!visible()||!row||root.permisoModulo?.('agenda')!==true)return;try{await root.SVOTFields.idle(row.fbKey);}catch(_){root.notify?.('No se completó el guardado. Revisá el campo antes de ir a Agenda.');return;}if(!visible())return;var content=root.document.querySelector('.content'),date=val('fecha')||row.fecha||root.svFechaLocalISO();returnToOT={key:row.fbKey,number:row.id||'OT',actor:actor(),step:root._otWizardStep||'cliente',scroll:content?.scrollTop||0,focus:root.document.activeElement?.id||''};root.svNavegarDirecto('agenda',function(){root.AG_CURSOR=new Date(date+'T12:00:00');root.AG_VISTA='dia';for(var id of ['ag-buscar','ag-tecnico','ag-tipo','ag-estado'])if(q(id))q(id).value='';root.fbCargarAgenda();returnButton();});}
async function back(){var target=returnToOT;if(!target||!same(target.actor))return;returnToOT=null;root.svNavegarDirecto('ordentrabajo',function(){Promise.resolve(root.abrirOTConCarga(target.key)).then(function(){if(!same(target.actor)||current()?.fbKey!==target.key)return;root.otWizardIr?.(target.step);root.requestAnimationFrame(function(){var content=root.document.querySelector('.content');if(content)content.scrollTop=target.scroll;var field=q(target.focus);if(field&&!field.disabled)field.focus({preventScroll:true});});});});}
root.document?.addEventListener('visibilitychange',function(){if(root.document.hidden)stopWatch();else refreshConflicts();});
root.document?.addEventListener('sisventas:data-state-changed',paintConflicts);
for(var event of ['sisventas:page-changed','page-changed'])root.document?.addEventListener(event,function(){if(!q('page-ordentrabajo')?.classList.contains('active'))stopWatch();returnButton();if(!q('page-agenda')?.classList.contains('active')&&!q('page-ordentrabajo')?.classList.contains('active'))returnToOT=null;});
for(var event of ['sisventas:session-ended','sisventas:session-changed','sisventas:role-changed'])root.document?.addEventListener(event,function(){stopWatch();stepObserver?.disconnect();stepObserver=null;bound=null;returnToOT=null;returnButton();});
root.SVOTFieldsUI=Object.freeze({bind:bind,change:change,retry:retry,refreshConflicts:refreshConflicts,goAgenda:goAgenda,back:back});
})(typeof window==='object'?window:globalThis);
