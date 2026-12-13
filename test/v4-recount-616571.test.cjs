'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const M=require('../js/core/operational-read-model'),W=require('../js/core/operational-writes');
const {patch}=require('./helpers/recount-616571.json');
const path='sisventas/inventario_operativo/p',mirror=M.index+'/inventario_operativo/p';
function fixture(){
 const app={options:{databaseURL:'https://demo.invalid'}},user={uid:'uid'};
 const root={fbApp:app,fbDB:{app},fbAuth:{app,currentUser:user},currentRole:'admin',currentUserUid:'uid',isAuthenticated:true,
  document:{addEventListener(){},removeEventListener(){}},svCapturarContextoOperacion:()=>()=>user===root.fbAuth.currentUser,
  PERMISOS_ROLES:{admin:{indiceRevision:1}},permisoModulo:m=>['ordenes','productos'].includes(m),
  SVGuardedWrites:require('../js/core/guarded-writes'),SVV4Session:require('../js/core/v4/session'),
  SVInventoryCountModel:require('../js/core/inventory-count-model.v1')};
 const row={codigo:'P-FIC',descripcion:'Producto ficticio',general:5,enCompra:2,stockFlowRevision:2,_svReadRevision:1,_svReadOperation:'native-seed'};
 const data={[path]:row,[mirror]:M.summary('inventario_operativo',row)},writes=[],reads=[],api=W.create(root,M);
 api.install({sdk:{ref:(_,p)=>p||'',get:async p=>{reads.push(p);return {val:()=>structuredClone(data[p])};},
  update:async(p,batch)=>{a.equal(p,'');writes.push(structuredClone(batch));throw Error('CAPTURE_ONLY');}}});
 const view=structuredClone(data[mirror]);
 const cmd={id:'00000000-0000-4000-8000-000000000011',ts:patch[path+'/actualizadoEn'],uid:'uid',user:'Ficticio',reason:'Recuento de oficina',
  count:7,unitCount:true,code:row.codigo,description:row.descripcion,expectedGeneral:view.general,expectedRevision:view.stockFlowRevision,
  expectedReadRevision:view._svReadRevision,expectedReadOperation:view._svReadOperation};
 return {cmd,writes,reads,save:()=>api.recount('p',cmd)};
}
test('SVOperationalWrites.recount emite exactamente las diez rutas y valores de 616571',async()=>{
 const f=fixture();
 await a.rejects(f.save(),/CAPTURE_ONLY/);
 a.deepEqual(f.reads.slice(0,2).sort(),[path,mirror].sort());
 a.equal(Object.keys(patch).length,10);
 a.deepEqual(f.writes,[patch]);
});
for(const field of ['expectedReadRevision','expectedReadOperation','expectedRevision']){
 for(const missing of [true,false])test(field+(missing?' ausente':' obsoleta')+' impide la escritura',async()=>{
  const f=fixture();
  if(missing)delete f.cmd[field];else f.cmd[field]=field==='expectedReadOperation'?'otro':0;
  await a.rejects(f.save());
  a.equal(f.writes.length,0);
 });
}
