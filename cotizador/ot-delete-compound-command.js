'use strict';
// Candidate opt-in server adapter. Legacy factory is returned unchanged OFF.
const req=require;
const G=req('./labor-guard'),Policy=req('./ot-delete-policy'),{pool}=req('./payment-snapshot'),Planner=require('./ot-delete-compound-plan');
const Coverage=require('./ot-delete-product-coverage');
const fail=m=>Object.assign(Error(m),{code:'SV_OT_DELETE_COMPOUND_BLOCKED',statusCode:409});
const key=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v)&&!['constructor','prototype','__proto__'].includes(v);
function create(options){
 const {guard,store,verifyActor,enabled=false,compoundOTDeleteStockVersion=0}=options;
 if(![0,1].includes(compoundOTDeleteStockVersion))throw TypeError('Versión de eliminación compuesta inválida.');
 if(compoundOTDeleteStockVersion===0)return req('./ot-delete-command').createOTDeleteCommand(options);
 const readiness=store?.otDeleteStockReadiness;
 const configured=()=>enabled===true&&readiness?.configured===true&&store?.otDeleteOperationalReadiness?.configured===true&&guard?.affects?.('sisventas/ordenes_trabajo/availability_check')===true;
 async function access(read,actor){
  if(typeof verifyActor!=='function')throw fail('Falta verificación fresca de sesión.');await verifyActor(actor);
  if(!key(actor?.uid)||actor.claims?.uid!==actor.uid||actor.viewing||actor.realUid&&actor.realUid!==actor.uid||actor.claims.svPasswordChangeRequired)throw fail('La sesión requiere revisión.');
  const profile=await read('sv_chat_roles/'+actor.uid),permission=await read('sv_permisos/admin'),reset=await read('sv_access_resets/'+actor.uid);
  if(profile?.activo!==true||profile.rol!=='admin'||permission?.indiceVersion!==2||permission.indiceModulos?.ordentrabajo!==true||permission.acciones?.ot?.eliminar===false||Object.values(permission.bloqueados||{}).includes('ordentrabajo')||reset?.required===true||reset?.version!=null&&reset.version!==actor.claims.svAccessVersion)throw fail('Se requiere el permiso vigente de administrador para eliminar OT.');
  return{profile,permission,reset};
 }
 async function execute(actor,body){
  if(!configured())throw fail('La eliminación compuesta todavía no está preparada.');
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!['id','otKey','expectedHash'].includes(k))||!key(body.id)||body.id.length<8||!key(body.otKey)||!/^[a-f0-9]{64}$/.test(body.expectedHash||''))throw fail('Solicitud inválida.');
  const captured=await access(store.read,actor),pair=await readiness.capturePair(),otDeleteOperationalProof=pair.operationalProof,otDeleteStockProof=pair.stockProof,otDeleteStockAt=Date.now();
  const original=await store.read('sisventas/ordenes_trabajo/'+body.otKey);
  // Terminal receipt recovery happens inside the original Guard before an OT
  // original is required. Never recreate a missing OT or a second operation.
  if(original===null)return req('./ot-delete-command').createOTDeleteCommand({guard,store,verifyActor,enabled}).execute(actor,body);
  const baseline={...original};delete baseline.fbKey;if(G.digest(baseline)!==body.expectedHash)throw fail('La OT cambió. Volvé a abrirla.');
  const saleKey=original.ventaFbKey||original.ventaKey;
  if(!saleKey){Policy.assertNoActivity(original);return req('./ot-delete-command').createOTDeleteCommand({guard,store,verifyActor,enabled}).execute(actor,body);}
  if(!key(saleKey)||original.ventaFbKey&&original.ventaKey&&original.ventaFbKey!==original.ventaKey)throw fail('La venta de origen requiere revisión.');
  const sale=await store.readAsUser('sisventas/ventas/'+saleKey,actor),identities=new Set([body.otKey,original.id,original.numero,original.otId].filter(v=>v!=null).map(v=>String(v).trim().replace(/^#/,'')));
  if(!sale)throw fail('La venta de origen no está disponible.');
  const linkedHere=['otId','otNumero','otKey','otFbKey','ordenTrabajoId','ordenTrabajoKey','ordenTrabajoFbKey','ot'].some(f=>sale[f]!=null&&identities.has(String(sale[f]).trim().replace(/^#/,'')));
  if(!linkedHere){Policy.assertNoActivity(original);return req('./ot-delete-command').createOTDeleteCommand({guard,store,verifyActor,enabled}).execute(actor,body);}
  return guard.run({uid:actor.uid,claims:actor.claims,mode:'user',role:'admin',permissionRevision:captured.permission.indiceRevision,permissionDigest:G.digest(captured.permission),opId:body.id,transportDigest:G.digest(body),operation:'ot-delete',input:body,compoundOTDeleteStockVersion:1,otDeleteStockAt,otDeleteOperationalProof,otDeleteStockProof},async scope=>{
   const at=otDeleteStockAt;
   async function evidence(read){
    const original=await read('sisventas/ordenes_trabajo/'+body.otKey);if(!original)throw fail('La OT original no está disponible.');const baseline={...original};delete baseline.fbKey;if(G.digest(baseline)!==body.expectedHash)throw fail('La OT cambió. Volvé a abrirla.');
    const sourcePairs=await pool([...Policy.domains,'ordenes_trabajo'],async domain=>{const v=await read('sisventas/'+domain);if(v===undefined||domain==='ordenes_trabajo'&&v===null)throw fail('Una fuente no se pudo verificar.');return[domain,v===null?{}:v];},6);
    const [,otherOrders]=sourcePairs.pop();
    const sources=Object.fromEntries(sourcePairs);if(!otherOrders||typeof otherOrders!=='object'||Array.isArray(otherOrders))throw fail('Falta verificar la custodia de las otras OT.');
    const saleKey=original.ventaFbKey||original.ventaKey;if(!key(saleKey)||original.ventaFbKey&&original.ventaKey&&original.ventaFbKey!==original.ventaKey)throw fail('Venta ambigua.');
    const coverage=Coverage.fromSources({otKey:body.otKey,original,sale:sources.ventas[saleKey],remitos:sources.remitos}),products=coverage.productKeys;
    const inventories=Object.fromEntries(await pool(products,async product=>[product,await read('sisventas/inventario_operativo/'+product)],6));
    Coverage.assertReceipts({otKey:body.otKey,original,coverage,inventories});
    const plan=Planner.plan({otKey:body.otKey,original,sources,inventories,otherOrders,operationId:body.id,at,actor:{uid:actor.uid,role:'admin',allowed:true,active:true}});return{original,sources,otherOrders,inventories,plan};
   }
   await readiness.assertCurrent(otDeleteStockProof,scope.get);await store.otDeleteOperationalReadiness.assertCurrent(otDeleteOperationalProof,scope.get);
   if(G.digest(await access(scope.get,actor))!==G.digest(captured))throw fail('La autorización cambió.');
   const initial=await evidence(scope.get);
   async function visible(){const paths=['sisventas/ordenes_trabajo/'+body.otKey,...(initial.plan.unlinkedSaleKey?['sisventas/ventas/'+initial.plan.unlinkedSaleKey]:[]),...Object.keys(initial.inventories).map(p=>'sisventas/inventario_operativo/'+p)];await pool(paths,async p=>{const expected=p.startsWith('sisventas/ordenes_trabajo/')?initial.original:p.startsWith('sisventas/ventas/')?initial.sources.ventas[initial.plan.unlinkedSaleKey]:initial.inventories[p.split('/').at(-1)];if(typeof store.readAsUser!=='function'||G.digest(await store.readAsUser(p,actor))!==G.digest(expected))throw fail('No se pudo verificar el acceso al original.');},6);}
   await visible();
   scope.beforeCommit(async({readFresh})=>{await readiness.assertCurrent(otDeleteStockProof,readFresh);await store.otDeleteOperationalReadiness.assertCurrent(otDeleteOperationalProof,readFresh);if(G.digest(await evidence(readFresh))!==G.digest(initial))throw fail('La custodia o las fuentes cambiaron.');if(G.digest(await access(readFresh,actor))!==G.digest(captured))throw fail('La autorización cambió.');await visible();});
   await scope.update(initial.plan.patch);return{ok:true,otKey:body.otKey};
  });
 }
 async function available(actor){if(!configured())return false;await access(store.read,actor);return await readiness.available()===true&&await store.otDeleteOperationalReadiness.available()===true;}
 async function capabilityDetails(actor){const ready=await available(actor);return{version:2,enabled:ready,prepare:ready,unlinkPaidSale:ready,heldStockReversal:ready,installedConsumptionPreserved:ready};}
 return{execute,available,capability:configured,capabilityDetails};
}
module.exports={create};
