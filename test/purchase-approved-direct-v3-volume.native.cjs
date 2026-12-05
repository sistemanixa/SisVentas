'use strict';
const {test,describe,before,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),{performance}=require('node:perf_hooks'),make=require('./helpers/purchase-approved-v3-volume-fixture.cjs');
const sourceRoot=process.env.SV_PURCHASE_SOURCE_ROOT||process.env.SV_PURCHASE_V3_SOURCE_ROOT,rawRoot=process.env.SV_PURCHASE_BACKEND_ROOT;
const N=require(path.join(sourceRoot||path.resolve(__dirname,'..'),'test/helpers/ot-fields-native-rules-fixture.cjs'));
const runtime=N.prerequisites();runtime.rulesSetupTimeoutMs=120000;runtime.rulesBase=process.env.SV_PURCHASE_RULES_FILE;runtime.missing=runtime.missing.filter(x=>!x.startsWith('SV_OT_FIELDS_RULES_BASE='));
for(const [name,value]of [['SV_PURCHASE_RULES_FILE',runtime.rulesBase],['SV_PURCHASE_SOURCE_ROOT',sourceRoot],['SV_PURCHASE_BACKEND_ROOT',rawRoot]])if(!value||!fs.existsSync(value))runtime.missing.push(name+' requerido');
const expectedRulesHash=process.env.SV_PURCHASE_RULES_SHA256;if(!/^[a-f0-9]{64}$/.test(expectedRulesHash||''))runtime.missing.push('SV_PURCHASE_RULES_SHA256 requerido');
const selection=process.env.SV_PURCHASE_VOLUME_SCOPE||'full';assert(['full','tail2'].includes(selection),'Explicit volume scope must be full or tail2');
const dep=require('node:module').createRequire('C:/SisVentas/tmp/firebase-security-tools/package.json'),App=dep('firebase/app'),DB=dep('firebase/database');
const read=(object,p)=>p.split('/').reduce((v,k)=>v?.[k],object)??null;
describe('volumen V3 con preparación offline separada',{concurrency:false,skip:runtime.missing.length?runtime.missing.join('; '):false},()=>{
 let started,f,op,uid,state,native,app,db,rulesSha256,dir,businessStarted,poisoned=false,cleanupPromise;
 const metrics={denials:[],cases:[],selection,omittedNegativeCases:selection==='tail2'?9:0};
 function cleanup(){return cleanupPromise??=(async()=>{try{if(db)DB.goOffline(db);if(app)await App.deleteApp(app);}finally{await native?.close();}})();}
 function poison(reason){poisoned=true;metrics.poisonReason=reason;return cleanup();}
 function verifyHashes(){for(const [file,hash]of Object.entries(f.measure.moduleHashes))assert.equal(crypto.createHash('sha256').update(fs.readFileSync(f.modulePaths[file])).digest('hex'),hash,'No candidate source may change during the run: '+file);assert.equal(crypto.createHash('sha256').update(fs.readFileSync(runtime.rulesBase)).digest('hex'),rulesSha256,'Frozen Rules must remain unchanged');}
 function volumeCase(name,timeout,fn,{skip=false}={}){test(name,{timeout,skip},async t=>{
  assert.equal(poisoned,false,'Previous uncertain/failed case poisoned this emulator; no further business I/O');
  const tick=performance.now();businessStarted??=tick;const metric={name,timeout,status:'running'};metrics.cases.push(metric);
  const aborted=()=>{metric.status='timeout';void poison('case_abort: '+name).catch(error=>{metrics.cleanupError=error.name;});};t.signal.addEventListener('abort',aborted,{once:true});
  try{verifyHashes();await fn();assert.equal(poisoned,false,'Case must not finish successfully after abort');verifyHashes();metric.status='pass';}
  catch(error){if(metric.status!=='timeout')metric.status='fail';await poison(metric.status+': '+name);throw error;}
  finally{t.signal.removeEventListener('abort',aborted);metric.ms=performance.now()-tick;}
 });}
 async function permissionDenied(patch){await assert.rejects(DB.update(DB.ref(db),patch),error=>error?.code==='PERMISSION_DENIED','Only Firebase PERMISSION_DENIED counts as an authorization rejection');}
 before(async()=>{
 started=performance.now();dir=fs.mkdtempSync(path.join(os.tmpdir(),'sv-purchase-v3-volume-'));
 const rulesBytes=fs.readFileSync(runtime.rulesBase);rulesSha256=crypto.createHash('sha256').update(rulesBytes).digest('hex');assert.equal(rulesSha256,expectedRulesHash,'Exact frozen Rules file required; never rebuild implicitly');
 f=await make({sourceRoot,rawRoot});op=f.approval.operationId;uid=f.approval.actorUid;
 assert.equal(f.measure.records,64);assert(f.measure.targets>512&&f.measure.targets<=4096);assert(f.measure.preconditions>512&&f.measure.preconditions<=4096);assert.equal(f.approval.lastRecordSlot,'63');assert.deepEqual(f.patch['sv_purchase_changes/'+op].at,{'.sv':'timestamp'});
 Object.assign(metrics,f.measure,{rulesBytes:rulesBytes.length,rulesSha256,sourceRoot,rawRoot});
 state={...structuredClone(f.state),sv_labor_config:{schema:1,ready:true},sv_chat_roles:{[uid]:{rol:'admin',activo:true}},sv_permisos:{admin:{indiceVersion:2,indiceRevision:1,indiceModulos:{balancecompra:true,ordenes:true,detalle:true,productos:true,venta:true},acciones:{ventas:{corregirCosto:true}}}},sv_purchase_approvals:{[op]:f.approval},sv_purchase_approval_sources:{[op]:f.privateSource}};
 const setup=performance.now();native=await N.create({sourceRoot,state,runtime,exactRules:true});metrics.emulatorSetupMs=performance.now()-setup;metrics.rulesCompileMs=native.rulesCompileMs;metrics.rulesSetupTimeoutMs=native.rulesSetupTimeoutMs;
 app=App.initializeApp({projectId:native.ns,databaseURL:'https://'+native.ns+'.firebaseio.com'},'v3-volume-'+Date.now());db=DB.getDatabase(app);DB.connectDatabaseEmulator(db,'127.0.0.1',Number(new URL(native.base).port),{mockUserToken:{sub:uid,user_id:uid}});
 metrics.offlineSetupMs=performance.now()-started;
 },{timeout:130000});
 after(async()=>{
  metrics.preCleanupMs=performance.now()-started;
  if(businessStarted!==undefined)metrics.businessMs=performance.now()-businessStarted;
  try{await cleanup();}finally{metrics.totalMs=performance.now()-started;if(dir)fs.writeFileSync(path.join(dir,'metrics.private.json'),JSON.stringify(metrics,null,2));console.log(JSON.stringify({fixtureOnly:true,volumeMetrics:metrics,artifacts:dir}));}
 },{timeout:30000});
 async function seed(){const s=structuredClone(state),approval=s.sv_purchase_approvals[op];approval.createdAt=Date.now();approval.expiresAt=approval.createdAt+60000;const response=await native.request('','PUT',s);assert.equal(response.status,200,await response.text());return s;}
  volumeCase('positivo completo en frontera de64 registros conserva todo el patch aprobado',60000,async()=>{
   await seed();const beforeIndices=await native.get('sv_sale_delete_relations/v1'),tick=performance.now();await DB.update(DB.ref(db),f.patch);metrics.sdkCommitMs=performance.now()-tick;
   const actual=await native.get('sisventas');for(const target of f.approval.targets)assert.deepEqual(read({sisventas:actual},target.path),target.present?target.value:null,target.path);
   const receipt=await native.get('sv_purchase_receipts/'+op);assert.equal(Object.keys(receipt.proofs.records).length,64);assert.equal(Object.keys(receipt.proofs.targets).length,f.measure.targets);assert.equal(Object.keys(receipt.proofs.preconditions).length,f.measure.preconditions);assert.equal(actual.ventas.sale.costoTotal,61*24);assert.equal(actual.ventas.sale.total,f.state.sisventas.ventas.sale.total);
   for(const id of Object.keys(f.state.sisventas.inventario_operativo)){assert.equal(actual.inventario_operativo[id].general,1);assert.equal(actual.inventario_operativo[id].reservado,2);assert.equal(actual.inventario_operativo[id].enCompra,0);}
   assert.deepEqual(await native.get('sv_sale_delete_relations/v1'),beforeIndices);assert.equal(await native.get('sv_purchase_commercial_active'),op);
   const committed=structuredClone(actual);await permissionDenied(f.patch);assert.deepEqual(await native.get('sisventas'),committed);
  });
  const cases={
   'subset omite una hoja intermedia':p=>delete p[f.approval.targets[Math.floor(f.measure.targets/2)].path],
   'omite targetproof513 superior al límite anterior':p=>delete p['sv_purchase_receipts/'+op].proofs.targets['513'],
   'omite preconditionproof513 superior al límite anterior':p=>delete p['sv_purchase_receipts/'+op].proofs.preconditions['513'],
   'omite recordproof32 intermedio':p=>delete p['sv_purchase_receipts/'+op].proofs.records['32'],
   'omite recordproof63 final':p=>delete p['sv_purchase_receipts/'+op].proofs.records['63'],
   'agrega targetproof4095 inexistente':p=>p['sv_purchase_receipts/'+op].proofs.targets['4095']=true,
   'agrega preconditionproof4095 inexistente':p=>p['sv_purchase_receipts/'+op].proofs.preconditions['4095']=true,
   'agrega recordproof64 fuera de cota':p=>p['sv_purchase_receipts/'+op].proofs.records['64']=true,
   'agrega stock no aprobado al mismo batch':p=>p['sisventas/inventario_operativo/product_060/general']=200,
   'altera precio público en batch grande':p=>p['sisventas/ventas/sale/items/60/punit']=1
  };
  const selectedCases=Object.entries(cases).filter(([name])=>selection==='full'||name==='altera precio público en batch grande');
  metrics.omittedNegativeNames=Object.keys(cases).filter(name=>!selectedCases.some(([selected])=>selected===name));
  assert.equal(selectedCases.length,selection==='full'?10:1);
  for(const [name,mutate]of Object.entries(cases))volumeCase(name,30000,async()=>{await seed();const before=await native.get('sisventas'),patch=structuredClone(f.patch);mutate(patch);const tick=performance.now();await permissionDenied(patch);metrics.denials.push({name,ms:performance.now()-tick});assert.deepEqual(await native.get('sisventas'),before);assert.equal(await native.get('sv_purchase_receipts/'+op),null);assert.equal(await native.get('sv_purchase_pending/'+op),null);assert.equal(await native.get('sv_purchase_commercial_active'),null);},{skip:!selectedCases.some(([selected])=>selected===name)});
  volumeCase('el materializador real rechaza65 registros antes de producir Wire',5000,async()=>{await assert.rejects(make({sourceRoot,rawRoot,count:62}),error=>error.code==='SV_PURCHASE_APPROVAL_ORIGINAL');});
});
