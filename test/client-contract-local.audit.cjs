'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto');
const {exercise,scenarios,sha}=require('./helpers/client-contract-local.cjs');
const bytes=fs.readFileSync(process.argv[2]);
a.equal(crypto.createHash('sha256').update(bytes).digest('hex'),sha);
const {rules}=JSON.parse(bytes);
function coverage(path){
 const segments=path.split('/'),prefix=[],write=[],validate=[];
 let node=rules;
 for(let i=0;node;i++){
  if(typeof node['.write']==='string'||node['.write']===true)write.push(prefix.join('/'));
  if(node['.validate']!=null)validate.push(prefix.join('/'));
  if(i===segments.length)break;
  const key=Object.hasOwn(node,segments[i])?segments[i]:Object.keys(node).find(k=>k.startsWith('$'));
  if(!key)break;
  prefix.push(key);node=node[key];
 }
 return {path,write,validate};
}
const roots=['clientes','clientes_unificados','clientes_unificados_indice'].map(k=>rules.sisventas[k]['.write']);
a.equal(new Set(roots).size,1);
for(const part of ['indiceModulos/clientes','svLaborService===true',"auth.token.mode==='commit'",'sv_labor_receipts','sv_labor_guard/fence','sv_labor_guard/digest','sv_labor_guard/expiresAt','svPaymentIndexVersion===1'])a.ok(roots[0].includes(part),part);
async function run(){
 const report={sha,bytes:bytes.length,admission:'not-executed',results:[]};
 for(const mode of scenarios){
  const missingAudit=[];
  const result=await exercise(mode,({method,body,auth,before})=>{
   a.ok(coverage('sv_labor_guard').write.length);
   if(method!=='PATCH')return;
   a.equal(auth.token.svPaymentIndexVersion,1);
   a.equal(auth.token.svClientHistoryWriterVersion,1);
   a.equal(before.sv_chat_roles[auth.uid].activo,true);
   a.equal(before.sv_permisos.admin.indiceModulos.clientes,true);
   a.equal(before.sv_labor_guard.actorUid,auth.uid);
   for(const key of ['opId','digest','fence'])a.equal(before.sv_labor_guard[key],auth.token[key]);
   for(const field of ['dir','direccion']){
    const path='sisventas/ordenes_trabajo/o/'+field;
    if(!Object.hasOwn(body,path))continue;
    const rule=rules.sisventas.ordenes_trabajo.$a[field]['.write'];
    a.ok(rule.includes('sv_ot_fields_audit')&&rule.includes('_svOTFieldsOperation'));
    if(!Object.keys(body).some(p=>p.startsWith('sv_ot_fields_audit/o/')))missingAudit.push(path);
   }
  });
  const entries=result.targets.map(p=>coverage(p.replace(/^sv_labor_receipts\/.+$/,'sv_labor_receipts/fixture')));
  const missing=entries.filter(e=>!e.write.length).map(e=>e.path);
  const summary={mode,expected:result.expected.length,source:result.source.length,targets:entries.length,covered:entries.length-missing.length,missing,missingAudit};
  console.log(JSON.stringify(summary));
  if(mode!=='domicilio'){a.deepEqual(missing,[]);a.deepEqual(missingAudit,[]);}
  else{
   a.deepEqual(missing.map(k=>k.split('/').at(-1)).sort(),['tsUltimaEdicion','usuarioUltimaEdicion']);
   a.equal(missingAudit.length,2);
  }
  report.results.push({...summary,entries});
 }
 if(process.argv[3])fs.writeFileSync(process.argv[3],JSON.stringify(report,null,2),{flag:'wx'});
}
run().catch(e=>{console.error(e);process.exitCode=1;});
