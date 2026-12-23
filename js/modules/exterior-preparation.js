(function(root){
  'use strict';
  const Money=typeof module==='object'&&module.exports?require('../core/commercial-money.v1.js'):root.SVCommercialMoney;
  const num=v=>Number.isFinite(Number(v))?Math.max(0,Number(v)):0;
  const valid=v=>v!==''&&v!==null&&v!==undefined&&Number.isFinite(Number(v))&&Number(v)>=0;
  const copy=v=>JSON.parse(JSON.stringify(v));
  function localSavingsCard(value,rate){
    const amount=value?.savingARS,known=typeof amount==='number'&&Number.isFinite(amount),negative=known&&amount<0;
    const money=v=>Number(v).toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2});
    return '<div class="ep-box ep-local-savings" style="margin-top:14px"><small>'+(negative?'Mayor costo frente a compra local':'Ahorro total frente a compra local')+'</small><strong style="display:block;font-size:24px;color:var(--'+(negative?'red':'green')+')">'+(known?'$ '+money(Math.abs(amount)):'Por completar')+'</strong>'+(known?(Number(rate)>0?'<small>USD '+money(Math.abs(amount)/Number(rate))+'</small>':'')+'<p>Costo local de referencia menos costo final del exterior, incluidos los gastos.</p>':'<p>Falta la referencia de costo local'+(Number(value?.missing)>0?' de '+Number(value.missing)+' productos':' o completar los costos del pedido')+'.</p>')+(Number(value?.currentReferences)>0?'<small>'+Number(value.currentReferences)+' referencias de costo actual</small>':'')+'</div>';
  }
  const travelKeys=['bus','busOutbound','busReturn','tolls','flight','border','cargo','packARS','night','nights','airport','airportOutbound','airportReturn','food','foodTotal','days','parking','other'];
  const remoteLabels=[['logisticsARS','Logística'],['transportARS','Traslado'],['courierARS','Pasero']];
  const expenseFields=[...remoteLabels.map(([key])=>key),...travelKeys,'tripTotalARS','remoteTotalARS','tripDetailsVersion','pack'];
  const tripLabels=[['busOutbound','Traslado MDP → Buenos Aires'],['busReturn','Traslado Buenos Aires → MDP'],['airportOutbound','Traslado aeropuerto → hotel'],['airportReturn','Traslado hotel → aeropuerto'],['tolls','Peajes de ruta (ida y vuelta)'],['flight','Aéreo (ida y vuelta)'],['border','Iguazú ↔ Paraguay (ida y vuelta)'],['parking','Cochera / estadía'],['cargo','Transporte de mercadería'],['packARS','Embalaje'],['other','Otros gastos']];
  function directionalTotal(p,legacy,outbound,back){
    const started=[outbound,back].some(k=>p[k]!==''&&p[k]!=null);
    return started?(valid(p[outbound])&&valid(p[back])?Number(p[outbound])+Number(p[back]):''):valid(p[legacy])?Number(p[legacy]):null;
  }
  function hotelTotal(p){return valid(p.night)&&valid(p.nights)?Math.round((Number(p.night)*Number(p.nights)+Number.EPSILON)*100)/100:'';}
  function foodTotal(p){return Object.hasOwn(p,'foodTotal')?valid(p.foodTotal)?Number(p.foodTotal):'':valid(p.food)&&valid(p.days)?Math.round((Number(p.food)*Number(p.days)+Number.EPSILON)*100)/100:'';}
  function hasExpenses(p){return !!p&&(p.expensesInitialized===true||[...expenseFields,'shippingInsuredUSD','remoteOther'].some(k=>Object.hasOwn(p,k)));}
  function remoteTotal(p){if(remoteLabels.some(([key])=>Object.hasOwn(p,key))){const values=remoteLabels.map(([key])=>p[key]);return values.some(v=>v!==''&&v!=null&&!valid(v))?'':values.every(v=>v===''||v==null)?'':Math.round(values.reduce((sum,v)=>sum+num(v),0)*100)/100;}return Object.hasOwn(p,'remoteTotalARS')?p.remoteTotalARS:valid(p.shippingInsuredUSD)&&num(p.usd)>0?Math.round((num(p.shippingInsuredUSD)*num(p.usd)+num(p.remoteOther))*100)/100:'';}
  function tripTotal(p){
    let total=0,filled=false;
    for(const [legacy,outbound,back]of [['bus','busOutbound','busReturn'],['airport','airportOutbound','airportReturn']]){
      const amount=directionalTotal(p,legacy,outbound,back);if(amount==='')return '';if(amount!==null){filled=true;total+=amount;}
    }
    for(const [key]of tripLabels){if(['busOutbound','busReturn','airportOutbound','airportReturn'].includes(key)||p[key]===''||p[key]==null)continue;filled=true;if(!valid(p[key]))return '';total+=Number(p[key]);}
    if(p.night!==''&&p.night!=null){const amount=hotelTotal(p);if(amount==='')return '';filled=true;total+=amount;}
    if(Object.hasOwn(p,'foodTotal')&&p.foodTotal!==''||p.food!==''&&p.food!=null){const amount=foodTotal(p);if(amount==='')return '';filled=true;total+=amount;}
    return filled?Math.round((total+Number.EPSILON)*100)/100:'';
  }
  function hasExpenseValues(p){return !!p&&[...remoteLabels.map(([key])=>key),...travelKeys,'tripTotalARS','remoteTotalARS','shippingInsuredUSD','remoteOther','pack'].some(key=>valid(p[key]));}
  function previousExpenses(current,lists){
    const time=Number(current?.ts)||Date.parse(current?.fecha)||Date.now();
    const candidates=(lists||[]).filter(l=>l&&l.fbKey!==current?.fbKey&&!['anulada','cancelada','eliminada'].includes(l.estado)&&Number(l.ts||Date.parse(l.fecha))<time&&hasExpenseValues(l.simuladorParaguay?.parameters));
    candidates.sort((a,b)=>Number(b.ts||Date.parse(b.fecha))-Number(a.ts||Date.parse(a.fecha))||String(b.fbKey).localeCompare(String(a.fbKey)));
    const last=candidates[0];if(!last)return null;
    const p=last.simuladorParaguay.parameters,out={};for(const key of expenseFields)if(Object.hasOwn(p,key))out[key]=copy(p[key]);
    if(out.packARS===undefined&&valid(p.pack)&&num(p.usd)>0)out.packARS=num(p.pack)*num(p.usd);delete out.pack;
    out.remoteTotalARS=remoteTotal(p);
    return {listId:last.fbKey,label:last.numero||last.ventaId||'',parameters:out};
  }
  function currentLocalReference(providers,at,uid){
    const selected=(providers||[]).filter(p=>p.exterior===false&&p.activo!==false&&Number.isFinite(p.costo)&&p.costo>0).sort((a,b)=>Number(b.disponible!==false)-Number(a.disponible!==false)||a.costo-b.costo)[0];
    return selected?{amount:selected.costo,currency:'ARS',basis:'current',capturedAt:at,capturedBy:uid||'',providerKey:selected.proveedorKey||'',provider:selected.nombre||'',priceDate:selected.actualizado||''}:null;
  }
  function productProviders(row,catalog){
    const product=(catalog||[]).find(p=>row.productKey?p.key===row.productKey:p.code===row.code);
    return (product?.providers||[]).filter((p,i,a)=>p.proveedorKey&&p.activo!==false&&a.findIndex(v=>v.proveedorKey===p.proveedorKey)===i);
  }
  function selectProvider(row,provider){
    delete row.offerKey;delete row.offerLink;delete row.offerCode;
    row.providerKey=provider?.proveedorKey||'';row.provider=provider?.nombre||'';
    if(!provider){row.agreed='';return;}
    row.method=provider.exterior?'exterior':'local';row.include=!!provider.exterior;
    const amount=provider.exterior?num(provider.usd):num(provider.costo);
    row.reference={amount,currency:provider.exterior?'USD':'ARS',provider:row.provider,providerKey:row.providerKey,date:provider.actualizado||'',converted:!!provider.exterior&&!!provider.usdConverted};
    row.agreed=amount>0?amount:'';
    row.manualPrice=false;
  }
  function selectExterior(rows,catalog){
    let count=0;
    rows.forEach(row=>{
      if(row.purchaseExcluded===true)return;
      const choices=productProviders(row,catalog).filter(p=>p.exterior&&p.disponible!==false);
      const selected=choices.find(p=>p.proveedorKey===row.providerKey)||choices[0];
      if(!selected)return;
      if(row.method!=='exterior'||row.providerKey!==selected.proveedorKey||!num(row.agreed))selectProvider(row,selected);
      row.method='exterior';row.include=true;count++;
    });return count;
  }
  // En un borrador guardado, cero es una decisión explícita. Sólo inferir si faltan ambas cantidades.
  function savedQuantity(row){return row.requestedQty??row.qty;}
  function initialize(ctx,defaults={}){
    const saved=copy(ctx.saved||{}), own=hasExpenses(saved.parameters), prior=!own?ctx.previousExpenses:null, p=Object.assign({usd:defaults.usd||'',usdt:defaults.usdt||'',payment:'USD',usdtPerUsd:1,shippingInsuredUSD:defaults.shippingUSD??'',shippingMode:'insured',fee:0,remoteOther:0,balance:0,valuation:'current',allocation:'value',retained:'',extraLogisticsUSD:0},prior?.parameters||{},ctx.initial||{},saved.parameters||{});
    if(!ctx.closed){p.expensesInitialized=true;if(!own&&!prior)p.remoteTotalARS='';if(prior)p.expensesCopiedFrom=prior.listId;}
    const chosen=saved.previewChoice||saved.chosen||'remote';
    if(saved.version<6&&!saved.parameters?.payment){p.payment=chosen==='remote'?'USDT':'USD';if(p.shippingMode==='uninsured')p.shippingInsuredUSD=p.shippingUninsuredUSD;}
    const rows=(ctx.rows||[]).map(source=>{
      const prior=(saved.rows||[]).find(r=>r.key===source.key), r=Object.assign({},source,prior||{});
      if(prior&&prior.requestedQty==null&&valid(savedQuantity(prior)))r.requestedQty=num(savedQuantity(prior));
      r.needed=num(source.needed??source.qty);r.existing=num(r.existing);r.qty=r.requestedQty==null?quantityRemaining(r.needed,r.existing):num(r.requestedQty);
      r.baselineUnit=r.needed?num(source.baselinePart)/r.needed:0;
      r.baselinePart=r.qty*r.baselineUnit;r.sourceQty=source.sourceQty??source.qty;
      r.method=r.method||(r.qty===0&&r.existing?'stock':r.include?'exterior':'local');
      r.reference=r.reference||source.reference||{amount:r.originalUsd??source.usd,currency:source.include?'USD':'ARS',provider:source.provider,providerKey:source.providerKey,date:source.referenceDate||''};
      if(!source.include&&!r.reference.amount)r.reference.amount=source.localUnitARS||r.baselineUnit;
      r.agreed=r.agreed??(prior?(r.include?r.usd:r.localUnitARS??r.baselineUnit):'');
      if(ctx.catalog&&!r.offerKey){
        const linked=productProviders(r,ctx.catalog);
        const pv=linked.find(p=>p.proveedorKey===r.providerKey)||linked.find(p=>p.proveedorKey===source.providerKey)||linked[0];
        if(pv&&r.method!=='stock'){
          const agreed=r.agreed,priorCurrency=prior?.reference?.currency||(prior?.method==='exterior'||prior?.include===true?'USD':'ARS');
          const manual=prior&&prior.providerKey===pv.proveedorKey&&priorCurrency===(pv.exterior?'USD':'ARS')&&num(agreed)>0&&(prior.manualPrice===true||num(agreed)!==num(prior.reference?.amount));
          // Older plans kept an exterior alternative on rows still purchased locally.
          // Preserve that choice and never relabel its peso amount as dollars.
          if(prior&&saved.version<6&&prior.include===false&&r.method==='local'&&pv.exterior){
            r.reference={amount:num(r.localUnitARS??r.baselineUnit),currency:'ARS',provider:r.provider,providerKey:r.providerKey};
            r.agreed=agreed;r.include=false;
          }else{const reference=prior?.providerKey===pv.proveedorKey&&prior.reference?.currency===(pv.exterior?'USD':'ARS')?copy(prior.reference):null;selectProvider(r,pv);if(reference){r.reference=reference;if(valid(agreed))r.agreed=agreed;}if(manual){r.agreed=agreed;r.manualPrice=true;}}
        }else if(!pv&&r.method!=='stock'){r.providerKey='';r.provider='';r.agreed='';}
      }
      if(valid(r.agreed))r.agreed=num(r.agreed);
      r.providerOverride=true;
      return r;
    });
    const extras=(saved.extras||[]).map(r=>Object.assign(r,{method:r.method||'exterior',include:r.method!=='local',destination:'stock',agreed:r.agreed??r.usd,reference:r.reference||{amount:r.originalUsd??r.usd,currency:'USD',provider:r.provider,providerKey:r.providerKey}}));
    return {saved,parameters:p,rows,extras,chosen};
  }
  function calculateDraft(draft){
    const p=draft.parameters,rows=copy(draft.rows),extras=copy(draft.extras),pending=[];
    const chosen=draft.chosen;
    rows.concat(extras).forEach(r=>delete r.expenseExcluded);
    if(!['remote','onsite'].includes(chosen))pending.push('Elegir modalidad de entrega');
    ['usd','usdt','usdtPerUsd','shippingInsuredUSD','remoteOther','tripTotalARS','fee','extraLogisticsUSD'].forEach(k=>{if(p[k]!==undefined&&p[k]!==''&&!valid(p[k]))pending.push('Importe inválido: '+k);});
    rows.forEach(r=>{if(r.purchaseExcluded===true){r.include=false;r.qty=0;r.existing=0;r.baselinePart=0;return;}if(!['exterior','local','stock'].includes(r.method))pending.push('Elegir destino: '+r.description);if(!valid(r.existing))pending.push('Revisar stock: '+r.description);r.include=r.method==='exterior';r.existing=r.method==='stock'?num(r.needed):num(r.existing);r.qty=r.method==='stock'?0:r.requestedQty==null?quantityRemaining(r.needed,r.existing):num(r.requestedQty);if(!valid(r.requestedQty??r.qty))pending.push('Revisar cantidad: '+r.description);r.baselinePart=salePurchaseQuantity(r,r.qty)*num(r.baselineUnit);r.providerOverride=true;});
    extras.forEach(r=>{r.include=r.method!=='local';if(!r.include)r.usd=0;});
    const active=rows.filter(r=>r.include&&r.qty>0),buy=rows.filter(r=>r.qty>0).concat(extras),foreign=active.concat(extras.filter(r=>r.include)),hasForeign=foreign.length>0;
    buy.forEach(r=>{
      const ext=r.include;
      if(!r.providerKey)pending.push('Elegir proveedor: '+r.description);
      if(!valid(r.agreed)||num(r.agreed)<=0)pending.push('Confirmar precio acordado: '+r.description);
      if(!valid(r.agreed)&&r.agreed!=='')pending.push('Precio inválido: '+r.description);
      const price=valid(r.agreed)&&num(r.agreed)>0?num(r.agreed):r.reference?.currency===(ext?'USD':'ARS')?num(r.reference.amount):0;
      if(ext)r.usd=price;else r.localUnitARS=price;
      if(!valid(r.qty)||num(r.qty)<=0)pending.push('Revisar cantidad: '+r.description);
    });
    rows.forEach(r=>{if(!valid(r.existing)||r.existing>num(r.needed))pending.push('Revisar stock: '+r.description);});
    const hasStock=rows.some(r=>r.existing>0);
    if(!buy.length&&!hasStock)pending.push('Agregar productos al pedido');
    if(hasForeign&&!(num(p.usd)>0))pending.push('Cotización del dólar');
    const tokens=hasForeign&&p.payment==='USDT';
    if(tokens&&(!(num(p.usdt)>0)||!(num(p.usdtPerUsd)>0)))pending.push('Cotización y relación de pago USDT');
    const tokenTotal=foreign.reduce((sum,r)=>sum+num(r.qty)*num(r.usd),0)*num(p.usdtPerUsd)+num(p.fee);
    const used=tokens?Math.min(tokenTotal,num(p.balance)):0;
    if(tokens&&p.valuation==='historic'&&used>0&&!(num(p.historic)>0))pending.push('Costo histórico del saldo USDT');
    const tokenCost=tokens?(tokenTotal-used)*num(p.usdt)+used*(p.valuation==='historic'?num(p.historic):num(p.usdt)):0;
    const effectiveUSDT=tokenTotal?tokenCost/tokenTotal:num(p.usdt);
    const unitRate=tokens?effectiveUSDT*num(p.usdtPerUsd):num(p.usd);
    let logistics=0;
    if(hasForeign){
      if(chosen==='remote'&&(Object.hasOwn(p,'remoteTotalARS')||remoteLabels.some(([key])=>Object.hasOwn(p,key)))){if(!valid(remoteTotal(p)))pending.push('Completar gastos del pedido (0 si no corresponde)');logistics=num(remoteTotal(p));}
      else if(chosen==='remote'){
        if(!valid(p.shippingInsuredUSD))pending.push('Costo de envío (0 si no corresponde)');
        logistics=num(p.shippingInsuredUSD)*num(p.usd)+num(p.remoteOther);
      }else{
        if(!valid(p.tripTotalARS))pending.push('Costo total del viaje (0 si no corresponde)');
        logistics=num(p.tripTotalARS);
      }
      if(tokens){if(!valid(p.fee))pending.push('Comisión de pago USDT');logistics+=num(p.fee)*effectiveUSDT;}
    }
    const goods=active.reduce((s,r)=>s+r.qty*num(r.usd),0),allGoods=foreign.reduce((s,r)=>s+num(r.qty)*num(r.usd),0);
    const weights=foreign.map(r=>num(r.qty)*num(r.usd)),sum=weights.reduce((a,b)=>a+b,0);
    if(logistics>0&&!sum)pending.push('Elegir productos que participen en los gastos');
    const costs=sum?Money.allocate(logistics,weights):weights.map(()=>0);
    rows.forEach(r=>{const i=foreign.indexOf(r);r.unitCostARS=r.include?num(r.usd)*unitRate+(num(r.qty)?num(costs[i])/num(r.qty):0):num(r.localUnitARS);});
    const alloc=active.map((r,i)=>num(r.qty)*num(r.usd)*(unitRate-num(p.usd))+costs[i]);
    extras.forEach(r=>{const i=foreign.indexOf(r);r.unitCostARS=r.include?num(r.usd)*unitRate+(num(r.qty)?num(costs[i])/num(r.qty):0):num(r.localUnitARS);});
    const extraTotal=extras.reduce((s,r)=>s+num(r.qty)*num(r.unitCostARS),0)+num(p.extraLogisticsUSD)*num(p.usd);
    const total=goods*unitRate+costs.slice(0,active.length).reduce((a,b)=>a+b,0);
    const localCostAdjustment=rows.filter(r=>!r.include&&r.qty>0).reduce((s,r)=>s+salePurchaseQuantity(r,r.qty)*(num(r.localUnitARS)-num(r.baselineUnit)),0);
    const retained=Math.max(0,num(p.baseline)-active.reduce((s,r)=>s+r.baselinePart,0))+localCostAdjustment;
    const saleTotal=Money.sum(active.map(r=>Money.product(salePurchaseQuantity(r,r.qty),num(r.unitCostARS))));
    const revenue=num(p.revenue),profit=revenue-retained-saleTotal;
    const result={goods,remote:total,onsite:total,remoteAllocation:alloc,onsiteAllocation:alloc,localCostAdjustment,travel:chosen==='onsite'?logistics:0,remoteExtra:total-goods*num(p.usd),onsiteExtra:total-goods*num(p.usd),extraTotal,orderTotal:total+rows.filter(r=>!r.include).reduce((s,r)=>s+r.qty*num(r.localUnitARS),0)+extraTotal,retained,profit,margin:revenue?profit/revenue*100:null,allGoods,logistics,usedUSDT:used,freshUSDT:tokens?tokenTotal-used:0};
    result.purchaseBreakdown=buy.map(r=>{const exterior=!!r.include,index=foreign.indexOf(r),quantity=num(r.qty),rate=exterior?unitRate:1,initial=r.reference?.currency===(exterior?'USD':'ARS')&&valid(r.reference?.amount)?Number(r.reference.amount):null,agreed=num(r.agreed),expenses=exterior?num(costs[index]):0,base=quantity*(exterior?num(r.usd)*rate:num(r.localUnitARS));return {productKey:r.productKey,code:r.code,description:r.description,quantity,currency:exterior?'USD':'ARS',initial,agreed,expenses,unitCost:quantity?(base+expenses)/quantity:0,total:base+expenses};});
    return {version:6,rows,extras,parameters:Object.assign({},p,{retained:'',goodsRate:unitRate}),chosen,previewChoice:chosen,choiceMode:'manual',result,complete:pending.length===0,pending,hasForeign};
  }
  function applySaleCosts(sale,rows,rate,costOfItem,income){
    const next=copy(sale),items=next.items||[];
    rows.forEach(r=>{
      if(r.destination==='stock'||r.purchaseExcluded===true)return;
      const index=Number(String(r.sourceLine??String(r.key||'').split('|')[1]??'').split(':').pop());
      const item=items[index],code=String(item?.cod||item?.codigo||'');
      if(!item||!r.code||code!==String(r.code))throw new Error('Cambió el detalle de la venta. Volvé a abrir la preparación.');
      const qty=num(item.qty??item.cantidad??item.cant);
      if(!qty||qty!==num(r.needed))throw new Error('Cambió la cantidad de la venta. Volvé a abrir la preparación.');
      if(num(item.cantidadCompraReal)>0)throw new Error('El producto ya tiene una recepción registrada. Revisá la compra antes de cambiar su costo.');
      const purchased=purchaseQuantity(r);
      if(!valid(r.requestedQty??purchased)||!valid(r.existing??0)||num(r.existing)>qty)throw new Error('Revisá la cantidad y el stock: '+r.code);
      if(purchased>0&&(!r.providerKey||!(num(r.agreed)>0)))throw new Error('Faltan proveedor o precio acordado: '+r.code);
      if(purchased>0&&r.method==='exterior'&&!(num(rate)>0))throw new Error('Falta la cotización del dólar para actualizar la venta.');
      const original=num(item.costoUnitarioAntesPreparacion??item.costoCompraAnterior??item.costoUnitarioPresupuestado??(costOfItem(item)/qty));
      const allocated=salePurchaseQuantity({...r,needed:qty},purchased),existing=qty-allocated;
      const unit=r.unitCostARS!=null&&r.unitCostARS!==''?num(r.unitCostARS):r.method==='exterior'?num(r.agreed)*num(rate):num(r.agreed);
      if(purchased>0&&!(unit>0))throw new Error('Falta el costo final acordado: '+r.code);
      item.costoUnitarioAntesPreparacion=original;
      item.preparacionCompra={cantidadStock:existing,costoStockUnitario:original,cantidadComprar:allocated,costoCompraUnitario:unit};
      item.costoTotalCompra=Money.sum([Money.product(existing,original),Money.product(qty-existing,unit)]);
      item.costoUnitarioCompra=item.costoTotalCompra/qty;
      delete item.costoUnitarioUSD;
      item.proveedorCompra=r.method==='stock'?'Stock disponible':r.provider;
      item.proveedorCompraKey=r.method==='stock'?'':r.providerKey;
      item.origenCompra=r.method==='exterior'?'Exterior':r.method==='stock'?'Stock':'Local';
      if(r.method==='exterior')item.compraExteriorAplicada={origen:'preparacion',proveedor:r.provider,proveedorKey:r.providerKey,cantidad:purchased,cantidadStock:num(r.existing),cantidadPendiente:Math.max(0,qty-purchased-num(r.existing)),precioUnitarioUSD:num(r.agreed),cotizacion:num(rate)};
      else delete item.compraExteriorAplicada;
      item.precioAcordadoCompra=r.method==='stock'?original:num(r.agreed);
      item.monedaCompra=r.method==='exterior'?'USD':'ARS';
      item.cotizacionCompra=r.method==='exterior'?num(rate):1;
    });
    next.costoTotal=items.reduce((sum,item)=>sum+num(costOfItem(item)),0);
    const revenue=num(income(next));next.margenPct=revenue?(revenue-next.costoTotal)/revenue*100:0;
    return next;
  }
  function priceDifference(row){
    const currency=row.method==='exterior'?'USD':'ARS';
    const qty=purchaseQuantity(row),ref=row.reference;
    if(row.method==='stock'||!qty)return null;
    if(!ref||ref.currency!==currency||!row.providerKey||ref.providerKey!==row.providerKey||!valid(ref.amount)||num(ref.amount)<=0||!valid(row.agreed)||num(row.agreed)<=0)return null;
    const original=num(ref.amount),agreed=num(row.agreed);
    return {currency,original,agreed,quantity:qty,difference:Math.round((original-agreed)*qty*100)/100};
  }
  function priceDifferenceTotals(draft){
    const result={USD:0,ARS:0,missing:0};
    [...draft.rows,...draft.extras].forEach(row=>{if(row.method==='stock'||!purchaseQuantity(row))return;const delta=priceDifference(row);if(!delta){result.missing++;return;}result[delta.currency]=Math.round((result[delta.currency]+delta.difference)*100)/100;});
    return result;
  }
  function agreedSummary(draft){
    const p=draft.parameters;let total=0,delta=0,missing=false,foreignUSD=0,localARS=0;
    [...draft.rows,...draft.extras].forEach(r=>{
      if(r.purchaseExcluded===true)return;
      const extra=r.destination==='stock',qty=extra?num(r.qty):r.method==='stock'?0:r.requestedQty==null?quantityRemaining(r.needed,r.existing):num(r.requestedQty);
      const ext=r.method==='exterior';

      if(!qty)return;
      if(!num(r.agreed)||(ext&&!num(p.usd))){missing=true;return;}
      const unit=num(r.agreed)*(ext?num(p.usd):1);total+=qty*unit;if(ext)foreignUSD+=qty*num(r.agreed);else localARS+=qty*unit;
      if(!extra)delta+=salePurchaseQuantity(r,qty)*(num(r.baselineUnit)-unit);
    });
    const before=num(p.revenue)-num(p.baseline);
    return {ars:total,usd:num(p.usd)?total/num(p.usd):null,usdt:num(p.usdt)?total/num(p.usdt):null,before,after:before+delta,missing,foreignUSD,localARS};
  }
  function purchaseGroups(rows){
    return [['exterior','Compra exterior'],['local','Compra local'],['stock','Stock disponible']].map(([method,title])=>({method,title,items:rows.map((row,index)=>({row,index})).filter(({row})=>row.method===method)})).filter(group=>group.items.length);
  }
  function separatedTotals(draft){
    const rate=num(draft.parameters.usd),token=num(draft.parameters.usdt),out={exterior:{usd:0,missing:false},local:{ars:0,missing:false}};
    [...draft.rows,...draft.extras].forEach(row=>{const qty=purchaseQuantity(row);if(!qty)return;const group=out[row.method==='exterior'?'exterior':'local'];if(!num(row.agreed)){group.missing=true;return;}group[row.method==='exterior'?'usd':'ars']+=qty*num(row.agreed);});
    out.exterior.ars=rate?out.exterior.usd*rate:null;out.exterior.usdt=token&&out.exterior.ars!==null?out.exterior.ars/token:null;
    out.local.usd=rate?out.local.ars/rate:null;out.local.usdt=token?out.local.ars/token:null;return out;
  }
  function productSavingUSD(row,rate,quantity,catalog=[]){
    if(row.method!=='exterior'||!valid(row.agreed)||!(Number(row.agreed)>0)||!(Number(rate)>0))return null;
    const reference=row.localReference||currentLocalReference(productProviders(row,catalog),Date.now(),'');
    if(!reference||reference.currency!=='ARS'||!valid(reference.amount)||!(Number(reference.amount)>0))return null;
    const total=(Number(reference.amount)/Number(rate)-Number(row.agreed))*Number(quantity);
    return Number.isFinite(total)?total:null;
  }
  function equivalentAmount(value,currency,rate){
    if(!valid(value)||!num(rate))return null;
    return {currency:currency==='USD'?'ARS':'USD',amount:currency==='USD'?num(value)*num(rate):num(value)/num(rate)};
  }
  function providerLink(row,catalog,masters){
    if(!row.providerKey||row.method==='stock')return null;
    const captured=row.offerKey&&row.reference?.providerKey===row.providerKey;
    const product=(catalog||[]).find(p=>(row.productKey&&p.key===row.productKey)||(row.code&&p.code===row.code));
    const linked=(product?.providers||[]).find(p=>p.proveedorKey===row.providerKey);
    const master=(masters||[]).find(p=>p.proveedorKey===row.providerKey);
    const links=captured?[[row.offerLink,'Web del producto']]:[[linked?.url,'Web del producto'],[master?.web,'Web del proveedor']];
    for(const [value,label] of links){
      try{const url=new URL(value);if(/^https?:$/.test(url.protocol)&&!url.username&&!url.password)return {url:url.href,label};}catch(_){}
    }
    return null;
  }
  const quantityRemaining=(needed,existing)=>Math.max(0,Money.quantitySum([num(needed),-num(existing)]));
  function salePurchaseQuantity(row,quantity){return Math.min(num(quantity),quantityRemaining(row.needed,row.existing));}
  function purchaseQuantity(r){return r.purchaseExcluded===true||r.method==='stock'?0:r.destination==='stock'?num(r.qty):r.requestedQty==null?quantityRemaining(r.needed,r.existing):num(r.requestedQty);}
  function providerProductCode(row,catalog){
    if(row.offerKey&&row.reference?.providerKey===row.providerKey)return row.offerCode||'';
    const linked=productProviders(row,catalog).find(p=>p.proveedorKey===row.providerKey),saved=String(linked?.codigoProveedor||linked?.codigoProductoProveedor||linked?.skuProveedor||linked?.codigo||linked?.sku||'').trim();if(saved)return saved;
    try{const url=new URL(linked?.url),host=url.hostname.toLowerCase().replace(/^www\./,'');if(url.protocol!=='https:'||url.username||url.password)return '';if(host==='flytec.com.py')return url.pathname.match(/^\/produto\/[^/]+\/(\d+)\/?$/)?.[1]||'';if(host==='biosegur.com.ar')return url.pathname.match(/--det--([A-Z]\d+)\/?$/i)?.[1].toUpperCase()||'';}catch{}return '';
  }
  function combinedProducts(rows){
    const groups=new Map();rows.forEach((row,index)=>{if(row.purchaseExcluded===true)return;const product=row.productKey||row.code,key=JSON.stringify([product||'unique:'+index,row.method,row.providerKey,String(row.agreed??''),row.reference?.amount??null,row.reference?.currency??null,row.reference?.providerKey??null]);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(index);});return [...groups.values()];
  }
  function pdfRows(draft){return [...draft.rows,...draft.extras].filter(r=>purchaseQuantity(r)>0).map(r=>({...r,usd:r.agreed,currency:r.method==='exterior'?'USD':'ARS'}));}
  function revisePDF(draft,changes){
    const next=copy(draft),rows=[...next.rows,...next.extras],seen=new Set();
    if(!changes.length)throw Error('Marcá al menos un precio revisado.');
    changes.forEach(c=>{const matches=rows.filter(r=>r.key===c.key),r=matches.length===1?matches[0]:null,currency=r?.method==='exterior'?'USD':'ARS';
      if(!r||r.method==='stock'||!purchaseQuantity(r)||seen.has(c.key)||String(r.agreed)!==String(c.before)||c.currency!==currency)throw Error('La preparación cambió. Volvé a analizar el comprobante.');
      if(typeof c.after!=='number'||!Number.isFinite(c.after)||c.after<=0)throw Error('Precio revisado inválido');seen.add(c.key);r.agreed=c.after;r.manualPrice=true;
    });return next;
  }
  function orderForExport(draft,title='Pedido de compra',catalog=[]) {
    const rows=[...(draft.rows||[]),...(draft.extras||[])].filter(r=>r.method!=='stock'&&r.purchaseExcluded!==true).map(r=>{
      const quantity=r.destination==='stock'?r.qty:r.requestedQty??Math.max(0,Number(r.needed)-Number(r.existing));
      if(!valid(quantity))throw Error('Revisá la cantidad de '+(r.code||r.description)+'.');
      const products=(catalog||[]).filter(p=>r.productKey?p.key===r.productKey:p.code===r.code);
      const candidates=products.length===1?(products[0].providers||[]).filter(p=>p.activo!==false&&p.proveedorKey===r.providerKey):[];
      const linked=candidates.length===1?candidates[0]:null;
      const captured=r.offerKey&&r.reference?.providerKey===r.providerKey;
      const productUrl=captured?providerLink(r,[],[])?.url:linked?.url;
      return {code:r.code||'',...(captured?{providerCode:providerProductCode(r,catalog)}:{}),name:r.description||'',productUrl:productUrl||'',extra:r.destination==='stock',quantity:Number(quantity),providerId:r.providerKey||'',provider:r.provider||'',currency:r.method==='exterior'?'USD':'ARS',unitPrice:valid(r.agreed)&&Number(r.agreed)>0?Number(r.agreed):null,priceKind:'agreed'};
    }).filter(r=>r.quantity>0);
    const consolidated=new Map();for(const row of rows){const key=JSON.stringify([row.code||row.name,row.providerId,row.provider,row.currency,row.unitPrice,row.productUrl,row.providerCode||'',row.extra]);if(consolidated.has(key))consolidated.get(key).quantity=Money.sum([consolidated.get(key).quantity,row.quantity]);else consolidated.set(key,{...row});}
    return {title,usdDecimals:2,rows:[...consolidated.values()]};
  }
  function canonicalClosePreview(snapshot,model=root.SVPurchaseExteriorCloseMoney){
    if(typeof model?.quote!=='function')throw Error('Falta el cálculo exacto del cierre. Conservá el borrador y volvé a abrirlo.');
    const quote=model.quote(snapshot),next=copy(snapshot),sum=rows=>rows.reduce((n,row)=>{if(!Number.isSafeInteger(row.landedCents)||row.landedCents<0||!Number.isSafeInteger(n+row.landedCents))throw Error('El total de cierre no es válido.');return n+row.landedCents;},0);
    const total=sum(quote.rows),saleTotal=sum(quote.rows.filter(row=>row.source==='sale')),extraTotal=sum(quote.rows.filter(row=>row.source==='stock'));
    const before=next.result.orderTotal-next.result.extraTotal,delta=saleTotal/100-before;
    next.result.orderTotal=total/100;next.result.extraTotal=extraTotal/100;
    next.result.logistics=(quote.general.totalCents+quote.extras.totalCents)/100;
    for(const name of ['remote','onsite'])if(Number.isFinite(next.result[name]))next.result[name]+=delta;
    next.result.profit-=delta;next.result.margin=num(next.parameters.revenue)?next.result.profit/num(next.parameters.revenue)*100:null;
    next.result.purchaseBreakdown=quote.rows.map(line=>{
      const row=(line.source==='sale'?snapshot.rows:snapshot.extras)[line.index],quantity=num(row.qty),currency=row.method==='exterior'?'USD':'ARS';
      return {productKey:row.productKey,code:row.code,description:row.description,quantity,currency,initial:row.reference?.currency===currency&&valid(row.reference.amount)?Number(row.reference.amount):null,agreed:Number(row.agreed),expenses:(line.logisticsCents+line.extraLogisticsCents)/100,unitCost:quantity?line.landedCents/100/quantity:0,total:line.landedCents/100};
    });
    return next;
  }
  const api={savedQuantity,productSavingUSD,canonicalClosePreview,currentLocalReference,previousExpenses,remoteTotal,tripTotal,hotelTotal,foodTotal,directionalTotal,hasExpenses,priceDifference,priceDifferenceTotals,orderForExport,pdfRows,revisePDF,purchaseGroups,separatedTotals,combinedProducts,providerProductCode,equivalentAmount,initialize,calculateDraft,providerLink,agreedSummary,applySaleCosts,productProviders,selectProvider,selectExterior};
  if(typeof module!=='undefined')module.exports=api;
  if(!root.document)return;
  root.SVExteriorPreparation=api;
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money=v=>(Number(v)||0).toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2});
  let activePreparation=null;
  api.open=async function(ctx){
    if(!root.permisoModulo?.('balancecompra'))return;
    activePreparation?.close();
    const quote=ctx.closed?{}:root.obtenerDolarReferenciaProducto?.()||{};const defaults={usd:quote.valor,usdt:ctx.closed?'':ctx.rates?.().usdt||''};
    const d=initialize(ctx,defaults);const readOnly=ctx.readOnly===true;const frozen=!!ctx.closed||readOnly;
    if(ctx.closed&&ctx.saved){d.rows=copy(ctx.saved.rows||[]);d.extras=copy(ctx.saved.extras||[]);d.parameters=copy(ctx.saved.parameters||{});}
    if(!frozen&&(!ctx.saved?.parameters||d.parameters.usdMode!=='manual'))d.parameters.usd=num(quote.valor)||d.parameters.usd;
    if(d.parameters.packARS===undefined&&d.parameters.pack!==undefined)d.parameters.packARS=num(d.parameters.pack)*num(d.parameters.usd);
    if(!frozen&&!Object.hasOwn(d.parameters,'foodTotal')&&valid(d.parameters.food)){d.parameters.foodTotal=foodTotal(d.parameters);delete d.parameters.food;}
    if(!frozen&&d.parameters.tripTotalARS===undefined)d.parameters.tripTotalARS=tripTotal(d.parameters);
    const stockOnly=ctx.stockOnly===true;
    let tab='products',renderedTab='',dirty=false,busy=false,status=ctx.gatherReview||'',extraPicker=null,searchExpanded=false,extraSequence=0,layout='list';
    const observesProjection=readOnly||!frozen||typeof ctx.closeExteriorPurchase==='function'||typeof ctx.resolvePending==='function';
    let projectionPending=observesProjection&&(!!ctx.projectionOperationId||ctx.projectionCheckRequired===true),projectionError=false,projectionStop=null,closed=false,purchaseClosed=false,reopenRequired=false;
    const ownRecovery=()=>!readOnly&&!reopenRequired&&typeof ctx.resolvePending==='function'&&ctx.recoveryState?.()?.pending===true;
    const recoveryUnavailable=()=>ctx.direct===true&&ctx.recoveryState?.()?.unavailable===true;
    const blocked=()=>reopenRequired||projectionPending||projectionError||ownRecovery()||recoveryUnavailable();
    let gatherPending=!!ctx.gatherReview;
    const mayClosePurchase=()=>!gatherPending&&!readOnly&&!frozen&&!purchaseClosed&&typeof ctx.closeExteriorPurchase==='function';
    function editState(){
      const row=r=>[r.productKey,r.providerKey,r.method,num(r.agreed),r.method==='stock'?0:num(r.requestedQty??r.qty),num(r.existing),r.purchaseExcluded===true];
      const parameters=Object.keys(d.parameters).sort().map(k=>[k,valid(d.parameters[k])?Number(d.parameters[k]):d.parameters[k]]);
      return JSON.stringify([d.rows.map(row),d.extras.map(row),parameters,d.chosen]);
    }
    let cleanState=editState(),pdfUI=null;
    function reviewedPreview(){
      const review=calculateDraft(d);
      if(ctx.direct===true&&!frozen&&review.complete){try{return canonicalClosePreview(review);}catch(error){review.complete=false;review.pending.push(error.message);}}
      return review;
    }
    const disabledControls=new Map();let disabledFocus=null;
    function refreshSaveState(){
      // Release only this dialog's temporary lock before recomputing actions.
      for(const [control,wasDisabled] of disabledControls)if(control.isConnected)control.disabled=wasDisabled;
      disabledControls.clear();
      dirty=gatherPending||editState()!==cleanState;
      const review=reviewedPreview(),used={};d.rows.forEach(r=>{const key=r.productKey||r.code;used[key]=num(used[key])+(r.method==='stock'?num(r.needed):num(r.existing));});const canReview=review.complete&&!d.rows.some(r=>num(used[r.productKey||r.code])>num(ctx.available?.(r)));
      frame.querySelectorAll('[data-next],[data-tab="summary"]').forEach(b=>{b.disabled=busy||(!frozen&&!canReview);b.title=canReview?'Ver resumen del pedido':review.pending[0]||'Revisar stock disponible';});
      const button=frame.querySelector('[data-save]');
            const apply=frame.querySelector('[data-apply-exterior]');
      const recovery=ownRecovery(),projectionBlocked=blocked();
      if(apply){apply.disabled=gatherPending||projectionBlocked||busy||frozen||![...d.rows,...d.extras].some(r=>r.method==='exterior'&&num(r.requestedQty??r.qty)>0);apply.textContent=busy?'Aplicando…':'Aplicar compra exterior';}
      if(button){button.disabled=projectionBlocked||busy||frozen||!dirty;button.textContent=busy?'Guardando borrador…':'Guardar preparación';button.classList.toggle('ep-save-ready',dirty&&!busy&&!projectionBlocked);button.setAttribute('aria-busy',String(busy));}
      const confirm=frame.querySelector('[data-confirm]');if(confirm)confirm.disabled=projectionBlocked||busy||frozen||!canReview||!mayClosePurchase();
      const closePurchase=frame.querySelector('[data-reconcile]');if(closePurchase)closePurchase.disabled=projectionBlocked||busy||!mayClosePurchase();
      const verify=frame.querySelector('[data-purchase-recovery]');if(verify){verify.hidden=!recovery;verify.disabled=busy||!recovery;}
      const notice=frame.querySelector('.ep-foot > [role=status]');
      if(notice)notice.textContent=!busy&&recovery?'Hay un guardado sin confirmar. Verificá su resultado para continuar.':
        (busy||reopenRequired)&&status?status:projectionError?'No se pudo comprobar la actualización de vínculos. Volvé a abrir la compra.':
        recoveryUnavailable()?'Falta la verificación del guardado. Recargá antes de continuar.':projectionPending?'Actualizando vínculos de la compra…':status||(gatherPending?ctx.gatherReview:'')||(readOnly?'Solo lectura':frozen?(ctx.closedLabel||'Valores históricos conservados'):'');
      frame.querySelectorAll('button,input,select').forEach(control=>{
        if(busy||projectionBlocked&&!control.hasAttribute('data-close')&&!control.hasAttribute('data-purchase-recovery')){
          if(document.activeElement===control&&!control.disabled)disabledFocus=control;
          disabledControls.set(control,control.disabled);control.disabled=true;
        }
      });
      if(!busy&&!projectionBlocked){
        if(disabledFocus?.isConnected&&!disabledFocus.disabled&&(document.activeElement===document.body||document.activeElement===disabledFocus))disabledFocus.focus({preventScroll:true});
        disabledFocus=null;
      }
    }
    const priorFocus=document.activeElement;
    const owner=String(root.currentUserUid||'');
    const sessionUser=root.fbAuth?.currentUser,sessionRole=root.currentRole,sessionEpoch=root._svOperacionesSesionEpoch;
    const sessionDB=root.fbDB,sessionPermissionRevision=root.PERMISOS_ROLES?.[sessionRole]?.indiceRevision;
    const sessionGuard=root.svCapturarContextoOperacion?.();
    function current(){
      return !closed&&el.isConnected&&String(root.currentUserUid||'')===owner&&root.fbAuth?.currentUser===sessionUser&&
        root.currentRole===sessionRole&&root.fbDB===sessionDB&&root.PERMISOS_ROLES?.[sessionRole]?.indiceRevision===sessionPermissionRevision&&
        (!sessionGuard||sessionGuard())&&root._svOperacionesSesionEpoch===sessionEpoch&&!root._impersonacionOriginal&&
        !!root.permisoModulo?.('balancecompra');
    }
    const el=document.createElement('section');el.id='py-planner';el.dataset.svEscapeOwner='';el.className='ep-modal ep-list';el.setAttribute('role','dialog');el.setAttribute('aria-modal','true');el.setAttribute('aria-label','Preparar compra');
    document.getElementById('py-planner')?.remove();document.body.appendChild(el);
    const style=document.createElement('style');style.textContent=`.ep-trip-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;margin-top:14px}@media(max-width:600px){.ep-trip-fields{grid-template-columns:1fr}}

      .ep-product-links{display:flex;justify-content:space-between;gap:12px;align-items:center;margin-top:7px}.ep-product-links button{border:0;background:none;padding:0;color:var(--blue);font:inherit;font-size:12px;text-decoration:underline;cursor:pointer}.ep-modal{position:fixed;inset:12px;z-index:11000;background:var(--bg,#0c1422);color:var(--text);border:1px solid var(--border2);border-radius:16px;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 20px 80px #0008}.ep-modal *{box-sizing:border-box}.ep-head,.ep-foot{padding:16px 22px;display:flex;gap:12px;align-items:center;flex-wrap:wrap;background:var(--bg2);border-bottom:1px solid var(--border)}.ep-head h2{font-size:20px;margin:0}.ep-head small{display:block;margin-top:5px;color:var(--text3)}.ep-head>div{flex:1}.ep-head .ep-head-total{flex:0 0 auto;text-align:right}.ep-head-total strong{display:block;margin-top:4px;color:var(--green)}.ep-head-total button{margin-bottom:6px}.ep-profit{display:flex;justify-content:center;gap:24px;text-align:center;flex:1}.ep-profit span{font-size:11px;color:var(--text3)}.ep-profit strong{display:block;font-size:17px;color:var(--green);margin-top:5px}@media(max-width:760px){.ep-profit{flex-basis:100%;order:-1}.ep-head .ep-head-total{width:100%}}.ep-tabs{display:flex;gap:8px;padding:12px 22px;background:var(--bg2)}.ep-tabs button[aria-selected=true]{color:var(--green);background:var(--green-bg);border-color:var(--green)}.ep-body{overflow:auto;min-height:0;flex:1;padding:18px 22px}.ep-foot{border-top:1px solid var(--border);border-bottom:0;display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr)}.ep-foot-actions{display:flex;justify-content:flex-end;gap:8px}.ep-profit{grid-column:2;justify-self:center;align-items:center}.ep-profit .ep-profit-arrow{font-size:24px;color:var(--text3)}.ep-profit small{display:block;font-size:10px;margin-top:4px;white-space:nowrap}.ep-foot [data-save]:disabled{opacity:.4;cursor:default}.ep-foot .ep-save-ready{border-color:var(--green);color:var(--green);background:var(--green-bg)}@media(max-width:1100px){.ep-foot{grid-template-columns:1fr}.ep-profit{grid-column:1;grid-row:1}.ep-foot-actions{justify-content:flex-end;justify-self:end}.ep-foot [role=status]:empty{display:none}}.ep-foot [role=status]{flex:1;font-size:12px;color:var(--text3)}.ep-modal .btn-primary{background:var(--green-bg);color:var(--green);border:1px solid var(--green)}.ep-card{display:grid;grid-template-columns:minmax(230px,1.6fr) 65px minmax(105px,.7fr) minmax(130px,.8fr) minmax(110px,.7fr) minmax(180px,1fr);gap:14px;padding:12px 16px;margin-bottom:10px;border:1px solid var(--border);border-radius:13px;background:var(--bg2);align-items:center}.ep-product{display:flex;gap:12px;align-items:center}.ep-search-result{width:100%;text-align:left;margin:0;padding:10px;border-radius:0;white-space:normal}.ep-search-result+.ep-search-result{border-top:0}.ep-search-copy{flex:1;min-width:0}.ep-search-result strong{font-size:12px}.ep-search-age{font-size:9px;margin-top:3px}.ep-search-detail{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:3px}.ep-search-price{flex:none;text-align:right;font-size:12px}.ep-search-price small{display:block}.ep-search-price .badge{font-size:9px}@media(max-width:600px){.ep-search-result{flex-wrap:wrap}.ep-search-price{margin-left:64px;text-align:left}}.ep-product img{width:52px;height:52px;object-fit:contain;border-radius:9px;background:white}.ep-product strong{font-size:14px;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}.ep-price{display:flex;gap:5px}.ep-price input{flex:1}.ep-price button{flex:none}.ep-modal small{color:var(--text3);font-size:11px;line-height:1.5}.ep-card small{display:block}.ep-modal label{display:flex;flex-direction:column;gap:7px;font-size:12px;color:var(--text2)}.ep-modal input,.ep-modal select{width:100%;min-width:0;min-height:38px}.ep-row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.ep-row>*{flex:1}.ep-options{grid-column:1/-1;display:grid;grid-template-columns:1fr 1fr 1fr;gap:16px;border-top:1px solid var(--border);padding-top:10px}.ep-box{border:1px solid var(--border);background:var(--bg2);border-radius:12px;padding:18px;margin-bottom:14px}.ep-box h3{margin:0 0 14px;font-size:16px}.ep-box p{line-height:1.5;color:var(--text2)}.ep-metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:14px}.ep-metric{padding:18px;background:var(--bg3);border-radius:12px}.ep-metric strong{display:block;font-size:24px;margin-top:8px;color:var(--green)}.ep-warning{color:var(--amber)!important}.ep-modal details>summary{cursor:pointer}.ep-modal [hidden]{display:none!important}@media(max-width:1100px){.ep-card{grid-template-columns:1fr 1fr}.ep-product{grid-column:1/-1}.ep-options{grid-template-columns:1fr 1fr}}@media(max-width:600px){.ep-modal{inset:0;border-radius:0}.ep-head,.ep-foot,.ep-tabs{padding:12px}.ep-body{padding:12px}.ep-head h2{font-size:17px}.ep-card{gap:12px;padding:12px}.ep-options,.ep-metrics{grid-template-columns:1fr}.ep-tabs .btn{flex:1;padding:8px 4px;font-size:12px}.ep-foot .btn{flex:1}.ep-foot [role=status]{flex-basis:100%}}
      .ep-foot{grid-template-columns:minmax(0,1fr) auto;column-gap:32px}.ep-foot>.ep-profit{grid-column:1;grid-row:1;justify-self:start;justify-content:flex-start;min-width:0}.ep-foot>.ep-foot-actions{grid-column:2;grid-row:1;justify-self:end}.ep-foot>[role=status]{grid-column:1/-1;grid-row:2}.ep-foot>[role=status]:empty{display:none}.ep-profit>span{max-width:285px}.ep-foot-actions .btn{white-space:nowrap}.ep-purchase-group>h3{margin:20px 0 12px;font-size:16px}.ep-purchase-group>h3 small{display:inline;font-weight:400;margin-left:8px}
      @media(max-width:1100px){.ep-foot{grid-template-columns:minmax(0,1fr)}.ep-foot>.ep-profit{grid-column:1;grid-row:1}.ep-foot>.ep-foot-actions{grid-column:1;grid-row:2}.ep-foot>[role=status]{grid-row:3}.ep-profit>span{max-width:240px}}@media(max-width:600px){.ep-foot{column-gap:12px}.ep-profit{gap:12px}.ep-profit small{white-space:normal}.ep-foot-actions{flex-wrap:wrap}.ep-foot-actions .btn{white-space:normal}}
      .ep-modal .oc-product-thumb,.ep-modal .oc-product-thumb *{overscroll-behavior:auto!important}.ep-modal .oc-product-thumb{overflow:clip!important}.ep-modal .oc-product-thumb img{width:100%;height:100%;max-width:100%;max-height:100%}
      .ep-profit>span{min-width:0}.ep-product-toolbar{display:flex;gap:12px;align-items:center;justify-content:space-between;margin-bottom:12px;flex-wrap:wrap}.ep-view-switch{display:flex;gap:4px;margin-left:auto}.ep-view-switch .btn{font-size:12px;min-height:36px;padding:6px 10px}.ep-view-switch [aria-pressed=true]{border-color:var(--green);color:var(--green);background:var(--green-bg)}.ep-code{display:block!important;color:var(--blue)!important;font-size:11px;font-weight:600;margin-bottom:3px}.ep-remove{justify-self:end;color:var(--text3);font-size:12px;min-height:36px}.ep-card{position:relative}.ep-card>.ep-remove{grid-column:-2/-1}.ep-reference-details{display:none}.ep-list .ep-reference-details{display:block}.ep-list .ep-reference{display:none}.ep-product>div{min-width:0}
      .ep-list .ep-card{grid-template-columns:minmax(180px,1.6fr) 60px minmax(110px,.8fr) minmax(100px,.7fr) minmax(150px,1fr) 52px;gap:6px 10px;padding:8px 12px;margin-bottom:6px;border-radius:9px}.ep-list .ep-product{gap:8px;grid-column:auto}.ep-list .ep-product strong{font-size:12px;-webkit-line-clamp:2;line-height:1.35}.ep-list .oc-product-thumb{width:32px!important;height:32px!important;flex-basis:32px!important;border-radius:6px!important}.ep-list .ep-card label{gap:3px;font-size:11px}.ep-list .ep-card input,.ep-list .ep-card select{min-height:34px;padding:5px 8px;font-size:12px}.ep-list .ep-card>.ep-total>small:not(:first-child),.ep-list .ep-card>.ep-agreed>small{display:none}.ep-list .ep-product-links{margin-top:3px;gap:6px}.ep-list .ep-product-links a,.ep-list .ep-product-links button{font-size:10px!important}.ep-list .ep-total strong{font-size:12px}.ep-list .ep-options{gap:10px}.ep-list .ep-purchase-group>h3{margin:12px 0 8px;font-size:14px}
      @media(max-width:900px){.ep-list .ep-card{grid-template-columns:minmax(160px,1.4fr) 58px minmax(110px,.8fr) minmax(100px,.7fr) 52px}.ep-list .ep-provider{grid-column:1/5;grid-row:2;display:flex;gap:12px;align-items:center}.ep-list .ep-provider>label{flex:1;max-width:320px}.ep-list .ep-card>.ep-remove{grid-column:5;grid-row:2}.ep-list .ep-provider .ep-product-links{flex:1;max-width:300px}}
      @media(max-width:760px){.ep-product-toolbar{gap:6px}.ep-view-switch .btn{min-height:38px}.ep-list .ep-card{grid-template-columns:70px minmax(0,1fr) minmax(0,1fr);gap:8px;padding:10px}.ep-list .ep-product{grid-column:1/-1;grid-row:1}.ep-list .ep-card input,.ep-list .ep-card select{min-height:38px}.ep-list .ep-provider{grid-column:1/3;grid-row:auto;display:block}.ep-list .ep-provider .ep-product-links{margin-top:6px}.ep-list .ep-card>.ep-remove{grid-column:3;grid-row:auto;align-self:start;margin-top:16px;min-height:38px}.ep-card>.ep-remove{grid-column:2}.ep-profit>span:not(:only-child) strong{display:block;margin-left:0;font-size:13px}.ep-profit>span:not(:only-child) small{display:block;margin-left:0}.ep-list .ep-code{margin-bottom:1px}.ep-list .ep-card small{font-size:10px}}
      .ep-head{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:8px 18px;padding:10px 18px;flex:none;align-items:center}
      .ep-head h2{font-size:17px;line-height:1.3}.ep-head small{margin-top:2px}.ep-head>div{min-width:0}.ep-head .ep-head-total{width:auto;text-align:right;position:relative}
      .ep-head-total>summary{position:relative;padding-right:12px;cursor:pointer;list-style:none;font-size:11px;color:var(--text3)}.ep-head-total>summary::-webkit-details-marker{display:none}.ep-head-total>summary:after{content:' ▾';position:absolute;right:0;top:0}.ep-head-total .ep-head-currencies{display:flex;justify-content:flex-end;flex-wrap:wrap;gap:2px 8px;margin-top:2px;color:var(--text2)}.ep-head-currencies span{white-space:nowrap}.ep-head-total strong{display:inline;margin:0 0 0 8px;font-size:16px}.ep-head-total>div{position:absolute;right:0;top:100%;width:280px;max-width:calc(100vw - 48px);padding:12px;background:var(--bg2);border:1px solid var(--border2);border-radius:10px;box-shadow:0 8px 24px #0006;z-index:5;text-align:right}
      .ep-tabs{padding:6px 18px;gap:6px;align-items:center;flex-wrap:wrap;flex:none}.ep-tabs>.btn{min-height:34px;padding:6px 10px;font-size:12px}.ep-export-menu{margin-left:auto;position:relative}.ep-export-menu>summary{font-size:12px;cursor:pointer;padding:8px;list-style:none;color:var(--text2)}.ep-export-menu>summary:after{content:' ▾'}.ep-export-menu>summary::-webkit-details-marker{display:none}.ep-export-menu [data-order-tools]{position:absolute;right:0;top:100%;width:320px;max-width:calc(100vw - 48px);padding:12px;background:var(--bg2);border:1px solid var(--border2);border-radius:10px;box-shadow:0 8px 24px #0006;z-index:5}.ep-export-menu [data-order-tools] .btn{min-height:38px}.ep-head-total>summary:focus-visible,.ep-export-menu>summary:focus-visible{outline:2px solid var(--blue);outline-offset:3px;border-radius:4px}
      .ep-foot{padding:8px 18px;gap:6px 18px;grid-template-columns:minmax(0,1fr) auto;flex:none}.ep-foot>.ep-foot-actions{grid-column:2;grid-row:1;align-self:center}.ep-foot>.ep-profit{grid-column:1;grid-row:1;gap:14px;text-align:left}.ep-profit strong{font-size:16px;margin-top:1px;white-space:nowrap}.ep-profit>span:only-child{max-width:none}.ep-profit>span:only-child strong{display:inline;margin-left:8px}.ep-profit small{margin-top:0}.ep-foot-actions .btn{min-height:36px;padding:7px 10px;font-size:12px}.ep-foot>[role=status]{grid-column:1/-1;grid-row:2}
      @media(max-width:760px){.ep-head{padding:8px 12px;gap:6px 10px;grid-template-columns:auto minmax(0,1fr)}.ep-head h2{font-size:16px}.ep-head>button{grid-column:1;grid-row:1}.ep-head-currencies{justify-content:flex-start!important}.ep-head .ep-head-total{grid-column:1/-1;text-align:left;justify-self:start}.ep-head-total>div{left:0;right:auto;text-align:left}.ep-tabs{padding:4px 12px}.ep-tabs>.btn{flex:0 1 auto;min-height:38px;padding:7px 9px}.ep-export-menu>summary{min-height:38px;display:flex;align-items:center;padding:7px 0}.ep-foot{padding:8px 12px;gap:6px 12px}.ep-foot>.ep-profit{gap:10px}.ep-profit>span{max-width:none}.ep-profit strong{font-size:15px}.ep-profit small{white-space:normal}.ep-foot-actions{gap:6px;flex-wrap:nowrap}.ep-foot-actions .btn{min-height:40px;padding:7px 9px}.ep-profit .ep-profit-arrow{font-size:18px}}
      @media(max-width:600px){.ep-foot{grid-template-columns:1fr}.ep-foot>.ep-foot-actions{grid-column:1;grid-row:2;justify-self:stretch}.ep-foot>[role=status]{grid-row:3}.ep-foot>.ep-profit{justify-self:stretch}.ep-profit>span{flex:1}.ep-profit strong{display:inline;margin-left:7px}.ep-profit small{display:inline;margin-left:7px}.ep-export-menu{margin-left:auto}.ep-export-menu>summary{font-size:11px}.ep-tabs{gap:4px}}

      .ep-tabs .ep-nav-total{flex:1;min-width:190px;text-align:center;position:relative;margin:0 12px}.ep-tabs .ep-nav-total>summary{padding:0;line-height:1.2}.ep-nav-total>summary:after{display:none}.ep-tabs .ep-nav-total strong{display:block;font-size:28px;color:var(--green);margin:2px 0}.ep-nav-total .ep-head-currencies{justify-content:center!important;font-size:11px}.ep-nav-total>div{right:50%;transform:translateX(50%);text-align:center}.ep-export-menu{margin-left:0}.ep-export-menu>summary{display:flex;align-items:center;justify-content:center;width:40px;min-height:40px;font-size:21px;border:1px solid var(--border);border-radius:8px}.ep-export-menu>summary:after{display:none}@media(max-width:650px){.ep-tabs .ep-nav-total{order:2;flex-basis:100%;margin:5px 0}.ep-tabs .ep-nav-total strong{font-size:25px}.ep-export-menu{margin-left:auto}}
      .ep-export-menu [data-order-tools]{display:flex;flex-direction:column;gap:4px;width:255px}.ep-export-menu [data-order-tools]>select{width:100%;margin-bottom:6px}.ep-export-menu [data-order-tools]>.btn{width:100%;display:flex;align-items:center;justify-content:flex-start;gap:10px;text-align:left;border:0;background:transparent;padding:10px 12px}.ep-export-menu [data-order-tools]>.btn:hover{background:var(--bg3)}.ep-export-menu [data-order-tools]>.btn>i{font-size:20px}.ep-export-menu [data-order-copy]>i{color:var(--green)}.ep-export-menu [role=status]:empty{display:none}
      .ep-stock-foot{position:relative;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);padding-top:8px;padding-bottom:8px}.ep-stock-foot>.ep-profit{grid-column:2;grid-row:1;text-align:center;display:flex;flex-direction:column;gap:0;justify-self:center}.ep-stock-foot>.ep-foot-actions{grid-column:3;grid-row:1;justify-self:end}.ep-stock-foot .ep-profit>span strong,.ep-stock-foot .ep-profit>span:only-child strong{display:block;font-size:28px;margin:2px 0;color:var(--green)}.ep-stock-foot .ep-profit>span small{display:block;font-size:11px;white-space:normal;max-width:380px}.ep-stock-foot [data-price-difference-total]{position:absolute;left:18px;top:50%;transform:translateY(-50%);max-width:220px;text-align:left}.ep-stock-foot>[role=status]{grid-column:1/-1;grid-row:2}.ep-stock-foot>[role=status]:empty{display:none}@media(max-width:950px){.ep-stock-foot{grid-template-columns:1fr}.ep-stock-foot>.ep-profit{grid-column:1;grid-row:1}.ep-stock-foot>.ep-foot-actions{grid-column:1;grid-row:2;justify-self:center}.ep-stock-foot [data-price-difference-total]{position:static;transform:none;text-align:center;max-width:none;margin-top:4px}.ep-stock-foot>[role=status]{grid-row:3}.ep-stock-foot .ep-profit>span strong{font-size:25px}}
      .ep-export-slot{flex:none;margin-left:0}@media(max-width:650px){.ep-export-slot{margin-left:auto}}
      @media(max-width:760px){.ep-head{padding:8px 12px;gap:6px 10px;grid-template-columns:auto minmax(0,1fr)}.ep-head h2{font-size:16px}.ep-head>button{grid-column:1;grid-row:1}.ep-head-currencies{justify-content:flex-start!important}.ep-head .ep-head-total{grid-column:1/-1;text-align:left;justify-self:start}.ep-head-total>div{left:0;right:auto;text-align:left}.ep-tabs{padding:4px 12px}.ep-tabs>.btn{flex:0 1 auto;min-height:38px;padding:7px 9px}.ep-export-menu>summary{min-height:38px;display:flex;align-items:center;padding:7px 0}.ep-foot{padding:8px 12px;gap:6px 12px}.ep-foot>.ep-profit{gap:10px}.ep-profit>span{max-width:none}.ep-profit strong{font-size:15px}.ep-profit small{white-space:normal}.ep-foot-actions{gap:6px;flex-wrap:nowrap}.ep-foot-actions .btn{min-height:40px;padding:7px 9px}.ep-profit .ep-profit-arrow{font-size:18px}}
      .ep-tabs{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr)}.ep-tabs>[data-tab]{grid-row:1;justify-self:start}.ep-tabs>[data-tab="products"]{grid-column:1}.ep-tabs>[data-tab="delivery"]{grid-column:1;margin-left:82px}.ep-tabs>[data-tab="summary"]{grid-column:1;margin-left:190px}.ep-tabs .ep-nav-total{grid-column:2;grid-row:1;margin:0;min-width:0}.ep-export-slot{grid-column:3;grid-row:1;justify-self:end}.ep-review-button{grid-column:3;min-height:38px}.ep-review-button:disabled,.ep-tabs [data-tab="summary"]:disabled{color:var(--text3);background:var(--bg3);border-color:var(--border);opacity:.6;cursor:default}@media(max-width:950px){.ep-tabs{display:flex;flex-wrap:wrap}.ep-tabs>[data-tab]{margin-left:0}.ep-tabs .ep-nav-total{order:2;flex-basis:100%;margin:5px 0}.ep-export-slot{margin-left:auto}}@media(max-width:760px){.ep-head{grid-template-columns:auto minmax(0,1fr) auto}.ep-review-button{font-size:11px;padding:7px 9px}}
      .ep-stock-foot .ep-cost-explanation{position:absolute;left:18px;top:50%;transform:translateY(-50%);max-width:300px;text-align:left}.ep-stock-foot .ep-cost-explanation [data-price-difference-total]{position:static;transform:none;max-width:none;font-size:13px;line-height:1.4}.ep-cost-explanation [data-order-cost-note]{display:block;margin-top:4px;font-size:11px;line-height:1.4}@media(max-width:950px){.ep-stock-foot .ep-cost-explanation{position:static;transform:none;text-align:center;max-width:none;margin-top:5px}}
      .ep-expenses-total{text-align:right;margin-top:16px}.ep-expenses-total small{display:block}.ep-expenses-total strong{display:block;color:var(--green);font-size:24px;margin-top:3px}
      .ep-summary-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:14px}.ep-summary-heading h3{margin:0}
      .ep-summary-product{display:flex;align-items:center;gap:10px;min-width:0}.ep-summary-product>div{min-width:0}.ep-summary-product img,.ep-summary-product .oc-product-thumb{width:42px!important;height:42px!important;flex:0 0 42px!important;object-fit:contain;border-radius:6px}.ep-summary-product small{display:block;color:var(--text3)}.ep-summary-delta,.ep-summary-neutral{display:block;font-size:11px!important;margin-top:4px}.ep-summary-expense{color:var(--amber)!important}.ep-summary-final{background:var(--green-bg,#16352b);font-weight:700}.ep-cost-summary td{vertical-align:middle}
      .ep-tabs .ep-split-totals{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:20px;min-width:330px}.ep-split-totals .ep-head-total{position:relative;text-align:center;min-width:0}.ep-split-totals summary{padding:0;line-height:1.25}.ep-split-totals summary::after{display:none}.ep-tabs .ep-split-totals strong{font-size:24px;white-space:nowrap}.ep-split-totals .ep-head-currencies{display:flex;gap:5px 10px;flex-wrap:wrap}.ep-split-totals .ep-head-total>div{right:0;transform:none}.ep-provider-caption{display:flex;align-items:baseline;justify-content:space-between;gap:8px;min-width:0}.ep-provider-caption [data-provider-code]{margin:0;font-size:11px;overflow-wrap:anywhere;text-align:right;min-width:0;max-width:70%}@media(max-width:1200px){.ep-tabs{display:flex;flex-wrap:wrap}.ep-tabs>[data-tab]{margin-left:0}.ep-tabs .ep-split-totals{order:2;flex-basis:100%;margin:5px 0;min-width:0}.ep-export-slot{margin-left:auto}}@media(max-width:650px){.ep-tabs .ep-split-totals{gap:12px}.ep-tabs .ep-split-totals strong{font-size:clamp(12px,2.9vw,17px)}.ep-split-totals .ep-head-currencies{font-size:10px;gap:2px 6px}.ep-split-totals .ep-head-total>div{min-width:145px;max-width:170px}}
      @media(max-width:760px){.ep-head{grid-template-columns:auto minmax(0,1fr) auto}.ep-head>.ep-review-button{grid-column:3;grid-row:1}.ep-head>div{grid-column:2;grid-row:1}}
      @media(max-width:600px){.ep-foot:not(.ep-stock-foot){grid-template-columns:minmax(0,1fr)}.ep-foot:not(.ep-stock-foot)>.ep-profit{grid-column:1;grid-row:1;display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);width:100%;align-items:start}.ep-foot:not(.ep-stock-foot)>.ep-profit>span{min-width:0;max-width:none}.ep-foot:not(.ep-stock-foot)>.ep-profit>.ep-profit-arrow{align-self:center}.ep-foot:not(.ep-stock-foot)>.ep-profit strong,.ep-foot:not(.ep-stock-foot)>.ep-profit small{display:block;margin-left:0;white-space:normal;overflow-wrap:anywhere}.ep-foot:not(.ep-stock-foot)>.ep-foot-actions{grid-column:1;grid-row:2;justify-self:stretch}.ep-foot:not(.ep-stock-foot)>[role=status]{grid-column:1;grid-row:3}}
      .ep-tabs{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:center}.ep-tab-selector{grid-column:2;grid-row:1;display:flex;justify-content:center;gap:8px;min-width:0}.ep-tab-selector>[data-tab]{margin:0;min-height:38px;padding:7px 9px}.ep-tabs .ep-split-totals{grid-column:1/-1;grid-row:2;margin:5px 0;min-width:0}.ep-export-slot{grid-column:3;grid-row:1;justify-self:end;margin-left:0}@media(max-width:650px){.ep-tabs{column-gap:4px}.ep-tab-selector{gap:4px}.ep-tab-selector>[data-tab]{padding:7px 6px;font-size:11px}.ep-export-menu>summary{width:34px;min-height:38px}}
      .ep-foot-actions{flex-wrap:wrap;min-width:0}
      .ep-head.ep-tabs{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);gap:16px;padding:12px 18px}.ep-head.ep-tabs>.ep-heading-group{grid-column:1;grid-row:1;display:flex;align-items:center;gap:12px;min-width:0}.ep-heading-group>div{min-width:0}.ep-heading-group h2{font-size:16px;overflow-wrap:anywhere}.ep-heading-group>[data-close]{flex:none}.ep-head.ep-tabs>.ep-tab-selector{grid-column:2;grid-row:1}.ep-head.ep-tabs>.ep-review-button{grid-column:3;grid-row:1;justify-self:end}.ep-head [data-tab][aria-selected=true]{color:var(--green);background:var(--green-bg);border-color:var(--green)}.ep-totals.ep-tabs{padding-top:4px;padding-bottom:8px}.ep-totals.ep-tabs .ep-split-totals{grid-row:1}.ep-total-caption{display:block;line-height:1.25}.ep-split-totals .ep-head-currencies{justify-content:center!important}.ep-trip-section{min-width:0;flex-basis:100%}.ep-expense-heading{display:flex;justify-content:space-between;align-items:center;gap:14px}.ep-expense-heading h3{margin:0}.ep-expense-heading .ep-export-slot{margin-left:auto}.ep-body-tools{display:flex;justify-content:flex-end;margin-bottom:12px}.ep-view-switch .ep-body-tools{margin:0 0 0 6px;align-items:center}.ep-view-switch{align-items:center}.ep-provider-group{margin:16px 0 8px;color:var(--blue);font-size:13px}.ep-product-links{flex-wrap:wrap;gap:4px 8px}.ep-product-links [data-local-saving]{flex:1;text-align:center;font-size:11px;white-space:nowrap}.ep-trip-calculation{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin-top:14px}.ep-trip-fields label,.ep-trip-calculation label{min-width:0}.ep-trip-calculation input[readonly]{color:var(--green);font-weight:600}
      @media(max-width:950px){.ep-head.ep-tabs{grid-template-columns:minmax(0,1fr) auto;gap:10px}.ep-head.ep-tabs>.ep-heading-group{grid-column:1}.ep-head.ep-tabs>.ep-tab-selector{grid-column:1/-1;grid-row:2;justify-self:center}.ep-head.ep-tabs>.ep-review-button{grid-column:2;grid-row:1}.ep-head h2{font-size:15px}.ep-head.ep-tabs{padding:10px 12px}.ep-trip-calculation{gap:10px}.ep-trip-calculation label{font-size:11px}}
    `;el.appendChild(style);
    const frame=document.createElement('div');frame.style.cssText='display:contents';el.appendChild(frame);
    function expenseForm(p,mode){
      if(mode==='remote')return '<section class="ep-trip-section"><div class="ep-expense-heading"><h3>Gastos de este pedido</h3><div class="ep-export-slot" data-order-tools></div></div><div class="ep-trip-fields">'+remoteLabels.map(([key,label])=>input(key,p[key],label+' · ARS')).join('')+'</div>'+(!remoteLabels.some(([key])=>Object.hasOwn(p,key))&&valid(remoteTotal(p))?'<p>Total anterior sin desglosar: $ '+money(remoteTotal(p))+'</p>':'')+'</section>';
      return '<section class="ep-trip-section"><div class="ep-expense-heading"><h3>Gastos del viaje</h3><div class="ep-export-slot" data-order-tools></div></div><div class="ep-trip-fields">'+tripLabels.map(([key,label])=>input(key,p[key],label+' · ARS')).join('')+'</div>'+'<div class="ep-trip-calculation">'+input('night',p.night,'Hotel por noche · ARS')+input('nights',p.nights,'Cantidad de noches','step="1"')+input('hotelTotal',hotelTotal(p),'Total del hotel · ARS','readonly data-hotel-total')+'</div><div class="ep-trip-calculation">'+input('foodTotal',foodTotal(p),'Gasto total de comida · ARS')+input('days',p.days,'Cantidad de días','step="1"')+input('foodPerDay',valid(foodTotal(p))&&num(p.days)>0?Math.round(foodTotal(p)/num(p.days)*100)/100:'','Comida por día · ARS','readonly data-food-daily')+'</div></section>';
    }
    const input=(key,value,label,extra='')=>'<label>'+esc(label)+'<input class="search-input" type="number" min="0" step="0.01" data-param="'+key+'" value="'+esc(value??'')+'" '+extra+'></label>';
    function equivalentHTML(value,currency){const e=equivalentAmount(value,currency,d.parameters.usd);return e?'≈ '+e.currency+' '+money(e.amount):'Sin cotización';}
    function combinedRow(indices){const members=indices.map(i=>d.rows[i]);return new Proxy(members[0],{get(target,field){if(['needed','existing','baselinePart','sourceQty'].includes(field))return Money.quantitySum(members.map(r=>num(r[field])));if(field==='qty'||field==='requestedQty')return Money.quantitySum(members.map(purchaseQuantity));if(field==='baselineUnit'){const needed=members.reduce((s,r)=>s+num(r.needed),0);return needed?members.reduce((s,r)=>s+num(r.needed)*num(r.baselineUnit),0)/needed:0;}return target[field];},set(target,field,value){if(['requestedQty','existing'].includes(field)){if(!valid(value)){members[0][field]=value;return true;}let left=num(value);for(const row of members){const capacity=field==='existing'?num(row.needed):quantityRemaining(row.needed,row.existing),part=Math.min(capacity,left);row[field]=part;left=Money.quantitySum([left,-part]);}if(left>0)members.at(-1)[field]=Money.quantitySum([members.at(-1)[field],left]);}else for(const row of members)row[field]=value&&typeof value==='object'?copy(value):value;return true;}});}
    function groupedCards(rows,extra){return purchaseGroups(rows).map(g=>{const indices=g.items.map(x=>x.index).filter(i=>rows[i].purchaseExcluded!==true),sets=extra?indices.map(i=>[i]):combinedProducts(rows).filter(ids=>indices.includes(ids[0]));return sets.length?'<section class="ep-purchase-group" data-purchase-group="'+(extra?'extra-':'')+g.method+'"><h3>'+g.title+' <small>'+sets.length+' productos</small></h3>'+sets.slice().sort((a,b)=>String(rows[a[0]].provider||'Sin proveedor').localeCompare(String(rows[b[0]].provider||'Sin proveedor'),'es')).map((ids,index,sorted)=>{const provider=String(rows[ids[0]].provider||'Sin proveedor'),previous=index?String(rows[sorted[index-1][0]].provider||'Sin proveedor'):null;return (provider!==previous?'<h4 class="ep-provider-group">'+esc(provider)+'</h4>':'')+card(extra?rows[ids[0]]:combinedRow(ids),ids[0],extra,extra?'extra:'+ids[0]:ids.length>1?'group:'+ids.join(','):'row:'+ids[0]);}).join('')+'</section>':'';}).join('')+(!extra&&!frozen&&rows.some(r=>r.purchaseExcluded)?'<details class="ep-box"><summary>Fuera de esta compra</summary>'+rows.map((r,i)=>r.purchaseExcluded?'<div>'+esc(r.description)+' <button class="btn btn-sm" data-restore-row="'+i+'">Volver a incluir</button></div>':'').join('')+'</details>':'');}
    function providerChoices(row){
      const choices=productProviders(row,ctx.catalog).map(provider=>({key:provider.proveedorKey,name:provider.nombre}));
      const product=Object.values(root.prodData||{}).find(product=>String(product.fbKey||product.id||'')===String(row.productKey));
      for(const provider of product?.proveedores||[]){const key=provider.proveedorKey||provider.proveedorFbKey||provider.fbKey;if(provider.activo!==false&&key&&!choices.some(choice=>choice.key===key))choices.push({key,name:provider.nombre||provider.proveedor||key});}
      if(row.providerKey&&!choices.some(choice=>choice.key===row.providerKey))choices.unshift({key:row.providerKey,name:row.provider||row.providerKey});
      return choices;
    }
    function card(r,i,extra,id=(extra?'extra:':'row:')+i){
      const currency=r.method==='exterior'?'USD':'ARS';
      const mode=extra?(stockOnly?'Para stock':'Extra para stock'):r.method==='stock'?'Stock disponible':r.method==='local'?'Compra local':'Compra exterior';
      const qty=extra?num(r.qty):r.method==='stock'?0:r.requestedQty==null?quantityRemaining(r.needed,r.existing):num(r.requestedQty);
      const accept=r.method!=='stock'&&r.reference?.currency===currency&&r.reference?.providerKey===r.providerKey&&num(r.reference?.amount)>0&&!num(r.agreed);
      const link=providerLink(r,ctx.catalog,ctx.providers),supplierCode=providerProductCode(r,ctx.catalog);
      return '<article data-card-id="'+id+'" class="ep-card"><div class="ep-product">'+(ctx.thumbnail?.(r)||'')+'<div><small class="ep-code">'+esc(r.code||'Sin código')+'</small><strong>'+esc(r.description)+'</strong>'+(extra?'':'<small data-quantity-status="'+id+'" style="display:block;margin-top:6px;line-height:1.5" aria-live="polite"></small>')+'</div></div>'+
        '<div><small>Cantidad</small>'+(extra?'<input class="search-input" aria-label="'+(stockOnly?'Cantidad a comprar':'Cantidad extra')+'" type="text" inputmode="decimal" data-item="'+id+'" data-field="qty" value="'+r.qty+'">':'<input class="search-input" aria-label="Cantidad a comprar '+esc(r.code)+'" type="text" inputmode="decimal" data-item="'+id+'" data-field="requestedQty" value="'+qty+'" '+(r.method==='stock'?'disabled':'')+'>')+'</div>'+
        '<div class="ep-reference"><small>'+(r.reference?.converted?'Referencia convertida':'Precio leído')+'</small><strong>'+(num(r.reference?.amount)>0?esc(r.reference?.currency||currency)+' '+money(r.reference.amount):'Sin precio registrado')+'</strong>'+(r.reference?.converted?'<small>Según cotización guardada</small>':'')+(num(r.reference?.amount)>0?'<small>'+equivalentHTML(r.reference.amount,r.reference.currency||currency)+'</small>':'')+'</div>'+
        '<label class="ep-agreed">Precio acordado · '+currency+'<div class="ep-price"><input class="search-input" type="number" min="1" step="1" data-item="'+id+'" data-field="agreed" value="'+esc(r.agreed==null||r.agreed===''?'':String(r.agreed))+'" placeholder="Pendiente" '+(r.method==='stock'?'disabled':'')+'>'+(accept?'<button class="btn btn-sm" data-accept="'+id+'" title="Usar precio leído" aria-label="Usar precio leído">=</button>':'')+'</div><small data-unit-equivalent="'+id+'"></small></label>'+
        '<div class="ep-total"><small>Total acordado</small><strong data-line-total="'+id+'"></strong><small data-total-equivalent="'+id+'"></small><small data-price-difference="'+id+'" style="display:block"></small></div>'+
        '<div class="ep-provider"><label><span class="ep-provider-caption"><span>Proveedor</span><small class="ep-code" data-provider-code>'+esc(supplierCode||'Sin código del proveedor')+'</small></span><select class="search-input" data-item="'+id+'" data-field="providerKey" '+(r.method==='stock'||frozen?'disabled':'')+'><option value="">Seleccionar</option>'+providerChoices(r).map(provider=>'<option value="'+esc(provider.key)+'" '+(r.providerKey===provider.key?'selected':'')+'>'+esc(provider.name)+'</option>').join('')+'</select></label><div class="ep-product-links">'+(link?'<a href="'+esc(link.url)+'" target="_blank" rel="noopener noreferrer" style="font-size:12px;color:var(--blue)">'+esc(link.label)+' ↗</a>':'<small>Sin enlace del proveedor</small>')+'<small data-local-saving="'+id+'" title="Ahorro total frente a compra local, sin gastos de envío"></small>'+(root.permisoModulo?.('productos')?'<button type="button" data-product-sheet="'+id+'">Ver producto</button>':'')+'</div></div>'+
        (!frozen?'<button class="btn btn-sm ep-remove" '+(extra?'data-remove="'+i+'"':'data-exclude-row="'+id+'"')+' aria-label="Quitar producto '+esc(r.code||r.description)+'" title="Quitar de esta compra">×</button>':'')+(extra?'':'<div class="ep-options">')+
        (extra?'':'<label>Cómo resolverlo<select class="search-input" data-item="'+id+'" data-field="method">'+[['exterior','Compra exterior'],['local','Compra local'],['stock','Usar stock disponible']].map(([v,t])=>'<option value="'+v+'" '+(r.method===v?'selected':'')+'>'+t+'</option>').join('')+'</select></label><label>Usar del stock · disponible '+num(ctx.available?.(r))+'<input class="search-input" type="number" min="0" max="'+num(r.needed)+'" step="1" data-item="'+id+'" data-field="existing" value="'+(r.method==='stock'?num(r.needed):num(r.existing))+'" '+(r.method==='stock'?'disabled':'')+'></label>')+
        (extra?'':'</div>')+'</article>';
    }

    function render(){const addPanel=frame.querySelector('details[data-add-panel]');if(addPanel)searchExpanded=addPanel.open;pdfUI?.destroy();pdfUI=null;const scroll=renderedTab===tab?(frame.querySelector('.ep-body')?.scrollTop||0):0;renderedTab=tab;const s=frozen&&ctx.saved?.result?Object.assign({},copy(ctx.saved),{hasForeign:d.rows.some(r=>r.include&&r.qty>0)||d.extras.length>0}):reviewedPreview(),p=d.parameters;const used={};d.rows.filter(r=>!r.purchaseExcluded).forEach(r=>{const k=r.productKey||r.code;used[k]=num(used[k])+(r.method==='stock'?num(r.needed):num(r.existing));});const shortages=d.rows.filter((r,i,a)=>a.findIndex(x=>(x.productKey||x.code)===(r.productKey||r.code))===i&&num(used[r.productKey||r.code])>num(ctx.available?.(r)));s.pending=Array.isArray(s.pending)?s.pending:[];if(!frozen){shortages.forEach(r=>s.pending.push('Stock insuficiente: '+r.description));s.complete=!s.pending.length;}
      let body='';
      if(tab==='products')body='<div class="ep-product-toolbar"><div data-product-toolbar>'+(!frozen&&root.SVCountReader?.allowed()?'<button type="button" class="btn" data-scan-count>Escanear recepción</button>':'')+''+(!frozen&&ctx.gatherSources?'<button type="button" class="btn" data-gather-sources>Sumar ventas o presupuestos</button>':'')+'</div><div class="ep-view-switch" role="group" aria-label="Vista de productos"><button class="btn btn-sm" data-layout="list" aria-pressed="'+(layout==='list')+'">Lista</button><button class="btn btn-sm" data-layout="cards" aria-pressed="'+(layout==='cards')+'">Tarjetas</button></div></div>'+groupedCards(d.rows,false)+productSearchMarkup()+(d.extras.length?'<h3>'+(stockOnly?'Productos del pedido':'Extras para stock')+'</h3>'+groupedCards(d.extras,true):'')+(d.extras.length?'<div class="ep-box">'+input('extraLogisticsUSD',d.parameters.extraLogisticsUSD,stockOnly?'Gastos adicionales del pedido · USD':'Gastos exclusivos de extras · USD')+'</div>':'');
      if(tab==='delivery')body=!s.hasForeign?'<div class="ep-box"><h3>Compra local y stock</h3><p>Este pedido no requiere gastos de envío o viaje al exterior. Continúa en Órdenes de compra.</p></div>':'<div class="ep-box"><h3>Entrega</h3><label>Modalidad<select class="search-input" data-mode><option value="remote" '+(d.chosen==='remote'?'selected':'')+'>Recibir con envío</option><option value="onsite" '+(d.chosen==='onsite'?'selected':'')+'>Ir a buscar</option></select></label><div class="ep-row" style="margin-top:16px">'+expenseForm(p,d.chosen)+'</div><div class="ep-expenses-total" aria-live="polite"><small>Total de gastos</small><strong data-expenses-total></strong></div></div><div class="ep-box"><h3>Pago y cotización</h3><label>Pago de la mercadería<select class="search-input" data-param="payment"><option '+(p.payment==='USD'?'selected':'')+' value="USD">Dólares</option><option '+(p.payment==='USDT'?'selected':'')+' value="USDT">USDT</option></select></label><small>Elegí la moneda con la que vas a pagar la mercadería: USD o USDT.</small>'+input('usd',p.usd,'Dólar conseguido · ARS por USD')+(p.payment==='USDT'?'<div class="ep-row" style="margin-top:16px">'+input('usdt',p.usdt,'Pesos por USDT')+input('usdtPerUsd',p.usdtPerUsd,'USDT que acepta el proveedor por cada USD')+input('fee',p.fee,'Comisión de pago · USDT')+'</div><small>La relación de pago la confirma el proveedor. No se deduce de la diferencia entre cotizaciones en pesos.</small><details style="margin-top:16px"><summary>Saldo USDT disponible y valoración</summary><div class="ep-row">'+input('balance',p.balance,'Saldo disponible · USDT')+'<label>Valoración<select class="search-input" data-param="valuation"><option value="current" '+(p.valuation==='current'?'selected':'')+'>Cotización actual</option><option value="historic" '+(p.valuation==='historic'?'selected':'')+'>Costo histórico</option></select></label>'+input('historic',p.historic,'Costo histórico · ARS/USDT')+'</div><p>Para completar el pago: '+money(s.result.freshUSDT)+' USDT por comprar.</p></details>':'')+'</div>';
      if(tab==='summary'&&!stockOnly)body='<div class="ep-metrics"><div class="ep-metric"><small>Venta sin IVA</small><strong>$ '+money(p.revenue)+'</strong></div><div class="ep-metric"><small>Costo previsto de la venta</small><strong>$ '+money(s.result.retained+s.result[s.chosen])+'</strong></div><div class="ep-metric"><small>Margen proyectado</small><strong>'+(!Number.isFinite(s.result.margin)?'—':s.result.margin.toLocaleString('es-AR',{maximumFractionDigits:2})+'%')+'</strong></div></div><div class="ep-box" style="margin-top:14px"><p>Ganancia proyectada: <strong>$ '+money(s.result.profit)+'</strong></p><p>Costo base de la venta: $ '+money(p.baseline)+'. La venta conserva su importe acordado con el cliente.</p><p>Pedido completo: <strong>$ '+money(s.result.orderTotal)+'</strong> · incluye $ '+money(s.result.extraTotal)+' de extras para stock, separados del margen de la venta.</p><p>Vista previa: preparar y guardar no modifica la venta ni el stock. Cerrar compra aplica los costos y registra lo comprado y recibido en una sola operación.</p></div>'+(s.pending.length?'<div class="ep-box ep-warning"><strong>Falta completar</strong><ul>'+s.pending.map(t=>'<li>'+esc(t)+'</li>').join('')+'</ul></div>':'<p>Preparación lista para cerrar la compra.</p>');
      const supplierSavings=priceDifferenceTotals(d),savingsCurrencies=['USD','ARS'].filter(currency=>supplierSavings[currency]!==0);if(!savingsCurrencies.length)savingsCurrencies.push('USD');
      if(tab==='summary'&&stockOnly)body='<div class="ep-metrics"><div class="ep-metric"><small>'+(supplierSavings.USD<0||supplierSavings.ARS<0?'Diferencia con el proveedor':'Ahorro por descuento del proveedor')+'</small>'+savingsCurrencies.map(currency=>'<strong style="color:var(--'+(supplierSavings[currency]<0?'red':'green')+')">'+currency+' '+money(supplierSavings[currency])+'</strong>').join('')+(supplierSavings.missing?'<small>Comparación parcial · '+supplierSavings.missing+' sin precio inicial</small>':'')+'</div><div class="ep-metric"><small>Productos para stock</small><strong>'+d.extras.length+'</strong></div><div class="ep-metric"><small>'+(d.chosen==='onsite'?'Gastos del viaje':'Logística, traslado y pasero')+'</small><strong>$ '+money(s.result.logistics)+'</strong></div></div><div class="ep-box" style="margin-top:14px"><p>Vista previa: preparar y guardar no modifica la venta ni el stock. Cerrar compra registra lo comprado y recibido en una sola operación.</p></div>'+(s.pending.length?'<div class="ep-box ep-warning"><strong>Falta completar</strong><ul>'+s.pending.map(t=>'<li>'+esc(t)+'</li>').join('')+'</ul></div>':'<p>Preparación lista para cerrar la compra.</p>');
      if(frozen&&tab==='summary')body=body.replace('Vista previa: preparar y guardar no modifica la venta ni el stock. Cerrar compra registra lo comprado y recibido en una sola operación.',esc(ctx.closedLabel||'Histórico de compra · valores conservados')).replace('Vista previa: preparar y guardar no modifica la venta ni el stock. Cerrar compra aplica los costos y registra lo comprado y recibido en una sola operación.',esc(ctx.closedLabel||'Histórico de compra · valores conservados')).replace('Preparación lista para cerrar la compra.',esc(ctx.closedLabel||'Histórico de compra · valores conservados'));
      if(tab==='summary')body=body.replace('</div></div><div class="ep-box"','</div><div class="ep-metric"><small>Dólar conseguido · ARS por USD</small><strong>'+(num(p.usd)>0?'$ '+money(p.usd):'Pendiente')+'</strong></div></div><div class="ep-box"');
      if(tab==='summary'&&stockOnly)body+=localSavingsCard(ctx.localSavings?.(Object.assign({},d,{complete:s.complete,result:s.result})),p.usd);
      if(tab==='summary'&&Array.isArray(s.result.purchaseBreakdown)){
        const lines=s.result.purchaseBreakdown,finalUSD=value=>num(p.usd)>0?'USD '+money(value/num(p.usd)):'Falta dólar conseguido';
        body='<div class="ep-box"><div class="ep-summary-heading"><div><h3>Costo final de los productos · cálculo exacto del cierre</h3><small>USD al dólar conseguido: $ '+money(p.usd)+'</small></div><button type="button" class="btn btn-sm btn-icon sv-column-percent-btn" data-summary-columns title="Configurar columnas" aria-label="Configurar columnas"><i class="ti ti-columns" aria-hidden="true"></i></button></div><div class="table-wrap" style="overflow-x:auto"><table id="exterior-cost-summary-table" class="ep-cost-summary" style="width:100%;border-collapse:collapse"><thead><tr>'+['Producto','Cant.','Inicial / unidad','Conseguido / unidad','Gastos / unidad · USD','Final / unidad · USD','Total · USD'].map(label=>'<th style="text-align:left;padding:10px">'+label+'</th>').join('')+'</tr></thead><tbody>'+lines.map(r=>'<tr><td style="padding:10px"><div class="ep-summary-product">'+(ctx.thumbnail?.(r)||'')+'<div><small>'+esc(r.code||'')+'</small><div>'+esc(r.description||'')+'</div></div></div></td><td>'+r.quantity+'</td><td>'+(r.initial===null?'Sin referencia':r.currency+' '+money(r.initial))+'</td><td>'+r.currency+' '+money(r.agreed)+(r.initial===null?'':r.initial===r.agreed?'<small class="ep-summary-neutral">Sin descuento</small>':'<small class="ep-summary-delta" style="color:var(--'+(r.initial>r.agreed?'green':'red')+')">'+(r.initial>r.agreed?'Ahorrás ':'Aumentó ')+r.currency+' '+money(Math.abs(r.initial-r.agreed))+' / unidad</small>')+'</td><td class="ep-summary-expense">+ '+finalUSD(r.quantity?r.expenses/r.quantity:0)+'</td><td class="ep-summary-final"><strong>'+finalUSD(r.unitCost)+'</strong></td><td>'+finalUSD(r.total)+'<small class="ep-summary-neutral">$ '+money(r.total)+'</small></td></tr>').join('')+'</tbody></table></div>'+(num(p.extraLogisticsUSD)>0?'<p>Adicional exclusivo de extras: $ '+money(num(p.extraLogisticsUSD)*num(p.usd))+' (sin distribuir en las filas).</p>':'')+'</div>'+body;
      }
      if(tab==='summary'&&s.hasForeign&&!frozen){
        const other=calculateDraft(Object.assign({},d,{chosen:d.chosen==='remote'?'onsite':'remote'}));
        body+='<details class="ep-box"><summary>Comparar envío y viaje</summary><div class="ep-row" style="margin-top:14px">'+'<span>Envío: ARS '+money(remoteTotal(p))+'</span><span>Viaje: ARS '+money(p.tripTotalARS)+'</span>'+'</div><p>Alternativa '+(d.chosen==='remote'?'viaje':'envío')+': $ '+money(other.result.orderTotal)+' para el pedido completo.'+(other.pending.length?' Estimación pendiente de completar.':'')+'</p><small>La modalidad elegida se cambia en Entrega y pago.</small></details>';
      }
      frame.innerHTML='<header class="ep-head ep-tabs"><div class="ep-heading-group"><button class="btn btn-sm" data-close><i class="ti ti-arrow-left" aria-hidden="true"></i> Volver</button><div><h2>Preparar compra · '+esc(ctx.customer||ctx.saleId)+'</h2><small>'+(stockOnly?(d.rows.length+d.extras.length)+' productos para stock':combinedProducts(d.rows).length+' productos de venta · '+d.extras.length+' extras')+'</small></div></div><div class="ep-tab-selector" role="group" aria-label="Secciones de la compra">'+[['products','Productos'],['delivery','Entrega y pago'],['summary','Resumen']].map(([k,t])=>'<button class="btn" data-tab="'+k+'" aria-selected="'+(tab===k)+'">'+t+'</button>').join('')+'</div><button class="btn ep-review-button" data-next>Ver resumen</button></header><nav class="ep-tabs ep-totals"><div class="ep-nav-total ep-split-totals" data-agreed-total></div></nav><main class="ep-body">'+body+'</main><footer class="ep-foot '+(stockOnly?'ep-stock-foot':'')+'"><span role="status">'+esc(status)+'</span><div class="ep-profit" data-profit></div><div class="ep-foot-actions"><button class="btn btn-primary" data-save aria-live="polite">Guardar preparación</button>'+(tab==='summary'&&!frozen?'<button class="btn btn-primary" data-confirm '+(!s.complete?'disabled':'')+'>'+(ctx.joint?'Finalizar':'Cerrar compra')+'</button>':'')+'</div></footer>';
      for(const field of ['requestedQty','qty'])for(const input of frame.querySelectorAll('[data-field='+field+']'))root.SVInventoryBalance?.limitInput(input);
      if(!frame.querySelector('[data-order-tools]')){const tools=document.createElement('div');tools.className='ep-body-tools';tools.dataset.orderTools='';const switchRow=frame.querySelector('.ep-view-switch');if(switchRow)switchRow.append(tools);else frame.querySelector('.ep-body').prepend(tools);}
      if(root.SVPurchaseOrderExport)root.SVPurchaseOrderExport.mount(frame.querySelector('[data-order-tools]'),{isCurrent:()=>el.isConnected&&String(root.currentUserUid||'')===owner&&!!root.permisoModulo?.('balancecompra'),getOrder:()=>orderForExport(d,'Pedido de compra'+(ctx.saleId?' · '+ctx.saleId:''),ctx.catalog)});
      const actions=frame.querySelector('.ep-foot-actions');
      function actionButton(label,attr){
        const button=document.createElement('button');button.type='button';button.className='btn';button.textContent=label;
        button.setAttribute(attr,'');actions.appendChild(button);
      }
      // El cierre nuevo es una única acción del resumen; los históricos no se reaplican.
      if(!readOnly&&typeof ctx.resolvePending==='function')actionButton('Verificar guardado','data-purchase-recovery');
      refreshAmounts();
      if(tab==='summary')root.SisVentas?.prepareResizablePage?.(frame);

      if(tab==='products'&&!frozen&&root.SVPurchasePDF){pdfUI=root.SVPurchasePDF.mount({host:el,toolbar:frame.querySelector('[data-product-toolbar]'),currencyAware:true,isCurrent:current,rows:()=>pdfRows(d),apply:applyPDF});}
      frame.querySelector('.ep-body').scrollTop=scroll;
      if(frozen){frame.querySelector('[data-apply-exterior]')?.remove();frame.querySelector('[data-save]')?.remove();frame.querySelector('[data-confirm]')?.remove();actionButton('Ver órdenes','data-orders');frame.querySelectorAll('input,select,[data-accept],[data-remove],[data-add],[data-all-exterior],[data-search-modal],.sv-product-scan-button').forEach(c=>c.disabled=true);}
      refreshSaveState();return s;
    }
    function refreshAmounts(){
      frame.querySelectorAll('[data-local-saving]').forEach(node=>{const r=rowFor(node.dataset.localSaving),value=productSavingUSD(r,d.parameters.usd,purchaseQuantity(r),ctx.catalog);const ref=r.localReference||currentLocalReference(productProviders(r,ctx.catalog),Date.now(),'');node.textContent=value===null?(r.method==='exterior'&&purchaseQuantity(r)>0?'Comparación local pendiente':''):'Local USD '+money(Number(ref.amount)/Number(d.parameters.usd))+' /u · '+(value<0?'Mayor costo USD ':'Ahorro USD ')+money(Math.abs(value))+' · sin logística';node.style.color=value===null?'':value<0?'var(--red)':'var(--green)';});
      const expensesNode=frame.querySelector('[data-expenses-total]');if(expensesNode){const value=d.chosen==='remote'?remoteTotal(d.parameters):d.parameters.tripTotalARS;expensesNode.textContent=valid(value)?'$ '+money(value):'Pendiente';}
      const totals=agreedSummary(d);
      const differenceLabel=(amount,currency)=>amount>0?'Ahorrás '+currency+' '+money(amount):amount<0?'Aumento '+currency+' '+money(-amount):'Sin diferencia · '+currency;
      frame.querySelectorAll('[data-price-difference]').forEach(node=>{const value=priceDifference(rowFor(node.dataset.priceDifference));node.textContent=value?'Original '+value.currency+' '+money(value.original)+' → Acordado '+money(value.agreed)+' · '+differenceLabel(value.difference,value.currency):'Sin referencia comparable';node.style.color=value?.difference>0?'var(--green,#73dcb2)':value?.difference<0?'var(--amber,#e5b83b)':'var(--text3)';});
      frame.querySelectorAll('[data-quantity-status]').forEach(node=>{
        const r=rowFor(node.dataset.quantityStatus),needed=num(r.needed),stock=r.method==='stock'?needed:num(r.existing),qty=r.method==='stock'?0:r.requestedQty==null?quantityRemaining(needed,stock):num(r.requestedQty);
        const fmt=n=>n.toLocaleString('es-AR');
        node.textContent='Venta '+fmt(needed)+' · A comprar '+fmt(qty)+' · Del stock '+fmt(stock)+(Money.quantitySum([qty,stock])<needed?' · Sin nueva compra '+fmt(Money.quantitySum([needed,-qty,-stock])):Money.quantitySum([qty,stock])>needed?' · Para stock '+fmt(Money.quantitySum([qty,stock,-needed])):'');
        node.style.color='var(--text3)';
      });
      frame.querySelectorAll('[data-line-total]').forEach(node=>{
        const r=rowFor(node.dataset.lineTotal),qty=r.destination==='stock'?num(r.qty):r.method==='stock'?0:r.requestedQty==null?quantityRemaining(r.needed,r.existing):num(r.requestedQty);
        node.textContent=valid(r.agreed)?(r.method==='exterior'?'USD ':'ARS ')+money(qty*num(r.agreed)):'Pendiente';
      });
      frame.querySelectorAll('[data-unit-equivalent],[data-total-equivalent]').forEach(node=>{
        const total=node.hasAttribute('data-total-equivalent'),r=rowFor(total?node.dataset.totalEquivalent:node.dataset.unitEquivalent);
        const qty=r.destination==='stock'?num(r.qty):r.method==='stock'?0:r.requestedQty==null?quantityRemaining(r.needed,r.existing):num(r.requestedQty);
        node.textContent=valid(r.agreed)?equivalentHTML(num(r.agreed)*(total?qty:1),r.method==='exterior'?'USD':'ARS'):'';
      });
      const header=frame.querySelector('[data-agreed-total]'),footer=frame.querySelector('[data-profit]');
      const differences=priceDifferenceTotals(d),comparison=document.createElement('small');comparison.setAttribute('data-price-difference-total','');comparison.style.display='block';comparison.textContent=[differences.USD?differenceLabel(differences.USD,'USD'):'',differences.ARS?differenceLabel(differences.ARS,'ARS'):''].filter(Boolean).join(' · ');if(comparison.textContent)comparison.textContent='Diferencia con el precio inicial: '+comparison.textContent;else comparison.textContent='Sin diferencia con los precios iniciales';if(differences.missing)comparison.textContent+=' · '+differences.missing+' productos sin precio inicial';
      if(header){const split=separatedTotals(d);header.innerHTML=[['exterior','Exterior'],['local','Local']].map(([key,label])=>{const value=split[key];return '<div class="ep-head-total" data-purchase-total="'+key+'"><span class="ep-total-caption">Productos · '+label+(value.missing?' · parcial':'')+'<strong>'+(value.ars===null?'Sin cotización':'$ '+money(value.ars))+'</strong><small class="ep-head-currencies"><span>USD '+(value.usd===null?'—':money(value.usd))+'</span><span>USDT '+(value.usdt===null?'sin cotización':money(value.usdt))+'</span></small></span>'+(value.missing?'<small>Faltan precios acordados</small>':'')+'</div>';}).join('');const rate=num(d.parameters.usd),token=num(d.parameters.usdt),ars=rate||differences.USD===0?differences.ARS+differences.USD*rate:null,usd=rate?differences.USD+differences.ARS/rate:differences.ARS===0?differences.USD:null,usdt=token&&ars!==null?ars/token:null;const saving=document.createElement('div');saving.className='ep-head-total ep-saving-total';saving.innerHTML='<span class="ep-total-caption">'+(ars!==null&&ars<0?'Mayor costo acordado':'Ahorro acordado')+(differences.missing?' · parcial':'')+'<strong style="color:var(--'+(ars!==null&&ars<0?'amber':'green')+')">'+(ars===null?'Sin cotización':'$ '+money(ars))+'</strong><small class="ep-head-currencies"><span>USD '+(usd===null?'—':money(usd))+'</span><span>USDT '+(usdt===null?'sin cotización':money(usdt))+'</span></small></span>';header.insertBefore(saving,header.children[1]||null);}
      const equivalents=value=>'<small>USD '+(num(d.parameters.usd)?money(value/num(d.parameters.usd)):'—')+' · USDT '+(num(d.parameters.usdt)?money(value/num(d.parameters.usdt)):'—')+'</small>';
      if(footer&&stockOnly){const estimate=frozen&&ctx.saved?.result?ctx.saved:reviewedPreview();footer.innerHTML='<span>'+(estimate.pending?.length?'Subtotal calculado':'Total del pedido')+'<strong>$ '+money(estimate.result.orderTotal)+'</strong>'+equivalents(estimate.result.orderTotal)+'</span>';const details=document.createElement('small');details.setAttribute('data-order-cost-note','');details.textContent=estimate.pending?.length?estimate.pending[0]:'Productos + $ '+money(estimate.result.logistics)+' de gastos';const aside=document.createElement('div');aside.className='ep-cost-explanation';aside.append(comparison,details);footer.appendChild(aside);return;}
      if(footer)footer.innerHTML='<span>Ganancia anterior<strong>$ '+money(totals.before)+'</strong>'+equivalents(totals.before)+'</span><span class="ep-profit-arrow" aria-label="cambia a">→</span><span>Ganancia con cambios · sin logística'+(totals.missing?' · parcial':'')+'<strong>$ '+(totals.missing?'Pendiente':money(totals.after))+'</strong>'+(totals.missing?'':equivalents(totals.after))+'</span>';
      if(footer)footer.appendChild(comparison);
    }
    function refreshRates(){if(frozen||d.parameters.usdtExchange==='manual')return;const value=ctx.rates?.().usdt;if(num(value)>0){const wasClean=editState()===cleanState;d.parameters.usdt=value;if(wasClean)cleanState=editState();refreshAmounts();refreshSaveState();}}
    document.addEventListener('sisventas:usdt-quote',refreshRates);
    frame.addEventListener('focusout',e=>{
      const t=e.target;
      if(!t.dataset.item||!['requestedQty','qty'].includes(t.dataset.field))return;
      if(['',',','.'].includes(t.value))t.value=String(purchaseQuantity(rowFor(t.dataset.item))).replace('.',',');
    });
    frame.addEventListener('input',e=>{
      const t=e.target;if(busy||frozen||blocked())return;
      if(t.dataset.param){d.parameters[t.dataset.param]=t.value;if(t.dataset.param==='foodTotal')delete d.parameters.food;if(travelKeys.includes(t.dataset.param)){d.parameters.tripDetailsVersion=2;d.parameters.tripTotalARS=tripTotal(d.parameters);const total=frame.querySelector('[data-param=tripTotalARS]');if(total)total.value=d.parameters.tripTotalARS;const hotel=frame.querySelector('[data-hotel-total]'),food=frame.querySelector('[data-food-daily]');if(hotel)hotel.value=hotelTotal(d.parameters);if(food)food.value=valid(foodTotal(d.parameters))&&num(d.parameters.days)>0?Math.round(foodTotal(d.parameters)/num(d.parameters.days)*100)/100:'';}else if(t.dataset.param==='tripTotalARS')delete d.parameters.tripDetailsVersion;if(t.dataset.param==='usd')d.parameters.usdMode='manual';if(t.dataset.param==='usdt')d.parameters.usdtExchange='manual';status='';refreshAmounts();refreshSaveState();return;}
      if(!t.dataset.item)return;
      const field=t.dataset.field;if(!['agreed','requestedQty','qty'].includes(field))return;
      const row=rowFor(t.dataset.item);
      let value=t.value;
      if(field!=='agreed'){
        if(value===''||value===','||value==='.')return;
        if(!/^\d*(?:[,.]\d{0,2})?$/.test(value)){t.value=String(purchaseQuantity(row));return;}
        value=value.replace(',','.');
      }
      row[field]=value;if(field==='agreed')row.manualPrice=true;dirty=true;status='';refreshAmounts();
      frame.querySelector('[role=status]').textContent='';refreshSaveState();
    });
    async function applyPDF(changes,doc){
      if(gatherPending)throw Error(ctx.gatherReview);
      if(blocked())throw Error('Esperá a que se actualicen los vínculos antes de guardar.');
      if(busy||frozen||ctx.isClosed?.()||!current())throw Error('La sesión o la compra cambió. Volvé a abrirla.');
      if(d.saved.importHistory?.some(entry=>entry.documentId===doc.id))throw Error('Este comprobante ya fue aplicado a la preparación. Los precios se conservan.');
      const next=revisePDF(d,changes),snapshot=Object.assign({},d.saved,calculateDraft(next),{updatedAt:Date.now(),updatedBy:root.currentUser||''});delete snapshot.hasForeign;
      snapshot.importHistory=[...(d.saved.importHistory||[]),{documentId:doc.id,name:doc.name,at:Date.now(),by:owner,changes}];
      busy=true;const locked=Array.from(frame.querySelectorAll('input,select,button')).map(c=>[c,c.disabled]);locked.forEach(([c])=>c.disabled=true);
      try{const persisted=await ctx.saveDraft({...snapshot,pdfImport:doc});if(!current())return;
        d.rows=next.rows;d.extras=next.extras;d.saved=copy(persisted?.version===6?persisted:snapshot);cleanState=editState();dirty=false;status='Precios revisados y comprobante guardados. La compra no fue confirmada.';
      }finally{busy=false;locked.forEach(([c,disabled])=>{if(c.isConnected)c.disabled=disabled;});if(current()&&ownRecovery())render();}
      render();
    }
    function draftSnapshot(review){
      const snapshot={...d.saved,...review,updatedAt:Date.now(),updatedBy:root.currentUser||''};
      delete snapshot.hasForeign;
      return snapshot;
    }
    async function saveDraft(snapshot){
      const persisted=await ctx.saveDraft(snapshot);
      if(!current())return false;
      d.saved=copy(persisted?.version===6?persisted:snapshot);gatherPending=false;cleanState=editState();dirty=false;
      return true;
    }
    function refreshAfterAction(selector){
      busy=false;
      if(!current())return;
      render();
      if(document.activeElement===document.body||el.contains(document.activeElement)){
        const button=frame.querySelector(selector);
        (button&&!button.hidden&&!button.disabled?button:frame.querySelector('[data-close]'))?.focus({preventScroll:true});
      }
    }
    async function save(confirm){
      if(blocked()){if(ctx.direct===true&&recoveryUnavailable())status='La verificación del guardado no está disponible. Recargá antes de continuar.';refreshSaveState();return;}
      if(busy||frozen||(confirm&&gatherPending)||(!confirm&&!gatherPending&&editState()===cleanState))return;
      status='';const review=render();
      if(confirm&&!review.complete)return;
      if(ctx.isClosed?.()||!current()){root.notify?.('La sesión o la compra cambió. Volvé a abrirla.');return;}
      const snapshot=draftSnapshot(review);
      busy=true;render();
      try{
        if(confirm){
          const foreign=[...(snapshot.rows||[]),...(snapshot.extras||[])].filter(r=>r.method==='exterior'&&num(r.qty)>0);
          if(foreign.some(r=>!r.providerKey||!(num(r.agreed)>0))||(foreign.length&&!(num(snapshot.parameters.usd)>0)))throw Error('Completá proveedor, precio acordado y cotización de los productos del exterior.');
        }
        if(confirm){
          if(typeof ctx.closeExteriorPurchase!=='function')throw Error('El cierre de compra todavía no está disponible.');
          if(ctx.direct===true){if(typeof ctx.reviewClose!=='function')throw Error('Falta revisar el alcance del cierre.');const count=ctx.reviewClose(snapshot);if(count?.overLimit)throw Error('La compra requiere '+count.records+' registros y el máximo es '+count.maxRecords+'. Dividí la compra antes de cerrarla.');}
          if(await root.svConfirm?.((ctx.joint?'¿Finalizar la compra por ARS ':'¿Cerrar la compra por ARS ')+money(snapshot.result.orderTotal)+'? Se registrará la mercadería comprada y recibida, se aplicarán los costos y se cerrará todo en una sola operación.')!==true)return;
          if(!current()||ctx.isClosed?.()||blocked())return;
          const result=await ctx.closeExteriorPurchase(snapshot);
          if(current()&&result?.committed===true&&result.projected===true)close(true);
          else if(result!==false)throw Error('No se confirmó el cierre. Conservá esta preparación y verificá la misma operación.');
        }else if(await saveDraft(snapshot))status='Preparación guardada. Los costos calculados son una vista previa; la venta y el stock se conservan.';
      }catch(error){status=root.SVGuardedWrites?.errorMessage(error)||error.message;}
      finally{refreshAfterAction(confirm?'[data-confirm]':'[data-save]');}
    }
    async function preparationAction(action){
      if(readOnly)return;const recovering=action==='recover';
      if(busy||!current()||(!recovering&&blocked()))return;
      if(recovering&&!ownRecovery())return;
      if(action==='close'&&!mayClosePurchase())return;
      busy=true;status=recovering?'Verificando guardado…':action==='close'?'Cerrando compra…':'';render();
      try{
        if(recovering){
          const result=await ctx.resolvePending();
          if(!current())return;
          if(ctx.direct===true&&result?.committed===true&&result.projected===true){
            if(result.kind==='exterior-draft-save'){
              const saved=result.simulator;if(!saved||saved.version!==6)throw Error('Falta verificar el contenido del borrador confirmado.');
              d.saved=copy(saved);d.rows=copy(saved.rows||[]);d.extras=copy(saved.extras||[]);d.parameters=copy(saved.parameters||{});d.chosen=saved.previewChoice||saved.chosen;
              ctx.saved=copy(saved);ctx.documents=Object.assign({},ctx.documents||{},result.documents||{});cleanState=editState();dirty=false;reopenRequired=false;status='Preparación guardada y verificada. La venta y el stock se conservaron.';
            }else if(['exterior-close','exterior-draft-discard'].includes(result.kind)){if(result.kind==='exterior-close')purchaseClosed=true;close(true);}
            else throw Error('El intento confirmado no corresponde a esta preparación.');
          }else if(ctx.direct===true&&result?.pending===false){
            reopenRequired=true;status='No hay un intento local pendiente. Volvé a abrir la preparación para verificar su estado.';
          }else if(result?.committed===true){
            reopenRequired=true;status='Guardado confirmado. Volvé a abrir la compra para ver su estado.';
          }else if(result?.committed===false)status='No se realizó el guardado. Podés revisar los datos y guardar.';
          else throw Error('No se pudo verificar todavía el guardado.');
        }else{
          throw Error('Las compras anteriores se consultan sin volver a aplicar sus valores.');
        }
      }catch(error){status=root.SVGuardedWrites?.errorMessage(error)||error.message;}
      finally{refreshAfterAction(recovering?'[data-purchase-recovery]':'[data-reconcile]');}
    }
    function close(force){if(busy&&!force)return;if(!force&&dirty&&!root.confirm('Hay cambios sin guardar. ¿Salir de la preparación?'))return;closed=true;extraPicker?.close();const stop=projectionStop;projectionStop=null;try{stop?.();}catch{}if(activePreparation?.element===el)activePreparation=null;root.SVProductCodeSearch?.close();pdfUI?.destroy();pdfUI=null;el.remove();document.removeEventListener('sisventas:usdt-quote',refreshRates);document.removeEventListener('sisventas:session-ended',sessionEnded);document.removeEventListener('sisventas:session-changed',sessionEnded);document.removeEventListener('sisventas:role-changed',sessionEnded);document.removeEventListener('keydown',onEscape);if(priorFocus?.isConnected)priorFocus.focus();}
    let productSheet=null;
    function returnFromProduct(){
      if(!productSheet)return false;
      const sheet=productSheet;productSheet=null;
      root.removeEventListener('popstate',sheet.back,true);root.removeEventListener('hashchange',sheet.back,true);
      sheet.nodes.forEach(({node,marker,style})=>{marker.replaceWith(node);if(style===null)node.removeAttribute('style');else node.setAttribute('style',style);});
      sheet.host.remove();el.style.display='';api.returnFromProduct=null;
      if(sheet.focus?.isConnected)sheet.focus.focus();
      return true;
    }
    function openProductSheet(row){
      if(productSheet||!root.permisoModulo?.('productos'))return;
      const product=Object.values(root.prodData||{}).find(p=>String(p.fbKey||p.id)===String(row.productKey)||String(p.codigo)===String(row.code));
      const views=['prod-detail-view','prod-form-view'].map(id=>document.getElementById(id));
      if(!product||views.some(n=>!n)||typeof root.verProducto!=='function'){root.notify?.('No se encontró la ficha del producto.');return;}
      const host=document.createElement('section');host.setAttribute('role','dialog');host.setAttribute('aria-modal','true');host.setAttribute('aria-label','Ficha del producto de la compra');host.dataset.svEscapeOwner='';
      host.style.cssText='position:fixed;inset:0;z-index:11001;overflow:auto;background:var(--bg);color:var(--text);padding:20px';
      host.innerHTML='<style>[aria-label="Ficha del producto de la compra"] *{overscroll-behavior:auto!important}[aria-label="Ficha del producto de la compra"]{overscroll-behavior:contain}[aria-label="Ficha del producto de la compra"] #pf-anterior,[aria-label="Ficha del producto de la compra"] #pf-siguiente{display:none!important}</style>';
      const focus=document.activeElement;
      const nodes=views.map(node=>{const marker=document.createComment('retorno preparación');node.before(marker);const style=node.getAttribute('style');host.appendChild(node);return {node,marker,style};});
      const url=root.location.href;
      const leave=()=>{if(views[1].style.display!=='none')root.cerrarFormProducto();else root.cerrarDetalleProducto();};
      const back=e=>{e.stopImmediatePropagation();root.history.replaceState(root.history.state,'',url);leave();};
      productSheet={host,nodes,focus,back};api.returnFromProduct=returnFromProduct;
      root.addEventListener('popstate',back,true);root.addEventListener('hashchange',back,true);
      host.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();leave();}});
      el.style.display='none';document.body.appendChild(host);
      try{root.verProducto(product.fbKey||product.id);host.querySelector('button')?.focus();}catch(e){returnFromProduct();root.notify?.('No se pudo abrir la ficha del producto.');}
    }
    function onEscape(event){if(document.querySelector('dialog[data-count-reader][open]')||!el.isConnected||productSheet||extraPicker||document.querySelector('dialog[data-purchase-gather][open]')||el.querySelector('dialog[open]')||document.querySelector('dialog[data-sv-camera][open]'))return;if(event.key==='Escape'){const disclosure=el.querySelector('.sv-purchase-menu[open],.ep-head-total[open]');if(disclosure){event.preventDefault();event.stopImmediatePropagation();disclosure.open=false;disclosure.querySelector('summary')?.focus();return;}event.preventDefault();event.stopImmediatePropagation();close();}}document.addEventListener('keydown',onEscape);
    function sessionEnded(){returnFromProduct();close(true);}document.addEventListener('sisventas:session-ended',sessionEnded);document.addEventListener('sisventas:session-changed',sessionEnded);document.addEventListener('sisventas:role-changed',sessionEnded);
    frame.addEventListener('click',event=>{
      if(!event.target.closest('[data-scan-count]')||busy||frozen||blocked()||!current())return;
      const items=Array.from(frame.querySelectorAll('input[data-field="qty"],input[data-field="requestedQty"]')).filter(input=>!input.disabled).map(input=>{
        const r=rowFor(input.dataset.item),extra=input.dataset.field==='qty';
        return {input,key:r.productKey,code:r.code||r.productKey,name:r.description,image:input.closest('[data-card-id]')?.querySelector('img')?.getAttribute('src')||r.image||r.imagenUrl,
          whole:extra,min:extra?1:0,info:(extra?'Para stock':'Venta')+' · '+(r.providerName||'')+' · Cantidad '+input.value};
      });
      root.SVCountReader.open({exterior:true,items,valid:()=>current()&&!busy&&!frozen&&!blocked(),apply(item,n){
        const input=item.input;
        if(!frame.contains(input)||input.disabled||rowFor(input.dataset.item).productKey!==item.key)throw Error('Volvé a abrir la línea.');
        input.value=String(n);
        for(const type of ['input','change'])input.dispatchEvent(new Event(type,{bubbles:true}));
      }});
    });
    function rowFor(id){const [kind,index]=id.split(':');return kind==='group'?combinedRow(index.split(',').map(Number)):(kind==='row'?d.rows:d.extras)[Number(index)];}
    frame.addEventListener('click',event=>{
      const button=event.target.closest('[data-purchase-recovery],[data-reconcile]');
      if(!button)return;
      event.stopImmediatePropagation();
      if(button.disabled||button.hidden)return;
      const action=button.hasAttribute('data-purchase-recovery')?'recover':'close';
      void preparationAction(action);
    });
    frame.addEventListener('click',event=>{const button=event.target.closest('[data-exclude-row],[data-restore-row]');if(!button)return;event.stopImmediatePropagation();if(busy||frozen||blocked())return;const restore=button.hasAttribute('data-restore-row'),id=restore?'row:'+button.dataset.restoreRow:button.dataset.excludeRow,row=rowFor(id);row.purchaseExcluded=!restore;dirty=true;status=restore?'Producto incluido nuevamente.':'Producto fuera de esta compra. La venta se conserva.';render();frame.querySelector('[data-exclude-row],[data-remove],[data-restore-row],[data-tab=products]')?.focus({preventScroll:true});});
    frame.addEventListener('click',e=>{const b=e.target.closest('button');if(!b||busy)return;if(blocked()&&!b.hasAttribute('data-close')&&!b.hasAttribute('data-purchase-recovery'))return;if(b.dataset.layout){layout=b.dataset.layout;el.classList.toggle('ep-list',layout==='list');frame.querySelectorAll('[data-layout]').forEach(n=>n.setAttribute('aria-pressed',String(n.dataset.layout===layout)));return;}if(b.dataset.productSheet)return openProductSheet(rowFor(b.dataset.productSheet));if(b.hasAttribute('data-close'))return close();if(b.hasAttribute('data-orders')){close();ctx.openOrders?.();return;}if(b.dataset.tab){tab=b.dataset.tab;render();}if(b.hasAttribute('data-summary-columns')){root.SisVentas?.openColumnPercentEditor?.('exterior-cost-summary-table');return;}if(b.hasAttribute('data-next')){tab='summary';render();}if(b.hasAttribute('data-save'))save(false);if(b.hasAttribute('data-confirm'))save(true);if(b.dataset.accept&&!frozen){const r=rowFor(b.dataset.accept);r.agreed=r.reference.amount;status='';dirty=true;render();}if(b.dataset.remove!==undefined&&!frozen&&e.detail<2){const index=Number(b.dataset.remove);d.extras.splice(index,1);dirty=true;status='Producto quitado del pedido';render();(frame.querySelector('[data-remove="'+Math.min(index,d.extras.length-1)+'"]')||frame.querySelector('[data-search]'))?.focus({preventScroll:true});}if(b.hasAttribute('data-gather-sources')){if(gatherPending||editState()!==cleanState){root.notify?.('Guardá la preparación antes de sumar otros orígenes.');return;}ctx.gatherSources?.(()=>close(true));return;}if(b.dataset.offerRow&&!frozen)return openExtraSearch(b,true,rowFor(b.dataset.offerRow));if(b.hasAttribute('data-search')||b.hasAttribute('data-search-modal'))openExtraSearch(b,b.hasAttribute('data-search-modal'));});
    function productSearchMarkup(){
      const content='<div class="ep-row"><button type="button" class="btn" data-search>Buscar producto</button><button type="button" class="btn" data-search-modal>Ampliar búsqueda</button></div>';
      return stockOnly?'<section class="ep-box" data-add-panel><h3>Agregar productos</h3>'+content+'</section>':'<details class="ep-box" data-add-panel '+(searchExpanded?'open':'')+'><summary>Agregar extras para stock</summary>'+content+'</details>';
    }
    function openExtraSearch(opener,expanded,row,method){
      if(!current()||busy||frozen||blocked())return;
      if(typeof root.abrirSelectorProductoClasico!=='function'){root.notify?.('No se pudo abrir el buscador de productos.');return;}
      const available=()=>current()&&!busy&&!frozen&&!blocked()&&opener.isConnected;
      extraPicker=root.abrirSelectorProductoClasico({consumer:'compra-exterior',opener,expanded,advancedFilters:true,localCatalog:!row,
        onSelectProduct:async productKey=>{
          if(!available())return;
          if(typeof ctx.readCatalogProduct!=='function')throw Error('Recargá para leer el precio actualizado.');
          const product=await ctx.readCatalogProduct(String(productKey));
          if(!available())return;
          if(!product||String(product.key)!==String(productKey))throw Error('No se pudo leer el producto actualizado.');
          const index=(ctx.catalog||[]).findIndex(p=>String(p.key)===String(productKey));
          if(index<0)ctx.catalog.push(product);else ctx.catalog[index]=product;
          const options=product.providers||[],pv=options.find(p=>p.exterior&&p.activo!==false&&p.disponible!==false)||options.find(p=>p.activo!==false&&p.disponible!==false);
          const added={key:'extra-'+Date.now()+'-'+(++extraSequence),productKey:product.key,code:product.code,description:product.description,method:'local',destination:'stock',include:false,qty:1,agreed:'',reference:{amount:0,currency:'ARS'}};
          selectProvider(added,pv);const local=currentLocalReference(options,Date.now(),owner);if(local)added.localReference=local;
          d.extras.push(added);dirty=true;status='Producto agregado · '+d.extras.length+' en el pedido';render();frame.querySelector('[data-search]')?.focus({preventScroll:true});
        },
        getProducts:()=>Object.values(root.prodData||{}).concat(ctx.catalog||[]),
        title:row?'Verificar oferta del producto':stockOnly?'Agregar productos':'Agregar extras para stock',
        captureContext:()=>({allowed:available(),epoch:sessionEpoch??0,uid:owner,role:sessionRole,revision:sessionPermissionRevision??null}),
        getContext:()=>({documentId:ctx.documentId,...(row?{productKey:row.productKey,method:method||row.method}:{})}),
        onClose:()=>{extraPicker=null;},
        onAdd:(_item,line)=>{
          if(!available()||!line)throw Error('La preparación cambió.');
          if(row&&(line.productKey!==row.productKey||line.method!==(method||row.method)||!line.offerKey))throw Error('Elegí una oferta del mismo producto y destino.');
          const capturedAt=Date.now();
          const localReference=line.localReference&&{...line.localReference,capturedAt,capturedBy:owner};
          if(row){
            const {method,include,provider,providerKey,agreed,manualPrice,offerKey,offerLink,offerCode,reference}=line;
            Object.assign(row,{method,include,provider,providerKey,agreed,manualPrice,offerKey,offerLink,offerCode,reference,localReference});
          }else d.extras.push({...line,localReference,key:'extra-'+capturedAt+'-'+(++extraSequence)});
          dirty=true;status=row?'Oferta verificada y aplicada.':'Producto agregado · '+d.extras.length+' en el pedido';
          render();frame.querySelector('[data-search]')?.focus({preventScroll:true});
        }
      });
    }
    async function verifyProvider(control,row,providerKey){
      if(!providerKey||!current()||busy||frozen||blocked())return;
      if(typeof root.verificarSeleccionProductoClasico!=='function'){root.notify?.('No se pudo verificar el proveedor.');return;}
      extraPicker?.close();
      const before=JSON.stringify([row.productKey,row.providerKey,row.method,row.agreed,row.qty,row.requestedQty]),ticket={closed:false,close(){this.closed=true;}};
      const available=()=>!ticket.closed&&extraPicker===ticket&&current()&&!busy&&!frozen&&!blocked()&&JSON.stringify([row.productKey,row.providerKey,row.method,row.agreed,row.qty,row.requestedQty])===before;
      extraPicker=ticket;control.disabled=true;
      try{
        await root.verificarSeleccionProductoClasico({consumer:'compra-exterior',candidate:{productKey:row.productKey,code:row.code||row.productKey,name:row.description||row.code||row.productKey,unit:row.unit||'Unidad',indicativeQuote:null},
          captureContext:()=>({allowed:available(),epoch:sessionEpoch??0,uid:owner,role:sessionRole,revision:sessionPermissionRevision??null}),
          getContext:()=>({documentId:ctx.documentId,productKey:row.productKey,providerKey}),
          onAdd:(_item,line)=>{if(!available()||line.productKey!==row.productKey||line.providerKey!==providerKey)throw Error('El producto o proveedor cambió.');const {method,include,provider,agreed,manualPrice,offerKey,offerLink,offerCode,reference}=line;Object.assign(row,{method,include,provider,providerKey,agreed,manualPrice,offerKey,offerLink,offerCode,reference,localReference:line.localReference&&{...line.localReference,capturedAt:Date.now(),capturedBy:owner}});dirty=true;status='Proveedor actualizado.';render();}
        });
      }finally{ticket.closed=true;if(extraPicker===ticket)extraPicker=null;if(control.isConnected){control.value=row.providerKey||'';control.disabled=false;}}
    }
    frame.addEventListener('change',e=>{const t=e.target;if(busy||frozen||blocked())return;if(!t.dataset.item&&!t.dataset.param&&!t.hasAttribute('data-mode'))return;status='';if(t.dataset.item&&['agreed','requestedQty','qty'].includes(t.dataset.field)){refreshAmounts();refreshSaveState();return;}if(t.dataset.item){const r=rowFor(t.dataset.item),field=t.dataset.field;if(field==='providerKey'){const providerKey=t.value;t.value=r.providerKey||'';void verifyProvider(t,r,providerKey);return;}if(field==='method'){
          const method=t.value;t.value=r.method;
          if(method!=='stock'){openExtraSearch(t,true,r,method);return;}
          delete r.requestedQty;r.method='stock';r.include=false;r.existing=num(r.needed);
        }else r[field]=t.value;if(field==='agreed')r.manualPrice=true;dirty=true;}if(t.dataset.param){d.parameters[t.dataset.param]=t.value;if(t.dataset.param==='usd')d.parameters.usdMode='manual';if(t.dataset.param==='usdt')d.parameters.usdtExchange='manual';dirty=true;refreshAmounts();refreshSaveState();return;}if(t.hasAttribute('data-mode')){d.chosen=t.value;dirty=true;}render();});
    render();refreshRates();if(stockOnly&&!frozen)frame.querySelector('[data-search]')?.focus({preventScroll:true});
    activePreparation={element:el,close:sessionEnded};
    if(observesProjection&&(projectionPending||typeof ctx.watchProjection==='function')){
      try{
        if(typeof ctx.watchProjection!=='function')throw Error('Observador de vínculos no disponible.');
        const stop=ctx.watchProjection(state=>{
          if(closed||!el.isConnected)return;
          if(String(root.currentUserUid||'')!==owner||!root.permisoModulo?.('balancecompra')){sessionEnded();return;}
          const validState=typeof state?.pending==='boolean'&&typeof state?.error==='boolean';
          projectionPending=validState?state.pending:true;projectionError=!validState||state.error;
          refreshSaveState();
        });
        if(typeof stop!=='function')throw Error('Observador de vínculos no disponible.');
        if(closed)stop();else projectionStop=stop;
      }catch{projectionError=true;refreshSaveState();}
    }
  };
})(typeof window!=='undefined'?window:globalThis);
