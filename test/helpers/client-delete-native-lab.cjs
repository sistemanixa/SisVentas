'use strict';
// Ensayo de admisión exclusivamente local. Nunca se registra como escritor.
const a=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {randomUUID}=require('node:crypto');
const {digest,put}=require('../../cotizador/labor-guard');
const {normalizeRtdb}=require('../../cotizador/payment-membership-index');
const Scope=require('../../cotizador/client-scope-plan-v4');
const {fixture}=require('./scoped-client-fixture.cjs');
function state(){
 const f=fixture('grupo'),raw={};
 for(const k of ['principal','segunda']){
  Object.assign(f.row('clientes')[k],{activo:false,activoRevision:2});
  f.group.sedes['sede_'+k].activo=false;
 }
 for(const d of ['clientes','clientes_unificados','clientes_unificados_indice'])raw[d]=f.row(d);
 const marker=owner=>({kind:'v4-fictional',owner});
 raw.credencialesPorCliente={principal:{demoA:marker('principal')},otro:{demoC:marker('otro')}};
 raw.credenciales={'102':{demoB:marker('segunda')}};
 return normalizeRtdb({sisventas:raw,sv_chat_roles:{u:{activo:true,rol:'admin'}},
  sv_access_resets:{u:{required:false,version:1}},
  sv_permisos:require('../../js/core/permission-index').build({admin:{bloqueados:[],permitidos:[],
   acciones:{clientes:{editar:true,eliminar:true}}}})});
}
function prepare(source,dir,ns){
 a.deepEqual(source,state());
 const {sisventas:raw,sv_permisos:{admin}}=source;
 a.equal(admin.acciones.clientes.eliminar,true);
 const originals=Object.fromEntries(Scope.roots.map(p=>[p,structuredClone(raw[p.split('/')[1]]||{})]));
 for(const d of ['credencialesPorCliente','credenciales']){
  for(const [alias,rows]of Object.entries(raw[d])){
   const matches=Object.entries(raw.clientes).filter(([k,r])=>(d==='credenciales'?String(r.id):k)===alias);
   a.equal(matches.length,1);
   const owner=matches[0][0];
   for(const marker of Object.values(rows))a.deepEqual(marker,{kind:'v4-fictional',owner});
   originals['sisventas/'+d][alias]={owner,count:Object.keys(rows).length,exclusive:true,revision:digest(rows)};
  }
 }
 const snapshot={databaseId:ns,cutId:'demo-cut',exhaustive:true,originals};
 const actor={uid:'u',role:'admin',permissionRevision:admin.indiceRevision,impersonating:false,canDeleteClient:true};
 const ctx={actor,target:{scope:'grupo',groupKey:'grupo1'},snapshot};
 const api=Scope.create(),review=api.prepare(ctx),id=randomUUID();
 a.deepEqual(review.counts,{clientes:2,domicilios:2,credenciales:2});
 const file=path.join(dir,id+'.json');
 const body={source,snapshot,id,actor,target:ctx.target};
 fs.writeFileSync(file,JSON.stringify(body),{flag:'wx',mode:0o600,flush:true});
 const backup=JSON.parse(fs.readFileSync(file,'utf8'));
 a.deepEqual(backup,body);
 const patch=api.decide(review,ctx,{databaseId:ns,cutId:snapshot.cutId,backupId:id,verified:true,sourceHash:digest(backup.snapshot)});
 a.equal(Object.keys(patch).length,7);
 let after=source;
 for(const [p,v]of Object.entries(patch)){a.equal(v,null);after=put(after,p.split('/'),v);}
 after=normalizeRtdb(after);
 a.deepEqual(after.sisventas.credencialesPorCliente.otro,raw.credencialesPorCliente.otro);
 return {patch,after,file,hash:digest(body)};
}
async function run({em,dep}){
 a.equal(em.ns,'demo-ot-fields-ui');
 a.match(em.base,/^http:\/\/127\.0\.0\.1:[1-9][0-9]{3,4}$/);
 const port=Number(new URL(em.base).port);
 a.ok(![8080,8765,8766].includes(port));
 const {initializeTestEnvironment}=dep('@firebase/rules-unit-testing');
 const {ref,update}=dep('firebase/database');
 const env=await initializeTestEnvironment({projectId:em.ns,database:{host:'127.0.0.1',port}});
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'demo-client-delete-'));
 try{
  const source=await em.get(),plan=prepare(source,dir,em.ns);
  const db=env.authenticatedContext('u',{svAccessVersion:1}).database();
  const root=ref(db);
  a.equal(new URL(root.toString()).hostname,'127.0.0.1');
  a.deepEqual(await em.get(),source);
  let status='ACCEPT',code=null;
  try{await update(root,plan.patch);}
  catch(e){
   code=String(e.code||'');a.match(code,/permission[_-]denied/i);status='DENY';
  }
  const saved=await em.get();
  a.deepEqual(saved,status==='DENY'?source:plan.after);
  const backup=JSON.parse(fs.readFileSync(plan.file,'utf8'));
  a.equal(digest(backup),plan.hash);a.deepEqual(backup.source,source);
  return {status,code,paths:Object.keys(plan.patch).sort(),unchanged:digest(saved)===digest(source),backupVerified:true,thirdPartyPreserved:true};
 }finally{await env.cleanup();fs.rmSync(dir,{recursive:true,force:true});}
}
module.exports={state,prepare,run};
