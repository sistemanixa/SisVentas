(function(root,factory){
 'use strict';
 if(typeof module==='object'&&module.exports)module.exports=factory(require('./operation-registry'),require('../../modules/agenda-time-layout.v1'));
 else root.SVAgendaControllerV4=factory(root.SVOperationRegistryV4,root.SVAgendaTimeLayout);
})(globalThis,function(registry,layout){
 'use strict';
 const fail=code=>{throw Object.assign(Error(code),{code});};
 const key=k=>typeof k==='string'&&/^[-A-Za-z0-9_]{1,160}$/.test(k)&&!['constructor','prototype','__proto__'].includes(k);
 const date=d=>typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
 const time=t=>typeof t==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t);
 const scopes=new WeakMap();
 function create({root,session,view,journal,now=Date.now}){
  for(const id of ['consultar','guardar','reprogramar','eliminar'])registry.requireOperation('agenda.'+id);
  const actor=session.capture(),db=root.fbDB;
  if(!db||!actor||!view||typeof view.current!=='function')fail('AGENDA_CONTEXT');
  let retired=false;
  if(!scopes.has(actor))scopes.set(actor,new Map());
  const jobs=scopes.get(actor);
  function check(action,row){
   if(retired||root.fbDB!==db||!session.current(actor)||!view.current()||!session.canOpen(actor,'agenda')||
      !session.canRead(actor,'agenda'))fail('AGENDA_CONTEXT');
   if(!action)return;
   if(actor.viewing||root.navigator?.onLine===false)fail('AGENDA_UNAVAILABLE');
   if(session.canWrite(actor,'agenda.'+action,row)!==true)fail('AGENDA_DENIED');
  }
  function allowed(action,row){
   try{check(action,row);return true;}catch{return false;}
  }
  function run(id,signature,fn){
   const old=jobs.get(id);
   if(old)return old.signature===signature?old.task:Promise.reject(Error('AGENDA_BUSY'));
   const job={signature};
   job.task=Promise.resolve().then(fn).finally(()=>jobs.delete(id));
   jobs.set(id,job);
   return job.task;
  }
  function events(all=false){check();return root.agGetTodosEventos(all);}
  function refresh(){check();return root.fbCargarAgenda();}
  function navigate(name,...args){
   check();
   if(!['agFiltrar','agNav','agIrHoy','agCambiarVista','agAbrirNuevoEvento','agVerEvento','agReprogramar'].includes(name))fail('AGENDA_ACTION');
   return root[name](...args);
  }
  // Conservar el mismo intento del formulario ante una respuesta incierta.
  function prepare(input,stillOpen=()=>true){
   check('crear');
   const {descripcion,fecha,hora='',empleado='',notas=''}=input;
   if(typeof descripcion!=='string'||!descripcion.trim()||!date(fecha)||(hora!==''&&!time(hora))||
     typeof empleado!=='string'||typeof notas!=='string')fail('AGENDA_FIELDS');
   const data=Object.freeze({descripcion:descripcion.trim(),fecha,hora,empleado,notas,tipo:'interno',ts:now(),usuario:actor.name||''});
   const ref=root.fbPush(root.fbRef(db,'sisventas/agenda'));
   if(!key(ref?.key))fail('AGENDA_KEY');
   let done=false,uncertain=false;
   function commit(){
    return run('new/'+ref.key,JSON.stringify(data),async()=>{
     check('crear');
     if(!done){
      if(!stillOpen())fail('AGENDA_FORM');
      if(uncertain)fail('SV_SAVE_PENDING');
      if(typeof root.SVGuardedWrites?.createRecord!=='function')fail('AGENDA_UNAVAILABLE');
      if(journal){
       await journal.begin(ref.key,data);
       if(!stillOpen()||!allowed('crear',data)){journal.clear(ref.key);fail('AGENDA_FORM');}
      }
      uncertain=true;
      let result;
      try{result=await root.SVGuardedWrites.createRecord('sisventas/agenda/'+ref.key,data,
       ()=>stillOpen()&&allowed('crear',data));}
      catch(e){
       if(['SV_CONFLICT','SV_DENIED'].includes(e.code))journal?.clear(ref.key);
       throw e;
      }
      check('crear');
      if(result?.committed!==true)fail('SV_SAVE_PENDING');
      done=true;
      journal?.clear(ref.key);
     }
     return {key:ref.key,confirmed:true};
    });
   }
   async function verify(read){
    check('crear');
    if(!uncertain||done||typeof read!=='function')fail('SV_SAVE_PENDING');
    const actual=await read('sisventas/agenda/'+ref.key,actor,db);
    check('crear');
    if(!actual||typeof actual!=='object'||Object.keys(actual).length!==Object.keys(data).length||
      !Object.keys(data).every(k=>Object.hasOwn(actual,k)&&actual[k]===data[k]))fail('SV_SAVE_PENDING');
    done=true;return {key:ref.key,confirmed:true};
   }
   return Object.freeze({key:ref.key,commit,verify});
  }
  async function remove(selected){
   const {fbKey,...original}=selected;
   if(!key(fbKey)||original.tipo!=='interno'||original.ventaId||original.ventaFbKey||original.reclamoKey||
    Object.values(original).some(v=>v!==null&&typeof v==='object'))fail('AGENDA_SOURCE');
   Object.freeze(original);
   check('eliminar',original);
   return run('delete/'+fbKey,JSON.stringify(original),async()=>{
    check('eliminar',original);
    if(!await root.svConfirm('¿Eliminar este evento?'))return {cancelled:true};
    check('eliminar',original);
    if(typeof root.SVGuardedWrites?.removeRecord!=='function')fail('AGENDA_UNAVAILABLE');
    const result=await root.SVGuardedWrites.removeRecord('sisventas/agenda/'+fbKey,original,
     current=>current?.tipo==='interno'&&!current.ventaId&&!current.ventaFbKey&&!current.reclamoKey&&allowed('eliminar',current));
    check('eliminar',original);
    if(result?.committed!==true)fail('SV_SAVE_PENDING');
    return {key:fbKey,confirmed:true};
   });
  }
  async function reschedule(selected,{fecha,inicio,fin},unchanged=()=>true){
   const {fbKey}=selected;
   if(!key(fbKey)||!date(fecha)||!time(inicio)||!time(fin)||fin<=inicio)fail('AGENDA_FIELDS');
   const proposed={fecha,hora:inicio,horaFin:fin,duracion:''},fields=root.SVOTFields;
   const baseline=layout.scheduleKey(selected);
   function valid(row){
    check('reprogramar');
    if(!session.canRead(actor,'ordenesTrabajo')||view.selected()!==fbKey||fields!==root.SVOTFields||
      row?.fbKey!==fbKey||row.eliminado||root.otEstaCerrada(row)||
      !unchanged()||layout.scheduleKey(row)!==baseline||layout.scheduleKey(selected)!==baseline)fail('AGENDA_CHANGED');
   }
   valid(selected);
   return run('ot/'+fbKey,JSON.stringify([baseline,proposed]),async()=>{
    valid(selected);
    const row=await fields.load({fbKey});
    valid(row);
    const conflicts=()=>layout.scheduleConflicts(events(true),fbKey,proposed);
    const overlaps=conflicts();
    if(overlaps&&!await root.svConfirm('Ya existe una actividad en ese horario. ¿Guardar de todos modos?'))return {cancelled:true};
    valid(row);
    await root.svConsultarDisponibilidadVacaciones(fecha);
    const availability=root._vacDisponibilidadScope;
    function beforeWrite(current){
     if(availability&&(availability!==root._vacDisponibilidadScope||availability.fecha!==fecha||!availability.valid()))fail('AGENDA_CHANGED');
     valid(current);
     if(conflicts()!==overlaps)fail('AGENDA_CHANGED');
     if((row.tecnico||row.tecnicoFbKey)&&root.periodoVacacionesPara(row.tecnico,fecha,row.tecnicoFbKey))fail('AGENDA_VACATION');
    }
    beforeWrite(fields.current(fbKey));
    const saved=await fields.save(fbKey,'programacion',proposed,beforeWrite);
    check('reprogramar');
    if(view.selected()!==fbKey||saved?.fbKey!==fbKey||saved.fecha!==fecha||saved.hora!==inicio||saved.horaFin!==fin)fail('AGENDA_UNCONFIRMED');
    return saved;
   });
  }
  const handlers=Object.freeze({'agenda.consultar':refresh,'agenda.guardar':prepare,
   'agenda.eliminar':remove,'agenda.reprogramar':reschedule});
  return Object.freeze({handlers,refresh,events,navigate,prepare,remove,reschedule,dispose(){retired=true;}});
 }
 const hosts=new WeakMap();
 function install(root,{readConfirmed,journal,renewOpen,replace}={}){
  if(replace&&hosts.get(root)!==replace)fail('AGENDA_HOST');
  if(!replace&&hosts.has(root))return hosts.get(root);
  const doc=root.document,session=root.SVV4Session.bind(root),actor=session.capture();
  const original={},bindings={},byId=id=>doc.getElementById(id);
  const active=()=>!retired&&session.current(actor);
  let retired=false,attempt=null;
  const api=create({root,session,journal,view:{current:active,selected:()=>root.AG_REPROGRAMAR}});
  if(journal){
   const pending=journal.pending();
   if(pending)attempt={key:pending.key,restored:true,task:Promise.resolve(false)};
  }
  function notify(text){if(active())root.notify(text);}
  function report(e){
   notify(e?.code==='SV_SAVE_PENDING'?'Hay un guardado sin confirmar. Verificá la agenda antes de continuar.':
    e?.code==='AGENDA_VACATION'?'El técnico está de vacaciones.':
    e?.code==='AGENDA_FIELDS'?'Revisá la descripción, la fecha y el horario.':
    'No se pudo confirmar la operación. Revisá la agenda y los permisos.');
   return false;
  }
  function owns(name){
   const current=root[name],bound=bindings[name];
   return current===bound||root.SisVentas?.carga?.envuelveHandler?.(current,bound)===true;
  }
  bindings.agAbrirNuevoEvento=function(...args){
   if(!active()){
    if(retired||!owns('agAbrirNuevoEvento')||!renewOpen)return false;
    // Un intento en curso conserva su clave. Nunca convertirlo en otra alta.
    if(attempt&&!attempt.confirmed&&journal?.pending()?.key!==attempt.key)return false;
    return renewOpen(...args);
   }
   if(attempt&&!attempt.confirmed){
    if(!journal)return report({code:'SV_SAVE_PENDING'});
    return resolve().then(ok=>{if(ok)notify('Evento confirmado.');else report({code:'SV_SAVE_PENDING'});return false;},
     ()=>report({code:'SV_SAVE_PENDING'}));
   }
   if(!session.canOpen(actor,'agenda')||!session.canRead(actor,'agenda')||!session.canWrite(actor,'agenda.crear'))
    {notify('No tenés permiso para crear eventos en Agenda.');return false;}
   attempt=null;
   const result=original.agAbrirNuevoEvento.apply(root,args);
   if(active()&&byId('ag-modal-nuevo')?.style.display==='flex')byId('ag-ev-desc')?.focus?.({preventScroll:true});
   return result;
  };
  const readForm=()=>Object.fromEntries(['descripcion','fecha','hora','empleado','notas'].map(k=>
   [k,byId('ag-ev-'+(k==='descripcion'?'desc':k)).value]));
  bindings.agGuardarEvento=function(){
   try{
    const modal=byId('ag-modal-nuevo');
    if(!active()||!modal||modal.hidden||modal.style.display==='none')return Promise.resolve(false);
    const data=readForm(),signature=JSON.stringify(data);
    if(attempt)return attempt.signature===signature?attempt.task:Promise.resolve(report({code:'SV_SAVE_PENDING'}));
    const hash=root.location?.hash,page=doc.querySelector?.('.page.active');
    const unchanged=()=>active()&&root.location?.hash===hash&&doc.querySelector?.('.page.active')===page&&
     modal===byId('ag-modal-nuevo')&&!modal.hidden&&modal.style.display!=='none'&&signature===JSON.stringify(readForm());
    const handle=api.prepare(data,unchanged);
    const entry={signature,key:handle.key,handle};attempt=entry;
    entry.task=handle.commit().then(()=>{
     entry.confirmed=true;
     if(unchanged()){
      root._hide('ag-modal-nuevo');notify('Evento guardado');
     }
     return true;
    }).catch(e=>{
     if(!journal?.pending()&&['AGENDA_FORM','SV_CONFLICT','SV_DENIED','SV_SESSION_CHANGED','AGENDA_DENIED','AGENDA_UNAVAILABLE'].includes(e.code))attempt=null;
     return report(e);
    });
    return entry.task;
   }catch(e){return Promise.resolve(report(e));}
  };
  bindings.agEliminarEvento=async function(key){
   try{
    const row=root.AG_DATA.find(x=>x.fbKey===key);
    const result=await api.remove(row);
    if(!result.confirmed)return false;
    notify('Evento eliminado');return true;
   }catch(e){return report(e);}
  };
  bindings.agGuardarReprogramacion=async function(){
   try{
    const key=root.AG_REPROGRAMAR,row=root.otData.find(x=>x.fbKey===key);
    const form=byId('ag-reprogramar-form'),baseline=form?._svScheduleKey||layout.scheduleKey(row);
    const read=()=>({fecha:byId('ag-r-fecha').value,inicio:byId('ag-r-inicio').value,fin:byId('ag-r-fin').value});
    const slot=read(),sameForm=()=>byId('ag-reprogramar-form')===form&&JSON.stringify(read())===JSON.stringify(slot);
    const saved=await api.reschedule(row,slot,()=>{
     const live=root.otData.find(x=>x.fbKey===key);
     return sameForm()&&!!live&&!live.eliminado&&!root.otEstaCerrada(live)&&layout.scheduleKey(live)===baseline;
    });
    if(saved.cancelled||!active()||key!==root.AG_REPROGRAMAR||!sameForm())return false;
    root._hide('ag-panel-evento');notify('Horario actualizado');api.refresh();return true;
   }catch(e){return report(e);}
  };
  // Si no existe acción de borrado explícita conservar el flujo autorizado por Firebase.
  if(!Object.hasOwn(root.SISVENTAS_PERMISOS_ACCION||{},'agenda.eliminar'))delete bindings.agEliminarEvento;
  const events=['sisventas:permissions-changed','firebase-ready','sisventas:session-ready','sisventas:session-ended','sisventas:role-changed','sisventas:database-changed','sisventas:session-changed'];
  function retire(){
   if(retired)return;
   retired=true;api.dispose();hosts.delete(root);
   for(const name of Object.keys(bindings))if(owns(name))root[name]=original[name];
   for(const e of events)doc.removeEventListener(e,retire);
  }
  for(const name of Object.keys(bindings)){
   if(typeof root[name]!=='function'||Object.getOwnPropertyDescriptor(root,name)?.writable!==true)fail('AGENDA_HOST');
  }
  if(!session.canOpen(actor,'agenda')||!session.canRead(actor,'agenda')||
   [root.SVGuardedWrites?.createRecord,bindings.agEliminarEvento?root.SVGuardedWrites?.removeRecord:root.agEliminarEvento,root.SVOTFields?.load,
    root.SVOTFields?.current,root.SVOTFields?.save,root.fbCargarAgenda,root.agGetTodosEventos,root.notify,root._hide,
    root.svConsultarDisponibilidadVacaciones,root.periodoVacacionesPara,root.svConfirm,root.otEstaCerrada,
    root.fbPush,root.fbRef,layout?.overlaps].some(f=>typeof f!=='function'))fail('AGENDA_HOST');
  async function resolve(){
   const entry=attempt;
   if(!active()||!entry||entry.confirmed)return false;
   await entry.task;
   if(entry!==attempt||!active())return false;
   if(!entry.confirmed){
    if(journal)await journal.confirm(entry.key);
    else await entry.handle.verify(readConfirmed);
   }
   if(entry!==attempt||!active())return false;
   entry.confirmed=true;entry.task=Promise.resolve(true);
   return true;
  }
  const attached=()=>!retired&&Object.keys(bindings).every(owns);
  const host=Object.freeze({api,retire,resolve,attached,pending:()=>active()&&attempt&&!attempt.confirmed?attempt.key:null});
  // Conservar el controlador previo hasta validar todas las dependencias.
  if(replace){
   if(hosts.get(root)!==replace||!replace.attached())fail('AGENDA_HOST');
   replace.retire();
  }
  for(const name of Object.keys(bindings))original[name]=root[name];
  Object.assign(root,bindings);
  for(const e of events)doc.addEventListener(e,retire);
  hosts.set(root,host);return host;
 }
 return Object.freeze({create,install});
});
