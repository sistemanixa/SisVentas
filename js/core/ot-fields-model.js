(function(root,factory){'use strict';var api=factory(typeof module==='object'&&module.exports?require('./record-list-model'):root.SVRecordListModel);if(typeof module==='object'&&module.exports)module.exports=api;else root.SVOTFieldsModel=api;})(typeof window==='object'?window:globalThis,function(Lists){
'use strict';
var groups=Object.freeze({notaTrabajo:Object.freeze([]),programacion:Object.freeze(['fecha','hora','duracion','horaFin']),tecnico:Object.freeze(['tecnico','tecnicoFbKey']),tipoVisita:Object.freeze(['tipoVisita']),direccion:Object.freeze(['dir','direccion','direccionPersonalizada']),obs:Object.freeze(['obs']),obsTecnico:Object.freeze(['obsTecnico']),prioridad:Object.freeze(['prioridad']),acta:Object.freeze(['nombreConformidad','observacionesCierre'])});
var fields=Object.freeze(Object.values(groups).flat()),markers=Object.freeze(['_svOTFieldsBase','_svOTFieldsRevision','_svOTFieldsOperation']),listFields=Object.freeze(['_svListRevision','_svListOperation']);
var embedded=function(v){return typeof v==='string'&&/^data:[^,]+[,;]/i.test(v);};
var own=function(o,k){return Object.prototype.hasOwnProperty.call(o,k);},clone=function(v){return JSON.parse(JSON.stringify(v));},plain=function(v){return !!v&&typeof v==='object'&&!Array.isArray(v);},key=function(v){return typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v);};
function fail(message){throw Object.assign(Error(message||'La ficha de la OT necesita volver a cargarse.'),{code:'SV_OT_FIELDS_REVIEW',statusCode:409});}
function snapshot(row,field){if(embedded(row[field]))fail('Este campo contiene un adjunto histórico y necesita revisión.');return validateSnapshot(own(row,field)?{present:true,value:clone(row[field])}:{present:false});}
function validateSnapshot(value){if(embedded(value?.value))fail();if(!plain(value)||typeof value.present!=='boolean'||Object.keys(value).sort().join(',')!==(value.present?'present,value':'present'))fail();if(value.present&&(value.value===undefined||value.value!==null&&!['string','boolean','number'].includes(typeof value.value)))fail();return value;}
function validateBase(base){if(!plain(base)||base.schema!==1||(own(base,'values')&&!plain(base.values))||Object.keys(base).sort().join(',')!==(own(base,'values')?'listOperation,listRevision,schema,values':'listOperation,listRevision,schema'))fail();for(var field of Object.keys(base.values||{})){if(!fields.includes(field))fail();validateSnapshot(base.values[field]);}validateSnapshot(base.listRevision);validateSnapshot(base.listOperation);return base;}
function sourceOT(row){if(!plain(row)||!own(row,'_svOTFieldsBase'))return row;var base=validateBase(row._svOTFieldsBase),out=clone(row);for(var field of markers)delete out[field];for(var pair of Object.entries(base.values||{}).concat([['_svListRevision',base.listRevision],['_svListOperation',base.listOperation]])){if(pair[1].present)out[pair[0]]=clone(pair[1].value);else delete out[pair[0]];}if(out._svOTLegacyNoteText){for(var [noteKey,snapshot] of Object.entries(out._svOTLegacyNoteText)){if(!key(noteKey)||!snapshot||typeof snapshot.texto!=='string'||typeof snapshot.autor!=='string'||!Number.isSafeInteger(snapshot.ts))fail('El historial de la nota requiere revisión.');var note=out.notasTecnico?.[noteKey];if(plain(note)&&note.ts===snapshot.ts&&note.autor===snapshot.autor)note.texto=snapshot.texto;}delete out._svOTLegacyNoteText;}if(out.notasTecnico&&typeof out.notasTecnico==='object'){for(var noteKey of Object.keys(out.notasTecnico)){if(out.notasTecnico[noteKey]?._svDirectNote===1)delete out.notasTecnico[noteKey];}if(!Object.keys(out.notasTecnico).length)delete out.notasTecnico;}return out;}
function validDate(value){if(value==='')return true;if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;var parts=value.split('-').map(Number),d=new Date(parts[0],parts[1]-1,parts[2]);return d.getFullYear()===parts[0]&&d.getMonth()===parts[1]-1&&d.getDate()===parts[2];}
function closedForActa(row){return /^(completad[ao]|finalizad[ao]|con_observaciones|cerrad[ao]|terminad[ao])$/i.test(String(row?.estado||''));}
function validateValues(group,values){if(!own(groups,group)||!plain(values)||Object.keys(values).sort().join(',')!==groups[group].slice().sort().join(','))fail('El cambio no corresponde a un campo de la ficha.');for(var field of groups[group]){var v=values[field];if(['prioridad','direccionPersonalizada'].includes(field)){if(typeof v!=='boolean')fail();}else if(typeof v!=='string'||embedded(v)||v.length>(field==='obs'||field==='obsTecnico'?10000:field==='dir'||field==='direccion'?1000:field==='nombreConformidad'?160:field==='observacionesCierre'?4000:200))fail('El texto supera el tamaño permitido.');}
 if(group==='programacion'){if(!validDate(values.fecha)||!['hora','horaFin'].every(function(k){return values[k]===''||/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(values[k]);})||!['','30 min','1 hora','1,5 horas','2 horas','3 horas','4 horas','6 horas','Día completo'].includes(values.duracion))fail('Revisá la fecha, la hora y la duración.');}
 if(group==='tecnico'&&(values.tecnicoFbKey!==''&&!key(values.tecnicoFbKey)||!!values.tecnico!==!!values.tecnicoFbKey))fail('Seleccioná un técnico válido.');
 if(group==='direccion'&&values.dir!==values.direccion)fail();
 if(group==='tipoVisita'&&!['Instalación nueva','Mantenimiento','Devolución','Reclamo post-venta'].includes(values.tipoVisita))fail();return values;
}
function planNote(row,draft,command){
 var noteKey=draft?._firebaseKey,text=typeof draft?.texto==='string'?draft.texto.trim():'';
 if(!key(noteKey)||!/^[A-Za-z_-]/.test(noteKey)||!text||text.length>10000||embedded(text)||!['admin','administrativo','tecnico','tecnico_vendedor'].includes(command.role)||row?.notasTecnico?.[noteKey])fail('Revisá la nota y su OT antes de guardarla.');
 var p=plan(row,'notaTrabajo',{},command),note={texto:text,autor:String(command.name||'Usuario').slice(0,160),rol:command.role,ts:command.at,_firebaseKey:noteKey,autorUid:command.uid,_svDirectNote:1};
 p.note=note;p.change.values={noteKey:noteKey,texto:text};
 if(draft.fotoUrl||draft.fotoStoragePath){
  var prefix='sisventas/ots/'+command.otKey+'/fotos/',file=String(draft.fotoStoragePath||'').slice(prefix.length),url='https://firebasestorage.googleapis.com/v0/b/nixa-sisventas.firebasestorage.app/o/sisventas%2Fots%2F'+command.otKey+'%2Ffotos%2F'+file+'?alt=media&token=';
  if(!key(command.otKey)||!/^[A-Za-z0-9_-][A-Za-z0-9._-]{0,179}$/.test(file)||draft.fotoStoragePath!==prefix+file||typeof draft.fotoUrl!=='string'||!draft.fotoUrl.startsWith(url)||!/^[A-Za-z0-9_-]{1,128}$/.test(draft.fotoUrl.slice(url.length)))fail('La foto no corresponde a esta OT.');
  for(var size of ['fotoTamano','fotoTamanoOriginal'])if(!Number.isSafeInteger(draft[size])||draft[size]<=0||draft[size]>25*1024*1024)fail('Revisá el tamaño de la foto.');
  if(typeof draft.fotoNombre!=='string'||!draft.fotoNombre||draft.fotoNombre.length>240||typeof draft.fotoTipo!=='string'||!/^image\/[a-z0-9.+-]{1,64}$/i.test(draft.fotoTipo)||typeof draft.fotoOptimizada!=='boolean')fail('Los datos de la foto están incompletos.');
  for(var field of ['fotoUrl','fotoStoragePath','fotoNombre','fotoTipo','fotoTamano','fotoTamanoOriginal','fotoOptimizada'])note[field]=draft[field];
  p.change.values.file=file;
 }
 return p;
}
function planNoteChange(row,noteKey,before,after,command){
 var current=row?.notasTecnico?.[noteKey];
 if(!key(noteKey)||!/^[A-Za-z_-]/.test(noteKey)||current?._svDirectNote!==1||!plain(before)||before._svDirectNote!==1||current.ts!==before.ts||current.autorUid!==before.autorUid||current.texto!==before.texto||(current.fotoUrl||'')!==(before.fotoUrl||''))fail('La nota cambió. Revisala antes de guardar.');
 if(!['admin','administrativo'].includes(command.role)&&current.autorUid!==command.uid)fail('Sólo podés modificar tus propias notas.');
 var p=plan(row,'notaTrabajo',{},command);
 p.change.values={noteKey:noteKey,action:after===null?'delete':'edit',expectedText:current.texto,expectedAt:current.ts};
 p.noteKey=noteKey;
 if(after===null){p.note=null;return p;}
 var text=typeof after?.texto==='string'?after.texto.trim():'';
 if(!text||text.length>10000||embedded(text)||text===current.texto)fail('Ingresá un texto distinto para la nota o la foto.');
 p.note={...current,texto:text};p.change.values.texto=text;
 return p;
}
function planLegacyNoteEdit(row,noteKey,before,after,command){
 var current=row?.notasTecnico?.[noteKey],text=typeof after?.texto==='string'?after.texto.trim():'';
 if(!key(noteKey)||!plain(current)||current._svDirectNote===1||typeof current.texto!=='string'||typeof current.autor!=='string'||!Number.isSafeInteger(current.ts)||current.ts<=0||current.texto!==before?.texto||current.ts!==before.ts||current.autor!==before.autor||!text||text===current.texto||text.length>10000||embedded(text)||embedded(current.texto))fail('La nota histórica cambió o requiere revisión.');
 if(!['admin','administrativo'].includes(command.role))fail('La nota histórica sólo se puede corregir desde administración.');
 var p=plan(row,'notaTrabajo',{},command);
 var saved=row._svOTLegacyNoteText?.[noteKey];
 if(saved&&(saved.autor!==current.autor||saved.ts!==current.ts))fail('La identidad de la nota histórica cambió.');
 p.legacyNote={key:noteKey,text:text,baseline:saved||{texto:current.texto,autor:current.autor,ts:current.ts}};
 p.change.values={noteKey:noteKey,action:'legacyEdit',expectedText:current.texto,texto:text};
 return p;
}
function plan(row,group,values,command){if(!plain(row)||!key(command?.id)||!key(command?.uid)||!Number.isSafeInteger(command.at)||command.at<0)fail();validateValues(group,values);if(group==='acta'&&!closedForActa(row))fail('La OT ya no está cerrada. Volvé a abrirla.');var revision=row._svOTFieldsRevision??0,listRevision=row._svListRevision??0;if(!Number.isSafeInteger(revision)||revision<0||!Number.isSafeInteger(listRevision)||listRevision<0)fail();var base=own(row,'_svOTFieldsBase')?clone(validateBase(row._svOTFieldsBase)):{schema:1,values:{},listRevision:snapshot(row,'_svListRevision'),listOperation:snapshot(row,'_svListOperation')};base.values||={};for(var field of groups[group])if(!own(base.values,field))base.values[field]=snapshot(row,field);var change={schema:1,id:command.id,uid:command.uid,at:command.at,group:group,revision:revision+1,values:clone(values),...(group==='acta'?{previous:Object.fromEntries(groups.acta.map(function(field){return [field,row[field]??''];}))}:{})};return {values:clone(values),base:base,revision:revision+1,listRevision:listRevision+1,operation:command.id,change:change,...(['obsTecnico','acta'].includes(group)?{documental:Lists.documental({...row,...values})}:{})};}
function wire(otKey,p){if(!key(otKey))fail();var original='sisventas/ordenes_trabajo/'+otKey,summary='sisventas/listados_resumen/ordenes_trabajo/'+otKey,out={};if(p.documental)out[summary+'/_svListDocumental']=clone(p.documental);for(var prefix of [original,summary]){for(var entry of Object.entries(p.values))out[prefix+'/'+entry[0]]=entry[1];out[prefix+'/_svOTFieldsBase']=clone(p.base);out[prefix+'/_svOTFieldsRevision']=p.revision;out[prefix+'/_svOTFieldsOperation']=p.operation;out[prefix+'/_svListRevision']=p.listRevision;out[prefix+'/_svListOperation']=p.operation;}if(p.legacyNote){out[original+'/notasTecnico/'+p.legacyNote.key+'/texto']=p.legacyNote.text;out[original+'/_svOTLegacyNoteText/'+p.legacyNote.key]=clone(p.legacyNote.baseline);}if(p.noteKey)out[original+'/notasTecnico/'+p.noteKey]=clone(p.note);else if(p.note)out[original+'/notasTecnico/'+p.note._firebaseKey]=clone(p.note);out['sv_ot_fields_audit/'+otKey+'/'+p.operation]=clone(p.change);return out;}
return Object.freeze({groups:groups,fields:fields,markers:markers,listFields:listFields,key:key,validateBase:validateBase,closedForActa:closedForActa,validateValues:validateValues,sourceOT:sourceOT,plan:plan,planNote:planNote,planNoteChange:planNoteChange,planLegacyNoteEdit:planLegacyNoteEdit,wire:wire});
});
