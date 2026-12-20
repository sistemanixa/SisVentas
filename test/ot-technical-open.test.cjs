const assert=require('node:assert/strict');
const {create}=require('../js/modules/ot-fields-direct');
const model=require('../js/core/ot-fields-model');
require('node:test')('OT técnica: ficha y vínculo propio comparten tanda SDK',async()=>{
 const root={fbDB:{},fbAuth:{currentUser:{uid:'u'}},currentUserUid:'u',currentRole:'tecnico',permisoModulo:()=>true,tienePermiso:()=>true,fetch(){throw Error('Servidor inesperado')}};
 const data={'sisventas/ordenes_trabajo/o':{id:'OT1',tecnicoFbKey:'t'},'sv_empleado_uid/u':{perfilFbKey:'p'},'sv_usuarios/p':{uid:'u',activo:true,empleadoFbKey:'t'}};
 const fields=create(root,model),calls=[];let pending=0,batches=0;
 fields.install({ref:(_,p)=>p,get:async p=>{calls.push(p);if(!pending++)batches++;await Promise.resolve();pending--;return {val:()=>data[p]}}});
 const start=performance.now(),row=await fields.load({fbKey:'o'});
 const allowed=fields.allowed(row,'obsTecnico');
 console.log(JSON.stringify({ms:performance.now()-start,batches,calls,allowed}));
 assert.equal(allowed,true);
 assert.deepEqual(row,{...data[calls[0]],fbKey:'o'});
 assert.deepEqual(calls,Object.keys(data));
 assert.equal(batches,2);
});
