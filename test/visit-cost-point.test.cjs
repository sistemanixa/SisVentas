const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const src=require('./helpers/active-app').readActiveApp().source;
const Costs=require('../js/core/sale-costs.v1.js');
test('visita con catálogo frío conserva ficha, costo y cantidad sin inventar un costo ausente',()=>{
 const p={fbKey:'visita',codigo:'P-FICTICIO',compraARS:57750};
 const venta=()=>({items:[{cod:p.codigo,qty:1,punit:100000}]});
 const ctx={Map,precioGremioARSDesdeProducto:f=>f.compraARS??0};
 const cold=Costs.create({obtenerProductoPorCodigoVenta:()=>null,obtenerCostoUnitarioVenta:()=>0});
 assert.throws(()=>cold.prepare(venta()),/Falta definir el costo/);
 const warm=Costs.create({obtenerProductoPorCodigoVenta:()=>p,obtenerCostoUnitarioVenta:()=>p.compraARS});
 assert.equal(warm.prepare(venta()).items[0].costoUnitarioCompra,57750);
 vm.runInNewContext(src.slice(src.indexOf('function spPrepararFichaVisita('),src.indexOf('async function spLeerProductoVisita(')),ctx);
 const prepare=f=>{const v=venta(),productPoints=ctx.spPrepararFichaVisita(v,f);return cold.prepare(v,null,null,{productPoints}).items[0]};
 const result=prepare(p);
 assert.equal(result.costoUnitarioCompra,57750);assert.equal(result.productoFbKey,'visita');assert.equal(result.qty,1);
 assert.throws(()=>prepare({...p,compraARS:undefined}),/costo/);
 assert.equal(prepare({...p,compraARS:0}).costoUnitarioCompra,0);
 assert.match(src,/ventaRecuperable \|\| await ventasPagosPersistirGuardarVenta\(nuevaVenta, undefined, prodVisita.fbKey \? spPrepararFichaVisita\(nuevaVenta, prodVisita\) : undefined\)/);
});
