'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {createCoordinatedBackend}=require('./helpers/coordinated-backend.cjs');
const {digest}=require('../cotizador/labor-guard');
const {createSaleDeleteCommand}=require('../cotizador/sale-delete-command');
async function setup(link,fiscal=false){
 const sale={id:'V-101',total:100,fecha:'2026-12-15',clienteFbKey:'c',responsableUid:'u',presupuestoFbKey:'b'};
 const other={id:'V-102',total:200,fecha:sale.fecha,clienteFbKey:'c',responsableUid:'u',...link};
 if(fiscal)sale.notaCredito=other.notaCredito={origen:'conciliacion_externa',comprobanteEmitidoFbKey:'doc',cae:'ficticio'};
 const budget={id:'PP-1',clienteFbKey:'c',responsableUid:'u',ventaGeneradaId:sale.id,items:[{qty:1,costo:14}],audit:[{accion:'Original'}]};
 const f=await createCoordinatedBackend({ventas:{s:sale,t:other},presupuestos:{b:budget},comprobantesVenta:{doc:{ventaConciliadaFbKey:'s',cae:'ficticio'}},pagos:{other:{ventaFbKey:'t',monto:25,fecha:sale.fecha}}});
 require('./helpers/sale-delete-financial-evidence.cjs').install(f);
 const command=createSaleDeleteCommand({guard:f.guard,store:f.store,enabled:false});
 const prepare=()=>command.prepareStockCleanCascade({read:async p=>f.get(p),query:async(p,k,v)=>Object.fromEntries(Object.entries(f.get(p)||{}).filter(([,r])=>r[k]===v)),saleKey:'s',actor:{uid:'u',role:'admin',name:'Demo'},timestamp:1234,expectedHash:digest(sale),operationId:'clean-delete-demo',permissions:{indiceVersion:2,indiceModulos:{venta:true},acciones:{ventas:{eliminar:true}}}});
 return {f,prepare,budget};
}
for(const link of [{},{pptoFbKey:'b'},{presupuestoId:'#pp-1'}])test('plan limpio preserva presupuesto '+JSON.stringify(link),async()=>{
 const {f,prepare,budget}=await setup(link);
 const before=digest(f.state),plan=await prepare();
 a.deepEqual(plan.snapshot.budgets.b,budget);
 a.deepEqual(plan.patch,{'sisventas/ventas/s':null});
 a.equal(digest(f.state),before);a.equal(f.commits.length,0);
});
test('dos ventas con el mismo comprobante no permiten deshacer conciliación',async()=>{
 const {f,prepare}=await setup({},true),before=digest(f.state);
 await a.rejects(prepare,{statusCode:409});a.equal(digest(f.state),before);a.equal(f.commits.length,0);
});
