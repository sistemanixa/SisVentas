'use strict';
// Server-only, one-operation delegation. The JSON command cannot mint it.
const issued=new WeakMap(),key=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v);
const hash=v=>require('./labor-guard').digest(v),fail=()=>Object.assign(Error('La evidencia de la OT cambió. Volvé a abrir la venta.'),{statusCode:409,code:'SV_CLAIM_DOCUMENTARY_CHANGED'});
function issue({uid,body,at}){
 if(!key(uid)||!key(body?.id)||!key(body.reclamoKey)||!['detach-sale','detach-ot'].includes(body.mode)||!Number.isSafeInteger(at))throw fail();
 const capability=Object.freeze({});issued.set(capability,{uid,id:body.id,claimKey:body.reclamoKey,mode:body.mode,bodyHash:hash(body),at,bound:null});return capability;
}
function evidence(orders,checklists){return Object.entries(orders).map(([otKey,ot])=>({otKey,numero:String(ot.id||''),checklist:checklists[otKey]===null?null:{revision:checklists[otKey].revision,sha256:hash(checklists[otKey])}}));}
function bind(capability,{orders,checklists,claimAfter,patch}){
 const c=issued.get(capability);if(!c||Object.keys(orders).length!==1)throw fail();
 for(const [id,ot]of Object.entries(orders)){
  if(!key(id)||!Object.hasOwn(checklists,id)||checklists[id]===undefined)throw fail();
  require('./sale-delete-activity').assertNoPhysicalOT(ot,{allowDocumentary:true});
  require('./ot-checklist-model').validate(checklists[id]);
 }
 const kept=evidence(orders,checklists);
 if(!Object.values(claimAfter?.historial||{}).some(row=>row?.actorUid===c.uid&&row.ts===c.at&&Array.isArray(row.evidenciaOTRetirada)&&hash(row.evidenciaOTRetirada)===hash(kept)))throw fail();
 if(!patch||hash(patch['sisventas/reclamos/'+c.claimKey])!==hash(claimAfter)||Object.keys(orders).some(id=>patch['sisventas/ordenes_trabajo/'+id]!==null))throw fail();
 const bound={orders:Object.fromEntries(Object.entries(orders).map(([id,ot])=>[id,{original:hash(ot),checklist:hash(checklists[id])}])),claimAfter:hash(claimAfter),patch:hash(patch)};
 if(c.bound&&hash(c.bound)!==hash(bound))throw fail();c.bound=bound;
}
function matches({actor,lease,path,before,checklist,patch}){
 const c=issued.get(actor?.claimChildDocumentary),id=path.split('/')[2],saved=c?.bound?.orders[id];
 if(!saved||path!=='sisventas/ordenes_trabajo/'+id||actor.mode!=='user'||actor.role!=='admin'||actor.operation!=='sale-delete'||actor.financialAction!=='ventas.eliminar'||actor.uid!==c.uid||actor.claims?.uid!==c.uid||lease.actorUid!==c.uid||actor.opId!==c.id||lease.opId!==c.id||actor.transportDigest!==c.bodyHash||actor.input?.mode!==c.mode||actor.input.reclamoKey!==c.claimKey||patch[path]!==null)return false;
 if(Object.keys(patch).some(p=>p==='sv_ot_checklists'||p.startsWith('sv_ot_checklists/')))return false;
 return hash(before)===saved.original&&hash(checklist)===saved.checklist&&hash(patch['sisventas/reclamos/'+c.claimKey])===c.bound.claimAfter&&hash(patch)===c.bound.patch;
}
module.exports={issue,evidence,bind,matches};
