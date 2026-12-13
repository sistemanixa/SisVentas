'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const Index=require('../js/core/permission-index'),Office=require('../cotizador/office-stock'),Read=require('../js/core/v4/office-stock-read-model'),Projection=require('../cotizador/operational-read-model');
const {normalizeWithEditor}=require('../scripts/lib/v4-role-editor-fixture.cjs');
const sourceRoot=path.resolve(__dirname,'..'),actor={uid:'u',claims:{uid:'u'}};
async function fixture(role,office){
 const original=Index.build({[role]:{bloqueados:Index.modules.filter(m=>m!=='productos'),permitidos:['productos'],acciones:{}}}),before=structuredClone(original);
 const checkboxes=[...Index.modules,'stockoficina'].map(mod=>({dataset:{rol:role,mod},checked:mod==='productos'||mod==='stockoficina'&&office}));
 const proposal=await normalizeWithEditor(sourceRoot,original,checkboxes);assert.deepEqual(original,before);
 assert.deepEqual(Object.entries(proposal[role].indiceModulos).filter(([,v])=>v===true).map(([k])=>k).sort(),office?['productos','stockoficina']:['productos']);
 const raw={general:0,enCompra:2,stockFlowRevision:3,_svReadRevision:9,_svReadOperation:'existing'},reads=[],data={
  sv_operational_read_config:{schema:1,ready:true},'sv_labor_config/officeStockVersion':1,'sv_chat_roles/u':{rol:role,activo:true},['sv_permisos/'+role]:proposal[role],
  'sisventas/productos/p':{codigo:'P',nombre:'Ficticio',unidad:'Unidad',stock:99999},'sisventas/inventario_operativo/p':raw,
  'sisventas/compras_resumen/inventario_operativo/p':Projection.summary('inventario_operativo',raw)};
 data['sisventas/compras_resumen/inventario_operativo']={p:structuredClone(data['sisventas/compras_resumen/inventario_operativo/p'])};
 const service=Office.create({enabled:true,store:{read:async p=>{reads.push(p);return structuredClone(data[p]??null);}},queryPage:async()=>assert.fail('No root/catalog query needed for explicit detail')});
 return {service,data,reads,original,proposal,role};
}
for(const role of ['admin','administrativo'])test('V4-12 '+role+' Productos sin Oficina niega antes de datos; editor real habilita lectura de original sin mutar Roles',async()=>{
 const denied=await fixture(role,false),before=structuredClone(denied.data);
 await assert.rejects(denied.service.detail(actor,{productKey:'p'}),e=>e.statusCode===403);await assert.rejects(denied.service.list(actor,{compact:true}),e=>e.statusCode===403);
 assert.ok(denied.reads.every(p=>!p.startsWith('sisventas/')));assert.deepEqual(denied.data,before);
 const allowed=await fixture(role,true),snapshot=structuredClone(allowed.data),value=await allowed.service.detail(actor,{productKey:'p'});
 assert.equal(value.inventoryState,'ready');assert.equal(value.available,0);assert.equal(value.inventory.general,0);assert.equal(value.inventory.enCompra,2);assert.equal(value.inventory.stockFlowRevision,3);assert.equal(value.inventory.revision,9);
 assert.match(value.expectedHash,/^[a-f0-9]{64}$/);assert.deepEqual(value.inventory,Read.project(allowed.data['sisventas/inventario_operativo/p']).inventory);
 assert.ok(allowed.reads.includes('sisventas/inventario_operativo/p'));assert.ok(!allowed.reads.includes('sisventas/inventario_operativo'));assert.deepEqual(allowed.data,snapshot);
 assert.equal(Object.hasOwn(allowed.original[role].indiceModulos,'stockoficina'),false);assert.equal(allowed.proposal[role].indiceModulos.stockoficina,true);
});
test('V4-12 permiso del editor no convierte falta de original o espejo viejo en saldo acreditado',async()=>{
 const f=await fixture('administrativo',true);delete f.data['sisventas/inventario_operativo/p'];
 const missing=await f.service.detail(actor,{productKey:'p'});assert.equal(missing.inventoryState,'pending');assert.equal(missing.available,null);assert.equal(missing.inventory,null);
 const oldPositive={general:7,stockFlowRevision:3,_svReadRevision:9,_svReadOperation:'old'};
 const oldSummary=Projection.summary('inventario_operativo',oldPositive);
 f.data['sisventas/compras_resumen/inventario_operativo']={p:structuredClone(oldSummary)};
 f.data['sisventas/compras_resumen/inventario_operativo/p']=structuredClone(oldSummary);
 f.data['sisventas/inventario_operativo/p']={general:8,stockFlowRevision:4,_svReadRevision:10,_svReadOperation:'new'};
 const page=await f.service.list(actor,{compact:true});assert.equal(page.rows.length,1);assert.equal(page.rows[0].inventoryState,'pending');assert.equal(page.rows[0].available,null);assert.equal(page.rows[0].reason,'summary-changed');
});
