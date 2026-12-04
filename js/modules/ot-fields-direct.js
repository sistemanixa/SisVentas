(function(root,factory){'use strict';if(typeof module==='object'&&module.exports)module.exports={create:factory};else root.SVOTFields=factory(root,root.SVOTFieldsModel);})(typeof window==='object'?window:null,function(root,M){
'use strict';var sdk=null,records=new Map(),queues=new Map(),pending=new Map(),confirmed=new Map(),historyCache=new Map(),employeeKey=null,agendaStops=new Set();
var clone=function(v){return v==null?v:JSON.parse(JSON.stringify(v));},equal=function(a,b){return JSON.stringify(a)===JSON.stringify(b);};
function context(){var auth=root.fbAuth,user=auth?.currentUser,uid=root.currentUserUid,db=root.fbDB,role=root.currentRole,revision=root.PERMISOS_ROLES?.[role]?.indiceRevision,epoch=root._svOperacionesSesionEpoch||0;function check(){if(!user||user.uid!==uid||root.fbAuth!==auth||root.fbAuth?.currentUser!==user||root.currentUserUid!==uid||root.fbDB!==db||root.currentRole!==role||root.PERMISOS_ROLES?.[role]?.indiceRevision!==revision||(root._svOperacionesSesionEpoch||0)!==epoch||root._impersonacionOriginal||root.permisoModulo?.('ordentrabajo')!==true)throw Error('La sesión o los permisos cambiaron. Volvé a abrir la OT.');}check();return {uid:uid,db:db,role:role,check:check};}
function allowed(row,group){if(!row||!M.groups[group]||root._impersonacionOriginal||root.tienePermiso?.('ot.editar')!==true)return false;if(group==='cierreManual')return M.manualCloseEligible(row)&&(['admin','administrativo'].includes(root.currentRole)||['tecnico','tecnico_vendedor'].includes(root.currentRole)&&!!employeeKey&&employeeKey===row.tecnicoFbKey);if(group==='notaTrabajo')return !root.otEstaCerrada?.(row)&&(['admin','administrativo'].includes(root.currentRole)||['tecnico','tecnico_vendedor'].includes(root.currentRole)&&!!employeeKey&&employeeKey===row.tecnicoFbKey);if(group==='acta')return root.currentRole==='admin'&&M.closedForActa(row);if(root.otEstaCerrada?.(row)&&root.currentRole!=='admin')return false;if(group==='obsTecnico'){return root.currentRole==='admin'||['tecnico','tecnico_vendedor'].includes(root.currentRole)&&!!employeeKey&&employeeKey===row.tecnicoFbKey;}return ['admin','administrativo'].includes(root.currentRole)&&root.tienePermiso?.('ot.editarDatosAdministrativos')===true;}
async function read(key,c){var result=await sdk.get(sdk.ref(c.db,'sisventas/ordenes_trabajo/'+key));c.check();var row=result.val();if(!row||typeof row!=='object'||Array.isArray(row))throw Error('La OT ya no está disponible.');M.sourceOT(row);var previous=records.get(key);if(previous){try{previous.check();if((previous.row._svListRevision??0)>(row._svListRevision??0))return clone(previous.row);}catch(_){}}records.set(key,{row:clone(row),check:c.check});return row;}
async function load(row){var c=context();if(!sdk||!M.key(row?.fbKey))throw Error('No está listo el guardado de la ficha.');var key=row.fbKey,result=await read(key,c);employeeKey=null;if(['tecnico','tecnico_vendedor'].includes(c.role)){var binding=(await sdk.get(sdk.ref(c.db,'sv_empleado_uid/'+c.uid))).val();c.check();if(M.key(binding?.perfilFbKey)){var account=(await sdk.get(sdk.ref(c.db,'sv_usuarios/'+binding.perfilFbKey))).val();c.check();if(account?.uid===c.uid&&account.activo!==false&&M.key(account.empleadoFbKey))employeeKey=account.empleadoFbKey;}}return {...clone(result),fbKey:key};}
function valuesOf(row,group){return Object.fromEntries(M.groups[group].map(function(field){return [field,Object.prototype.hasOwnProperty.call(row,field)?row[field]:undefined];}));}
function remember(key,id){var ids=confirmed.get(key)||[];ids.push(id);confirmed.set(key,ids.slice(-32));}
function applyPlan(row,p){var next={...clone(row),...p.values,_svOTFieldsBase:clone(p.base),_svOTFieldsRevision:p.revision,_svOTFieldsOperation:p.operation,_svListRevision:p.listRevision,_svListOperation:p.operation};if(p.legacyNote){var note=p.legacyNote;if(note.text!==null)next.notasTecnico={...next.notasTecnico,[note.key]:{...next.notasTecnico?.[note.key],texto:note.text}};next._svOTLegacyNoteText={...next._svOTLegacyNoteText,[note.key]:clone(note.baseline)};}if(p.noteKey){next.notasTecnico={...next.notasTecnico};if(p.note===null)delete next.notasTecnico[p.noteKey];else next.notasTecnico[p.noteKey]=clone(p.note);}else if(p.note)next.notasTecnico={...next.notasTecnico,[p.note._firebaseKey]:clone(p.note)};return next;}
async function once(key,group,values,c,baseRevision){c.check();var entry=records.get(key);if(!entry)throw Error('Volvé a abrir la OT antes de cambiar sus datos.');entry.check();if(baseRevision!==undefined&&(entry.row._svListRevision??0)!==baseRevision)throw Error('La OT cambió. Volvé a abrirla antes de guardar.');if(!allowed(entry.row,group))throw Error('No tenés permiso para modificar este campo.');M.validateValues(group,values);if(equal(valuesOf(entry.row,group),values))return {...clone(entry.row),fbKey:key};var id=root.crypto.randomUUID(),before=clone(entry.row),expected=valuesOf(before,group),attempt=0;pending.set(key,id);
 try{while(true){c.check();if(!allowed(before,group))throw Error('Los permisos cambiaron.');var p=M.plan(before,group,values,{id:id,uid:c.uid,at:Date.now()}),patch=M.wire(key,p);patch['sv_ot_fields_audit/'+key+'/'+id].at=sdk.serverTimestamp();
  try{await sdk.update(sdk.ref(c.db),patch);c.check();var next=applyPlan(before,p);records.set(key,{row:next,check:c.check});remember(key,id);var events=historyCache.get(key)||[];events.push(p.change);historyCache.set(key,events.slice(-50));return {...clone(next),fbKey:key};}
  catch(error){c.check();var audit=(await sdk.get(sdk.ref(c.db,'sv_ot_fields_audit/'+key+'/'+id))).val();c.check();if(audit){if(audit.id!==id||audit.uid!==c.uid||audit.group!==group||!equal(audit.values,values))throw Error('El intento de guardado no corresponde a este cambio.');var committed=await read(key,c);remember(key,id);return {...clone(committed),fbKey:key};}var fresh=await read(key,c);if(baseRevision!==undefined&&(fresh._svListRevision??0)!==baseRevision)throw Error('La OT cambió. Volvé a abrirla antes de guardar.');if(attempt===0&&(fresh._svListRevision??0)!==(before._svListRevision??0)&&equal(valuesOf(fresh,group),expected)){before=fresh;attempt++;continue;}if(!equal(valuesOf(fresh,group),expected))throw Object.assign(Error('Este campo cambió durante el guardado. Revisá el dato actual antes de volver a guardar.'),{code:'SV_OT_FIELDS_CONFLICT',current:{...clone(fresh),fbKey:key}});throw error;}
 }}finally{if(pending.get(key)===id)pending.delete(key);}}
async function addWorkNote(row,draft){
 var c=context();if(!sdk||!M.key(row?.fbKey))throw Error('Volvé a abrir la OT.');var key=row.fbKey;
 await (queues.get(key)?.promise||Promise.resolve());c.check();
 var entry=records.get(key);entry?.check();var before=entry?.row;
 if(!allowed(before,'notaTrabajo'))throw Error('No tenés permiso para registrar una nota en esta OT.');
 var existing=before.notasTecnico?.[draft._firebaseKey];
 if(existing?._svDirectNote===1&&existing.autorUid===c.uid&&existing.texto===draft.texto.trim()&&(existing.fotoUrl||'')===(draft.fotoUrl||''))return clone(existing);
 var p=M.planNote(before,draft,{id:root.crypto.randomUUID(),uid:c.uid,role:c.role,otKey:key,name:root.currentUser,at:Date.now()}),patch=M.wire(key,p),notePath='sisventas/ordenes_trabajo/'+key+'/notasTecnico/'+p.note._firebaseKey;
 var readNote=async function(){try{var note=(await sdk.get(sdk.ref(c.db,notePath))).val();c.check();return note;}catch(error){error.svOTNoteUnconfirmed=true;throw error;}};
 var matches=function(note){return note?._svDirectNote===1&&note.autorUid===c.uid&&note._firebaseKey===p.note._firebaseKey&&note.texto===p.note.texto&&(note.fotoUrl||'')===(p.note.fotoUrl||'');};
 var saved;
 patch['sv_ot_fields_audit/'+key+'/'+p.operation].at=sdk.serverTimestamp();
 patch[notePath].ts=sdk.serverTimestamp();
 pending.set(key,p.operation);
 try{
  await sdk.update(sdk.ref(c.db),patch);c.check();
 }catch(error){
  var receipt;try{c.check();receipt=(await sdk.get(sdk.ref(c.db,'sv_ot_fields_audit/'+key+'/'+p.operation))).val();c.check();}catch(recovery){recovery.svOTNoteUnconfirmed=true;throw recovery;}
  if(!receipt||receipt.id!==p.operation||receipt.uid!==c.uid||receipt.group!=='notaTrabajo'||!equal(receipt.values,p.change.values)){
   saved=await readNote();if(!matches(saved)){await read(key,c);throw error;}
   try{await read(key,c);}catch(error){error.svOTNoteUnconfirmed=true;throw error;}return clone(saved);
  }
 }
 finally{if(pending.get(key)===p.operation)pending.delete(key);}
 saved=await readNote();
 if(!matches(saved))throw Object.assign(Error('La nota se confirmó. Volvé a abrir la OT para ver sus cambios.'),{svOTNoteUnconfirmed:true});
 var next=applyPlan(before,{...p,note:saved});
 if(records.get(key)===entry)records.set(key,{row:next,check:c.check});
 var events=historyCache.get(key)||[];events.push({...p.change,at:saved.ts});historyCache.set(key,events.slice(-50));
 remember(key,p.operation);return clone(saved);
}
async function changeWorkNote(row,noteKey,before,after,attempt){
 var c=context(),key=row?.fbKey;if(!sdk||!M.key(key))throw Error('Volvé a abrir la OT.');
 await (queues.get(key)?.promise||Promise.resolve());c.check();
 var entry=records.get(key);entry?.check();
 if(!allowed(entry?.row,'notaTrabajo'))throw Error('No tenés permiso para modificar notas en esta OT.');
 var legacy=before?._svDirectNote!==1,action=legacy?(after===null?'legacyDelete':'legacyEdit'):after===null?'delete':'edit';
 var expectedGroup='notaTrabajo',id=attempt.directNoteId||root.crypto.randomUUID();attempt.directNoteId=id;
 var auditPath='sv_ot_fields_audit/'+key+'/'+id;
 var corresponds=function(receipt){var data=receipt?.values;return receipt?.id===id&&receipt.uid===c.uid&&receipt.group===expectedGroup&&data?.noteKey===noteKey&&data.action===action&&data.expectedText===before.texto&&(legacy||data.expectedAt===before.ts)&&(after===null||data.texto===after.texto.trim());};
 var checkReceipt=async function(){var receipt=(await sdk.get(sdk.ref(c.db,auditPath))).val();c.check();return receipt;};
 if(attempt.directNoteSent&&corresponds(await checkReceipt())){await read(key,c);remember(key,id);return;}
 var command={id:id,uid:c.uid,role:c.role,at:Date.now()};
 var p=legacy?M.planLegacyNoteEdit(entry.row,noteKey,before,after,command):M.planNoteChange(entry.row,noteKey,before,after,command),patch=M.wire(key,p);
 patch[auditPath].at=sdk.serverTimestamp();pending.set(key,id);attempt.directNoteSent=true;
 try{
  await sdk.update(sdk.ref(c.db),patch);c.check();
  if(records.get(key)===entry)records.set(key,{row:applyPlan(entry.row,p),check:c.check});
  var events=historyCache.get(key)||[];events.push(p.change);historyCache.set(key,events.slice(-50));
 }catch(error){
  c.check();var receipt=await checkReceipt();
  if(!corresponds(receipt)){await read(key,c);throw error;}
  await read(key,c);
 }finally{if(pending.get(key)===id)pending.delete(key);}
 remember(key,id);
}
function save(key,group,values,baseRevision){var c;try{c=context();}catch(error){return Promise.reject(error);}if(!sdk||!M.key(key)||!M.groups[group])return Promise.reject(Error('Volvé a abrir la OT.'));var queueKey=key+':'+group,existing=queues.get(queueKey);if(existing){if(baseRevision!==undefined)return Promise.reject(Error('El acta ya se está guardando.'));existing.values=clone(values);return existing.promise;}var entry={values:clone(values),promise:null};queues.set(queueKey,entry);var previous=queues.get(key)?.promise||Promise.resolve();entry.promise=previous.catch(function(){}).then(async function(){var result;while(true){var desired=entry.values;result=await once(key,group,desired,c,baseRevision);if(desired===entry.values)return result;}}).finally(function(){if(queues.get(queueKey)===entry)queues.delete(queueKey);if(queues.get(key)===entry)queues.delete(key);});queues.set(key,entry);return entry.promise;}
function snapshotStatus(row){var key=row?.fbKey,id=row?._svOTFieldsOperation;if(!key||!id||row._svListOperation!==id)return null;return pending.get(key)===id?'pending':(confirmed.get(key)||[]).includes(id)?'confirmed':null;}
async function loadHistory(row){var c=context();if(!sdk||!M.key(row?.fbKey))return [];var ref=sdk.query(sdk.ref(c.db,'sv_ot_fields_audit/'+row.fbKey),sdk.orderByChild('revision'),sdk.limitToLast(50)),snap=await sdk.get(ref);c.check();var merged=new Map();for(var event of (historyCache.get(row.fbKey)||[]).concat(Object.values(snap.val()||{})))if(event&&event.id)merged.set(event.id,event);historyCache.set(row.fbKey,[...merged.values()].sort(function(a,b){return a.revision-b.revision;}).slice(-50));return history(row);}
function history(row){return (historyCache.get(row.fbKey)||[]).slice().sort(function(a,b){return a.revision-b.revision;}).map(function(e){return {fecha:new Date(e.at).toLocaleString('es-AR'),usuario:e.uid===root.currentUserUid?root.currentUser||'Ficha OT':'Ficha OT',actorUid:e.uid,accion:'Campo actualizado: '+({programacion:'programación',tecnico:'técnico',tipoVisita:'tipo de visita',direccion:'dirección',obs:'notas administrativas',obsTecnico:'notas de visita',prioridad:'prioridad',acta:'acta de entrega',cierreManual:'cierre de la OT',notaTrabajo:'nota de trabajo'}[e.group]||'datos')};});}
function watchAgenda(start,end,receive,failed){var c=context();if(!sdk||root.permisoModulo?.('agenda')!==true||root.svPuedeLeerDominio?.('agenda')!==true)throw Error('No se pudo consultar Agenda.');var live=true,ref=sdk.query(sdk.ref(c.db,'sisventas/agenda'),sdk.orderByChild('fecha'),sdk.startAt(start),sdk.endAt(end)),unsubscribe=sdk.onValue(ref,function(snap){if(!live)return;try{c.check();receive(Object.entries(snap.val()||{}).map(function(pair){return {...pair[1],fbKey:pair[0]};}));}catch(error){stop();failed(error);}},function(error){if(live){stop();failed(error);}});function stop(){if(!live)return;live=false;unsubscribe?.();agendaStops.delete(stop);}if(live)agendaStops.add(stop);else unsubscribe?.();return stop;}
function clear(){for(var stop of [...agendaStops])stop();records.clear();confirmed.clear();historyCache.clear();employeeKey=null;}
for(var event of ['sisventas:session-ended','sisventas:session-changed','sisventas:role-changed'])root.document?.addEventListener?.(event,clear);
return Object.freeze({install:function(value){if(sdk)throw Error('Guardado de ficha ya instalado.');sdk=value;},load:load,save:save,addWorkNote:addWorkNote,changeWorkNote:changeWorkNote,current:function(key){var entry=records.get(key);if(!entry)throw Error('Volvé a abrir la OT.');entry.check();return {...clone(entry.row),fbKey:key};},watchAgenda:watchAgenda,ready:function(row){try{var entry=records.get(row?.fbKey);entry?.check();return !!entry;}catch(_){return false;}},idle:function(key){return queues.get(key)?.promise||Promise.resolve();},allowed:allowed,snapshotStatus:snapshotStatus,loadHistory:loadHistory,history:history});
});
