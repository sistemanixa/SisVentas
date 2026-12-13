(function(root,factory){'use strict';const node=typeof module==='object'&&module.exports;const load=node?()=>({models:require('./purchase-order-models.v1'),projection:require('./operational-read-model'),graph:require('../../cotizador/sale-delete-target-index'),financial:require('../../cotizador/sale-financial-dependencies-model'),paymentIndex:require('../../cotizador/payment-membership-index'),shape:require('../../cotizador/purchase-exterior-source-shape'),pages:require('../../cotizador/commercial-pages-projections'),accounts:require('../../cotizador/client-account-projections'),relations:require('../../cotizador/sale-delete-target-projections')}):()=>root.SVPurchaseCanonicalProjections;const api=factory(load);if(node)module.exports=api;else root.SVPurchaseOrderSaleProjection=api;})(globalThis,function(load){
 'use strict';
 const key=v=>typeof v==='string'&&/^[-A-Za-z0-9_]{1,160}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v),clone=v=>structuredClone(v);
 const same=(a,b)=>{if(a===b)return true;if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;const keys=Object.keys(a);return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&same(a[k],b[k]));};
 const fail=(code,message)=>Object.assign(Error(message),{code});
 const unavailable=()=>fail('SV_OC_SALE_PROJECTION_UNAVAILABLE','Faltan los proyectores canónicos de venta.');
 const review=()=>fail('SV_OC_SALE_PROJECTION_REVIEW','La venta o su cobertura comercial requiere revisión.');
 const cleanReadMeta=row=>Object.fromEntries(Object.entries(row||{}).filter(([k])=>!['_svReadRevision','_svReadOperation'].includes(k)));
 function overlay(path,original,patch){let value=clone(original);for(const[p,v]of Object.entries(patch)){if(p===path)value=clone(v);else if(p.startsWith(path+'/')){if(!value||typeof value!=='object')value={};let target=value;const parts=p.slice(path.length+1).split('/');for(const k of parts.slice(0,-1))target=target[k]??={};if(v===null)delete target[parts.at(-1)];else target[parts.at(-1)]=clone(v);}else if(path.startsWith(p+'/')){value=clone(v);for(const k of path.slice(p.length+1).split('/'))value=value?.[k]??null;}}return value;}
 /* changes is the host's complete final OC source changeset, not JSON authority:
    exactly the linked sale, one order, and the affected inventories. The host
    must bind sourceAfter to the actual outgoing patch. A sale-only callback
    cannot update the global Graph accumulator coherently and is rejected. */
 function create({canonical=load(),maxReads=256}={}){
  if(!canonical||!Number.isSafeInteger(maxReads)||maxReads<1||maxReads>1024)throw unavailable();
  const C=canonical;
  for(const[o,n]of [[C.models,'create'],[C.projection,'plan'],[C.graph,'validateConfig'],[C.graph,'validateRecord'],[C.financial,'validateCoverage'],[C.paymentIndex,'validateCoverage'],[C.shape,'image'],[C.pages,'augment'],[C.accounts,'augment'],[C.relations,'augment']])if(typeof o?.[n]!=='function')throw unavailable();
  const models=C.models.create();
  return async function projectSale({saleKey,before,after,operationId,readFresh,changes,stamp:providedStamp,actor:providedActor,lines:providedLines}={}){
   if(!key(saleKey)||!key(operationId)||typeof readFresh!=='function'||!before||!after)throw review();
   if(!Array.isArray(changes)||changes.length<3||changes.length>102||Object.keys(changes).length!==changes.length)throw fail('SV_OC_SALE_CHANGESET_REQUIRED','Hace falta el conjunto final de orden, venta e inventarios.');
   const salePath='sisventas/ventas/'+saleKey,records=new Map(),originals=new Map(),snapshots=new Map(),patch={};
   for(const r of changes){if(!r||Object.keys(r).sort().join(',')!=='after,before,path'||typeof r.path!=='string'||!/^sisventas\/(ventas|ordenes|inventario_operativo)\/[-A-Za-z0-9_]{1,160}$/.test(r.path)||records.has(r.path)||!r.before||!r.after)throw review();records.set(r.path,clone(r));}
   const saleRecord=records.get(salePath),orders=[...records.values()].filter(r=>r.path.startsWith('sisventas/ordenes/')),stocks=[...records.values()].filter(r=>r.path.startsWith('sisventas/inventario_operativo/'));
   if(!saleRecord||!same(saleRecord.before,before)||!same(saleRecord.after,after)||orders.length!==1||stocks.length<1||records.size!==stocks.length+2)throw review();
   const order=orders[0],orderKey=order.path.split('/')[2];if(order.before.ventaFbKey!==saleKey||order.after.ventaFbKey!==saleKey)throw review();
   const oldEvents=order.before.recepciones||[],events=order.after.recepciones;if(!Array.isArray(oldEvents)||!Array.isArray(events)||events.length!==oldEvents.length+1||!same(events.slice(0,-1),oldEvents))throw review();
   const event=events.at(-1);if(event?.id!==operationId||!key(event.usuario)||!Number.isSafeInteger(event.ts)||event.ts<=0||!Array.isArray(event.items)||!event.items.length||event.items.length>100)throw review();
   const inventory=Object.fromEntries(stocks.map(r=>[r.path.split('/')[2],clone(r.before)])),lines=event.items.map(r=>({index:r.index,quantity:r.cantidad,unitCost:r.costoUnitarioReal,providerKey:r.proveedorKey,provider:r.proveedor,expectedItem:clone(order.before.items?.[r.index])}));
   if(providedStamp!==undefined&&providedStamp!==event.ts||providedActor!==undefined&&providedActor!==event.usuario||providedLines!==undefined&&!same(providedLines,lines))throw review();
   const computed=await models.plan('receipt',{operationId,orderKey,order:clone(order.before),sale:clone(before),inventory,lines,stamp:event.ts,actor:event.usuario});
   if(!same(computed.sale,after)||!same(cleanReadMeta(order.after),cleanReadMeta(computed.order)))throw review();
   if(Object.keys(computed.inventory).length!==stocks.length)throw review();
   for(const r of [order,...stocks]){const expected=r===order?computed.order:computed.inventory[r.path.split('/')[2]],old=r.before._svReadRevision??0;if(!expected||!same(cleanReadMeta(r.after),cleanReadMeta(expected))||!Number.isSafeInteger(old)||old<0||r.after._svReadRevision!==old+1||r.after._svReadOperation!==operationId)throw review();}
   function allowedRead(path){if(records.has(path))return true;return typeof path==='string'&&!/[.#$\[\]\x00-\x1f]/.test(path)&&!path.split('/').some(p=>['__proto__','constructor','prototype'].includes(p))&&(/^(sv_sale_delete_relations\/|sv_commercial_pages\/v1\/|sv_client_accounts\/v1\/|sv_purchase_exterior_source_shapes\/|sv_labor_indexes\/paymentRefs_v1\/)/.test(path)||['sv_commercial_pages_config','sv_client_accounts_config'].includes(path)||/^sisventas\/(pagos|presupuestos|clientes_unificados_indice|clientes|clientes_unificados)\/[^/]+$/.test(path));}
   async function capture(path){if(!allowedRead(path))throw review();if(!snapshots.has(path)){if(snapshots.size>=maxReads)throw fail('SV_OC_SALE_PROJECTION_LIMIT','La cobertura supera el alcance de esta recepción.');snapshots.set(path,clone(await readFresh(path)));}return clone(snapshots.get(path));}
   for(const r of records.values()){if(!same(await capture(r.path),r.before))throw review();originals.set(r.path,clone(r.before));patch[r.path]=clone(r.after);}
   const G=C.graph,F=C.financial,S=C.shape;
   const graphCoverage=await capture(G.ROOT+'/coverage');G.validateConfig(await capture(G.CONFIG),graphCoverage);if(graphCoverage.records<2)throw review();
   for(const r of [saleRecord,order])G.validateRecord(r.path,r.before,await capture(G.recordPath(r.path)));
   const finance=F.validateCoverage(await capture(G.financialPath(F.ROOT+'/coverage')));if(finance.unresolved!==0)throw review();
   const pageConfig=await capture('sv_commercial_pages_config'),pageCoverage=await capture('sv_commercial_pages/v1/coverage'),accountConfig=await capture('sv_client_accounts_config'),accountCoverage=await capture('sv_client_accounts/v1/coverage/all'),payments=C.paymentIndex.validateCoverage(await capture(C.paymentIndex.COVERAGE_PATH));
   for(const[config,coverage]of [[pageConfig,pageCoverage],[accountConfig,accountCoverage]])if(config?.schema!==1||config.ready!==true||coverage?.schema!==1||coverage.ready!==true||coverage.generation!==config.generation||!Number.isSafeInteger(coverage.revision)||coverage.revision<0)throw review();
   if(pageConfig.nativeCollectionsReady!==true||pageConfig.nativeCollectionsSchema!==1||pageCoverage.nativeCollectionsSchema!==1||pageCoverage.sales!==accountCoverage.salesRecords||pageCoverage.payments!==accountCoverage.paymentRecords||pageCoverage.payments!==payments.paymentCount)throw review();
   const oldShape=await capture(S.recordPath(salePath));if(!oldShape||!S.isProjectionEntry(S.recordPath(salePath),oldShape)||!same(oldShape,S.image(salePath,before)))throw review();
   const raw=path=>capture(path),get=async path=>overlay(path,await capture(path),patch);
   await C.pages.augment({patch,raw,get});await C.accounts.augment({patch,raw,get});await C.relations.augment({patch,raw,get});
   if(!same(patch[S.recordPath(salePath)],S.image(salePath,after))||!patch[G.ROOT+'/coverage']||!patch[G.recordPath(order.path)]||!patch[G.recordPath(salePath)])throw review();
   const sourceAfter={};for(const r of records.values()){sourceAfter[r.path]=F.sourceDigest(r.after);if(r.path!==salePath)delete patch[r.path];}
   for(const[path,value]of Object.entries(patch))if(path!==salePath&&!['sv_sale_delete_relations/v1/','sv_commercial_pages/v1/','sv_client_accounts/v1/'].some(p=>path.startsWith(p))&&!S.isProjectionEntry(path,value))throw review();
   return{patch:clone(patch),preconditions:Object.fromEntries([...snapshots].map(([p,v])=>[p,clone(v)])),sourceAfter,scope:'complete-OC-source-changes',readCount:snapshots.size};
  };
 }
 return Object.freeze({create});
});
