'use strict';
const assert=require('node:assert/strict');
const {roots}=require('../../cotizador/legacy-client-delete-plan-v4');
const {create}=require('../../cotizador/legacy-client-delete-service-v4');

module.exports=async function verifyCascade(t,f,k,after){
 const image=structuredClone(f.state),count=f.commits.length;
 // Sólo el árbol sintético está completo. Una raíz inexistente allí es vacía.
 const originals=Object.fromEntries(roots.map(path=>[path,f.get(path)??{}]));
 const job=originals.sv_commission_generation[k.sale];
 assert.equal(job.estado,'completada');
 assert.equal(originals['sisventas/clientes'][k.client].activo,!after);
 assert.equal(originals['sisventas/ordenes_trabajo'][k.ot].estado,'completada');
 assert.equal(Object.keys(originals['sisventas/pagos']).length,2);
 assert.equal(originals['sisventas/clientes'].other.id,'C-OTHER');
 const actor={uid:f.actor.uid,role:'admin',canDeleteClient:true,impersonating:false,permissionRevision:1};
 const snapshot={databaseId:'synthetic',cutId:'trial',exhaustive:true,originals};
 const Preview=require('../../cotizador/client-dependencies-preview-v4');
 const view=Preview.preview({actor,clientKey:k.client,snapshot:{...snapshot,originals:{...originals,'sisventas/cobros_grupos':f.get('sisventas/cobros_grupos')}}});
 t.diagnostic(JSON.stringify(view));
 assert.equal(view.amountsVerified,true);
 assert.equal(view.groups,2);
 assert.deepEqual(view.summary.ventas,{count:1,arsCents:30000});
 assert.deepEqual(view.summary.pagos,{count:2,arsCents:30000});
 assert.deepEqual(view.docs,{ordenes_trabajo:1,remitos:1,presupuestos:1,ordenes:1});
 assert.ok(view.blocks.includes('commission'));
 assert.deepEqual(f.state,image);
 assert.deepEqual(view.summary.comisiones,{count:1,arsCents:6750});
 async function reject(label,cut,reason){
  await t.test(label,async()=>{
   const before=structuredClone(cut);
   let inspected=0,reserved=0,attempted=0;
   const service=create({provider:{
    inspect:async request=>{assert.deepEqual(request,{clientKey:k.client,roots});inspected++;return {actor,snapshot:cut};},
    reserve(){reserved++;assert.fail('No reservar una operación rechazada');},
    conditionalCommit(){attempted++;assert.fail('No preparar escrituras parciales');}
   }});
   await assert.rejects(service.prepare({clientKey:k.client}),e=>{
    assert.equal(e.code,'SV_CLIENT_DELETE_REVIEW');
    assert.match(e.reason,reason);t.diagnostic(e.reason);return true;
   });
   assert.deepEqual([inspected,reserved,attempted],[1,0,0]);
   assert.deepEqual(cut,before);
   assert.equal(f.commits.length,count);
   assert.deepEqual(f.state,image);
  });
 }
 if(after)return reject('F8 baja reversible conserva la protección contra cascada',snapshot,/^unsupported:ventas:pagos$/);
 const incomplete=structuredClone(snapshot);
 delete incomplete.originals['sisventas/pagos'];
 await reject('F8 sin evidencia de pagos',incomplete,/^coverage$/);
 await reject('F8 corte sin cobertura completa',{...snapshot,exhaustive:false},/^coverage$/);
 await reject('F8 comisión generada y venta completa',snapshot,/^unsupported:ventas:pagos$/);
 // Control independiente. El esquema completo se detiene antes de evaluar
 // referencias externas. Usar sólo una venta mínima para aislar ese veto.
 const minimal=Object.fromEntries(roots.map(p=>[p,{}]));
 minimal['sisventas/clientes']={[k.client]:{...originals['sisventas/clientes'][k.client],activo:false,activoRevision:1}};
 minimal['sisventas/ventas']={[k.sale]:{clienteFbKey:k.client,total:300,monedaOperativa:originals['sisventas/ventas'][k.sale].monedaOperativa}};
 const control={...snapshot,originals:minimal};
 const plan=require('../../cotizador/legacy-client-delete-plan-v4');
 assert.equal(plan.prepare({actor,snapshot:control,clientKey:k.client}).counts.ventas,1);
 for(const path of ['sv_commission_generation','sisventas/comisiones_generacion','sisventas/gastos','sisventas/ctaemp']){
  const cut=structuredClone(control);
  cut.originals[path]=structuredClone(originals[path]);
  await reject('F8 control de referencia '+path,cut,new RegExp('^external:'+path+'$'));
 }
};
