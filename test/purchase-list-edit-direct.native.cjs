'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const N=require('./helpers/ot-fields-native-rules-fixture.cjs'),M=require('../js/core/operational-read-model'),Graph=require('../cotizador/sale-delete-target-index'),Rules=require('../scripts/lib/purchase-list-edit-direct-rules.cjs'),{create}=require('../js/core/operational-writes'),Projector=require('../cotizador/purchase-relations-projector');
const runtime=N.prerequisites();runtime.rulesBase=process.env.SV_PURCHASE_RULES_BASE;runtime.missing=runtime.missing.filter(x=>!x.startsWith('SV_OT_FIELDS_RULES_BASE='));if(!runtime.rulesBase||!fs.existsSync(runtime.rulesBase))runtime.missing.push('SV_PURCHASE_RULES_BASE requerido');
const dep=require('node:module').createRequire('C:/SisVentas/tmp/firebase-security-tools/package.json'),App=dep('firebase/app'),DB=dep('firebase/database');
function put(root,p,v){const parts=p.split('/');for(const k of parts.slice(0,-1))root=root[k]??={};root[parts.at(-1)]=structuredClone(v);}
test('edición de borrador SDK real con Graph activo y proyección sin negocio',{timeout:90000,skip:runtime.missing.length?runtime.missing.join('; '):false},async t=>{
 const state={sv_labor_config:{schema:1,ready:true},sv_chat_roles:{u:{rol:'admin',activo:true}},sv_permisos:{admin:{indiceVersion:2,indiceRevision:1,indiceModulos:{balancecompra:true,ordenes:true}}},sisventas:{listas_materiales:{},compras_resumen:{listas_materiales:{}},ventas:{S:{id:'V-fixture',estadoInst:'pendiente_inst',items:[{cod:'A',qty:1,punit:100}],total:100}}}};
 Object.entries(M.plan('sisventas/listas_materiales/L',null,{numero:'LM-fixture',estado:'preparacion',ventaFbKey:'S',items:[{codigo:'A',cantidadNecesaria:1}],audit:[{accion:'creada'}]},'seed')).forEach(([p,v])=>put(state,p,v));
 const graph=await Graph.prepare(Object.fromEntries(Graph.roots.map(p=>[p,p.split('/').reduce((v,k)=>v?.[k],state)??null])),{generation:'fixture-list-edit'});Object.entries(graph.patch).forEach(([p,v])=>put(state,p,v));
 const rules=Rules.build(JSON.parse(fs.readFileSync(runtime.rulesBase,'utf8'))),dir=fs.mkdtempSync(path.join(os.tmpdir(),'sv-list-edit-'));fs.writeFileSync(path.join(dir,'rules.private.json'),JSON.stringify(rules));
 const native=await N.create({sourceRoot:path.resolve(__dirname,'..'),state,runtime:{...runtime,rulesBase:path.join(dir,'rules.private.json')},exactRules:true});
 const app=App.initializeApp({projectId:native.ns,databaseURL:'https://'+native.ns+'.firebaseio.com'},'list-edit-'+Date.now()),db=DB.getDatabase(app);DB.connectDatabaseEmulator(db,'127.0.0.1',Number(new URL(native.base).port),{mockUserToken:{sub:'u',user_id:'u'}});
 let savedPatch;const writer=create({currentUserUid:'u',currentRole:'admin',fbAuth:{currentUser:{uid:'u'}},fbDB:db,SVOperationalReadModel:M,crypto:{randomUUID:()=> 'list-edit-fixture'}});writer.install({sdk:{ref:DB.ref,get:DB.get,update:async(r,p)=>{savedPatch=structuredClone(p);return DB.update(r,p);}}});
 try{
  const result=await writer.transaction(DB.ref(db,'sisventas/listas_materiales/L'),row=>({...row,nombreLista:'Nombre ficticio',simuladorParaguay:{version:6,rows:[{code:'A',agreed:1.235}],parameters:{usd:1000},complete:false}}),{purchaseChange:{kind:'list-edit',jointKey:'L'}});
  assert.equal(result.committed,true);assert.equal((await native.get('sisventas/listas_materiales/L')).nombreLista,'Nombre ficticio');assert.deepEqual(await native.get('sisventas/ventas'),state.sisventas.ventas);assert.deepEqual((await native.get('sisventas/listas_materiales/L')).audit,state.sisventas.listas_materiales.L.audit);
  const plan=await Projector.prepare({operationId:'list-edit-fixture',read:p=>native.get(p)});assert(Object.keys(plan.patch).every(p=>p.startsWith(Graph.ROOT+'/')||p===Graph.CONFIG+'/ready'||p==='sv_purchase_pending/list-edit-fixture'));Graph.validateRecord('sisventas/listas_materiales/L',await native.get('sisventas/listas_materiales/L'),plan.patch[Graph.recordPath('sisventas/listas_materiales/L')]);
  for(const [name,mutate]of Object.entries({
   'no cambia productos':p=>{p['sisventas/listas_materiales/L/items/0/cantidadNecesaria']=9;},
   'no borra referencias':p=>{p['sisventas/listas_materiales/L/ventaFbKey']=null;},
   'no aplica costos':p=>{p['sisventas/listas_materiales/L/simuladorParaguay/exteriorAppliedAt']=1;delete p['sisventas/listas_materiales/L/simuladorParaguay'];},
   'no escribe ventas':p=>{p['sisventas/ventas/S/total']=1;},
   'no altera auditoría':p=>{p['sisventas/listas_materiales/L/audit']=null;},
   'no desborda nombre':p=>{p['sisventas/listas_materiales/L/nombreLista']='x'.repeat(161);},
   'no omite resumen':p=>{delete p['sisventas/compras_resumen/listas_materiales/L'];},
   'no omite pendiente':p=>{delete p['sv_purchase_pending/list-edit-fixture'];},
   'no inventa revisión':p=>{p['sisventas/listas_materiales/L/_svReadRevision']=99;}
   ,'no omite la recuperación de proyección':p=>{delete p['sisventas/listas_materiales/L/purchaseProjectionOperationId'];}
   ,'no apunta a otra operación':p=>{p['sisventas/listas_materiales/L/purchaseProjectionOperationId']='another-operation';}
  }))await t.test(name,async()=>{await native.request('','PUT',state);const p=structuredClone(savedPatch);mutate(p);await assert.rejects(DB.update(DB.ref(db),p));assert.deepEqual(await native.get('sisventas'),state.sisventas);});
 }finally{DB.goOffline(db);await App.deleteApp(app);await native.close();}
});
