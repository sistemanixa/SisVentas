'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {preview,roots}=require('../cotizador/client-dependencies-preview-v4');
function fixture(){
 const originals=Object.fromEntries(roots.map(k=>[k,{}]));
 const s=Object.fromEntries(roots.map(k=>[k.split('/').at(-1),originals[k]]));
 const input={actor:{uid:'demo',role:'admin',permissionRevision:1,impersonating:false,canDeleteClient:true},
  snapshot:{originals,exhaustive:true,databaseId:'demo',cutId:'demo-cut'},clientKey:'alpha'};
 s.clientes.alpha={id:'A10'};s.clientes.beta={id:'B20'};
 s.ventas.va={clienteFbKey:'alpha',total:6000,totalPagado:3310.01};
 s.ventas.vb={clienteFbKey:'beta',total:9000,totalPagado:9000};
 s.pagos.p={ventaKey:'va',moneda:'ARS',monto:20.01};
 s.pagos.q={ventaKey:'va',moneda:'USD',montoUSD:2,tipoCambio:1645,monto:3290};
 s.pagos.r={ventaKey:'va',moneda:'USD',montoUSD:1,tipoCambio:1500,monto:1500,anulado:true};
 s.pagos.b={ventaKey:'vb',moneda:'ARS',monto:9000};
 s.ordenes_trabajo.oa={ventaKey:'va',materiales:[{productoKey:'sku',vendida:4,entregada:4,instalada:1,devuelta:1,devueltaPendiente:1,enTecnico:1}],
  remitosEntrega:{ra:{id:'ra',items:[{ventaKey:'va',cantidad:4}]}}};
 s.ordenes_trabajo.ob={ventaKey:'vb',remitosEntrega:{rb:{id:'rb',items:[{ventaKey:'vb',cantidad:9}]}}};
 return {s,run(clientKey='alpha'){
  const arg={...input,clientKey},before=structuredClone(arg),r=preview(arg);
  a.deepEqual(arg,before);a.equal(r.readOnly,true);
  for(const k of ['patch','preconditions','originals','operationId','canDelete'])a.equal(Object.hasOwn(r,k),false);
  return r;
 }};
}
test('ARS y USD históricos, devolución física parcial y pendiente, otro cliente intacto',()=>{
 const {s,run}=fixture();
 const x=run();a.equal(x.amountsVerified,true);
 a.deepEqual(x.summary.pagos,{count:2,arsCents:331001});a.equal(x.summary.anulados.arsCents,150000);
 a.equal(x.docs.remitos,1);a.equal(x.docs.ordenes_trabajo,1);a.ok(x.blocks.length);
 const b=run('beta');a.deepEqual(b.summary.pagos,{count:1,arsCents:900000});a.equal(b.docs.remitos,1);
 Object.assign(s.ordenes_trabajo.oa.materiales[0],{devuelta:2,devueltaPendiente:0});
 a.deepEqual(run(),x);a.deepEqual(run('beta'),b);
});
test('USD contradictorio afecta sólo al cliente de esa imputación',()=>{
 const {s,run}=fixture(),before=run('beta');s.pagos.q.montoOriginal=3;
 const r=run();a.equal(r.amountsVerified,false);a.equal(r.summary.pagos.arsCents,null);a.deepEqual(run('beta'),before);
});
test('Un remito duplicado coherente cuenta una vez',()=>{
 const {s,run}=fixture();s.remitos.ra={ventaKey:'va',...structuredClone(s.ordenes_trabajo.oa.remitosEntrega.ra)};
 const r=run();a.equal(r.docs.remitos,1);a.equal(r.amountsVerified,true);
});
for(const mirror of [false,true])test('Remito con línea ajena no se atribuye como exclusivo, copia externa '+mirror,()=>{
 const {s,run}=fixture(),delivery=s.ordenes_trabajo.oa.remitosEntrega.ra;
 delivery.items.push({ventaKey:'vb',cantidad:1});
 if(mirror)s.remitos.ra={ventaKey:'va',...structuredClone(delivery)};
 const r=run();a.ok(r.shared.remitos);a.equal(r.amountsVerified,false);a.equal(r.docs.remitos,0);
});
test('Remito separado con imputación ajena exige revisión de pertenencia',()=>{
 const {s,run}=fixture();
 s.remitos.ra={ventaKey:'va',...s.ordenes_trabajo.oa.remitosEntrega.ra};
 delete s.ordenes_trabajo.oa.remitosEntrega;
 s.remitos.ra.items.push({ventaKey:'vb',cantidad:1});
 const r=run();a.deepEqual([r.shared.remitos,r.docs.remitos,r.amountsVerified],[1,0,false]);
});
