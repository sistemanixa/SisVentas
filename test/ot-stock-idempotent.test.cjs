const test=require('node:test'),assert=require('node:assert/strict'),{webcrypto}=require('node:crypto');
const Stock=require('../js/modules/ot-stock-consumption.v1');
const {load}=require('./helpers/app-functions.cjs');
const inventory=()=>({general:8,reservado:5,consumido:0,asignaciones:{own:{reservado:2,consumido:0},other:{reservado:3,consumido:0}}});
const command=(over={})=>({before:0,target:1,revision:0,receipt:'r',allocation:'own',ot:'ot',...over});
test('consume reserva propia sin tocar reserva ajena ni general',()=>{const i=inventory(),r=Stock.plan(i,command());assert.equal(r.general,8);assert.equal(r.reservado,4);assert.equal(r.asignaciones.own.reservado,1);assert.deepEqual(r.asignaciones.other,i.asignaciones.other);assert.equal(i.consumido,0);});
test('sin reserva propia usa sólo general y conserva reserva ajena',()=>{const i=inventory();i.asignaciones.own.reservado=0;i.reservado=3;const r=Stock.plan(i,command());assert.equal(r.general,7);assert.equal(r.reservado,3);assert.equal(r.asignaciones.other.reservado,3);assert.equal(r.consumido,1);});
test('combina reserva propia y general para un adicional',()=>{const r=Stock.plan(inventory(),command({target:4}));assert.equal(r.general,6);assert.equal(r.reservado,3);assert.equal(r.consumido,4);});
test('faltante rechaza todo sin consumir reservas ajenas',()=>{const i=inventory();i.general=0;i.asignaciones.own.reservado=0;const before=structuredClone(i);assert.throws(()=>Stock.plan(i,command()),/insuficiente/);assert.deepEqual(i,before);});
test('repetir comando confirmado no duplica consumo',()=>{const first=Stock.plan(inventory(),command());assert.deepEqual(Stock.plan(first,command()),first);});
test('reintento con cantidad distinta no cambia el comando aplicado',()=>{const first=Stock.plan(inventory(),command());assert.throws(()=>Stock.plan(first,command({target:2})),/cambió/);});
test('revisión siguiente permite aumentar sin duplicar lo anterior',()=>{const first=Stock.plan(inventory(),command()),next=Stock.plan(first,command({before:1,target:2,revision:1}));assert.equal(next.consumido,2);assert.equal(next.rendicionesOT.r.revision,2);});
test('reintento antiguo después de una corrección es rechazado',()=>{const first=Stock.plan(inventory(),command()),next=Stock.plan(first,command({before:1,target:0,revision:1}));assert.throws(()=>Stock.plan(next,command()),/cambió/);});
test('corregir instalación vuelve a reserva propia hasta recepción del depósito',()=>{const i=inventory();i.asignaciones.own.reservado=0;i.reservado=3;const first=Stock.plan(i,command()),r=Stock.plan(first,command({before:1,target:0,revision:1}));assert.equal(r.general,7);assert.equal(r.reservado,4);assert.equal(r.asignaciones.own.reservado,1);assert.equal(r.consumido,0);});
test('histórico instalado sin consumo comprobable no se inventa',()=>{assert.throws(()=>Stock.plan(inventory(),command({before:1,target:0})),/verificable/);});
test('histórico verificado puede corregirse sin tocar otra venta',()=>{const i=inventory();i.consumido=2;i.asignaciones.own.consumido=2;const r=Stock.plan(i,command({before:2,target:1,legacyTotal:2}));assert.equal(r.consumido,1);assert.equal(r.asignaciones.own.reservado,3);assert.deepEqual(r.asignaciones.other,i.asignaciones.other);});
for(const value of [NaN,Infinity,-1,'mal'])test('rechaza cantidad inválida '+value,()=>assert.throws(()=>Stock.plan(inventory(),command({target:value})),/inválida/));
test('recibo pertenece a su OT y venta',()=>{const first=Stock.plan(inventory(),command());assert.throws(()=>Stock.plan(first,command({allocation:'other'})),/identidad/);});
function runtime(){let inv=inventory(),calls=0;const w={fbDB:{},crypto:webcrypto,prodData:{p:{fbKey:'p',codigo:'M'}},fbRef:(_,p)=>p,fbRunTransaction:async(_,fn)=>{calls++;inv=fn(inv);return {committed:true};}};return {w,inv:()=>inv,calls:()=>calls};}
test('runtime reintenta después de perder guardado OT sin repetir inventario',async()=>{const x=runtime(),original={cod:'M',instalada:0},ot={fbKey:'ot',ventaFbKey:'own',materiales:[]};const first={cod:'M',instalada:1};ot.materiales=[first];await Stock.sync(x.w,ot,original,first);const retry={cod:'M',instalada:1};ot.materiales=[retry];await Stock.sync(x.w,ot,original,retry);assert.equal(x.inv().consumido,1);assert.equal(retry.stockRevision,1);assert.equal(first.stockRegistro,retry.stockRegistro);});
test('material nueva venta usa la reserva de ese destino',async()=>{const x=runtime(),m={cod:'M',instalada:1,destinoVenta:'nueva',ventaDestinoFbKey:'other'},ot={fbKey:'ot',ventaFbKey:'own',materiales:[m]};await Stock.sync(x.w,ot,{instalada:0},m);assert.equal(x.inv().asignaciones.other.reservado,2);assert.equal(x.inv().asignaciones.own.reservado,2);});
test('no confirma instalación cuando falta Firebase o producto',async()=>{await assert.rejects(Stock.sync({}, {id:'ot'},{instalada:0},{instalada:1}),/disponible/);const x=runtime();x.w.prodData={};await assert.rejects(Stock.sync(x.w,{id:'ot',materiales:[]},{instalada:0},{cod:'M',instalada:1}),/producto/);assert.equal(x.calls(),0);});

test('adicional original se documenta pendiente antes de los protocolos de entrega e instalación',()=>{const c={window:{},_otCarritoAdicional:[{codigo:'M',nombre:'Magnético',cantidad:2,precio:10}],svFechaLocalISO:()=> '2026-10-27',currentUser:'Ficticio',_redondearPrecioActual:x=>x};load(c,['otEstadoNormalizado','otEstaCerrada','otMaterialesConAdicionales']);const m=c.otMaterialesConAdicionales({materiales:[]},'original',{fbKey:'own'})[0];assert.equal(m.instalada,0);assert.equal(m.entregada,0);assert.equal(m.vendida,2);assert.equal(m.stockPendiente,undefined);assert.equal(m.stockBaseInstalada,undefined);assert.equal(m.custodiaActiva,false);});

test('agregar el mismo SKU conserva RAW la rendición previa y crea un renglón pendiente independiente',()=>{const old={cod:'M',adicionalOT:true,destinoVenta:'original',vendida:2,entregada:2,instalada:1,enTecnico:1,stockRevision:3};const c={window:{},_otCarritoAdicional:[{codigo:'M',nombre:'Magnético',cantidad:1,precio:10}],svFechaLocalISO:()=> '2026-10-27',currentUser:'Ficticio',_redondearPrecioActual:x=>x};load(c,['otEstadoNormalizado','otEstaCerrada','otMaterialesConAdicionales']);const rows=c.otMaterialesConAdicionales({materiales:[old]},'original',{fbKey:'own'});assert.equal(rows.length,2);assert.equal(JSON.stringify(rows[0]),JSON.stringify(old));assert.equal(rows[1].instalada,0);assert.equal(rows[1].entregada,0);assert.equal(rows[1].qty,1);assert.equal(rows[1].stockBaseInstalada,undefined);});

test('adicional nuevo no toma la reserva del material original de la misma venta',()=>{const i=inventory(),r=Stock.plan(i,command({additional:true}));assert.equal(r.general,7);assert.equal(r.reservado,5);assert.equal(r.asignaciones.own.reservado,2);});
test('adicional reinstalado utiliza únicamente su reserva devuelta',()=>{const first=Stock.plan(inventory(),command({additional:true})),reversed=Stock.plan(first,command({before:1,target:0,revision:1,additional:true})),again=Stock.plan(reversed,command({before:0,target:1,revision:2,additional:true}));assert.equal(again.general,7);assert.equal(again.reservado,5);assert.equal(again.consumido,1);});

test('servicios adicionales no crean consumo físico',()=>{const c={window:{otCustodiaEsMaterialControlable:()=>false},_otCarritoAdicional:[{codigo:'MO',nombre:'Instalación',cantidad:1,precio:10}],svFechaLocalISO:()=> '2026-10-27',currentUser:'Ficticio',_redondearPrecioActual:x=>x};load(c,['otEstadoNormalizado','otEstaCerrada','otMaterialesConAdicionales']);const m=c.otMaterialesConAdicionales({materiales:[]},'original',{fbKey:'own'})[0];assert.equal(m.stockPendiente,undefined);assert.equal(m.custodiaActiva,false);assert.equal(m.instalada,0);assert.equal(m.sub,10);});
const Adapter=require('../js/core/stock-clean-ot-adapter.v1');
const Lists=require('../js/core/record-list-model');
function devolucion(){
 const stock={general:7,stockFlowRevision:3,_svReadRevision:5,_svReadOperation:'prev'};
 const ot={id:'OT-1',eliminado:true,stockFlowRevision:2,_svListRevision:4,_svListOperation:'old',
  materiales:{0:{productoKey:'p',vendida:1,entregada:1,instalada:0,devueltaPendiente:1,devuelta:0,adicional:true,costo:25},
              1:{productoKey:'q',vendida:2,entregada:2,instalada:1,devueltaPendiente:1}}};
 const db={sisventas:{config:{stockFlow:{ready:true,schema:1,cutId:'cut'}},
  productos:{p:{unidad:'Unidad',service:false}},ordenes_trabajo:{ot,otra:structuredClone(ot)},
  inventario_operativo:{p:stock,q:structuredClone(stock)},
  compras_resumen:{inventario_operativo:{p:structuredClone(stock),q:structuredClone(stock)}},
  listados_resumen:{ordenes_trabajo:{ot:Lists.summary('ordenes_trabajo',ot)}}}};
 const actor={uid:'demo',role:'admin',permissionRevision:2,accessVersion:null,name:'Ficticio'};
 let writes=0,seq=0,revision=2;
 const adapter=Adapter.create({capture:()=>actor,current:a=>a.permissionRevision===revision,
  operationId:()=> 'recibir_'+(++seq),now:()=>1000,isService:(_,p)=>p.service,
  readFresh:async path=>structuredClone(path.split('/').reduce((v,k)=>v?.[k],db)??null),
  update:async patch=>{
   writes++;
   for(const [path,value] of Object.entries(patch)){
    const parts=path.split('/'),last=parts.pop();
    const parent=parts.reduce((v,k)=>v[k]??={},db);
    parent[last]=structuredClone(value);
   }
  }});
 const lines=[{rowKey:'0',productKey:'p',quantity:1}];
 return {data:db.sisventas,writes:()=>writes,revoke:()=>revision++,
  prepare:(expectedRevision=2)=>adapter.prepare({otKey:'ot',kind:'returnReceived',expectedRevision}),
  save:handle=>adapter.save(handle,lines)};
}
test('recepción de adicional archivado acredita una sola vez y aísla las demás filas y OT',async()=>{
 const f=devolucion(),db=f.data,before=structuredClone(db),handle=await f.prepare();
 assert.equal((await f.save(handle)).status,'committed');
 const after=structuredClone(db);
 assert.equal(db.inventario_operativo.p.general,8);
 assert.equal(db.inventario_operativo.p.stockFlowRevision,4);
 assert.equal(db.compras_resumen.inventario_operativo.p.general,8);
 const ot=db.ordenes_trabajo.ot;
 assert.equal(ot.materiales[0].devueltaPendiente,0);assert.equal(ot.materiales[0].devuelta,1);
 assert.equal(ot.materiales[0].costo,25);assert.equal(ot.eliminado,true);
 assert.deepEqual(ot.materiales[1],before.ordenes_trabajo.ot.materiales[1]);
 assert.deepEqual(db.ordenes_trabajo.otra,before.ordenes_trabajo.otra);
 assert.deepEqual(db.inventario_operativo.q,before.inventario_operativo.q);
 assert.deepEqual(db.compras_resumen.inventario_operativo.q,before.compras_resumen.inventario_operativo.q);
 await assert.rejects(f.save(handle),{code:'SV_STOCK_OT_REVIEW'});
 await assert.rejects(f.prepare(2),{code:'SV_STOCK_OT_REVIEW'});
 await assert.rejects(f.save(await f.prepare(3)),{code:'SV_STOCK_CLEAN_QUANTITY'});
 assert.equal(f.writes(),1);assert.deepEqual(db,after);
});
test('OT archivada conserva la custodia al preparar recepción y al perder vigencia el permiso',async()=>{
 const f=devolucion(),before=structuredClone(f.data),handle=await f.prepare();
 assert.equal(f.data.ordenes_trabajo.ot.materiales[0].devueltaPendiente,1);
 assert.deepEqual(f.data,before);
 f.revoke();
 await assert.rejects(f.save(handle),{code:'SV_STOCK_SESSION'});
 assert.equal(f.writes(),0);assert.deepEqual(f.data,before);
});
test('transacción con caché fría espera el valor del servidor antes de consumir',async()=>{const x=runtime(),tx=x.w.fbRunTransaction;x.w.fbRunTransaction=async(p,fn)=>{assert.equal(fn(null),null);return tx(p,fn);};const m={cod:'M',instalada:1},ot={fbKey:'ot',ventaFbKey:'own',materiales:[m]};await Stock.sync(x.w,ot,{instalada:0},m);assert.equal(x.inv().consumido,1);});
test('inventario inexistente nunca confirma una instalación sin consumo',async()=>{const x=runtime();x.w.fbRunTransaction=async(_,fn)=>({committed:fn(null)===null});const m={cod:'M',instalada:1};await assert.rejects(Stock.sync(x.w,{fbKey:'ot',ventaFbKey:'own',materiales:[m]},{instalada:0},m),/No se confirmó/);assert.equal(m.stockRevision,undefined);});
