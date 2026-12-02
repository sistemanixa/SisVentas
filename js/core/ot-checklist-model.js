(function(root,factory){'use strict';const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.SVOTChecklistModel=api;})(typeof window==='object'?window:null,function(){
 'use strict';
 const counts=Object.freeze({preparacion:5,instalacion:3,verificacion:6}),path='sv_ot_checklists';
 const copy=v=>JSON.parse(JSON.stringify(v)),plain=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
 const fail=()=>{throw Object.assign(Error('El checklist necesita volver a cargarse.'),{code:'SV_OT_CHECKLIST_REVIEW',statusCode:409});};
 function checks(source){return Object.fromEntries(Object.entries(counts).map(([phase,n])=>[phase,Array.from({length:n},(_,i)=>source?.[phase]?.[i]===true)]));}
 function validate(value){
  if(value===null)return null;
  if(!plain(value)||value.schema!==1||!Number.isSafeInteger(value.revision)||value.revision<1||!plain(value.audit)||!plain(value.lastChange)||!plain(value.checks))return fail();
  if(Object.keys(value.checks).sort().join()!==Object.keys(counts).sort().join())return fail();
  for(const[phase,n]of Object.entries(counts)){const row=value.checks[phase];if(!row||Object.keys(row).length!==n||Array.from({length:n},(_,i)=>typeof row[i]!=='boolean').some(Boolean))return fail();}
  if(Object.keys(value.audit).length!==value.revision||!value.audit[value.lastChange.id])return fail();
  return value;
 }
 function progress(value){const list=Object.values(checks(value)).flat();return Math.round(list.filter(Boolean).length/list.length*100);}
 function plan(previous,base,{phase,index,value,id,uid,at}){
  if(!Object.hasOwn(counts,phase)||typeof value!=='boolean'||index!==null&&(!Number.isInteger(index)||index<0||index>=counts[phase])||!/^[-A-Za-z0-9_]{8,128}$/.test(id)||!/^[-A-Za-z0-9_]{1,128}$/.test(uid))return fail();
  const prior=validate(previous),next=checks(prior?.checks||base.checks),values={};
  for(let i=0;i<counts[phase];i++)if(index===null||index===i){next[phase][i]=value;values[i]=value;}
  const change={id,uid,at,phase,values};
  return {schema:1,checks:next,revision:(prior?.revision||0)+1,lastChange:change,audit:{...(prior?.audit||{}),[id]:change}};
 }
 function effective(original,state){const record={...original};if(state===null)return record;validate(state);record.checks=checks(state.checks);record.progreso=progress(state.checks);return record;}
 return Object.freeze({counts,path,checks,progress,validate,plan,effective});
});
