'use strict';
const assert=require('node:assert/strict');
const {roots}=require('../../cotizador/legacy-client-delete-plan-v4');
const {create}=require('../../cotizador/legacy-client-delete-service-v4');

module.exports=async function verifyCascade(t,f,k,after,{normalized=false}={}){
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
 const view=Preview.preview({actor,clientKey:k.client,snapshot});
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
 // Al normalizar los objetos vacíos como RTDB el primer campo rechazado pasa a ser totalPagado.
 const expected=normalized?'unsupported:ventas:totalPagado':'unsupported:ventas:pagos';
 const reason=new RegExp('^'+expected+'$');
 assert.equal(originals['sisventas/ventas'][k.sale].totalPagado,300);
 if(after)return reject('F8 baja reversible conserva la protección contra cascada',snapshot,reason);
 const incomplete=structuredClone(snapshot);
 delete incomplete.originals['sisventas/pagos'];
 await reject('F8 sin evidencia de pagos',incomplete,/^coverage$/);
 await reject('F8 corte sin cobertura completa',{...snapshot,exhaustive:false},/^coverage$/);
 await reject('F8 comisión generada y venta completa',snapshot,reason);
 await t.test('F8 proveedor recuperable, sin reserva, respaldo ni escritura al faltar garantías',async()=>{
  const {DatabaseSync}=require('node:sqlite');
  const {seed,scope,recoverableProvider}=require('./client-delete-sqlite.cjs');
  const {createRecoverable}=require('../../cotizador/legacy-client-delete-service-v4');
  const db=new DatabaseSync(':memory:');
  try{
   await seed(db);
   // Import only the closed synthetic originals. The rich F8 dependencies
   // must veto preparation before this legacy projection writer is called.
   db.exec('DELETE FROM originals; DELETE FROM derived');
   const put=db.prepare('INSERT INTO originals VALUES(?,?)');
   for(const [path,rows] of Object.entries(originals)){
    for(const [id,row] of Object.entries(rows))put.run(path+'/'+id,JSON.stringify(row));
   }
   const current=()=>({actor,epoch:1,databaseId:scope.databaseId,cutId:scope.cutId});
   const provider=recoverableProvider({db,current});
   const service=createRecoverable({provider,current});
   const before=db.prepare('SELECT total_changes() AS writes').get().writes;
   await assert.rejects(service.prepare({clientKey:k.client}),{code:'SV_CLIENT_DELETE_REVIEW',reason:expected});
   assert.equal(db.prepare('SELECT total_changes() AS writes').get().writes,before);
   for(const table of ['requests','receipts','delete_backups','restore_receipts'])assert.equal(db.prepare('SELECT count(*) n FROM '+table).get().n,0);
   assert.deepEqual(f.state,image);
   assert.equal(f.commits.length,count);
  }finally{db.close();}
 });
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
 for(const path of ['sisventas/cobros_grupos','sisventas/inventario_operativo','sisventas/ordenes_trabajo','sisventas/ordenes']){
  const cut=structuredClone(snapshot);delete cut.originals[path];
  await reject('F8 cobertura ausente '+path,cut,/^coverage$/);
 }
 const ot=originals['sisventas/ordenes_trabajo'][k.ot];
 const stock=originals['sisventas/inventario_operativo'][k.product];
 const [delivery]=Object.values(ot.remitosEntrega);
 assert.equal(stock.general,0);assert.equal(ot.materiales[0].instalada,3);
 assert.equal(delivery.items[0].ventaFbKey,k.sale);
 const plainOT={ventaFbKey:k.sale,clienteFbKey:k.client};
 for(const key of ['remitosEntrega','materiales']){
  const cut=structuredClone(control);
  cut.originals['sisventas/ordenes_trabajo'][k.ot]={...plainOT,[key]:structuredClone(ot[key])};
  await reject('F8 conservar OT con '+key,cut,new RegExp('^unsupported:ordenes_trabajo:'+key+'$'));
 }
 const external=structuredClone(control);
 external.originals['sisventas/remitos'].copy=structuredClone(delivery);
 await reject('F8 copia de remito con línea vinculada',external,/^external:sisventas\/remitos$/);
 const purchase=structuredClone(control);
 purchase.originals['sisventas/ordenes']=structuredClone(originals['sisventas/ordenes']);
 await reject('F8 orden recibida vinculada',purchase,/^external:sisventas\/ordenes$/);
 const paid=structuredClone(control),paymentKey=Object.keys(originals['sisventas/pagos'])[0];
 paid.originals['sisventas/pagos'][paymentKey]={ventaFbKey:k.sale,monto:originals['sisventas/pagos'][paymentKey].monto};
 paid.originals['sisventas/cobros_grupos']=structuredClone(originals['sisventas/cobros_grupos']);
 await reject('F8 cabecera de pago con imputación inversa',paid,/^external:sisventas\/cobros_grupos$/);
 const movement=structuredClone(control);
 movement.originals['sisventas/ordenes_trabajo'][k.ot]=plainOT;
 movement.originals['sisventas/inventario_operativo'][k.product]=structuredClone(stock);
 assert.equal(stock.stockTransition.otKey,k.ot);
 await reject('F8 movimiento físico enlazado a la OT',movement,/^external:sisventas\/inventario_operativo$/);
};
