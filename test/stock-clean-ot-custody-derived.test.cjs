'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const model=require('../js/core/stock-clean.v1');
const {build}=require('../js/core/stock-clean-ot-patch.v1');
const {custody}=require('../cotizador/ot-lifecycle-model');
const base='sisventas/ordenes_trabajo/ot/',mirror='sisventas/listados_resumen/ordenes_trabajo/ot/';
const row={productoKey:'p',vendida:2,entregada:2,instalada:0,custodiaActiva:true,custodiaClasificada:false};
function run(target,materiales=[row],opts={}){
 const original={materiales,stockFlowRevision:2,_svListRevision:5,custodiaRendida:true,custodiaRendidaPor:'Anterior'};
 const prior=structuredClone(original),next=structuredClone(original);
 const authority={uid:'u',role:'admin',permissionRevision:4,accessVersion:null};
 const patch=build({model,original,authority,kind:'custody',operationId:'op',otKey:'ot',cutId:'cut',inventory:{},
  actorName:'Ana',at:1000,lines:[{rowKey:'0',productKey:'p',target:{instalada:0,devueltaPendiente:0,enTecnico:0,danada:0,faltante:0,...target}}],...opts});
 a.deepEqual(original,prior);
 for(const [path,value] of Object.entries(patch)){
  if(path.startsWith(mirror)){a.ok(Object.hasOwn(patch,base+path.slice(mirror.length)));continue;}
  a.ok(path.startsWith(base),path);
  const field=path.slice(base.length);
  a.deepEqual(patch[mirror+field],value);
  const keys=field.split('/'),last=keys.pop();
  keys.reduce((o,k)=>o[k],next)[last]=value;
 }
 a.deepEqual(next.stockTransition.authority,authority);
 a.equal(next._svListRevision,6);
 return next;
}
test('rendición completa con fila previa y servicio, autor y espejo',()=>{
 const ot=run({instalada:2},[row,{...row,productoKey:'q',instalada:2,custodiaClasificada:true},{esManoDeObra:true,vendida:1}]);
 a.equal(ot.custodiaRendida,true);
 a.equal(ot.custodiaRendidaPor,'Ana');
 a.equal(ot.custodiaRendidaEn,1000);
 a.equal(ot.materiales[0].estadoCustodia,'instalado');
 a.deepEqual(custody(ot),{physical:2,pending:false});
});
test('clasificación parcial, entrega parcial y otra fila sin entregar impiden rendición total',()=>{
 for(const [rows,n,done] of [[[row],1,false],[[{...row,vendida:3}],2,true],[[row,{...row,productoKey:'q',entregada:0}],2,true]]){
  const ot=run({instalada:n},rows);
  a.equal(ot.materiales[0].custodiaClasificada,done);
  a.equal(ot.custodiaRendida,false);
  a.equal(ot.custodiaRendidaPor,'Anterior');
  a.throws(()=>custody(ot));
 }
});
for(const [field,state] of Object.entries({devueltaPendiente:'devolucion_pendiente',enTecnico:'en_tecnico',danada:'incidencia',faltante:'incidencia'})){
 test(field+' clasificada conserva observación sin mover saldo',()=>{
  const ot=run({instalada:1,[field]:1});
  a.equal(ot.materiales[0].estadoCustodia,state);
  a.equal(ot.materiales[0].custodiaClasificada,true);
  a.deepEqual(custody(ot),{physical:1,pending:true});
 });
}
test('suma decimal exacta de devolución física e instalación',()=>{
 const ot=run({instalada:0.2},[{...row,vendida:0.3,entregada:0.3,devuelta:0.1}]);
 a.equal(ot.materiales[0].estadoCustodia,'rendido');
 a.equal(ot.custodiaRendida,true);
});
test('rechaza exceso, autor, sesión o fecha inválidos',()=>{
 a.throws(()=>run({instalada:2},[{...row,esManoDeObra:true}]));
 a.throws(()=>run({instalada:3}));
 for(const opts of [{actorName:' '},{at:null},{authority:null}])a.throws(()=>run({instalada:2},[row],opts));
});
for(const [installed,pending,quantity,expected] of [
 [0,1,1,'devuelto'],[2,1,1,'rendido'],[0,2,1,'devolucion_pendiente']
])test('recepción física clasificada conserva detalle y resumen '+expected,()=>{
 const original=run({instalada:installed,devueltaPendiente:pending},
  [{...row,vendida:5,entregada:installed+pending,devuelta:0,devueltaPendiente:0}]);
 const prior=structuredClone(original);
 const patch=build({model,original,authority:{uid:'u',role:'admin',permissionRevision:4,accessVersion:null},
  kind:'returnReceived',operationId:'physical',otKey:'ot',cutId:'cut',inventory:{p:{general:0,stockFlowRevision:1}},
  lines:[{rowKey:'0',productKey:'p',quantity}]});
 for(const prefix of [base,mirror]){
  const p=prefix+'materiales/0/';
  a.equal(patch[p+'devueltaPendiente'],pending-quantity);
  a.equal(patch[p+'devuelta'],quantity);
  a.equal(patch[p+'estadoCustodia']??original.materiales[0].estadoCustodia,expected);
  if(pending>quantity)a.equal(Object.hasOwn(patch,p+'estadoCustodia'),false);
 }
 a.equal(patch['sisventas/inventario_operativo/p/general'],quantity);
 a.deepEqual(original,prior);
});
