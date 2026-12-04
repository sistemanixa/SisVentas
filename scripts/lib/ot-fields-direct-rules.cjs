'use strict';
// Offline candidate. Never adds authority at an OT, summary, inventory or graph parent.
const groups={programacion:['fecha','hora','duracion','horaFin'],tecnico:['tecnico','tecnicoFbKey'],tipoVisita:['tipoVisita'],direccion:['dir','direccion','direccionPersonalizada'],obs:['obs'],obsTecnico:['obsTecnico'],prioridad:['prioridad']};
const fields=Object.values(groups).flat(),markers=['_svOTFieldsBase','_svOTFieldsRevision','_svOTFieldsOperation','_svListRevision','_svListOperation'];
const child=(n,p)=>n+`.child('${p}')`,val=(n,p)=>child(n,p)+'.val()',exists=(n,p)=>child(n,p)+'.exists()',and=a=>'('+a.join(' && ')+')',or=a=>'('+a.join(' || ')+')';
function build(input){
 const out=structuredClone(input),r=out?.rules,closed=v=>v===undefined||v===false||v==='false';
 if(!r||!closed(r['.read'])||!closed(r['.write'])||r.sv_ot_fields_audit)throw Error('Revisar autoridad raíz y auditoría antes de construir.');
 for(const p of [['sisventas'],['sisventas','ordenes_trabajo'],['sisventas','listados_resumen'],['sisventas','listados_resumen','ordenes_trabajo']]){let node=r;for(const k of p)node=node?.[k];if(node&&!closed(node['.write']))throw Error('Una autoridad de ancestro impediría acotar las hojas.');}
 const original=r.sisventas?.ordenes_trabajo?.$record,summary=r.sisventas?.listados_resumen?.ordenes_trabajo?.$record;
 if(!original||!summary)throw Error('Se necesitan las reglas canónicas de OT y resumen.');
 const old="root.child('sisventas/ordenes_trabajo').child($record)",profile="root.child('sv_chat_roles').child(auth.uid)",role=val(profile,'rol'),cfg="root.child('sv_permisos').child("+role+")",reset="root.child('sv_access_resets').child(auth.uid)";
 const idle="(!root.child('sv_labor_guard').exists() || (root.child('sv_labor_guard/expiresAt').isNumber() && root.child('sv_labor_guard/expiresAt').val() <= now))";
 const action=k=>val(cfg,'acciones/ot/'+k)+' === true';
 const open=and([val(old,'cerrada')+' !== true',val(old,'finalizada')+' !== true',child(old,'estado')+".isString()",val(old,'estado')+".matches(/^ *(pendiente|programada|en[_ -]+curso|en[_ -]+progreso|en[_ -]+instalaci[oó]n|iniciada|asignada) *$/i)"]);
 const account="root.child('sv_usuarios').child(root.child('sv_empleado_uid').child(auth.uid).child('perfilFbKey').val())",emp=val(account,'empleadoFbKey'),employee="root.child('sisventas/empleados').child("+emp+")";
 const assigned=and([or([role+" === 'tecnico'",role+" === 'tecnico_vendedor'"]),val(account,'uid')+' === auth.uid',val(account,'activo')+' === true',child(account,'empleadoFbKey')+'.isString()',val(employee,'activo')+' === true',val(old,'tecnicoFbKey')+' === '+emp]);
 const access=and(['auth != null','auth.token.svLaborService !== true',val(profile,'activo')+' === true',val(cfg,'indiceVersion')+' === 2',val(cfg,'indiceModulos/ordentrabajo')+' === true',...Array.from({length:64},(_,i)=>val(cfg,'bloqueados/'+i)+" !== 'ordentrabajo'"),'auth.token.svPasswordChangeRequired !== true',val(reset,'required')+' !== true',or(['!'+exists(reset,'version'),val(reset,'version')+' === auth.token.svAccessVersion']),old+'.exists()',idle,action('editar'),or([role+" === 'admin'",open])]);
 const readAccess=and(['auth != null','auth.token.svLaborService !== true',val(profile,'activo')+' === true',val(cfg,'indiceVersion')+' === 2',val(cfg,'indiceModulos/ordentrabajo')+' === true',...Array.from({length:64},(_,i)=>val(cfg,'bloqueados/'+i)+" !== 'ordentrabajo'"),'auth.token.svPasswordChangeRequired !== true',val(reset,'required')+' !== true',or(['!'+exists(reset,'version'),val(reset,'version')+' === auth.token.svAccessVersion']),old+'.exists()',action('editar'),or([and([or([role+" === 'admin'",role+" === 'administrativo'"]),action('editarDatosAdministrativos')]),assigned])]);
 function refs(nr){const ot=nr+".child('sisventas/ordenes_trabajo').child($record)",sum=nr+".child('sisventas/listados_resumen/ordenes_trabajo').child($record)",audit=nr+".child('sv_ot_fields_audit').child($record).child("+val(ot,'_svOTFieldsOperation')+")";return{ot,sum,audit};}
 function capture(snapshot,prior){return and([val(snapshot,'present')+' === '+prior+'.exists()',val(snapshot,'value')+' === '+prior+'.val()']);}
 function check(nr){const{ot,sum,audit:a}=refs(nr),group=val(a,'group'),base=child(ot,'_svOTFieldsBase'),prev=child(old,'_svOTFieldsBase');
  const parts=[val(a,'schema')+' === 1',val(a,'id')+' === '+val(ot,'_svOTFieldsOperation'),val(a,'uid')+' === auth.uid',val(a,'at')+' === now',val(a,'revision')+' === '+val(ot,'_svOTFieldsRevision'),child(a,'id')+".isString()",val(a,'id')+".matches(/^[A-Za-z0-9_-]{1,128}$/)",child(ot,'_svOTFieldsRevision')+'.isNumber()',val(ot,'_svOTFieldsRevision')+' % 1 === 0',val(ot,'_svOTFieldsRevision')+' >= 1',child(ot,'_svListRevision')+'.isNumber()',val(ot,'_svListRevision')+' % 1 === 0',val(ot,'_svListRevision')+' >= 1',val(ot,'_svOTFieldsRevision')+' === ('+exists(old,'_svOTFieldsRevision')+' ? '+val(old,'_svOTFieldsRevision')+' + 1 : 1)',val(ot,'_svListRevision')+' === ('+exists(old,'_svListRevision')+' ? '+val(old,'_svListRevision')+' + 1 : 1)',val(ot,'_svListOperation')+' === '+val(a,'id'),val(base,'schema')+' === 1',"!root.child('sv_ot_fields_audit').child($record).child("+val(a,'id')+').exists()'];
  parts.push(or(Object.keys(groups).map(g=>group+" === '"+g+"'")));
  parts.push(or([and([group+" === 'obsTecnico'",or([role+" === 'admin'",assigned])]),and([group+" !== 'obsTecnico'",or([role+" === 'admin'",role+" === 'administrativo'"]),action('editarDatosAdministrativos')])]));
  for(const f of fields){const inGroup=or(Object.entries(groups).filter(([,fs])=>fs.includes(f)).map(([g])=>group+" === '"+g+"'"));parts.push('('+inGroup+' ? '+val(ot,f)+' === '+val(a,'values/'+f)+' : '+val(ot,f)+' === '+val(old,f)+')',val(sum,f)+' === '+val(ot,f));const snap=child(base,'values/'+f),ps=child(prev,'values/'+f);parts.push('('+ps+'.exists() ? '+and([val(snap,'present')+' === '+val(ps,'present'),val(snap,'value')+' === '+val(ps,'value')])+' : ('+inGroup+' ? '+capture(snap,child(old,f))+' : !'+snap+'.exists()))');}
  for(const[f,source]of [['listRevision','_svListRevision'],['listOperation','_svListOperation']])parts.push('('+prev+'.exists() ? '+and([''+val(base,f+'/present')+' === '+val(prev,f+'/present'),val(base,f+'/value')+' === '+val(prev,f+'/value')])+' : '+capture(child(base,f),child(old,source))+')');
  for(const f of markers.filter(f=>f!=='_svOTFieldsBase'))parts.push(val(sum,f)+' === '+val(ot,f));
  for(const f of ['schema',...['listRevision','listOperation'].flatMap(k=>[k+'/present',k+'/value']),...fields.flatMap(f=>['values/'+f+'/present','values/'+f+'/value'])])parts.push(val(child(sum,'_svOTFieldsBase'),f)+' === '+val(base,f));
  // Choosing an employee is a fresh directory lookup, never a name-based match.
  const target="root.child('sisventas/empleados').child("+val(ot,'tecnicoFbKey')+")";
  parts.push('('+group+" !== 'tecnico' || "+or([and([val(ot,'tecnicoFbKey')+" === ''",val(ot,'tecnico')+" === ''"]),and([child(ot,'tecnicoFbKey')+'.isString()',val(ot,'tecnicoFbKey')+".matches(/^[A-Za-z0-9_-]{1,128}$/)",val(target,'activo')+' === true',val(target,'nombre')+' === '+val(ot,'tecnico')])])+')');
  parts.push('('+group+" !== 'tipoVisita' || "+val(ot,'tipoVisita')+" !== 'Reclamo post-venta' || "+or(['reclamoFbKey','reclamoKey','reclamoId'].map(f=>and([child(old,f)+'.isString()',"root.child('sisventas/reclamos').child("+val(old,f)+').exists()'])))+')');
  return and(parts);
 }
 const snapshot={'.validate':"newData.hasChild('present') && newData.child('present').isBoolean() && (newData.child('present').val() === true || !newData.child('value').exists())",present:{},value:{},$other:{'.validate':false}};
 const baseNode={schema:{'.validate':'newData.val() === 1'},values:{$other:{'.validate':false}},listRevision:structuredClone(snapshot),listOperation:structuredClone(snapshot),$other:{'.validate':false}};
 for(const f of fields)baseNode.values[f]=structuredClone(snapshot);
 for(const[node,depth]of [[original,4],[summary,5]])for(const f of [...fields,...markers]){
  const nr='newData'+'.parent()'.repeat(depth),{ot,audit}=refs(nr),op=val(ot,'_svOTFieldsOperation');
  const grant=and(['auth != null',audit+'.exists()',val(audit,'uid')+' === auth.uid',"!root.child('sv_ot_fields_audit').child($record).child("+op+').exists()']);
  if(node[f]?.['.write']!==undefined)throw Error('Hoja de autoridad ya existente: '+f);
  node[f]={...(node[f]||{}),'.write':grant,...(f==='_svOTFieldsBase'?structuredClone(baseNode):{})};
 }
 // Inherited authority cannot be revoked by a leaf .write. Preserve the existing
 // guarded server lane, but ordinary clients get only the exact leaf grants.
 for(const node of [original,summary])if(node['.write']!==undefined)node['.write']='auth != null && auth.token.svLaborService === true && ('+node['.write']+')';
 const recordRoot='newData.parent().parent().parent()';
 original['.validate']='('+original['.validate']+') && (auth.token.svLaborService === true || '+and([access,check(recordRoot)])+')';
 const event={'.read':readAccess+" && (!data.exists() || data.child('uid').val() === auth.uid)",'.write':access+' && !data.exists() && newData.exists()', '.validate':"newData.hasChildren(['schema','id','uid','at','group','revision','values']) && "+check('newData.parent().parent().parent()'),schema:{},id:{},uid:{},at:{},group:{},revision:{},values:{$other:{'.validate':false}},$other:{'.validate':false}};
 for(const[g,fs]of Object.entries(groups))for(const f of fs){let valid=['prioridad','direccionPersonalizada'].includes(f)?'newData.isBoolean()':'newData.isString() && newData.val().length <= '+(['obs','obsTecnico'].includes(f)?10000:['dir','direccion'].includes(f)?1000:200);if(['hora','horaFin'].includes(f))valid+=" && (newData.val() === '' || newData.val().matches(/^([01][0-9]|2[0-3]):[0-5][0-9]$/))";if(f==='fecha')valid+=" && (newData.val() === '' || newData.val().matches(/^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$/))";if(f==='duracion')valid+=' && '+or(['','30 min','1 hora','1,5 horas','2 horas','3 horas','4 horas','6 horas','Día completo'].map(s=>"newData.val() === '"+s+"'"));if(f==='tipoVisita')valid+=' && '+or(['Instalación nueva','Mantenimiento','Devolución','Reclamo post-venta'].map(s=>"newData.val() === '"+s+"'"));event.values[f]={'.validate':"newData.parent().parent().child('group').val() === '"+g+"' && "+valid};}
 event.values['.validate']=or(Object.entries(groups).map(([g,fs])=>and(["newData.parent().child('group').val() === '"+g+"'",'newData.hasChildren(['+fs.map(f=>"'"+f+"'").join(',')+'])'])));
 const calendar='^(([0-9]{4}-((01|03|05|07|08|10|12)-(0[1-9]|[12][0-9]|3[01])|(04|06|09|11)-(0[1-9]|[12][0-9]|30)|02-(0[1-9]|1[0-9]|2[0-8])))|(((0[48]|[2468][048]|[13579][26])00|[0-9]{2}(0[48]|[2468][048]|[13579][26]))-02-29))$';
 event.values.fecha['.validate']+=" && (newData.val() === '' || (newData.val().matches(/^(0[1-9][0-9]{2}|[1-9][0-9]{3})-/) && newData.val().matches(/"+calendar+"/)))";
 r.sv_ot_fields_audit={'.read':false,'.write':false,$record:{'.read':readAccess+" && query.orderByChild === 'revision' && query.limitToLast != null && query.limitToLast >= 1 && query.limitToLast <= 50 && query.limitToFirst == null && query.startAt == null && query.endAt == null && query.equalTo == null",'.indexOn':['revision'],$event:event}};
 return out;
}
module.exports={build,groups,fields,markers};
