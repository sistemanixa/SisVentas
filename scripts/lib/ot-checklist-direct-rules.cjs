'use strict';
// Offline candidate only. A checklist is a separate, narrow RTDB document:
// no grant is added on the OT, its summaries, stock or relation metadata.
const {counts,path}=require('../../js/core/ot-checklist-model');
function build(input){
 const out=structuredClone(input),r=out?.rules,closed=v=>v===undefined||v===false||v==='false';
 if(!r||!closed(r['.read'])||!closed(r['.write'])||Object.hasOwn(r,path)||Object.keys(r).some(k=>k.startsWith('$')))throw Error('Revisar autoridad raíz antes de instalar checklist.');
 const profile="root.child('sv_chat_roles').child(auth.uid)",role=profile+".child('rol').val()",cfg="root.child('sv_permisos').child("+role+")",ot="root.child('sisventas/ordenes_trabajo').child($ot)",old="root.child('"+path+"').child($ot)",reset="root.child('sv_access_resets').child(auth.uid)";
 const access="auth != null && auth.token.svLaborService !== true && "+profile+".child('activo').val() === true && "+cfg+".child('indiceVersion').val() === 2 && "+cfg+".child('indiceModulos/ordentrabajo').val() === true && "+Array.from({length:64},(_,i)=>cfg+".child('bloqueados/"+i+"').val() !== 'ordentrabajo'").join(' && ')+" && auth.token.svPasswordChangeRequired !== true && "+reset+".child('required').val() !== true && (!"+reset+".child('version').exists() || "+reset+".child('version').val() === auth.token.svAccessVersion) && "+ot+".exists() && ("+['admin','administrativo','tecnico','tecnico_vendedor','vendedor'].map(roleName=>role+" === '"+roleName+"'").join(' || ')+")";
 const editable="("+cfg+".child('acciones/ot/editar').val() === true || (!"+cfg+".child('acciones/ot/editar').exists() && ("+role+" === 'admin' || "+role+" === 'administrativo' || "+role+" === 'tecnico' || "+role+" === 'tecnico_vendedor')))";
 const idle="(!root.child('sv_labor_guard').exists() || (root.child('sv_labor_guard/expiresAt').isNumber() && root.child('sv_labor_guard/expiresAt').val() <= now))";
 const open=ot+".child('estado').isString() && "+ot+".child('estado').val().matches(/^ *(pendiente|programada|en[_ -]+curso|en[_ -]+progreso|en[_ -]+instalaci[oó]n|iniciada|asignada) *$/i) && "+ot+".child('cerrada').val() !== true && "+ot+".child('finalizada').val() !== true";
 const write=access+' && '+editable+' && '+idle+' && '+open+' && newData.exists()';
 const doc={'.read':access,'.write':false,schema:{'.validate':'newData.val() === 1'},revision:{'.validate':'newData.isNumber()'},checks:{},lastChange:{values:{$i:{}}},audit:{$event:{}},$other:{'.validate':false}};
 for(const[phase,n]of Object.entries(counts)){
  doc.checks[phase]={};
  for(let i=0;i<n;i++){
   const change="newData.parent().parent().parent().child('lastChange')",prior="("+old+".exists() ? "+old+".child('checks/"+phase+'/'+i+"').val() : "+ot+".child('checks/"+phase+'/'+i+"').val() === true)";
   doc.checks[phase][i]={'.validate':"newData.isBoolean() && newData.val() === (("+change+".child('phase').val() === '"+phase+"' && "+change+".child('values/"+i+"').exists()) ? "+change+".child('values/"+i+"').val() : "+prior+")"};
  }
 }
 // RTDB has no child-count primitive in Rules. Grant the exact update paths,
 // never a replacement of this document: history entries are append-only.

 doc['.validate']="newData.hasChildren(['schema','checks','revision','lastChange','audit']) && newData.child('schema').val() === 1 && newData.child('revision').isNumber() && newData.child('revision').val() === (data.exists() ? data.child('revision').val() + 1 : 1) && !data.child('audit').child(newData.child('lastChange/id').val()).exists() && newData.child('audit').child(newData.child('lastChange/id').val()).exists()";
 for(const field of ['schema','revision','checks','lastChange'])doc[field]['.write']=write;
 doc.checks['.validate']="newData.hasChildren(['preparacion','instalacion','verificacion'])";
 doc.checks.$other={'.validate':false};
 for(const[phase,n]of Object.entries(counts)){
  doc.checks[phase]['.validate']='newData.hasChildren(['+Array.from({length:n},(_,i)=>"'"+i+"'").join(',')+'])';
  doc.checks[phase].$other={'.validate':false};
 }
 doc.lastChange['.validate']="newData.hasChildren(['id','uid','at','phase','values']) && newData.child('id').isString() && newData.child('id').val().matches(/^[a-zA-Z0-9_-]{8,128}$/) && newData.child('uid').val() === auth.uid && newData.child('at').val() === now && newData.child('phase').isString() && newData.child('phase').val().matches(/^(preparacion|instalacion|verificacion)$/)";
 doc.lastChange.$other={'.validate':false};
 for(const field of ['id','uid','at','phase'])doc.lastChange[field]={};
 doc.lastChange.values['.validate']=Array.from({length:6},(_,i)=>"newData.hasChild('"+i+"')").join(' || ');
 doc.lastChange.values.$i['.validate']='newData.isBoolean() && ('+Object.entries(counts).map(([phase,n])=>"(newData.parent().parent().child('phase').val() === '"+phase+"' && $i.matches(/^[0-"+(n-1)+"]$/))").join(' || ')+')';
 doc.audit.$event['.write']=write+' && !data.exists() && newData.exists()';
 doc.audit.$event['.validate']="!data.exists() && $event === newData.child('id').val() && "+['id','uid','at','phase'].concat(Array.from({length:6},(_,i)=>'values/'+i)).map(field=>"newData.child('"+field+"').val() === newData.parent().parent().child('lastChange/"+field+"').val()").join(' && ');
 for(const field of ['id','uid','at','phase','values'])doc.audit.$event[field]={};
 doc.audit.$event.$other={'.validate':false};
 doc.audit.$event.values=structuredClone(doc.lastChange.values);
 r[path]={'.read':false,'.write':false,'$ot':doc};return out;
}
module.exports={build};
