'use strict';
// Sólo cotejo offline. Ninguna salida constituye una autorización o un token.
const {isDeepStrictEqual}=require('node:util');
const prefixes=Object.freeze({
  labor:'sisventas:labor-write-attempts:v1',
  stockCreate:'sisventas:purchase-stock-create:v1:',
  delivery:'sv.manualDelivery.pending.v2:',
  purchase:'sv:purchase:commercial:',
  exterior:'sv:purchase:exterior-direct:',
  cash:'sv:cash:pending:v1:',
  transition:'sv.transition.v1:',
  sale:'sv.sale.create.v1:',
  clientDelete:'sv.client.delete.v4:',
  adminDelete:'sv.admin.delete.v4:',
  claim:'sv4.claim:',
  agenda:'sv.agenda.v4/',
  equipment:'sv.equipment.create.v1:',
  receipt:'sv.oc.receipt.pending.v1:',
  annul:'sv.oc.annul.v1:',
  ot:'sv.stock.pending.v1:',
  count:'sv:count:1:'
});
const families=Object.entries(prefixes);
const validId=x=>typeof x==='string'&&x.trim()!==''&&x.trim()===x;
const roster=ids=>Array.isArray(ids)&&ids.length>0&&new Set(ids).size===ids.length&&Array.from(ids).every(validId);
function scan(storage,blocked){
  const size=storage.length;
  if(!Number.isSafeInteger(size)||size<0)throw Error();
  const keys=new Set();
  for(let i=0;i<size;i++){
    const key=storage.key(i);
    if(typeof key!=='string'||keys.has(key))throw Error();
    keys.add(key);
    const hit=families.find(([,prefix])=>key.startsWith(prefix));
    if(hit)blocked.add(hit[0]);
  }
  if(storage.length!==size)throw Error();
  return keys;
}
const required=['writersExcluded','legacyRetired','recoveryAvailable','backupVerified',
  'eventsCovered','approvalsSettled','projectionsCurrent','originsConsistent','permissionsCurrent'];
const empty=['pending','active','unresolved','inFlight','unapplied','unprojected'];
// Sólo metadatos de cortes ficticios, con identificadores opacos consistentes.
// La frontera de solicitudes debe provenir de un registro independiente.
function decisions(pin,cut){
  const ids=pin.purchaseIds,rows=cut.purchases;
  if(!Array.isArray(ids)||(ids.length&&!roster(ids))||!Array.isArray(rows)||rows.length!==ids.length||
     cut.ingressClosed!==true||cut.ready!==false||cut.expiryEnforced!==true)return false;
  const byId=new Map(rows.map(row=>[row.id,row]));
  if(byId.size!==ids.length)return false;
  for(const id of ids){
    const row=byId.get(id);
    if(!row||!validId(row.actor)||row.pending!==null||row.active!==null||row.verified!==true)return false;
    const {approval,receipt,projection}=row;
    const matches=x=>x?.operationId===id&&x.actorUid===row.actor;
    if(approval!==null){
      if(!matches(approval)||![1,2].includes(approval.schema)||
         !Number.isSafeInteger(approval.createdAt)||approval.createdAt<=0||
         !Number.isSafeInteger(approval.expiresAt)||approval.expiresAt<=approval.createdAt||
         approval.expiresAt>cut.now)return false;
    }
    if(row.kind==='resolve'){
      const target=byId.get(row.target);
      if(!target||target.kind!=='original'||target.actor!==row.actor||!target.receipt||
         approval?.status!=='resolved'||approval.targetOperationId!==row.target||
         approval.committed!==target.receipt.committed||receipt!==null||projection!==null)return false;
      continue;
    }
    if(row.kind!=='original'||(approval?.status!==undefined&&approval.status!=='rejected'))return false;
    if(receipt===null){
      if(approval?.status!=='rejected'||projection!==null)return false;
      continue;
    }
    if(!matches(receipt)||receipt.schema!==1||receipt.approvalId!==id)return false;
    if(receipt.committed===true){
      if(!approval||approval.status!==undefined||receipt.rejected!==undefined||
         !matches(projection)||projection.complete!==true||projection.indicesCurrent!==true)return false;
    }else if(receipt.committed!==false||receipt.rejected!==true||projection!==null||
      !rows.some(r=>r.kind==='resolve'&&r.target===id))return false;
  }
  return true;
}
function qualify(cut,expected,blocked){
  if(!decisions(expected,cut))blocked.add('purchase');
  for(const key of ['database','cutId','fence','generation','revision','clients']){
    if(!isDeepStrictEqual(cut[key],expected[key]))blocked.add('scope');
  }
  for(const key of required)if(cut[key]!==true)blocked.add(key);
  for(const key of empty)if(cut[key]!==0)blocked.add(key);
  if(!Number.isSafeInteger(cut.now)||cut.now<=0||!Number.isSafeInteger(cut.expiresAt)||
    cut.now>=cut.expiresAt)blocked.add('clock');
}
async function review({expected,authority,clients}={}){
  const blocked=new Set();
  try{
    const pin=structuredClone(expected);
    if(![pin.database,pin.cutId,pin.generation,pin.fence].every(validId)||
      !Number.isSafeInteger(pin.revision)||pin.revision<1||!roster(pin.clients)||
      !(clients instanceof Map)||clients.size!==pin.clients.length)throw Error();
    const before=structuredClone(await authority());
    qualify(before,pin,blocked);
    const samples=[];
    for(const id of pin.clients){
      const client=clients.get(id);
      if(!client||client.memoryPending!==0||client.observable!==true)throw Error();
      for(const kind of ['sessionStorage','localStorage']){
        const storage=client[kind];
        samples.push({client,kind,storage,keys:scan(storage,blocked)});
      }
    }
    const after=structuredClone(await authority());
    qualify(after,pin,blocked);
    if(!isDeepStrictEqual(before.purchases,after.purchases))blocked.add('changed');
    if(after.now<before.now||after.now>=before.expiresAt||after.expiresAt!==before.expiresAt)blocked.add('clock');
    for(const {client,kind,storage,keys} of samples){
      if(client[kind]!==storage||client.observable!==true||client.memoryPending!==0||
        !isDeepStrictEqual(keys,scan(storage,blocked)))blocked.add('changed');
    }
    if(clients.size!==pin.clients.length||pin.clients.some((id,i)=>clients.get(id)!==samples[i*2].client))blocked.add('changed');
  }catch{blocked.add('unknown');}
  return {status:blocked.size?'blocked':'review-only',reasons:[...blocked].sort()};
}
module.exports={review,prefixes};
