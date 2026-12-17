'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {get,set,fixture}=require('./helpers/purchase-order-receipt-persistence.fixture.cjs');
const {capture}=require('./helpers/v4-oc-plan-measure.fixture.cjs');
const {wire}=require('./helpers/v4-oc-lease-local.cjs');
const Adapter=require('../js/core/purchase-order-receipt-adapter.v1'),Projection=require('../js/core/purchase-order-sale-projection.v1'),Joint=require('../js/core/v4/receipt-joint');
const Transport=require('../js/core/v4/receipt-transport'),Report=require('../js/core/commercial-report-read.v1'),Balance=require('../js/core/inventory-balance.v1');
const {createLocalTrial}=require('../cotizador/oc-standalone-lease-v4');
async function report(t){
 const range={from:'2026-12-01',to:'2026-12-31'};
 const root={currentUserUid:'actor',fbAuth:{currentUser:{uid:'actor'}},currentRole:'admin',fbDB:{},document:{hidden:false},
  permisoModulo:p=>p==='rentabilidad',svPuedeLeerDominio:d=>d==='ventas',fbRef:(_,p)=>p,
  fbQuery:(p,_,start,end,n)=>({p,start,end,n}),fbOrderByKey:()=>null,fbStartAt:x=>x,fbEndAt:x=>x,fbLimitToFirst:x=>x,
  fbGet:async q=>({val:()=>typeof q==='string'?get(t,q):Object.fromEntries(Object.entries(get(t,q.p)||{})
   .filter(([k])=>k>=q.start&&k<=q.end).sort().slice(0,q.n))})};
 const result=await Report.create(root).load({page:'rentabilidad',...range,payments:range});
 assert.equal(result.sales.length,1);assert.equal(result.payments.length,1);
 const sale=result.sales[0];
 assert.equal(sale.total,100);assert.equal(sale.comisionTotal,8);
 assert.equal(result.payments[0].monto,100);assert.equal(sale._svReportPaidCents,10000);
 const stock=Balance.inspect({productKey:'product',phase:'ready',complete:true,record:t.sisventas.compras_resumen.inventario_operativo.product});
 assert.equal(stock.status,'known');
 assert.equal(stock.general,t.sisventas.inventario_operativo.product.general);
 return [sale.costoTotal,stock.general,stock.enCompra,stock.stockFlowRevision];
}
async function exercise(mode){
 let t=wire((await capture('linked')).before);
 const originals=structuredClone(t);
 const before=structuredClone(t.sisventas),seen=[],f=await fixture(),src=await require('./purchase-order-sale-projection.test.cjs').fixture();
 const databaseURL='http://127.0.0.1:9000/?ns=demo-reports',serviceOrigin='https://service.invalid';
 const now=()=>Date.UTC(2026,11,13);
 const server=createLocalTrial({databaseURL,Adapter,Projection,Joint,now,businessAuth:{verifyIdToken:async()=>({uid:'actor',svAccessVersion:8})},
  accessToken:async()=>'synthetic',fetchImpl:async(u,o)=>{
   const p=decodeURIComponent(u.pathname.slice(1,-5));
   if(o.method==='GET')return Response.json(get(t,p));
   if(o.method==='PUT')set(t,p,JSON.parse(o.body));
   else if(o.method==='DELETE')delete t.sv_labor_guard;
   else throw Error('Unexpected fallback');
   return new Response(null,{status:204});
  },
  conditionalTrial:decision=>{
   const snapshot=new Map(decision.paths.map(p=>[p,get(t,p)]));
   const writes=decision.apply(snapshot,now());
   assert.ok(writes);seen.push({paths:decision.paths,targets:Object.keys(writes)});
   for(const p of decision.paths){
    const changed=new Map(snapshot),value=snapshot.get(p);
    changed.set(p,value===null?{new:true}:{...value,extra:true});
    assert.equal(decision.apply(changed,now()),null,p);
    changed.delete(p);
    assert.equal(decision.apply(changed,now()),null,p);
   }
   assert.equal(decision.apply(snapshot,t.sv_labor_guard.expiresAt),null);
   if(mode==='payment'){
    t.sisventas.pagos.pay.monto=99;
    const current=new Map(decision.paths.map(p=>[p,get(t,p)]));
    assert.equal(decision.apply(current,now()),null);
    throw Error('Changed payment');
   }
   if(mode==='deny')throw Error('Storage refused');
   const next=structuredClone(t);
   for(const [path,value]of Object.entries(writes))set(next,path,wire(value));
   t=next;
   if(mode==='lost')throw Error('Response lost');
  }});
 const actor=f.options.capture(),db={};
 const root={fbDB:db,fbApp:{options:{databaseURL}},fbAuth:{currentUser:actor},SVServiceAuth:{headers:async()=>({authorization:'Bearer synthetic'})},
  fetch:async(url,opts)=>{
   const body=JSON.parse(opts.body);
   assert.deepEqual(Object.keys(body).sort(),['cutId','databaseURL','intent']);
   const result=await server(opts,new URL(url).pathname,body);
   return Response.json(result.body,{status:result.status});
  }};
 const port=Transport.create({serviceOrigin,databaseURL}).create({root,current:()=>true,actor,cutId:'fixture-cut',database:db});
 const client=Adapter.create({...f.options,...port,now,readFresh:async p=>get(t,p),projectSale:Projection.create()});
 assert.deepEqual(await report(t),[14,10,2,1]);
 const lines=src.lines.map(l=>({...l,expectedItem:t.sisventas.ordenes.order.items[l.index]}));
 const handle=await client.prepare({orderKey:src.orderKey,expectedRevision:src.order._svReadRevision||0,lines});
 if(mode==='deny'||mode==='payment'){
  await assert.rejects(client.commit(handle),{code:'SV_OC_RECEIPT_UNCONFIRMED'});
  if(mode==='payment')originals.sisventas.pagos.pay.monto=99;
  assert.deepEqual(t,originals);
  assert.deepEqual(await report(t),[14,10,2,1]);
 }else{
  assert.equal((await client.commit(handle)).status,'committed');
  assert.deepEqual(await report(t),[16,11,1,2]);
  assert.deepEqual(t.sisventas.pagos,before.pagos);
 }
 assert.equal(seen.length,1);
 return seen[0];
}
for(const mode of ['ok','lost','deny','payment'])test('joint report '+mode,async()=>{
 const {paths,targets}=await exercise(mode);
 const origin='sv_purchase_receipt_origins/v1/fixture-receipt-1';
 assert.deepEqual(paths.filter(p=>p.startsWith('sv_purchase_receipt_origins/')),[origin]);
 assert.deepEqual(targets.filter(p=>p.startsWith('sv_purchase_receipt_origins/')),[origin]);
 assert.equal(paths.filter(p=>p!==origin).length,216);assert.equal(targets.filter(p=>p!==origin).length,187);
 const {digest}=require('../cotizador/labor-guard');
 assert.equal(digest([...paths].sort()),'f1ad7ea8cd43ed6a92835618554f9548cb07e09ff98c8b35f2b6d33d5c6aa18b');
 assert.equal(digest([...targets].sort()),'20a3f7b7b569a021074853cadc83df8469f1b48168ad755ce53757cfe81f1c57');
 assert.ok(targets.every(p=>paths.includes(p)));
});
module.exports={exercise};
test('coverage of the actual linked frame includes every read-only dependency',async()=>{
 const {paths,targets}=await exercise('ok');
 const {coverage}=require('../scripts/lib/v4-oc-frame-coverage.cjs');
 const matrix=coverage(paths,targets);
 assert.equal(matrix.rows.filter(r=>r.family!=='receipt-origin').length,214);
 assert.deepEqual(matrix.rows.filter(r=>r.family==='receipt-origin'),[{path:'sv_purchase_receipt_origins/v1/fixture-receipt-1',family:'receipt-origin',readonly:false,candidates:['ordenes.receipt','ordenes.order-cancel-received']}]);
 const extra=['sv_client_history_config','sv_client_history/v1/state','sv_client_history/v1','sv_sale_financial_dependencies/v1','sv_sale_financial_dependencies/v1/coverage'];
 assert.equal(matrix.rows.filter(r=>r.readonly&&!extra.includes(r.path)).length,17);
 for(const path of extra)assert.ok(matrix.rows.some(r=>r.path===path&&r.readonly&&r.family==='cutover'));
 assert.deepEqual(matrix.rows.map(r=>r.path),paths.filter(p=>p!=='sv_labor_guard'&&!p.startsWith('sv_labor_receipts/')));
 for(const path of ['sv_client_history/v1/unknown','sv_sale_financial_dependencies/v1/coverage/other','sv_client_history_config/other'])assert.throws(()=>coverage([...paths,path],targets));
 assert.equal(matrix.activation,false);
 assert.ok(matrix.rows.some(r=>r.path==='sisventas/pagos/pay'&&r.readonly));
 assert.throws(()=>coverage([...paths,'unknown/another'],targets));
});
