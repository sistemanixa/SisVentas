'use strict';

const {isDeepStrictEqual:same}=require('node:util');
const Material=require('./purchase-material-item-shape.v1');
const Simulator=require('./purchase-simulator-dto.v1');
const Archive=require('./purchase-simulator-archive-shape.v1');

const object=(fields,required=[])=>({type:'object',fields,required});
const array=(items,max,index='$journalIndex')=>({type:'array',items,max,index});
const enumeration=(...values)=>({type:'enum',values});
const text=(max=200)=>({type:'string',max});
const integer=(min=0,max=Number.MAX_SAFE_INTEGER)=>({type:'integer',min,max});
const patternString=pattern=>({type:'pattern-string',pattern});
const union=(...options)=>({type:'union',options});
const nullable=schema=>union(schema,{type:'null'});
const numeric={type:'numeric',min:0},amount={type:'number',min:0};
const id={type:'key',max:160},stamp=integer(1);
const receiptId=patternString('^r_[0-9]+_[a-z0-9]+$');
const date=patternString('^[0-9]{4}-[0-9]{2}-[0-9]{2}$');
const fieldList=(names,type)=>Object.fromEntries(names.split(' ').map(field=>[field,type]));
const orderItem=object({
  ...fieldList('productoKey proveedorFinalKey',id),
  ...fieldList('codigo descripcion unidad proveedorFinal destino',text(4096)),
  ...fieldList('cantidadOrdenada cantidadRecibida cantidadCostoReal costoRealAcumulado ultimoCostoReal costoUnitarioReal costoUnitario costoUnitarioPresupuestado precioOrigenUSD sourceSaleQty sourceOriginalUnit subtotal',numeric),
  sourceLine:{type:'line'},
  // Manual orders copied the catalogue image verbatim. Local grouped
  // orders stored the provider link. Neither field was in planned orders.
  imagenUrl:text(4*1024*1024+64),
  proveedorUrl:text(4096)
},['productoKey','codigo']);
const movement=object({
  index:integer(0,99),item:orderItem,qty:amount,costoUnitarioReal:amount,proveedor:text(),proveedorKey:id
},['index','item','qty','costoUnitarioReal','proveedor','proveedorKey']);
const plannedItemNames='productoKey codigo descripcion unidad cantidadOrdenada cantidadRecibida costoUnitario costoUnitarioPresupuestado precioOrigenUSD destino sourceLine sourceSaleQty sourceOriginalUnit subtotal';
const plannedItem=object(Object.fromEntries(plannedItemNames.split(' ').map(field=>[field,orderItem.fields[field]])),
  ['productoKey','cantidadOrdenada']);
const plannedOrder=object({
  ...fieldList('fbKey listaMaterialesId listaOrigenId ventaFbKey proveedorKey',id),
  ...fieldList('numero origen ventaId cliente compraVentaReferencia proveedor estado moneda usuario',text(4096)),
  total:numeric,monto:numeric,fecha:date,ts:stamp,generacionPendiente:{type:'boolean'},
  items:array(plannedItem,100,'$plannedItem'),recepciones:array({type:'null'},0)
},['fbKey','items']);
const generation=object({fecha:stamp,estado:enumeration('pendiente'),ordenes:array(plannedOrder,100,'$plannedOrder')},
  ['fecha','estado','ordenes']);

const simulator=object({...Simulator.shape.fields,version:enumeration(5,6),parameters:object({
  ...Simulator.shape.fields.parameters.fields,shippingUSD:union(numeric,enumeration(''))
})},['version']);
const saleRows=array(object(Material.snapshot),100,'$saleItem');
const materialRows=array(object(Material.fields),100,'$legacyMaterial');
const margin={type:'number'};
const saleBaseline=object({...fieldList('total subtotal descuento',nullable(numeric)),items:nullable(saleRows)});
const salePatchFields={items:saleRows,costoTotal:numeric,margenPct:margin};
const salePatch=object(salePatchFields,['items','costoTotal','margenPct']);
const pathToSale=patternString('^sisventas/ventas/[-A-Za-z0-9_]{1,160}$');
const pathToList=patternString('^sisventas/listas_materiales/[-A-Za-z0-9_]{1,160}$');
const exteriorApplication=object({
  id,before:nullable(simulator),snapshot:simulator,changes:object({simuladorParaguay:nullable(simulator)}),
  steps:array(object({key:id,path:pathToSale,baseline:saleBaseline,changes:salePatch,
    codes:array({type:'code',max:256},100,'$appliedCode')},
    ['key','path','baseline','changes']),20,'$journalStep')
},['id','snapshot','changes','steps']);

const replacements=array(object({
  codigo:{type:'code',max:256},linea:{type:'line'},proveedor:text(),proveedorKey:id,
  costoUnitario:numeric,cotizacionFuente:patternString('^[a-f0-9]{64}$')
}),100,'$auditProduct');
const auditEntry=object({
  accion:text(4096),fecha:text(200),ts:stamp,usuario:text(),operacionCompra:id,productos:replacements
});
const audit={type:'audit-map',items:auditEntry,max:1000,index:'$archiveAudit'};
const removedPreparation=object({simulador:nullable(simulator),fecha:stamp,usuario:text()},['fecha','usuario']);
const listPatchFields={
  items:nullable(materialRows),audit:nullable(audit),estado:nullable(text(80)),exteriorCanceladoEn:nullable(stamp),
  preparacionExteriorEliminada:nullable(removedPreparation),simuladorParaguay:nullable(simulator),
  compraConjuntaId:nullable(id),cancelacionExteriorBloqueo:nullable(id)
};
const cancelledList=object(listPatchFields);
const cancelledSale=object({...saleBaseline.fields,
  costoTotal:nullable(numeric),margenPct:nullable(margin),audit:nullable(audit)});
const cancellationStep={...object({
  path:union(pathToSale,pathToList),key:id,baseline:union(cancelledList,cancelledSale),changes:union(cancelledList,cancelledSale)
},['path','changes']),routeShape:true};
const exteriorCancellation=object({
  id,stamp,actor:text(),steps:array(cancellationStep,41,'$journalStep'),locks:array(id,20,'$legacyLock')
},['id','stamp','actor','steps']);
const exteriorId='[-A-Za-z0-9_]+-[0-9]+';
const variants={
  receipt:{domain:'ordenes',pending:'recepcionPendiente',idPattern:'r_[0-9]+_[a-z0-9]+',
    journal:object({id:receiptId,ts:stamp,fecha:date,usuario:text(),movements:array(movement,100)},
      ['id','ts','fecha','usuario','movements'])},
  cancellation:{domain:'ordenes',pending:'cancelacionPendiente',idPattern:'cancel_[-A-Za-z0-9_]+',
    journal:enumeration(true)},
  generation:{domain:'listas_materiales',pending:'compraConfirmacion',idPattern:'legacy_generation_[a-f0-9]{64}',
    journal:generation,retainPending:true},
  'exterior-application':{domain:'listas_materiales',pending:'aplicacionExteriorPendiente',idPattern:exteriorId,journal:exteriorApplication},
  'exterior-cancellation':{domain:'listas_materiales',pending:'cancelacionExteriorPendiente',idPattern:exteriorId,journal:exteriorCancellation}
};

function freeze(value){
  if(value&&typeof value==='object'&&!Object.isFrozen(value)){
    for(const child of Object.values(value))freeze(child);
    Object.freeze(value);
  }
  return value;
}
function fail(path){
  const safe=path.split('.').map(field=>/^[-A-Za-z0-9_$]{1,160}$/.test(field)?field:'campo_no_admitido').join('.');
  throw Object.assign(Error('El diario histórico requiere revisión en '+safe+'. Se conservó la operación original.'),{
    code:'SV_PURCHASE_LEGACY_JOURNAL_REVIEW',statusCode:409,path:safe
  });
}
const plain=value=>value!==null&&typeof value==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(value));
function entries(value,path){
  if(!plain(value))fail(path);
  return Reflect.ownKeys(value).map(key=>{
    if(typeof key!=='string')fail(path);
    const descriptor=Object.getOwnPropertyDescriptor(value,key);
    if(!descriptor.enumerable||!Object.hasOwn(descriptor,'value'))fail(path+'.'+key);
    return [key,descriptor.value];
  });
}
function check(value,schema,path){
  if(value===null&&schema.nullable===true)return;
  switch(schema.type){
    case 'object': {
      const fields=entries(value,path);
      let routeShape;
      if(schema.routeShape){
        const target=fields.find(([field])=>field==='path')?.[1];
        check(target,schema.fields.path,path+'.path');
        routeShape=target.startsWith('sisventas/ventas/')?cancelledSale:cancelledList;
      }
      for(const [field,child]of fields){
        if(!Object.hasOwn(schema.fields,field))fail(path+'.'+field);
        const childShape=routeShape&&['baseline','changes'].includes(field)?routeShape:schema.fields[field];
        check(child,childShape,path+'.'+field);
      }
      for(const field of schema.required||[])if(!Object.hasOwn(value,field))fail(path+'.'+field);
      return;
    }
    case 'array':
      if(!Array.isArray(value)||Object.getPrototypeOf(value)!==Array.prototype||
          value.length>(schema.max??4096)||Reflect.ownKeys(value).length!==value.length+1)break;
      for(let index=0;index<value.length;index++){
        const child=Object.getOwnPropertyDescriptor(value,String(index));
        const childPath=path+'.'+index;
        if(!child||!child.enumerable||!Object.hasOwn(child,'value'))fail(childPath);
        check(child.value,schema.items||schema.item,childPath);
      }
      return;
    case 'audit-map': {
      if(Array.isArray(value))return check(value,array(schema.items,schema.max,schema.index),path);
      const fields=entries(value,path);
      if(fields.length>schema.max)break;
      for(const [key,entry]of fields){
        if(!key)fail(path);
        check(key,id,path+'.'+key);
        check(entry,schema.items,path+'.'+key);
      }
      return;
    }
    case 'union':
      if(value!==null&&typeof value==='object'){
        const trees=schema.options.filter(option=>['object','array','audit-map'].includes(option.type));
        if(trees.length===1)return check(value,trees[0],path);
      }
      for(const option of schema.options){
        try{return check(value,option,path);}catch(error){if(error.code!=='SV_PURCHASE_LEGACY_JOURNAL_REVIEW')throw error;}
      }
      break;
    case 'enum': if(schema.values.includes(value))return;break;
    case 'null': if(value===null)return;break;
    case 'boolean': if(typeof value==='boolean')return;break;
    case 'number': if(typeof value==='number'&&Number.isFinite(value)&&value>=(schema.min??-Infinity))return;break;
    case 'integer':
      if(Number.isSafeInteger(value)&&value>=(schema.min??schema.minimum??0)&&value<=(schema.max??schema.maximum??Number.MAX_SAFE_INTEGER))return;
      break;
    case 'numeric':
      if((typeof value==='number'||typeof value==='string'&&/^\d+(\.\d+)?$/.test(value)&&value.length<=64)&&
          Number.isFinite(Number(value))&&Number(value)>=(schema.min??0))return;
      break;
    case 'decimal-string':
      if(typeof value==='string'&&(schema.allowEmpty&&value===''||new RegExp(schema.pattern).test(value)&&Number.isFinite(Number(value))))return;
      break;
    case 'pattern-string':
      if(typeof value==='string'&&value.length<=(schema.max??160)&&new RegExp(schema.pattern).test(value))return;
      break;
    case 'key':
      if(typeof value==='string'&&value.length<=schema.max&&/^[-A-Za-z0-9_]*$/.test(value)&&
          !['__proto__','constructor','prototype'].includes(value))return;
      break;
    case 'identity':
      return check(value,typeof value==='number'?integer():id,path);
    case 'code':
      return check(value,typeof value==='number'?integer():text(schema.max),path);
    case 'stamp':
      return check(value,typeof value==='number'?integer():text(64),path);
    case 'line':
      return check(value,typeof value==='number'?integer(0,9999):patternString('^[-A-Za-z0-9_:]{1,160}$'),path);
    case 'mfix':
      return check(value,patternString('^mfix_[a-f0-9]{32}$'),path);
    case 'string':
      if(typeof value==='string'&&value.length<=(schema.max??4096))return;
      break;
    default: throw Error('Tipo de diario histórico sin implementar: '+schema.type);
  }
  fail(path);
}
function validate(action,journal,{operationId}={}){
  if(!Object.hasOwn(variants,action))fail('recuperacionesCompra.action');
  const variant=variants[action];
  if(operationId!==undefined)check(operationId,patternString('^'+variant.idPattern+'$'),'recuperacionesCompra.operationId');
  check(journal,variant.journal,'recuperacionesCompra.journal');
  if(plain(journal)&&Object.hasOwn(journal,'id')&&operationId!==undefined&&journal.id!==operationId){
    fail('recuperacionesCompra.journal.id');
  }
  if(action==='receipt'){
    if(!journal.movements.length)fail('recuperacionesCompra.journal.movements');
    for(const [index,row]of journal.movements.entries()){
      if(row.qty<=0||row.costoUnitarioReal<=0)fail('recuperacionesCompra.journal.movements.'+index);
    }
  }
  if(action==='exterior-application'){
    const sources={before:journal.before,snapshot:journal.snapshot,'changes.simuladorParaguay':journal.changes.simuladorParaguay};
    for(const [field,entry]of Object.entries(sources)){
      if(entry==null)continue;
      try{Archive.validate(entry);}
      catch(error){
        if(error.code!=='SV_PURCHASE_SIMULATOR_ARCHIVE_REVIEW')throw error;
        fail('recuperacionesCompra.journal.'+field+String(error.path||'').replace('simuladorParaguay',''));
      }
    }
  }
  return journal;
}
function validateRecords(records){
  let archives=0;
  for(const {path,before,after}of records){
    const prior=Object.fromEntries(entries(before?.recuperacionesCompra??{},'recuperacionesCompra'));
    const next=Object.fromEntries(entries(after?.recuperacionesCompra??{},'recuperacionesCompra'));
    for(const [id,archived]of Object.entries(prior))if(!same(archived,next[id]))fail('recuperacionesCompra.'+id);
    for(const [operationId,archive]of Object.entries(next)){
      if(Object.hasOwn(prior,operationId))continue;
      const fields=Object.fromEntries(entries(archive,'recuperacionesCompra.'+operationId));
      if(Object.keys(fields).sort().join(',')!=='action,journal,recuperadoEn,schema'||fields.schema!==1||
          !Object.hasOwn(variants,fields.action))fail('recuperacionesCompra.'+operationId);
      const variant=variants[fields.action];
      const pendingAfter=variant.retainPending?{...fields.journal,estado:'completa'}:null;
      if(path.split('/')[1]!==variant.domain||!same(after[variant.pending]??null,pendingAfter)||
          !same(fields.journal,before?.[variant.pending])){
        fail('recuperacionesCompra.'+operationId+'.journal');
      }
      check(fields.recuperadoEn,stamp,'recuperacionesCompra.'+operationId+'.recuperadoEn');
      // Validate a view only: RTDB removed the empty sale-step array from a
      // genuinely stock-only original. The archived journal stays byte-for-byte RAW.
      const stockOnly=before?.origen==='stock_paraguay'&&
        [before.ventaFbKey,before.ventaId].every(value=>value==null||value==='')&&
        (before.sources==null||Array.isArray(before.sources)&&before.sources.length===0&&Object.keys(before.sources).length===0);
      const stockRows=fields.journal?.snapshot?.rows;
      const emptyStockRows=stockRows===undefined&&!Object.hasOwn(fields.journal?.snapshot||{},'rows')||Array.isArray(stockRows)&&stockRows.length===0&&Object.keys(stockRows).length===0;
      const journalView=fields.action==='exterior-application'&&stockOnly&&emptyStockRows&&plain(fields.journal)&&!Object.hasOwn(fields.journal,'steps')
        ?{...fields.journal,steps:[]}:fields.journal;
      validate(fields.action,journalView,{operationId});
      archives++;
    }
  }
  if(archives!==1)fail('recuperacionesCompra');
  return records;
}
function scalarPaths(action){
  if(!Object.hasOwn(variants,action))fail('recuperacionesCompra.action');
  const {domain,pending,journal,idPattern,retainPending}=variants[action],out=new Map();
  function collect(schema,parts,mode){
    if(schema.type==='object'){
      for(const [field,value]of Object.entries(schema.fields))collect(value,[...parts,field],mode);
    }else if(schema.type==='array'||schema.type==='audit-map'){
      collect(schema.items||schema.item,[...parts,schema.index||'$journalIndex'+parts.length],mode);
    }else if(schema.type==='union'){
      for(const option of schema.options)collect(option,parts,mode);
    }else if(schema.type!=='null'){
      const key=mode+':'+parts.join('/');
      const previous=out.get(key);
      if(!previous)out.set(key,{domain,parts,schema,mode,action,idPattern});
      else if(!same(previous.schema,schema)){
        const options=previous.schema.type==='union'?previous.schema.options:[previous.schema];
        if(!options.some(option=>same(option,schema)))previous.schema=union(...options,schema);
      }
    }
  }
  if(!retainPending)collect(journal,[pending],'delete');
  const archive=object({schema:enumeration(1),action:enumeration(action),recuperadoEn:stamp,journal});
  collect(archive,['recuperacionesCompra','$legacyId'],'create');
  return freeze([...out.values()]);
}

module.exports=freeze({validate,validateRecords,variants,scalarPaths});
