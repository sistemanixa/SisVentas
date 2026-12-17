'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {functionSource}=require('./helpers/app-functions.cjs');
const app=require('./helpers/active-app').readActiveApp().source;
const {verify,table}=require('../scripts/qa/v4-secondary-domain-audit.cjs');
function context(role,blocked){
 const c={currentRole:role,PERMISOS_ROLES:{[role]:{bloqueados:blocked}},PERMISOS_DEFAULT:{}};
 c.window=c;
 const modules=app.match(/var TODOS_MODULOS = \[[\s\S]*?\n\];/)[0];
 const helpers=['rolActualNormalizado','esAdmin','esModuloNuevoSinRegistro','permisoModulo','svPuedeLeerDominio','agCoincideFiltro'];
 vm.runInNewContext([fs.readFileSync('js/core/domain-read-policy.js','utf8'),fs.readFileSync('js/core/access-control.js','utf8'),modules,...helpers.map(functionSource)].join('\n'),c);
 return c;
}
for(const role of ['admin','administrativo','vendedor','tecnico','tecnico_vendedor','distribuidora']){
 test('V4-47 política V4 real con y sin Órdenes de trabajo '+role,()=>{
  for(const blocked of [[],['ordentrabajo'],['ordentrabajo','tareas','procesos']]){
   const c=context(role,blocked);
   for(const domain of ['tareas','procesos']){
    a.equal(c.TODOS_MODULOS.some(m=>m.id===domain),false);
    a.equal(c.svPuedeLeerDominio(domain),role!=='distribuidora'&&
     (!blocked.includes('ordentrabajo')||role==='admin'&&!blocked.includes(domain)));
   }
  }
 });
}
test('V4-47 Solo mis tareas filtra en memoria eventos de Agenda y respeta búsqueda',()=>{
 const c=context('tecnico',[]),filter={'ag-mios':{checked:true},'ag-buscar':{value:'revision'}};
 c.document={getElementById:id=>filter[id]};c.currentUser='José';
 const events=[{tecnico:'JOSE',titulo:'Revisión de equipo'},{tecnico:'Ana',titulo:'Revisión de equipo'},{tecnico:'José',titulo:'Salida'}];
 const old=structuredClone(events);
 a.deepEqual(events.filter(c.agCoincideFiltro),[events[0]]);
 filter['ag-mios'].checked=false;a.deepEqual(events.filter(c.agCoincideFiltro),events.slice(0,2));a.deepEqual(events,old);
});
test('V4-46/47 dos filas sin alta de operación ni duplicado de consulta',()=>{
 const report=verify();
 a.deepEqual(report.rows.map(r=>r[2]),['procesos.consultar','tareas.consultar']);
 a.equal(table(report).trim().split('\n').length,3);
 a.equal(report.html.length,4);
});
for(const marker of ['<div id="page-tareas">','showPage("procesos")','sisventas/tareas/abc','const suffix="tareas";']){
 test('reabrir clasificación ante '+marker,()=>{
  a.throws(()=>verify(undefined,(file,text)=>file==='index.html'?text+'\n'+marker:text),/Revisar/);
 });
}
test('continuidad 183/45, preservar las otras 181 filas y no duplicar al reejecutar',()=>{
 const {overlay}=require('../scripts/qa/v4-secondary-domain-audit.cjs');
 const csv=fs.readFileSync('docs/v4/coverage/result/183.csv','utf8').replaceAll('\r\n','\n');
 const report=verify(),before=csv.split('\n');
 // Probar actualización aun cuando el inventario ya incorpora ambas clasificaciones.
 for(const n of [125,170]){
  const cells=before[n].split('","');cells[5]='Clasificación anterior';before[n]=cells.join('","');
 }
 const out=overlay(before.join('\n'),report),after=out.split('\n');
 a.equal(overlay(out,report),out);
 a.deepEqual(after.map((r,n)=>r===before[n]?null:n).filter(Boolean),[125,170]);
 for(const n of [125,170]){
  const fields=r=>r.split('","');
  a.deepEqual(fields(after[n]).slice(14),fields(before[n]).slice(14));
  a.deepEqual(fields(after[n]).slice(0,5),fields(before[n]).slice(0,5));
 }
 a.throws(()=>overlay(csv.replace('procesos.consultar','otro.consultar'),report));
});
test('V4-46 una escucha nueva exige volver a revisar la cobertura',()=>{
 a.throws(()=>verify(undefined,(f,s)=>f==='index.html'?s+"\n'sisventas/procesos/otro'":s),/Revisar consumidor/);
});
test('V4-47 el permiso de Agenda y el de OT no se sustituyen',()=>{
 const agenda=context('tecnico',['ordentrabajo','tareas']);
 a.equal(agenda.svPuedeLeerDominio('agenda'),true);
 a.equal(agenda.svPuedeLeerDominio('tareas'),false);
 const ot=context('tecnico',['agenda','tareas']);
 a.equal(ot.svPuedeLeerDominio('agenda'),false);
 a.equal(ot.svPuedeLeerDominio('tareas'),true);
});
