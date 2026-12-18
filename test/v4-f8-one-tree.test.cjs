'use strict';
// Receptor de prueba real con transporte de condición HTTP solamente en memoria.
// Para RTDB se inyecta otro open desde el turno de emulador.
const {test}=require('node:test'),a=require('node:assert/strict');
const {run}=require('./helpers/f8-one-tree.cjs');
const {oc}=require('./helpers/v4-oc-signed-tree.cjs');
const {createLab,endpoint}=require('./helpers/shared-rtdb-lab.cjs');
const {trace}=require('./helpers/shared-rtdb-trace.cjs');
const {normalizeRtdb}=require('../cotizador/payment-membership-index');
function memory(t){
 for(const [name,value]of Object.entries({FIREBASE_DATABASE_EMULATOR_HOST:'127.0.0.1:9909',SV_JOINT_EXCLUSIVE:'demo-joint-12345678-4abc'})){
  const prior=process.env[name];
  process.env[name]=value;
  t.after(()=>{if(prior===undefined)delete process.env[name];else process.env[name]=prior;});
 }
 let data=null,seq=0;
 const url=endpoint();
 const traced=trace(url,async(target,init)=>{
  a.equal(target,url);
  const headers=new Headers(init.headers);
  if(init.method==='PUT'){
   if(headers.get('if-match')!=='"'+seq+'"')return Response.json(data,{status:412});
   data=normalizeRtdb(JSON.parse(init.body));seq++;
  }else a.equal(init.method,'GET');
  return Response.json(data,{headers:{etag:'"'+seq+'"'}});
 });
 return {open:options=>createLab({...options,request:traced.request}),report:traced.report};
}
test('una venta pagada y una base, cuatro propósitos, relectura y recuperación con historial activo',async t=>{
 const {open,report}=memory(t);
 const out=await run(t,{open,oc});
 a.equal(out.revision,5);
 a.deepEqual(out.events.map(x=>x.purpose),['receipt','delivery','undoDelivery','annul']);
 const stats=report();
 a.equal(stats.seeds,1);a.equal(stats.commits,4);
 t.diagnostic(JSON.stringify(stats));
});
test('la misma base conserva el saldo de la venta al cambiar otro domicilio y eliminar un cliente independiente',async t=>{
 const {setup,final}=require('./helpers/client-shared-tree.cjs');
 const {open,report}=memory(t);
 const observed=[];
 const out=await run(t,{open,oc,setup,final,observe:({purpose,revision})=>observed.push([purpose,revision])});
 a.deepEqual(observed,[['receipt',2],['delivery',3],['undoDelivery',4],['annul',5],['clientAddress',6],['clientDelete',7]]);
 a.equal(out.revision,7);
 const stats=report();
 a.equal(stats.seeds,1);a.equal(stats.commits,6);
 const graph=require('../cotizador/sale-delete-target-index');
 const p='sisventas/ordenes_trabajo/demoOrder';
 const {child,parts}=require('../cotizador/labor-guard');
 graph.validateRecord(p,out.data.sisventas.ordenes_trabajo.demoOrder,child(out.data,parts(graph.recordPath(p))));
 t.diagnostic(JSON.stringify(stats));
});

test('pérdida de respuesta en el receptor, sin segundo envío de ninguno de los cuatro lotes',async t=>{
 const transport=memory(t),sent=[];
 const open=options=>{
  const lab=transport.open(options);
  return {...lab,async commit(packet){
   sent.push(packet.cfg.purpose);
   await lab.commit(packet);
   throw Error('Respuesta interrumpida al salir del receptor');
  }};
 };
 const out=await run(t,{open,oc});
 a.deepEqual(sent,['receipt','delivery','undoDelivery','annul']);
 a.equal(out.revision,5);
 a.equal(transport.report().commits,4);
});

test('dos confirmaciones desde una misma revisión sólo permiten una entrega y un comprobante',async t=>{
 const transport=memory(t);
 let contention=0;
 const open=options=>{
  const lab=transport.open(options);
  return {...lab,async commit(packet){
   if(packet.cfg.purpose!=='delivery')return lab.commit(packet);
   const outcomes=await Promise.allSettled([lab.commit(packet),lab.commit(packet)]);
   const [win]=outcomes.filter(r=>r.status==='fulfilled');
   const conflicts=outcomes.filter(r=>r.status==='rejected');
   a.equal(conflicts.length,1);
   a.equal(conflicts[0].reason.reason,'version');
   contention++;
   return win.value;
  }};
 };
 const out=await run(t,{open,oc});
 a.equal(contention,1);
 a.equal(transport.report().commits,4);
 a.equal(out.revision,5);
});
