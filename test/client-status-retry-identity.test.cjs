'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),{load}=require('./helpers/app-functions.cjs');
function screen(row,replace){
 const before=structuredClone(row),writes=[],notes=[];
 const c={setTimeout,clearTimeout,document:new EventTarget(),fbDB:{},FB_PATHS:{clientes:'sisventas/clientes'},
  clientesData:[{...structuredClone(before),fbKey:'sede'}],window:null,
  esAdminOAdministrativo:()=>true,tienePermiso:k=>k==='clientes.editar',
  svCapturarContextoOperacion:()=>()=>true,svConfirm:async()=>true,notify:text=>notes.push(text),
  fbRef:(_,p)=>p,fbOnValue:(_,next)=>{queueMicrotask(next);return()=>{};},
  fbRunTransaction:async(path,update,opts)=>{
   a.equal(path,'sisventas/clientes/sede');a.equal(opts.applyLocally,false);
   const proposal=update(structuredClone(before));a.ok(proposal);
   const retry=update(structuredClone(replace));
   if(retry!==undefined)writes.push(retry);
   return {committed:retry!==undefined};
  }};
 c.window=c;load(c,['toggleActivoCliente','svTransaccionConEstadoActual','svPostventaEsperar']);
 return {run:()=>c.toggleActivoCliente('sede'),writes,notes};
}
for(const activo of [true,false]){
 const before={id:'C-1',activo,activoRevision:7,nombre:'Ficticio A',dir:'Sede A'};
 for(const [why,diff] of [['otro titular',{id:'C-2'}],['otra dirección',{dir:'Sede B'}]]){
  test('reintento de estado '+activo+' con '+why+' y misma revisión de estado se detiene',async()=>{
   const f=screen(before,{...before,...diff});await f.run();a.equal(f.writes.length,0);a.match(f.notes.at(-1),/cambió/);
  });
 }
 test('misma ficha conserva los campos ajenos al estado '+activo,async()=>{
  const after={...before,extra:{v:3}},f=screen(before,after);await f.run();
  a.deepEqual(structuredClone(f.writes),[{...after,activo:!activo,activoRevision:8}]);
 });
}
