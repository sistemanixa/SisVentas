'use strict';
const Shape=require('../../cotizador/commercial-models/purchase-legacy-journal-shape.v1'),Closed=require('./purchase-closed-shape-fields.cjs');
const KEY='[-A-Za-z0-9_]{1,160}',INDEX='(0|[1-9][0-9]?)';
function indexPattern(name,action){
 if(name==='$legacyId')return Shape.variants[action].idPattern;
 if(name==='$archiveAudit')return KEY;
 if(name==='$provider')return '(0|[1-9]|[12][0-9])';
 if(/^\$journalIndex([3-9]|1[01])$/.test(name))return '(0|[1-9][0-9]{0,2}|[1-3][0-9]{3}|40[0-8][0-9]|409[0-5])';
 if(name==='$journalStep')return action==='exterior-application'?'(0|[1-9]|1[0-9])':'(0|[1-9]|[1-3][0-9]|40)';
 if(name==='$legacyLock')return '(0|[1-9]|1[0-9])';
 if(['$journalIndex','$plannedItem','$plannedOrder','$saleItem','$legacyMaterial','$appliedCode','$auditProduct'].includes(name))return INDEX;
 throw Error('Índice histórico sin cota revisada: '+name);
}
function fields(){
 const out=new Map();
 for(const action of Object.keys(Shape.variants))for(const row of Shape.scalarPaths(action)){
  if(!['create','delete'].includes(row.mode))throw Error('Modo histórico no revisado.');
  const tokens=row.parts.map(p=>p.startsWith('$')?indexPattern(p,action):p),type=row.mode==='delete'?'false':Closed.scalarType(row.schema),key=JSON.stringify([row.domain,row.parts,tokens,row.mode]);
  if(!out.has(key))out.set(key,{domain:row.domain,parts:row.parts,closedTokens:tokens,types:new Set(),mode:row.mode,closedShape:true});out.get(key).types.add(type);
 }
 return Object.freeze([...out.values()].map(({types,...row})=>Object.freeze({...row,closedType:'('+[...types].join(' || ')+')'})));
}
module.exports=Object.freeze({fields,indexPattern});
