'use strict';
// Offline shadow only. No network, writer, activation object or original data in the result.
const Prep=require('./client-account-preparation.cjs');
const {digest}=require('../../cotizador/labor-guard');
const Pages=require('../../cotizador/commercial-pages-model');
const Accounts=require('../../cotizador/client-account-projection');
const Membership=require('../../cotizador/payment-membership-index');
const roots=[Accounts.ROOT,Pages.ROOT,Membership.INDEX_ROOT];
const conflict=()=>{throw Error('Cambió el corte de preparación. Descartá la copia y volvé a preparar.');};
function fingerprint(cut){
 if(!cut||!Number.isSafeInteger(cut.revision)||cut.revision<1||!cut.previous||
   roots.some(k=>!cut.previous[k])||!Array.isArray(cut.generations))throw Error('Corte incompleto');
 return digest({revision:cut.revision,previous:cut.previous,generations:cut.generations,sources:Prep.fingerprints(cut.sources)});
}
async function rehearse(cut,{generation,commercialGeneration}){
 const before=fingerprint(cut),previous=cut.previous;
 const used=[...cut.generations,previous[Accounts.ROOT].coverage?.all?.generation,
  previous[Pages.ROOT].coverage?.generation,previous[Membership.INDEX_ROOT].coverage?.generation];
 if(used.some(g=>!Pages.key(g))||used.includes(generation)||used.includes(commercialGeneration)||generation===commercialGeneration)throw Error('Generación ausente o reutilizada');
 const sources=structuredClone(cut.sources);
 // Only the new empty in-memory destination is prepared. Never overlay the active roots.
 const plan=await Prep.prepare({accountDestination:null,sources,generation,commercialGeneration});
 const pages=plan.patch[Pages.ROOT],accounts=plan.patch[Accounts.ROOT];
 let rebuilt=0,historical=0;
 for(const [key,sale] of Object.entries(sources.sales)){
  const member=accounts.sources.sales[key],row=member.public;
  const rows=[pages.records.sales[key],pages.records.collection[key],row,
   accounts.members.all[member.accountId].sales[row.sort]];
  if(member.ownerUid)rows.push(accounts.members['u_'+member.ownerUid]?.[member.accountId]?.sales?.[row.sort]);
  if(sale.conversionId!==undefined){
   const budget=sources.budgets[sale.presupuestoFbKey];
   const events=record=>Object.values(record?.audit||{}).filter(e=>e?.tipo==='conversion_presupuesto_venta'&&e.conversionId===sale.conversionId);
   const a=events(sale),b=events(budget);
   if(a.length!==1||b.length!==1||[a[0],b[0]].some(e=>e.ventaFbKey!==key||e.ventaId!==sale.id||e.presupuestoFbKey!==sale.presupuestoFbKey)||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(sale.conversionId)||
      !budget||(Object.hasOwn(budget,"conversionId")&&budget.conversionId!==sale.conversionId)||budget.estado!=='convertido'||
      budget.ventaFbKey!==key||!sale.id||budget.ventaId!==sale.id||
      (budget.ventaGeneradaFbKey!==undefined&&budget.ventaGeneradaFbKey!==key)||
      (budget.ventaGeneradaId!==undefined&&budget.ventaGeneradaId!==sale.id))throw Error('Revisar vínculo de conversión');
   for(const payment of Object.values(sources.payments)){
    if(!payment.anulado&&String(payment.estado||'').toLowerCase()!=='anulado'&&Membership.belongsToSale(payment,{...sale,fbKey:key})&&
       (payment.ventaFbKey!==key||payment.ventaId!==sale.id||payment.presupuestoFbKey!==sale.presupuestoFbKey||payment.conversionId!==sale.conversionId))
      throw Error('Revisar ciclo del cobro');
   }
   rebuilt++;
  }else historical++;
  if(rows.some(r=>!r||r.key!==key||r.number!==String(sale.id||sale.numero||key)||
   r.presupuestoFbKey!==sale.presupuestoFbKey||r.conversionId!==sale.conversionId||
   ['totalCents','paidCents','balanceCents'].some(k=>r[k]!==row[k])))throw Error('Proyecciones divergentes');
 }
 if(fingerprint(cut)!==before)conflict();
 Prep.verify(plan,cut.sources);
 return {rebuilt,historical,counts:plan.counts,totals:plan.totals,patchDigest:plan.patchDigest,
  verify(current){if(fingerprint(current)!==before)conflict();return Prep.verify(plan,current.sources);}};
}
module.exports={rehearse};
