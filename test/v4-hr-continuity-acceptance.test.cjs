'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {fixture,clone}=require('./helpers/v4-hr-continuity.fixture.cjs');
test('V4-18 acceptance: employee with account/payroll history cannot dispatch physical removal from empty commercial caches',async()=>{
 const f=fixture(),before=clone(f.state);await f.c.eliminarEmpleado('e');await Promise.resolve();assert.deepEqual(f.state,before);assert.equal(f.attempts.length,0,'Linked account and payroll require retention/deactivation rather than a remove request');
});
test('V4-18 acceptance: confirmation opened by an earlier actor cannot dispatch deletion after logout/login',async()=>{
 const f=fixture();let resolve;f.confirm(()=>new Promise(r=>resolve=r));const pending=f.c.eliminarEmpleado('e');f.c.currentUserUid='other';f.c.fbAuth.currentUser={uid:'other'};f.c.currentRole='vendedor';f.allow(false);f.emit('sisventas:session-ended');resolve(true);await pending;await Promise.resolve();assert.equal(f.attempts.length,0,'The old confirmation must not use the new actor SDK session');
});
test('V4-20 acceptance: late vacation ACK cannot close/reset/render a later actor modal',async()=>{
 const f=fixture();f.holdAck();const pending=f.c.guardarPeriodoVac();assert.equal(f.attempts.length,1);assert.equal(f.attempts[0].uid,'u');f.c.currentUserUid='other';f.c.fbAuth.currentUser={uid:'other'};f.c._svOperacionesSesionEpoch++;f.c._modalVacPeriodoKey='later-actor-view';f.emit('sisventas:session-ended');f.releaseAck();await pending;assert.equal(f.c._modalVacPeriodoKey,'later-actor-view');assert.deepEqual(f.effects,[]);assert.deepEqual(f.notes,[]);
});
test('unlinked employee still dispatches one authorized removal after exact account/payroll reads',async()=>{
 const f=fixture(),reads=[];f.state.sisventas.ctaemp.e={};f.state.sisventas.haberes.e={};const read=f.c.fbGet;f.c.fbGet=async ref=>{reads.push(ref.path);return read(ref);};await f.c.eliminarEmpleado('e');assert.deepEqual(reads.sort(),['sisventas/ctaemp/e','sisventas/haberes/e']);assert.equal(f.attempts.length,1);assert.equal(f.attempts[0].uid,'u');assert.equal(f.attempts[0].path,'sisventas/empleados/e');assert.equal(f.notes.at(-1),'Empleado eliminado');
});
test('denied linkage read fails closed without inventing empty account or payroll',async()=>{
 const f=fixture(),before=clone(f.state);f.c.fbGet=async()=>{throw Error('Synthetic permission denied');};await f.c.eliminarEmpleado('e');assert.equal(f.attempts.length,0);assert.deepEqual(f.state,before);assert.match(f.notes.at(-1),/No se pudo comprobar/);
});
test('revision retired during linkage reads cannot decode results or dispatch removal',async()=>{
 const f=fixture(),resolvers=[];f.c.fbGet=()=>new Promise(resolve=>resolvers.push(resolve));const pending=f.c.eliminarEmpleado('e');await new Promise(setImmediate);assert.equal(resolvers.length,2);f.c.PERMISOS_ROLES.admin.indiceRevision++;for(const resolve of resolvers)resolve({val:()=>assert.fail('Retired snapshot must not be decoded')});await pending;assert.equal(f.attempts.length,0);assert.equal(f.notes.length,0);
});

test('Vacaciones conserva el formulario reabierto del mismo empleado y no duplica un doble clic',async()=>{
 const f=fixture();f.holdAck();
 const a=f.c.guardarPeriodoVac(),b=f.c.guardarPeriodoVac();
 assert.equal(f.attempts.length,1);
 const get=f.c.document.getElementById,reopened={...get('vac-desde')};
 f.c.document.getElementById=id=>id==='vac-desde'?reopened:get(id);
 f.releaseAck();await Promise.all([a,b]);assert.deepEqual(f.effects,[]);assert.deepEqual(f.notes,[]);
});
test('Vacaciones conserva cambios posteriores al envío',async()=>{
 const f=fixture();f.holdAck();const pending=f.c.guardarPeriodoVac();
 f.c.document.getElementById('vac-obs').value='Nueva observación';
 f.releaseAck();await pending;assert.deepEqual(f.effects,[]);assert.deepEqual(f.notes,[]);
});
