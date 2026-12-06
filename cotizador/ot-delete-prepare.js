'use strict';
// Read-only preview: no lease, minting, writes, recovery receipts or financial
// collection reads. Commit always reconstructs complete authorized evidence.
const req=require;
const G=req('./labor-guard'),Policy=req('./ot-delete-policy'),Stock=require('./ot-delete-stock-reversal-model'),Bindings=require('./ot-delete-stock-bindings'),Transport=require('./ot-delete-stock-transport');
const Coverage=require('./ot-delete-product-coverage');
const key=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v)&&!['constructor','prototype','__proto__'].includes(v);
const plain=v=>v&&typeof v==='object'&&!Array.isArray(v),present=v=>v!=null&&v!==''&&v!==false;
const fail=(message,code='SV_OT_DELETE_STOCK_REVIEW',statusCode=409)=>Object.assign(Error(message),{code,statusCode});
const primary=r=>r&&!/reclamo|postventa|revisita|garant[ií]a/i.test([r.origen,r.tipoVisita].map(v=>String(v??'').trim()).join(' '))&&!['reclamoKey','reclamoFbKey','reclamoId'].some(f=>present(r[f]));
const originalHash=r=>{const v={...r};delete v.fbKey;return G.digest(v);};
function create({store,verifyActor,enabled=false,preparationMs=20000,now=Date.now}){
 if(typeof store?.read!=='function'||typeof store.readAsUser!=='function'||typeof verifyActor!=='function'||!Number.isInteger(preparationMs)||preparationMs<1||preparationMs>20000)throw TypeError('Faltan puertos de preparación OT.');
 async function prepare(actor,body){
  if(!enabled||!store.otDeleteStockReadiness?.configured)throw fail('La preparación protegida todavía no está disponible.','SV_OT_DELETE_STOCK_NOT_READY',503);
  if(!plain(body)||Object.keys(body).length!==1||!key(body.otKey))throw fail('Seleccioná una OT conocida.','SV_OT_DELETE_INPUT',400);
  const started=now(),snapshots=new Map();let active=true,timer;
  const check=()=>{if(!active||now()-started>=preparationMs)throw fail('No se pudo completar la preparación en el plazo previsto. No se envió ninguna eliminación.','SV_OT_DELETE_PREPARATION_TIMEOUT',503);};
  async function read(p,user=false){check();const v=await(user?store.readAsUser(p,actor):store.read(p));check();snapshots.set(p,{value:structuredClone(v),user});return v;}
  async function access(){check();await verifyActor(actor);check();if(!key(actor?.uid)||actor.claims?.uid!==actor.uid||actor.viewing||actor.realUid&&actor.realUid!==actor.uid||actor.claims.svPasswordChangeRequired)throw fail('La sesión requiere revisión.','SV_OT_DELETE_AUTH',403);
   const [profile,permission,reset]=await Promise.all([store.read('sv_chat_roles/'+actor.uid),store.read('sv_permisos/admin'),store.read('sv_access_resets/'+actor.uid)]);check();
   if(profile?.activo!==true||profile.rol!=='admin'||permission?.indiceVersion!==2||!Number.isSafeInteger(permission.indiceRevision)||permission.indiceModulos?.ordentrabajo!==true||permission.acciones?.ot?.eliminar===false||Object.values(permission.bloqueados||{}).includes('ordentrabajo')||reset?.required===true||reset?.version!=null&&reset.version!==actor.claims.svAccessVersion)throw fail('Se requiere permiso vigente para eliminar OT.','SV_OT_DELETE_AUTH',403);return{profile,permission,reset};
  }
  async function work(){
   const authority=await access(),proof=await store.otDeleteStockReadiness.capture();check();
   const otKey=body.otKey,original=await read('sisventas/ordenes_trabajo/'+otKey,true);if(!plain(original)||original._svListSummary||original._svPagedSummary)throw fail('Hace falta el original completo de la OT.');
   const base={ok:true,version:2,mode:'review',readyForConfirmation:false,ot:{key:otKey,label:String(original.id||original.numero||otKey).slice(0,160)},sale:null,expectedHash:originalHash(original),willRevalidateLinkedRecords:true};
   let mode='linked',sale=null,saleKey=original.ventaFbKey||original.ventaKey,keeper=null;
   if(['reclamoKey','reclamoFbKey','reclamoFBKey','reclamoId'].some(f=>present(original[f])))mode='legacy-claim';
   if(mode!=='legacy-claim'&&!saleKey){Policy.assertNoActivity(original);mode='standalone';}
   else if(mode!=='legacy-claim'){
    if(!key(saleKey)||original.ventaFbKey&&original.ventaKey&&original.ventaFbKey!==original.ventaKey)throw fail('La referencia de venta requiere revisión.');
    sale=await read('sisventas/ventas/'+saleKey,true);if(!plain(sale)||sale._svListSummary||sale._svPagedSummary)throw fail('La venta original no está disponible.');base.sale={key:saleKey,label:String(sale.id||sale.numero||saleKey).slice(0,160)};
    // The signed operational readiness already pins this projection's config.
    const config=await read('sv_record_list_config');if(config?.schema!==1||config.ready!==true)throw fail('El listado de OT no acredita la búsqueda de duplicados.');
    const summaries=await read('sisventas/listados_resumen/ordenes_trabajo',true);if(!plain(summaries)||!summaries[otKey]||summaries[otKey].id!==original.id||summaries[otKey]._svListRevision!==(original._svListRevision??0))throw fail('El listado original de OT requiere actualizarse.');
    const candidates=Object.entries(summaries).filter(([k,r])=>k!==otKey&&primary(r)&&r.ventaFbKey===saleKey);
    if(candidates.length>1)throw fail('Hay varias OT para esta venta. Elegí primero cuál debe conservarse.');
    if(candidates.length&&primary(original)){
     Policy.assertNoActivity(original);
     if(authority.permission.indiceModulos?.venta!==true||authority.permission.acciones?.ventas?.editar===false||Object.values(authority.permission.bloqueados||{}).includes('venta'))throw fail('Falta permiso para conservar el vínculo de la otra OT.','SV_OT_DELETE_AUTH',403);
     const [keepKey,summary]=candidates[0];if(!key(keepKey))throw fail('La otra OT requiere revisión.');
     const keep=await read('sisventas/ordenes_trabajo/'+keepKey,true);if(!primary(keep)||keep.ventaFbKey!==saleKey||keep.id!==summary.id||keep._svListRevision!==summary._svListRevision)throw fail('La otra OT cambió. Volvé a preparar la eliminación.');
     keeper={key:keepKey,label:String(keep.id||keep.numero||keepKey).slice(0,160),expectedHash:originalHash(keep)};mode='duplicate-keeper';
    }
   }
   const inventories={},products=new Map(),stock={products:0,rows:[],returnsHeld:true,preservesInstalled:true},fullPlan={removedOTKey:otKey,unlinkedSaleKey:saleKey,patch:{},stockProof:{products:[]}};
   if(mode==='linked'){
    const coverage=Coverage.fromSources({otKey,original,sale}),materials=original.materiales??[];
    for(const p of coverage.productKeys)inventories[p]=await read('sisventas/inventario_operativo/'+p,true);
    Coverage.assertReceipts({otKey,original,coverage,inventories});
    for(let i=0;i<materials.length;i++){
     const row=materials[i];if(!plain(row))throw fail('Renglón incompleto.');
     if(row.productoKey!=null){if(!key(row.productoKey))throw fail('Producto sin identidad canónica.');if(!Object.hasOwn(inventories,row.productoKey)){if(Object.keys(inventories).length>=64)throw fail('La preparación admite hasta 64 productos.');inventories[row.productoKey]=await read('sisventas/inventario_operativo/'+row.productoKey,true);}}
     if(row.stockRegistro||['entregada','instalada','devuelta','devueltaPendiente','enTecnico','danada','faltante'].some(f=>row[f]!=null&&row[f]!==0)){
      if(!key(row.productoKey)||row.stockPendiente||row._recuperado||row.adicionalOT||row.destinoVenta==='nueva')throw fail('El material necesita revisión de su origen.');
      if(!products.has(row.productoKey))products.set(row.productoKey,[]);products.get(row.productoKey).push({rowKey:String(i),row,allocation:saleKey});
     }
    }
    for(const[p,inv]of Object.entries(inventories))for(const[id,e]of Object.entries(inv?.rendicionesOT||{}))if(e.ot===otKey&&!materials.some(r=>r.stockRegistro===id))throw fail('Hay un recibo de esta OT fuera de sus renglones.');
    const operationId='p'.repeat(128),at=now();
    for(const[productKey,rows]of products){const r=Stock.reverse({inventory:inventories[productKey],productKey,otKey,rows,operationId,at,actor:{uid:actor.uid,role:'admin',allowed:true}});fullPlan.patch['sisventas/inventario_operativo/'+productKey]=r.inventory;fullPlan.stockProof.products.push({productKey,beforeHash:G.digest(inventories[productKey]),afterHash:G.digest(r.inventory),reversal:r.proof});for(const row of r.proof.rows)stock.rows.push({rowKey:row.rowKey,productKey,held:row.held,installed:row.installed,received:row.received});}
    stock.products=products.size;
   }
   const operationId='p'.repeat(128),bindings=mode==='linked'?Bindings.build({plan:fullPlan,inventories,operationId}):{},identities=new Set([otKey,original.id,original.numero,original.otId].filter(v=>v!=null).map(v=>String(v).trim().replace(/^#/,''))),saleUnlink={};
   if(sale)for(const f of ['otId','otNumero','otKey','otFbKey','ordenTrabajoId','ordenTrabajoKey','ordenTrabajoFbKey','ot'])if(sale[f]!=null&&identities.has(String(sale[f]).trim().replace(/^#/,'')))saleUnlink[f]=sale[f];
   const upper=Transport.estimateAuthContextUpperBound({uid:actor.uid,actorClaims:actor.claims,bindings,productKeys:Object.keys(bindings),saleUnlink}),budget={transport:'scoped-admin-sdk',authContextUpperBound:upper,authContextMaxBytes:Transport.MAX_AUTH_CONTEXT_BYTES,updateMaxBytes:Transport.MAX_UPDATE_BYTES,withinBudget:upper<=Transport.MAX_AUTH_CONTEXT_BYTES};
   // Recheck only this preview's point originals and official projection. The
   // complete six-domain dependency proof is deliberately deferred to commit.
   for(const[p,s]of snapshots){check();if(G.digest(await(s.user?store.readAsUser(p,actor):store.read(p)))!==G.digest(s.value))throw fail('Las fuentes cambiaron durante la preparación.');}
   await store.otDeleteStockReadiness.assertCurrent(proof,store.read);check();if(G.digest(await access())!==G.digest(authority))throw fail('La autorización cambió.','SV_OT_DELETE_AUTH',403);
   return{...base,mode,readyForConfirmation:mode!=='legacy-claim'&&budget.withinBudget,stock,budget,...(mode==='legacy-claim'?{legacy:{kind:'claim-detach',otKey}}:{}),...(keeper?{keeper,relink:{kind:'preserve-existing-keeper',removeKey:otKey,keepKey:keeper.key,expectedRemoveHash:base.expectedHash,expectedKeepHash:keeper.expectedHash}}:{}),...(budget.withinBudget?{}:{reasonCode:'SV_OT_DELETE_STOCK_TRANSPORT_REVIEW'})};
  }
  const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>{active=false;reject(fail('La preparación excedió su plazo. No se envió ninguna eliminación.','SV_OT_DELETE_PREPARATION_TIMEOUT',503));},preparationMs);});
  try{return await Promise.race([work(),deadline]);}finally{active=false;clearTimeout(timer);}
 }
 return{prepare};
}
module.exports={create};
