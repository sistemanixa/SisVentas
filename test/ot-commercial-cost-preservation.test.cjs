const test=require('node:test'),assert=require('node:assert/strict');
const Costs=require('../js/core/sale-costs.v1.js'),Writer=require('../js/core/sale-writer.v1.js');
const marker=n=>({correccionMaterialId:'mfix_'+String(n).repeat(32),correccionMaterialOTKey:'ot-fixture'});
const line=(n,cost)=>({...marker(n),productoKey:'product',cod:'P',qty:1,punit:100,sub:100,disc:0,costoVersion:1,costoUnitarioCompra:cost,costoTotalCompra:cost,costoOrigen:'guardado'});
test('removing the first correction never borrows its cost for the second same SKU',()=>{
 const api=Costs.create({}),a=line(1,11),b=line(2,22),result=api.prepare({items:[{...b,qty:2}]},{items:[a,b]});
 assert.equal(result.items[0].costoUnitarioCompra,22);assert.equal(result.items[0].costoTotalCompra,44);
});
test('another correction identity or product captures its own cost',()=>{
 const api=Costs.create({obtenerProductoPorCodigoVenta:()=>({compraARS:33}),obtenerCostoUnitarioVenta:()=>33}),old=line(1,11);
 for(const row of [{...marker(2),productoKey:'product',cod:'P',qty:1,punit:100},{...marker(1),productoKey:'other',cod:'Q',qty:1,punit:100}])assert.equal(api.prepare({items:[row]},{items:[old]}).items[0].costoUnitarioCompra,33);
});
test('OT correction preserves unchanged historical rows through costs, economics and warranty',()=>{
 const historical={productoKey:'old',cod:'OLD',qty:1,punit:20,sub:20,custom:'historic'},base={items:[historical],subtotal:20,iva:0,total:20};
 const root={SVCommercialDocument:{preserve:n=>n},SVSaleCosts:Costs.create({}),garantiaSnapshotVenta:r=>{r.items.forEach(i=>i.garantiaLinea='new warranty');}};
 const added=line(1,11),record={items:[structuredClone(historical),added]},before=structuredClone(record),result=Writer.create(root).prepare(record,base);
 assert.deepEqual(result.items[0],historical);assert.equal(result.items[1].garantiaLinea,'new warranty');assert.equal(result.total,120);assert.deepEqual(record,before);
});
test('documentary removal admits only a strictly zero correction row without rewriting it',()=>{
 const {assertNoPhysicalOT}=require('../cotizador/sale-delete-activity');
 const row={...marker(1),productoKey:'product',cod:'P',desc:'Fixture',vendida:1,qty:1,cantidad:1,punit:100,sub:100,adicionalOT:true,origen:'adicional_ot',destinoVenta:'original',ventaDestinoFbKey:'sale-fixture',ventaDestinoId:'V-FIX',custodiaActiva:false,custodiaClasificada:false};
 for(const field of ['entregada','instalada','devueltaPendiente','devuelta','enTecnico','danada','faltante'])row[field]=0;
 const ot={estado:'completada',materiales:[row]},before=structuredClone(ot);
 assert.doesNotThrow(()=>assertNoPhysicalOT(ot,{allowDocumentary:true}));assert.deepEqual(ot,before);
 assert.throws(()=>assertNoPhysicalOT(ot));
 for(const extra of [{entregada:1},{custodiaActiva:true},{stockRegistro:'receipt'},{correccionMaterialId:'bad'},{origen:'venta'},{unknown:0}])assert.throws(()=>assertNoPhysicalOT({...ot,materiales:[{...row,...extra}]},{allowDocumentary:true}));
});
