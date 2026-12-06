'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto'),{createRequire}=require('node:module');
const N=require('./helpers/ot-fields-native-rules-fixture.cjs'),Q=require('../scripts/lib/purchase-exterior-order-query-read-rules.cjs'),V3=require('../scripts/lib/purchase-approved-direct-v3-rules.cjs');
const runtime=N.prerequisites();runtime.missing=runtime.missing.filter(x=>!x.startsWith('SV_OT_FIELDS_RULES_BASE='));
let App,DB;
try{const sdk=process.env.SV_FIREBASE_SDK_ROOT?createRequire(path.join(path.resolve(process.env.SV_FIREBASE_SDK_ROOT),'package.json')):require;App=sdk('firebase/app');DB=sdk('firebase/database');}catch{runtime.missing.push('Firebase client SDK required via NODE_PATH or SV_FIREBASE_SDK_ROOT');}
const state={sv_chat_roles:{fixture_admin:{activo:true,rol:'admin'},viewer:{activo:true,rol:'administrativo'}},sv_permisos:{admin:{indiceVersion:2,indiceRevision:1,indiceModulos:{balancecompra:true,ordenes:true,detalle:true},acciones:{ventas:{corregirCosto:true}}}},sv_purchase_protocol:{config:{schema:1,ready:true,exteriorDirectSchema:1}},sisventas:{listas_materiales:{list:{estado:'preparacion'}},ordenes:{one:{listaMaterialesId:'list',numero:'OC-ficticia-1'},two:{listaMaterialesId:'list',numero:'OC-ficticia-2'},orphan:{listaMaterialesId:'unknown',numero:'OC-ficticia-3'}}}};
function bounded(promise){let timer;return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('SDK query exceeded 15s')),15000);})]).finally(()=>clearTimeout(timer));}
test('exterior order query uses real SDK for one row and rejects eight broader or unauthorized reads',{timeout:90000,skip:runtime.missing.length?runtime.missing.join('; '):false},async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sv-exterior-order-query-')),file=path.join(dir,'rules.private.json');
 const rules=Q.build({rules:{'.read':false,'.write':false,sisventas:{ordenes:{'.read':false,'.write':false,'.indexOn':['listaMaterialesId']}}}},{identity:V3.identity});fs.writeFileSync(file,JSON.stringify(rules));
 let native,app,db;
 try{
  native=await N.create({sourceRoot:path.resolve(__dirname,'..'),runtime:{...runtime,rulesBase:file},state:structuredClone(state),exactRules:true});
  app=App.initializeApp({projectId:native.ns,databaseURL:'https://'+native.ns+'.firebaseio.com'},'bounded-query-'+crypto.randomUUID());db=DB.getDatabase(app);
  DB.connectDatabaseEmulator(db,'127.0.0.1',Number(new URL(native.base).port),{mockUserToken:{sub:'fixture_admin',user_id:'fixture_admin'}});
  const value=(await bounded(DB.get(DB.query(DB.ref(db,'sisventas/ordenes'),DB.orderByChild('listaMaterialesId'),DB.equalTo('list'),DB.limitToFirst(1))))).val();
  assert.equal(Object.keys(value).length,1);assert.equal(Object.values(value)[0].listaMaterialesId,'list');assert(['one','two'].includes(Object.keys(value)[0]));
  const base={orderBy:JSON.stringify('listaMaterialesId'),equalTo:JSON.stringify('list'),limitToFirst:1};let denied=0;
  for(const [uid,query]of [['fixture_admin',{}],['fixture_admin',{...base,limitToFirst:2}],['fixture_admin',{orderBy:base.orderBy,equalTo:base.equalTo,limitToLast:1}],['fixture_admin',{...base,orderBy:JSON.stringify('other')}],['fixture_admin',{...base,equalTo:JSON.stringify('unknown')}],['fixture_admin',{...base,equalTo:'1'}],['viewer',base]]){
   const response=await native.request('sisventas/ordenes','GET',undefined,uid,query);assert.equal(response.status,401,JSON.stringify({uid,query})+' '+await response.text());denied++;
  }
  assert.equal((await native.request('sv_access_resets/fixture_admin/required','PUT',true)).status,200);
  assert.equal((await native.request('sisventas/ordenes','GET',undefined,'fixture_admin',base)).status,401);denied++;
  assert.equal(denied,8);assert.deepEqual(await native.get('sisventas'),state.sisventas);
  console.log(JSON.stringify({sdkRows:Object.keys(value).length,negativeQueriesDenied:denied,rulesCompileMs:native.rulesCompileMs,businessWrites:0}));
 }finally{try{if(db)DB.goOffline(db);if(app)await App.deleteApp(app);}finally{await native?.close();}}
});
