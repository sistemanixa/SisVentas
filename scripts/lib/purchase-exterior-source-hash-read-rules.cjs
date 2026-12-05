'use strict';
// Deliberate point metadata read; no records, references or financial read grant.
const Admission=require('./sdk-admission-pause-rules.cjs'),closed=v=>v===undefined||v===false||v==='false';
function predicate(identity,binding){
 if(typeof identity!=='string'||!identity.trim()||!/^\$[A-Za-z_][A-Za-z0-9_]*$/.test(binding))throw Error('Identidad/binding de hash no acotado');
 const record='data.parent()',domain=record+".child('domain')",key=record+".child('key')",path=record+".child('path')",revision="root.child('sv_permisos/admin/indiceRevision')";
 return '('+[identity,"auth != null && auth.token.svLaborService !== true","root.child('sv_purchase_protocol/config/exteriorDirectSchema').val() === 1","root.child('sv_purchase_protocol/config/ready').val() === true",revision+'.isNumber()',revision+'.val() >= 0',revision+'.val() <= 9007199254740991',revision+'.val() % 1 === 0',binding+'.matches(/^[a-f0-9]{64}$/)',record+".child('schema').val() === 2",'('+domain+".val() === 'ventas' || "+domain+".val() === 'listas_materiales')",key+'.isString()',key+'.val().matches(/^[-A-Za-z0-9_]{1,160}$/)',...['__proto__','constructor','prototype'].map(v=>key+'.val() !== '+JSON.stringify(v)),path+".val() === 'sisventas/' + "+domain+".val() + '/' + "+key+'.val()','root.child('+path+'.val()).exists()','data.isString()','data.val().matches(/^[a-f0-9]{64}$/)'].map(s=>'('+s+')').join(' && ')+')';
}
function build(input,{identity}){
 const out=structuredClone(input),r=out.rules,graph=r?.sv_sale_delete_relations;
 if(!graph||typeof graph!=='object')throw Error('Falta la raíz Graph revisada');
 for(const node of [r,graph,graph.v1,graph.v1?.records].filter(Boolean))if(!closed(node['.read'])&&!Admission.requiresService(String(node['.read'])))throw Error('Un ancestro permite leer el índice');
 // The effective Rules can keep the complete private index under a service-only
 // ancestor rather than spelling its storage hierarchy. Create only read nodes.
 const records=(graph.v1??={}).records??={},bindings=Object.keys(records).filter(k=>k.startsWith('$'));if(bindings.length>1)throw Error('Más de un binding de registro Graph');
 const binding=bindings[0]||'$sourceHashKey',row=records[binding]??={},field=row.sourceHash??={};if(!closed(row['.read'])&&!Admission.requiresService(String(row['.read'])))throw Error('El registro completo tiene un lector no revisado');
 if(!closed(field['.read'])&&!Admission.requiresService(String(field['.read'])))throw Error('El hash ya tiene un lector no revisado');
 field['.read']='('+(field['.read']??'false')+') || '+predicate(identity,binding);return out;
}
module.exports=Object.freeze({build,predicate});
