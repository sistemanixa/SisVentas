'use strict';
// Deliberate query metadata read: one order for an existing source list.
// No write, index, source-record or unfiltered collection authority is added.
const closed=value=>value===undefined||value===false||value==='false';
function predicate(identity){
 if(typeof identity!=='string'||!identity.trim()||identity.trim()==='true')throw new TypeError('Expected reviewed administrative authority');
 const revision="root.child('sv_permisos/admin/indiceRevision')",key='query.equalTo';
 return '('+[identity,'auth != null','auth.token.svLaborService !== true',
  "root.child('sv_purchase_protocol/config/exteriorDirectSchema').val() === 1",
  "root.child('sv_purchase_protocol/config/ready').val() === true",
  revision+'.isNumber()',revision+'.val() >= 0',revision+'.val() <= 9007199254740991',revision+'.val() % 1 === 0',
  "query.orderByChild === 'listaMaterialesId'",key+" === "+key+" + ''",key+'.length >= 1',key+'.length <= 160',key+'.matches(/^[-A-Za-z0-9_]+$/)',
  ...['__proto__','constructor','prototype'].map(name=>key+' !== '+JSON.stringify(name)),
  "root.child('sisventas/listas_materiales').child("+key+').exists()',
  'query.limitToFirst === 1','query.limitToLast === null'
 ].map(x=>'('+x+')').join(' && ')+')';
}
function install(r,{identity}){
 const orders=r?.sisventas?.ordenes;
 if(!orders||typeof orders!=='object'||!closed(orders['.read']))throw new Error('Expected closed order collection read');
 orders['.read']='('+(orders['.read']??'false')+') || '+predicate(identity);
 return r;
}
function build(input,options){const out=structuredClone(input);install(out?.rules,options);return out;}
module.exports=Object.freeze({build,install,predicate});
