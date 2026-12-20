'use strict';
const {createLaborGuard,digest}=require('./labor-guard');
const {verifyCreation}=require('./claim-sale-creation-trial-v4');
const command=require('./claim-delete-command');
const check=v=>{if(!v)throw Object.assign(Error('Retiro de origen sin verificar.'),{code:'SV_RETIRE_REVIEW'});};
const key=k=>typeof k==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(k)&&!['constructor','prototype','__proto__'].includes(k);
const same=(a,b)=>digest(a)===digest(b);
const root='sv_claim_sale_creation/v1/',receipts='sv_labor_receipts/';
// Sólo almacén coordinado ficticio. commitIfCurrent verifica la revisión completa
// y la función de cotejo dentro de una única decisión de escritura.
function openTrial({kind,store,authorize,current}){
 check(kind==='v4-fictional'&&typeof store.commitIfCurrent==='function');
 return async function retire(input){
  const {body,saleKey,creationId}=structuredClone(input);
  check(body&&Object.keys(input).sort().join(',')==='body,creationId,saleKey');
  check(key(saleKey)&&key(creationId)&&creationId.length>=8&&creationId!==body.id);
  check(body.mode===undefined||body.mode==='detach-sale'&&body.targetKey===saleKey);
  check(key(body.reclamoKey)&&key(body.id)&&body.id.length>=8);
  const session=structuredClone(current()),actor=structuredClone(await authorize());
  check(key(session.uid)&&Number.isSafeInteger(session.access)&&session.access>0&&Number.isSafeInteger(session.revision)&&session.revision>0);
  const verifyActor=async who=>{
   const auth=await authorize();
   check(session.active===true&&session.role==='admin'&&key(session.base)&&key(session.session)&&same(session,current()));
   check((!auth.realUid||auth.realUid===session.uid)&&!session.impersonating&&!session.viewing&&!auth.viewing&&!auth.claims.svPasswordChangeRequired&&auth.claims.uid===session.uid);
   check(who.uid===session.uid&&auth.uid===session.uid&&auth.claims.svAccessVersion===session.access&&same(who.claims,auth.claims));
  };
  const claimKey=body.reclamoKey,sp='sisventas/ventas/'+saleKey,cp='sisventas/reclamos/'+claimKey;
  const live=root+'bySale/'+saleKey,archive=root+'retired/'+creationId;
  const paths=[sp,cp,live,archive,receipts+creationId,receipts+body.id,'sv_chat_roles/'+actor.uid,'sv_permisos/admin','sv_access_resets/'+actor.uid];
  function rights([profile,p,reset]){
   check(profile?.activo===true&&profile.rol==='admin'&&reset?.required===false&&reset.version===session.access);
   check(p?.indiceVersion===2&&p.indiceRevision===session.revision&&p.acciones?.soporte?.eliminar===true&&p.acciones?.ventas?.eliminar===true);
   for(const m of ['venta','soporte'])check(p.indiceModulos?.[m]===true&&!p.bloqueados?.[m]&&!Object.values(p.bloqueados||{}).includes(m));
  }
  let initial,record;
  const guarded={...store,commit:(patch,lease,identity)=>store.commitIfCurrent(patch,lease,identity,get=>{
   check(same(session,current())&&same(initial,paths.map(p=>get(p))));
   const receipt=patch[receipts+body.id];
   check(lease.opId===body.id&&receipt.fence===lease.fence&&receipt.actorUid===session.uid&&receipt.digest===digest(body));
   check(patch[sp]===null&&patch[live]===null&&same(patch[archive],record)&&receipt.result.retirementHash===digest(record));
   check(body.mode?patch[cp]&&['ventaKey','ventaId','ventaFbKey'].every(k=>!Object.hasOwn(patch[cp],k)):patch[cp]===null);
  })};
  const real=createLaborGuard({store:guarded,commercialPages:true,clientAccounts:true,clientHistory:true,
   operationalSummaries:true,saleDeleteRelations:true,saleDeleteActivity:true,saleFinancialDependencies:true});
  const guard={...real,run:(op,work)=>real.run(op,async scope=>{
   check(op.input.ventaKey===saleKey);
   initial=await Promise.all(paths.map(p=>scope.get(p)));
   rights(initial.slice(6));
   const [sale,claim,event,previous,origin,prior]=initial;
   check(event?.operationId===creationId&&!previous&&!prior&&initial[7]?.indiceRevision===session.revision);
   check(await verifyCreation({saleKey,claimKey,sale,claim,context:session,readPoint:p=>scope.get(p)}));
   const result=await work(scope);
   check(result.committed&&result.ventaKey===saleKey&&result.reclamoKey===claimKey);
   record={schema:1,event,originHash:digest(origin),removedBy:body.id,actorUid:session.uid,requestHash:digest(body),fence:scope.lease.fence};
   await scope.update({[live]:null,[archive]:record});
   scope.beforeCommit(async({readFresh})=>{
    await verifyActor(actor);
    check(same(initial,await Promise.all(paths.map(p=>readFresh(p)))));
   });
   return {...result,retirementHash:digest(record)};
  })};
  const result=await command.create({guard,store:guarded,verifyActor,enabled:true}).execute(actor,body);
  const [saved,receipt,origin]=await Promise.all([archive,receipts+body.id,receipts+creationId].map(p=>store.read(p)));
  const access=await Promise.all(paths.slice(6).map(p=>store.read(p)));
  rights(access);
  await verifyActor(actor);
  check(same(access,await Promise.all(paths.slice(6).map(p=>store.read(p))))&&same(current(),session));
  check(saved?.removedBy===body.id&&saved.actorUid===session.uid&&saved.requestHash===digest(body)&&saved.event.base===session.base);
  check(saved.event.operationId===creationId&&saved.event.creation.saleKey===saleKey&&saved.event.creation.claimKey===claimKey);
  check(origin&&saved.originHash===digest(origin)&&origin.result.creationHash===digest(saved.event));
  check(receipt?.fence===saved.fence&&receipt.actorUid===session.uid&&receipt.digest===saved.requestHash&&same(receipt.result,result)&&result.retirementHash===digest(saved));
  return result;
 };
}
module.exports={openTrial};
