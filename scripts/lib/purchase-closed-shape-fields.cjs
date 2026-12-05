'use strict';
// Finite schema -> scalar path/type expressions only. Installs no grants.
const INDEX='(0|[1-9][0-9]{0,3})',MAX_SAFE=9007199254740991;
const escaped=value=>{if(!/^[A-Za-z_][A-Za-z0-9_]*$/.test(value))fail();return value;};
const quoted=JSON.stringify;
const join=(parts,operator)=>'('+parts.join(' '+operator+' ')+')';
const and=parts=>join(parts,'&&'),or=parts=>join(parts,'||');
const fail=()=>{throw Error('El esquema cerrado necesita una política explícita de Rules.');};
function scalarType(schema,node='newData'){
 switch(schema.type){
 case 'string':return and([node+'.isString()',...(schema.max===undefined?[]:[node+'.val().length <= '+schema.max])]);
 case 'number':return and([node+'.isNumber()',...(schema.min===undefined?[]:[node+'.val() >= '+schema.min])]);
 case 'integer':{const minimum=schema.minimum??schema.min??0,maximum=schema.maximum??schema.max??MAX_SAFE;if(!Number.isSafeInteger(minimum)||!Number.isSafeInteger(maximum))fail();return and([node+'.isNumber()',node+'.val() % 1 === 0',node+'.val() >= '+minimum,node+'.val() <= '+maximum]);}
 case 'boolean':return node+'.isBoolean()';
 case 'enum':if(!Array.isArray(schema.values)||!schema.values.length||schema.values.some(v=>!['string','number','boolean'].includes(typeof v)||typeof v==='number'&&!Number.isFinite(v)))fail();return or(schema.values.map(v=>node+'.val() === '+quoted(v)));
 case 'key':return and([node+'.isString()',node+'.val().length <= '+schema.max,node+'.val().matches(/^[-A-Za-z0-9_]*$/)',...['__proto__','constructor','prototype'].map(v=>node+'.val() !== '+quoted(v))]);
 case 'identity':return or([and([node+'.isNumber()',node+'.val() >= 0',node+'.val() <= '+MAX_SAFE,node+'.val() % 1 === 0']),scalarType({type:'key',max:160},node)]);
 case 'code':return or([and([node+'.isNumber()',node+'.val() >= 0',node+'.val() <= '+MAX_SAFE,node+'.val() % 1 === 0']),scalarType({type:'string',max:schema.max},node)]);
 case 'stamp':return or([scalarType({type:'integer',minimum:0},node),scalarType({type:'string',max:64},node)]);
 case 'line':return or([scalarType({type:'integer',minimum:0,maximum:9999},node),and([node+'.isString()',node+'.val().matches(/^[-A-Za-z0-9_:]{1,200}$/)'])]);
 case 'mfix':return and([node+'.isString()',node+'.val().matches(/^mfix_[a-f0-9]{32}$/)']);
 case 'numeric':return or([scalarType({type:'number',min:schema.min},node),and([node+'.isString()',node+'.val().length <= 64',node+'.val().matches(/^[0-9]+([.][0-9]+)?$/)'])]);
 case 'decimal-string':{
  const original='^[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[eE][+-]?\\d+)?$';
  if(schema.pattern!==original)fail();
  // This is the known DTO decimal grammar, expressed without unsupported
  // noncapturing groups. The issuer also checks Number.isFinite in the DTO.
  const match=node+'.val().matches(/^[+-]?([0-9]+([.][0-9]*)?|[.][0-9]+)([eE][+-]?[0-9]+)?$/)';return and([node+'.isString()',schema.allowEmpty?or([node+'.val() === ""',match]):match]);
 }
 case 'pattern-string':if(!['^[a-f0-9]{64}$','^[A-Za-z0-9_-]{8,120}$','^[0-9]{4}-[0-9]{2}-[0-9]{2}$','^r_[0-9]+_[a-z0-9]+$','^sisventas/ventas/[-A-Za-z0-9_]{1,160}$','^sisventas/listas_materiales/[-A-Za-z0-9_]{1,160}$'].includes(schema.pattern))fail();return and([node+'.isString()',node+'.val().matches(/'+schema.pattern.replaceAll('/','\\/')+'/)']);
 case 'null':return '!'+node+'.exists()';
 case 'union':if(!Array.isArray(schema.options)||schema.options.some(s=>['object','array'].includes(s.type)))fail();return or(schema.options.map(s=>scalarType(s,node)));
 default:fail();
 }
}
function arrayPattern(max){if(max===undefined)return INDEX;if(max===30)return '(0|[1-9]|[12][0-9])';fail();}
function collect(schema,prefix=[]){
 const result=[];
 function visit(spec,parts,tokens){
  if(spec.type==='object'){for(const [name,child]of Object.entries(spec.fields)){if(!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name))fail();visit(child,[...parts,name],[...tokens,escaped(name)]);}return;}
  if(spec.type==='array'){const variable=spec.index||'$shapeArray'+parts.length;visit(spec.item||spec.items,[...parts,variable],[...tokens,arrayPattern(spec.max)]);return;}
  if(spec.type==='union'&&spec.options.some(s=>['object','array'].includes(s.type))){const trees=spec.options.filter(s=>['object','array'].includes(s.type));if(trees.length!==1||spec.options.some(s=>!['object','array','null'].includes(s.type)))fail();visit(trees[0],parts,tokens);return;}
  if(spec.type==='null')return;
  result.push(Object.freeze({parts:Object.freeze(parts),tokens:Object.freeze(tokens),type:scalarType(spec)}));
 }
 visit(schema,prefix,prefix.map(p=>p.startsWith('$')?INDEX:escaped(p)));
 return Object.freeze(result);
}
module.exports=Object.freeze({collect,scalarType,INDEX});
