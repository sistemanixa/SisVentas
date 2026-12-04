'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),N=require('./helpers/ot-fields-native-rules-fixture.cjs'),Graph=require('../cotizador/sale-delete-target-index'),Rules=require('../scripts/lib/purchase-approved-direct-rules.cjs');
const runtime=N.prerequisites();runtime.rulesBase=process.env.SV_PURCHASE_RULES_BASE;runtime.missing=runtime.missing.filter(x=>!x.startsWith('SV_OT_FIELDS_RULES_BASE='));if(!runtime.rulesBase||!fs.existsSync(runtime.rulesBase))runtime.missing.push('SV_PURCHASE_RULES_BASE requerido');const fixturePath=process.env.SV_PURCHASE_APPROVED_FIXTURE||path.join(__dirname,'helpers/purchase-approved-v2.fixture.json');if(!fs.existsSync(fixturePath))runtime.missing.push('Fixture ficticia v2 requerida');
const dep=require('node:module').createRequire('C:/SisVentas/tmp/firebase-security-tools/package.json'),App=dep('firebase/app'),DB=dep('firebase/database');
function put(root,p,v){const parts=p.split('/');for(const k of parts.slice(0,-1))root=root[k]??={};root[parts.at(-1)]=structuredClone(v);}
test('costo aprobado exige SDK atómico completo, CAS y cadena de pruebas',{timeout:120000,skip:runtime.missing.length?runtime.missing.join('; '):false},async t=>{
 const fixture=JSON.parse(fs.readFileSync(fixturePath,'utf8')),op=fixture.approval.operationId,uid=fixture.approval.actorUid,record=fixture.approval.records[0].path;
 assert.equal(fixture.approval.lastTargetSlot,String(fixture.approval.targets.length-1));assert.equal(fixture.approval.targets[0].previousSlot,undefined);
 for(let i=1;i<fixture.approval.targets.length;i++)assert.equal(fixture.approval.targets[i].previousSlot,String(i-1));
 const approval=structuredClone(fixture.approval),patch=structuredClone(fixture.patch);assert.deepEqual(patch['sv_purchase_changes/'+op].at,{'.sv':'timestamp'},'the actual SDK wire must use the server timestamp');
 const state={sv_labor_config:{schema:1,ready:true},sv_purchase_protocol:{config:{schema:1,ready:true}},sv_chat_roles:{[uid]:{rol:'admin',activo:true}},sv_permisos:{admin:{indiceVersion:2,indiceRevision:1,indiceModulos:{balancecompra:true,ordenes:true,detalle:true,venta:true},acciones:{ventas:{corregirCosto:true}}}},sisventas:{ventas:{}}};put(state,record,fixture.before);state.sv_purchase_approvals={[op]:approval};state.sv_purchase_approval_sources={[op]:fixture.privateSource};
 const pages=await require('../cotizador/commercial-pages-projections').prepare({sales:state.sisventas.ventas,payments:{},owner:()=>uid,generation:'fixture-approved-pages',nativeCollections:true}),accounts=await require('../cotizador/client-account-projections').prepare({sales:state.sisventas.ventas,payments:{},customers:{clients:{},structures:{},index:{}},owner:()=>uid,generation:'fixture-approved-accounts'});
 for(const [p,v]of Object.entries({...pages.patch,...accounts.patch,...require('../cotizador/payment-membership-index').buildIndex({},{generation:'fixture-approved-membership',ready:true}).patch}))put(state,p,v);
 state.sv_commercial_pages_config={schema:1,ready:true,generation:'fixture-approved-pages',nativeCollectionsReady:true,nativeCollectionsSchema:1};state.sv_client_accounts_config={schema:1,ready:true,generation:'fixture-approved-accounts'};
 const graph=await Graph.prepare(Object.fromEntries(Graph.roots.map(p=>[p,p.split('/').reduce((v,k)=>v?.[k],state)??null])),{generation:'fixture-approved-graph'});for(const [p,v]of Object.entries(graph.patch))put(state,p,v);
 const rules=Rules.build(JSON.parse(fs.readFileSync(runtime.rulesBase,'utf8'))),dir=fs.mkdtempSync(path.join(os.tmpdir(),'sv-approved-'));fs.writeFileSync(path.join(dir,'rules.private.json'),JSON.stringify(rules));const native=await N.create({sourceRoot:path.resolve(__dirname,'..'),state,runtime:{...runtime,rulesBase:path.join(dir,'rules.private.json')},exactRules:true});
 const app=App.initializeApp({projectId:native.ns,databaseURL:'https://'+native.ns+'.firebaseio.com'},'approved-'+Date.now()),db=DB.getDatabase(app);DB.connectDatabaseEmulator(db,'127.0.0.1',Number(new URL(native.base).port),{mockUserToken:{sub:uid,user_id:uid}});
 async function seed(mutate){const s=structuredClone(state),p=structuredClone(patch),a=s.sv_purchase_approvals[op],now=Date.now();a.createdAt=now;a.expiresAt=now+60000;mutate?.(s,p,a);await native.request('','PUT',s);return {state:s,patch:p};}
 try{
  const positive=await seed(),indexRoots=['sv_sale_delete_relations/v1','sv_commercial_pages','sv_client_accounts'],indexBefore=await Promise.all(indexRoots.map(p=>native.get(p)));await DB.update(DB.ref(db),positive.patch);assert.deepEqual(await native.get(record),fixture.after);assert.equal(await native.get('sv_purchase_commercial_active'),op);assert.equal(await native.get('sv_purchase_pending/'+op),true);for(const p of ['sv_sale_delete_relations/config','sv_commercial_pages_config','sv_client_accounts_config'])assert.equal(await native.get(p+'/ready'),false);const receipt=await native.get('sv_purchase_receipts/'+op);for(const field of ['schema','operationId','actorUid','approvalId','committed'])assert.equal(receipt[field],fixture.receipt[field]);assert.equal(Object.keys(receipt.proofs.targets).length,approval.targets.length);for(const slot of Object.keys(fixture.receipt.proofs.targets))assert.equal(receipt.proofs.targets[slot],true);assert.equal(receipt.proofs.preconditions??null,null);assert.deepEqual(await Promise.all(indexRoots.map(p=>native.get(p))),indexBefore);await assert.rejects(DB.update(DB.ref(db),positive.patch));assert.deepEqual(await native.get(record),fixture.after);
  await t.test('SDK no puede confirmar proyección ni retirar su bloqueo',async()=>{for(const [p,value]of [['sv_purchase_pending/'+op,null],['sv_purchase_commercial_active',null],['sv_sale_delete_relations/config/ready',true],['sv_commercial_pages_config/ready',true],['sv_client_accounts_config/ready',true]])await assert.rejects(DB.set(DB.ref(db,p),value));assert.equal(await native.get('sv_purchase_commercial_active'),op);assert.equal(await native.get('sv_purchase_pending/'+op),true);assert.deepEqual(await native.get(record),fixture.after);});
  for(const [name,mutate]of Object.entries({
   'no acepta subset de hojas':(_s,p)=>delete p[record+'/costoTotal'],
   'no omite prueba intermedia':(_s,p)=>delete p['sv_purchase_receipts/'+op].proofs.targets['1'],
   'no omite prueba inicial':(_s,p)=>delete p['sv_purchase_receipts/'+op].proofs.targets['0'],
   'no omite prueba final':(_s,p)=>delete p['sv_purchase_receipts/'+op].proofs.targets[approval.lastTargetSlot],
   'no acepta prueba adicional':(_s,p)=>p['sv_purchase_receipts/'+op].proofs.targets['511']=true,
   'no acepta prueba falsa':(_s,p)=>p['sv_purchase_receipts/'+op].proofs.targets['1']=false,
   'no omite recibo':(_s,p)=>delete p['sv_purchase_receipts/'+op],
   'no omite intención':(_s,p)=>delete p['sv_purchase_changes/'+op],
   'no omite pendiente':(_s,p)=>delete p['sv_purchase_pending/'+op],
   'no omite marcador global':(_s,p)=>delete p.sv_purchase_commercial_active,
   'no deja Pages vigente':(_s,p)=>delete p['sv_commercial_pages_config/ready'],
   'no deja Accounts vigente':(_s,p)=>delete p['sv_client_accounts_config/ready'],
   'no deja Graph vigente':(_s,p)=>delete p['sv_sale_delete_relations/config/ready'],
   'no cambia precio público':(_s,p)=>p[record+'/items/0/punit']=1,
   'no cambia cantidad':(_s,p)=>p[record+'/items/0/qty']=2,
   'no cambia identidad de línea':(_s,p)=>p[record+'/items/0/cod']='OTHER',
   'no cambia IVA':(_s,p)=>p[record+'/iva']=0,
   'no cambia total comercial':(_s,p)=>p[record+'/total']=1,
   'no cambia responsable':(_s,p)=>p[record+'/responsableUid']='other',
   'no cambia comisión':(_s,p)=>p[record+'/comisionesGeneradas/other']=1,
   'no cambia costo aprobado':(_s,p)=>p[record+'/costoTotal']=25,
   'no permite aprobación expirada':(_s,_p,a)=>{a.createdAt=1;a.expiresAt=2;},
   'no permite aprobación futura':(_s,_p,a)=>{a.createdAt=Date.now()+60000;a.expiresAt=a.createdAt+60000;},
   'no permite rol revocado':s=>s.sv_chat_roles[uid].rol='administrativo',
   'no permite usuario inactivo':s=>s.sv_chat_roles[uid].activo=false,
   'no permite revisión de permisos vieja':s=>s.sv_permisos.admin.indiceRevision++,
   'no permite permiso de costo revocado':s=>s.sv_permisos.admin.acciones.ventas.corregirCosto=false,
   'no permite reset pendiente':s=>s.sv_access_resets={[uid]:{required:true}},
   'no permite versión de acceso distinta':s=>s.sv_access_resets={[uid]:{version:2}},
   'no permite aprobación ajena':(_s,_p,a)=>a.actorUid='other',
   'no permite Graph obsoleto':s=>s.sv_sale_delete_relations.v1.records[approval.records[0].graphKey].sourceHash='f'.repeat(64),
   'no admite con otro pendiente':s=>s.sv_purchase_pending={another_operation:true},
   'no admite con otro marcador':s=>s.sv_purchase_commercial_active='another_operation',
   'no admite protocolo sin habilitar':s=>delete s.sv_purchase_protocol,
   'no permite crear aprobación desde SDK':(s,p)=>{delete s.sv_purchase_approvals[op];p['sv_purchase_approvals/'+op]=approval;}
  }))await t.test(name,async()=>{const seeded=await seed(mutate);await assert.rejects(DB.update(DB.ref(db),seeded.patch));assert.deepEqual(await native.get('sisventas'),seeded.state.sisventas);assert.equal(await native.get('sv_purchase_receipts/'+op),null);});
  await t.test('una prueba no puede crearse separada del recibo completo',async()=>{await seed();await assert.rejects(DB.set(DB.ref(db,'sv_purchase_receipts/'+op+'/proofs/targets/0'),true));assert.equal(await native.get('sv_purchase_receipts/'+op),null);});
  await t.test('SDK lee sólo su aprobación y nunca la fuente privada ni el inventario global de aprobaciones',async()=>{await seed();assert.equal((await DB.get(DB.ref(db,'sv_purchase_approvals/'+op))).val().actorUid,uid);await assert.rejects(DB.get(DB.ref(db,'sv_purchase_approval_sources/'+op)));await assert.rejects(DB.get(DB.ref(db,'sv_purchase_approvals')));await assert.rejects(DB.set(DB.ref(db,'sv_purchase_approvals/'+op+'/expiresAt'),Date.now()+60000));});
 }finally{DB.goOffline(db);await App.deleteApp(app);await native.close();}
});
