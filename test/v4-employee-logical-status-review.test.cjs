'use strict';
const test=require('node:test'),assert=require('node:assert/strict');const {load}=require('./helpers/app-functions.cjs');
function fixture(){
 const state={empleado:{nombre:'Persona ficticia',activo:true,historial:[{tipo:'alta',fecha:'2020-01-01',obs:'Histórico exacto'}],sueldoBase:1234.567},ctaemp:{advance:{monto:30.15,pagos:{p:{monto:10.01}}}},haberes:{prior:{monto:200.15}},venta:{empleadoFbKey:'e',comisionGenerada:true,total:274.001},ot:{tecnicoFbKey:'e',materiales:[{entregada:2,instalada:1}]},stock:{general:7.25,stockFlowRevision:3}},notes=[],writes=[],nodes={};let allowed=true;
 const node=id=>nodes[id]??={disabled:false,textContent:'',style:{},classList:{remove(){}},files:[]};
 const c={currentRole:'admin',currentUserUid:'u',currentUser:'Admin ficticio',_svOperacionesSesionEpoch:1,PERMISOS_ROLES:{admin:{indiceRevision:1}},fbDB:{},fbAuth:{currentUser:{uid:'u'}},empData:{e:{...structuredClone(state.empleado),fbKey:'e'}},document:{getElementById:node},notify:m=>notes.push(m),permisoModulo:key=>key==='empleados'&&allowed,tienePermiso:()=>allowed,
 svTransaccionConEstadoActual:async(ref,transform,current)=>{
  if(!current())return {committed:false};
  const value=transform(structuredClone(state.empleado));if(!value)return {committed:false};
  const changes=Object.fromEntries(Object.entries(value).filter(([k,v])=>JSON.stringify(v)!==JSON.stringify(state.empleado[k])));
  await c.fbUpdate(ref,changes);return {committed:true};
 },fbRef:(_db,path)=>({path}),fbUpdate:async(ref,changes)=>{writes.push({path:ref.path,changes:structuredClone(changes)});assert.equal(ref.path,'sisventas/empleados/e');Object.assign(state.empleado,structuredClone(changes));},fbSet:async(ref,data)=>writes.push({path:ref.path,data}),console};c.window=c;load(c,['svCapturarContextoOperacion','confirmarEstadoEmpleado','_empleadoUltimaBaja','_empleadoEsInactivoParaHistorial']);return{c,state,writes,notes,node,allow:v=>allowed=v};
}
test('authorized logical termination preserves employee key, historical records, commissions and physical balance',async()=>{const f=fixture(),before=structuredClone(f.state);await f.c.confirmarEstadoEmpleado('e',false,'Renuncia','2026-12-13','Motivo ficticio');assert.equal(f.writes.length,1);assert.deepEqual(Object.keys(f.writes[0].changes).sort(),['activo','historial']);assert.equal(f.state.empleado.activo,false);assert.deepEqual(f.state.empleado.historial[0],before.empleado.historial[0]);assert.equal(f.state.empleado.historial.length,2);assert.deepEqual(f.state.empleado.sueldoBase,before.empleado.sueldoBase);for(const key of ['ctaemp','haberes','venta','ot','stock'])assert.deepEqual(f.state[key],before[key]);assert.equal(f.c._empleadoEsInactivoParaHistorial(f.state.empleado),true);assert.equal(f.c._empleadoUltimaBaja(f.state.empleado).motivo,'Renuncia');});
test('reactivation reuses same record and preserves termination history',async()=>{const f=fixture();await f.c.confirmarEstadoEmpleado('e',false,'Renuncia','2026-12-13','');f.c.empData.e={...structuredClone(f.state.empleado),fbKey:'e'};await f.c.confirmarEstadoEmpleado('e',true,'Reingreso','2026-12-14','');assert.equal(f.state.empleado.activo,true);assert.equal(f.state.empleado.historial.length,3);assert.equal(f.state.empleado.historial[1].tipo,'baja');assert.equal(f.state.empleado.historial[2].tipo,'alta');assert.equal(f.c._empleadoEsInactivoParaHistorial(f.state.empleado),false);});
test('denied logical termination must not issue a database mutation',async()=>{const f=fixture(),before=structuredClone(f.state);f.allow(false);await f.c.confirmarEstadoEmpleado('e',false,'Renuncia','2026-12-13','');assert.equal(f.writes.length,0);assert.deepEqual(f.state,before);});
test('actor changed during document read must retire old termination before any upload or employee update',async()=>{const f=fixture();f.node('emp-estado-documento').files=[{name:'fictional.pdf'}];let release;f.c._leerDocumentoGestion=()=>new Promise(resolve=>release=resolve);const work=f.c.confirmarEstadoEmpleado('e',false,'Renuncia','2026-12-13','');f.c.currentUserUid='other';f.c.fbAuth.currentUser={uid:'other'};f.c.PERMISOS_ROLES.admin.indiceRevision++;f.allow(false);release({nombre:'fictional.pdf',tipo:'application/pdf',contenido:'FICTICIO'});await work;assert.equal(f.writes.length,0);});
test('concurrent employee history append must not be overwritten by the stale open form',async()=>{const f=fixture();f.state.empleado.historial.push({tipo:'actualizacion',obs:'Cambio concurrente legítimo',ts:123});await f.c.confirmarEstadoEmpleado('e',false,'Renuncia','2026-12-13','');assert(f.state.empleado.historial.some(e=>e.obs==='Cambio concurrente legítimo'));});

test('dos bajas no duplican historial ni modifican un estado confirmado',async()=>{
 const f=fixture();f.state.empleado.activo=false;
 const before=structuredClone(f.state);
 await f.c.confirmarEstadoEmpleado('e',false,'Renuncia','2026-12-13','');
 assert.equal(f.writes.length,0);assert.deepEqual(f.state,before);
});
test('un acuse perdido no elimina el archivo de una baja guardada',async()=>{
 const f=fixture(),save=f.c.svTransaccionConEstadoActual;
 f.node('emp-estado-documento').files=[{name:'archivo.pdf'}];
 f.c._leerDocumentoGestion=async()=>({nombre:'archivo.pdf',tipo:'application/pdf'});
 let removed=0;f.c.fbRemove=async()=>{removed++};
 f.c.svTransaccionConEstadoActual=async(...args)=>{await save(...args);throw Error('ACK');};
 await f.c.confirmarEstadoEmpleado('e',false,'Renuncia','2026-12-13','');
 assert.equal(removed,0);assert.equal(f.state.empleado.activo,false);
 assert.equal(f.state.empleado.historial[1].adjuntos[0].nombre,'archivo.pdf');
});
