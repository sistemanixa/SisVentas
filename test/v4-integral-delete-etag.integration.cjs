'use strict';
// Seguridad ejecuta únicamente en un espacio demo exclusivo de RTDB.
const test=require('node:test'),a=require('node:assert/strict');
const {randomBytes,randomUUID}=require('node:crypto');
const {laboratory,namespace}=require('../cotizador/admin-delete-emulator-v4');
const {ticket}=require('../js/core/v4/admin-delete-controller');
const {scenario}=require('./helpers/integral-delete-scenario.cjs');
const host=process.env.FIREBASE_DATABASE_EMULATOR_HOST;
if(!/^127\.0\.0\.1:[1-9]\d{3,4}$/.test(host)||process.env.SV_V4_DELETE_EXCLUSIVE!==namespace)
 throw Error('Requiere laboratorio exclusivo de Seguridad');
test('F8 · comprobante y respaldo con ETag en espacio demo',async t=>{
 const {originals,proof}=await scenario(t);
 const actor={uid:'u',role:'admin',impersonating:false,permissionRevision:1,canDeleteSale:true,canDeleteOT:true,
  canReverseStock:true,canReversePurchase:true,canReversePayment:true};
 const token=randomUUID(),options={mode:namespace,host,databaseId:randomUUID(),secret:randomBytes(32),
  authenticate:id=>id===token?actor:null,readSettlement:({databaseId,cutId})=>({...proof,databaseId,cutId})};
 const lab=laboratory(options);
 await lab.initialize({kind:'v4-fictional',originals},actor);
 const initial=await lab.inspect();
 await lab.refreshSettlement(token,'s');
 const first=ticket(await lab.prepareF8(token,'s'));
 actor.canReverseStock=false;
 await a.rejects(lab.dispatch(token,'confirm',first),{reason:'settlement-authority'});
 actor.canReverseStock=true;
 await lab.refreshSettlement(token,'s');
 a.equal((await lab.dispatch(token,'confirm',first)).status,'stale');
 a.deepEqual((await lab.inspect()).raw,initial.raw);
 const one=ticket(await lab.prepareF8(token,'s')),two=ticket(await lab.prepareF8(token,'s'));
 const answers=await Promise.all([one,two].map(ref=>laboratory(options).dispatch(token,'confirm',ref)));
 a.deepEqual(answers.map(row=>row.status).sort(),['committed','stale']);
 const reload=laboratory({...options,readSettlement:undefined});
 const rows=await reload.recoverF8(token,'s');
 const ack=rows.find(row=>row.status==='committed');
 a.equal(rows.filter(row=>row.status==='committed').length,1);
 a.deepEqual(await reload.dispatch(token,'confirm',ticket(ack)),ack);
 const after=await reload.inspect();
 a.deepEqual(after.raw['sisventas/inventario_operativo'],initial.raw['sisventas/inventario_operativo']);
 a.deepEqual(after.raw['sisventas/pagos'].otherPay,initial.raw['sisventas/pagos'].otherPay);
 a.equal(after.raw['sisventas/ventas'].s,undefined);
 a.deepEqual(after.usedEvidence,['event1','event2','event3']);
 a.deepEqual((await reload.rehearse(token,ack)).raw,initial.raw);
 a.deepEqual(await reload.inspect(),after);
});
