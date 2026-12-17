'use strict';
// Sólo para instantáneas autorizadas. No devuelve originales, claves ni propuestas.
const Plan=require('./legacy-client-delete-plan-v4');
const Match=require('./payment-membership-matcher');
const Money=require('./commercial-models/commercial-money');
const roots=Plan.roots;
const map=v=>v&&typeof v==='object'&&!Array.isArray(v);
const valid=v=>typeof v==='number'&&v>=0&&Money.isAmount(v);
const refs=(r,fields)=>[...new Set(fields.map(k=>r[k]).filter(v=>v!=null&&v!==''))];
// El escritor de cobros imputa monto en ARS. Sólo verificar su evidencia
// histórica, sin sustituir el monto aplicado ni consultar cotizaciones de hoy.
function appliedARS(r){
 const {monto,moneda,montoUSD,montoOriginal,tipoCambio:tc,ajusteRedondeoARS:adjust=0}=r;
 if(!valid(monto))return null;
 if(moneda==='USD'){
  const usd=montoOriginal===undefined?montoUSD:montoOriginal;
  if(!valid(usd)||usd<=0||(montoUSD!==undefined&&montoUSD!==usd)||
     !Number.isFinite(tc)||tc<=0||!Number.isFinite(adjust)||!Money.isAmount(adjust))return null;
  // Misma regla que _cobranzaEstadoMonto, también para cancelar el saldo exacto.
  const converted=Math.round(usd*tc*100)/100;
  if(!valid(converted))return null;
  if(adjust!==0&&(r.saldoTotalSolicitado!==true||r.saldoAnterior!==monto||Math.round(monto/tc*100)/100!==usd))return null;
  return BigInt(Money.cents(Money.decimal(converted)))+BigInt(Money.cents(Money.decimal(adjust)))===BigInt(Money.cents(Money.decimal(monto)))?monto:null;
 }
 if((moneda!==undefined&&moneda!=='ARS')||(montoUSD!==undefined&&montoUSD!==0)||
    (tc!==undefined&&tc!==1)||adjust!==0||(montoOriginal!==undefined&&montoOriginal!==monto))return null;
 return monto;
}
function preview({actor,clientKey,snapshot}){
 Plan.assertActor(actor);
 const raw=snapshot?.originals;
 const denied=reason=>({readOnly:true,complete:false,blocks:[reason],summary:null});
 if(snapshot?.exhaustive!==true||!snapshot.cutId||!snapshot.databaseId||
    !map(raw)||roots.some(p=>!Object.hasOwn(raw,p)||!map(raw[p])||!Object.values(raw[p]).every(map)))return denied('coverage');
 const rows=d=>raw['sisventas/'+d],client=rows('clientes')[clientKey];
 if(typeof clientKey!=='string'||!/^[-a-zA-Z0-9_]{1,128}$/.test(clientKey)||!Object.hasOwn(rows('clientes'),clientKey))return denied('client');
 const blocks=new Set(),issues=new Set(),summary={},shared={},ambiguous={};
 function issue(code){issues.add(code);blocks.add(code);}
 function flag(d,mixed){
  const table=mixed?shared:ambiguous;
  table[d]=(table[d]||0)+1;issue(mixed?'shared':'ambiguous');
 }
 function add(d,amount){
  const entry=summary[d]??={count:0,arsCents:0};
  entry.count++;
  if(!valid(amount)||entry.arsCents===null||!Number.isSafeInteger(entry.arsCents+Money.cents(Money.decimal(amount)))){
   entry.arsCents=null;issue('amount:'+d);
  }else entry.arsCents+=Money.cents(Money.decimal(amount));
 }
 const sales=new Map(),clients=['clienteFbKey','clienteKey','fbKeyCliente'];
 function related(d,id,r,inverse=false){
  const owners=refs(r,clients),links=refs(r,Match.TECHNICAL_FIELDS);
  const direct=owners.includes(clientKey),linked=links.some(v=>sales.has(v));
  const alias=refs(r,['clienteId','idCliente','idClienteOriginal','id_cli']).map(String);
  const ids=[clientKey,client.id].filter(Boolean).map(String);
  if(!direct&&!linked){
   if(inverse)flag(d,owners.length>0);
   else if(alias.some(x=>ids.includes(x))||(!links.length&&refs(r,Match.BUSINESS_FIELDS).length&&
     [...sales.values()].some(s=>Match.belongsToSale(r,s))))flag(d,false);
   return false;
  }
  if(owners.some(v=>v!==clientKey)||links.length>1){flag(d,true);return false;}
  if((links.length&&!linked)||alias.some(x=>!ids.includes(x))||(r.fbKey&&r.fbKey!==id)){
   flag(d,false);return false;
  }
  return true;
 }
 for(const [id,r] of Object.entries(rows('ventas')))if(related('ventas',id,r)){
  sales.set(id,{...r,fbKey:id});
  add('ventas',[r.moneda,r.monedaOperativa].every(m=>m===undefined||m==='ARS')?r.total:null);
 }
 const moneyRows=rows('pagos'),paid=new Map(),selected=new Set(),groups=new Set(),groupCounts=new Map();
 for(const [id,r] of Object.entries(moneyRows))if(related('pagos',id,r)){
  selected.add(id);
  // Imputaciones del escritor en ARS. No sumar originales USD, cabeceras ni copias en ventas.
  const cancelled=r.anulado||String(r.estado).toLowerCase()==='anulado';
  const applied=appliedARS(r);
  add(cancelled?'anulados':'pagos',applied);
  const [sale]=refs(r,Match.TECHNICAL_FIELDS);
  if(sale&&applied!==null)paid.set(sale,(paid.get(sale)||0n)+(cancelled?0n:BigInt(Money.cents(Money.decimal(applied)))));
  if(r.grupoPago){groups.add(r.grupoPago);groupCounts.set(r.grupoPago,(groupCounts.get(r.grupoPago)||0)+1);}
 }
 for(const [id,sale] of sales){
  if(Object.keys(sale.pagos||{}).length&&!paid.has(id))issue('embedded-payments');
  if(sale.totalPagado!==undefined&&(!valid(sale.totalPagado)||BigInt(Money.cents(Money.decimal(sale.totalPagado)))!==(paid.get(id)||0n)))issue('paid-mismatch');
 }
 // Check both directions, including payments outside this client's own sales.
 const members=new Map();
 for(const r of Object.values(moneyRows))if(groups.has(r.grupoPago))
  members.set(r.grupoPago,(members.get(r.grupoPago)||0)+1);
 for(const [id,g] of Object.entries(rows('cobros_grupos'))){
  if(!groups.has(id)&&Object.keys(g.pagoKeys||{}).some(k=>selected.has(k)))flag('grupos',false);
 }
 for(const id of groups){
  const g=rows('cobros_grupos')[id],keys=Object.keys(g?.pagoKeys||{});
  if(!keys.length||keys.length!==members.get(id)||keys.length!==g.cantidadImputaciones||keys.some(k=>g.pagoKeys[k]!==true||moneyRows[k]?.grupoPago!==id)||
     keys.filter(k=>selected.has(k)).length!==groupCounts.get(id))flag('grupos',false);
  else {
   if(keys.some(k=>!selected.has(k))){flag('grupos',true);continue;}
   const amounts=keys.map(k=>appliedARS(moneyRows[k]));
   if(!valid(g.monto)||!amounts.every(valid)||amounts.reduce((n,v)=>n+BigInt(Money.cents(Money.decimal(v))),0n)!==BigInt(Money.cents(Money.decimal(g.monto))))issue('group-amount');
  }
 }
 const docs={},deliveryIds=new Set(),excluded=new Set(),embedded=new Set();
 function countDelivery(op,delivery,inside){
  if(excluded.has(op))return;
  const invalid=!map(delivery)||(inside&&(embedded.has(op)||delivery.id&&delivery.id!==op));
  const sharedItem=!invalid&&Object.values(delivery.items||{}).some(item=>
   !map(item)||refs(item,Match.TECHNICAL_FIELDS).some(k=>!sales.has(k))||
   refs(item,clients).some(k=>k!==clientKey));
  if(invalid||sharedItem){
   deliveryIds.delete(op);excluded.add(op);flag('remitos',sharedItem);return;
  }
  if(inside)embedded.add(op);
  deliveryIds.add(op);
 }
 for(const [id,r] of Object.entries(rows('ordenes_trabajo'))){
  if(!related('ordenes_trabajo',id,r))continue;
  docs.ordenes_trabajo=(docs.ordenes_trabajo||0)+1;
  for(const [op,delivery] of Object.entries(r.remitosEntrega||{}))countDelivery(op,delivery,true);
 }
 for(const [id,r] of Object.entries(rows('remitos'))){
  const op=r.operationId||r.id||id;
  if(related('remitos',id,r))countDelivery(op,r,false);
  else if(deliveryIds.delete(op)){
   excluded.add(op);
   if(!refs(r,clients).includes(clientKey)&&!refs(r,Match.TECHNICAL_FIELDS).some(k=>sales.has(k)))flag('remitos',false);
  }
 }
 docs.remitos=deliveryIds.size;
 docs.ordenes=Object.entries(rows('ordenes')).filter(([id,r])=>related('ordenes',id,r)).length;
 const referencesOwner=Plan.budgetReferences(sales);
 const referencesOther=Plan.budgetReferences(Object.entries(rows('ventas')).filter(([id])=>!sales.has(id)));
 docs.presupuestos=0;
 for(const [id,r] of Object.entries(rows('presupuestos'))){
  const own=related('presupuestos',id,r,referencesOwner(id,r));
  if(own&&referencesOther(id,r))flag('presupuestos',true);
  else if(own)docs.presupuestos++;
 }
 const evidence=new Map();
 function collect(type,id,r){
  const link=refs(r,Match.TECHNICAL_FIELDS);
  if(!link.some(k=>sales.has(k)))return;
  blocks.add('commission');
  if(link.length!==1||refs(r,clients).some(k=>k!==clientKey)){flag(type,true);return;}
  const employee=r.empleadoFbKey,generation=r.generacionServidorId;
  if(!employee||!generation){flag(type,false);return;}
  const k=JSON.stringify([link[0],generation,employee]);
  if(!evidence.has(k))evidence.set(k,new Map());
  const bundle=evidence.get(k);
  if(bundle.has(type))bundle.set('duplicate',true);
  bundle.set(type,{id,r});
 }
 for(const [id,r] of Object.entries(rows('comisiones_generacion')))collect('control',id,r);
 for(const [id,r] of Object.entries(rows('gastos')))if(r.tipoPagable==='comision'||r.generacionServidorId)collect('expense',id,r);
 for(const [employee,items] of Object.entries(rows('ctaemp')))for(const [id,r] of Object.entries(items)){
  if(map(r)&&(r.tipo==='comision'||r.generacionServidorId))collect('movement',id,{...r,employee});
 }
 for(const sale of sales.keys()){
  const job=raw.sv_commission_generation[sale];
  if(!job&&!sales.get(sale).comisionesGeneradas)continue;
  blocks.add('commission');
  if(job?.estado!=='completada'||!Array.isArray(job.plan?.participantes)||!job.plan.participantes.length){issue('commission-evidence');continue;}
  for(const person of job.plan.participantes){
   const id=JSON.stringify([sale,job.generacionServidorId,person?.empleadoFbKey]);
   const bundle=evidence.get(id);
   if(!bundle||bundle.has('plan'))issue('commission-evidence');
   if(bundle)bundle.set('plan',person);
  }
 }
 for(const bundle of evidence.values()){
  const expense=bundle.get('expense'),movement=bundle.get('movement'),control=bundle.get('control'),person=bundle.get('plan');
  if(!person||!expense||!movement||!control||bundle.has('duplicate')||movement.id!==control.id||
    movement.r.employee!==person.empleadoFbKey||movement.r.gastoFbKey!==expense.id||control.r.estado!=='completada'||
    !valid(person.monto)||[expense,movement,control].some(x=>x.r.monto!==person.monto)){
   issue('commission-evidence');continue;
  }
  add('comisiones',person.monto);
 }
 const originals=Object.fromEntries(Plan.roots.map(p=>[p,raw[p]]));
 try{Plan.prepare({actor,clientKey,snapshot:{...snapshot,originals}});}
 catch(e){if(e.code!=='SV_CLIENT_DELETE_REVIEW')throw e;blocks.add(e.reason.split(':')[0]);}
 return {readOnly:true,amountsVerified:issues.size===0,summary,docs,groups:groups.size,shared,ambiguous,blocks:[...blocks].sort()};
}
module.exports={preview,roots};
