'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{fixture}=require('./helpers/ot-material-state-fixture.cjs');
test('two units: absent inventory, manual delivery, installation and conformity close one coherent circuit',async()=>{
 const f=await fixture({singleOT:true}),path='sisventas/ordenes_trabajo/ot',ot=f.get(path);ot.estado='en_progreso';ot.materiales[0].vendida=2;ot.checks={preparacion:Array(5).fill(true),instalacion:Array(3).fill(true),verificacion:Array(6).fill(true)};ot.firmada=true;ot.firmaClienteUrl='https://fiction.invalid/signature';f.setOT(ot);f.state.sisventas.inventario_operativo.p=null;const before=structuredClone(f.state.sisventas);
 const delivery=f.body();await f.api.execute(f.identity,delivery);assert.equal(f.get(path).materiales[0].entregada,2);assert.equal(f.get(path).materiales[0].instalada,0);assert.equal(f.get('sisventas/inventario_operativo/p').reservado,2);
 const materials=structuredClone(f.get(path).materiales);Object.assign(materials[0],{instalada:2,custodiaClasificada:true,estadoCustodia:'instalado'});const installation=f.body('custody',{materiales:materials,custodiaIniciada:true,custodiaRendida:true});await f.api.execute(f.identity,installation);const stock=structuredClone(f.get('sisventas/inventario_operativo/p'));assert.equal(stock.consumido,2);assert.equal(stock.reservado,0);assert.equal(f.get(path).materiales[0].instalada,2);
 const close=f.body('close',{conformidadCliente:'conforme',nombreConformidad:'Persona ficticia',observacionesCierre:''});await f.api.execute(f.identity,close);assert.equal(f.get(path).estado,'completada');assert.equal(f.get(path).conformidadCliente,'conforme');assert.equal(f.get(path).firmaClienteUrl,ot.firmaClienteUrl);assert.deepEqual(f.get('sisventas/inventario_operativo/p'),stock);assert.equal(f.get('sisventas/ventas/s').estadoInst,'instalado');for(const domain of ['pagos','comisiones'])assert.deepEqual(f.state.sisventas[domain],before[domain]);assert.equal(f.commits.length,3);
 for(const command of [delivery,installation,close])await f.api.execute(f.identity,command);assert.equal(f.commits.length,3);assert.deepEqual(f.get('sisventas/inventario_operativo/p'),stock);
});
test('conformity cannot skip physical delivery, installation accounting or checklist',async()=>{
 for(const missing of ['delivery','rendition','checklist']){const f=await fixture(),ot=f.get('sisventas/ordenes_trabajo/ot');ot.checks={preparacion:Array(5).fill(true),instalacion:Array(3).fill(true),verificacion:Array(6).fill(true)};if(missing==='delivery')ot.custodiaIniciada=false;if(missing==='rendition')ot.custodiaRendida=false;if(missing==='checklist')ot.checks.verificacion[0]=false;f.setOT(ot);const before=structuredClone(f.state.sisventas);await assert.rejects(f.api.execute(f.identity,f.body('close',{conformidadCliente:'conforme'})));assert.equal(f.commits.length,0);assert.deepEqual(f.state.sisventas,before);}
});

test('partial delivery 2 of 3, then last unit and close; retries preserve stock, receipts and sale',async()=>{
 const f=await fixture({singleOT:true}),path='sisventas/ordenes_trabajo/ot',inventoryPath='sisventas/inventario_operativo/p';
 const start=f.get(path);start.estado='en_progreso';
 start.checks={preparacion:Array(5).fill(true),instalacion:Array(3).fill(true),verificacion:Array(6).fill(true)};
 start.firmada=true;start.firmaClienteUrl='https://fiction.invalid/signature';
 f.setOT(start);
 const installed=qty=>{const materiales=structuredClone(f.get(path).materiales);Object.assign(materiales[0],{instalada:qty,custodiaClasificada:true,estadoCustodia:'instalado'});return f.body('custody',{materiales,custodiaIniciada:true,custodiaRendida:true});};
 const close=()=>f.body('close',{conformidadCliente:'conforme',nombreConformidad:'Persona ficticia',observacionesCierre:''});
 const send=async command=>{
  const previous=f.commits.length;f.loseAck();
  try{await f.api.execute(f.identity,command);}catch(error){assert.equal(f.commits.length,previous+1,error.message);}
  assert.equal(f.commits.length,previous+1);
  const after=structuredClone(f.state.sisventas);
  await f.api.execute(f.identity,command);
  assert.equal(f.commits.length,previous+1);
  assert.deepEqual(f.state.sisventas,after);
 };
 const stockBefore=structuredClone(f.get(inventoryPath));
 await send(f.body());
 assert.equal(f.get(path).materiales[0].entregada,2);
 assert.equal(Object.keys(f.get(path).remitosEntrega).length,1);
 await send(installed(2));
 assert.equal(f.get(path).materiales[0].instalada,2);
 assert.equal(f.get(inventoryPath).consumido,2);
 await assert.rejects(f.api.execute(f.identity,{...close(),id:'close-before-last-unit'}),/entrega|rendici/i);
 assert.equal(f.commits.length,2);
 assert.equal(f.get('sisventas/ventas/s').estadoInst,'en_instalacion');
 await send(f.body('delivery',{entregas:[{index:0,cantidad:1}]}));
 await send(installed(3));
 await send(close());
 const final=f.get(path),stock=f.get(inventoryPath);
 assert.equal(final.estado,'completada');
 assert.equal(final.firmaClienteUrl,start.firmaClienteUrl);
 assert.deepEqual(Object.values(final.remitosEntrega).map(receipt=>receipt.items[0].cantidad),[2,1]);
 assert.equal(stock.consumido,3);
 assert.deepEqual(stock.asignaciones.foreign,stockBefore.asignaciones.foreign);
 assert.equal(f.get('sisventas/ventas/s').estadoInst,'instalado');
 assert.equal(f.commits.length,5);
});
