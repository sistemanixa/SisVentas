'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),{functionSource}=require('./helpers/app-functions.cjs'),Model=require('../js/core/ot-fields-model');
function fixture(){const writes=[],notes=[],row={fbKey:'ot',estado:'pendiente',tecnico:'Ficticio',obs:'Conservar',fecha:'2026-12-03',hora:'08:00',horaFin:'09:00'},inputs={'ag-r-fecha':'2026-12-04','ag-r-inicio':'09:00','ag-r-fin':'11:00'};let hook=async()=>{};const c={currentUserUid:'u',AG_REPROGRAMAR:'ot',otData:[row],document:{getElementById:id=>({value:inputs[id]})},tienePermiso:()=>true,otEstaCerrada:()=>false,agGetTodosEventos:()=>[],SVAgendaTimeLayout:require('../js/modules/agenda-time-layout.v1'),SVOTFieldsModel:Model,svConfirm:async()=>true,svConsultarDisponibilidadVacaciones:async()=>{},periodoVacacionesPara:()=>null,notify:v=>notes.push(v),_hide:()=>{},fbCargarAgenda:()=>{},fbGuardarOT:()=>{throw Error('Whole OT writes are forbidden in this flow');},SVOTFields:{load:async()=>{await hook();return row;},save:async(key,group,values)=>{writes.push({key,group,values:JSON.parse(JSON.stringify(values))});return {...row,...values};}}};c.window=c;c.svCapturarContextoOperacion=()=>{const uid=c.currentUserUid;return()=>c.currentUserUid===uid;};vm.createContext(c);vm.runInContext(functionSource('agGuardarReprogramacion'),c);return{c,row,writes,notes,inputs,onLoad:fn=>hook=fn};}
test('Agenda reprograms only the selected field group through the native port',async()=>{const f=fixture();await f.c.agGuardarReprogramacion();a.deepEqual(f.writes,[{key:'ot',group:'programacion',values:{fecha:'2026-12-04',hora:'09:00',horaFin:'11:00',duracion:''}}]);a.equal(f.row.obs,'Conservar');a.equal(f.row.horaFin,'11:00');});
test('a changed session cannot carry an old Agenda intent into another user',async()=>{const f=fixture();f.onLoad(async()=>{f.c.currentUserUid='other';});await f.c.agGuardarReprogramacion();a.equal(f.writes.length,0);a.equal(f.row.fecha,'2026-12-03');});
test('changing the selected OT during revalidation cancels the previous reprogramming',async()=>{const f=fixture();f.onLoad(async()=>{f.c.AG_REPROGRAMAR='another';});await f.c.agGuardarReprogramacion();a.equal(f.writes.length,0);});

test('V4-36 una ficha abierta no sigue al técnico nuevo aunque se conserve el nombre',async()=>{
 const f=fixture(),form={};
 f.row.tecnicoFbKey='uno';
 f.c.escapeHTML=String;
 const get=f.c.document.getElementById;
 let opened=false;
 f.c.document.getElementById=id=>id==='ag-reprogramar-form'?(opened?form:null):
  id==='ag-panel-contenido'?{insertAdjacentHTML(){opened=true;}}:get(id);
 vm.runInContext(functionSource('agReprogramar'),f.c);
 f.c.agReprogramar('ot');
 f.row.tecnicoFbKey='dos';
 await f.c.agGuardarReprogramacion();
 a.deepEqual(f.writes,[]);
});
for(const change of ['tecnico','cruce','hora','disponibilidad'])test('V4-36 cancela si cambia durante la carga: '+change,async()=>{
 const f=fixture();
 f.c._vacDisponibilidadScope={fecha:f.inputs['ag-r-fecha'],valid:()=>true};
 f.onLoad(async()=>{
  if(change==='tecnico')f.row.tecnico='Otro';
  if(change==='hora')f.inputs['ag-r-inicio']='12:00';
  if(change==='disponibilidad')f.c._vacDisponibilidadScope={fecha:'2026-12-15',valid:()=>true};
  if(change==='cruce')f.c.agGetTodosEventos=()=>[{fbKey:'ot',fecha:'2026-12-04',hora:'10:00',horaFin:'11:00'}];
 });
 await f.c.agGuardarReprogramacion();
 a.deepEqual(f.writes,[]);
});
