'use strict';
const {digest}=require('./labor-guard');
const Fence=require('./sale-delete-fence');
const Relations=require('./sale-delete-relations');
const Activity=require('./sale-delete-activity');
const Reversal=require('./sale-delete-delivery-reversal');
const {pool}=require('./payment-snapshot');
const Live=require('./sale-delete-live-financial-evidence');
const Targeted=require('./sale-delete-targeted-evidence');
const sourceRoots=new Set(['sisventas/ventas','sisventas/gastos','sisventas/ctaemp','sisventas/comisiones_generacion','sv_commission_generation']);
const fail=message=>Object.assign(Error(message),{statusCode:409,code:'SV_SALE_DELETE_BLOCKED'});
const key=value=>{if(typeof value!=='string'||!value||/[.#$\[\]/\x00-\x1f]/.test(value))throw fail('Referencia inválida.');return value;};
function appendBudgetAudit(original,event,entryKey){
 if(original==null)return [event];
 if(typeof original!=='object')throw fail('La auditoría del presupuesto requiere revisión.');
 const audit=structuredClone(original);
 if(Array.isArray(audit)){audit.push(event);return audit;}
 if(Object.hasOwn(audit,entryKey))throw fail('La auditoría del presupuesto cambió.');
 Object.defineProperty(audit,entryKey,{value:event,enumerable:true,writable:true,configurable:true});return audit;
}
function createSaleDeleteCommand({guard,store,enabled=false,now=Date.now,verifyActor,definitiveBackup}){
 const definitive=definitiveBackup!==undefined;
 if(definitive&&(typeof definitiveBackup?.putIfAbsent!=='function'||typeof definitiveBackup.read!=='function'))throw fail('Falta el proveedor de respaldo inmutable.');
 if(enabled&&typeof verifyActor!=='function')throw fail('La eliminación requiere verificación fresca de Auth y acceso.');
 async function access(read,actor){
  await verifyActor(actor);
  if(!actor?.uid||actor.claims?.uid!==actor.uid||actor.viewing||actor.realUid&&actor.realUid!==actor.uid||actor.claims.svPasswordChangeRequired)throw fail('Volvé a tu cuenta administrativa.');
  const profile=await read('sv_chat_roles/'+key(actor.uid)),permissions=await read('sv_permisos/admin');
  if(profile?.activo!==true||profile.rol!=='admin'||permissions?.indiceVersion!==2||permissions.indiceModulos?.venta!==true||permissions.acciones?.ventas?.eliminar===false||Object.values(permissions.bloqueados||{}).includes('venta'))throw fail('Se requiere administrador con permiso ventas.eliminar.');
  return {profile,permissions};
 }
 async function plan(read,query,saleKey,actor,timestamp,expectedHash,operationId,permissions,undoUnperformedDelivery,cascadeClaimKey=null,allowDocumentaryOT=false,archiveOT=false,supportAction=null){
  const supportPlan=!!cascadeClaimKey&&['resolver','eliminar'].includes(supportAction)&&!undoUnperformedDelivery&&!archiveOT;
  const salePath='sisventas/ventas/'+saleKey;
  function checkedSale(row){
   if(!row)throw fail('La venta ya no existe. Consultá el resultado de la operación.');
   const original=structuredClone(row);delete original.fbKey;
   if(row.fbKey!=null&&row.fbKey!==saleKey||digest(original)!==expectedHash)throw fail('La venta cambió. Volvé a abrir el original antes de eliminar.');
   return row;
  }
  // The indexed provider loads the original inside its coverage window.
  // Validate there before expanding links. Never reuse a previous phase.
  const detach=!archiveOT&&!cascadeClaimKey&&!definitive;
  let observedSale;
  async function readOriginal(path){
   const value=await read(path);
   if(path!==salePath)return value;
   const sale=checkedSale(value);
   observedSale=sale;
  let preparationSale=sale;
  const targetedProvider=Targeted.isProvider(store.saleDeleteTargetedEvidence);
  if(detach&&targetedProvider&&!Object.hasOwn(sale,'listaMaterialesId')&&!Object.hasOwn(sale,'compraEstado')){
   const M=require('./sale-delete-target-index'),F=require('./sale-financial-dependencies-model');
   const stored=await read(M.recordPath(salePath));
   if(stored&&stored.sourceHash!==M.image(salePath,sale).sourceHash){
    // Only a unique, reciprocal group child may explain the two missing fields.
    const paths=M.bucketPathsForSale({...sale,fbKey:saleKey});
    const refs=await pool(paths,read);
    const ids=[...new Set(refs.flatMap(rows=>Object.keys(rows||{})))];
    if(ids.length>2048||ids.some(id=>!/^[a-f0-9]{64}$/.test(id)))throw M.fail('Revisá los vínculos de esta venta.');
    const records=await pool(ids,id=>read(M.ROOT+'/records/'+id));
    const matches=records.filter(r=>r?.domain==='listas_materiales'&&r.path==='sisventas/listas_materiales/'+r.key&&
     F.digest(M.image(salePath,{...sale,listaMaterialesId:r.key,compraEstado:'preparacion'}))===F.digest(stored));
    if(matches.length===1){
     const child=await read(matches[0].path);
     if(child?.ventaFbKey===saleKey&&child.compraConjuntaId&&child.estado==='preparacion')
      preparationSale={...sale,listaMaterialesId:matches[0].key,compraEstado:'preparacion'};
    }
   }
  }
   return preparationSale;
  }
  const targeted=Targeted.isProvider(store.saleDeleteTargetedEvidence)
   ?await store.saleDeleteTargetedEvidence({saleKey,read:readOriginal})
   :null;
  const sale=targeted?observedSale:checkedSale(await read(salePath));
  const preparationSale=targeted?targeted.collections.ventas[saleKey]:sale;
  const financial=targeted?targeted.financial:await store.saleDeleteFinancialEvidence({saleKey,read,query,operationId});
  if(financial?.schema!==1||financial.saleKey!==saleKey||financial.scope!=='complete-financial-dependencies'||typeof financial.generation!=='string'||!financial.generation||!Number.isSafeInteger(financial.revision)||financial.revision<1||!['gastos','ctaemp','comisiones_generacion','sv_commission_generation'].every(domain=>/^[a-f0-9]{64}$/.test(financial.sources?.[domain]||''))||!Array.isArray(financial.dependencies))throw fail('Falta cobertura financiera completa de esta venta; no se eliminó ningún registro.');
  if(financial.dependencies.length)throw Object.assign(Error('La venta conserva comisiones o movimientos financieros. Resolvé esas dependencias antes de eliminar; no se modificó ningún registro.'),{statusCode:409,code:'SV_SALE_DELETE_FINANCIAL_DEPENDENCY'});
  if(sale.factura?.cae&&!sale.notaCredito?.cae)throw fail('Primero debe tener su nota de crédito.');
  const patch={[salePath]:null},snapshot={sale,financial,...(targeted?{targeted:targeted.snapshot}:{})};
  const collectionDomains=['ventas','pagos','ordenes_trabajo','presupuestos','reclamos'];
  const collectionRows=targeted?collectionDomains.map(domain=>targeted.collections[domain]):await pool(collectionDomains,domain=>read('sisventas/'+domain));
  const collections=Object.fromEntries(collectionDomains.map((domain,index)=>[domain,collectionRows[index]||{}]));
  snapshot.collections=collections;
  const complete=Relations.resolve(collections,saleKey);
  const claimKeys=Object.keys(complete.reclamos);
  if(claimKeys.length&&(!cascadeClaimKey||claimKeys.length!==1||claimKeys[0]!==cascadeClaimKey))throw Object.assign(Error('Esta venta está vinculada a un reclamo existente. Eliminá primero ese reclamo para retirar el conjunto.'),{statusCode:409,code:'SV_SALE_DELETE_PARENT_CLAIM'});
  if(Object.keys(complete.ordenes_trabajo).length){
   if(permissions?.indiceModulos?.ordentrabajo!==true||!supportPlan&&permissions.acciones?.ot?.eliminar===false||Object.values(permissions.bloqueados||{}).includes('ordentrabajo'))throw Object.assign(Error('La cascada requiere permiso para eliminar la OT vinculada.'),{statusCode:403,code:'SV_SALE_DELETE_OT_PERMISSION'});
   for(const ot of Object.values(complete.ordenes_trabajo))if(ot.ventaFbKey!==saleKey||['ventaKey','ventaGeneradaFbKey','ventaOrigenFbKey'].some(field=>Object.hasOwn(ot,field)&&ot[field]!==saleKey))throw Object.assign(Error('El vínculo técnico de la OT requiere revisión antes de eliminar la venta.'),{statusCode:409,code:'SV_SALE_DELETE_RELATION_REVIEW'});
  }
  const reversal=!archiveOT&&undoUnperformedDelivery===true
   ?await Reversal.prepare({read,saleKey,orders:complete.ordenes_trabajo,assertPristine:Activity.assertNoPhysicalOT})
   :!archiveOT&&!cascadeClaimKey?await Reversal.cleared({read,saleKey,orders:complete.ordenes_trabajo,assertPristine:Activity.assertNoPhysicalOT})
   :{verified:new Set(),inventory:{},patch:{}};
  snapshot.inventory=reversal.inventory;
  Object.assign(patch,reversal.patch);
  const cascadingAgenda=new Set();
  const agendaRows={...(targeted?targeted.collections.agenda:await read('sisventas/agenda'))};
  const otKeys=new Set(Object.entries(complete.ordenes_trabajo).flatMap(([id,ot])=>[id,ot.id,ot.numero].filter(Boolean)));
  if(targeted){
   const requests=[...otKeys].flatMap(value=>['otKey','otFbKey','otId','otNumero','ordenTrabajoId','ordenTrabajoKey','ordenTrabajoFbKey'].map(field=>({field,value})));
   const records=await pool(requests,async({field,value})=>{const rows=await query('sisventas/agenda',field,value);if(rows!==null&&(!rows||typeof rows!=='object'||Array.isArray(rows))||Object.keys(rows||{}).length>64)throw fail('Los eventos de Agenda requieren revisión.');for(const row of Object.values(rows||{}))if(row?.[field]!==value)throw fail('Una referencia de Agenda cambió.');return rows||{};},6);
   const discovered=Object.assign({},...records);snapshot.agendaQueries=discovered;
   for(const [id,event]of Object.entries(discovered)){const path='sisventas/agenda/'+key(id),M=require('./sale-delete-target-index');M.validateRecord(path,event,await read(M.recordPath(path)));agendaRows[id]=event;}
  }
  for(const [id,event]of Object.entries(agendaRows||{})){
   const refs=[event.otKey,event.otFbKey,event.otId,event.otNumero,event.ordenTrabajoId,event.ordenTrabajoKey,event.ordenTrabajoFbKey].filter(Boolean);
   if(!refs.some(ref=>otKeys.has(ref)))continue;
   if(!refs.every(ref=>otKeys.has(ref)))throw fail('Un evento de Agenda conserva referencias a otra OT.');
   if(!['reclamo','ot','venta'].includes(event.origen)||!['reclamo','instalacion','ot'].includes(event.tipo))throw fail('Un evento de Agenda vinculado requiere revisar su origen.');
   const saleRefs=[event.ventaKey,event.ventaFbKey,event.ventaId].filter(Boolean);
   if(saleRefs.some(ref=>![saleKey,sale.id,sale.numero].includes(ref)))throw fail('Un evento de Agenda apunta a otra venta.');
   const allowedClaims=[cascadeClaimKey,sale.reclamoKey,sale.reclamoFbKey,sale.reclamoFBKey,sale.reclamoId,...Object.keys(complete.reclamos)].filter(Boolean);
   if([event.reclamoKey,event.reclamoFbKey,event.reclamoFBKey,event.reclamoId].filter(Boolean).some(ref=>!allowedClaims.includes(ref)))throw fail('Un evento de Agenda pertenece a otro reclamo.');
   (snapshot.agendaOriginals??={})[id]=event;cascadingAgenda.add(id);patch['sisventas/agenda/'+key(id)]=null;
  }
  const activitySale={...sale,fbKey:saleKey};
  if(detach&&preparationSale.listaMaterialesId&&preparationSale.compraEstado==='preparacion'){
   snapshot.preparation=await require('./sale-delete-preparation-link').prepare({read,query,sale:preparationSale,saleKey,actor,permissions,operationId,timestamp,patch});
   delete activitySale.listaMaterialesId;delete activitySale.listaMaterialesKey;
  }
  snapshot.activity=await Activity.validate(async path=>path==='sisventas/agenda'?agendaRows:targeted?targeted.collections[path.replace('sisventas/','')]??null:read(path),activitySale,complete.ordenes_trabajo,archiveOT?new Set(Object.keys(complete.ordenes_trabajo)):reversal.verified,cascadingAgenda,{allowDocumentary:allowDocumentaryOT===true,detachedList:snapshot.preparation?.id});
  query=async(path,field,value)=>Object.fromEntries(Object.entries(collections[path.replace('sisventas/','')]||{}).filter(([,row])=>row?.[field]===value));
  for(const domain of ['pagos','ordenes_trabajo','reclamos']){
   const rows=complete[domain];snapshot[domain]=rows;
   for(const [id,row]of Object.entries(rows)){

    patch['sisventas/'+domain+'/'+key(id)]=archiveOT&&domain==='ordenes_trabajo'?{...structuredClone(row),eliminado:true}:null;
    if(domain==='ordenes_trabajo'){
     for(const value of [id,row.id,row.otId,row.numero].filter(Boolean))for(const field of ['otKey','otId','otNumero']){
      const claims=await query('sisventas/reclamos',field,value)||{};snapshot['claim/'+id+'/'+field+'/'+value]=claims;
      if(Object.keys(claims).some(claimKey=>!complete.reclamos[claimKey]))throw fail('El reclamo vinculado cambió durante la revisión.');
     }
    }
   }
  }
  if(Object.keys(complete.reclamos).length&&(permissions.indiceModulos?.soporte!==true||!supportPlan&&permissions.acciones?.soporte?.eliminar===false||Object.values(permissions.bloqueados||{}).includes('soporte')))throw Object.assign(Error('La cascada requiere permiso para eliminar reclamos.'),{statusCode:403,code:'SV_SALE_DELETE_CLAIM_PERMISSION'});
  for(const field of ['reclamoKey','reclamoFbKey','reclamoFBKey','reclamoId'])if(sale[field]&&!Object.entries(complete.reclamos).some(([id,c])=>[id,c.id,c.numero].map(String).includes(String(sale[field])))){
   const path='sisventas/reclamos/'+key(sale[field]),claim=await read(path);snapshot['missingClaim/'+field]=claim;
   if(claim!==null)throw fail('El vínculo al reclamo requiere una revisión actual.');
  }
  const reverse=complete.presupuestos;
  snapshot.budgets=reverse;
  const budgets={...reverse};
  for(const value of [sale.presupuestoFbKey,sale.pptoFbKey].filter(Boolean)){const budget=await read('sisventas/presupuestos/'+key(value));if(!budget)throw fail('No se encontró el presupuesto de origen.');budgets[value]=budget;}
  snapshot.budgets=budgets;
  for(const [budgetKey,budget]of Object.entries(budgets)){
   const path='sisventas/presupuestos/'+key(budgetKey);
   if(!budget)throw fail('No se encontró el presupuesto de origen.');
   // The clean planner keeps the original and audit as evidence. A forward
   // reference alone does not prove exclusive ownership of this budget.
   if(archiveOT||definitive)continue;
   const audit=appendBudgetAudit(budget.audit,{fecha:new Date(timestamp).toLocaleDateString('es-AR'),usuario:actor.name,accion:'Presupuesto anulado porque la venta generada fue eliminada',motivo:'Venta '+(sale.id||sale.numero||saleKey)+' eliminada'},'sale-delete-'+digest({operationId,saleKey,budgetKey}).slice(0,32));
   patch[path]={...budget,estado:'anulado',anulado:true,motivoAnulacion:'La venta generada '+(sale.id||sale.numero||'')+' fue eliminada.',ventaRetiradaId:sale.id||sale.numero||'',ventaRetiradaFbKey:saleKey,ventaRetiradaTipo:'eliminada',ventaRetiradaTs:timestamp,ventaRetiradaPor:actor.name,audit};
  }
  if(sale.notaCredito?.origen==='conciliacion_externa'){
   const fiscalKey=sale.notaCredito.comprobanteEmitidoFbKey;
   if(fiscalKey){const path='sisventas/comprobantesVenta/'+key(fiscalKey),document=await read(path);if(!document)throw fail('No se encontró el comprobante fiscal externo.');snapshot.fiscal=document;
    if(document.ventaConciliadaFbKey&&document.ventaConciliadaFbKey!==saleKey)throw fail('El comprobante fiscal está vinculado a otra venta.');
    // Targeted sale buckets do not cover inverse fiscal document ownership.
    if((archiveOT||definitive)&&(targeted||Object.entries(collections.ventas).some(([id,other])=>
     id!==saleKey&&other?.notaCredito?.comprobanteEmitidoFbKey===fiscalKey)))
     throw fail('Revisá si el comprobante pertenece a otra venta antes de retirar la conciliación.');
    patch[path]={...document,ventaEliminadaId:sale.id||'',ventaEliminadaTs:timestamp,ventaEliminadaPor:actor.name};
    for(const field of ['ventaConciliadaFbKey','ventaConciliadaId','conciliadaTs','conciliadaPor'])delete patch[path][field];
   }
  }
  return {patch,snapshot};
 }
 // Prepared producer only: never routed through the legacy execute/claims.
 // Archived OTs retain every physical/documentary field in the SAME source.
 async function prepareStockCleanCascade(input){
  const fields=['read','query','saleKey','actor','timestamp','expectedHash','operationId','permissions'];
  if(!input||typeof input!=='object'||Object.keys(input).some(k=>!fields.includes(k))||typeof input.read!=='function'||typeof input.query!=='function'||!Number.isSafeInteger(input.timestamp)||input.timestamp<=0||!input.actor?.uid||input.actor.role!=='admin'||input.actor.viewing||input.actor.realUid&&input.actor.realUid!==input.actor.uid||!input.permissions||input.permissions.indiceVersion!==2||input.permissions.indiceModulos?.venta!==true||input.permissions.acciones?.ventas?.eliminar===false||Object.values(input.permissions.bloqueados||{}).includes('venta'))throw fail('Falta autoridad o revisión para preparar la eliminación sin movimiento físico.');
  key(input.saleKey);key(input.operationId);
  const result=await plan(input.read,input.query,input.saleKey,input.actor,input.timestamp,input.expectedHash,input.operationId,input.permissions,false,null,false,true);
  if(Object.keys(result.patch).some(p=>p==='sisventas/inventario_operativo'||p.startsWith('sisventas/inventario_operativo/')))throw fail('La eliminación limpia no puede modificar inventario.');
  return result;
 }
 async function preview(actor,{ventaKey,expectedHash}){
  Fence.assertReady(guard,store);
  if(!enabled)throw fail('El circuito de eliminación no está habilitado.');
  const read=path=>store.read(path),captured=await access(read,actor);
  if(Live.isProvider(store.saleDeleteFinancialEvidence))await Live.assertAbsent({read,exists:path=>store.exists(path)});
  const timestamp=now();
  const inspect=reader=>plan(reader,(...args)=>store.query(...args),key(ventaKey),actor,timestamp,expectedHash,'preview-'+expectedHash,captured.permissions,false);
  // The first indexed pass already fetched the exact budget to verify its
  // reverse link. Keep only that pass's originals until forward-link validation.
  async function firstPass(){
   if(!Targeted.isProvider(store.saleDeleteTargetedEvidence))return inspect(read);
   const budgets=new Map();
   return inspect(async path=>{
    if(!/^sisventas\/presupuestos\/[^/]+$/.test(path))return read(path);
    if(!budgets.has(path))budgets.set(path,await read(path));
    return structuredClone(budgets.get(path));
   });
  }
  const {snapshot,patch}=await firstPass();
  const total=snapshot.sale.total;
  if(!Number.isFinite(total))throw fail('El total de la venta requiere revisión.');
  const fresh=await inspect(read);
  const currentAccess=await access(read,actor);
  if(digest(fresh.snapshot)!==digest(snapshot)||digest(currentAccess)!==digest(captured))throw fail('La venta o los permisos cambiaron.');
  return {ventaKey,expectedHash,total,pagos:Object.keys(snapshot.pagos).length,
   ordenes:Object.keys(snapshot.ordenes_trabajo).length,presupuestos:Object.keys(snapshot.budgets).length,
   agenda:Object.keys(patch).filter(path=>path.startsWith('sisventas/agenda/')).length};
 }
 function fingerprint(body){
  return digest(definitive?{operation:'sale-delete-definitive',body}:body);
 }
 function originals({patch,snapshot}){
  const entries=Object.keys(patch).sort().map(path=>{
   const [root,domain,id,...extra]=path.split('/');
   const row=domain==='ventas'?snapshot.sale:domain==='agenda'?snapshot.agendaOriginals?.[id]:
    domain==='inventario_operativo'?snapshot.inventory[path]:domain==='comprobantesVenta'?snapshot.fiscal:
    ['pagos','ordenes_trabajo','reclamos'].includes(domain)?snapshot[domain]?.[id]:null;
   if(root!=='sisventas'||!id||extra.length||!row)throw fail('Falta un original del respaldo.');
   return [path,row];
  });
  return structuredClone(Object.fromEntries(entries));
 }
 async function checkBackup(actor,body,hash){
  const record=await definitiveBackup.read(body.id);
  if(!record||record.schema!==1||record.id!==body.id||record.actorUid!==actor.uid||
     record.request!==fingerprint(body)||record.saleKey!==body.ventaKey||digest(record)!==hash)
   throw fail('No se pudo acreditar el respaldo de esta operación.');
 }
 async function resolve(actor,body){
  Fence.assertReady(guard,store);
  if(!enabled)throw fail('La eliminación no está habilitada.');
  key(body?.id);key(body?.ventaKey);
  const read=path=>store.read(path),before=await access(read,actor);
  const receipt=await read('sv_labor_receipts/'+body.id);
  const result=receipt?.result;
  if(receipt!==null){
   if(receipt?.actorUid!==actor.uid||receipt.digest!==fingerprint(body)||result?.ok!==true||
      result.committed!==true||result.ventaKey!==body.ventaKey)throw fail('Comprobante de eliminación incompatible.');
   if(definitive)await checkBackup(actor,body,result.backupHash);
  }
  if(digest(await access(read,actor))!==digest(before))throw fail('Los permisos cambiaron.');
  return {operationId:body.id,status:receipt===null?'pending':'committed'};
 }
 async function execute(actor,body){
  Fence.assertReady(guard,store);
  if(!enabled)throw fail('La eliminación coordinada todavía no está habilitada.');
  key(body?.id);key(body?.ventaKey);
  if(Object.hasOwn(body,'undoUnperformedDelivery')&&body.undoUnperformedDelivery!==true)throw fail('Confirmación de entrega de prueba inválida.');
  if(!/^[a-f0-9]{64}$/.test(body.expectedHash||''))throw fail('Falta verificar la revisión original de la venta.');
  const captured=await access(path=>store.read(path),actor),timestamp=now(),person={...actor,name:captured.profile.nombre||captured.profile.login||''};
  if(Live.isProvider(store.saleDeleteFinancialEvidence))await Live.assertAbsent({read:path=>store.read(path),exists:path=>store.exists(path)});
  let reader,result,entered=false;
  try{result=await guard.run({uid:actor.uid,claims:actor.claims,mode:'user',role:'admin',permissionRevision:captured.permissions.indiceRevision,permissionDigest:digest(captured.permissions),opId:body.id,transportDigest:fingerprint(body),operation:'sale-delete',financialAction:'ventas.eliminar',input:body},async scope=>{
   entered=true;
   if(Live.isProvider(store.saleDeleteFinancialEvidence)&&typeof store.createSaleDeleteSourceReader==='function')reader=store.createSaleDeleteSourceReader();
   const phaseRead=(raw,memo,assertActive)=>!reader?raw:async path=>{assertActive();if(!sourceRoots.has(path)){const value=await raw(path);assertActive();return value;}
    if(!memo.has(path))memo.set(path,(async()=>{assertActive();const value=await reader.read(path);assertActive();return value;})());
    const value=await memo.get(path);assertActive();return structuredClone(value);
   };
   const initialMemo=new Map(),freshMemo=new Map(),initialRead=phaseRead(scope.get,initialMemo,scope.assertActive);
   if(digest(await access(scope.get,actor))!==digest(captured))throw fail('Los permisos cambiaron.');
   const initial=await plan(initialRead,scope.query,body.ventaKey,person,timestamp,body.expectedHash,body.id,captured.permissions,body.undoUnperformedDelivery);
   let backupHash;
   if(definitive){
    const record={schema:1,id:body.id,actorUid:actor.uid,saleKey:body.ventaKey,request:fingerprint(body),originals:originals(initial)};
    backupHash=digest(record);
    await definitiveBackup.putIfAbsent(body.id,record);
    await checkBackup(actor,body,backupHash);
    scope.assertActive();
   }
   scope.beforeCommit(async({readFresh,queryFresh,assertActive})=>{
    const targeted=Targeted.isProvider(store.saleDeleteTargetedEvidence);
    if(!targeted&&digest(await access(readFresh,actor))!==digest(captured))throw fail('Los permisos cambiaron.');
    const fresh=await plan(phaseRead(readFresh,freshMemo,assertActive),queryFresh,body.ventaKey,person,timestamp,body.expectedHash,body.id,captured.permissions,body.undoUnperformedDelivery);
    if(digest(fresh.snapshot)!==digest(initial.snapshot)||definitive&&digest(fresh.patch)!==digest(initial.patch))throw fail('Los vínculos cambiaron; no se eliminó ningún registro.');
    if(targeted&&digest(await access(readFresh,actor))!==digest(captured))throw fail('Los permisos cambiaron.');
   });
   await scope.update(initial.patch);
   return {ok:true,committed:true,ventaKey:body.ventaKey,...(definitive?{backupHash}:{})};
  });}finally{reader?.dispose();}
  if(!entered&&definitive)await resolve(actor,body);
  if((!entered||!Targeted.isProvider(store.saleDeleteTargetedEvidence))&&digest(await access(path=>store.read(path),actor))!==digest(captured))throw fail('Los permisos cambiaron. Consultá la operación antes de repetirla.');
  return result;
 }
 return {preview,resolve,prepareCascade:plan,prepareStockCleanCascade,execute,capability:()=>enabled===true&&Fence.ready(guard,store)};
}
module.exports={createSaleDeleteCommand};
