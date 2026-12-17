(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./commercial-money.v1.js'):root.SVCommercialMoney);if(typeof module==='object'&&module.exports)module.exports=api;else root.SVSaleBudgetTransition=api;})(typeof window==='object'?window:globalThis,function(Money){
 'use strict';
 const copy=value=>JSON.parse(JSON.stringify(value));
 function amount(value,label){if(!Money.isAmount(value))throw Error('Importe inválido: '+label);return Number(value);}
 function equal(left,right,label){if(Money.cents(Money.decimal(left))!==Money.cents(Money.decimal(right)))throw Error('Importes inconsistentes: '+label);}
 function toBudget(record,{sourceFormat}={}){
  if(!['sale','budget'].includes(sourceFormat))throw Error('Indicá el formato de origen.');
  if(sourceFormat==='sale'&&record.ventaOrigenFbKey&&(record.transicionEconomica?.schema===1||Object.hasOwn(record,'descuentoAmt')))throw Error('El presupuesto ya tiene semántica propia. Confirmá el formato de presupuesto.');
  if(typeof record.conIva!=='boolean')throw Error('Falta confirmar si incluye IVA.');
  if(!record.items||typeof record.items!=='object')throw Error('Faltan los ítems.');
  const items=Object.values(record.items);if(!items.length)throw Error('Faltan los ítems.');
  const lines=items.map(item=>{const price=item.punit??item.precio,quantity=item.qty??item.cantidad??1;if(price===undefined||price===null||price===''||!Number.isFinite(Number(price))||Number(price)<0||!Number.isFinite(Number(quantity))||Number(quantity)<=0)throw Error('Precio o cantidad de ítem inválido.');const expected=Money.line(quantity,price,item.disc??0)/100;if(item.sub!==undefined)equal(amount(item.sub,'subtotal de ítem'),expected,'subtotal de ítem');return expected;});
  const subtotal=Money.sum(lines),net=sourceFormat==='sale'?amount(record.subtotal,'neto de venta'):Money.sum([amount(record.subtotal,'subtotal de presupuesto'),-amount(record.descuentoAmt,'descuento de presupuesto')]);
  if(sourceFormat==='budget')equal(subtotal,record.subtotal,'subtotal de presupuesto');
  const discount=Money.sum([subtotal,-net]);
  if(discount<0||discount>subtotal)throw Error('Descuento inválido.');
  if(sourceFormat==='sale'){
   const gross=Money.sum(items.map(item=>Money.product(item.qty??item.cantidad??1,item.punit??item.precio)));
   if(record.descuento!==undefined)equal(record.descuento,Money.sum([gross,-net]),'descuento total de venta');
  }
  const metadata=record.descuentoGeneral??record.descuentoPct??record.porcentajeDescuento??(sourceFormat==='budget'?record.descuento:undefined);
  const percent=metadata===undefined?(subtotal===0?0:discount/subtotal*100):Number(metadata);
  if(!Number.isFinite(percent)||percent<0||percent>100)throw Error('Porcentaje inválido.');
  equal(Money.percentage(subtotal,percent),discount,'descuento general');
  const iva=amount(record.iva,'IVA'),total=amount(record.total,'total');
  equal(iva,record.conIva?Money.percentage(net,21):0,'IVA');equal(total,Money.sum([net,iva]),'total');
  return {...copy(record),subtotal,descuento:percent,descuentoGeneral:percent,descuentoPct:percent,descuentoAmt:discount,iva,total,conIva:record.conIva,transicionEconomica:{schema:1,sourceFormat,subtotalItems:subtotal,neto:net,descuentoGeneralMonto:discount,descuentoGeneralPorcentaje:percent,porcentajeDerivado:metadata===undefined}};
 }
 function validateEconomicTransition(sale,budget){
  const expected=toBudget(sale,{sourceFormat:'sale'}),actual=toBudget(budget,{sourceFormat:'budget'});
  for(const field of ['subtotal','descuentoAmt','iva','total'])equal(actual[field],expected[field],field);
  if(actual.conIva!==expected.conIva||actual.descuentoGeneral!==expected.descuentoGeneral)throw Error('La conversión cambió IVA o porcentaje.');
  const stable=value=>Array.isArray(value)?value.map(stable):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,stable(value[key])])):value;
  if(!budget.transicionEconomica||JSON.stringify(stable(budget.transicionEconomica))!==JSON.stringify(stable(expected.transicionEconomica)))throw Error('Los metadatos económicos no coinciden con la venta original.');
  if(JSON.stringify(stable(actual.items))!==JSON.stringify(stable(expected.items)))throw Error('La conversión cambió ítems, identidad o costos originales.');
  return actual;
 }
 function reopenOriginal(sale,original,saleKey,uid,at,retornoId){
  const numbers=[sale.id,sale.numero].filter(Boolean).map(String);
  const budgetNumbers=[original?.id,original?.numero].filter(Boolean).map(String);
  const links=[original?.ventaFbKey,original?.ventaGeneradaFbKey].filter(Boolean);
  const visibleLinks=[original?.ventaId,original?.ventaGeneradaId].filter(Boolean).map(String);
  if(!original||original.estado!=='convertido'||!links.length||links.some(key=>key!==saleKey)
   ||visibleLinks.some(id=>!numbers.includes(id))||![sale.pptoOrigen,sale.presupuestoId].filter(Boolean).every(id=>budgetNumbers.includes(String(id)))
   ||original.conversionEnCurso||!Number.isSafeInteger(at)||at<=0)throw Error('El vínculo con el presupuesto original cambió o requiere revisión.');
  const reopened={...original,ventaOrigenFbKey:saleKey,ventaOrigenId:sale.id||sale.numero};
  const changes=Object.values(original.audit||{}),events=Object.values(sale.audit||{});
  const conversionId=sale.conversionId;
  const identified=Object.hasOwn(sale,'conversionId');
  const uuid=id=>typeof id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id);
  const matches=e=>e?.tipo==='conversion_presupuesto_venta'&&(identified?e.conversionId===conversionId:e.ts===sale.convertidaEn);
  const previous=changes.filter(matches),copies=events.filter(matches);
  const review=()=>{throw Error('Revisá la auditoría del presupuesto antes de volver desde la venta.');};
  const action='Cliente considerado visto y aceptado al convertir a venta';
  let contact;
  if(identified){
   if(!uuid(conversionId)||!uuid(retornoId)||conversionId===retornoId||previous.length!==1||copies.length!==1||
      changes.some(row=>row?.retornoId===retornoId||row?.conversionId===retornoId||row?.retornoId===conversionId)||
      !sale.convertidaPorUid||!previous[0].estadoPresupuestoAnterior||previous[0].ventaFbKey!==saleKey||copies[0].ventaFbKey!==saleKey)review();
   if(typeof sale.presupuestoFbKey!=='string'||!sale.presupuestoFbKey||
      (Object.hasOwn(original,'conversionId')&&original.conversionId!==conversionId)||
      saleKey!=='ppto_'+sale.presupuestoFbKey.replace(/[^A-Za-z0-9_-]/g,'_')||original.retornoId===retornoId||
      Object.hasOwn(original.audit,'retorno_'+retornoId)||previous[0].ventaId!==sale.id||previous[0].presupuestoId!==original.id||
      Object.hasOwn(previous[0],'retornoId')||changes.filter(row=>row?.tipo==='conversion_presupuesto_venta'&&row.ventaId===sale.id).length!==1||
      Object.keys(previous[0]).length!==Object.keys(copies[0]).length||
      Object.keys(previous[0]).some(k=>!Object.hasOwn(copies[0],k)||copies[0][k]!==previous[0][k]))review();
   const linked=changes.filter(row=>row?.conversionId===conversionId);
   contact=linked.find(row=>row.accion===action);
   if(linked.length!==2||!contact||Object.hasOwn(contact,'retornoId')||contact.ventaId!==previous[0].ventaId||contact.ventaFbKey!==saleKey||
      contact.presupuestoFbKey!==sale.presupuestoFbKey||
      (Object.hasOwn(contact,'actorUid')&&contact.actorUid!==previous[0].actorUid)||
      (Object.hasOwn(contact,'presupuestoId')&&contact.presupuestoId!==original.id)||
      events.filter(row=>row?.conversionId===conversionId).length!==1)review();
   reopened.retornoId=retornoId;
  }else if(Object.hasOwn(original,'conversionId')||changes.some(row=>row?.tipo==='conversion_presupuesto_venta'&&row.ventaId===sale.id&&Object.hasOwn(row,'conversionId'))||retornoId!==undefined||events.some(row=>row&&Object.hasOwn(row,'conversionId'))||
     previous.some(row=>Object.hasOwn(row,'conversionId')))review();
  const tracked=e=>e&&(Object.hasOwn(e,'estadoPresupuestoAnterior')||Object.hasOwn(e,'camposConversion'));
  if([...events,...changes].some(e=>e?.tipo==='conversion_presupuesto_venta'&&tracked(e))){
   if(previous.length!==1||copies.length!==1)review();
   const e=previous[0],other=copies[0];
   let history;
   if(!identified){
   // RTDB may return a map with numeric and named keys. Object enumeration
   // is not a timeline. Sort a new list, never the persisted audit.
   history=changes.filter(row=>row?.tipo==='conversion_presupuesto_venta');
   if([...history,...events.filter(row=>row?.tipo==='conversion_presupuesto_venta')].some(row=>
      !Number.isSafeInteger(row.ts)||row.ts<=0||row.ts>e.ts))review();
   history.sort((a,b)=>a.ts-b.ts);
   if(history.some((row,i)=>i&&row.ts===history[i-1].ts))review();
   }
   // A previous tracked cycle is not evidence for the current conversion.
   // Only a matching pair of genuine legacy events after a proved return
   // can select the legacy image. A partial current marker never qualifies.
   if(!tracked(e)&&!tracked(other)){
    const prior=history.at(-2);
    if(!prior||history.at(-1)!==e||!Number.isSafeInteger(e.ts)||e.ts<=0||Object.keys(e).length!==Object.keys(other).length||Object.keys(e).some(k=>!Object.hasOwn(other,k)||e[k]!==other[k])||
       !e.actorUid||e.actorUid!==sale.convertidaPorUid||
       !numbers.includes(String(e.ventaId))||!budgetNumbers.includes(String(e.presupuestoId))||
       !sale.presupuestoFbKey||e.presupuestoFbKey!==sale.presupuestoFbKey)review();
    for(const row of history){
     if(tracked(row)&&(!['aprobado_int','enviado','visto','aceptado'].includes(row.estadoPresupuestoAnterior)||
        typeof row.camposConversion!=='string'||!row.ventaId||
        ['vistoEn','vistoPor','aceptadoEn','aceptadoPor'].filter(k=>row.camposConversion.split(',').includes(k)).join(',')!==row.camposConversion))review();
    }
    if(prior.presupuestoFbKey!==e.presupuestoFbKey||prior.presupuestoId!==e.presupuestoId)review();
    const returns=changes.filter(row=>Number.isSafeInteger(row?.ts)&&row.ts>prior.ts&&
     typeof row.accion==='string'&&row.accion.startsWith('Reabierto desde venta '));
    if(returns.length!==1||returns[0].ts>=e.ts||returns[0].accion!=='Reabierto desde venta '+prior.ventaId)review();
    reopened.estado='enviado';
   }else{
    if(!e.actorUid||(sale.convertidaPorUid&&sale.convertidaPorUid!==e.actorUid)||
       !['aprobado_int','enviado','visto','aceptado'].includes(e.estadoPresupuestoAnterior)||
       !Number.isSafeInteger(e.ts)||!numbers.includes(String(e.ventaId))||!budgetNumbers.includes(String(e.presupuestoId))||
       !sale.presupuestoFbKey||e.presupuestoFbKey!==sale.presupuestoFbKey||
       ['actorUid','ventaId','presupuestoId','presupuestoFbKey','estadoPresupuestoAnterior','camposConversion'].some(k=>other[k]!==e[k])||
       typeof e.camposConversion!=='string')review();
    reopened.estado=e.estadoPresupuestoAnterior;
    const fields=['vistoEn','vistoPor','aceptadoEn','aceptadoPor'];
    const added=e.camposConversion?e.camposConversion.split(','):[];
    if(fields.filter(k=>added.includes(k)).join(',')!==e.camposConversion)review();
    if(added.length){
     const matchesContact=row=>row&&added.every(k=>original[k]&&original[k]===row[k.endsWith('En')?'fecha':'usuario']);
     if(identified){
      if(!matchesContact(contact))review();
     }else{
     const linked=changes.filter(row=>row?.accion===action&&(Object.hasOwn(row,'conversionTs')||Object.hasOwn(row,'ventaId')));
     const cycle=linked.filter(row=>row.conversionTs===e.ts||row.ventaId===e.ventaId);
     if(cycle.length){
      if(cycle.length!==1||cycle[0].conversionTs!==e.ts||cycle[0].ventaId!==e.ventaId||!matchesContact(cycle[0]))review();
     }else{
      if(linked.some(row=>matchesContact(row)&&!changes.some(h=>h?.tipo==='conversion_presupuesto_venta'&&h.ts===row.conversionTs&&h.ventaId===row.ventaId&&h.ts<e.ts)))review();
      const contacts=changes.filter(row=>row?.accion===action&&!linked.includes(row)&&matchesContact(row));
      const adjacent=Array.isArray(original.audit)&&original.audit[original.audit.indexOf(e)-1];
      if(adjacent&&!Object.hasOwn(adjacent,'accion')&&matchesContact(adjacent))contacts.push(adjacent);
      if(contacts.length!==1)review();
     }
     }
     for(const k of added)delete reopened[k];
    }
   }
  }else{
   // Historical conversions did not record the previous state.
   reopened.estado='enviado';
  }
  for(const key of ['ventaFbKey','ventaGeneradaFbKey','ventaId','ventaGeneradaId'])delete reopened[key];
  const prior=original.audit||[];
  const event={fecha:new Date(at).toISOString(),usuario:uid,accion:'Reabierto desde venta '+reopened.ventaOrigenId,ts:at};
  if(identified)Object.assign(event,{conversionId,retornoId,ventaFbKey:saleKey,presupuestoFbKey:sale.presupuestoFbKey});
  reopened.audit=Array.isArray(prior)?prior.concat(event):{...prior,['retorno_'+(retornoId||at)]:event};
  return reopened;
 }
 return Object.freeze({toBudget,validateEconomicTransition,reopenOriginal});
});
