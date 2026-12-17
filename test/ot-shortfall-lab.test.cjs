const {test}=require('node:test'),a=require('node:assert/strict'),{authorize,pin}=require('./helpers/ot-shortfall-lab.cjs'),frames=require('./helpers/ot-shortfall-fixture.cjs');
for(const initial of [5,0,null,2])test('OT '+initial,async()=>{
 const qty=initial===2?3:1;
 for(const {state,patch,id} of await frames(initial,qty)){
 const input={ns:'demo-ot',sha:pin,actor:{uid:'uid',role:'admin',permissionRevision:1},before:state,patch,id,initial,qty,undo:id==='reverse-000'};
 authorize(input);
 for(const change of [x=>x.actor.permissionRevision++,x=>x.before.sv_chat_roles.uid.activo=false,x=>x.id+='x',x=>x.patch['sisventas/compras_resumen/inventario_operativo/p/general']++,x=>x.before.sv_permisos.admin.acciones.ot.entregarMateriales=false,x=>x.actor.uid='other',x=>x.undo?x.patch['sisventas/ordenes_trabajo/ot/audit'][0].reintegro++:x.qty++]){
 const copy=structuredClone(input);change(copy);a.throws(()=>authorize(copy));
 }
 }
});
