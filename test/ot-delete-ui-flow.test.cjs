'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{fixture}=require('./helpers/ot-delete-flow.cjs');
test('OT UI, FinancialCommands, adapter y guard reales retiran original una vez',async()=>{const f=await fixture();await Promise.all([f.run(),f.run()]);assert.equal(f.backend.commits.length,1);assert.equal(f.context.otData.length,0);assert.equal(f.returned(),1);assert.equal(f.context.window._svOTDeletePending.size,0);});
test('ACK incierto OT se consulta y replay confirma UI sin segundo borrado',async()=>{const f=await fixture({lost:true}),pending=f.run();for(let i=0;i<1000&&!f.root.SVLaborWriteRecovery.state();i++)await new Promise(resolve=>setTimeout(resolve,2));assert.ok(f.root.SVLaborWriteRecovery.state());assert.equal(f.backend.commits.length,1);await f.root.SVLaborWriteRecovery.check();await pending;assert.equal(f.backend.commits.length,1);assert.equal(f.context.otData.length,0);assert.equal(f.returned(),1);});
test('OT cambio de sesión durante confirmación no envía comando',async()=>{const f=await fixture();f.context.svConfirm=async()=>{f.retire();return true;};await f.run();assert.equal(f.backend.commits.length,0);assert.equal(f.context.otData.length,1);assert.equal(f.returned(),0);});

test('prepare legacy ausente es 404 readonly exacto y no alcanza el comando',async()=>{
 const f=await fixture(),before=structuredClone(f.backend.state);
 const response=await f.root.fetch('https://fixture.invalid/operaciones/ot/eliminar/preparar',{method:'POST',body:JSON.stringify({otKey:'OT1'})});
 assert.equal(response.status,404);assert.equal((await response.json()).code,'SV_FIXTURE_PREPARE_ROUTE_MISSING');
 assert.deepEqual(await f.root.SVFinancialCommands.prepareOTDelete('OT1'),{version:1});
 assert.equal(f.backend.commits.length,0);assert.deepEqual(f.backend.state,before);
 await assert.rejects(f.root.fetch('https://fixture.invalid/operaciones/ot/unknown',{method:'POST',body:'{}'}));
 assert.equal(f.backend.commits.length,0);
});