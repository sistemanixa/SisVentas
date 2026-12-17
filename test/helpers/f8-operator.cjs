'use strict';
// Only for the opt-in loopback operator test. Issuer, planner and projector are real.
// Negative assertions below reproduce a known restriction, not Rules admission.
const a=require('node:assert/strict');
const {create}=require('./purchase-receipt-interleave.cjs');

function seed(b){
 const provider={nombre:'Proveedor ficticio',activo:true,pais:'Argentina'};
 b.state.sisventas.proveedores={fixture:provider};
 Object.assign(b.state.sisventas.productos.p0,{activo:true,proveedores:[{
  proveedorKey:'fixture',nombre:provider.nombre,precio:20,disponibilidad:'disponible'
 }]});
}
function needsCoordinator(read){
 const point=p=>{const value=read(p);a.notEqual(value,undefined,p);return value;};
 return point('sv_client_history_config/ready')===true||
  point('sv_client_history_config/writerMode')==='coordinated-v1'||
  point('sv_client_history/v1/state')!==null||point('sv_sale_financial_dependencies/v1')!==null;
}
async function connect(b,page,t){
 const f=await create({operatorBackend:b,stockMode:'clean-v1'});
 const watchers=new Map(),denied=[],failures=[],kinds=[];
 t.after(async()=>{for(const stop of watchers.values())stop();await f.close();});
 await f.project();
 const info=()=>{const {requests,...rest}=f.beforeBarrier();return {kinds,denied,failures,...rest,projection:f.errors.map(e=>e.message)};};
 await page.exposeFunction('f8Read',p=>{
  a.match(p,/^(?:sv_purchase_protocol\/config|sv_purchase_requests\/[-\w]+|sisventas\/(?:ventas|ordenes|listas_materiales)\/[-\w]+)$/);
  return f.get(p);
 });
 await page.exposeFunction('f8Watch',(id,p)=>{
  a.match(p,/^(?:sv_purchase_commercial_active|sv_purchase_(?:approvals|receipts|pending)\/[-\w]+|sisventas\/compras_resumen\/(?:ordenes|inventario_operativo|listas_materiales))$/);
  // The RAM fixture broadcasts after every patch. RTDB observers of unchanged
  // nodes do not receive those unrelated writes. Preserve order per listener.
  let previous,delivery=Promise.resolve();
  const stop=f.sdk.onValue({path:p},snap=>{
   const value=snap.val(),next=JSON.stringify(value);
   if(next===previous)return;
   previous=next;
   delivery=delivery.then(()=>page.evaluate(({id,value})=>window.f8Callbacks?.[id]?.({val:()=>value}),{id,value})).catch(e=>{
    if(!page.isClosed()&&watchers.has(id)&&!e.message.includes('Execution context was destroyed'))failures.push(e.message);
   });
  });
  watchers.set(id,stop);
 });
 await page.exposeFunction('f8Stop',id=>{watchers.get(id)?.();watchers.delete(id);});
 await page.exposeFunction('f8Update',async patch=>{
  try{
   const request=Object.entries(patch).find(([p])=>p.startsWith('sv_purchase_requests/'))?.[1];
   if(request){
    a.equal(request.actorUid,'u');
    a.ok(['prepare-sale','save-materials','confirm','receipt','resolve'].includes(request.kind));
    kinds.push(request.kind);
   }
   else{
    const approval=f.get('sv_purchase_approvals/'+f.operationId);
    if(approval.purpose==='purchase-receipt'&&Object.values(approval.records).some(r=>r.path.startsWith('sisventas/ventas/'))&&needsCoordinator(f.get)){
     denied.push(f.operationId);return 'PERMISSION_DENIED';
    }
   }
   await f.sdk.update({path:''},patch);return null;
  }catch(e){failures.push(e.message);return e.code||'F8_LAB_ERROR';}
 });
 async function install(){
  for(const stop of watchers.values())stop();
  watchers.clear();
  const installed=await page.evaluate(async()=>{
   window.f8Callbacks=Object.create(null);
   const sdk={ref:fbRef,get:async ref=>{const value=await f8Read(ref.path);return {val:()=>value};},
    async update(ref,patch){if(ref.path!=='')throw Error('Expected root');const code=await f8Update(patch);if(code)throw Object.assign(Error(code),{code});},
    onValue(ref,cb){const id=crypto.randomUUID();f8Callbacks[id]=cb;void f8Watch(id,ref.path);return()=>{delete f8Callbacks[id];void f8Stop(id);};}};
   fbAuth.currentUser.getIdTokenResult=async()=>({claims:{}});
   SVPurchaseCommercial.install(sdk);
   const base=window.fbOnValue;
   window.fbOnValue=(ref,cb,...rest)=>ref.path.startsWith('sisventas/compras_resumen/')?sdk.onValue(ref,cb):base(ref,cb,...rest);
   await SVSessionAssets.load('compras');
   SisVentasCompras.retry();
   const boot=SVReceiptBootstrapV4.bind(window);
   return {ok:await boot.enableLocalApproved(),reason:boot.state()};
  });
  a.equal(installed.ok,true,installed.reason);
  await page.waitForFunction(()=>window.ordenesData&&document.querySelector('#screen-app.visible'));
 }
 return {install,info,f,denied,kinds};
}
const secondAddress='CALLE FICTICIA 28';
function verifySite(b,key){
 const link=b.get('sisventas/clientes_unificados_indice/'+key);
 a.ok(link?.clienteKey&&link.sedeKey);
 const tree=b.get('sisventas/clientes_unificados/'+link.clienteKey);
 a.equal(tree.sedes[link.sedeKey].legacyFbKey,key);
 a.equal(tree.sedes[link.sedeKey].direccion,secondAddress);
 a.equal(tree.sedes[link.sedeKey].activo,true);
 a.equal(tree.cantidadSedes,2);
 a.deepEqual(tree.legacyFbKeys,[tree.principalLegacyFbKey,key]);
 a.notEqual(tree.principalLegacyFbKey,key);
 return link;
}
function checkClientCommit(b,key,group){
 const paths=['sisventas/clientes/'+key,'sisventas/clientes_unificados_indice/'+key,'sisventas/clientes_unificados/'+group];
 const commands=b.commands.filter(c=>c.value?.[paths[0]]);
 a.equal(commands.length,1);
 const [command]=commands;
 a.equal(command.kind,'atomic');
 a.deepEqual(Object.keys(command.expectedHashes).sort(),paths.slice().sort());
 a.ok(command.value[paths[1]]);
 a.ok(command.value[paths[2]+'/sedes/'+command.value[paths[1]].sedeKey]);
 const commits=b.commits.filter(x=>x[paths[0]]);
 a.equal(commits.length,1);
 a.ok(commits[0]['sv_labor_receipts/'+command.id]?.result.committed);
}
async function client({navigate,button,page,press,b}){
 await navigate('Clientes','clientes');
 await press(button(page.locator('#page-clientes'),'Nuevo cliente'));
 const m=page.locator('#modal-nuevo');
 await m.locator('#nc-nm').fill('F8LOCAL');
 await m.locator('#nc-ap').fill('PRUEBA');
 await m.locator('#nc-tel').fill('1123456789');
 await m.locator('#nc-dir').fill('AVENIDA FICTICIA 17');
 await press(m.locator('[onclick="guardarNuevoGenerico()"]'));
 await m.waitFor({state:'hidden'});
 const keys=Object.keys(b.get('sisventas/clientes')).filter(k=>k!=='c');
 a.equal(keys.length,1);const key=keys[0];
 const row=b.get('sisventas/clientes/'+key);a.equal(row.nombre,'F8LOCAL PRUEBA');a.equal(row.apellidos,'PRUEBA');a.equal(row.telefono,'1123456789');a.equal(row.dir,'AVENIDA FICTICIA 17');
 const ref=b.get('sisventas/clientes_unificados_indice/'+key);
 a.ok(ref?.clienteKey&&ref.sedeKey);
 const address=b.get('sisventas/clientes_unificados/'+ref.clienteKey+'/sedes/'+ref.sedeKey);
 a.equal(address.legacyFbKey,key);a.equal(address.direccion,row.dir);a.equal(address.activo,true);
 checkClientCommit(b,key,ref.clienteKey);
 await page.waitForFunction(k=>clientesUnificadosIndice[k]&&clientesUnificadosData[clientesUnificadosIndice[k].clienteKey],key);
 await press(page.locator('#page-clientes [title="Agregar domicilio"][data-ckey="'+key+'"]:visible'));
 await m.waitFor();
 await page.waitForFunction(()=>document.getElementById('nc-nm')?.readOnly);
 a.equal(await m.locator('#nc-nm').inputValue(),'F8LOCAL');
 a.equal(await m.locator('#nc-ap').inputValue(),'PRUEBA');
 await m.locator('#nc-tel').fill('1123456790');
 await m.locator('#nc-sede').fill('SUCURSAL');
 await m.locator('#nc-dir').fill(secondAddress);
 await press(m.locator('[onclick="guardarNuevoGenerico()"]'));
 await m.waitFor({state:'hidden'});
 const ids=Object.keys(b.get('sisventas/clientes')).filter(k=>k!=='c'&&k!==key);
 a.equal(ids.length,1);
 const [id]=ids;
 const second=verifySite(b,id);
 checkClientCommit(b,id,second.clienteKey);
 a.equal(second.clienteKey,ref.clienteKey);
 a.notEqual(second.sedeKey,ref.sedeKey);
 a.deepEqual(b.get('sisventas/clientes/'+key),row);
 a.deepEqual(b.get('sisventas/clientes_unificados/'+ref.clienteKey+'/sedes/'+ref.sedeKey),address);
 a.deepEqual(b.get('sisventas/clientes_unificados_indice/'+key),ref);
 await page.waitForFunction(k=>clientesData.some(c=>c.fbKey===k)&&clientesUnificadosIndice[k],id);
 return id;
}
async function purchase({operator,press,button,page,sale,navigate,shot,sp,saleKey,b,phase,t}){
 const {f,kinds,denied}=operator;
 const payment=b.get('sisventas/pagos');
 const original=f.get(sp+'/items/0');
 await operator.install();
 await press(button(sale,'Preparar compra'));
 const m=page.locator('#oc-material-list-modal');
 const generate=m.locator('[onclick="ocGenerarOrdenesDesdeLista()"]');
 await generate.waitFor();await shot('prepared');
 a.deepEqual(kinds,['prepare-sale']);
 a.equal(f.get(sp+'/listaMaterialesId'),'venta_'+saleKey);
 const item=f.get('sisventas/listas_materiales/venta_'+saleKey+'/items/0');
 a.deepEqual(item.origenVentaItem,original);
 a.equal(item.proveedores.find(p=>p.proveedorKey===item.proveedorKey)?.exterior,false);
 phase('generar órdenes');
 await press(generate);await press(button(page,'Confirmar'));
 await page.waitForFunction(()=>__moduleAudit.notes.some(m=>m.includes('Compra confirmada')));
 a.deepEqual(kinds,['prepare-sale','save-materials','confirm']);
 const keys=Object.keys(f.get('sisventas/ordenes'));a.equal(keys.length,1);
 const op='sisventas/ordenes/'+keys[0],order=f.get(op),ip='sisventas/inventario_operativo/p0';
 a.equal(order.ventaFbKey,saleKey);a.equal(order.items[0].cantidadOrdenada,2);
 const checkStock=(qty,rev)=>{
  for(const p of [ip,'sisventas/compras_resumen/inventario_operativo/p0']){
   const stock=f.get(p);
   a.equal(stock.general,qty,p);a.equal(stock.enCompra,2-qty,p);a.equal(stock.stockFlowRevision,rev,p);
   for(const field of ['reservado','consumido','asignaciones','rendicionesOT'])a.equal(Object.hasOwn(stock,field),false,p+'/'+field);
  }
 };
 checkStock(0,0);await shot('ordered');
 await button(m,'Ver órdenes generadas').waitFor();
 const close=page.viewportSize().width<600?button(m,'Ver órdenes generadas'):m.locator('.modal-head .sv-modal-close-btn');
 await press(close);await m.waitFor({state:'hidden'});
 const open=async()=>{
  await navigate('Órdenes de compra','ordenes');
  await press(page.locator('#page-ordenes tr[onclick]:visible').filter({hasText:order.numero}).first());
  await page.locator('#oc-order-modal').waitFor();
 };
 phase('recepción vinculada');
 await open();
 const modal=page.locator('#oc-order-modal'),qty=modal.locator('.oc-receive-now');
 await modal.locator('.oc-item-provider').selectOption('fixture');
 await modal.locator('.oc-real-cost').fill('22');await qty.fill('2');
 const before=f.get('sisventas'),coordinated=needsCoordinator(f.get);
 await press(button(modal,'Registrar recepción'));
 if(coordinated){
  const verify=button(modal,'Verificar guardado');
  await verify.waitFor();a.equal(denied.length,1);
  a.match(await page.locator('#notif').innerText(),/Usá Verificar guardado/);
  a.deepEqual(f.get('sisventas'),before);
  await shot('verify');await press(verify);
  await page.waitForFunction(()=>__moduleAudit.notes.some(m=>m.includes('No se realizó el guardado')));
  await qty.waitFor();a.equal(await qty.inputValue(),'2');a.equal(await modal.locator('.oc-real-cost').inputValue(),'22');
  a.equal(await page.evaluate(()=>SVPurchaseCommercial.hasPending()),false);
  a.deepEqual(kinds,['prepare-sale','save-materials','confirm','receipt','resolve']);
  a.deepEqual(f.get('sisventas'),before);a.equal(f.get('sv_purchase_requests/'+f.operationId+'/input/targetOperationId'),denied[0]);
  a.equal(f.get('sv_purchase_receipts/'+denied[0]+'/committed'),false);
 }else{
  await modal.waitFor({state:'hidden'});a.deepEqual(denied,[]);
  a.deepEqual(kinds,['prepare-sale','save-materials','confirm','receipt']);
  a.equal(f.get(sp+'/costoTotal'),44);a.equal(f.get(op+'/recepciones').length,1);
  a.equal(f.get(op+'/totalRealRecibido'),44);a.equal(f.get(sp+'/total'),242);
  a.equal(f.get('sv_purchase_pending/'+f.operationId),null);
 }
 const received=coordinated?0:2;
 checkStock(received,coordinated?0:1);
 phase('relectura orden y saldo');
 await page.reload();await page.locator('#ventas-tbody tr').nth(1).waitFor();
 await operator.install();await open();await shot('reopen');
 const cells=modal.locator('tr[data-order-index="0"] td');
 a.deepEqual((await cells.allTextContents()).slice(1,4),['2',String(received),String(2-received)]);
 const detail=await modal.innerText();
 a.match(detail,/Importe de la orden:\s*\$\s*40(?:[,.]00)?(?![\d,.])/);
 if(!coordinated)a.match(detail,/Total recibido a costo real:\s*\$\s*44(?:[,.]00)?(?![\d,.])/);
 else a.doesNotMatch(detail,/Total recibido a costo real:\s*\$\s*44/);
 a.equal(f.get(op).items[0].cantidadRecibida,received);
 checkStock(received,coordinated?0:1);
 a.equal(await page.evaluate(()=>SVPurchaseCommercial.hasPending()),false);
 a.equal(f.get(op+'/estado'),coordinated?order.estado:'recibida');
 for(const field of ['imagenUrl','punit','qty','garantiaLinea','garantiaConfig'])a.deepEqual(f.get(sp+'/items/0/'+field),original[field],field);
 a.equal(f.get(sp).totalPagado,242);a.equal(f.get(sp).estadoPago,'pago_total');a.deepEqual(b.get('sisventas/pagos'),payment);
 a.equal(kinds.filter(k=>k==='receipt').length,1);a.deepEqual(f.errors,[]);a.deepEqual(operator.info().failures,[]);
 a.equal(f.get('sv_commercial_pages_config/ready'),true);a.equal(f.get('sv_client_accounts_config/ready'),true);
 a.equal(f.get('sv_purchase_commercial_active'),null);
 t.diagnostic(JSON.stringify({coordinated,received,available:f.get(ip).general,ordered:f.get(ip).enCompra,kinds}));
}
module.exports={seed,client,connect,purchase,needsCoordinator,secondAddress,verifySite,checkClientCommit};
