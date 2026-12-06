'use strict';
// Exact server-side compound proof. No writer, endpoint or DTO capability.
const {digest,child}=require('./labor-guard');
const Bindings=require('./ot-delete-stock-bindings');
const Coverage=require('./ot-delete-product-coverage');
const PREFIX='svOTDeleteStock';
const key=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v)&&!['constructor','prototype','__proto__'].includes(v);
const plain=v=>v&&typeof v==='object'&&!Array.isArray(v);
const exact=(v,fields)=>plain(v)&&Object.keys(v).sort().join('|')===[...fields].sort().join('|');
const fail=()=>Object.assign(Error('La reversión de stock no corresponde a esta eliminación de OT.'),{statusCode:403,code:'SV_OT_DELETE_STOCK_CAPABILITY'});
function reservedClaims(incoming={}){return{...Object.fromEntries(Object.keys(incoming||{}).filter(k=>k.startsWith(PREFIX)).map(k=>[k,null])),[PREFIX+'Version']:0};}
function privateTrace(proof){
 const fields=['schema','operationId','otKey','productKey','actorUid','at','inputHash','beforeHash','afterHash','rows','refund','held'];
 const rows=['rowKey','receipt','revision','allocation','held','installed','received','regularized','refund'];
 return exact(proof,fields)&&Array.isArray(proof.rows)&&proof.rows.every(r=>exact(r,rows));
}
function create({planner,project,readiness,now=Date.now}={}){
 if(typeof planner?.plan!=='function'||typeof project!=='function'||typeof readiness?.assertCurrent!=='function'||typeof readiness?.assertPair!=='function')throw fail();
 const capabilities=new WeakMap();
 const actorHash=actor=>{const value={...actor};delete value.otDeleteStockCommitProof;return digest(value);};
 function identity(actor,lease){if(actor?.compoundOTDeleteStockVersion!==1||actor.operation!=='ot-delete'||actor.mode!=='user'||actor.role!=='admin'||!key(actor.uid)||actor.uid!==lease?.actorUid||actor.opId!==lease.opId||lease.mode!=='user'||!key(lease.opId)||!key(lease.fence)||!/^[a-f0-9]{64}$/.test(lease.digest||'')||!Number.isSafeInteger(lease.expiresAt)||lease.expiresAt<=now()||lease.expiresAt>now()+60000||!exact(actor.input,['id','otKey','expectedHash'])||actor.input.id!==actor.opId||!key(actor.input.otKey)||!/^[a-f0-9]{64}$/.test(actor.input.expectedHash)||!Number.isSafeInteger(actor.otDeleteStockAt)||actor.otDeleteStockAt>now()||actor.otDeleteStockAt<now()-60000)throw fail();}
 async function prepare({actor,lease,patch,readFresh,existsFresh,runtime}){
  identity(actor,lease);readiness.assertPair(actor.otDeleteStockProof,actor.otDeleteOperationalProof);if(!plain(patch)||typeof readFresh!=='function'||typeof existsFresh!=='function')throw fail();
  const marker=await readiness.assertCurrent(actor.otDeleteStockProof,readFresh),snapshots=new Map();
  async function read(p){if(snapshots.has(p))return structuredClone(snapshots.get(p));for(const[parent,value]of snapshots)if(p.startsWith(parent+'/'))return structuredClone(child(value,p.slice(parent.length+1).split('/')));snapshots.set(p,structuredClone(await readFresh(p)));return structuredClone(snapshots.get(p));}
  const [profile,permissions,reset]=await Promise.all([read('sv_chat_roles/'+actor.uid),read('sv_permisos/admin'),read('sv_access_resets/'+actor.uid)]);
  if(profile?.activo!==true||profile.rol!=='admin'||permissions?.indiceVersion!==2||!Number.isSafeInteger(permissions.indiceRevision)||permissions.indiceRevision<0||permissions.indiceRevision!==actor.permissionRevision||permissions.indiceModulos?.ordentrabajo!==true||permissions.acciones?.ot?.eliminar===false||Object.values(permissions.bloqueados||{}).includes('ordentrabajo')||actor.claims?.svPasswordChangeRequired===true||reset?.required===true||reset?.version!=null&&reset.version!==actor.claims?.svAccessVersion)throw fail();
  const otKey=actor.input.otKey,path='sisventas/ordenes_trabajo/'+otKey,original=await read(path);if(!plain(original))throw fail();const base=structuredClone(original);delete base.fbKey;if(digest(base)!==actor.input.expectedHash)throw fail();
  const sources={};for(const domain of ['reclamos','ventas','pagos','equipos','tickets','remitos']){const source=await read('sisventas/'+domain);if(source!==null&&!plain(source))throw fail();sources[domain]=source??{};}
  const otherOrders=await read('sisventas/ordenes_trabajo');if(!plain(otherOrders)||digest(otherOrders[otKey])!==digest(original))throw fail();
  const saleKey=original.ventaFbKey||original.ventaKey;if(!key(saleKey)||original.ventaFbKey&&original.ventaKey&&original.ventaFbKey!==original.ventaKey)throw fail();
  const coverage=Coverage.fromSources({otKey,original,sale:sources.ventas[saleKey],remitos:sources.remitos}),inventories={};for(const p of coverage.productKeys)inventories[p]=await read('sisventas/inventario_operativo/'+p);Coverage.assertReceipts({otKey,original,coverage,inventories});
  const plan=planner.plan({otKey,original,sources,inventories,otherOrders,operationId:actor.opId,at:actor.otDeleteStockAt,actor:{uid:actor.uid,role:'admin',allowed:true}});
  if(!Array.isArray(plan.stockProof?.products)||plan.stockProof.products.length>64||plan.stockProof.originalHash!==digest(original)||plan.removedOTKey!==otKey||!key(plan.unlinkedSaleKey))throw fail();
  const productKeys=[];for(const p of plan.stockProof.products){if(!key(p.productKey)||productKeys.includes(p.productKey)||!privateTrace(p.reversal)||p.reversal.otKey!==otKey||p.reversal.actorUid!==actor.uid||p.reversal.operationId!==actor.opId||p.reversal.at!==actor.otDeleteStockAt)throw fail();productKeys.push(p.productKey);const next=plan.patch['sisventas/inventario_operativo/'+p.productKey];if(!plain(next)||digest(next.cancelacionesOT?.[actor.opId])!==digest(p.reversal)||p.beforeHash!==digest(inventories[p.productKey])||p.afterHash!==digest(next))throw fail();}
  const bindings=Bindings.build({plan,inventories,operationId:actor.opId}),saleUnlink=Bindings.saleUnlink({before:sources.ventas[plan.unlinkedSaleKey],after:plan.patch['sisventas/ventas/'+plan.unlinkedSaleKey],operationId:actor.opId});
  const projected=await project({plan,actor,lease,readFresh:read,existsFresh,runtime});
  const receiptPath='sv_labor_receipts/'+lease.opId,receipt=patch[receiptPath],productKeysSorted=productKeys.sort(),completion=productKeysSorted.map((key,slot)=>({key,slot}));if(patch.sv_labor_guard!==null||!plain(receipt)||receipt.actorUid!==lease.actorUid||receipt.fence!==lease.fence||receipt.digest!==lease.digest||receipt.otDeleteStockProductCount!==productKeysSorted.length||digest(receipt.otDeleteStockProducts??[])!==digest(completion))throw fail();
  const business=Object.fromEntries(Object.entries(patch).filter(([p])=>p!=='sv_labor_guard'&&p!==receiptPath));if(digest(business)!==digest(projected.patch))throw fail();
  async function assertCurrent(){identity(actor,lease);readiness.assertPair(actor.otDeleteStockProof,actor.otDeleteOperationalProof);await readiness.assertCurrent(actor.otDeleteStockProof,readFresh);await projected.assertCurrent();const authorizationPaths=['sv_chat_roles/'+actor.uid,'sv_permisos/admin','sv_access_resets/'+actor.uid],roots=[];for(const p of [...snapshots.keys()].filter(p=>!authorizationPaths.includes(p)).sort((a,b)=>a.split('/').length-b.split('/').length))if(!roots.some(parent=>p.startsWith(parent+'/')))roots.push(p);for(const p of roots)if(digest(await readFresh(p))!==digest(snapshots.get(p)))throw fail();const freshAuthorization=await Promise.all(authorizationPaths.map(p=>readFresh(p)));for(let i=0;i<authorizationPaths.length;i++)if(digest(freshAuthorization[i])!==digest(snapshots.get(authorizationPaths[i])))throw fail();identity(actor,lease);}
  await assertCurrent();const proof=Object.freeze({});capabilities.set(proof,{actorHash:actorHash(actor),leaseHash:digest(lease),patchHash:digest(patch),assertCurrent,otKey,saleKey:plan.unlinkedSaleKey,products:'|'+productKeys.sort().join('|')+'|',bindings,saleUnlink,at:actor.otDeleteStockAt,marker});return proof;
 }
 async function assertPrepared(proof,actor,lease,patch){readiness.assertPair(actor.otDeleteStockProof,actor.otDeleteOperationalProof);const bound=capabilities.get(proof);if(!bound||actorHash(actor)!==bound.actorHash||digest(lease)!==bound.leaseHash||digest(patch)!==bound.patchHash)throw fail();identity(actor,lease);return{unlinkedSaleKey:bound.saleKey,removedOTKey:bound.otKey};}
 async function claims(proof,actor,lease,patch){await assertPrepared(proof,actor,lease,patch);const bound=capabilities.get(proof);await bound.assertCurrent();readiness.assertPair(actor.otDeleteStockProof,actor.otDeleteOperationalProof);if(actorHash(actor)!==bound.actorHash)throw fail();identity(actor,lease);capabilities.delete(proof);return{...reservedClaims(actor.claims),[PREFIX+'Version']:1,[PREFIX+'OT']:bound.otKey,[PREFIX+'Sale']:bound.saleKey,[PREFIX+'SaleUnlink']:structuredClone(bound.saleUnlink),[PREFIX+'Products']:bound.products,[PREFIX+'ProductKeys']:Object.keys(bound.bindings).sort(),[PREFIX+'ProductCount']:Object.keys(bound.bindings).length,[PREFIX+'Bindings']:structuredClone(bound.bindings),[PREFIX+'At']:bound.at,[PREFIX+'PermissionRevision']:actor.permissionRevision,[PREFIX+'ActivationId']:bound.marker.activationId,[PREFIX+'RulesSha256']:bound.marker.rulesSha256,[PREFIX+'Signature']:bound.marker.signature};}
 return Object.freeze({prepare,assertPrepared,claims});
}
module.exports=Object.freeze({PREFIX,reservedClaims,privateTrace,create});
