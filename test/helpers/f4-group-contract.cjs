'use strict';
// Contrato cerrado para el grupo demo. Sin credenciales en claro ni destinos libres.
const a=require('node:assert/strict');
const {digest}=require('../../cotizador/labor-guard');
const Plan=require('../../cotizador/local-admin-delete-plan-v4');
const Directory=require('../../cotizador/client-account-directory');
const key='demoSitesManifestV2';
const target=Object.freeze({scope:'grupo',groupKey:'demoSites'});
function checkOwners(raw){
 const group=raw['sisventas/clientes_unificados'].demoSites;
 a.equal(group.principalLegacyFbKey,'demoMain');
 a.deepEqual([...group.legacyFbKeys].sort(),['demoKeep','demoMain','demoSecond']);
 a.equal(group.cantidadSedes,3);
 for(const id of group.legacyFbKeys){
  const row=raw['sisventas/clientes'][id];
  a.equal(row.activo,false);a.equal(row.activoRevision,2);
  a.equal(group.sedes[raw['sisventas/clientes_unificados_indice'][id].sedeKey].activo,false);
 }
 const id=raw['sisventas/clientes'].demoSecond.id;
 a.equal(id,'102');
 for(const [branch,alias,owner] of [['credencialesPorCliente','demoMain','demoMain'],['credenciales',id,'demoSecond']]){
  const proof=raw['sisventas/'+branch][alias];
  a.equal(proof.owner,owner);a.equal(proof.exclusive,true);
 }
}
async function inspect(frame,claims,reader,cut){
 const {data,revision,databaseId}=cut;
 const {patch,operationId:id,lease,preconditions:old,review}=frame;
 a.equal(frame.purpose,'clientDelete');a.equal(frame.clientKey,key);
 a.equal(data.sv_chat_roles.u.activo,true);a.equal(data.sv_chat_roles.u.rol,'admin');
 a.equal(data.sv_access_resets.u.version,1);a.ok(!data.sv_access_resets.u.required);
 a.equal(data.sv_sale_financial_dependencies.v1.coverage.unresolved,0);
 for(const name of ['sv_client_accounts_config','sv_client_history_config','sv_labor_config'])a.equal(data[name].ready,true);
 a.equal(data.sv_sale_delete_relations.config.ready,true);
 a.equal(frame.role,'admin');a.equal(frame.accessVersion,1);
 a.equal(frame.actorUid,'u');a.equal(claims.uid,'u');
 a.equal(review.databaseId,databaseId);a.equal(review.revision,revision);
 a.equal(review.source,digest(data));a.equal(review.clientKey,key);
 a.equal(review.id,id);a.equal(review.purpose,frame.purpose);
 a.equal(review.actor.uid,frame.actorUid);a.equal(review.actor.role,'admin');
 a.equal(review.actor.permissionRevision,frame.permissionRevision);
 a.equal(review.actor.accessVersion,frame.accessVersion);
 a.equal(review.actor.cutId,frame.cutId);a.equal(frame.cutId,'fixture-cut');
 const {hash,...body}=review;
 a.equal(hash,digest(body));a.equal(lease.digest,hash);a.equal(lease.actorUid,'u');
 const raw=Object.fromEntries(Plan.roots.map(p=>{
  a.ok(Object.hasOwn(old,p));return [p,reader(p)??{}];
 }));
 checkOwners(raw);
 const actor=Plan.rights({uid:'u',role:'admin',impersonating:false,permissionRevision:frame.permissionRevision,canDeleteClient:true});
 const args={databaseId,cutId:frame.cutId};
 const plan=await Plan.build({...args,raw,actor,operation:{id,target,reverseSales:[]}});
 a.deepEqual(plan.patch,{});a.deepEqual(review.counts,plan.counts);
 const expected=plan.finish({...args,id,raw:structuredClone(raw)});
 const directory=r=>Directory.prepare({clients:r['sisventas/clientes'],index:r['sisventas/clientes_unificados_indice'],structures:r['sisventas/clientes_unificados']});
 const before=directory(raw),after=directory(Plan.apply(raw,expected));
 for(const path of new Set([...Object.keys(before),...Object.keys(after)])){
  a.deepEqual(reader(path),before[path]??null);
  if(!Object.hasOwn(after,path))expected[path]=null;
  else a.deepEqual(after[path],before[path]);
 }
 const receipt='sv_labor_receipts/'+id;
 a.equal(reader(receipt),null);a.equal(patch[receipt].actorUid,'u');
 a.equal(patch[receipt].digest,hash);a.equal(patch[receipt].fence,lease.fence);
 a.deepEqual(patch[receipt].result,{operationId:id,counts:plan.counts});
 for(const path of Object.keys(patch))a.ok(Object.hasOwn(old,path));
 a.deepEqual(patch,{...expected,sv_labor_guard:null,[receipt]:patch[receipt]});
}
module.exports={key,target,inspect,checkOwners};
