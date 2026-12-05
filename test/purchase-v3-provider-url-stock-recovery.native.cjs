'use strict';
const {describe,before,after,test}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),crypto=require('node:crypto');
const root=path.resolve(process.env.SV_PURCHASE_SOURCE_ROOT||path.join(__dirname,'..')),H=require(path.join(root,'test/helpers/purchase-native-runtime.cjs')),runtime=H.prerequisites();
const expectedHash=process.env.SV_PURCHASE_RULES_SHA256;
if(!/^[a-f0-9]{64}$/.test(expectedHash||''))runtime.missing.push('SV_PURCHASE_RULES_SHA256 requerido');
const hash=()=>crypto.createHash('sha256').update(fs.readFileSync(runtime.rulesBase)).digest('hex');
const permissionDenied=error=>error?.code==='PERMISSION_DENIED';
describe('final provider URL and stock recovery: exact Rules, one shared emulator',{concurrency:false,skip:runtime.missing.length?runtime.missing.join('; '):false},()=>{
 let native;
 before(async()=>{assert.equal(hash(),expectedHash);native=await H.openEmulator({runtime});assert.equal(hash(),expectedHash);},{timeout:130000});
 after(async()=>{await native?.close();},{timeout:30000});
 test('captured provider URL survives save-materials and local/exterior confirmation in source, planned snapshot and mirror',{timeout:120000},async t=>{
  const originals=require(path.join(root,'test/helpers/purchase-preparation-native-data.cjs')),listPath='sisventas/listas_materiales/list';
  for(const exterior of [false,true]){
   const input=originals(exterior),url='https://example.test/captured-'+(exterior?'exterior':'local')+'?ref=original',material=input.listas_materiales.list.items[0];
   material.proveedores=[{proveedorKey:'provider',nombre:'Proveedor ficticio',url,costo:12}];
   input.productos.product.proveedores=[{proveedorKey:'provider',nombre:'Proveedor ficticio',url:'https://example.test/current-catalog-different',costo:999}];
   if(exterior)material.proveedorUrl=url;
   else Object.assign(material,{proveedorKey:'previous',proveedor:'Proveedor anterior',proveedorUrl:'https://example.test/previous-provider'});
   const f=await H.create({runtime,native,originals:input});let passed=false;
   try{
    const beforeSale=await f.native.get('sisventas/ventas/sale');
    if(exterior)await f.commit('apply-costs',{listKey:'list'},listPath);
    else{
     const saved=await f.commit('save-materials',{listKey:'list',decisions:[{index:0,include:true,existing:1,providerKey:'provider',unitCost:12}]},listPath);
     assert.equal(Object.hasOwn(saved.request.input.decisions[0],'proveedorUrl'),false,'request cannot supply a URL');
    }
    assert.equal(await f.native.get(listPath+'/items/0/proveedorUrl'),url);
    const confirmed=await f.commit('confirm',{listKey:'list'},listPath),ids=await f.native.get(listPath+'/ordenesIds');assert.equal(ids.length,1);
    assert.equal(await f.native.get(listPath+'/compraConfirmacion/ordenes/0/items/0/proveedorUrl'),url);
    assert.equal(await f.native.get('sisventas/ordenes/'+ids[0]+'/items/0/proveedorUrl'),url);
    assert.equal(await f.native.get('sisventas/compras_resumen/ordenes/'+ids[0]+'/items/0/proveedorUrl'),url);
    assert(confirmed.approval.targets.some(row=>row.path===listPath+'/compraConfirmacion/ordenes/0/items/0/proveedorUrl'&&row.value===url),'exercise the new finite planned snapshot leaf');
    assert(!confirmed.approval.targets.some(row=>row.path.startsWith('sisventas/compras_resumen/listas_materiales/list/compraConfirmacion/ordenes/')),'no planned-order tree in summary');
    const sale=await f.native.get('sisventas/ventas/sale');for(const field of ['total','subtotal','iva','responsableUid'])assert.deepEqual(sale[field],beforeSale[field],field);assert.equal(sale.items[0].punit,beforeSale.items[0].punit);assert.equal(sale.items[0].qty,beforeSale.items[0].qty);
    assert.equal(f.metrics.sdkBusinessCommits,2);assert.equal(await f.native.get('sisventas/inventario_operativo/product/general'),2);assert.equal(await f.native.get('sisventas/inventario_operativo/product/reservado'),1);assert.equal(await f.native.get('sisventas/inventario_operativo/product/enCompra'),1);
    assert.equal(hash(),expectedHash);passed=true;
   }finally{t.diagnostic(JSON.stringify({phase:exterior?'exterior':'local',report:await f.close({reuse:passed})}));}
  }
 });
 test('stock-only historical RAW journal recovers one list, denies archive SIDE and replay, and never changes sales or inventory',{timeout:120000},async t=>{
  const stamp=1796459999800,id='L-'+stamp,snapshot={version:6,complete:true,exteriorAppliedAt:stamp,parameters:{usd:1540},extras:[{productKey:'P',code:'P1',qty:1,agreed:1,method:'exterior',providerKey:'E'}]},journal={id,snapshot,changes:{simuladorParaguay:structuredClone(snapshot)}},listPath='sisventas/listas_materiales/L';
  const f=await H.create({runtime,native,originals:{listas_materiales:{L:{origen:'stock_paraguay',estado:'preparacion',aplicacionExteriorPendiente:journal}},inventario_operativo:{P:{general:7,reservado:0,enCompra:0,consumido:0}},ventas:{}}});let passed=false;
  try{
   const beforeInventory=await f.native.get('sisventas/inventario_operativo'),beforeSales=await f.native.get('sisventas/ventas'),beforeList=await f.native.get(listPath),raw=structuredClone(beforeList.aplicacionExteriorPendiente);
   assert.equal(Object.hasOwn(raw,'steps'),false);assert.equal(Object.hasOwn(raw.snapshot,'rows'),false);
   const result=await f.commit('recover-journal',{target:'list',key:'L'},listPath,{operationId:'native_stock_recovery_final',beforeSdk:async({patch})=>{
    const side={...structuredClone(patch),[listPath+'/recuperacionesCompra/'+id+'/journal/unapprovedSide']:'denied'};
    await assert.rejects(f.DB.update(f.DB.ref(f.db),side),permissionDenied);
    assert.deepEqual(await f.native.get(listPath),beforeList);assert.deepEqual(await f.native.get('sisventas/inventario_operativo'),beforeInventory);assert.equal(await f.native.get('sv_purchase_receipts/native_stock_recovery_final'),null);assert.equal(await f.native.get('sv_purchase_pending/native_stock_recovery_final'),null);
   }});
   assert.deepEqual(result.approval.records.map(row=>row.path),[listPath]);
   assert(!result.approval.targets.some(row=>row.path.startsWith('sisventas/ventas/')||row.path.startsWith('sisventas/inventario_operativo/')));
   const recovered=await f.native.get(listPath);assert.equal(recovered.aplicacionExteriorPendiente,undefined);assert.equal(recovered.aplicacionExteriorId,id);assert.equal(recovered.simuladorParaguay.exteriorAppliedAt,stamp);assert.deepEqual(recovered.recuperacionesCompra[id].journal,raw);assert.deepEqual(recovered.simuladorParaguay,raw.snapshot);assert(Number.isSafeInteger(recovered.recuperacionesCompra[id].recuperadoEn));
   assert.deepEqual(await f.native.get('sisventas/inventario_operativo'),beforeInventory);assert.deepEqual(await f.native.get('sisventas/ventas'),beforeSales);
   const committed=await f.native.get('sisventas');await assert.rejects(f.DB.update(f.DB.ref(f.db),result.patch),permissionDenied);assert.deepEqual(await f.native.get('sisventas'),committed);assert.equal(f.metrics.sdkBusinessCommits,1);assert.equal(await f.native.get('sv_purchase_pending/'+result.operationId),null);assert.equal(await f.native.get('sv_purchase_commercial_active'),null);assert.equal(hash(),expectedHash);passed=true;
  }finally{t.diagnostic(JSON.stringify({phase:'stock-recovery',report:await f.close({reuse:passed})}));}
 });
});
