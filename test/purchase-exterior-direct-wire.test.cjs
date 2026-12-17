'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const Wire=require('../js/core/purchase-exterior-direct-wire.v1'),Model=require('../js/core/purchase-exterior-close-plan.v1'),Operational=require('../js/core/operational-read-model'),Snapshot=require('../js/core/purchase-source-snapshot.v1');
const hash=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
async function fixture(){
 const operationId='exterior_operation_001',listKey='L',list={estado:'preparacion',origen:'venta',ventaFbKey:'S',_svReadRevision:2,_svReadOperation:'original_list',items:[{codigo:'P',productoKey:'P',linea:0,cantidadNecesaria:10,incluir:true,proveedor:'Proveedor',proveedorKey:'pv'}]},sale={id:'V-FICTICIA',listaMaterialesId:'L',_svReadRevision:3,_svReadOperation:'original_sale',items:[{cod:'P',productoKey:'P',qty:10,punit:500,sub:5000,costoUnitarioCompra:100,costoTotalCompra:1000}],subtotal:5000,total:6050,iva:1050,costoTotal:1000,margenPct:80,pagos:{old:123},comisionados:['keep']};
 const inventory={general:8,enCompra:7,stockFlowRevision:1,_svReadRevision:1,_svReadOperation:'original_stock'},simulator={version:6,complete:true,chosen:'remote',parameters:{payment:'USD',usd:1000,remoteTotalARS:0},rows:[{productKey:'P',code:'P',sourceLine:0,method:'exterior',providerKey:'pv',provider:'Proveedor',needed:10,existing:8,qty:2,agreed:0.3}],extras:[]},draft={schema:1,flow:'exterior-direct',status:'draft',revision:1,operationId:'original_draft',actorUid:'admin',updatedAt:123,sourceReadRevision:2,simulator};
 const values=new Map([['sisventas/listas_materiales/L',list],['sisventas/ventas/S',sale],['sisventas/inventario_operativo/P',inventory],['sisventas/proveedores/pv',{activo:true,nombre:'Proveedor'}],['sv_purchase_exterior_drafts/L',draft]]);
 for(const path of ['sisventas/listas_materiales/L','sisventas/ventas/S'])values.set('sv_sale_delete_relations/v1/records/'+await Snapshot.digest(path)+'/sourceHash',await Snapshot.digest(values.get(path)));
 values.set('sisventas/compras_resumen/listas_materiales/L',Operational.summary('listas_materiales',list));values.set('sisventas/compras_resumen/inventario_operativo/P',Operational.summary('inventario_operativo',inventory));
 const reads=[],queries=[],args={kind:'exterior-close',input:{kind:'exterior-close',listKey,expectedRevision:1,snapshot:simulator},operationId,inputHash:hash('input'),actor:{uid:'admin',role:'admin',permissionRevision:3,accessVersion:1},read:async path=>{reads.push(path);return structuredClone(values.get(path)??null);},query:async(...query)=>{queries.push(query);return{};}};
 return{args,values,reads,queries,sale,list,draft,inventory};
}
function set(root,path,value){const names=path.split('/');let node=root;for(const name of names.slice(0,-1))node=node[name]??={};if(value===null)delete node[names.at(-1)];else node[names.at(-1)]=structuredClone(value);}
test('wire creates one complete source/mirror/receipt/draft commit and preserves eight historical stock units',async()=>{const f=await fixture(),result=await Wire.build(f.args);const tree={sisventas:{listas_materiales:{L:structuredClone(f.list)},ventas:{S:structuredClone(f.sale)},inventario_operativo:{P:structuredClone(f.inventory)}}};for(const[path,value]of Object.entries(result.patch))set(tree,path,value);assert.equal(tree.sisventas.ventas.S.items[0].costoTotalCompra,1400);assert.equal(tree.sisventas.ventas.S.costoTotal,1400);assert.equal(tree.sisventas.ventas.S.total,6050);assert.deepEqual(tree.sisventas.ventas.S.pagos,f.sale.pagos);const physical=tree.sisventas.inventario_operativo.P,mirror=tree.sisventas.compras_resumen.inventario_operativo.P;
 assert.deepEqual([physical.general,physical.enCompra,physical.stockFlowRevision],[10,7,2]);
 assert.equal(mirror.general,physical.general);
 assert.equal(mirror.stockFlowRevision,physical.stockFlowRevision);
 for(const field of ['reservado','consumido','asignaciones','rendicionesOT']) assert.equal(Object.hasOwn(physical,field),false,field);assert.equal(tree.sv_purchase_exterior_drafts.L.status,'committed');assert.equal(result.receipt.closingPrices[0].lotCents,60000);assert.equal(result.records.length,4);assert.equal(result.patch.sv_purchase_commercial_active,f.args.operationId);assert.equal(result.patch['sv_commercial_pages_config/ready'],false);assert.equal(Object.keys(result.patch).some(path=>/sv_purchase_(requests|approvals)/.test(path)),false);assert.deepEqual(f.queries,[['sisventas/ordenes','listaMaterialesId','L']]);assert.equal(f.reads.some(path=>['sisventas','sisventas/ventas','sisventas/inventario_operativo'].includes(path)),false);});
test('every patch source leaf has one coherent old/new target and all creations are flattened',async()=>{const f=await fixture(),result=await Wire.build(f.args);for(const record of result.records){assert.equal(record.slot,result.records.indexOf(record));assert.equal(record.lastTargetSlot,record.targets.length-1);for(const target of record.targets){const prefix=target.summary?'sisventas/compras_resumen/'+record.domain+'/'+record.key:record.path;assert.equal(result.patch[prefix+'/'+target.path],target.present?target.value:null);assert.equal(target.value===null||typeof target.value!=='object',true);if(record.beforePresent===false)assert.equal(target.oldPresent,false);}}const order=Model.orderKeysFor({operationId:f.args.operationId,listKey:'L',list:f.list,draft:f.draft})[0];assert.equal(Object.hasOwn(result.patch,'sisventas/ordenes/'+order),false);});
test('stale protected hash fails before returning a patch',async()=>{const f=await fixture();const path='sv_sale_delete_relations/v1/records/'+await Snapshot.digest('sisventas/ventas/S')+'/sourceHash';f.values.set(path,'0'.repeat(64));await assert.rejects(()=>Wire.build(f.args),{code:'SV_EXTERIOR_CLOSE_REVIEW'});});
test('stale summary and previous linked order each block the complete operation',async()=>{const f=await fixture();f.values.set('sisventas/compras_resumen/inventario_operativo/P',{general:999});await assert.rejects(()=>Wire.build(f.args),{code:'SV_EXTERIOR_CLOSE_REVIEW'});const other=await fixture();other.args.query=async()=>({old:{listaMaterialesId:'L'}});await assert.rejects(()=>Wire.build(other.args),{code:'SV_EXTERIOR_CLOSE_REVIEW'});});
test('draft pins its original list revision and other drafts cannot be substituted',async()=>{const f=await fixture();f.values.get('sisventas/listas_materiales/L')._svReadRevision++;await assert.rejects(()=>Wire.build(f.args),{code:'SV_EXTERIOR_CLOSE_REVIEW'});});
test('compact direct notification reaches only the existing changes contract and rejects matrix payloads or malformed headers',async()=>{const f=await fixture(),result=await Wire.build(f.args),Contract=require('../cotizador/purchase-commercial-event-contract');const intent={...result.intent,at:Date.now()};assert.equal(Contract.validateIntent(intent,f.args.operationId),intent);assert.equal(Object.hasOwn(intent,'records'),false);assert(result.receipt.records.length>0);for(const mutate of [v=>{v.records=result.receipt.records;},v=>{v.kind='commercial-commit';},v=>{v.draft.afterRevision++;},v=>{v.accessVersion=-1;}]){const bad=structuredClone(intent);mutate(bad);assert.throws(()=>Contract.validateIntent(bad,f.args.operationId));}});
test('postcommit inverse authenticates all real model records including the new received order',async()=>{const f=await fixture(),result=await Wire.build(f.args),Before=require('../cotizador/purchase-exterior-close-before'),Graph=require('../cotizador/sale-delete-target-index'),F=require('../cotizador/sale-financial-dependencies-model');for(const record of result.records){const original=result.planned.records.find(r=>r.path===record.path);const current={...structuredClone(original.after),_svReadRevision:record.afterRevision,_svReadOperation:f.args.operationId,_svPurchaseOperation:f.args.operationId};const graph=record.domain==='inventario_operativo'?null:Graph.image(record.path,original.before);const reconstructed=Before.reconstruct({operationId:f.args.operationId,record,current,graph});assert.deepEqual(F.normalizeRtdb(reconstructed),F.normalizeRtdb(original.before),record.path);}});

test('Finalizar vincula la revisión de lista presentada además de la del borrador',async()=>{
 const f=await fixture();
 f.args.input.expectedSourceRevision=f.list._svReadRevision;
 assert.ok((await Wire.build(f.args)).patch);
 for(const revision of [1,3,null,'2',-1,2.5]){
  const next=await fixture();
  next.args.input.expectedSourceRevision=revision;
  await assert.rejects(Wire.build(next.args),/lista o su borrador/);
  assert.equal(next.queries.length,0);
  assert.equal(next.reads.length,2);
 }
});
for(const [qty,total] of [[1,1200],[4,1400]])test('wire certifica ingreso libre de '+qty+' y sólo costo vendido',async()=>{
 const f=await fixture();
 f.args.input.snapshot.rows[0].qty=qty;
 const result=await Wire.build(f.args);
 const tree={sisventas:{listas_materiales:{L:structuredClone(f.list)},ventas:{S:structuredClone(f.sale)},inventario_operativo:{P:structuredClone(f.inventory)}}};
 for(const [path,value] of Object.entries(result.patch))set(tree,path,value);
 const db=tree.sisventas,stock=db.inventario_operativo.P;
 assert.deepEqual([stock.general,stock.stockFlowRevision,db.compras_resumen.inventario_operativo.P.general],[8+qty,2,8+qty]);
 assert.equal(db.ventas.S.costoTotal,total);
 assert.deepEqual(db.ventas.S.pagos,f.sale.pagos);
});

for(const value of [undefined,false,0,'',[]])test('Finalizar no acepta consulta ilegible '+JSON.stringify(value),async()=>{
 const f=await fixture();f.args.query=async()=>value;
 await assert.rejects(Wire.build(f.args),/verificar.*órdenes/);
});
