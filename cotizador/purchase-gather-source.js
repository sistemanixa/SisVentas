'use strict';
// Read-only discovery/reuse. Business commits use the existing purchase issuer.
const crypto=require('node:crypto'),F=require('./sale-financial-dependencies-model'),Plan=require('./purchase-gather-plan');
const {compareKeys}=require('./commercial-models/firebase-key-order.v1');
const ListState=require('./commercial-models/purchase-gather-list-state.v1').create({draftView:require('./purchase-gather-draft-view'),simulator:require('./commercial-models/purchase-simulator-dto.v1')});
const ROOT={sale:'sisventas/ventas/',budget:'sisventas/presupuestos/'};
const key=v=>typeof v==='string'&&/^[-A-Za-z0-9_]{1,120}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v),plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const fail=(statusCode=409)=>Object.assign(Error('Los orígenes de compra cambiaron o no están disponibles. Volvé a consultar.'),{code:'SV_PURCHASE_GATHER_REVIEW',statusCode});
function create({authorize,readAsUser,queryPageAsUser,cursorKey,now=Date.now}){
 if([authorize,readAsUser,queryPageAsUser].some(f=>typeof f!=='function')||!Buffer.isBuffer(cursorKey)||cursorKey.length!==32)throw TypeError('Falta el lector autorizado de Compras.');
 async function context(req,kind){const value=await authorize(req,kind);if(!key(value?.actor?.uid)||value.actor.claims?.uid!==value.actor.uid||value.authority?.role!=='admin')throw fail(403);return value;}
 async function fresh(req,kind,before){if(F.digest(await context(req,kind))!==F.digest(before))throw fail(403);}
 async function currentList(listKey,list,actor,signal){
  ListState.structural(list);const snapshots=new Map(),get=async p=>{const v=await readAsUser(p,actor,signal);snapshots.set(p,structuredClone(v));return v;};
  const path='sv_purchase_exterior_drafts/'+listKey,revision=await get(path+'/revision');let draft=null;
  if(revision!==null){const names=['schema','flow','status','sourceReadRevision','simulator'],values=await Promise.all(names.map(k=>get(path+'/'+k)));draft={revision,...Object.fromEntries(names.map((k,i)=>[k,values[i]]))};}
  const counter=await get('sv_purchase_exterior_draft_counters/'+listKey+'/revision');
  ListState.resolve({list,draft,counter:counter===null?null:{revision:counter}});
  return snapshots;
 }
 async function freshLists(states,actor,signal){for(const snapshot of states)for(const [path,value]of snapshot)if(F.sourceDigest(await readAsUser(path,actor,signal))!==F.sourceDigest(value))throw fail();}
 function encode(last,bind){const payload=Buffer.from(JSON.stringify([last,Math.floor(now()/1000)+300])).toString('base64url');return payload+'.'+crypto.createHmac('sha256',cursorKey).update(payload+'|'+bind).digest('base64url');}
 function decode(value,bind){if(value==null)return null;if(typeof value!=='string'||value.length>320||!/^[-A-Za-z0-9_]+\.[-A-Za-z0-9_]{43}$/.test(value))throw fail();const[p,m]=value.split('.'),expected=crypto.createHmac('sha256',cursorKey).update(p+'|'+bind).digest();if(!crypto.timingSafeEqual(expected,Buffer.from(m,'base64url')))throw fail();let data;try{data=JSON.parse(Buffer.from(p,'base64url'));}catch{throw fail();}if(!Array.isArray(data)||data.length!==2||!key(data[0])||!Number.isInteger(data[1])||data[1]<=Math.floor(now()/1000)||data[1]>Math.floor(now()/1000)+300)throw fail();return data[0];}
 async function list(req,body){
  if(!plain(body)||Object.keys(body).some(k=>!['kind','preparationKey','cursor','limit'].includes(k))||!Object.hasOwn(ROOT,body.kind)||!(body.preparationKey==null||key(body.preparationKey))||!Number.isInteger(body.limit)||body.limit<1||body.limit>25)throw fail(400);
  const ctx=await context(req,body.kind),parent=body.preparationKey?await readAsUser('sisventas/listas_materiales/'+body.preparationKey,ctx.actor,req.signal):null,states=[];if(body.preparationKey)states.push(await currentList(body.preparationKey,parent,ctx.actor,req.signal));
  const preparationHash=body.preparationKey?F.sourceDigest(parent):null,bind=F.digest([ctx,body.kind,body.preparationKey??null,preparationHash]),last=decode(body.cursor,bind),limit=body.limit;
  const block=await queryPageAsUser(ROOT[body.kind].slice(0,-1),{orderBy:'$key',limitToFirst:limit+1,...(last?{startAt:last}:{})},ctx.actor,req.signal);
  if(block!==null&&!plain(block)||Buffer.byteLength(JSON.stringify(block))>2*1024*1024||Object.keys(block||{}).length>limit+1)throw fail(503);
  const candidates=Object.entries(block||{}).sort(([a],[b])=>compareKeys(a,b)).filter(([k])=>!last||compareKeys(k,last)>0),items=[];let end=last,scanned=0;
  for(const [id,row]of candidates.slice(0,limit)){end=id;scanned++;if(!key(id)||!plain(row))throw fail(503);try{if(body.kind==='budget')Plan.validBudget(row);else{if(row.eliminado||row.anulado||row.anulada||['instalado','con_garantia'].includes(String(row.estadoInst||'').toLowerCase()))continue;const listKey=row.listaMaterialesId||'venta_'+id;if(!key(listKey))continue;const list=await readAsUser('sisventas/listas_materiales/'+listKey,ctx.actor,req.signal);states.push(await currentList(listKey,list,ctx.actor,req.signal));if(list.ventaFbKey!==id||list.origen!=='venta')continue;}}catch(error){if(error?.code==='SV_PURCHASE_GATHER_REVIEW')continue;throw error;}
   if(parent?.gatherSources?.some(s=>s.kind===body.kind&&s.key===id)||body.kind==='sale'&&(parent?.ventaFbKey===id||parent?.sources?.some(s=>s.ventaFbKey===id)))continue;
   const label=String(row.id||row.numero||id),detail=String(row.cliente||row.nombreCliente||'');if(label.length>160||detail.length>256)continue;items.push({source:{kind:body.kind,key:id},label,detail,sourceHash:F.sourceDigest(row)});
  }
  if(body.preparationKey&&F.sourceDigest(await readAsUser('sisventas/listas_materiales/'+body.preparationKey,ctx.actor,req.signal))!==preparationHash)throw fail();await freshLists(states,ctx.actor,req.signal);await fresh(req,body.kind,ctx);
  // A full inclusive page may need one final empty request; never skip a candidate.
  const hasMore=candidates.length>limit||scanned===limit||last&&Object.keys(block||{}).length===limit+1;
  return{ok:true,items,nextCursor:hasMore&&end?encode(end,bind):null,...(body.preparationKey?{preparationHash}:{})};
 }
 async function reuse(req,body){
  if(!plain(body)||Object.keys(body).sort().join(',')!=='source'||!plain(body.source)||body.source.kind!=='sale'||Object.keys(body.source).sort().join(',')!=='key,kind,sourceHash'||!key(body.source.key)||!/^[a-f0-9]{64}$/.test(body.source.sourceHash))throw fail(400);
  const ctx=await context(req,'sale'),path=ROOT.sale+body.source.key,sale=await readAsUser(path,ctx.actor,req.signal);if(!plain(sale)||F.sourceDigest(sale)!==body.source.sourceHash||['instalado','con_garantia'].includes(String(sale.estadoInst||'').toLowerCase())||sale.eliminado||sale.anulada||sale.anulado)throw fail();
  const listKey=sale.listaMaterialesId||'venta_'+body.source.key;if(!key(listKey))throw fail();const listPath='sisventas/listas_materiales/'+listKey,list=await readAsUser(listPath,ctx.actor,req.signal),listState=await currentList(listKey,list,ctx.actor,req.signal);if(list.origen!=='venta'||list.ventaFbKey!==body.source.key)throw fail();
  // One snapshot per call. Keep the counter last in the final verification.
  const draft='sv_purchase_exterior_drafts/'+listKey,counterPath='sv_purchase_exterior_draft_counters/'+listKey+'/revision';
  const revision=listState.get(draft+'/revision'),counter=listState.get(counterPath);
  if(!listState.has(draft+'/status')){
   listState.delete(counterPath);
   listState.set(draft+'/status',await readAsUser(draft+'/status',ctx.actor,req.signal));
   listState.set(counterPath,counter);
  }
  if(revision!==null&&(!Number.isSafeInteger(revision)||listState.get(draft+'/status')!=='draft')||counter!==null&&(revision===null||counter>=revision))throw fail();
  if(F.sourceDigest(await readAsUser(path,ctx.actor,req.signal))!==body.source.sourceHash||F.sourceDigest(await readAsUser(listPath,ctx.actor,req.signal))!==F.sourceDigest(list))throw fail();await freshLists([listState],ctx.actor,req.signal);await fresh(req,'sale',ctx);
  return{ok:true,committed:true,reused:true,preparationKey:listKey,preparationHash:F.sourceDigest(list)};
 }
 return Object.freeze({list,reuse});
}
module.exports=Object.freeze({create});
