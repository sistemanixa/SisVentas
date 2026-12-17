'use strict';
const test=require('node:test'),a=require('node:assert/strict'),{webcrypto}=require('node:crypto');
const Edit=require('../js/core/v4/client-address-edit'),M=require('../js/core/ot-fields-model');
const server=require('../cotizador/ot-fields-model');
const prior={fbKey:'c',id:'C',dir:'Uno'},next={...prior,dir:'Dos'};
const ot={estado:'pendiente',clienteFbKey:'c',dir:'Uno',ventaFbKey:'v',_svListRevision:7,_svListOperation:'ref',
 materiales:[{productoKey:'uno',entregada:2}],fotos:['f'],notas:'n',tsUltimaEdicion:123,usuarioUltimaEdicion:'Previo'};
function host(){
 const r={currentRole:'admin',currentUserUid:'u',fbAuth:{currentUser:{uid:'u'}},crypto:webcrypto,SVOTFieldsModel:M,
  permisoModulo:k=>k==='ordentrabajo',tienePermiso:k=>['ot.editar','ot.editarDatosAdministrativos'].includes(k)};
 r.SVOTFields=require('../js/modules/ot-fields-direct').create(r,M);return r;
}
const path='sisventas/ordenes_trabajo/o/',mirror='sisventas/listados_resumen/ordenes_trabajo/o/';
test('OT y resumen conservan revisión, autor, fecha de servidor y origen reconstruible',()=>{
 const before=structuredClone(ot),root=host();
 const patch=Edit.planAddress(root,'o',ot,prior,next);
 const operation=patch[path+'_svOTFieldsOperation'];
 const event=patch['sv_ot_fields_audit/o/'+operation];
 a.deepEqual(event,{id:operation,uid:'u',schema:1,group:'direccion',revision:1,at:{'.sv':'timestamp'},
  values:{dir:'Dos',direccion:'Dos',direccionPersonalizada:false}});
 a.equal(Object.keys(patch).length,17);
 const changed=structuredClone(ot);
 for(const key of [...M.groups.direccion,...M.markers,...M.listFields]){
  a.deepEqual(patch[path+key],patch[mirror+key]);changed[key]=patch[path+key];
 }
 a.equal(changed._svListRevision,8);a.equal(changed._svListOperation,operation);
 a.deepEqual(server.sourceOT(changed),before);a.deepEqual(ot,before);
 a.equal(changed.tsUltimaEdicion,123);a.equal(changed.usuarioUltimaEdicion,'Previo');
 const later=Edit.planAddress(root,'o',changed,next,{...next,dir:'Tres'});
 const op2=later[path+'_svOTFieldsOperation'];a.notEqual(op2,operation);
 a.equal(later['sv_ot_fields_audit/o/'+op2].revision,2);
 a.deepEqual(later[path+'_svOTFieldsBase'],patch[path+'_svOTFieldsBase']);
});
for(const [name,mutate] of Object.entries({
 identidad:r=>r.fbAuth.currentUser={uid:'otra'},rol:r=>r.currentRole='vendedor',
 permiso:r=>r.tienePermiso=k=>k==='ot.editar',modulo:r=>r.permisoModulo=()=>false,
 personalizada:(_,o)=>o.direccionPersonalizada=true,otra:(_,o)=>o.clienteFbKey='x',
 domicilio:(_,o)=>o.domicilio='Uno',instalacion:(_,o)=>o.direccionInstalacion='Uno',
 cerrada:(_,o)=>o.estado='cerrada',borrada:(_,o)=>o.eliminado=true,
 revision:(_,o)=>o._svOTFieldsRevision=-1,parcial:(_,o)=>o._svListSummary=true,
 incompleta:r=>delete r.SVOTFieldsModel
}))test('Domicilio OT rechaza '+name,()=>{
 const root=host(),row=structuredClone(ot);mutate(root,row);
 a.throws(()=>Edit.planAddress(root,'o',row,prior,next));
});
