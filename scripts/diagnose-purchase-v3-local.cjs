'use strict';
// Explicit, fictional emulator diagnosis. NEVER emits deployable Rules.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),N=require('../test/helpers/ot-fields-native-rules-fixture.cjs'),Builder=require('./lib/purchase-approved-direct-v3-rules.cjs');
const dep=require('node:module').createRequire('C:/SisVentas/tmp/firebase-security-tools/package.json'),App=dep('firebase/app'),DB=dep('firebase/database');
function rewrite(node,kind){for(const [name,value]of Object.entries(node)){if(name===kind)node[name]=true;else if(!name.startsWith('.')&&value&&typeof value==='object')rewrite(value,kind);}}
async function run(){
 if(process.env.SV_PURCHASE_FICTIONAL_DIAG!=='1')throw Error('Requiere habilitación explícita de diagnóstico ficticio.');
 const file=process.env.SV_PURCHASE_V3_FIXTURE,base=process.env.SV_PURCHASE_RULES_BASE;if(!file||!base)throw Error('Faltan snapshots locales.');
 const f=JSON.parse(fs.readFileSync(file,'utf8')),uid=f.approval.actorUid,op=f.approval.operationId;
 if(uid!=='fixture_admin'||op!=='purchase_receipt_v3_0001'||Object.keys(f.state.sisventas.ventas).join(',')!=='sale')throw Error('Sólo se admite la fixture canónica ficticia.');
 const original=Builder.build(JSON.parse(fs.readFileSync(base,'utf8'))),dir=fs.mkdtempSync(path.join(os.tmpdir(),'sv-v3-diagnosis-')),rulesFile=path.join(dir,'rules.private.json');fs.writeFileSync(rulesFile,JSON.stringify(original));
 const runtime=N.prerequisites();runtime.rulesBase=rulesFile;runtime.missing=runtime.missing.filter(x=>!x.startsWith('SV_OT_FIELDS_RULES_BASE='));if(runtime.missing.length)throw Error(runtime.missing.join('; '));
 const native=await N.create({sourceRoot:path.resolve(__dirname,'..'),state:{},runtime,exactRules:true});
 const app=App.initializeApp({projectId:native.ns,databaseURL:'https://'+native.ns+'.firebaseio.com'},'v3-diagnosis-'+Date.now()),db=DB.getDatabase(app);DB.connectDatabaseEmulator(db,'127.0.0.1',Number(new URL(native.base).port),{mockUserToken:{sub:uid,user_id:uid}});
 try{
  const report=[];
  for(const mode of ['original','validation-isolated','writes-isolated']){
   const rules=structuredClone(original);if(mode==='validation-isolated')rules.rules['.write']=true;if(mode==='writes-isolated')rewrite(rules.rules,'.validate');
   const response=await native.request('.settings/rules','PUT',rules);if(response.status!==200)throw Error(await response.text());
   const state={...structuredClone(f.state),sv_labor_config:{schema:1,ready:true},sv_chat_roles:{[uid]:{rol:'admin',activo:true}},sv_permisos:{admin:{indiceVersion:2,indiceRevision:1,indiceModulos:{balancecompra:true,ordenes:true,detalle:true,productos:true,venta:true},acciones:{ventas:{corregirCosto:true}}}},sv_purchase_approvals:{[op]:structuredClone(f.approval)},sv_purchase_approval_sources:{[op]:f.privateSource}};state.sv_purchase_approvals[op].createdAt=Date.now();state.sv_purchase_approvals[op].expiresAt=Date.now()+60000;
   const seeded=await native.request('','PUT',state);if(!seeded.ok)throw Error('No se sembró la fixture.');
   try{await DB.update(DB.ref(db),f.patch);report.push({mode,result:'allowed'});}catch(error){if(!/permission.denied/i.test(error.code||error.message))throw error;report.push({mode,result:'denied'});}
  }
  fs.writeFileSync(path.join(dir,'result.private.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({fictionalOnly:true,diagnosisNotAcceptance:true,report,artifacts:dir}));
 }finally{DB.goOffline(db);await App.deleteApp(app);await native.close();}
}
run().catch(error=>{console.error(error.message);process.exitCode=1;});
