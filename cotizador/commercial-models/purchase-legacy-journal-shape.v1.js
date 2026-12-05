'use strict';

const {isDeepStrictEqual:same}=require('node:util');

const object=(fields,required=[])=>({type:'object',fields,required});
const array=(items,max,index='$journalIndex')=>({type:'array',items,max,index});
const enumeration=(...values)=>({type:'enum',values});
const text=(max=200)=>({type:'string',max});
const integer=(min=0,max=Number.MAX_SAFE_INTEGER)=>({type:'integer',min,max});
const patternString=pattern=>({type:'pattern-string',pattern});
const numeric={type:'numeric',min:0},amount={type:'number',min:0};
const id={type:'key',max:160},stamp=integer(1);
const receiptId=patternString('^r_[0-9]+_[a-z0-9]+$');
const date=patternString('^[0-9]{4}-[0-9]{2}-[0-9]{2}$');
const fieldList=(names,type)=>Object.fromEntries(names.split(' ').map(field=>[field,type]));
const orderItem=object({
  ...fieldList('productoKey proveedorFinalKey',id),
  ...fieldList('codigo descripcion unidad proveedorFinal destino',text(4096)),
  ...fieldList('cantidadOrdenada cantidadRecibida cantidadCostoReal costoRealAcumulado ultimoCostoReal costoUnitarioReal costoUnitario costoUnitarioPresupuestado precioOrigenUSD sourceSaleQty sourceOriginalUnit subtotal',numeric),
  sourceLine:{type:'line'}
},['productoKey','codigo']);
const movement=object({
  index:integer(0,99),item:orderItem,qty:amount,costoUnitarioReal:amount,proveedor:text(),proveedorKey:id
},['index','item','qty','costoUnitarioReal','proveedor','proveedorKey']);
const variants={
  receipt:{domain:'ordenes',pending:'recepcionPendiente',idPattern:'r_[0-9]+_[a-z0-9]+',
    journal:object({id:receiptId,ts:stamp,fecha:date,usuario:text(),movements:array(movement,100)},
      ['id','ts','fecha','usuario','movements'])},
  cancellation:{domain:'ordenes',pending:'cancelacionPendiente',idPattern:'cancel_[-A-Za-z0-9_]+',
    journal:enumeration(true)}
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
  switch(schema.type){
    case 'object':
      for(const [field,child]of entries(value,path)){
        if(!Object.hasOwn(schema.fields,field))fail(path+'.'+field);
        check(child,schema.fields[field],path+'.'+field);
      }
      for(const field of schema.required||[])if(!Object.hasOwn(value,field))fail(path+'.'+field);
      return;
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
    case 'union':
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
  if(action==='receipt'){
    if(operationId!==undefined&&journal.id!==operationId)fail('recuperacionesCompra.journal.id');
    if(!journal.movements.length)fail('recuperacionesCompra.journal.movements');
    for(const [index,row]of journal.movements.entries()){
      if(row.qty<=0||row.costoUnitarioReal<=0)fail('recuperacionesCompra.journal.movements.'+index);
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
      if(path.split('/')[1]!==variant.domain||after[variant.pending]!=null||!same(fields.journal,before?.[variant.pending])){
        fail('recuperacionesCompra.'+operationId+'.journal');
      }
      check(fields.recuperadoEn,stamp,'recuperacionesCompra.'+operationId+'.recuperadoEn');
      validate(fields.action,fields.journal,{operationId});
      archives++;
    }
  }
  if(archives!==1)fail('recuperacionesCompra');
  return records;
}
function scalarPaths(action){
  if(!Object.hasOwn(variants,action))fail('recuperacionesCompra.action');
  const {domain,pending,journal,idPattern}=variants[action],out=[];
  function collect(schema,parts,mode){
    if(schema.type==='object'){
      for(const [field,value]of Object.entries(schema.fields))collect(value,[...parts,field],mode);
    }else if(schema.type==='array'){
      collect(schema.items||schema.item,[...parts,schema.index||'$journalIndex'+parts.length],mode);
    }else if(schema.type!=='null'){
      out.push({domain,parts,schema,mode,action,idPattern});
    }
  }
  collect(journal,[pending],'delete');
  const archive=object({schema:enumeration(1),action:enumeration(action),recuperadoEn:stamp,journal});
  collect(archive,['recuperacionesCompra','$legacyId'],'create');
  return freeze(out);
}

module.exports=freeze({validate,validateRecords,variants,scalarPaths});
