'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const Reader=require('../js/core/ot-firebase-read.v1');
const hex='a'.repeat(64);
function create(factory=Reader.createReceipt, response=()=>Response.json({test:true})){
 const user={uid:'u',getIdTokenResult:async()=>({token:'test-token',claims:{}})};
 const actor={uid:'u',user},calls=[];
 const port=factory({databaseURL:'https://fixture.invalid',capture:()=>actor,current:value=>value===actor,
 fetch:async (input,options)=>{const url=new URL(input);a.equal(url.origin,'https://fixture.invalid');a.equal(url.searchParams.get('auth'),'test-token');
 a.equal(options.method,'GET');a.equal(options.cache,'no-store');calls.push(decodeURIComponent(url.pathname.slice(1,-5)));return response();}});
 return {port,calls};
}
test('receipt source permits only explicit source, mirror and projection paths',async()=>{
 const {port,calls}=create();await port.refreshAccess();
 const paths=['sisventas/config/stockFlow','sisventas/ordenes/oc','sisventas/inventario_operativo/p',
  'sisventas/compras_resumen/ordenes/oc','sisventas/compras_resumen/inventario_operativo/p','sisventas/ventas/v','sisventas/pagos/p',
  'sv_sale_delete_relations/config','sv_sale_delete_relations/v1/coverage','sv_sale_delete_relations/v1/records/'+hex,
  'sv_sale_delete_relations/v1/financial/v1/coverage','sv_sale_delete_relations/v1/financial/v1/references/technical/'+hex,
  'sv_purchase_exterior_source_shapes/'+hex,'sv_labor_indexes/paymentRefs_v1/technical/'+hex,
  'sv_commercial_pages/v1/records/sales/v','sv_commercial_pages/v1/totals/u_u',
  'sv_client_accounts/v1/members/all/'+hex+'/payments','sv_client_accounts/v1/directory/aliases/'+hex];
 for(const path of paths)a.deepEqual(await port.readFresh(path),{test:true});
 a.deepEqual(calls,paths);
 for(const path of ['sisventas/ordenes','sv_client_accounts/v1/records/all','sv_sale_delete_relations/v1',
  'sv_labor_indexes/paymentRefs_v1/technical','sisventas/ordenes_trabajo/ot','sisventas/ordenes/oc/recepciones','sv_access_resets/u',
  'sv_client_accounts/v1/ledgers/all/'+hex,'sisventas/ventas/__proto__','sisventas/ordenes/../oc']){
  await a.rejects(port.readFresh(path),{code:'SV_OT_READ_PATH'});
 }
 a.deepEqual(calls,paths);
});
test('receipt permission denial is terminal and OT retains its dedicated scope',async()=>{
 const denied=create(Reader.createReceipt,()=>Response.json({error:'private'},{status:403}));
 await denied.port.refreshAccess();await a.rejects(denied.port.readFresh('sisventas/ordenes/oc'),{code:'SV_OT_READ_DENIED'});
 a.deepEqual(denied.calls,['sisventas/ordenes/oc']);
 const ot=create(Reader.create);await ot.port.refreshAccess();
 await a.rejects(ot.port.readFresh('sisventas/ordenes/oc'),{code:'SV_OT_READ_PATH'});
 a.deepEqual(ot.calls,[]);
});
