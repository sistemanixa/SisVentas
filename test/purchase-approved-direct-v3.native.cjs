'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),N=require('./helpers/ot-fields-native-rules-fixture.cjs'),Rules=require('../scripts/lib/purchase-approved-direct-v3-rules.cjs');
const runtime=N.prerequisites();runtime.rulesBase=process.env.SV_PURCHASE_RULES_BASE;runtime.missing=runtime.missing.filter(x=>!x.startsWith('SV_OT_FIELDS_RULES_BASE='));if(!runtime.rulesBase||!fs.existsSync(runtime.rulesBase))runtime.missing.push('SV_PURCHASE_RULES_BASE requerido');
const fixturePath=process.env.SV_PURCHASE_V3_FIXTURE||path.join(__dirname,'helpers/purchase-approved-v3.fixture.json');if(!fs.existsSync(fixturePath))runtime.missing.push('Fixture ficticia V3 requerida');
const dep=require('node:module').createRequire('C:/SisVentas/tmp/firebase-security-tools/package.json'),App=dep('firebase/app'),DB=dep('firebase/database');
function apply(root,patch){for(const [p,v]of Object.entries(patch)){const parts=p.split('/');let n=root;for(const k of parts.slice(0,-1))n=n[k]??={};if(v===null)delete n[parts.at(-1)];else n[parts.at(-1)]=structuredClone(v);}return root;}
test('V3 recibe por SDK cuatro dominios y resúmenes sólo con pruebas completas',{timeout:180000,skip:runtime.missing.length?runtime.missing.join('; '):false},async t=>{
 const f=JSON.parse(fs.readFileSync(fixturePath,'utf8')),op=f.approval.operationId,uid=f.approval.actorUid;
 assert.equal(f.approval.schema,2);assert.equal(f.patch['sv_purchase_changes/'+op].schema,3);assert.deepEqual(f.patch['sv_purchase_changes/'+op].at,{'.sv':'timestamp'});
 const state={...structuredClone(f.state),sv_labor_config:{schema:1,ready:true},sv_chat_roles:{[uid]:{rol:'admin',activo:true}},sv_permisos:{admin:{indiceVersion:2,indiceRevision:1,indiceModulos:{balancecompra:true,ordenes:true,detalle:true,productos:true,venta:true},acciones:{ventas:{corregirCosto:true}}}},sv_purchase_approvals:{[op]:f.approval},sv_purchase_approval_sources:{[op]:f.privateSource}};
 const rules=process.env.SV_PURCHASE_COMPLETE_RULES?JSON.parse(fs.readFileSync(process.env.SV_PURCHASE_COMPLETE_RULES,'utf8')):Rules.build(JSON.parse(fs.readFileSync(runtime.rulesBase,'utf8'))),dir=fs.mkdtempSync(path.join(os.tmpdir(),'sv-approved-v3-'));fs.writeFileSync(path.join(dir,'rules.private.json'),JSON.stringify(rules));const native=await N.create({sourceRoot:path.resolve(__dirname,'..'),state,runtime:{...runtime,rulesBase:path.join(dir,'rules.private.json')},exactRules:true});
 const app=App.initializeApp({projectId:native.ns,databaseURL:'https://'+native.ns+'.firebaseio.com'},'approved-v3-'+Date.now()),db=DB.getDatabase(app);DB.connectDatabaseEmulator(db,'127.0.0.1',Number(new URL(native.base).port),{mockUserToken:{sub:uid,user_id:uid}});
 async function seed(mutate){const s=structuredClone(state),patch=structuredClone(f.patch),a=s.sv_purchase_approvals[op];a.createdAt=Date.now();a.expiresAt=a.createdAt+60000;mutate?.(s,patch,a);const r=await native.request('','PUT',s);assert.equal(r.status,200,await r.text());return{s,patch};}
 async function denied(mutate){const {s,patch}=await seed(mutate),before=await native.get('sisventas'),receipt=await native.get('sv_purchase_receipts/'+op);await assert.rejects(DB.update(DB.ref(db),patch));assert.deepEqual(await native.get('sisventas'),before);assert.deepEqual(await native.get('sv_purchase_receipts/'+op),receipt);return s;}
 function lookup(approval,p){return p.split('/').reduce((node,k)=>node[k],approval.targetsByPath);}
 try{
  await t.test('solicitud SDK inmutable funciona aun con otro pendiente y lease',async()=>{
   await seed(s=>{s.sv_purchase_commercial_active='busy_fixture';s.sv_purchase_pending={busy_fixture:true};s.sv_labor_guard={estado:'active',leaseId:'fixture',expiresAt:Date.now()+60000};s.sv_sale_delete_relations.config.ready=false;});
   const request={schema:1,operationId:'request_receipt_fixture',actorUid:uid,role:'admin',permissionRevision:1,kind:'receipt',input:{expectedHash:'a'.repeat(64),orderKey:'order',lines:[{index:0,quantity:2,unitCost:12,providerKey:'provider'}]}};
   await DB.set(DB.ref(db,'sv_purchase_requests/'+request.operationId),request);assert.deepEqual((await DB.get(DB.ref(db,'sv_purchase_requests/'+request.operationId))).val(),request);await assert.rejects(DB.set(DB.ref(db,'sv_purchase_requests/'+request.operationId+'/input/lines/0/quantity'),3));await assert.rejects(DB.remove(DB.ref(db,'sv_purchase_requests/'+request.operationId)));await assert.rejects(DB.get(DB.ref(db,'sv_purchase_requests')));
   const resolve={...request,operationId:'request_resolve_fixture',kind:'resolve',input:{targetOperationId:op}};await DB.set(DB.ref(db,'sv_purchase_requests/'+resolve.operationId),resolve);
  });
  await t.test('recibo completo aplica costos e inventario exactamente una vez',async()=>{const {patch}=await seed();await DB.update(DB.ref(db),patch);for(const target of f.approval.targets){const actual=await native.get(target.path);assert.deepEqual(actual,target.present?target.value:null,target.path);}for(const p of ['sv_sale_delete_relations/config','sv_commercial_pages_config','sv_client_accounts_config'])assert.equal(await native.get(p+'/ready'),false);assert.equal(await native.get('sv_purchase_commercial_active'),op);const before=await native.get('sisventas');await assert.rejects(DB.update(DB.ref(db),patch));assert.deepEqual(await native.get('sisventas'),before);});
  const record=f.approval.records.find(r=>r.kind==='operational').path;
  for(const [name,mutate]of Object.entries({
   'prueba intermedia de original ausente':(_s,p)=>delete p['sv_purchase_receipts/'+op].proofs.records['1'],
   'prueba inicial de original ausente':(_s,p)=>delete p['sv_purchase_receipts/'+op].proofs.records['0'],
   'prueba final de original ausente':(_s,p)=>delete p['sv_purchase_receipts/'+op].proofs.records[f.approval.lastRecordSlot],
   'prueba extra de original':(_s,p)=>p['sv_purchase_receipts/'+op].proofs.records['63']=true,
   'prueba de hoja intermedia ausente':(_s,p)=>delete p['sv_purchase_receipts/'+op].proofs.targets['1'],
   'prueba escalar falsa':(_s,p)=>p['sv_purchase_receipts/'+op].proofs.targets['1']=false,
   'prueba escalar extra':(_s,p)=>p['sv_purchase_receipts/'+op].proofs.targets['4095']=true,
   'prueba de precondición intermedia ausente':(_s,p)=>delete p['sv_purchase_receipts/'+op].proofs.preconditions['1'],
   'cantidad pública ajena':(_s,p)=>p['sisventas/ventas/sale/items/0/qty']=3,
   'precio público ajeno':(_s,p)=>p['sisventas/ventas/sale/items/0/punit']=1,
   'contador de inventario ajeno en mismo commit':(_s,p)=>p[record+'/general']=200,
   'campo de inventario ajeno en mismo commit':(_s,p)=>p[record+'/descripcion']='AJENO',
   'resumen ajeno en mismo commit':(_s,p)=>p['sisventas/compras_resumen/inventario_operativo/product/general']=200,
   'estado no aprobado de lista':(_s,p)=>p['sisventas/listas_materiales/list/estado']='cerrada',
   'cantidad recibida distinta':(_s,p)=>p['sisventas/ordenes/order/items/0/cantidadRecibida']=1,
   'stock concurrente sin cambiar revisión':s=>s.sisventas.inventario_operativo.product.general=4,
   'hash Graph obsoleto':s=>s.sv_sale_delete_relations.v1.records[f.approval.records[0].graphKey].sourceHash='b'.repeat(64),
   'reset requerido':s=>s.sv_access_resets={[uid]:{required:true}},
   'revisión de permiso revocada':s=>s.sv_permisos.admin.indiceRevision++,
   'protocolo v3 ausente':s=>delete s.sv_purchase_protocol.config.approvalSchema,
   'otra compra activa':s=>s.sv_purchase_commercial_active='busy_fixture',
   'otro pendiente':s=>s.sv_purchase_pending={busy_fixture:true},
   'cambio total comercial':(_s,p)=>p['sisventas/ventas/sale/total']=2,
   'alias de lookup a otro slot':(_s,_p,a)=>{lookup(a,a.targets[0].path).slot='1';},
   'lookup value no coincide con target':(_s,_p,a)=>{const row=a.targets.find(t=>t.present);lookup(a,row.path).value='unapproved';},
   'lookup presencia no coincide con target':(_s,_p,a)=>{const row=a.targets.find(t=>t.present);lookup(a,row.path).present=false;},
   'target objeto no es una hoja escalar':(_s,p,a)=>{const row=a.targets.find(t=>t.present),entry=lookup(a,row.path);row.value={arbitrary:1};entry.value={arbitrary:1};p[row.path]={arbitrary:1};},
   'el recibo negativo no autoriza negocio':(_s,p)=>{const receipt=p['sv_purchase_receipts/'+op];receipt.committed=false;receipt.rejected=true;delete receipt.proofs;},
   'recibo positivo retenido tras proyección no autoriza replay':(s,p)=>{s.sv_purchase_receipts={[op]:structuredClone(f.patch['sv_purchase_receipts/'+op])};delete p['sv_purchase_receipts/'+op];},
   'recibo negativo retenido invalida la aprobación vieja':(s,p)=>{s.sv_purchase_receipts={[op]:{schema:1,operationId:op,approvalId:op,actorUid:uid,committed:false,rejected:true}};delete p['sv_purchase_receipts/'+op];},
   'borrado de original completo con hijo no aprobado':(s,p,a)=>{const Graph=require('../cotizador/sale-delete-target-index'),source='sisventas/ordenes/order';s.sisventas.ordenes.order.unapproved='retain';const image=Graph.image(source,s.sisventas.ordenes.order),index=a.records.findIndex(r=>r.path===source),record=a.records[index];s.sv_sale_delete_relations.v1.records[record.graphKey]=image;record.beforeSourceHash=image.sourceHash;p['sv_purchase_changes/'+op].records[index].beforeSourceHash=image.sourceHash;Graph.validateRecord(source,s.sisventas.ordenes.order,image);for(const key of Object.keys(p))if(key.startsWith(source+'/'))delete p[key];p[source]=null;},
   'SDK no escribe un recibo positivo por fragmentos':(_s,p)=>{const receipt=p['sv_purchase_receipts/'+op];delete p['sv_purchase_receipts/'+op];for(const [key,value]of Object.entries(receipt))p['sv_purchase_receipts/'+op+'/'+key]=value;p['sv_purchase_receipts/'+op+'/committed']=false;}
  }))await t.test(name,async()=>denied(mutate));
  for(const kind of ['Approval','Projection'])await t.test('claim de servicio '+kind+' no fabrica recibo positivo ni escribe negocio',{skip:!process.env.SV_PURCHASE_COMPLETE_RULES},async()=>{
   const {patch}=await seed(s=>{s.sv_labor_guard={mode:kind==='Approval'?'command':'server',actorUid:uid,opId:'service_'+op,fence:'f'.repeat(32),digest:'a'.repeat(64),expiresAt:Date.now()+60000};});
   const app=App.initializeApp({projectId:native.ns,databaseURL:'https://'+native.ns+'.firebaseio.com'},'service-negative-'+kind+'-'+Date.now()),serviceDB=DB.getDatabase(app);DB.connectDatabaseEmulator(serviceDB,'127.0.0.1',Number(new URL(native.base).port),{mockUserToken:{sub:'sv-labor-service',user_id:'sv-labor-service',svLaborService:true,['svPurchaseCommercial'+kind+'OperationId']:op,mode:kind==='Approval'?'command':'server',actorUid:uid,actorRole:'admin',opId:'service_'+op,fence:'f'.repeat(32),digest:'a'.repeat(64)}});
   try{const before=await native.get('sisventas');await assert.rejects(DB.update(DB.ref(serviceDB),patch));assert.deepEqual(await native.get('sisventas'),before);assert.equal(await native.get('sv_purchase_receipts/'+op),null);}finally{DB.goOffline(serviceDB);await App.deleteApp(app);}
  });
  await t.test('solicitudes falsas o payloads ajenos no se guardan',async()=>{
   const template={schema:1,operationId:'request_invalid_fixture',actorUid:uid,role:'admin',permissionRevision:1,kind:'receipt',input:{expectedHash:'a'.repeat(64),orderKey:'order',lines:[{index:0,quantity:2,unitCost:12,providerKey:'provider'}]}};
   for(const change of [r=>r.actorUid='other',r=>r.permissionRevision=2,r=>r.role='administrativo',r=>r.kind='arbitrary',r=>r.extra=true,r=>r.input.arbitrary=true,r=>r.input.lines[0].expectedItem={qty:99},r=>r.input.lines[100]=r.input.lines[0],r=>{r.kind='resolve';r.input={targetOperationId:op,orderKey:'order'};}]){await seed();const request=structuredClone(template);change(request);await assert.rejects(DB.set(DB.ref(db,'sv_purchase_requests/'+request.operationId),request));assert.equal(await native.get('sv_purchase_requests/'+request.operationId),null);}
  });
 }finally{DB.goOffline(db);await App.deleteApp(app);await native.close();}
});
