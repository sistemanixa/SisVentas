'use strict';
const {digest}=require('./labor-guard'),Model=require('./ot-lifecycle-model'),Policy=require('./ot-lifecycle-policy'),Index=require('./record-list-model'),Assigned=require('./ot-personal-scope'),State=require('./ot-material-state'),Money=require('./commercial-models/commercial-money');
const Physical=require('./ot-physical-confirmation-model'),Stock=require('./ot-stock-consumption-model'),Rows=require('./ot-material-rows-model'),{summaryDigest}=require('./ot-summary-digest'),crypto=require('node:crypto');
const fail=(statusCode,message,code)=>Object.assign(Error(message),{statusCode,code});
const key=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v);
async function checkClaim(ot,otKey,sale,track){
 const present=x=>x!=null&&x!=='';
 const aliases=row=>[row?.reclamoKey,row?.reclamoFbKey,row?.reclamoFBKey].filter(present);
 const refs=aliases(ot);
 if(!refs.length&&ot.origen!=='reclamo')return;
 const id=refs[0];
 const conflict=()=>Object.assign(fail(409,'El vínculo de la OT con el reclamo requiere revisión. Volvé a abrir la OT.','SV_OT_CLAIM_CONFLICT'),{svLaborAttempted:false});
 if(!key(id)||[...refs,...aliases(sale)].some(v=>v!==id))throw conflict();
 // The same tracked snapshot is checked again at the final write barrier.
 const claim=await track('sisventas/reclamos/'+id);
 if(!claim||typeof claim!=='object'||Array.isArray(claim)||!Object.keys(claim).length)throw conflict();
 const exact=(values,expected)=>values.filter(present).every(v=>v===expected);
 const agrees=(values,allowed)=>values.filter(present).every(v=>
  (typeof v==='string'||typeof v==='number')&&allowed.filter(present).some(x=>String(x)===String(v)));
 if(!agrees([ot.reclamoId,sale?.reclamoId],[id,claim.id,claim.numero])||
    !exact([claim.otKey,claim.otFbKey],otKey)||
    !agrees([claim.otId],[ot.id,ot.numero,otKey])||
    !exact([claim.ventaKey,claim.ventaFbKey,ot.ventaKey],ot.ventaFbKey)||
    !agrees([claim.ventaId],[sale?.id,sale?.numero,ot.ventaFbKey]))throw conflict();
}
async function batch(values,work){const out=[];for(let i=0;i<values.length;i+=6)out.push(...await Promise.all(values.slice(i,i+6).map((value,j)=>work(value,i+j))));return out;}
function createOTLifecycle({requireDeliveryStockProof=false,db,store,guard,enabled=false,commercialPages=false,now=Date.now}){
 const delivery=require('./ot-delivery').createOTDelivery({store,guard,enabled,commercialPages,now,requireDeliveryStockProof});
 const read=async path=>(await db.ref(path).get()).val();
 async function activation(readCurrent=read){let pages=null;const [configs,pageValues]=await Promise.all([Promise.all([readCurrent('sv_labor_config'),readCurrent('sv_operational_read_config'),readCurrent('sv_record_list_config')]),commercialPages?Promise.all([readCurrent('sv_commercial_pages_config'),readCurrent('sv_commercial_pages/v1/coverage')]):null]);if(!enabled||configs[0]?.otLifecycleVersion!==1||configs.some(c=>c?.schema!==1||c?.ready!==true))throw fail(503,'El nuevo circuito de OT todavía no está habilitado.','SV_OT_LIFECYCLE_DISABLED');if(commercialPages){const [config,coverage]=pageValues;if(config?.schema!==1||config.ready!==true||typeof config.generation!=='string'||!config.generation||coverage?.schema!==1||coverage.ready!==true||coverage.generation!==config.generation||!Number.isSafeInteger(coverage.revision)||coverage.revision<0)throw fail(503,'El listado comercial todavía no está preparado.','SV_COMMERCIAL_PAGES_NOT_READY');pages={config,coverage};}return{configs,pages};}
 async function initialSources(identity,path){
  // Five configuration sources plus the profile, then permissions and original.
  // Keep the actual source/read checks; only independent IO overlaps (max six).
  const first=await Promise.allSettled([activation(),read('sv_chat_roles/'+identity.uid)]),failed=first.find(r=>r.status==='rejected');if(failed)throw failed.reason;
  const [activationState,profile]=first.map(r=>r.value),second=await Promise.allSettled([read('sv_permisos/'+profile?.rol),store.readAsUser(path,identity)]),denied=second.find(r=>r.status==='rejected');if(denied)throw denied.reason;
  const [cfg,ot]=second.map(r=>r.value);return{activationState,profile,cfg,ot};
 }
 async function available(identity,{otKey,kind='custody',stockIndex}={}){
  if(kind==='delivery')return delivery.available(identity,{otKey,stockIndex});
  if(!identity?.uid||identity.claims?.uid!==identity.uid||!key(otKey)||!['close','custody','return'].includes(kind))throw fail(400,'Solicitud de OT inválida.');
  const {profile,cfg,ot}=await initialSources(identity,'sisventas/ordenes_trabajo/'+otKey);
  if(!ot)throw fail(409,'La OT ya no existe.');const context=Policy.authority(profile,cfg,kind,Model.closed(ot));
  if(['tecnico','tecnico_vendedor'].includes(context.role)){
   const binding=await read('sv_empleado_uid/'+identity.uid),account=key(binding?.perfilFbKey)?await read('sv_usuarios/'+binding.perfilFbKey):null;
   if(!account||account.uid!==identity.uid||account.activo===false||!key(account.empleadoFbKey))throw fail(403,'El vínculo del técnico requiere revisión.');
   const employee=await read('sisventas/empleados/'+account.empleadoFbKey),hasKey=['tecnicoFbKey','empleadoFbKey','tecnicoKey'].some(k=>ot[k]!=null&&String(ot[k]).trim()),directory=!hasKey&&employee?.nombre?await store.query('sisventas/empleados','nombre',employee.nombre):{};
   if(!employee||employee.activo===false||!Assigned.assigned(ot,{...employee,fbKey:account.empleadoFbKey},Object.fromEntries(Object.entries(directory).map(([k,v])=>[k,{...v,fbKey:k}]))))throw fail(403,'La OT no está asignada a tu cuenta.');
  }
  return {ok:true,ready:true,version:1,atomicStock:true,otKey,otRevision:ot._svListRevision??0,expectedOTHash:digest(ot)};
 }
 async function executeInternal(identity,body,started){
  if(!identity?.uid||identity.claims?.uid!==identity.uid||identity.viewing)throw fail(401,'Sesión requerida.');
  if(!body||typeof body!=='object'||Object.keys(body).some(k=>!['id','otKey','expectedOTHash','kind','changes','action'].includes(k))||!key(body.id)||body.id.length<8||!key(body.otKey)||!/^[a-f0-9]{64}$/.test(body.expectedOTHash)||!['close','custody','return'].includes(body.kind)||typeof body.action!=='string'||body.action.length>240)throw fail(400,'Revisá los datos de la OT.');
  const allowed=body.kind==='close'?['conformidadCliente','nombreConformidad','observacionesCierre']:['materiales','custodiaIniciada','custodiaRendida','custodiaRendidaEn','custodiaRendidaPor'];
  if(!body.changes||typeof body.changes!=='object'||Array.isArray(body.changes)||Object.keys(body.changes).some(k=>!allowed.includes(k)))throw fail(400,'El guardado contiene campos no autorizados.');
  const otPath='sisventas/ordenes_trabajo/'+body.otKey,{activationState,profile,cfg,ot:initial}=await initialSources(identity,otPath);
  if(!initial)throw fail(409,'La OT ya no existe.');
  const context=Policy.authority(profile,cfg,body.kind,Model.closed(initial));if(!key(initial?.ventaFbKey))throw fail(409,'La OT necesita una venta vinculada inequívoca.');
  const salePath='sisventas/ventas/'+initial.ventaFbKey,actor={uid:identity.uid,claims:identity.claims,mode:'user',...context,otClosed:Model.closed(initial),opId:body.id,transportDigest:digest(body),operation:'ot-lifecycle',input:body};
  actor.otLifecycle=Policy.issue({uid:identity.uid,otKey:body.otKey,saleKey:initial.ventaFbKey,operationId:body.id,kind:body.kind,...context});
  started();const result=await guard.run(actor,async scope=>{
   // Read the same configuration once under this lease before planning. Later
   // projectors reuse the guard's snapshot instead of fetching it serially.
   if(digest(await activation(p=>scope.get(p)))!==digest(activationState))throw fail(409,'La habilitación del guardado cambió. Volvé a abrir la OT.');
   const tracked=new Map(),pendingReads=new Map(),queries=[],pendingQueries=new Map();
   const track=async path=>{if(!pendingReads.has(path))pendingReads.set(path,(async()=>{const value=await scope.get(path);tracked.set(path,value);return value;})());return pendingReads.get(path);};
   const query=async(path,field,value)=>{const id=JSON.stringify([path,field,value]);if(!pendingQueries.has(id))pendingQueries.set(id,(async()=>{const rows=await scope.query(path,field,value);queries.push({path,field,value,rows});return rows;})());return pendingQueries.get(id);};
   const first=await Promise.allSettled([scope.getAsUser(otPath),scope.get('sv_access_resets/'+identity.uid),scope.get(salePath),scope.get(Index.index+'/ordenes_trabajo'),scope.get('sv_chat_directorio/'+identity.uid),body.kind==='close'?track('sv_ot_checklists/'+body.otKey):Promise.resolve(null)]),firstFailure=first.find(r=>r.status==='rejected');if(firstFailure)throw firstFailure.reason;const [ot,reset,sale,index,directory]=first.map(r=>r.value);if(ot?.ventaFbKey!==initial.ventaFbKey||Model.closed(ot)!==actor.otClosed||digest(ot)!==body.expectedOTHash)throw fail(409,'La OT cambió. Volvé a abrirla.');
   if(identity.claims.svPasswordChangeRequired||reset?.required||reset?.version!=null&&reset.version!==identity.claims.svAccessVersion)throw fail(403,'Actualizá tu acceso y volvé a ingresar.');
   if(['tecnico','tecnico_vendedor'].includes(context.role)){
    const binding=await track('sv_empleado_uid/'+identity.uid),account=key(binding?.perfilFbKey)?await track('sv_usuarios/'+binding.perfilFbKey):null;
    if(!account||account.uid!==identity.uid||account.activo===false||!key(account.empleadoFbKey))throw fail(403,'El vínculo del técnico requiere revisión.');
    const employee=await track('sisventas/empleados/'+account.empleadoFbKey),hasKey=['tecnicoFbKey','empleadoFbKey','tecnicoKey'].some(k=>ot[k]!=null&&String(ot[k]).trim());
    const directory=!hasKey&&employee?.nombre?await query('sisventas/empleados','nombre',employee.nombre):{};
    if(!employee||employee.activo===false||!Assigned.assigned(ot,{...employee,fbKey:account.empleadoFbKey},Object.fromEntries(Object.entries(directory).map(([k,v])=>[k,{...v,fbKey:k}]))))throw fail(403,'La OT no está asignada a tu cuenta.');
   }
   if(body.kind==='custody'||body.kind==='return'){
    const origin=require('./ot-stock-origin-v4');
    origin.verify(ot,sale);
    origin.legacy(ot);
   }
   const others=Index.parseIndex('ordenes_trabajo',index),products={};
   if(!others[body.otKey]||others[body.otKey]._svListRevision!==(ot._svListRevision||0))throw fail(409,'El resumen de la OT requiere actualizarse.');
   // A full primary from this lease is covered by the fresh membership query.
   const primaryKey=sale?.otId!==body.otKey&&key(sale?.otId)?sale.otId:null;
   let primary=null;
   // An open custody save resolves changed products and competing rows below.
   // Only closed orders, closure and returns need a complete classification.
   const selective=body.kind==='custody'&&!Model.closed(ot);
   const rowSource=selective?[]:[...(ot.materiales||[]),...(ot.items||[])];
   await batch(rowSource,async m=>{const ref=m.productoKey||m.cod||m.codigo;if(!ref||products[ref])return;
    if(key(m.productoKey))products[ref]={...(await track('sisventas/productos/'+m.productoKey)||{}),_key:m.productoKey};
    else{const matches=await query('sisventas/productos','codigo',String(m.cod||m.codigo));const rows=Object.entries(matches||{});if(rows.length>1)throw fail(409,'Hay un código de producto ambiguo.');products[ref]=rows.length?{...rows[0][1],_key:rows[0][0]}:{};}
   });
   const inventoryChanges=new Map(),inventoryBefore=new Map();
   const actionAt=new Date(now()).toISOString(),name=directory?.nombre||'Usuario';
   let changes=structuredClone(body.changes);
   if(body.kind==='custody'&&changes.materiales){
    // All stock changes are planned under the same lease as the OT. A complete
    // certified OT index locates custody; full originals supply the quantities.
    const transitions=Model.materialChanges(ot,changes.materiales,'custody'),cache=new Map();
    const resolve=async row=>{const signature=JSON.stringify([row.productoKey||null,row.cod||row.codigo||null]);if(!cache.has(signature))cache.set(signature,await State.resolveProduct(row,{read:track,query}));return cache.get(signature);};
    // Prime only the ambiguous-key checks actually requested by State.
    const codesToResolve=new Set();
    for(const t of transitions){
     if(!t.needsStockReceipt)continue;
     const source=t.needsProductBinding?t.source:null;
     if(!source&&key(t.target.productoKey))continue;
     const row=source||t.target,code=row.cod||row.codigo;
     if(typeof code==='string'&&code)codesToResolve.add(code);
    }
    await batch([...codesToResolve].flatMap(code=>['codigo','cod'].map(field=>[field,code])),([field,code])=>query('sisventas/productos',field,code));
    const changed=(await batch(transitions,async(t,i)=>{
     if(!t.needsStockReceipt)return null;
     const source=t.needsProductBinding?t.source:null;
     const productKey=await State.resolveProduct(t.target,{read:track,query,source});
     let product;
     if(selective&&(source||!key(t.target.productoKey))){
      // Both full code queries are already registered for final comparison.
      const row=source||t.target,code=row.cod||row.codigo;
      for(const field of ['codigo','cod']){
       const matches=await query('sisventas/productos',field,code);
       if(!matches||!Object.hasOwn(matches,productKey))continue;
       const candidate=matches[productKey];
       if(!candidate||candidate[field]!==code||product&&digest(candidate)!==digest(product))throw fail(409,'El catálogo cambió. Volvé a abrir la OT.');
       product=candidate;
      }
     }
     if(!product)product=await track('sisventas/productos/'+productKey);
     if(Model.service(t.target,product))throw fail(409,'La instalación física no admite servicios ni mano de obra.');
     const pending=t.row.stockPendiente===true,before=Number(pending?t.row.stockBaseInstalada:t.row.instalada??0),target=Number(t.target.instalada??0);
     if(pending&&(!Number.isFinite(t.row.stockBaseInstalada)||t.row.stockBaseInstalada<0||t.row.stockBaseInstalada>Number(t.row.instalada)||target!==Number(t.row.instalada)))throw fail(409,'El consumo pendiente requiere una base original verificable.');
     if(before===target)return null;
     return{i,t,productKey,before,target,allocation:require('./ot-delivery-model').allocation(ot,t.target)};
    })).filter(Boolean);
    const originals=new Map([[body.otKey,ot]]);
    if(changed.length){
     // Query each destination as a second coverage check: an omitted member
     // must never be interpreted as an empty reservation.
     const destinationsToCheck=[...new Set(changed.map(c=>c.allocation))];for(const sale of destinationsToCheck)if(!key(sale))throw fail(409,'El destino de instalación requiere revisión.');
     // These full primary rows are checked by the final fresh query.
     // Secondary allocations outside that query still need point reads.
     const bySale=new Map();
     const inventoryPaths=[...new Set(changed.map(c=>'sisventas/inventario_operativo/'+c.productKey))];
     const discovery=destinationsToCheck.map(sale=>async()=>{
      const rows=await query('sisventas/ordenes_trabajo','ventaFbKey',sale);
      for(const [id,row]of Object.entries(rows||{})){
       if(!Object.hasOwn(others,id)||!others[id]||row?.ventaFbKey!==sale||bySale.has(id))throw fail(503,'La cobertura de custodia está incompleta.');
       if(id===body.otKey&&digest(row)!==body.expectedOTHash)throw fail(409,'La OT cambió durante la rendición.');
       bySale.set(id,row);
      }
     });
     await batch([...discovery,...inventoryPaths.map(p=>()=>track(p))],task=>task());
     const codes=new Set(changed.map(c=>c.t.target.cod||c.t.target.codigo)),productKeys=new Set(changed.map(c=>c.productKey)),destinations=new Set(changed.map(c=>c.allocation));
     if(primaryKey&&bySale.has(primaryKey))primary=bySale.get(primaryKey);
     const related=[];for(const [id,summary]of Object.entries(others)){
      if(id===body.otKey)continue;
      if(!destinations.has(summary.ventaFbKey)&&!(summary.materiales||[]).some(m=>(productKeys.has(m.productoKey)||codes.has(m.cod||m.codigo))&&(destinations.has(require('./ot-delivery-model').allocation(summary,m))||require('./ot-delivery-model').allocation(summary,m)===null)))continue;
      related.push([id,summary]);
     }
     if(related.length>=500)throw fail(503,'Demasiadas custodias para comprobar en una operación.');
     const records=await batch(related,async([id,summary])=>{
      const original=bySale.has(id)?bySale.get(id):await track('sisventas/ordenes_trabajo/'+id);
      if(!original||summaryDigest(Index.summary('ordenes_trabajo',original))!==summaryDigest(summary))throw fail(503,'El resumen de una custodia requiere revisión.');
      return[id,original];
     });for(const[id,original]of records)originals.set(id,original);

    }
    // Staged rows matter when two lines of this OT share one product. Earlier
    // planned consumption releases its hold before the next line is planned.
    const stagedRows=Rows.persisted(Rows.view(ot)),plannedRows=new Set(changed.map(c=>c.i));
    for(const c of changed)stagedRows[c.i]=structuredClone(changes.materiales[c.i]);
    for(const c of changed){
     const path='sisventas/inventario_operativo/'+c.productKey;
     if(!inventoryChanges.has(path)){const original=await track(path);require('./ot-stock-origin-v4').legacy(original);inventoryBefore.set(path,original);inventoryChanges.set(path,structuredClone(original));}
     const row=changes.materiales[c.i],source=c.t.row,already=inventoryChanges.get(path)?.rendicionesOT?.[row.stockRegistro];
     // Compatibility with the former client transaction: adopt only a complete
     // receipt already committed for this OT/destination/target. This path does
     // not invent a receipt, regularize or write the inventory a second time.
     if(already&&already.ot===body.otKey&&already.venta===c.allocation&&already.instalada===c.target&&already.revision===row.stockRevision){
      if(!State.receiptBoundToRow({otKey:body.otKey,rowKey:String(c.i),productKey:c.productKey,allocation:c.allocation,row:source,receipt:row.stockRegistro,entry:already}))throw fail(409,'El recibo histórico no identifica esta fila del material.');
      if(row.stockRegistro!==source.stockRegistro&&source.stockRegistro||row.stockRevision!==(source.stockRevision??0)+1&&!(source.stockPendiente===true&&row.stockRevision===source.stockRevision))throw fail(409,'La revisión del consumo aplicado no coincide con el material.');
      await State.verifyReceipt({ot,otKey:body.otKey,transition:c.t,productKey:c.productKey,read:async path=>inventoryChanges.has(path)?inventoryChanges.get(path):track(path),stockExceptionContext:{actor,lease:scope.lease,query,group:[{transition:c.t,rowKey:String(c.i)}],readOriginal:track}});
      stagedRows[c.i]=structuredClone(row);continue;
     }
     let held=0;
     for(const [id,record]of originals){const rows=id===body.otKey?stagedRows:Rows.persisted(Rows.view(record));
      for(let i=0;i<rows.length;i++){const row=rows[i];if(id===body.otKey&&i===c.i)continue;const code=row.cod||row.codigo;if(row.productoKey!==c.productKey&&(!code||code!==c.t.target.cod&&code!==c.t.target.codigo))continue;
       if(await resolve(row)!==c.productKey)continue;
       const allocation=require('./ot-delivery-model').allocation(record,row);if(!allocation)throw fail(409,'Una custodia vinculada tiene destino ambiguo.');if(allocation!==c.allocation)continue;
       State.bounds(row,{unchanged:true});const delivered=Number(row.entregada??0),installed=Number(row.instalada??0),returned=Number(row.devuelta??0);
       if(![delivered,installed,returned].every(n=>Number.isFinite(n)&&n>=0)||Money.quantitySum([installed,returned])>delivered||delivered>0&&row.custodiaActiva!==true)throw fail(409,'Una custodia vinculada requiere revisión.');
       if(installed>0&&!(id===body.otKey&&plannedRows.has(i)))await State.verifyReceipt({ot:record,otKey:id,transition:{target:row},productKey:c.productKey,read:async path=>inventoryChanges.has(path)?inventoryChanges.get(path):track(path)});
       held=Money.quantitySum([held,delivered,-installed,-returned]);
      }
     }
     const original=inventoryChanges.get(path);
     const receipt=source.stockRegistro||crypto.createHash('sha256').update(JSON.stringify([body.otKey,c.i,c.productKey,row.destinoVenta||'original',row.ventaDestinoFbKey||'',row.agregadoEn||''])).digest('hex'),revision=source.stockRevision??0;
     if(row.stockRegistro&&row.stockRegistro!==receipt||row.stockRevision!=null&&row.stockRevision!==revision&&row.stockRevision!==revision+1)throw fail(409,'La referencia de instalación no coincide con el material.');
     let result;
     if(['admin','administrativo'].includes(context.role)&&c.target>c.before){
      try{result=Physical.confirm({kind:'installation',inventory:original,productKey:c.productKey,otKey:body.otKey,rowKey:String(c.i),allocation:c.allocation,beforeDelivered:c.t.recovery?Number(row.entregada):Number(source.entregada??0),targetDelivered:Number(row.entregada??0),beforeInstalled:c.before,targetInstalled:c.target,returned:Number(source.devuelta??0),receipt,revision,heldByOthers:held,actor:{uid:identity.uid,name,role:context.role,allowed:true},operationId:body.id,at:Date.parse(actionAt)});}catch(error){throw fail(409,error.message,'SV_OT_STOCK_CONFIRMATION');}
     }else{
      // Technicians retain consumption authority, but can never create stock.
      // Reversals retain the original ledger's source-preserving semantics.
      if(c.before>0&&!source.stockRegistro)throw fail(409,'La instalación histórica no tiene un recibo inequívoco.');
      if(!original||Number(original.asignaciones?.[c.allocation]?.reservado??0)<held)throw fail(409,'La reserva de otras custodias requiere revisión.');
      const own=Number(original.asignaciones?.[c.allocation]?.reservado??0),free=Math.max(0,Money.quantitySum([own,-held])),delta=Money.quantitySum([c.target,-c.before]);
      if(delta>Money.quantitySum([free,Number(original.general??0)]))throw fail(409,'La instalación requiere confirmación de Administración por diferencia de stock.');
      const input=structuredClone(original);input.asignaciones??={};input.asignaciones[c.allocation]??={reservado:0,consumido:0,liberado:0};input.asignaciones[c.allocation].reservado=free;
      let planned;try{planned=Stock.plan(input,{before:c.before,target:c.target,revision,receipt,allocation:c.allocation,ot:body.otKey,additional:row.adicionalOT===true});}catch(error){throw fail(409,error.message);}
      planned.asignaciones[c.allocation].reservado=Money.quantitySum([planned.asignaciones[c.allocation].reservado,held]);result={inventory:planned,receipt,revision:revision+1};
     }
     inventoryChanges.set(path,result.inventory);row.stockRegistro=result.receipt;row.stockRevision=result.revision;row.stockPendiente=false;stagedRows[c.i]=structuredClone(row);
    }
    for(const [path,value]of inventoryChanges)if(digest(value)===digest(inventoryBefore.get(path)))inventoryChanges.delete(path);
   }
   if(body.kind==='return'){
    const materials=structuredClone(ot.materiales||[]);let count=0;
    for(const m of materials){const qty=Number(m.devueltaPendiente||0);if(!qty)continue;if(!Number.isFinite(qty)||qty<0)throw fail(409,'La cantidad devuelta requiere revisión.');
     const product=products[m.productoKey||m.cod||m.codigo],productKey=product?._key;if(!key(productKey))throw fail(409,'No se identificó el producto devuelto.');
     const path='sisventas/inventario_operativo/'+productKey;
     if(!inventoryChanges.has(path)){const before=await scope.getAsUser(path);require('./ot-stock-origin-v4').legacy(before);if(!before)throw fail(409,'No existe el inventario del producto devuelto.');inventoryBefore.set(path,before);inventoryChanges.set(path,structuredClone(before));}
     const inv=inventoryChanges.get(path),allocation=require('./ot-delivery-model').allocation(ot,m);
     if(!allocation)throw fail(409,'La devolución requiere una referencia de venta inequívoca.');
     const owned=inv.asignaciones?.[allocation];
     if(!owned||!Number.isFinite(Number(inv.general||0))||Number(inv.general||0)<0||Number(owned.reservado||0)<qty||Number(inv.reservado||0)<qty)throw fail(409,'La reserva de la devolución requiere revisión.');
     if(m.stockRegistro){const receipt=inv.rendicionesOT?.[m.stockRegistro];if(!receipt||receipt.ot!==body.otKey||receipt.venta!==allocation||Number(receipt.revision)!==Number(m.stockRevision)||Number(receipt.instalada)!==Number(m.instalada||0)||Number(receipt.enReserva||0)<qty||Number(receipt.recibidas||0)!==Number(m.devuelta||0))throw fail(409,'El registro de devolución cambió. Volvé a abrir la OT.');receipt.enReserva=Money.quantitySum([Number(receipt.enReserva),-qty]);receipt.recibidas=Money.quantitySum([Number(receipt.recibidas||0),qty]);}
     inv.reservado=Money.quantitySum([Number(inv.reservado||0),-qty]);owned.reservado=Money.quantitySum([Number(owned.reservado||0),-qty]);inv.general=Money.quantitySum([Number(inv.general||0),qty]);owned.liberado=Money.quantitySum([Number(owned.liberado||0),qty]);owned.ultimaDevolucionEn=Date.parse(actionAt);owned.ventaId=ot.ventaId||owned.ventaId||'';
     m.devuelta=Money.quantitySum([Number(m.devuelta||0),qty]);m.devueltaPendiente=0;m.recibidoEn=Date.parse(actionAt);m.recibidoPor=name;m.estadoCustodia=Number(m.enTecnico||0)>0?'en_tecnico':Money.quantitySum([Number(m.danada||0),Number(m.faltante||0)])>0?'incidencia':Number(m.instalada||0)>0?'rendido':'devuelto';count=Money.quantitySum([count,qty]);
    }
    if(!count)throw fail(409,'No hay devoluciones pendientes en esta OT.');
    changes={materiales:materials};
   }
   if(body.kind!=='return'&&changes?.materiales){
    const validations=[];
    const resolved=await batch(Model.materialChanges(ot,changes.materiales,body.kind),async(transition,rowIndex)=>{
     if(!transition.needsStockReceipt&&!transition.needsProductBinding)return null;
     const productKey=await State.resolveProduct(transition.target,{read:track,query,source:transition.needsProductBinding?transition.source:null});return{transition,productKey,rowKey:String(rowIndex)};
    });validations.push(...resolved.filter(Boolean));
    await batch(validations,entry=>State.verifyReceipt({ot,otKey:body.otKey,transition:entry.transition,productKey:entry.productKey,read:async path=>inventoryChanges.has(path)?inventoryChanges.get(path):track(path),stockExceptionContext:body.kind==='custody'?{actor,lease:scope.lease,query,group:validations.filter(v=>v.productKey===entry.productKey),readOriginal:track}:undefined}));
   }
   // Checklist writes use the authenticated Firebase SDK, independently of OT
   // record/index writes. Close still consumes the authoritative current data
   // under this lease; tracked reads are checked again before committing.
   const checklist=body.kind==='close'?await track('sv_ot_checklists/'+body.otKey):null;
   if(primaryKey&&!primary)primary=await track('sisventas/ordenes_trabajo/'+primaryKey);
   if(body.kind==='close')await checkClaim(ot,body.otKey,sale,track);
   let plan;
   // Only local validation inside the acquired guard can prove this rejection.
   // Neither transport failures nor post-commit reads belong in this catch.
   try{
    const effectiveOT=checklist===null?ot:require('./ot-checklist-model').effective(ot,checklist);
    plan=Model.plan({before:effectiveOT,changes,kind:body.kind,sale,primary,others,products,actor:{uid:identity.uid,name,otKey:body.otKey},at:actionAt,action:body.action});
   }catch(error){
    if(body.kind==='close'&&error?.statusCode===409)error.svLaborAttempted=false;
    throw error;
   }
   scope.beforeCommit(async({readFresh,readFreshAsUser})=>{
    const [freshProfile,freshPermissions,freshOT,freshSale,freshIndex]=await Promise.all([readFresh('sv_chat_roles/'+identity.uid),readFresh('sv_permisos/'+context.role),readFreshAsUser(otPath),readFresh(salePath),readFresh(Index.index+'/ordenes_trabajo')]);Policy.validate(actor,freshProfile,freshPermissions);
    const [freshActivation,freshReset]=await Promise.all([activation(readFresh),readFresh('sv_access_resets/'+identity.uid)]);
    if(digest(freshActivation)!==digest(activationState)||digest(freshReset)!==digest(reset))throw fail(409,'La habilitación de guardado o el acceso cambió. Volvé a ingresar.');
    if(digest(freshOT)!==body.expectedOTHash||digest(freshSale)!==digest(sale)||digest(freshIndex)!==digest(index))throw fail(409,'La OT, la venta o sus visitas cambiaron. Volvé a abrirla.');
    // The authenticated fresh inventory read proves both the unchanged value
    // and access. Never replace it with an earlier or service-only snapshot.
    for(const[path,value]of inventoryBefore)if(tracked.has(path)&&digest(tracked.get(path))!==digest(value))throw fail(409,'El inventario original cambió durante la planificación.');
    const checks=[...Array.from(tracked).filter(([path])=>!inventoryBefore.has(path)).map(([path,value])=>async()=>{if(digest(await readFresh(path))!==digest(value))throw fail(409,'Una fuente de la OT cambió. Volvé a abrirla.');}),...Array.from(inventoryBefore,([path,value])=>async()=>{if(digest(await readFreshAsUser(path))!==digest(value))throw fail(409,'El stock de la devolución cambió. Volvé a abrir la OT.');}),...queries.map(q=>async()=>{if(digest(await store.query(q.path,q.field,q.value))!==digest(q.rows))throw fail(409,'El catálogo o la asignación cambió. Volvé a abrirla.');})];
    for(let i=0;i<checks.length;i+=6)await Promise.all(checks.slice(i,i+6).map(check=>check()));
   });
   const patch={[otPath]:plan.ot};for(const [path,value]of inventoryChanges)patch[path]=value;for(const [k,v]of Object.entries(plan.saleChanges))patch[salePath+'/'+k]=v;
   await scope.update(patch);return {ok:true,committed:true,operationId:body.id,saleStatus:plan.saleStatus};
  });
  return {...result,ot:await store.readAsUser(otPath,identity)};
 }
 async function execute(identity,body){if(body?.kind==='delivery')return delivery.execute(identity,body);let started=false;try{return await executeInternal(identity,body,()=>{started=true;});}catch(error){if(!started)error.svLaborAttempted=false;throw error;}}
 return {execute,available};
}
module.exports={createOTLifecycle};
