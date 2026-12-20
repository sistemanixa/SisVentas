'use strict';
const test=require('node:test');
const a=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),os=require('node:os');
const {createCoordinatedBackend}=require('./helpers/coordinated-backend.cjs');
const {apply}=require('./helpers/labor-ui-flow.cjs');
const {open,base}=require('./helpers/oc-integral-sqlite.cjs');
const Store=require('../cotizador/purchase-receipt-sqlite-v4');
const Module=require('../cotizador/purchase-delete-history-v4');
const H=require('../cotizador/sale-payment-history-projection');
const I=require('../cotizador/payment-membership-index');
const F=require('../cotizador/sale-financial-dependencies-model');
const Graph=require('../cotizador/sale-delete-target-index');
const {digest}=require('../cotizador/labor-guard');
const flag=H.ROOT+'/current/s/complete',receipt='sv_labor_receipts/';
const query='/laboral/operacion';
const session={uid:'u',role:'admin',permissionRevision:1,accessVersion:1,sessionId:'demo-pagos123',cutId:'fixture-cut'};

async function fixture(t,operation,options={}){
 const order={estado:'borrador',ventaFbKey:'s',items:[{productoKey:'p',cantidadOrdenada:2,cantidadRecibida:0}]};
 const sale={id:'V-demo',fecha:'2026-12-01',responsableUid:'u',ordenesCompraIds:['O'],total:50,totalPagado:20};
 const data={ordenes:{O:order},inventario_operativo:{p:{general:7,enCompra:2,stockFlowRevision:1}},
  ventas:{s:sale,other:{id:'V-other',fecha:'2026-12-01',responsableUid:'u',total:80,totalPagado:0}},pagos:{initial:{ventaFbKey:'s',monto:20}}};
 if(operation==='cancel'){
  order.estado='recibida';
  order.items[0].cantidadRecibida=2;
  data.inventario_operativo.p={general:7,enCompra:0,reservado:2,asignaciones:{s:{reservado:2}}};
  Object.assign(sale,{subtotal:50,costoTotal:24,items:[{productoKey:'p',qty:2,cantidadCompraReal:2,
   costoTotalCompra:24,costoUnitarioCompra:12,costoTotalPresupuestado:14,costoUnitarioPresupuestado:7}]});
 }
 if(options.unlinked){delete order.ventaFbKey;delete sale.ordenesCompraIds;}
 const b=await createCoordinatedBackend(data);
 apply(b.state,{sv_operational_read_config:{ready:true,schema:1},'sv_labor_config/writerSchema':2,
  'sv_permisos/admin':{indiceVersion:2,indiceRevision:1,indiceModulos:{ordenes:true,detalle:true},acciones:{ordenes:{eliminar:true}}},
  'sv_access_resets/u':{version:1},'sisventas/config/stockFlow':{schema:1,ready:true,cutId:session.cutId},
  'sv_purchase_protocol/config':{schema:2,approvalSchema:2,ready:true,paymentHistorySession:session.sessionId},
  ...H.prepare({sales:data.ventas,payments:data.pagos,index:b.get(I.INDEX_ROOT)})});
 apply(b.state,(await F.prepare({ventas:data.ventas,gastos:{},ctaemp:{},comisiones_generacion:{},sv_commission_generation:{}},{generation:'demo-financial'})).patch);
 apply(b.state,(await Graph.prepare(Object.fromEntries(Graph.roots.map(r=>[r,b.get(r)])),{generation:'fixture-graph'})).patch);
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'oc-delete-history-')),file=path.join(dir,'synthetic.sqlite');
 let db,store,handler;
 t.after(()=>{store?.close();db?.close();fs.rmSync(dir,{recursive:true,force:true});});
 function connect(seed){
  store?.close();db?.close();
  db=open(file,seed);
  store=Store.open(file,base);
  handler=Module.create({salePaymentHistory:true,store:{...store,atomic(fn){
   options.beforeWrite?.(db);
   const result=store.atomic(tx=>fn({...tx,insert(ack){
    tx.insert(ack);
    options.inside?.();
   }}));
   options.after?.();
   return result;
  }},
   current:()=>options.session||session,
   auth:{verifyIdToken:async(token,revoked)=>{
    a.equal(revoked,true);
    if(token!=='fixture-token')throw Error('Sesión inválida');
    return {uid:'u',svAccessVersion:1};
   }},
   checkRules:async()=>{if(options.denied)throw Object.assign(Error('Sin permiso'),{statusCode:403});},
   readAsUser:async(p,actor)=>actor.uid==='u'&&p==='sisventas/ordenes/O'?db.point(p):null});
 }
 connect(b.state);
 const url='/compras/ordenes/'+(operation==='cancel'?'anular':'eliminar');
 const body={id:'purchase-'+operation+'-fiction',orderKey:'O',expectedHash:digest(order)};
 if(operation==='cancel')body.operation='cancel';
 async function send(payload=body,route=url,token='fixture-token'){
  let status,result;
  const req={method:'POST',url:route,headers:{authorization:'Bearer '+token},async *[Symbol.asyncIterator](){yield JSON.stringify(payload);}};
  await handler(req,{setHeader(){},writeHead(n){status=n;return this;},end(v){result=JSON.parse(v||'null');}});
  return {status,result};
 }
 return {body,send,restart:()=>connect(),get db(){return db;},get store(){return store;},
  resolve:()=>send({id:body.id,digest:digest(body)},query)};
}
test('Sin opción interna no hay controlador nuevo',()=>{
 for(const salePaymentHistory of [undefined,false,'true',1])a.equal(Module.create({salePaymentHistory}),null);
});
for(const operation of ['delete','cancel'])test(operation+' retira sólo la venta afectada y recupera sin repetir',async t=>{
 const f=await fixture(t,operation);
 const original=f.db.load();
 const result=await f.send();
 a.equal(result.status,200,JSON.stringify(result));
 a.equal(result.result.committed,true);
 a.equal(f.db.point(flag),false);
 a.deepEqual(f.db.point(H.ROOT+'/current/other'),original.sv_sale_payment_history.v1.current.other);
 a.deepEqual(f.db.point(H.ROOT+'/coverage'),original.sv_sale_payment_history.v1.coverage);
 a.deepEqual(f.db.point(H.ROOT+'/records'),original.sv_sale_payment_history.v1.records);
 a.deepEqual(f.db.one(f.body.id).retired,{[flag]:false});
 a.equal(f.db.count(),1);
 a.deepEqual(f.db.point('sisventas/pagos'),original.sisventas.pagos);
 a.equal(f.db.point('sisventas/ventas/s/totalPagado'),20);
 a.equal(f.db.point('sisventas/ventas/s/compraEstado'),'preparacion');
 a.equal(f.db.point('sisventas/inventario_operativo/p/general'),7);
 if(operation==='cancel'){
  a.equal(f.db.point('sisventas/ordenes/O/estado'),'cancelada');
  a.equal(f.db.point('sisventas/ventas/s/costoTotal'),14);
 }else a.equal(f.db.point('sisventas/ordenes/O'),null);
 const after=f.db.load();
 f.restart();
 a.deepEqual(await f.resolve(),{status:200,result:{ok:true,status:'confirmed'}});
 a.deepEqual(await f.send(),result);
 a.deepEqual(f.db.load(),after);
 a.equal(f.db.count(),1);
});

// Offline feasibility check only, not a publication endpoint. Hold the only
// SQLite write lock throughout the complete read, validation and replacement.
function rebuild(f){
 return f.store.atomic(tx=>{
  const id=f.body.id,ack=tx.one(id);
  const previous=tx.read(H.ROOT);
  const {requireCut,requireFreeId}=require('../cotizador/purchase-coordinated-cut-v4');
  requireCut(tx.read,session.sessionId);
  requireFreeId(tx.read,id);
  a.deepEqual(ack.binding,session);
  a.equal(tx.read('sv_labor_guard'),null);
  a.equal(tx.read('sisventas/config/stockFlow/cutId'),session.cutId);
  const receiptRow=tx.read(receipt+id);
  a.equal(digest(receiptRow),ack.receiptHash);
  a.equal(receiptRow.result.committed,true);
  a.equal(receiptRow.digest,digest(f.body));
  a.deepEqual(ack.retired,{[flag]:false});
  a.deepEqual(ack.evidence,[{
   key:'s',wasComplete:true,sale:digest(tx.read('sisventas/ventas/s')),
   marker:digest(previous.current.s),coverage:digest(previous.coverage)
  }]);
  a.equal(previous.current.s.complete,false);
  const fresh=H.prepare({sales:tx.read('sisventas/ventas'),payments:tx.read('sisventas/pagos'),
   index:tx.read(I.INDEX_ROOT),previous})[H.ROOT];
  const prior=structuredClone(fresh);
  prior.coverage.revision--;
  for(const key of Object.keys(prior.records)){
   prior.records[key].revision--;
   prior.current[key].revision--;
  }
  prior.current.s.complete=false;
  a.deepEqual(prior,previous);
  tx.write(H.ROOT,fresh);
  return fresh;
 });
}
for(const operation of ['delete','cancel'])test(operation+' pierde acuse, regenera bajo exclusión, reabre y recupera sin retirar otra vez',async t=>{
 const options={after(){delete options.after;throw Error('Respuesta perdida tras COMMIT');}};
 const f=await fixture(t,operation,options);
 a.equal((await f.send()).status,503);
 const proof=f.db.one(f.body.id);
 a.equal(f.db.point(flag),false);
 f.restart();
 const fresh=rebuild(f);
 a.equal(fresh.coverage.revision,2);
 a.equal(fresh.current.s.complete,true);
 a.equal(fresh.records.s.paymentHistory.paidAmount,20);
 const after=f.db.load();
 f.restart();
 a.deepEqual(await f.resolve(),{status:200,result:{ok:true,status:'confirmed'}});
 a.equal((await f.send()).result.committed,true);
 a.equal((await f.send({...f.body,orderKey:'another'})).status,409);
 a.equal((await f.send({id:f.body.id,digest:digest({})},query)).status,409);
 a.throws(()=>rebuild(f));
 a.deepEqual(f.db.load(),after);
 a.deepEqual(f.db.one(f.body.id),proof);
 a.equal(f.db.count(),1);
});
test('No reconstruir con una venta cambiada, índice incompleto, otro retiro o un false anterior',async t=>{
 const f=await fixture(t,'delete');
 a.equal((await f.send()).status,200);
 for(const [p,v] of [['sisventas/ventas/s/totalPagado',25],[I.COVERAGE_PATH+'/sequence',2],
  [H.ROOT+'/current/other/complete',false],['sisventas/pagos/initial/monto',25]]){
  const old=f.db.point(p);
  f.db.mutate(p,v);
  const before=f.db.load();
  a.throws(()=>rebuild(f));
  a.deepEqual(f.db.load(),before);
  f.db.mutate(p,old);
 }
 const g=await fixture(t,'delete');
 g.db.mutate(flag,false);
 a.equal((await g.send()).status,200);
 a.throws(()=>rebuild(g));
 a.equal(g.db.point(flag),false);
});
test('Sin vínculo a venta no se modifica el historial',async t=>{
 const f=await fixture(t,'delete',{unlinked:true});
 const before=f.db.point(H.ROOT);
 const out=await f.send();
 a.equal(out.status,200,JSON.stringify(out));
 a.deepEqual(f.db.point(H.ROOT),before);
 a.deepEqual(f.db.one(f.body.id).retired,{});
});
test('Resolver antes de recibir la solicitud cancela el intento, incluso tras reiniciar',async t=>{
 const f=await fixture(t,'delete');
 const old=f.db.load();
 const r=await f.resolve();
 a.deepEqual(r,{status:200,result:{ok:true,status:'rejected'}});
 f.restart();
 a.notEqual((await f.send()).status,200);
 a.deepEqual(await f.resolve(),r);
 a.deepEqual(f.db.point('sisventas'),old.sisventas);
 a.equal(f.db.point(flag),true);
 a.equal(f.db.count(),1);
});
test('Rollback completo tras insertar la constancia y antes de confirmar',async t=>{
 let hit=false;
 const f=await fixture(t,'cancel',{inside(){hit=true;throw Error('Interrupción');}});
 const old=f.db.load();
 a.equal((await f.send()).status,503);
 a.ok(hit);
 f.restart();
 a.deepEqual(f.db.load(),old);
 a.equal(f.db.count(),0);
});
test('La segunda conexión cambia permiso, stock, corte, historial o bloqueo antes del commit',async t=>{
 const opts={},f=await fixture(t,'delete',opts);
 for(const [p,v] of [['sv_permisos/admin/indiceRevision',2],['sisventas/inventario_operativo/p/general',8],
  ['sv_purchase_protocol/config/paymentHistorySession','demo-distinta'],[H.ROOT+'/current/s/revision',9],
  ['sv_labor_guard',{fence:'someone'}],['sv_access_resets/u/required',true]]){
  const old=f.db.point(p);
  let concurrent;
  opts.beforeWrite=db=>{db.mutate(p,v);concurrent=db.load();};
  a.equal((await f.send()).status,409,p);
  a.deepEqual(f.db.load(),concurrent,p);
  a.equal(f.db.count(),0);
  f.db.mutate(p,old);
 }
});
test('Dos borrados simultáneos de la misma orden sólo producen un compromiso',async t=>{
 const f=await fixture(t,'delete');
 const results=await Promise.all([f.send(),f.send({...f.body,id:'another-attempt'})]);
 a.deepEqual(results.map(r=>r.status).sort(),[200,409]);
 a.equal(f.db.count(),1);
 a.equal(f.db.point(flag),false);
 a.equal(f.db.point('sisventas/inventario_operativo/p/enCompra'),0);
});
test('Se mantiene la política activa de coste y se rechaza anular una recepción con revisión física',async t=>{
 const f=await fixture(t,'cancel');
 for(const [p,v,status] of [['sv_permisos/admin/indiceModulos/detalle',false,403],
  ['sisventas/inventario_operativo/p/stockFlowRevision',1,409]]){
  const old=f.db.point(p);
  f.db.mutate(p,v);
  const before=f.db.load();
  a.equal((await f.send()).status,status);
  a.deepEqual(f.db.load(),before);
  a.equal(f.db.count(),0);
  f.db.mutate(p,old);
 }
});
test('El cuerpo no habilita opciones y una sesión retirada no accede al comprobante',async t=>{
 const opts={},f=await fixture(t,'delete',opts);
 a.equal((await f.send({...f.body,salePaymentHistory:false})).status,400);
 a.equal((await f.send(f.body,undefined,'wrong')).status,401);
 a.equal(f.db.count(),0);
 a.equal((await f.send()).status,200);
 const saved=f.db.load();
 opts.session={...session,uid:'v'};
 a.equal((await f.resolve()).status,403);
 opts.session=session;
 opts.denied=true;
 a.equal((await f.resolve()).status,403);
 opts.denied=false;
 a.deepEqual(f.db.load(),saved);
 f.db.mutate('sv_permisos/admin/acciones/ordenes/eliminar',false);
 a.equal((await f.resolve()).status,403);
 a.equal(f.db.count(),1);
});
test('Un comprobante ausente o alterado no se reconstituye ni genera otra baja',async t=>{
 const f=await fixture(t,'delete');
 a.equal((await f.send()).status,200);
 const p=receipt+f.body.id,r=f.db.point(p);
 for(const value of [null,{...r,fence:'alterado'}]){
  f.db.mutate(p,value);
  const before=f.db.load();
  a.equal((await f.resolve()).status,409);
  a.equal((await f.send()).status,409);
  a.deepEqual(f.db.load(),before);
  a.equal(f.db.count(),1);
 }
});

test('La configuración de otra base, una venta distinta o una revisión incompleta no autorizan guardar',async t=>{
 const f=await fixture(t,'delete');
 for(const [p,v] of [['sv_purchase_protocol/config/paymentHistorySession','demo-otrohost'],
  ['sisventas/config/stockFlow/cutId','other'],[H.ROOT+'/coverage/ready',false],
  [H.ROOT+'/current/s/saleId','V-anterior'],[H.ROOT+'/current/s/conversionId','old-cycle'],
  [H.ROOT+'/current/s',null],[H.ROOT+'/current/s/revision',9],['sv_purchase_requests/'+f.body.id,{otro:true}]]){
  const old=f.db.point(p);
  f.db.mutate(p,v);
  const before=f.db.load();
  a.equal((await f.send()).status,409,p);
  a.deepEqual(f.db.load(),before);
  a.equal(f.db.count(),0);
  f.db.mutate(p,old);
 }
});
test('Revalidación de la consulta en una segunda conexión y de la sesión antes de confirmar',async t=>{
 const opts={},f=await fixture(t,'delete',opts);
 opts.beforeWrite=()=>{opts.session={...session,uid:'v'};};
 a.equal((await f.send()).status,403);
 a.equal(f.db.count(),0);
 a.equal(f.db.point(flag),true);
 delete opts.beforeWrite;
 delete opts.session;
 a.equal((await f.send()).status,200);
 opts.beforeWrite=db=>{db.mutate('sv_permisos/admin/indiceRevision',2);};
 a.equal((await f.resolve()).status,409);
 a.equal(f.db.count(),1);
 a.equal(f.db.point(flag),false);
});
