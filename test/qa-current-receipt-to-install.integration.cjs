'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {fixture}=require('./helpers/commercial-partial-chain.cjs');

for(const lost of [false,true])test('v3.22.9: recepción, entrega, instalación y devolución; corte='+lost,{timeout:35000},async()=>{
 const f=await fixture({width:1280,browserPurchase:true,partialByLine:false,lostAck:lost,lostInstall:lost});
 const p=f.page, stock=()=>f.get('sisventas/inventario_operativo/p'), ot=()=>f.get('sisventas/ordenes_trabajo/ot'), order=()=>f.get('sisventas/ordenes/o');
 async function rejectCancellation(id){
  const runtime=()=>({coordinated:true,readOnly:false,commercialPages:true,clientAccounts:true,saleDeleteRelations:true,operationalSummaries:true});
  const review=require('../cotizador/purchase-draft-delete-policy').create({runtime,operation:'cancel'});
  const command=require('../cotizador/purchase-order-delete').createPurchaseOrderDelete({store:f.store,guard:f.guard,review,operation:'cancel',authorize:f.gateway.authorize,enabled:true});
  const before=structuredClone(f.state.sisventas), commits=f.commits.length;
  await assert.rejects(command.handle({method:'POST',url:'/compras/ordenes/anular',headers:{authorization:'Bearer fixture-token'}},{id,orderKey:'o',operation:'cancel',expectedHash:require('../cotizador/labor-guard').digest(order())}),/Stock insuficiente para revertir; revisá entregas o devoluciones/);
  assert.equal(f.commits.length,commits);
  assert.deepEqual(f.state.sisventas,before);
 }
 try{
  await p.getByRole('button',{name:'Abrir compra'}).click();
  await p.locator('.oc-item-provider').selectOption('supplier');
  await p.locator('.oc-real-cost').fill('12');
  await p.locator('.oc-receive-now').fill('2');
  async function measure(button,message,kind=null){
   const start=performance.now();
   await p.getByRole('button',{name:button,exact:true}).click();
   let seen;
   if(lost&&kind){
    const recover=p.getByRole('button',{name:'Consultar operación',exact:true});
    await recover.waitFor();
    const snapshot=structuredClone(f.state.sisventas), commits=f.commits.length;
    await recover.click();
    await p.waitForFunction(text=>document.querySelector('#messages').textContent.toLowerCase().includes(text),message);
    seen=performance.now();
    const command=f.lifecycleCommands.findLast(c=>c.kind===kind);
    const replay=await p.evaluate(async command=>{const r=await fetch('/ot/ciclo',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer fixture-token'},body:JSON.stringify(command)});return{status:r.status,body:await r.json()};},command);
    assert.equal(replay.status,200);assert.equal(replay.body.committed,true);assert.equal(f.commits.length,commits);assert.deepEqual(f.state.sisventas,snapshot);
   }
   await p.waitForFunction(text=>document.querySelector('#messages').textContent.toLowerCase().includes(text),message);
   return Math.round((seen??performance.now())-start);
  }
  let received;
  if(lost){
   const started=performance.now();
   await p.getByRole('button',{name:'Registrar recepción',exact:true}).click();
   const recover=p.getByRole('button',{name:'Consultar operación',exact:true});
   await recover.waitFor();
   assert(f.droppedKinds.has('purchase'));
   assert.equal(order().recepciones.length,1);
   const saved=structuredClone(f.state.sisventas),commits=f.commits.length;
   await recover.click();
   await p.getByText(/Recepción registrada/).waitFor();
   received=Math.round(performance.now()-started);
   const response=await p.evaluate(async command=>{const r=await fetch('/laboral/escritura',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer fixture-token'},body:JSON.stringify(command)});return {status:r.status,data:await r.json()};},f.purchaseCommands.at(-1));
   assert.equal(response.status,200);
   assert.equal(response.data.committed,true);
   assert.equal(f.commits.length,commits);
   assert.deepEqual(f.state.sisventas,saved);
  }else received=await measure('Registrar recepción','recepción registrada');
  assert.equal(order().items[0].cantidadRecibida,2);
  assert.equal(order().recepciones.length,1);
  assert.deepEqual([stock().enCompra,stock().asignaciones.s.reservado,stock().consumido],[1,2,0]);
  await p.getByRole('button',{name:'Abrir compra'}).click();
  await p.locator('#oc-order-modal').waitFor({state:'visible'});
  assert.deepEqual(await p.locator('#oc-order-items-table tbody tr td').allTextContents().then(c=>c.slice(1,4)),['3','2','1']);
  await p.getByRole('button',{name:'Cerrar detalle de orden'}).click();
  await p.getByRole('button',{name:'Entregar materiales',exact:true}).click();
  await p.locator('dialog input').fill('4');
  await p.getByRole('button',{name:'Confirmar entrega',exact:true}).click();
  await p.getByRole('alert').filter({hasText:'La cantidad supera lo pendiente o disponible'}).waitFor();
  assert.equal(f.lifecycleCommands.length,0);
  await p.locator('dialog input').fill('2');
  const delivered=await measure('Confirmar entrega','entrega registrada','delivery');
  assert.equal(ot().materiales[0].entregada,2);
  assert.equal(stock().consumido,0);
  const receipts=structuredClone(ot().remitosEntrega);
  assert.equal(Object.keys(receipts).length,1);
  assert.equal(Object.values(receipts)[0].items[0].cantidad,2);
  const installed=await measure('Marcar instalado','instalación del ítem registrada','custody');
  assert.deepEqual(ot().materiales.map(m=>[m.vendida,m.entregada,m.instalada]),[[3,2,2]]);
  assert.deepEqual([stock().enCompra,stock().asignaciones.s.reservado,stock().consumido],[1,0,2]);
  assert.deepEqual(ot().remitosEntrega,receipts);
  const rendered=await p.locator('#messages').textContent();
  await rejectCancellation('qa-cancel-after-install');
  const beforeRetry=structuredClone(f.state.sisventas);
  await p.getByRole('button',{name:'Marcar instalado',exact:true}).click();
  assert.deepEqual(f.state.sisventas,beforeRetry);
  await p.locator('#exceptions').click();
  await p.locator('.ot-ex-return').first().fill('1');
  const reconciled=await measure('Guardar rendición','rendición guardada');
  assert.equal(ot().materiales[0].devueltaPendiente,1);
  const returned=await measure('Recibir devolución','devolución recibida','return');
  assert.deepEqual([ot().materiales[0].instalada,ot().materiales[0].devuelta,stock().general,stock().consumido],[1,1,5,1]);
  await rejectCancellation('qa-cancel-after-return');
  const final=structuredClone(f.state.sisventas);
  await p.locator('#receive').click();
  await p.waitForFunction(()=>document.querySelector('#messages').textContent.includes('No hay devoluciones pendientes'));
  assert.deepEqual(f.state.sisventas,final);
  assert.deepEqual(ot().remitosEntrega,receipts);
  console.log(JSON.stringify({lost,reconciled,returned,graph:f.get('sv_sale_delete_relations/v1/coverage')?.revision}));
  assert.deepEqual(f.errors,[]);
  assert.deepEqual(f.failures,[]);
  assert.deepEqual(f.blocked,[]);
  console.log(JSON.stringify({received,delivered,installed,receiptCount:1,deliveredUnits:2,installedUnits:2,remainingPurchase:1}));
 }catch(error){console.log(await p.locator('#messages').textContent(),f.errors,f.failures,f.requests.slice(-12));throw error;}
 finally{await f.close();}
});
