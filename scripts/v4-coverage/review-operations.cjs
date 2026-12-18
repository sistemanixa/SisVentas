'use strict';
const fs=require('node:fs'),path=require('node:path');
const {build}=require('../v4-pending-cases.cjs');
const reviews=require('./operation-reviews.json');
const file=path.resolve(__dirname,'../../docs/V4_OPERATION_REVIEWS.md');
function review(rows=reviews){
 const cases=new Map(build().flatMap(c=>c.ids.map(id=>[id,c])));
 const sources=new Map(), result=[];
 for(const row of rows){
  const c=cases.get(row.id);
  if(!c)throw Error('ID repetido o desconocido '+row.id);
  cases.delete(row.id);
  if(!['firebase','server','mixed','local','external'].includes(row.transport)||!row.evidence?.trim()||!row.sources?.length||!(row.blocker===null||row.blocker?.trim()))throw Error(row.id);
  const contents=row.sources.map(f=>{
   if(!/^[\w./-]+$/.test(f)||f.includes('..')||path.isAbsolute(f))throw Error(f);
   if(!sources.has(f))sources.set(f,fs.readFileSync(path.resolve(__dirname,'../..',f),'utf8'));
   return sources.get(f);
  });
  for(const name of [row.reader,row.writer]){
   if(name===null)continue;
   if(!name||!name.split('.').every(term=>contents.some(s=>s.includes(term))))throw Error(row.id+' referencia ausente '+name);
  }
  result.push({...row,team:c.team,priority:c.priority,caseId:c.caseId});
 }
 if(cases.size)throw Error('Faltan operaciones '+[...cases.keys()]);
 return result;
}
function render(rows=review()){
 const labels={firebase:'Firebase',local:'Local',external:'Externo',mixed:'Mixto',server:'Servidor'};
 const lines=['# Revisión de operaciones V4','','Corte de fuentes 39963ca1. La revisión comprueba cobertura y referencias textuales. El uso efectivo requiere pruebas independientes de cada circuito y perfil. Una fila sin observación sigue pendiente de aceptación.','',
 rows.length+' operaciones revisadas. '+rows.filter(r=>r.blocker).length+' tienen condiciones o bloqueos identificados.','',
 ...Object.entries(labels).map(([k,v])=>'- '+v+' · '+rows.filter(x=>x.transport===k).length),'',
 'Los [casos de aceptación](V4_PENDING_CASES.md) detallan las pruebas por responsable.',''];
 for(const team of new Set(rows.map(x=>x.team))){
  lines.push('## '+team,'','|Caso|Operación|Vía|Lectura|Escritura|Evidencia|Condición o bloqueo|','|---|---|---|---|---|---|---|');
  for(const r of rows.filter(x=>x.team===team)){
   lines.push('|'+[r.caseId+' '+r.priority,r.id,labels[r.transport],r.reader,r.writer,r.evidence,r.blocker].map(x=>(x||'—').replaceAll('|','\\|').replace(/\r?\n/g,' ')).join('|')+'|');
  }
  lines.push('');
 }
 return lines.join('\n');
}
module.exports={review,render,file};
if(require.main===module)fs.writeFileSync(file,render());
