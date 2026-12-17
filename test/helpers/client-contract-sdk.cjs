'use strict';
// Seguridad aporta su laboratorio ya iniciado y su SDK. Este módulo no crea
// entornos, no instala reglas y no se ejecuta al importarlo.
const a=require('node:assert/strict');
const {exercise,scenarios,sha}=require('./client-contract-local.cjs');
const {apply}=require('./labor-ui-flow.cjs');
function leaves(value,p='',out={}){
 if(value!=null&&typeof value==='object'){
  for(const [k,v] of Object.entries(value))leaves(v,p+'/'+k,out);
 }else if(value!=null)out[p]=value;
 return out;
}
module.exports=async function checkClient({em,env,dep,rulesHash}){
 a.equal(rulesHash,sha);
 const url=new URL(em.base);
 a.equal(url.origin,em.base);a.equal(url.protocol,'http:');a.equal(url.hostname,'127.0.0.1');
 a.match(em.ns,/^demo-[a-z0-9-]+$/);a.equal(env.projectId,em.ns);
 a.equal(env.emulators.database.host,url.hostname);a.equal(Number(env.emulators.database.port),Number(url.port));
 const {ref,set,update}=dep('firebase/database');
 const report=[];
 for(const mode of scenarios)for(const revoked of [false,true]){
  if(mode==='domicilio'){
   if(!revoked){
    const local=await exercise(mode,()=>a.fail('No corresponde enviar el plan de OT'));
    report.push({mode,stage:'local',blocked:local.blocked,native:false});
   }
   continue;
  }
  const row={mode,revoked,lock:false,committed:false};
  report.push(row);
  const denied=Error('Rechazo local');
  try{
   await exercise(mode,async({method,path,body,auth,before})=>{
    a.equal(auth.uid,method==='PUT'?'sv-labor-service':'u');
    const claims={...auth.token};
    for(const field of ['uid','sub','user_id'])if(Object.hasOwn(claims,field)){
     a.equal(claims[field],auth.uid);delete claims[field];
    }
    if(method==='PUT')await em.seed(before);
    else if(revoked){
     const response=await em.request('sv_chat_roles/u/activo','PUT',false);
     a.equal(response.ok,true);await response.body?.cancel();
    }
    const expected=await em.get();
    const db=env.authenticatedContext(auth.uid,claims).database();
    row.stage=method;
    try{
     if(method==='PUT'){
      a.equal(path,'sv_labor_guard');await set(ref(db,path),body);row.lock=true;
      a.deepEqual(leaves(await em.get(path)),leaves(body));return;
     }
     a.equal(method,'PATCH');a.equal(path,'');row.targets=Object.keys(body).length;
     await update(ref(db),body);row.committed=true;
    }catch(error){
     if(!/permission[_ -]?denied/i.test(error.code+' '+error.message))throw error;
     a.deepEqual(await em.get(),expected);row.intact=true;throw denied;
    }
    apply(expected,body);a.deepEqual(leaves(await em.get()),leaves(expected));
    const receipt=await em.get('sv_labor_receipts/'+claims.opId);
    a.equal(receipt.digest,claims.digest);a.equal(receipt.fence,claims.fence);
    row.receipt=true;
   });
  }catch(error){if(error!==denied)throw error;}
  row.expected=!revoked;
  row.ok=row.lock&&row.committed===row.expected&&(row.committed?row.receipt:row.intact);
 }
 return report;
};
