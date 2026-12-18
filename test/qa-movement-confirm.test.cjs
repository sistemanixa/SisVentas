'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {fixture}=require('./helpers/v4-expense-lifecycle.fixture.cjs');
function start(){
 const x=fixture(),{c,p,f}=x;
 p.load(['eliminarMovEmp']);
 f.state.sisventas.ctaemp.e.m={tipo:'adelanto',fecha:'2026-11-30',monto:40,estado:'pendiente',descripcion:'Ficticio'};
 c.svConfirm=async()=>true;
 const remove=c.fbRemove;
 c.fbRemove=(...args)=>{x.pending=remove(...args);return x.pending;};
 x.run=async()=>{await c.eliminarMovEmp('m','e');await x.pending;};
 return x;
}
for(const change of ['cancelar','rol','base','importe','vinculo','revision','permiso','sesion'])test('Cuenta empleado conserva todo al cambiar '+change,async()=>{
 const {c,f,run}=start();let expected,asked=0;
 c.svConfirm=async()=>{
  asked++;
  const row=f.state.sisventas.ctaemp.e.m;
  if(change==='rol')c.currentRole='otro';
  if(change==='sesion')c.fbAuth.currentUser={uid:'otro'};
  if(change==='base')c.fbDB={};
  if(change==='importe')row.monto=75;
  if(change==='vinculo')row.gastoFbKey='nuevo';
  if(change==='revision')c.PERMISOS_ROLES.admin.indiceRevision++;
  if(change==='permiso')c.tienePermiso=()=>false;
  expected=structuredClone(f.state);return change!=='cancelar';
 };
 await run();
 a.equal(asked,1);a.deepEqual(f.state,expected);a.equal(f.commits.length,0);
});
test('Eliminación confirmada única por servicio con estado original y pago ajeno',async()=>{
 const {c,p,f,run}=start(),expected=structuredClone(f.state.sisventas);
 delete expected.ctaemp.e.m;
 await run();
 a.equal(f.commits.length,1,p.messages.join(', '));a.deepEqual(f.state.sisventas,expected);
 await run();a.equal(f.commits.length,1);
});
test('La comparación del servidor rechaza un vínculo posterior al envío y no reintenta la baja',async()=>{
 const {f,run}=start();
 let expected;
 f.setHook(()=>{f.state.sisventas.ctaemp.e.m.gastoFbKey='concurrente';expected=structuredClone(f.state.sisventas);});
 await run();
 a.equal(f.commands.length,1);a.equal(f.commits.length,0);a.equal(f.direct.length,0);
 a.deepEqual(f.state.sisventas,expected);
});
test('Respuesta perdida después de confirmar no repite el borrado de cuenta',async()=>{
 const {f,c,p,run}=start(),send=c.fetch,before=structuredClone(f.state.sisventas);
 delete before.ctaemp.e.m;
 let release;
 const lost=new Promise(resolve=>{release=resolve;});
 c.fetch=async(url,options)=>{
  const result=await send(url,options);
  if(url.endsWith('/laboral/escritura')&&result.ok){setImmediate(release);throw Error('Respuesta interrumpida');}
  return result;
 };
 const task=run();
 await lost;
 const attempt=c.SVLaborWriteRecovery.state();
 a.equal(attempt.status,'unknown');a.equal(f.commits.length,1);
 a.equal((await c.SVLaborWriteRecovery.check(attempt.id)).status,'confirmed');
 await task;
 a.equal(f.commits.length,1);a.deepEqual(f.state.sisventas,before);
 a.ok(p.messages.includes('Movimiento eliminado'));
 await run();a.equal(f.commands.length,1);a.equal(f.commits.length,1);a.equal(f.direct.length,0);
});
