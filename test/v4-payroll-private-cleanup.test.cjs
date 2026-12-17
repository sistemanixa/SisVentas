'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
test('la migración SAC conserva carga, fecha y eliminación de marca previa sin leer colecciones',async()=>{
 const registrations={},removed=[],nodes={},load=()=>42;
 let allow=false;
 const window={fbCargarGastos:load,eliminarRegistro:(...parts)=>parts,fbDB:{},fbRef:(_,p)=>p,fbRemove:async p=>removed.push(p),svConfirm:async()=>allow};
 const document={addEventListener:(k,v)=>{a.equal(registrations[k],undefined);registrations[k]=v;},getElementById:k=>nodes[k],createElement:()=>({style:{}})};
 let count=0;
 nodes['modal-aguinaldo']={};nodes['agu-sem-sel']={parentElement:{insertBefore(el){count++;a.match(el.innerHTML,/agu-fecha-registro/);nodes['agu-fecha-registro']={};}}};
 const tasks=[];
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../js/modules/payroll-legacy-migration.js'),'utf8'),{window,document,setTimeout:fn=>tasks.push(fn),notify(){}});
 a.equal(window.fbCargarGastos,load);
 for(let i=0;i<2;i++){registrations['sisventas:payroll-modal-opened']();tasks.shift()();}
 a.equal(count,1);
 a.deepEqual(await window.eliminarRegistro('gastos','normal'),['gastos','normal']);
 await window.eliminarRegistro('gastos','aguinaldo_recuperado__ejemplo__2026_S1');a.deepEqual(removed,[]);
 allow=true;await window.eliminarRegistro('gastos','aguinaldo_recuperado__ejemplo__2026_S1');
 a.deepEqual(removed,['sisventas/aguinaldos/ejemplo/2026_S1']);
});
