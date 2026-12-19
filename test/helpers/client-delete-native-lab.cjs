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
const Conditional=require('./client-delete-conditional.cjs');
async function run({em,dep,dir}){
 a.equal(em.ns,'demo-ot-fields-ui');
 a.match(em.base,/^http:\/\/127\.0\.0\.1:[1-9][0-9]{3,4}$/);
 const port=Number(new URL(em.base).port);
 a.ok(![8080,8765,8766].includes(port));
 const {initializeTestEnvironment}=dep('@firebase/rules-unit-testing');
 const {ref,get,onValue,runTransaction}=dep('firebase/database');
 const env=await initializeTestEnvironment({projectId:em.ns,database:{host:'127.0.0.1',port}});
 try{
  const source=await em.get(),plan=prepare(source,dir,em.ns),ticket=Conditional.journal(plan);
  const connect=()=>env.authenticatedContext('u',{svAccessVersion:1}).database();
  const db=connect(),root=ref(db,'sisventas'),editor=connect();
  a.equal(new URL(root.toString()).hostname,'127.0.0.1');
  const options={applyLocally:false};

  let transactions=0;
  const transaction=cb=>{transactions++;return runTransaction(root,cb,options);};
  const denied=e=>{
   const value=String(e.code||e.message||'');
   if(!/permission[_ -]denied/i.test(value))throw e;
   return 'PERMISSION_DENIED';
  };
  // El observador del arnés no presta sus lecturas al SDK autenticado.
  let access='not-read';
  const read=async()=>{
   try{const row=(await get(root)).val();access='ALLOW';return row;}
   catch(e){access=denied(e);throw e;}
  };
  const path='sisventas/clientes/segunda',row=source.sisventas.clientes.segunda;
  const revised={...row,activoRevision:row.activoRevision+1};
  const target=ref(editor,path);
  let edit='pending',release=()=>{};
  try{
   const seen=await new Promise((resolve,reject)=>{release=onValue(target,snap=>resolve(snap.val()),reject);});
   a.deepEqual(seen,row);
   const response=await runTransaction(target,v=>require('node:util').isDeepStrictEqual(v,row)?revised:undefined,options);
   edit=response.committed?'committed':'aborted';
  }catch(e){edit=denied(e);}finally{release();}
  const changed=await em.get();
  a.deepEqual(changed,edit==='committed'?put(source,path.split('/'),revised):source);
  const valid=()=>ref(db,'sisventas').toString()===root.toString()&&changed.sv_chat_roles.u.activo===true&&
   changed.sv_chat_roles.u.rol==='admin'&&changed.sv_access_resets.u.version===1&&
   changed.sv_permisos.admin.acciones.clientes.eliminar===true&&
   changed.sv_permisos.admin.indiceRevision===source.sv_permisos.admin.indiceRevision;
  let outcome;
  if(edit==='committed'){
   try{outcome=await Conditional.commit({ref:ticket,after:plan.after.sisventas,read,transaction,valid});}
   catch(e){outcome=denied(e);}
   a.ok(['PERMISSION_DENIED','stale'].includes(outcome));
  }else outcome='no-concurrent-edit';
  a.deepEqual(await em.get(),changed);
  a.deepEqual(Conditional.load(ticket).source,source);
  return {access,edit,outcome,transactions,backupVerified:true,unchangedAtCommit:true,
   reviewedRevision:row.activoRevision,storedRevision:changed.sisventas.clientes.segunda.activoRevision};
 }finally{await env.cleanup();}
}
module.exports={state,prepare,run};
