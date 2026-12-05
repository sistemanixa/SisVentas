'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),Flow=require('./helpers/purchase-planned-flow.cjs'),F=require('../cotizador/sale-financial-dependencies-model'),Business=require('../cotizador/purchase-business-planner');
// Migration ledger: legacy per-record REST journals are replaced by an atomic source
// commit plus technical pending/projection receipt. Failures before commit move nothing.
// ACK failures replay one operation; projection never restores a stale sale snapshot.
async function fixture({joint=false,stock=false,noProvider=false}={}){
 const sim=()=>({version:6,parameters:{usd:1000},rows:[],extras:[{code:'X',qty:2}]});
 const sale=(id,list)=>({id,listaMaterialesId:list,responsableUid:'fixture_admin',subtotal:500,total:500,items:[{cod:'P',productoKey:'P',qty:2,punit:250,sub:500,costoVersion:1,origenCompra:'Exterior',costoUnitarioCompra:40,costoTotalCompra:80,costoUnitarioAntesPreparacion:100}],pagos:{keep:25},comisionesGeneradas:{keep:75},audit:{old:{accion:'Anterior'}}});
 const child=saleKey=>({origen:'venta',estado:'preparacion',ventaFbKey:saleKey,items:[{codigo:'P',productoKey:'P',linea:0,cantidadNecesaria:2,usarExistente:0}],simuladorParaguay:sim()});
 const input={listas_materiales:{A:child('S')},ventas:{S:sale('V1','A')},productos:{P:{codigo:'P',nombre:'Material ficticio',proveedores:noProvider?[]:[{proveedorKey:'L',nombre:'Local',precio:80,disponibilidad:'disponible'}]}},proveedores:{L:{nombre:'Local',pais:'Argentina',activo:true}},inventario_operativo:{P:{general:5,reservado:0,enCompra:0}}};
 let listKey='A';
 if(joint){listKey='J';input.ventas.S2=sale('V2','B');input.listas_materiales.B=child('S2');input.listas_materiales.A.compraConjuntaId='J';input.listas_materiales.B.compraConjuntaId='J';input.listas_materiales.J={origen:'conjunta',estado:'preparacion',sources:[{listId:'A',ventaFbKey:'S'},{listId:'B',ventaFbKey:'S2'}],simuladorParaguay:sim()};}
 if(stock){input.listas_materiales={A:{origen:'stock_paraguay',estado:'preparacion',simuladorParaguay:sim()}};delete input.ventas;}
 const flow=await Flow(input),operationId='cancel_atomic_fixture',body={listKey,expectedHash:F.sourceDigest(flow.get('sisventas/listas_materiales/'+listKey))};
 return{flow,listKey,body,operationId,run:options=>flow.commit('cancel-preparation',body,{operationId,...options})};
}
const review=error=>error.statusCode===409&&/^SV_PURCHASE_/.test(error.code||'');
test('eliminar devuelve costos y proveedor local, conserva comisiones e historial',async()=>{
 const f=await fixture(),before=f.flow.get('sisventas');await f.run();const sale=f.flow.get('sisventas/ventas/S'),list=f.flow.get('sisventas/listas_materiales/A');
 assert.equal(sale.costoTotal,160);assert.equal(sale.items[0].proveedorCompra,'Local');assert.equal(sale.items[0].origenCompra,'Local');assert.equal(sale.items[0].costoUnitarioAntesPreparacion,100);for(const field of ['subtotal','total','pagos','comisionesGeneradas','responsableUid'])assert.deepEqual(sale[field],before.ventas.S[field]);for(const field of ['punit','sub','qty'])assert.deepEqual(sale.items[0][field],before.ventas.S.items[0][field]);
 assert.equal(list.estado,'cancelada');assert.equal(list.simuladorParaguay,undefined);assert.deepEqual(list.preparacionExteriorEliminada.simulador,before.listas_materiales.A.simuladorParaguay);assert.deepEqual(sale.audit.old,before.ventas.S.audit.old);assert.equal(Object.keys(sale.audit).length,2);assert.deepEqual(f.flow.get('sisventas/inventario_operativo'),before.inventario_operativo);
});
test('sin proveedor local u órdenes existentes no se confirma la cancelación',async()=>{
 const f=await fixture({noProvider:true}),before=f.flow.get('sisventas');await assert.rejects(f.run,review);assert.deepEqual(f.flow.get('sisventas'),before);assert.equal(f.flow.commits.length,0);
 const g=await fixture();g.flow.state.sisventas.ordenes={O:{listaMaterialesId:'A'}};const withOrder=g.flow.get('sisventas');await assert.rejects(g.run,review);assert.deepEqual(g.flow.get('sisventas'),withOrder);assert.equal(g.flow.commits.length,0);
});
test('conjunta cancela hijos y devuelve todas las ventas; stock conserva extras en historial',async()=>{
 const f=await fixture({joint:true}),before=f.flow.get('sisventas');await f.run();for(const key of ['A','B']){const child=f.flow.get('sisventas/listas_materiales/'+key);assert.equal(child.compraConjuntaId,undefined);assert.equal(child.estado,'cancelada');}for(const key of ['S','S2']){const sale=f.flow.get('sisventas/ventas/'+key);assert.equal(sale.costoTotal,160);assert.deepEqual(sale.pagos,before.ventas[key].pagos);assert.deepEqual(sale.comisionesGeneradas,before.ventas[key].comisionesGeneradas);}assert.deepEqual(f.flow.get('sisventas/listas_materiales/J/preparacionExteriorEliminada/simulador'),before.listas_materiales.J.simuladorParaguay);assert.deepEqual(f.flow.get('sisventas/inventario_operativo'),before.inventario_operativo);
});
test('stock general sólo escribe su lista y resumen, conserva extras e historial',async t=>{
 const f=await fixture({stock:true}),before=f.flow.get('sisventas'),reads=[];
 await Business.plan({request:{schema:1,operationId:f.operationId,kind:'cancel-preparation',input:f.body},actor:'fixture_admin',stamp:100,read:async path=>{reads.push(path);return f.flow.read(path);},query:f.flow.query});
 const business=reads.filter(p=>p.startsWith('sisventas/')&&!p.startsWith('sisventas/config/'));assert.deepEqual(business,['sisventas/listas_materiales/A']);t.diagnostic(JSON.stringify({businessReads:business.length,configurationAndProtocolReads:reads.length-business.length}));
 await f.run();const targets=Object.keys(f.flow.commits[0]).filter(p=>p.startsWith('sisventas/')&&!p.startsWith('sisventas/compras_resumen/'));assert(targets.every(p=>p.startsWith('sisventas/listas_materiales/A/')));assert.equal(f.flow.get('sisventas/listas_materiales/A/estado'),'cancelada');assert.deepEqual(f.flow.get('sisventas/listas_materiales/A/preparacionExteriorEliminada/simulador'),before.listas_materiales.A.simuladorParaguay);assert.deepEqual(f.flow.get('sisventas/inventario_operativo'),before.inventario_operativo);assert.deepEqual(f.flow.get('sisventas/productos'),before.productos);
});
test('corte después del commit se retoma sin duplicar auditoría',async()=>{
 const f=await fixture();await assert.rejects(()=>f.run({loseAckBeforeProjection:true}),/acknowledgement lost/);assert.equal(f.flow.get('sisventas/ventas/S/items/0/origenCompra'),'Local');assert.equal(f.flow.get('sv_purchase_pending/'+f.operationId),true);const committed=f.flow.get('sisventas');await f.run();assert.deepEqual(f.flow.get('sisventas'),committed);assert.equal(f.flow.get('sv_purchase_pending/'+f.operationId),null);assert.equal(Object.keys(f.flow.get('sisventas/ventas/S/audit')).length,2);assert.equal(f.flow.commits.length,1);
});
test('sin proveedor local no escribe ni deja operación pendiente',async()=>{
 const f=await fixture({noProvider:true}),before=f.flow.get('sisventas');await assert.rejects(f.run,review);assert.deepEqual(f.flow.get('sisventas'),before);assert.equal(f.flow.get('sv_purchase_pending'),null);assert.equal(f.flow.commits.length,0);assert.equal(f.flow.get('sisventas/ventas/S/items/0/origenCompra'),'Exterior');
});
test('conjunta se retoma luego de corte sin duplicar venta ni perder cambios ajenos',async()=>{
 const f=await fixture({joint:true});await assert.rejects(()=>f.run({loseAckBeforeProjection:true}),/acknowledgement lost/);await f.run();f.flow.state.sisventas.ventas.S.observaciones='Pago revisado';const changed=f.flow.get('sisventas');await f.run();assert.deepEqual(f.flow.get('sisventas'),changed);assert.equal(Object.keys(f.flow.get('sisventas/ventas/S/audit')).length,2);for(const id of ['A','B','J'])assert.equal(f.flow.get('sisventas/listas_materiales/'+id+'/estado'),'cancelada');assert.equal(f.flow.commits.length,1);
});
test('conflicto real en venta no se sobrescribe y no inicia una cancelación parcial',async()=>{
 const f=await fixture();await assert.rejects(()=>f.run({failBefore:true}),/precommit failure/);f.flow.state.sisventas.ventas.S.items[0].qty=3;const changed=f.flow.get('sisventas');await assert.rejects(f.run,review);assert.deepEqual(f.flow.get('sisventas'),changed);assert.equal(f.flow.get('sisventas/ventas/S/items/0/qty'),3);assert.notEqual(f.flow.get('sisventas/listas_materiales/A/estado'),'cancelada');assert.equal(f.flow.get('sv_purchase_pending'),null);assert.equal(f.flow.commits.length,0);
});
test('proyección de cancelación no pisa una venta modificada después del commit',async()=>{
 const f=await fixture();await assert.rejects(()=>f.run({loseAckBeforeProjection:true}),/acknowledgement lost/);f.flow.state.sisventas.ventas.S.observaciones='Cambio ajeno';const changed=f.flow.get('sisventas');await assert.rejects(f.run,{code:'SV_PURCHASE_COMMERCIAL_PROJECTION'});assert.deepEqual(f.flow.get('sisventas'),changed);assert.equal(f.flow.get('sv_purchase_pending/'+f.operationId),true);assert.equal(f.flow.commits.length,1);
});
