'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),P=require('../scripts/lib/purchase-order-legacy-admission-rules.cjs');
function fixture(){return{rules:{sisventas:{'.write':false,ordenes:{'.write':false,$record:{'.write':'oldOrder','.validate':'oldValidation',estado:{'.write':'oldStatus'}}},compras_resumen:{'.write':false,ordenes:{$record:{'.write':'oldMirror'}}},ordenes_trabajo:{$record:{'.write':'OT'}},inventario_operativo:{$record:{'.write':'inventory'}},pagos:{$record:{'.write':'payment'}}}}};}
function run(expression,{schema=2,service=false,old=true,uid='fixture_user'}={}){return vm.runInNewContext(expression,{root:{child:()=>({val:()=>schema})},auth:{uid,token:{svLaborService:service}},oldOrder:old,oldStatus:old,oldMirror:old});}
test('old order create/status and mirror writes are rejected before their stock step under protocol2',()=>{
 const r=P.protectLegacy(fixture()).rules.sisventas;
 for(const expression of [r.ordenes.$record['.write'],r.ordenes.$record.estado['.write'],r.compras_resumen.ordenes.$record['.write']]){a.equal(run(expression),false);a.equal(run(expression,{schema:1}),true);a.equal(run(expression,{schema:null}),true);a.equal(run(expression,{service:true,uid:'sv-labor-service'}),true);a.equal(run(expression,{service:true,uid:'sv-labor-service',old:false}),false);a.equal(run(expression,{service:true}),false,'Gateway user-mode service token is not internal');a.equal(run(expression,{uid:'sv-labor-service'}),false,'UID without service claim cannot grant');}
});
test('only order writes narrow; no ancestor grants or validators and no OT/stock/payment changes',()=>{
 const source=fixture(),r=P.protectLegacy(source),expected=structuredClone(source);
 expected.rules.sisventas.ordenes.$record['.write']='(oldOrder) && '+P.gate;expected.rules.sisventas.ordenes.$record.estado['.write']='(oldStatus) && '+P.gate;expected.rules.sisventas.compras_resumen.ordenes.$record['.write']='(oldMirror) && '+P.gate;
 a.deepEqual(r,expected);a.equal(source.rules.sisventas.ordenes.$record['.write'],'oldOrder');
 const bad=fixture();bad.rules.sisventas.ordenes['.write']=true;a.throws(()=>P.protectLegacy(bad));
});
