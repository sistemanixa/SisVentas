'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {originalAuthor}=require('../cotizador/commercial-ownership');
const window={currentUserUid:'creator',currentRole:'vendedor',currentUser:'Original'};
for(const path of ['js/core/commercial-ownership.js','js/modules/commercial-document-controls.js']){
 vm.runInNewContext(fs.readFileSync(require.resolve('../'+path),'utf8'),{window,document:new EventTarget()});
}
function convert(p){
 return window.SVCommercialDocument.conversion(p,{id:'V1',presupuestoFbKey:'budget'},{uid:'operator',nombre:'Operador'},123456);
}
test('Alta directa y operador de conversión son identidades separadas',()=>{
 const p=window.SVCommercialOwnership.stamp({id:'P1',ts:123});
 a.equal(p.creadorOriginalUid,'creator');
 const {venta,event}=convert({...p,responsableUid:'assigned'});
 a.equal(venta.creadorOriginalUid,'creator');
 a.equal(venta.responsableUid,'assigned');
 a.equal(event.actorUid,'operator');
});
test('Empleado heredado puede aparecer en los dos comprobantes sin prueba independiente',()=>{
 const p={id:'P1',empleadoUid:'employee',responsableUid:'assigned'};
 const {venta,event}=convert(p);
 a.equal(venta.creadorOriginalUid,'employee');
 a.equal(event.creadorOriginalUid,'employee');
 a.equal(originalAuthor(venta,'ventas',{budget:p}).uid,'employee');
});
test('La conversión no conserva el desacuerdo entre UID de origen',()=>{
 const p={id:'P1',creadorOriginalUid:'first',creadaPorUid:'second'};
 const {venta,event}=convert(p);
 a.equal(venta.creadorOriginalUid,'first');
 a.equal(event.creadorOriginalUid,'first');
 a.equal(venta.creadaPorUid,undefined);
});
test('El nombre de autor no aporta UID',()=>{
 const {venta,event}=convert({id:'P1',creadaPor:'Original'});
 a.equal(venta.creadorOriginalUid,'');a.equal(event.creadorOriginalUid,'');
});
