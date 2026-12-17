'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {fixture}=require('./helpers/v4-hr-continuity.fixture.cjs');
function empty(){
 const f=fixture();
 for(const d of ['ctaemp','haberes'])delete f.state.sisventas[d].e;
 return f;
}
for(const domain of ['ctaemp','haberes','empleados'])test('Baja preserva cambio concurrente en '+domain,async()=>{
 const f=empty(),s=f.state.sisventas;
 f.c.beforeCommit=()=>{s[domain].e={...s[domain].e,newValue:44};};
 await f.c.eliminarEmpleado('e');
 a.ok(s.empleados.e);a.equal(s[domain].e.newValue,44);
 a.ok(f.attempts.length>0);a.ok(!f.notes.includes('Empleado eliminado'));
 a.deepEqual(Object.keys(f.attempts[0].command.expectedHashes).sort(),['sisventas/ctaemp/e','sisventas/empleados/e','sisventas/haberes/e']);
});
test('Una confirmación, una baja y ninguna escritura de historial',async()=>{
 const f=empty();let dialogs=0;f.confirm(()=>{dialogs++;return true;});
 await Promise.all([f.c.eliminarEmpleado('e'),f.c.eliminarEmpleado('e')]);
 a.equal(dialogs,1);a.equal(f.attempts.length,1);
 a.deepEqual(f.attempts[0].command.value,{'sisventas/empleados/e':null});
 a.equal(f.state.sisventas.empleados.e,undefined);
});
test('Cambiar la base durante la confirmación conserva la ficha',async()=>{
 const f=empty();f.confirm(()=>{f.c.fbDB={};return true;});
 await f.c.eliminarEmpleado('e');
 a.equal(f.attempts.length,0);a.ok(f.state.sisventas.empleados.e);
});
