'use strict';
const a=require('node:assert/strict'),{test}=require('node:test'),vm=require('node:vm');
const {functionSource}=require('./helpers/app-functions.cjs');
const src=require('./helpers/active-app').readActiveApp().source.replaceAll('\r','');
const start=src.indexOf('var materiales = [];\n    var materialesDerivados = false;'),end=src.indexOf('var indicesMostrados',start);
a.ok(start>=0&&end>start);
const path='sisventas/ordenes_trabajo/O';
function fixture(){
 const service={cod:'SRV',desc:'Mano de obra',qty:1,punit:100,sub:100,disc:0,costoUnitarioCompra:12};
 const db={ot:{id:'OT1',ventaFbKey:'S',ventaId:'V1',estado:'completada',audit:[]},
 sale:{id:'V1',items:[service],subtotal:100,iva:21,conIva:true,total:121,estadoPago:'pendiente_pago',audit:[]},
 pagos:{p:{ventaFbKey:'otra',monto:10}},stock:{P:{general:8,revision:3}}};
 const calls=[];
 function open(){
  const local={...structuredClone(db.sale),fbKey:'S'};
  const c={ot:{...structuredClone(db.ot),fbKey:'O'},prodData:{srv:{codigo:'SRV',esManoDeObra:true},P:{codigo:'P'}},
   origenOT:'venta',otBuscarVentaOrigen:()=>local,otPuedeCorregirProductos:()=>true,
   currentRole:'admin',currentUser:'QA',svFechaLocalISO:()=> '2026-12-16',
   _svMontoPagadoVenta:v=>Number(v.totalPagado||0),FB_PATHS:{ordenesTrabajo:'sisventas/ordenes_trabajo'},
   _otCarritoAdicional:[{pid:'P',codigo:'P',nombre:'Cable',cantidad:2,precio:20,correccionMaterialId:'mfix_qa'}],
   fbDB:{},fbRef:(_,p)=>p,fbGet:async p=>({val:()=>structuredClone(({[path]:db.ot,'sisventas/ventas/S':db.sale})[p])}),
   SVSaleWriter:{async commit(plan){
    calls.push(plan);a.equal(plan.key,'S');a.deepEqual(plan.baseline,db.sale);a.deepEqual(plan.relatedBaselines[path],db.ot);
    a.deepEqual(Object.keys(plan.related).sort(),[path+'/audit',path+'/materiales']);
    a.deepEqual(Object.keys(plan.record).sort(),['audit','descuento','items','iva','subtotal','total']);
    Object.assign(db.sale,structuredClone(plan.record));
    for(const k of ['audit','materiales'])db.ot[k]=structuredClone(plan.related[path+'/'+k]);
   }}};
  c.window=c;vm.createContext(c);
  for(const f of ['otNormalizarMateriales','otEstaCerrada','otEstadoNormalizado','otMaterialesConAdicionales','otItemsCorreccionCerrada','_redondearPrecioActual','spVentaTieneDefinicionComercial','otOriginalesDeConfirmacion','_svCargaOperacion_otGuardarCorreccionProductos'])vm.runInContext(functionSource(f),c);
  vm.runInContext(src.slice(start,end),c);
  return {shown:Array.from(c.materialesFiltrados,m=>m.cod),save:()=>c._svCargaOperacion_otGuardarCorreccionProductos(c.ot,c.otMaterialesConAdicionales(c.ot,'original',local),'Adicional',null,{adicional:true})};
 }
 return {db,calls,open};
}
test('OT completada de servicio: primer producto y reapertura',async()=>{
 const {db,calls,open}=fixture(),before=structuredClone(db),first=open();
 a.deepEqual(first.shown,[]);a.deepEqual(db,before);await first.save();
 a.equal(calls.length,1);a.deepEqual(db.ot.materiales.map(m=>m.cod),['P']);
 const [m]=db.ot.materiales;a.deepEqual([m.qty,m.entregada,m.instalada],[2,0,0]);
 a.equal(db.ot.estado,'completada');a.deepEqual(db.sale.items[0],before.sale.items[0]);a.equal(db.sale.items.length,2);
 a.equal(db.sale.items[1].correccionMaterialId,m.correccionMaterialId);
 a.deepEqual([db.sale.subtotal,db.sale.iva,db.sale.total],[140,29.4,169.4]);
 a.deepEqual(db.pagos,before.pagos);a.deepEqual(db.stock,before.stock);
 const stored=structuredClone(db);a.deepEqual(open().shown,['P']);a.deepEqual(db,stored);a.equal(calls.length,1);
});
test('material agregado por otro operador permanece intacto',async()=>{
 const {db,calls,open}=fixture(),first=open();
 db.ot.materiales=[{cod:'B',qty:1,vendida:1}];db.ot.audit.push({accion:'Otro operador'});
 const changed=structuredClone(db);await a.rejects(first.save(),/La OT cambió/);
 a.deepEqual(db,changed);a.equal(calls.length,0);
});
test('pago posterior a apertura impide cambiar la venta',async()=>{
 const {db,calls,open}=fixture(),first=open();
 db.pagos.p2={ventaFbKey:'S',monto:20};Object.assign(db.sale,{estadoPago:'seniado',totalPagado:20});
 const changed=structuredClone(db);await a.rejects(first.save(),/venta tiene cobros/i);
 a.deepEqual(db,changed);a.equal(calls.length,0);
});
