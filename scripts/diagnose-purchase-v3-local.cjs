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
  async function attempt(mode,rules){
   const response=await native.request('.settings/rules','PUT',rules);if(response.status!==200)throw Error(await response.text());
   const state={...structuredClone(f.state),sv_labor_config:{schema:1,ready:true},sv_chat_roles:{[uid]:{rol:'admin',activo:true}},sv_permisos:{admin:{indiceVersion:2,indiceRevision:1,indiceModulos:{balancecompra:true,ordenes:true,detalle:true,productos:true,venta:true},acciones:{ventas:{corregirCosto:true}}}},sv_purchase_approvals:{[op]:structuredClone(f.approval)},sv_purchase_approval_sources:{[op]:f.privateSource}};state.sv_purchase_approvals[op].createdAt=Date.now();state.sv_purchase_approvals[op].expiresAt=Date.now()+60000;
   const seeded=await native.request('','PUT',state);if(!seeded.ok)throw Error('No se sembró la fixture.');
   let result='allowed';try{await DB.update(DB.ref(db),f.patch);}catch(error){if(!/permission.denied/i.test(error.code||error.message))throw error;result='denied';}report.push({mode,result});console.log(JSON.stringify({mode,result}));return result;
  }
  if(process.env.SV_PURCHASE_DIAG_BISECT==='target-components'){
   const P=require('./lib/purchase-approved-v3-proof-rules.cjs'),parts=P.scalarProofParts({post:'newData'+'.parent()'.repeat(5),approval:"root.child('sv_purchase_approvals').child($op)",receipt:'newData'+'.parent()'.repeat(3),group:'targets',pathRule:node=>node+'.isString() && '+node+'.val().matches(/'+Builder.targetPattern+'/)'});
   for(let index=0;index<parts.length;index++){const rules=structuredClone(original);rewrite(rules.rules,'.validate');rules.rules.sv_purchase_receipts.$op.proofs.targets.$slot['.validate']=parts[index];await attempt('target-component-'+index,rules);}
  }else if(process.env.SV_PURCHASE_DIAG_BISECT==='validate'){
   let candidates=[];
   function collect(node,parts=[]){if(Object.hasOwn(node,'.validate'))candidates.push({parts,value:node['.validate']});for(const [key,value]of Object.entries(node))if(!key.startsWith('.')&&value&&typeof value==='object')collect(value,[...parts,key]);}
   collect(original.rules);
   const control=structuredClone(original);rewrite(control.rules,'.validate');if(await attempt('no-validation-control',control)!=='allowed')throw Error('El control de aislamiento ya no admite la fixture.');
   while(candidates.length>1){const selected=candidates.slice(0,Math.ceil(candidates.length/2)),rules=structuredClone(control);for(const entry of selected)entry.parts.reduce((node,key)=>node[key],rules.rules)['.validate']=entry.value;const result=await attempt('validate-half-'+selected.length,rules);candidates=result==='denied'?selected:candidates.slice(selected.length);}
   const isolated=structuredClone(control),entry=candidates[0];entry.parts.reduce((node,key)=>node[key],isolated.rules)['.validate']=entry.value;if(await attempt('single-validation-confirmation',isolated)!=='denied')throw Error('No se confirmó la validación aislada.');
   report.push({failingValidation:entry.parts.join('/'),expression:entry.value});
  }else for(const mode of ['original','validation-isolated','writes-isolated']){
   const rules=structuredClone(original);if(mode==='validation-isolated')rules.rules['.write']=true;if(mode==='writes-isolated')rewrite(rules.rules,'.validate');await attempt(mode,rules);
  }
  fs.writeFileSync(path.join(dir,'result.private.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({fictionalOnly:true,diagnosisNotAcceptance:true,report,artifacts:dir}));
 }finally{DB.goOffline(db);await App.deleteApp(app);await native.close();}
}
run().catch(error=>{console.error(error.message);process.exitCode=1;});
