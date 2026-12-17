'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),Graph=require('../cotizador/sale-delete-target-index'),Input=require('../cotizador/purchase-preparation-cancel-input');
test('cancellation rejects coverage advancing after a stale empty order query',async()=>{const f=await fixture();f.input.query=async()=>{f.data[Graph.ROOT+'/coverage'].revision++;return{};};await assert.rejects(()=>Input.plan(f.input),{code:'SV_PURCHASE_CANCEL_INPUT'});});
async function fixture(){const sale={id:'V1',listaMaterialesId:'list',items:[{cod:'P1',productoKey:'product',qty:1,punit:100,sub:100,costoVersion:1,costoUnitarioCompra:10,costoTotalCompra:10}],subtotal:100,iva:21,total:121},list={estado:'preparacion',origen:'venta',ventaFbKey:'sale',items:[{codigo:'P1',productoKey:'product',linea:0,cantidadNecesaria:1,usarExistente:0}],simuladorParaguay:{version:6,rows:[],extras:[]}},product={codigo:'P1',nombre:'Ficticio',proveedores:[{proveedorKey:'provider',nombre:'Local',precio:20}]};const graph=await Graph.prepare(Object.fromEntries(Graph.roots.map(path=>[path,path==='sisventas/ventas'?{sale}:path==='sisventas/listas_materiales'?{list}:null])),{generation:'fixture-generation'}),reads=[],queries=[],data={'sisventas/ventas/sale':sale,'sisventas/productos/product':product,'sisventas/proveedores/provider':{nombre:'Local',activo:true,pais:'Argentina'},'sisventas/config/tipoCambio':{oficial:1000},'sv_sale_delete_relations/v1/coverage':graph.patch['sv_sale_delete_relations/v1/coverage']};return{data,reads,queries,input:{listKey:'list',list,operationId:'operation1',actor:'admin',stamp:100,read:async p=>{reads.push(p);return structuredClone(data[p]??null);},query:async(p,f,v)=>{queries.push([p,f,v]);return{};}}};}
test('cancellation input reads only linked originals and registered supplier keys, then produces canonical local costs',async()=>{const f=await fixture(),result=await Input.plan(f.input);assert.equal(result.records.find(r=>r.path==='sisventas/ventas/sale').after.costoTotal,20);assert.deepEqual(f.queries,[['sisventas/ordenes','listaMaterialesId','list']]);assert.ok(f.reads.every(path=>!['sisventas/productos','sisventas/proveedores','sisventas/ordenes'].includes(path)));assert.ok(result.preconditions.some(p=>p.path==='sisventas/productos/product/proveedores/0/precio'&&p.value===20));});
test('a missing technical supplier key or discovered order is a review condition, never a guessed catalog match',async()=>{const f=await fixture();delete f.data['sisventas/productos/product'].proveedores[0].proveedorKey;await assert.rejects(()=>Input.plan(f.input),{code:'SV_PURCHASE_CANCEL_INPUT'});const g=await fixture();g.input.query=async()=>({order:{listaMaterialesId:'list'}});await assert.rejects(()=>Input.plan(g.input));});

test('draft stock decision reads the exact inventory and binds absence before approval without reserving or returning stock',async()=>{const f=await fixture();f.input.list.items[0].usarExistente=1;f.data['sisventas/inventario_operativo/product']={general:5,reservado:0,enCompra:0,consumido:0};const plan=await Input.plan(f.input);assert(f.reads.includes('sisventas/inventario_operativo/product'));assert(plan.preconditions.some(row=>row.path==='sisventas/inventario_operativo/product/asignaciones/sale'&&row.present===false));assert.equal(plan.records.some(row=>row.path.startsWith('sisventas/inventario_operativo/')),false);f.data['sisventas/inventario_operativo/product'].asignaciones={sale:{reservado:1}};await assert.rejects(Input.plan(f.input),{code:'SV_PURCHASE_PREPARATION_CANCEL'});});

const stockRow={sourceLine:0,productKey:'product',code:'P1',method:'stock',needed:1,existing:1,qty:0};
const stockPath='sisventas/inventario_operativo/product';

test('an unrecognized quote configuration is reviewed before producing an approval manifest',async()=>{
  const f=await fixture();
  f.data['sisventas/config/tipoCambio'].unknownRate=123;
  const before=structuredClone(f.input.list);
  await assert.rejects(Input.plan(f.input),error=>error.code==='SV_PURCHASE_PREPARATION_CANCEL'&&error.statusCode===409&&/cotización/.test(error.message));
  assert.deepEqual(f.input.list,before);
});

test('a simulator-only stock choice is verified before cancellation and never moves inventory',async()=>{
  const f=await fixture();
  f.input.list.simuladorParaguay.rows=[stockRow];
  const draft=structuredClone(f.input.list.simuladorParaguay);
  f.data[stockPath]={general:5,reservado:0,enCompra:2,asignaciones:{other:{reservado:2}},operaciones:{unrelated:3}};
  const inventory=structuredClone(f.data[stockPath]);
  const plan=await Input.plan(f.input);
  assert.equal(f.reads.filter(p=>p===stockPath).length,1);
  for(const suffix of ['asignaciones/sale','operaciones/existente_plan_list','rendicionesOT']){
    assert(plan.preconditions.some(row=>row.path===stockPath+'/'+suffix&&row.present===false));
  }
  assert(!plan.records.some(row=>row.path.startsWith('sisventas/inventario_operativo/')));
  assert.deepEqual(plan.records.find(row=>row.path.endsWith('/list')).after.preparacionExteriorEliminada.simulador,draft);
  assert.deepEqual(f.data[stockPath],inventory);
});

test('a simulator-only stock choice rejects an assignment, legacy marker or custody',async()=>{
  for(const evidence of [{asignaciones:{sale:{reservado:1}}},{operaciones:{existente_plan_list:1}},{rendicionesOT:{ot:1}}]){
    const f=await fixture();
    f.input.list.simuladorParaguay.rows=[stockRow];
    f.data[stockPath]={general:5,reservado:1,enCompra:0,...evidence};
    const before=structuredClone(f.data);
    await assert.rejects(Input.plan(f.input),{code:'SV_PURCHASE_PREPARATION_CANCEL'});
    assert.deepEqual(f.data,before);
  }
});

test('joint simulator stock checks the exact child and historical marker without assuming another sale',async()=>{
  const f=await fixture(),first=f.input.list;
  first.compraConjuntaId='joint';
  f.data['sisventas/listas_materiales/list']=first;
  f.data['sisventas/listas_materiales/second']={...structuredClone(first),ventaFbKey:'secondSale'};
  f.data['sisventas/ventas/secondSale']={...structuredClone(f.data['sisventas/ventas/sale']),listaMaterialesId:'second'};
  const row={...stockRow,sourceListId:'second',sourceLine:'second:0'};
  f.input.listKey='joint';
  f.input.list={origen:'conjunta',estado:'preparacion',sources:[
    {listId:'list',ventaFbKey:'sale'},{listId:'second',ventaFbKey:'secondSale'}
  ],simuladorParaguay:{version:5,rows:[row]}};
  f.data[stockPath]={general:5,reservado:1,asignaciones:{sale:{reservado:1}}};
  const plan=await Input.plan(f.input);
  assert(plan.preconditions.some(c=>c.path===stockPath+'/asignaciones/secondSale'&&c.present===false));
  assert(!plan.preconditions.some(c=>c.path===stockPath+'/asignaciones/sale'));
  f.data[stockPath].operaciones={existente_plan_joint_second:1};
  await assert.rejects(Input.plan(f.input),{code:'SV_PURCHASE_PREPARATION_CANCEL'});
  delete f.data[stockPath].operaciones;
  for(const changed of [{sourceLine:'list:0'},{sourceListId:'missing'},{productKey:'other'},{sourceLine:'second:8'}]){
    f.input.list.simuladorParaguay.rows=[{...row,...changed}];
    await assert.rejects(Input.plan(f.input),{code:'SV_PURCHASE_PREPARATION_CANCEL'});
  }
});

test('cancel reads distinct supplier keys once with bounded concurrency',async()=>{
 const f=await fixture(),read=f.input.read;
 let active=0,peak=0;
 const links=f.data['sisventas/productos/product'].proveedores;
 for(let i=0;i<8;i++){
  const id='supplier'+i;
  links.push({...links[0],proveedorKey:id,nombre:id});
  f.data['sisventas/proveedores/'+id]={...f.data['sisventas/proveedores/provider'],nombre:id};
 }
 f.input.read=async path=>{
  if(!path.startsWith('sisventas/proveedores/'))return read(path);
  peak=Math.max(peak,++active);
  await new Promise(done=>setImmediate(done));active--;
  return read(path);
 };
 const result=await Input.plan(f.input);
 assert.ok(result.records.length);assert.equal(peak,6);
 assert.equal(f.reads.filter(path=>path.startsWith('sisventas/proveedores/')).length,9);
});
