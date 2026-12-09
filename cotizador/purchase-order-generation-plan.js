'use strict';
// Candidate extraction of the existing purchase generator; no SDK or side effects.
const key=v=>typeof v==='string'&&/^[-A-Za-z0-9_]{1,160}$/.test(v)&&!['constructor','prototype','__proto__'].includes(v);
function plan(list,sim,{stamp,date,actor}={}){
 if(!key(list?.fbKey)||!Number.isSafeInteger(stamp)||stamp<=0||typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!key(actor))throw Error('Falta identificar la confirmación.');
 const today=()=>date,window={currentUser:actor},Date={now:()=>stamp};
 function safeKey(value){return String(value||'sin_referencia').replace(/[.#$\[\]\/]/g,'_').replace(/[^a-zA-Z0-9_-]/g,'_').slice(0,120);}
 sim=structuredClone(sim);
 if(!sim)throw Error('Falta la simulación de compra.');
 if([...(sim.rows||[]),...(sim.extras||[])].some(row=>row.purchaseExcluded===true&&(row.include===true||Number(row.qty)>0||Number(row.existing)>0)))throw Error('La selección cambió. Guardá la preparación para recalcular los gastos antes de confirmar.');
 sim.rows=(sim.rows||[]).filter(row=>row.purchaseExcluded!==true);
 sim.extras=(sim.extras||[]).filter(row=>row.purchaseExcluded!==true);
 const providerKeys=new Map();
 for(const row of [...sim.rows,...sim.extras])if(Number(row.qty)>0){
  const provider=row.providerKey;if(!provider)continue;
  const normalized=safeKey(provider),previous=providerKeys.get(normalized);
  if(previous&&previous!==provider)throw Error('Dos proveedores comparten una referencia de orden.');providerKeys.set(normalized,provider);
 }
const {providerUrlForChoice}=require('./purchase-material-decisions-plan');
function buildPlannedOrders(list,sim) {
    if(list.origen==='conjunta'){
      var combined=[],active=(sim.rows||[]).filter(function(r){return r.include&&Number(r.qty)>0;});
      (list.sources||[]).forEach(function(source){var rows=(sim.rows||[]).filter(function(r){return r.sourceListId===source.listId;}),result=Object.assign({},sim.result);['remoteAllocation','onsiteAllocation'].forEach(function(k){result[k]=rows.filter(function(r){return r.include&&Number(r.qty)>0;}).map(function(r){return Number((sim.result[k]||[])[active.indexOf(r)])||0;});});
        var child=Object.assign({},source,{fbKey:list.fbKey+'_'+safeKey(source.listId),numero:list.numero,items:(list.items||[]).concat(list.gatherMaterialItems||[]).filter(function(i){return i.sourceListId===source.listId||source.listId===list.fbKey&&!i.sourceListId;})});
        if(rows.some(function(r){return Number(r.qty)>0||Number(r.existing)>0;}))combined=combined.concat(buildPlannedOrders(child,Object.assign({},sim,{rows:rows,result:result,extras:[]})).map(function(order){order.listaMaterialesId=list.fbKey;order.listaOrigenId=source.listId;return order;}));
      });
      if((sim.extras||[]).length)combined=combined.concat(buildPlannedOrders({fbKey:list.fbKey,numero:list.numero,items:[]},Object.assign({},sim,{rows:[]})));
      if(!combined.length&&!(sim.version>=6&&(sim.rows||[]).some(function(r){return Number(r.existing)>0;})))throw Error('No hay productos pendientes de compra.');return combined;
    }
    if(!sim||!sim.chosen||!sim.complete)throw new Error('Guardá una simulación completa y elegí envío o viaje antes de confirmar.');
    var p=sim.parameters||{},r=sim.result||{},selected=(sim.rows||[]).filter(function(x){return x.include&&Number(x.qty)>0;}),groups={};
    function add(row,destination,unit,material){if(!(Number(row.qty)>0)||!(unit>0)||!row.providerKey)throw new Error('Faltan proveedor registrado, cantidad o precio: '+row.code);var key=safeKey(row.providerKey)+'_'+destination;if(!groups[key])groups[key]={provider:row.provider,providerKey:row.providerKey,destination:destination,items:[]};var providerUrl=material?providerUrlForChoice(material,row.providerKey):'';groups[key].items.push({...(providerUrl?{proveedorUrl:providerUrl}:{}),productoKey:row.productKey||'',codigo:row.code,descripcion:row.description,unidad:'Unidad',cantidadOrdenada:Number(row.qty),cantidadRecibida:0,costoUnitario:unit,costoUnitarioPresupuestado:unit,precioOrigenUSD:Number(row.usd),destino:destination,sourceLine:destination==='venta'?(row.sourceLine??String(row.key||'').split('|')[1]??null):null,sourceSaleQty:destination==='venta'?Number(row.needed??(Number(row.qty)+Number(row.existing||0))):null,sourceOriginalUnit:destination==='venta'&&row.baselineUnit!=null?Number(row.baselineUnit):null,subtotal:Number(row.qty)*unit});}
    selected.forEach(function(row,i){var item=(list.items||[]).find(function(x){return [x.productoKey||x.codigo,x.linea,x.proveedorKey||x.proveedor].join('|')===row.key;});if(!item||Number(row.qty)+Number(row.existing||0)>Number(item.cantidadNecesaria)||!item.incluir)throw new Error('La selección cambió. Reabrí y guardá la simulación antes de confirmar.');var alloc=(sim.chosen==='remote'?r.remoteAllocation:r.onsiteAllocation)||[];add(Object.assign({},row,{productKey:item.productoKey,providerKey:row.providerKey||item.proveedorKey}), 'venta',Number(row.usd)*Number(p.usd)+(Number(alloc[i])||0)/Number(row.qty),item);});
    (sim.rows||[]).filter(function(row){return !row.include&&Number(row.qty)>0;}).forEach(function(row){var item=(list.items||[]).find(function(x){return [x.productoKey||x.codigo,x.linea,x.proveedorKey||x.proveedor].join('|')===row.key;});if(!item||Number(row.qty)+Number(row.existing||0)>Number(item.cantidadNecesaria))throw new Error('Las cantidades de la venta cambiaron. Reabrí la compra.');add(Object.assign({},row,{productKey:item.productoKey,providerKey:row.providerKey||item.proveedorKey}),'venta',row.providerOverride?Number(row.localUnitARS):Number(row.baselineUnit),item);});
    var extras=sim.extras||[],goods=extras.reduce(function(a,x){return a+Number(x.qty)*Number(x.usd);},0),extraCost=Number(p.extraLogisticsUSD||0)*Number(p.usd);
    extras.forEach(function(row){add(row,'stock',(sim.version>=6?Number(row.unitCostARS):Number(row.usd)*Number(sim.chosen==='remote'?p.usdt:p.usd))+(goods?extraCost*Number(row.usd)/goods:0));});
    if(!Object.keys(groups).length&&!(sim.version>=6&&(sim.rows||[]).some(function(r){return Number(r.existing)>0;})))throw new Error('No hay productos pendientes de compra.');
    return Object.keys(groups).sort().map(function(key,index){var g=groups[key],total=g.items.reduce(function(a,x){return a+x.subtotal;},0);return {fbKey:'plan_'+safeKey(list.fbKey)+'_'+key,generacionPendiente:true,numero:'OC-'+safeKey(list.numero||list.fbKey)+'-'+(index+1),origen:g.destination==='stock'?'extra_stock':'venta',listaMaterialesId:list.fbKey,ventaId:g.destination==='venta'?list.ventaId||'':'',ventaFbKey:g.destination==='venta'?list.ventaFbKey||'':'',cliente:g.destination==='venta'?list.cliente||'':'',compraVentaReferencia:list.ventaId||'',proveedor:g.provider,proveedorKey:g.providerKey,fecha:today(),estado:'borrador',items:g.items,total:total,monto:total,moneda:'ARS',recepciones:[],ts:Date.now(),usuario:window.currentUser||'Sistema'};});
  }
 const rows=buildPlannedOrders(list,sim),seen=new Set();
 for(const order of rows){if(!key(order.fbKey)||seen.has(order.fbKey)||!Number.isFinite(order.total)||order.total<0||order.items.some(i=>!Number.isFinite(i.cantidadOrdenada)||i.cantidadOrdenada<=0||!Number.isFinite(i.costoUnitario)||i.costoUnitario<0))throw Error('Revisá las referencias o los importes de la compra.');seen.add(order.fbKey);}
 return rows;
}
module.exports=Object.freeze({plan});
