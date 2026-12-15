(function(root,factory){
  'use strict';
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./commercial-money.v1'),require('./purchase-exterior-close-money.v1'));
  else root.SVPurchaseExteriorClosePlan=factory(root.SVCommercialMoney,root.SVPurchaseExteriorCloseMoney);
})(typeof window==='object'?window:globalThis,function(Money,Quote){
  'use strict';
  const flow='exterior-direct',kind='exterior-close',schema=4,maxRecords=64;
  const key=v=>typeof v==='string'&&/^[-A-Za-z0-9_]{1,160}$/.test(v)&&!['constructor','prototype','__proto__'].includes(v);
  const pathPart=v=>typeof v==='string'&&v.length>0&&v.length<=768&&!/[.#$\[\]\/\u0000-\u001f\u007f]/.test(v)&&!['constructor','prototype','__proto__'].includes(v);
  const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
  const present=v=>v!==undefined&&v!==null;
  const fail=()=>Object.assign(Error('La preparación cambió o requiere revisión antes de cerrar la compra.'),{code:'SV_EXTERIOR_CLOSE_REVIEW'});
  const check=value=>{if(!value)throw fail();};
  const limit=count=>Object.assign(Error('Esta compra necesita '+count+' registros y el máximo es '+maxRecords+'. Separá la preparación antes de cerrar.'),{
    code:'SV_EXTERIOR_CLOSE_LIMIT',recordCount:count,maxRecords
  });
  const providerChanged=()=>Object.assign(Error('Cambió el proveedor acordado. Volvé a revisar la preparación.'),{code:'SV_EXTERIOR_CLOSE_PROVIDER'});
  const copy=v=>structuredClone(v);
  const coords=['productoKey','productoId','pid','fbKeyProducto','productoFbKey','productKey'];
  const knownClosed=['cerrada','ordenada','recibida','cancelada','anulada','eliminada'];
  const emptyOrderIds=value=>!present(value)||Array.isArray(value)&&value.length===0&&Object.keys(value).length===0;
  const hasHistory=v=>!!(v?.compraConfirmacion||v?.aplicacionExteriorId||v?.aplicacionExteriorPendiente||v?.cancelacionExteriorPendiente||
    v?.cancelacionExteriorBloqueo||v?.stockExistenteReservado||v?.simuladorParaguay?.exteriorAppliedAt||
    !emptyOrderIds(v?.ordenesIds)||v?.splitBase||present(v?.splitManifest)||v?.desagrupada||knownClosed.includes(v?.estado));
  const numbers=values=>values.map(v=>{const {n,d}=Quote.decimal(v);return Number(n)/Number(d);});
  const quantityDecimal=value=>{
    check(typeof value!=='string'||value===value.trim()&&/^(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/.test(value));
    return Quote.decimal(value);
  };
  const microUnits=quantity=>quantity.n*(1000000n/quantity.d);
  const unitFields=['costoUnitarioAntesPreparacion','costoCompraAnterior','costoUnitarioPresupuestado','costoUnitarioCompra','costoUnitario','costoCompra'];
  const unitOf=item=>unitFields.map(k=>item[k]).find(v=>present(v)&&v!=='');
  function needsStockCost(item,unit){
    if(!present(unit)||item.comisionCostoHistoricoPendiente===true)return true;
    if(Quote.decimal(unit).n!==0n)return false;
    if(item.costoVersion===1)return false;
    return item.costoOrigen!=='correccion_manual_autorizada'||!present(item.costoUnitarioCompra)||Quote.decimal(item.costoUnitarioCompra).n!==0n;
  }
  const missingStockCost=()=>Object.assign(Error('Falta un costo histórico confirmado para las unidades de stock. Revisá el costo original antes de cerrar.'),{code:'SV_EXTERIOR_CLOSE_HISTORIC_COST'});
  function stockCostProof(existing,originalUnit){
    const quantity=Quote.decimal(existing),unit=Quote.decimal(originalUnit);
    const limit=BigInt(Number.MAX_SAFE_INTEGER);
    const denominator=quantity.d*unit.d;
    const divisor=denominator>=100n?100n:denominator;
    // Rule expressions multiply the original numerators before scaling to cents.
    const numerator=quantity.n*unit.n;
    const numeratorCents=numerator*(100n/divisor);
    if(numeratorCents>limit)throw Object.assign(
      Error('El costo histórico de stock excede la precisión verificable. Revisá las cantidades y el costo antes de cerrar.'),
      {code:'SV_EXTERIOR_CLOSE_STOCK_PRECISION'}
    );
    return {
      stockCostCents:Quote.survivingAtCost(existing,originalUnit),
      originalUnitDecimal:Quote.encode(unit)
    };
  }
  const emptyRefs=value=>!present(value)||(record(value)||Array.isArray(value))&&Object.keys(value).length===0;
  function saleHistory(sale){
    return !emptyRefs(sale.ordenesCompraIds)||!emptyRefs(sale.recepcionesAplicadas)||
      ![undefined,null,'','preparacion'].includes(sale.compraEstado)||present(sale.aplicacionExteriorId)||
      present(sale.conciliacionCompraActualizadaEn)||present(sale.conciliacionCompraActualizadaPor);
  }
  function saleQuantity(item){
    const aliases=['qty','cantidad','cant'].filter(field=>Object.hasOwn(item,field));
    const values=aliases.map(field=>microUnits(quantityDecimal(item[field])));
    check(values.length>0&&values[0]>0n&&values.every(value=>value===values[0]));
    return aliases.map(field=>item[field])[0];
  }
  const matches=(item,product)=>{const ids=coords.map(field=>item[field]).filter(v=>present(v)&&v!=='');return ids.length>0&&ids.every(id=>id===product);};
  const addUnits=(...values)=>Money.quantitySum(values);
  const finiteArray=v=>Array.isArray(v)&&Object.keys(v).length===v.length;
  function codeOf(v){return v.codigo??v.cod;}

  // Mirrors the captured provider link policy used by purchase-material-decisions-plan.
  function safeProviderUrl(value){
   if(typeof value!=='string'||value.length>4096)return '';
   const text=value.trim();
   if(!/^https?:\/\//i.test(text)||/[\u0000-\u001f\u007f]/.test(text))return '';
   try{const url=new URL(text);return url.hostname&&!url.username&&!url.password?text:'';}catch(_){return '';}
  }
  function providerUrlForChoice(material,providerKey){
   if(!providerKey)return '';
   if(material.proveedorKey===providerKey&&Object.hasOwn(material,'proveedorUrl')){
    if(typeof material.proveedorUrl!=='string'||material.proveedorUrl.length>4096)throw providerChanged();
    return material.proveedorUrl;
   }
   const options=Array.isArray(material.proveedores)?material.proveedores.filter(option=>option?.proveedorKey===providerKey):[];
   return options.length===1?safeProviderUrl(options[0].url):'';
  }

  function materialIndex(sources) {
    const index=new Map();
    for(const source of sources){
      check(finiteArray(source.list.items)&&finiteArray(source.sale.items));
      for(const material of source.list.items){
        if(material.esManoDeObra===true)continue;
        const i=Number(material.linea),product=material.productoKey,item=source.sale.items[i];
        check(Number.isSafeInteger(i)&&i>=0&&key(product)&&item&&matches(item,product)&&String(codeOf(item))===String(codeOf(material)));
        const neededDecimal=quantityDecimal(material.cantidadNecesaria);
        check(microUnits(neededDecimal)===microUnits(quantityDecimal(saleQuantity(item))));
        const id=source.id+'/'+i;check(!index.has(id));
        index.set(id,{source,material,item,i,product,neededDecimal});
      }
    }
    return index;
  }
  function originSources(listKey,list,children,sales) {
    const named=list.origen==='conjunta'?list.sources:list.ventaFbKey?[{listId:listKey,ventaFbKey:list.ventaFbKey}]:[];
    check(finiteArray(named)&&(named.length>0||list.origen==='stock_paraguay'));
    const usedLists=new Set(),usedSales=new Set();
    return named.map(source=>{
      const {listId:id,ventaFbKey:saleKey}=source;
      const child=id===listKey?list:children[id],sale=sales[saleKey];
      check(key(id)&&key(saleKey)&&!usedLists.has(id)&&!usedSales.has(saleKey)&&child&&sale&&
        child.ventaFbKey===saleKey&&!hasHistory(child)&&(id===listKey||child.compraConjuntaId===listKey)&&
        (!sale.listaMaterialesId||sale.listaMaterialesId===id)&&!sale.eliminado&&!sale.anulada&&!sale.anulado&&!saleHistory(sale));
      usedLists.add(id);usedSales.add(saleKey);
      return {id,saleKey,list:child,sale};
    });
  }
  function changes(path,before,after,patch,inverse,relative=''){
    if(!present(before)&&!present(after)||typeof before!=='object'&&typeof after!=='object'&&before===after)return;
    const beforeTree=present(before)&&typeof before==='object',afterTree=present(after)&&typeof after==='object';
    if(beforeTree&&afterTree||relative&&(beforeTree&&!present(after)||afterTree&&!present(before))){
      for(const name of new Set([...Object.keys(before??{}),...Object.keys(after??{})])){
        check(pathPart(name));
        changes(path,before?.[name],after?.[name],patch,inverse,relative?relative+'/'+name:name);
      }
      return;
    }
    check(!present(before)||!present(after)||!beforeTree&&!afterTree);
    patch[relative?path+'/'+relative:path]=present(after)?copy(after):null;
    inverse.push({path:relative,present:present(before),...(present(before)?{oldValue:copy(before)}:{})});
  }
  const orderGroup=(sourceId,kind,providerKey)=>[sourceId,kind,providerKey].join('/');
  function businessShape({listKey,list,draft,simulator}){
    check(key(listKey)&&record(list));
    if(list.origen==='stock_paraguay'){
      check(!present(list.ventaFbKey)&&(!present(list.items)||finiteArray(list.items)&&list.items.length===0));
    }
    const snapshot=simulator??draft?.simulator;
    check(snapshot?.version===6&&finiteArray(snapshot.rows)&&finiteArray(snapshot.extras));
    const joint=list.origen==='conjunta';
    check(!joint||finiteArray(list.sources));
    const sourceIds=new Set(joint?list.sources.map(source=>source.listId):list.ventaFbKey?[listKey]:[]);
    check([...sourceIds].every(key)&&(!joint||sourceIds.size===list.sources.length));
    const groups=new Set(),products=new Set();
    for(const [sold,rows]of [[true,snapshot.rows],[false,snapshot.extras]]){
      for(const row of rows){
        check(record(row));
        if(sold&&row.purchaseExcluded===true)continue;
        check(key(row.productKey));
        const qty=quantityDecimal(row.qty),sourceId=sold?(row.sourceListId||listKey):'';
        if(sold)check(sourceIds.has(sourceId));
        if(qty.n===0n){check(sold);continue;}
        products.add(row.productKey);
        check(key(row.providerKey));
        groups.add(orderGroup(sourceId,sold?'venta':'extra_stock',row.providerKey));
      }
    }
    const lists=1+[...sourceIds].filter(id=>id!==listKey).length;
    const count={lists,sales:sourceIds.size,inventory:products.size,orders:groups.size};
    const records=count.lists+count.sales+count.inventory+count.orders;
    return {groups,count:{...count,records,maxRecords,overLimit:records>maxRecords}};
  }
  const countBusinessRecords=input=>businessShape(input).count;
  function orderKeysFor({operationId,...input}){
    check(key(operationId));
    return [...businessShape(input).groups].map((_,index)=>{
      const id='ext_'+operationId+'_'+index;check(key(id));return id;
    });
  }
  function plan({ listKey,list,draft,children={},sales={},inventory={},orders={},providers,simulator,
    expectedDraftRevision,operationId,actorUid,stamp,date }) {
    check(record(list)&&!Object.hasOwn(list,'exteriorDirectDraft')&&key(listKey)&&key(operationId)&&operationId.length>=8&&key(actorUid)&&Number.isSafeInteger(stamp)&&stamp>0&&
      typeof date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&draft?.schema===1&&draft.flow===flow&&draft.status==='draft'&&
      Number.isSafeInteger(expectedDraftRevision)&&expectedDraftRevision>=1&&expectedDraftRevision<Number.MAX_SAFE_INTEGER&&
      expectedDraftRevision===draft.revision&&!hasHistory(list)&&!list.compraConjuntaId&&record(providers));
    const simulation=simulator??draft.simulator;
    check(simulation?.version===6&&simulation.complete===true&&finiteArray(simulation.rows)&&finiteArray(simulation.extras));
    const count=countBusinessRecords({listKey,list,draft,simulator:simulation});
    if(count.overLimit)throw limit(count.records);
    const sources=originSources(listKey,list,children,sales),materials=materialIndex(sources);
    const byId=new Map(sources.map(source=>[source.id,source]));
    const quote=Quote.quote(simulation);
    const costs=new Map(quote.rows.map(row=>[row.source+'/'+row.index,row]));
    const stockDeltas=new Map(),groups=new Map(),seen=new Set(),nextSales=new Map(),lineProof=[];
    for(const source of sources)nextSales.set(source.id,copy(source.sale));

    function stock(product){
      if(!stockDeltas.has(product))stockDeltas.set(product,{received:0,extra:0,extraCosts:[]});
      return stockDeltas.get(product);
    }
    function agreement(r,c){
      const provider=providers[r.providerKey];
      check(c&&key(r.providerKey));
      if(!record(provider)||provider.activo===false||typeof r.provider!=='string'||!r.provider.trim()||provider.nombre!==r.provider)throw providerChanged();
      const quantity=Quote.decoded(c.units),unit=c.landedCents/100/quantity;
      check(Number.isFinite(unit)&&unit>0);
      return {providerName:r.provider,quantity,unit,cents:c.landedCents};
    }
    function addOrder(source,product,label,qty,c,r,baseline,sourceLine){
      const agreed=agreement(r,c),kind=source?'venta':'extra_stock',groupKey=orderGroup(source?.id||'',kind,r.providerKey);
      const group=groups.get(groupKey)||{source,kind,providerKey:r.providerKey,provider:agreed.providerName,items:[],cents:[]};
      const item={productoKey:product,codigo:String(codeOf(label)),descripcion:String(label.descripcion||label.description||''),
        unidad:label.unidad||'Unidad',cantidadOrdenada:qty,cantidadRecibida:qty,cantidadCostoReal:qty,costoUnitario:agreed.unit,
        costoUnitarioPresupuestado:agreed.unit,costoRealAcumulado:agreed.cents/100,costoUnitarioReal:agreed.unit,ultimoCostoReal:agreed.unit,
        proveedorFinal:agreed.providerName,proveedorFinalKey:r.providerKey,subtotal:agreed.cents/100,destino:source?'venta':'stock'};
      if(source){
        Object.assign(item,{sourceLine,sourceSaleQty:baseline.needed,sourceOriginalUnit:baseline.unit});
        const providerUrl=providerUrlForChoice(label,r.providerKey);
        if(providerUrl)item.proveedorUrl=providerUrl;
      }
      group.items.push(item);group.cents.push(agreed.cents);groups.set(groupKey,group);
      return {groupKey,agreed};
    }
    for(const [index,r]of simulation.rows.entries()){
      const sourceId=r.sourceListId||(sources.length===1?sources[0].id:'');
      const source=byId.get(sourceId),lineText=String(r.sourceLine??'');
      const slot=/^\d+$/.test(lineText)?Number(lineText):lineText.startsWith(sourceId+':')&&/^\d+$/.test(lineText.slice(sourceId.length+1))?Number(lineText.slice(sourceId.length+1)):-1;
      const id=sourceId+'/'+slot,resolved=materials.get(id);
      check(source&&resolved&&!seen.has(id)&&resolved.product===r.productKey&&String(codeOf(resolved.item))===String(r.code));
      seen.add(id);
      if(r.purchaseExcluded===true){
        check([r.qty??0,r.existing??0].every(value=>quantityDecimal(value).n===0n));
        lineProof.push({index,sourceListId:sourceId,ventaKey:source.saleKey,lineIndex:slot,productKey:r.productKey,excluded:true});
        continue;
      }
      check(resolved.material.incluir!==false);
      const existingDecimal=quantityDecimal(r.existing),receivedDecimal=quantityDecimal(r.qty),neededDecimal=quantityDecimal(r.needed);
      const [existing,received,needed]=[existingDecimal,receivedDecimal,neededDecimal].map(Quote.decoded);
      const neededUnits=microUnits(neededDecimal);
      check(neededUnits===microUnits(resolved.neededDecimal)&&neededUnits>0n&&microUnits(existingDecimal)<=neededUnits&&
        ['stock','local','exterior'].includes(r.method)&&(r.method!=='stock'||received===0)&&
        !(Number(resolved.item.cantidadCompraReal||0)>0||resolved.item.compraExteriorAplicada||resolved.item.preparacionCompra));
      const inv=stock(resolved.product);
      inv.received=addUnits(inv.received,received);
      const line={index,sourceListId:sourceId,ventaKey:source.saleKey,lineIndex:slot,productKey:r.productKey,existing,received,
        existingDecimal:Quote.encode(existingDecimal),receivedDecimal:Quote.encode(receivedDecimal),neededDecimal:Quote.encode(neededDecimal)};
      if(received>0){
        const historic=unitOf(resolved.item);
        // The receipt owns the whole lot. Only the sold portion changes the sale cost.
        const purchased=microUnits(receivedDecimal),capacity=neededUnits-microUnits(existingDecimal);
        const applied=purchased<capacity?purchased:capacity;
        const historicalQty=Number(neededUnits-applied)/1e6,appliedQty=Number(applied)/1e6;
        if(historicalQty>0&&needsStockCost(resolved.item,historic))throw missingStockCost();
        check(present(historic));
        const [baseline]=numbers([historic]),c=costs.get('sale/'+index);
        const {groupKey,agreed}=addOrder(source,resolved.product,resolved.material,received,c,r,{unit:baseline,needed},slot);
        const stockCost=stockCostProof(applied===capacity?r.existing:historicalQty,historic);
        const saleCents=Number((2n*BigInt(agreed.cents)*applied+purchased)/(2n*purchased));
        if(purchased!==capacity){
          Object.assign(line,{appliedQty,historicalQty,saleCents,surplusQty:Number(purchased-applied)/1e6,surplusCents:agreed.cents-saleCents});
          if(purchased>applied)inv.extraCosts.push({groupKey,cents:line.surplusCents,quantity:line.surplusQty});
        }
        const total=Money.sum([stockCost.stockCostCents/100,saleCents/100]);
        const next=nextSales.get(sourceId).items[slot];
        Object.assign(next,{costoUnitarioAntesPreparacion:resolved.item.costoUnitarioAntesPreparacion??historic,
          preparacionCompra:{cantidadStock:existing,costoStockUnitario:baseline,cantidadComprar:appliedQty,costoCompraUnitario:agreed.unit},
          costoTotalCompra:total,costoUnitarioCompra:Money.quotient(total,needed),costoVersion:1,cantidadCompraReal:appliedQty,costoRealCompraAcumulado:saleCents/100,
          ultimoCostoCompraReal:agreed.unit,proveedorCompra:agreed.providerName,proveedorCompraKey:r.providerKey,
          proveedorCompraReal:agreed.providerName,proveedorCompraRealKey:r.providerKey,origenCompra:r.method==='exterior'?'Exterior':'Local',
          precioAcordadoCompra:Quote.decoded(c.unitPriceBase),monedaCompra:r.method==='exterior'?'USD':'ARS',cotizacionCompra:r.method==='exterior'?Quote.decoded(quote.fx):1});
        if(r.method==='exterior')next.compraExteriorAplicada={origen:'recepcion',proveedor:agreed.providerName,proveedorKey:r.providerKey,
          cantidad:appliedQty,cantidadStock:existing,cantidadPendiente:0,precioUnitarioUSD:Quote.decoded(c.unitPriceBase),cotizacion:Quote.decoded(quote.fx)};
        Object.assign(line,{groupKey,quoteSlot:c.slot,lotCents:agreed.cents,...stockCost});
      }
      lineProof.push(line);
    }
    for(const [id,entry]of materials){
      if(seen.has(id))continue;
      check(entry.material.incluir===false);
      lineProof.push({
        sourceListId:entry.source.id,ventaKey:entry.source.saleKey,lineIndex:entry.i,productKey:entry.product,excluded:true
      });
    }
    for(const [index,r]of simulation.extras.entries()){
      check(key(r.productKey)&&r.purchaseExcluded!==true&&present(r.code));
      const c=costs.get('stock/'+index),agreed=agreement(r,c),product=r.productKey;
      const {groupKey}=addOrder(null,product,{...r,codigo:r.code},agreed.quantity,c,r);
      const inv=stock(product);
      inv.extra=addUnits(inv.extra,agreed.quantity);inv.extraCosts.push({groupKey,cents:agreed.cents,quantity:agreed.quantity});
      lineProof.push({extraIndex:index,productKey:product,received:agreed.quantity,groupKey,quoteSlot:c.slot,lotCents:agreed.cents,
        receivedDecimal:Quote.encode(quantityDecimal(r.qty))});
    }
    check(stockDeltas.size>0);
    const records=[],orderKeys=new Map(),orderIdsByList=new Map(),totalOrders=[];
    const append=(path,before,after)=>records.push({path,before,after});
    for(const [groupKey,group]of groups){
      const id='ext_'+operationId+'_'+orderKeys.size;
      check(key(id)&&Object.hasOwn(orders,id)&&orders[id]===null);
      orderKeys.set(groupKey,id);totalOrders.push(id);
      const total=Money.sum(group.cents.map(c=>c/100));
      const after={numero:id,origen:group.kind,listaMaterialesId:listKey,proveedorKey:group.providerKey,proveedor:group.provider,
        items:group.items,estado:'recibida',fecha:date,ts:stamp,recibidoEn:stamp,usuario:actorUid,moneda:'ARS',total,monto:total,
        totalRealRecibido:total,totalPresupuestadoRecibido:total,diferenciaCompra:0,proveedorFinalResumen:group.provider,
        recepciones:[{id:operationId,ts:stamp,usuario:actorUid,items:group.items.map((item,index)=>({index,cantidad:item.cantidadRecibida,costoUnitarioReal:item.costoUnitarioReal,proveedor:group.provider,proveedorKey:group.providerKey}))}]};
      if(group.source){
        Object.assign(after,{ventaFbKey:group.source.saleKey,ventaId:group.source.sale.id||'',cliente:group.source.sale.cliente||'',listaOrigenId:group.source.id});
        const ids=orderIdsByList.get(group.source.id)||[];ids.push(id);orderIdsByList.set(group.source.id,ids);
      }
      append('sisventas/ordenes/'+id,null,after);
    }
    for(const [product,delta]of stockDeltas){
      check(Object.hasOwn(inventory,product));
      const received=addUnits(delta.received,delta.extra);
      if(received===0)continue;
      const before=inventory[product],current=before??{general:0};
      check(record(current)&&!['reservado','consumido','asignaciones','rendicionesOT'].some(field=>Object.hasOwn(current,field))&&!current.operaciones?.[operationId]);
      check(before===null||Number.isSafeInteger(current.stockFlowRevision)&&current.stockFlowRevision>=0&&current.stockFlowRevision<Number.MAX_SAFE_INTEGER);
      const [general]=numbers([current.general]);
      const next=copy(current);
      next.general=addUnits(general,received);
      next.stockFlowRevision=(before===null?0:current.stockFlowRevision)+1;
      if(delta.extraCosts.length){
        const latest=delta.extraCosts.at(-1),id=orderKeys.get(latest.groupKey);
        // Preserve the existing stock-reference convention, tied to one actual receipt.
        const referenceRows=delta.extraCosts.filter(row=>row.groupKey===latest.groupKey);
        next.costoReferenciaStock={unit:Money.sum(referenceRows.map(row=>row.cents/100))/addUnits(...referenceRows.map(row=>row.quantity)),
          order:id,number:id,stamp,receipt:operationId,basis:'costo_final_con_gastos'};
      }
      append('sisventas/inventario_operativo/'+product,before,next);
    }
    const updated=new Set(lineProof.filter(r=>r.ventaKey&&r.received>0).map(r=>r.sourceListId));
    for(const source of sources){
      const after=nextSales.get(source.id),ids=orderIdsByList.get(source.id)||[];
      if(updated.has(source.id)){
        const total=Money.sum(after.items.map(item=>{
          if(present(item.costoTotalCompra)){Quote.decimal(item.costoTotalCompra);return item.costoTotalCompra;}
          const historic=unitOf(item);check(present(historic));
          return Quote.survivingAtCost(saleQuantity(item),historic)/100;
        }));
        const [subtotal]=numbers([after.subtotal??0]);
        let base=subtotal;
        if(!base){
          const [gross,tax]=numbers([after.total??after.totalVenta,after.conIva===false?0:after.iva??0]);
          check(gross>=tax);
          base=Money.sum([gross,-tax]);
        }
        Object.assign(after,{costoTotal:total,margenPct:base?(base-total)/base*100:0,
          conciliacionCompraActualizadaEn:stamp,conciliacionCompraActualizadaPor:actorUid,
          recepcionesAplicadas:{...after.recepcionesAplicadas,[operationId]:stamp}});
      }
      Object.assign(after,{compraEstado:'cerrada',ordenesCompraIds:ids,listaMaterialesId:source.id});
      append('sisventas/ventas/'+source.saleKey,source.sale,after);
      if(source.id!==listKey)append('sisventas/listas_materiales/'+source.id,source.list,
        {...copy(source.list),estado:'cerrada',cerradaEn:stamp,cerradaPor:actorUid,ordenesIds:ids,exteriorCloseOperationId:operationId});
    }
    const nextList={...copy(list),estado:'cerrada',cerradaEn:stamp,cerradaPor:actorUid,ordenesIds:totalOrders,exteriorCloseOperationId:operationId};
    const draftAfter={...copy(draft),status:'committed',revision:expectedDraftRevision+1,operationId,simulator:copy(simulation)};
    const draftPath='sv_purchase_exterior_drafts/'+listKey;
    append('sisventas/listas_materiales/'+listKey,list,nextList);
    if(records.length>maxRecords)throw limit(records.length);
    check(records.length===count.records);
    const patch={},inverseDelta={};
    for(const r of records){
      const inverse=[];changes(r.path,r.before,r.after,patch,inverse);check(inverse.length>0);inverseDelta[r.path]=inverse;
    }
    const certificate={schema:1,flow,lines:lineProof,orders:Object.fromEntries(orderKeys),money:quote};
    const receipt={schema:1,flow,operationId,actorUid,listKey,committed:true,draftRevision:expectedDraftRevision+1,stamp};
    return {schema,kind,records,patch,inverseDelta,certificate,receipt,draftPath,draftAfter};
  }
  return Object.freeze({plan,orderKeysFor,countBusinessRecords});
});
