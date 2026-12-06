'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),P=require('../scripts/lib/purchase-exterior-source-hash-read-rules.cjs'),hash='a'.repeat(64),sourceHash='b'.repeat(64);
function snap(tree,path=[]){const v=()=>path.reduce((o,k)=>o?.[k],tree);return{child:p=>snap(tree,[...path,...String(p).split('/')]),parent:()=>snap(tree,path.slice(0,-1)),val:()=>v()??null,exists:()=>v()!==undefined&&v()!==null,isString:()=>typeof v()==='string',isNumber:()=>typeof v()==='number'};}
function fixture(){return{sv_permisos:{admin:{indiceRevision:1}},sv_purchase_protocol:{config:{exteriorDirectSchema:1,ready:true}},sv_sale_delete_relations:{config:{ready:false},v1:{records:{[hash]:{schema:2,path:'sisventas/ventas/S',domain:'ventas',key:'S',sourceHash}}}},sisventas:{ventas:{S:{total:121}},listas_materiales:{L:{estado:'preparacion'}}}};}
function allowed(state,{identity=true,uid='a',token={},lookup=hash}={}){return vm.runInNewContext('String.prototype.matches=function(r){return r.test(String(this));};'+P.predicate('currentAdmin','$hash'),{currentAdmin:identity,auth:uid===null?null:{uid,token},root:snap(state),data:snap(state,['sv_sale_delete_relations','v1','records',lookup,'sourceHash']),$hash:lookup});}
test('authorized admin reads only coherent source hash while Graph is dirty, for sale or material list',()=>{
 const s=fixture();a.equal(allowed(s),true);Object.assign(s.sv_sale_delete_relations.v1.records[hash],{domain:'listas_materiales',key:'L',path:'sisventas/listas_materiales/L'});a.equal(allowed(s),true);
});
test('effective service-only Graph template need not spell v1/records storage nodes',()=>{
 const input={rules:{'.read':false,sv_sale_delete_relations:{'.read':'auth != null && auth.token.svLaborService === true','.write':'oldPrivateWriter',config:{'.validate':'keepConfig'}}}},out=P.build(input,{identity:'currentAdmin'}),graph=out.rules.sv_sale_delete_relations;
 a.equal(graph['.read'],input.rules.sv_sale_delete_relations['.read']);a.equal(graph['.write'],'oldPrivateWriter');a.deepEqual(graph.config,input.rules.sv_sale_delete_relations.config);
 a.deepEqual(Object.keys(graph.v1),['records']);a.deepEqual(Object.keys(graph.v1.records),['$sourceHashKey']);a.deepEqual(Object.keys(graph.v1.records.$sourceHashKey),['sourceHash']);a.deepEqual(Object.keys(graph.v1.records.$sourceHashKey.sourceHash),['.read']);a.equal(input.rules.sv_sale_delete_relations.v1,undefined);
});
test('disabled, stale, foreign domain, absent source and malformed hash/coordinates are denied',()=>{
 const edits=[s=>delete s.sv_purchase_protocol.config.exteriorDirectSchema,s=>s.sv_purchase_protocol.config.ready=false,s=>delete s.sv_permisos.admin.indiceRevision,s=>s.sv_permisos.admin.indiceRevision=1.5,s=>s.sv_sale_delete_relations.v1.records[hash].schema=1,s=>s.sv_sale_delete_relations.v1.records[hash].domain='pagos',s=>s.sv_sale_delete_relations.v1.records[hash].key='other',s=>s.sv_sale_delete_relations.v1.records[hash].path='sisventas/ventas/other',s=>delete s.sisventas.ventas.S,s=>s.sv_sale_delete_relations.v1.records[hash].sourceHash={secret:true},s=>s.sv_sale_delete_relations.v1.records[hash].sourceHash='bad'];
 for(const edit of edits){const s=fixture();edit(s);a.equal(allowed(s),false);}a.equal(allowed(fixture(),{identity:false}),false);a.equal(allowed(fixture(),{uid:null}),false);a.equal(allowed(fixture(),{token:{svLaborService:true}}),false);a.equal(allowed(fixture(),{lookup:'unknown'}),false);
});
test('builder mutates exactly sourceHash point read and preserves every write/validator/ancestor',()=>{
 const input={rules:{'.read':false,sv_sale_delete_relations:{'.read':false,v1:{records:{$hash:{'.read':false,'.write':'privateWriter',sourceHash:{'.validate':'hashValidation'},tokens:{'.read':false}},'.write':false}}}}},out=P.build(input,{identity:'currentAdmin'}),field=out.rules.sv_sale_delete_relations.v1.records.$hash.sourceHash;
 a(field['.read'].includes('currentAdmin'));delete field['.read'];a.deepEqual(out,input);a.equal(input.rules.sv_sale_delete_relations.v1.records.$hash.sourceHash['.read'],undefined);
 const broad=structuredClone(input);broad.rules.sv_sale_delete_relations.v1['.read']=true;a.throws(()=>P.build(broad,{identity:'currentAdmin'}));
});
