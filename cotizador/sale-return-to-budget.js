'use strict';
const {isDeepStrictEqual:same}=require('node:util');
const fail=message=>Object.assign(Error(message),{statusCode:409,code:'SV_SALE_RETURN_BLOCKED'});
const technical=['ventaFbKey','ventaKey','ventaGeneradaFbKey','ventaOrigenFbKey'],visible=['venta','ventaId','idVenta','nroVenta','numeroVenta','ventaNumero'];
const Payments=require('./payment-membership-index');
const Transition=require('./commercial-models/sale-budget-transition.v1.js');
const PURPOSE='sale-return-to-budget';
function capability({enabled=false,coordinated=false,rulesDigest,originalBudget=false}={}){
 const verified=typeof rulesDigest==='string'&&/^[a-f0-9]{64}$/.test(rulesDigest);
 return {version:1,enabled:enabled===true&&coordinated===true&&verified,purpose:PURPOSE,...(originalBudget===true?{originalBudget:true,conversionCycle:1}:{}),coordinated:coordinated===true,rules:{version:1,verified,digest:verified?rulesDigest:null}};
}
function describe(body){
 const patch=body?.value,budgets=Object.entries(patch||{}).filter(([p,v])=>/^sisventas\/presupuestos\/[^/]+$/.test(p)&&v&&typeof v==='object'&&!Array.isArray(v));
 if(body?.kind!=='atomic'||body.purpose!==PURPOSE||budgets.length!==1)throw fail('La devolución requiere una venta y un presupuesto nuevos.');
 const [budgetPath,budget]=budgets[0],key=budget.ventaOrigenFbKey;
 if(typeof key!=='string'||!key||/[.#$\[\]\/\x00-\x1f]/.test(key)||patch['sisventas/ventas/'+key]!==null||!Object.hasOwn(body.expectedHashes||{},budgetPath))throw fail('La devolución no coincide con la venta y el destino esperados.');
 if(Object.keys(patch).some(p=>p!=='sisventas/ventas/'+key&&p!==budgetPath&&!/^sisventas\/listas_materiales\/[^/]+$/.test(p)))throw fail('La devolución no puede cambiar otros registros.');
 const reopen=body.expectedHashes[budgetPath]!==require('./labor-guard').digest(null);
 if(reopen? !body.expectedHashes?.['sisventas/ventas/'+key] : budgetPath!=='sisventas/presupuestos/desde_venta_'+key)throw fail('La devolución no coincide con el destino esperado.');
 return {...(reopen?{reopen:true}:{}),salePath:'sisventas/ventas/'+key,budgetPath};
}
const roots=['ordenes_trabajo','ordenesTrabajo','agenda','ordenes','comisiones_generacion'];
function hasFlow(sale){const embedded=sale.pagos,history=embedded&&typeof embedded==='object'?Object.keys(embedded).length>0:!!embedded;return ['totalPagado','pagado','montoPagado'].some(k=>sale[k]!=null&&(!Number.isFinite(Number(sale[k]))||Number(sale[k])>0))||history||['instalado','en_instalacion','con_garantia'].includes(String(sale.estadoInst||''))||sale.facturada===true||sale.factura||sale.facturacion||sale.facturaNumero||sale.numeroFactura||sale.facturas&&Object.keys(sale.facturas).length||sale.facturasAdicionales&&Object.keys(sale.facturasAdicionales).length||sale.otId||sale.otFbKey||sale.ordenTrabajoId||sale.instalado===true;}
function draftOnly(list){return !list.stockExistenteReservado&&!list.compraConjuntaId&&!list.desagrupada&&!list.compraConfirmacion&&!list.aplicacionExteriorId&&!list.aplicacionExteriorPendiente&&!list.cancelacionExteriorPendiente&&!list.recepcionPendiente&&!(list.ordenesIds&&Object.keys(list.ordenesIds).length)&&!['ordenada','reservada','recibida','cerrada'].includes(list.estado)&&!Object.values(list.items||{}).some(i=>Number(i.cantidadRecibida||i.cantidadEntregada||0)>0);}
function requestsFor(key,sale){
 const names=new Set([sale.id,sale.numero].filter(v=>v!=null&&v!=='').map(String));
 const values=new Set([...names,...[...names].map(v=>v.replace(/\D/g,'')),...[...names].map(v=>'#'+v)]);
 const requests=technical.map(field=>[field,key]);
 for(const field of visible)for(const value of values)if(value)requests.push([field,value]);
 return requests;
}
// One bounded pool per pass. Never reuse initial data at the commit barrier.
function linkJobs(domains,key,sale){
 const specs=requestsFor(key,sale);
 // Probe each domain by technical key first, including the preparation.
 return specs.flatMap(([field,value])=>domains.map(domain=>({domain,field,value})));
}
async function readLinks(query,jobs,limit,blocked,inspect){
 const seen=new Map();
 const results=new Array(jobs.length);
 let cursor=0,failure;
 async function worker(){
  while(cursor<jobs.length&&!failure){
   const i=cursor++,{domain,field,value}=jobs[i];
   try{
    const rows=await query('sisventas/'+domain,field,value);
    if(rows!==null&&(!rows||typeof rows!=='object'))throw fail('No se pudo verificar la actividad de la venta.');
    if(rows===null){results[i]={};continue;}
    if(inspect&&domain==='listas_materiales')for(const [id,list] of Object.entries(rows)){
     if(seen.has(id)){
      if(!same(seen.get(id),list))throw fail('La preparación cambió.');
     }else{
      inspect(id,list);
      seen.set(id,list);
     }
    }
    if(blocked&&domain!=='listas_materiales'&&Object.keys(rows).length)throw fail(blocked);
    results[i]=rows;
   }catch(e){failure??=e||Error('No se pudo verificar la venta.');}
  }
 }
 await Promise.all(Array.from({length:Math.min(limit,jobs.length)},worker));
 if(failure)throw failure;
 const found=Object.create(null);
 for(let i=0;i<jobs.length;i++)Object.assign(found[jobs[i].domain]??={},results[i]);
 return found;
}
async function related(query,domain,key,sale){
 return (await readLinks(query,linkJobs([domain],key,sale),6))[domain];
}
async function checkLinks(query,jobs,message,inspect){
 return (await readLinks(query,jobs,16,message,inspect)).listas_materiales;
}

// At most 16 reads in flight. Drain all launched work before returning to Guard.
async function points(read,paths){
 const values=[];
 for(let i=0;i<paths.length;i+=16){
  const rows=await Promise.allSettled(paths.slice(i,i+16).map(async path=>read(path)));
  const failed=rows.find(row=>row.status==='rejected');
  if(failed)throw failed.reason;
  for(const row of rows){
   if(row.value===undefined)throw fail('Falta verificar una lectura de la venta.');
   values.push(row.value);
  }
 }
 return values;
}
async function assertNoPayments(read,sale,key){
 return checkPayments(read,sale,key,await read(Payments.COVERAGE_PATH));
}
async function checkPayments(read,sale,key,coverage){
 Payments.validateCoverage(coverage);
 const target={...sale,fbKey:key},buckets=await points(read,Payments.queryPaths(target));
 const ids=new Set();
 for(const bucket of buckets){
  if(bucket!==null&&(!bucket||typeof bucket!=='object'))throw fail('El índice de cobros necesita revisión.');
  for(const id of Object.keys(bucket||{}))ids.add(id);
 }
 for(const id of ids){
  const payment=await read('sisventas/pagos/'+Payments.recordKey(id));
  if(!payment)throw fail('El índice de cobros necesita revisión.');
  if(Payments.belongsToSale(payment,target))throw fail('La venta tiene cobros. No se eliminó ningún registro.');
 }
}

function indexedLinks(read,jobs,digest){
 const families=['listas_materiales',...roots];
 const tokens=[...new Map(jobs.map(({field,value})=>{
  const token=[technical.includes(field)?'technical':'visible',value];
  return [JSON.stringify(token),token];
 })).values()];
 let previous;
 return async(message,inspect)=>{
  const result=await read(structuredClone(tokens),262144);
  const {coverage,rows}=result||{};
  if(!same(result?.tokens,tokens)||coverage?.schema!==1||!same(coverage.domains,families)||
   !coverage.generation||!Number.isSafeInteger(coverage.revision)||coverage.revision<1||
   !Array.isArray(rows)||result.digest!==digest(rows)||Buffer.byteLength(JSON.stringify(result))>262144)
   throw fail('Falta verificar la cobertura de vínculos.');
  const lists={};
  for(const {domain,id,row}of rows){
   if(!jobs.some(j=>j.domain===domain&&Object.hasOwn(row,j.field)&&row[j.field]===j.value))
    throw fail('Vínculo inconsistente.');
   Payments.recordKey(id);
   if(domain!=='listas_materiales')throw fail(message);
   if(Object.hasOwn(lists,id))throw fail('Vínculo repetido.');
   inspect(id,row);
   Object.defineProperty(lists,id,{value:row,enumerable:true});
  }
  if(previous&&!same(coverage,previous))throw fail('La revisión de vínculos cambió.');
  previous=structuredClone(coverage);
  return lists;
 };
}
async function validate({actor,patch,raw,query,readReturnIndex,beforeCommit,digest}){
 // A deletion retains the origin link on the annulled budget for audit.
 const deleting=actor?.mode==='user'&&actor.operation==='sale-delete'&&actor.financialAction==='ventas.eliminar'&&actor.role==='admin';
 function deletionRecord(v){
  return deleting&&v.estado==='anulado'&&v.anulado===true&&v.ventaRetiradaTipo==='eliminada'&&v.ventaRetiradaFbKey===v.ventaOrigenFbKey;
 }
 const budgets=Object.entries(patch).filter(([p,v])=>/^sisventas\/presupuestos\/[^/]+$/.test(p)&&v?.ventaOrigenFbKey&&!deletionRecord(v)&&patch['sisventas/ventas/'+v.ventaOrigenFbKey]===null);
 if(!budgets.length)return;if(budgets.length!==1)throw fail('Mové una venta por vez.');
 const [budgetPath,budget]=budgets[0],key=budget.ventaOrigenFbKey,salePath='sisventas/ventas/'+key,[sale,original]=await points(raw,[salePath,budgetPath]);
 if(!sale)throw fail('La venta o el presupuesto cambió. Volvé a abrir el detalle.');if(hasFlow(sale))throw fail('La venta ya tiene actividad. Revisá sus cobros, factura u OT antes de volver a presupuesto.');
 let stamp=budget.ts;
 try{
  if(sale.presupuestoFbKey||sale.pptoOrigen||sale.presupuestoId){
   if(!sale.presupuestoFbKey||budgetPath!=='sisventas/presupuestos/'+sale.presupuestoFbKey)throw Error('No se pudo identificar el presupuesto original.');
   stamp=sale.conversionId?Object.values(budget.audit||{}).find(e=>e?.retornoId===budget.retornoId)?.ts:Array.isArray(budget.audit)?budget.audit.at(-1)?.ts:Math.max(...Object.keys(budget.audit||{}).filter(k=>/^retorno_[0-9]+$/.test(k)).map(k=>Number(k.slice(8))));
   if(digest(budget)!==digest(Transition.reopenOriginal(sale,original,key,actor.uid,stamp,sale.conversionId?budget.retornoId:undefined)))throw Error('El presupuesto original debe conservar sus datos e historial.');
  }else{
   if(original)throw Error('El destino del presupuesto no es válido.');
   Transition.validateEconomicTransition(sale,budget);
  }
 }catch(error){throw fail(error.message);}
 const profilePath='sv_chat_roles/'+actor.uid,commissionPath='sv_commission_generation/'+key;
 const [commission,profile]=await points(raw,[commissionPath,profilePath]);
 if(commission)throw fail('La venta ya tiene actividad. Revisá sus cobros, factura u OT antes de volver a presupuesto.');
 const cfg=await raw('sv_permisos/'+profile?.rol);if(profile?.activo!==true||cfg?.acciones?.ventas?.moverPresupuesto===false||profile.rol!=='admin'&&cfg?.acciones?.ventas?.moverPresupuesto!==true)throw fail('No tenés permiso para volver la venta a presupuesto.');
 await assertNoPayments(raw,sale,key);
 const saleHash=digest(sale),budgetHash=digest(original);
 const permissionHash=digest({profile,cfg}),allowed=new Set([salePath,budgetPath]);
 // Only the predicates survive this pass. The final sale hash still fences the source.
 const jobs=linkJobs(['listas_materiales',...roots],key,sale);
 const indexed=readReturnIndex&&indexedLinks(readReturnIndex,jobs,digest);
 const review=(reader,message,inspect)=>indexed?indexed(message,inspect):checkLinks(reader,jobs,message,inspect);
 const lists=await review(query,'La venta tiene cobros, agenda, OT o compras vinculadas. No se eliminó ningún registro.',(id,list)=>{
  if(!list||!draftOnly(list))throw fail('La preparación ya tiene compras o stock reservado. Revisala antes de volver a presupuesto.');
  const path='sisventas/listas_materiales/'+id,next=patch[path];
  if(!next||!same(next,{...list,estado:'cancelada',exteriorCanceladoEn:stamp,ventaConvertidaPresupuesto:budget.id,canceladaPorUid:actor.uid}))throw fail('La preparación debe cancelarse conservando su historial.');
  allowed.add(path);
 });
 if(Object.keys(patch).some(p=>!allowed.has(p)))throw fail('Volver a presupuesto no elimina cobros, OT ni movimientos de stock.');
 beforeCommit(async({readFresh,queryFresh})=>{
  const [generation,coverage]=await points(readFresh,[commissionPath,Payments.COVERAGE_PATH]);
  if(generation)throw fail('Se generaron comisiones: no se modificó la venta.');
  await checkPayments(readFresh,sale,key,coverage);
  const [freshProfile,freshCfg]=await points(readFresh,[profilePath,'sv_permisos/'+profile.rol]);
  if(digest({profile:freshProfile,cfg:freshCfg})!==permissionHash)throw fail('Los permisos cambiaron.');
  const current=await review(queryFresh,'Se agregó actividad a la venta; no se guardaron cambios.',(id,list)=>{
   if(!Object.hasOwn(lists,id)||!same(lists[id],list))throw fail('La preparación cambió.');
  });
  if(digest(current)!==digest(lists))throw fail('La preparación cambió.');
  // Last read barrier, including the absence of a newly created destination.
  const [latestSale,latestBudget]=await points(readFresh,[salePath,budgetPath]);
  if(digest(latestSale)!==saleHash||digest(latestBudget)!==budgetHash)
   throw fail('La venta o el presupuesto cambió durante la revisión. Volvé a comprobar los datos.');
 });
}
module.exports={validate,hasFlow,draftOnly,related,assertNoPayments,describe,PURPOSE,capability};
