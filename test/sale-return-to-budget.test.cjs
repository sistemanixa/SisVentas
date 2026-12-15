'use strict';const {test}=require('node:test'),assert=require('node:assert/strict'),R=require('../cotizador/sale-return-to-budget'),P=require('../cotizador/payment-membership-index'),{digest}=require('../cotizador/labor-guard');
const Transition=require('../js/core/sale-budget-transition.v1.js');
function fixture(){const sale={id:'V-FICTICIA-1',cliente:'Persona ficticia',items:[{codigo:'P',qty:1,punit:100,sub:100,costoUnitarioCompra:20}],subtotal:100,descuento:0,descuentoGeneral:0,conIva:true,iva:21,total:121},list={numero:'L',ventaFbKey:'s',estado:'preparacion',items:[{codigo:'P',cantidadComprar:1}]},budget={...Transition.toBudget(sale,{sourceFormat:'sale'}),id:'PP-FICTICIO',ventaOrigenFbKey:'s',ts:100},db={'sisventas/ventas/s':sale,'sv_chat_roles/u':{rol:'admin',activo:true},'sv_permisos/admin':{indiceVersion:2,acciones:{ventas:{moverPresupuesto:true}}}},patch={'sisventas/ventas/s':null,'sisventas/presupuestos/b':budget,'sisventas/listas_materiales/l':{...list,estado:'cancelada',exteriorCanceladoEn:100,ventaConvertidaPresupuesto:budget.id,canceladaPorUid:'u'}},checks=[],queries=[];Object.assign(db,P.buildIndex({},{generation:'fixture-generation',ready:true}).patch);const raw=async path=>{if(Object.hasOwn(db,path))return structuredClone(db[path]);const out={};for(const [key,value]of Object.entries(db))if(key.startsWith(path+'/')&&!key.slice(path.length+1).includes('/'))out[key.slice(path.length+1)]=structuredClone(value);return Object.keys(out).length?out:null;},query=async(path,field,value)=>{queries.push({path,field,value});return path==='sisventas/listas_materiales'&&field==='ventaFbKey'&&value==='s'?{l:structuredClone(list)}:{}};return {sale,list,budget,db,patch,checks,queries,raw,query,args:{actor:{uid:'u'},patch,raw,query,beforeCommit:fn=>checks.push(fn),digest}};}
test('return validates one atomic sale/budget change and preserves draft preparation as cancelled history',async()=>{const f=fixture(),before=JSON.stringify(f.db);await R.validate(f.args);assert.equal(f.checks.length,1);await f.checks[0]({readFresh:f.raw,queryFresh:f.query});assert.equal(JSON.stringify(f.db),before);assert.ok(f.queries.every(q=>q.path!=='sisventas/pagos'));assert.equal(f.patch['sisventas/listas_materiales/l'].items[0].codigo,'P');});
test('cost, total or extra deletion cannot enter the return transaction',async()=>{for(const change of ['cost','total','payment']){const f=fixture();if(change==='cost')f.budget.items[0].costoUnitarioCompra=0;if(change==='total')f.budget.total=1;if(change==='payment')f.patch['sisventas/pagos/p']=null;await assert.rejects(R.validate(f.args));}});
test('a received order, an OT, calendar activity or reserved stock blocks conversion without deleting',async()=>{for(const domain of ['ordenes_trabajo','agenda','ordenes','stock']){const f=fixture();if(domain==='stock')f.list.stockExistenteReservado=true;else{const q=f.query;f.args.query=async(...args)=>args[0]==='sisventas/'+domain?{linked:{ventaFbKey:'s'}}:q(...args);}await assert.rejects(R.validate(f.args));assert.equal(f.db['sisventas/ventas/s'].total,121);}});
test('payment lookup uses the complete membership index, including old numeric references',async()=>{const f=fixture(),payment={venta:'ANTIGUA-1',monto:1};Object.assign(f.db,P.buildIndex({p:payment},{generation:'fixture-generation',ready:true}).patch);f.db['sisventas/pagos/p']=payment;await assert.rejects(R.validate(f.args),/cobros/);});
test('new linked activity or revoked permission before commit aborts the entire return',async()=>{for(const changed of ['activity','permission']){const f=fixture();await R.validate(f.args);if(changed==='permission')f.db['sv_permisos/admin'].acciones.ventas.moverPresupuesto=false;await assert.rejects(f.checks[0]({readFresh:f.raw,queryFresh:async(...args)=>changed==='activity'&&args[0]==='sisventas/agenda'?{late:{ventaFbKey:'s'}}:f.query(...args)}));}});
test('ordinary writes do not trigger relationship queries',async()=>{await R.validate({actor:{uid:'u'},patch:{'sisventas/gastos/g':{monto:10}},raw:()=>assert.fail('unnecessary read'),query:()=>assert.fail('unnecessary query')});});
test('legacy payload without canonical metadata rejects before any final commit check',async()=>{const f=fixture();delete f.budget.transicionEconomica;await assert.rejects(R.validate(f.args),/metadatos económicos/);assert.equal(f.checks.length,0);assert.equal(f.db['sisventas/ventas/s'].total,121);assert.equal(f.db['sisventas/presupuestos/b'],undefined);});
test('return protects embedded and undetailed historical payments, including cancelled history',async()=>{
 for(const values of [{totalPagado:1},{pagado:1},{montoPagado:1},{pagos:[{monto:1}]},{pagos:{p:{monto:1,anulado:true}}},{estadoInst:'instalado'},{totalPagado:'invalid'}]){const f=fixture();Object.assign(f.sale,values);await assert.rejects(R.validate(f.args),/actividad/);}
 assert.equal(!!R.hasFlow({totalPagado:0,pagos:[],estadoInst:'pendiente_inst'}),false);
});
test('explicit return purpose cannot be used as a general absent-record read or unrelated deletion',()=>{
 const f=fixture(),budgetPath='sisventas/presupuestos/desde_venta_s',body={purpose:R.PURPOSE,kind:'atomic',value:{'sisventas/ventas/s':null,[budgetPath]:f.budget},expectedHashes:{[budgetPath]:digest(null)}};
 assert.deepEqual(R.describe(body),{salePath:'sisventas/ventas/s',budgetPath});
 for(const change of ['destination','hash','source','extra']){const forged=structuredClone(body);if(change==='destination'){forged.value['sisventas/presupuestos/another']=forged.value[budgetPath];delete forged.value[budgetPath];}if(change==='hash')forged.expectedHashes[budgetPath]=digest({});if(change==='source')forged.value['sisventas/ventas/s']={total:100};if(change==='extra')forged.value['sisventas/ctaemp/private']=null;assert.throws(()=>R.describe(forged));}
});

test('reopens the linked original, preserves its figures and rejects a duplicate or edited history',async()=>{
 const f=fixture(),salePath='sisventas/ventas/s',budgetPath='sisventas/presupuestos/original';
 Object.assign(f.sale,{presupuestoFbKey:'original',pptoOrigen:'PP-DEMO'});
 const original={id:'PP-DEMO',numero:'PP-DEMO',estado:'convertido',ventaFbKey:'s',ventaGeneradaId:f.sale.id,items:[{codigo:'P',qty:1,punit:100}],total:121,iva:21,descuento:0,audit:[{accion:'Creado'},{accion:'Convertido'}],ts:50};
 f.db[budgetPath]=original;
 delete f.patch['sisventas/presupuestos/b'];
 f.patch[budgetPath]=Transition.reopenOriginal(f.sale,original,'s','u',100);
 f.patch['sisventas/listas_materiales/l'].ventaConvertidaPresupuesto='PP-DEMO';
 const request={kind:'atomic',purpose:R.PURPOSE,value:f.patch,expectedHashes:{[salePath]:digest(f.sale),[budgetPath]:digest(original)}};
 assert.equal(R.describe(request).reopen,true);
 await R.validate(f.args);
 assert.equal(f.patch[budgetPath].id,'PP-DEMO');
 assert.equal(f.patch[budgetPath].ts,50);
 assert.deepEqual(f.patch[budgetPath].items,original.items);
 assert.deepEqual(f.patch[budgetPath].audit.slice(0,-1),original.audit);
 for(const tampering of [{total:100},{id:'PP-DUPLICADO'},{audit:[]}]){
  await assert.rejects(R.validate({...f.args,patch:{...f.patch,[budgetPath]:{...f.patch[budgetPath],...tampering}}}));
 }
 f.db[budgetPath]=f.patch[budgetPath];
 await assert.rejects(R.validate(f.args),/vínculo/);
});
test('annulling an origin budget on administrative deletion is not a return to budget',async()=>{
 const actor={mode:'user',operation:'sale-delete',financialAction:'ventas.eliminar',role:'admin'};
 const budget={ventaOrigenFbKey:'s',ventaRetiradaFbKey:'s',ventaRetiradaTipo:'eliminada',anulado:true,estado:'anulado'};
 const check=(a,b)=>R.validate({actor:a,patch:{'sisventas/ventas/s':null,'sisventas/presupuestos/b':b},raw:async path=>path==='sisventas/ventas/s'?{otId:'OT-test'}:null});
 await check(actor,budget);
 for(const change of [{estado:'borrador'},{anulado:false},{ventaRetiradaFbKey:'other'},{ventaRetiradaTipo:'devuelta'}])await assert.rejects(check(actor,{...budget,...change}),/actividad/);
 for(const change of [{role:'otro'},{operation:'sale-return-to-budget'},{financialAction:'ventas.moverPresupuesto'},{mode:'command'}])await assert.rejects(check({...actor,...change},budget),/actividad/);
});
