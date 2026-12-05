'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),P=require('../scripts/lib/purchase-en-compra-legacy-invariant-rules.cjs');
const snap=v=>({child:p=>snap(String(p).split('/').reduce((o,k)=>o?.[k],v)),val:()=>v??null,exists:()=>v!==undefined&&v!==null,isNumber:()=>typeof v==='number'&&Number.isFinite(v),hasChildren:()=>!!v&&typeof v==='object'&&Object.keys(v).length>0});
function allowed(before,after,{schema=2,service=false,uid='fixture_user'}={}){return vm.runInNewContext(P.invariant("'sisventas/inventario_operativo/P'",'post'),{root:snap({sv_purchase_protocol:{config:{approvalSchema:schema}},sisventas:{inventario_operativo:{P:before}}}),post:snap({sisventas:{inventario_operativo:{P:after}}}),auth:{uid,token:{svLaborService:service}}});}
test('new protocol blocks stale enCompra4→5, create, delete and full record removal',()=>{
 for(const [a,b]of [[{enCompra:4},{enCompra:5}],[{enCompra:4},{}],[{enCompra:4},null],[{}, {enCompra:1}]])assert.equal(allowed(a,b),false);
 assert.equal(allowed({enCompra:4,general:10},{enCompra:4,general:9}),true);
 assert.equal(allowed({general:10},{general:9,reservado:1}),true);
});
test('old protocol and existing service authority remain subject to their original write gate',()=>{
 assert.equal(allowed({enCompra:4},{enCompra:5},{schema:1}),true);assert.equal(allowed({enCompra:4},{enCompra:5},{service:true,uid:'sv-labor-service'}),true);
 assert.equal(allowed({enCompra:4},{enCompra:5},{service:true}),false,'user-mode Gateway claims cannot bypass counter');assert.equal(allowed({enCompra:4},{enCompra:5},{uid:'sv-labor-service'}),false,'reserved UID alone is insufficient');assert.equal(allowed({enCompra:3},{enCompra:3},{service:true}),true,'real-user commands preserving counter remain allowed');
 const r={rules:{sisventas:{'.write':false,inventario_operativo:{'.write':false,$record:{'.write':'legacy','.validate':'keep',enCompra:{'.write':'leaf'}}},compras_resumen:{'.write':false,inventario_operativo:{$record:{'.write':'mirror'}}}}}},out=P.protectLegacy(r);
 for(const node of [out.rules.sisventas.inventario_operativo.$record,out.rules.sisventas.inventario_operativo.$record.enCompra,out.rules.sisventas.compras_resumen.inventario_operativo.$record])assert.match(node['.write'],/^\((legacy|leaf|mirror)\) && /);
 assert.equal(out.rules.sisventas.inventario_operativo.$record['.validate'],'keep');assert.equal(r.rules.sisventas.inventario_operativo.$record['.write'],'legacy');
 const broad=structuredClone(r);broad.rules.sisventas.inventario_operativo['.write']=true;assert.throws(()=>P.protectLegacy(broad));
});
test('no exception based on old intents; source and mirror preserve numerical values only',()=>{
 assert.equal(allowed({enCompra:{n:4}},{enCompra:{n:4}}),false);
 const s=P.invariant("'x'",'post');assert(!s.includes('sv_purchase_changes'));assert(!s.includes('ready'));assert(!s.includes('committed'));assert(s.includes('.isNumber()'));
});
test('OT and recount may normalize missing counter to zero and back, never textual or positive deltas',()=>{
 for(const [a,b]of [[{},{enCompra:0}],[{enCompra:0},{}],[{enCompra:3},{enCompra:3}],[{enCompra:0},{enCompra:0}]])assert.equal(allowed(a,b),true);
 for(const value of ['0','3',false,{}, {n:0}]){assert.equal(allowed({enCompra:value},{enCompra:value}),false);assert.equal(allowed({enCompra:value},{enCompra:0}),false);}
 assert.equal(allowed({},{enCompra:1}),false);assert.equal(allowed({enCompra:0},{enCompra:1}),false);assert.equal(allowed({enCompra:4},{enCompra:5}),false);
 // RTDB null is absence; it is not a persisted scalar-null counter.
 assert.equal(allowed({enCompra:null},{enCompra:0}),true);
});
