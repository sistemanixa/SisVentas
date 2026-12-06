'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),P=require('../scripts/lib/purchase-pending-progress-read-rules.cjs'),B=require('../scripts/lib/purchase-approved-direct-v3-rules.cjs');
const op='purchase_progress_fixture_001';
function snap(value){return{child:p=>snap(String(p).split('/').reduce((v,k)=>v?.[k],value)),val:()=>value??null,exists:()=>value!==undefined&&value!==null,isNumber:()=>typeof value==='number',isString:()=>typeof value==='string'};}
function fixture(){return{sv_chat_roles:{a:{rol:'admin',activo:true},b:{rol:'admin',activo:true}},sv_permisos:{admin:{indiceVersion:2,indiceRevision:1,indiceModulos:{balancecompra:true,ordenes:true,detalle:true},acciones:{ventas:{corregirCosto:true}}}},sv_purchase_changes:{[op]:{schema:1,kind:'joint-create',operationId:op,actorUid:'a'}},sv_labor_guard:{expiresAt:Date.now()+60000},sv_sale_delete_relations:{config:{ready:false}},sv_commercial_pages_config:{ready:false},sv_purchase_protocol:{config:{ready:false}}};}
function evaluate(state,{uid='b',value=true,key=op,token={},identity=B.identity}={}){return vm.runInNewContext('String.prototype.matches=function(re){return re.test(String(this));};'+P.adminRead(identity),{root:snap(state),data:snap(value),auth:uid===null?null:{uid,token},$op:key});}
test('new admin clause reads only valid pending true/absent across A and B, independent of readiness and live lease',()=>{
 for(const uid of ['a','b'])for(const value of [true,null])for(const [schema,kind]of [[1,'joint-create'],[1,'list-edit'],[1,'stock-create'],[2,'commercial-commit'],[3,'commercial-commit']]){const state=fixture();Object.assign(state.sv_purchase_changes[op],{schema,kind});assert.equal(evaluate(state,{uid,value}),true);}
 const state=fixture();state.sv_permisos.admin.indiceRevision=2;assert.equal(evaluate(state),true,'reader uses current valid permissions, not creator revision');
});
test('new clause rejects unauthorized identities, invalid operations and malformed pending values',()=>{
 const changes=[s=>s.sv_chat_roles.b.rol='administrativo',s=>s.sv_chat_roles.b.rol='tecnico',s=>s.sv_chat_roles.b.activo=false,s=>delete s.sv_chat_roles.b,
  ...['balancecompra','ordenes','detalle'].map(module=>s=>s.sv_permisos.admin.indiceModulos[module]=false),s=>s.sv_permisos.admin.acciones.ventas.corregirCosto=false,s=>s.sv_permisos.admin.indiceVersion=1,
  ...[undefined,'1',-1,0.5,9007199254740992].map(revision=>s=>s.sv_permisos.admin.indiceRevision=revision),s=>s.sv_access_resets={b:{required:true}},s=>s.sv_access_resets={b:{version:2}},
  s=>delete s.sv_purchase_changes[op],s=>s.sv_purchase_changes[op].operationId='different_operation',s=>s.sv_purchase_changes[op].schema=4,s=>s.sv_purchase_changes[op].schema='1',s=>s.sv_purchase_changes[op].kind='unknown',s=>Object.assign(s.sv_purchase_changes[op],{schema:3,kind:'joint-create'})];
 for(const change of changes){const state=fixture();change(state);assert.equal(evaluate(state),false);}
 for(const options of [{uid:null},{token:{svLaborService:true}},{token:{svPasswordChangeRequired:true}},...[false,{}, {private:'secret'},'true',1].map(value=>({value})),...['unknown_operation','short','__proto__','constructor','prototype','bad/path_operation'].map(key=>({key}))])assert.equal(evaluate(fixture(),options),false,JSON.stringify(options));
 const state=fixture();state.sv_access_resets={b:{version:2}};assert.equal(evaluate(state,{token:{svAccessVersion:2}}),true);
 for(const key of ['__proto__','constructor','prototype','short','bad/path_operation']){const stored=fixture();Object.defineProperty(stored.sv_purchase_changes,key,{value:{schema:1,kind:'joint-create',operationId:key,actorUid:'a'},enumerable:true});assert.equal(evaluate(stored,{key}),false,'coherent stored intent cannot authorize invalid key '+key);}
});
test('S4 progress exposes only true or absent to a current admin with a matching durable receipt, even while paused',()=>{
 const state=fixture(),header={schema:4,kind:'exterior-close',flow:'exterior-direct',operationId:op,actorUid:'a',listKey:'L',inputHash:'a'.repeat(64)};
 state.sv_purchase_changes[op]=header;state.sv_purchase_exterior_receipts={[op]:{...header,schema:1,committed:true}};
 for(const value of [true,null])assert.equal(evaluate(state,{uid:'b',value}),true);
 for(const mutate of [s=>delete s.sv_purchase_exterior_receipts[op],s=>s.sv_purchase_exterior_receipts[op].actorUid='foreign',s=>s.sv_purchase_exterior_receipts[op].committed=false,s=>s.sv_purchase_exterior_receipts[op].inputHash='b'.repeat(64),s=>s.sv_purchase_changes[op].flow='unknown']){const bad=structuredClone(state);mutate(bad);assert.equal(evaluate(bad),false);}
 assert.equal(evaluate(state,{value:{private:'payload'}}),false);state.sv_chat_roles.b.rol='administrativo';assert.equal(evaluate(state),false);
});

test('installation changes only the point read, preserves legacy OR and grants no ancestor or other-result access',()=>{
 const r={'.read':false,sv_purchase_pending:{'.read':false,'.write':false,$op:{'.read':'oldRead','.write':'oldWrite','.validate':'oldValidate'}},sv_purchase_approvals:{$op:{'.read':'own'}},sv_purchase_approval_sources:{'.read':false},sv_purchase_changes:{$op:{'.read':'own'}}},before=structuredClone(r);
 P.install(r,'strictIdentity');const expression=r.sv_purchase_pending.$op['.read'];r.sv_purchase_pending.$op['.read']=before.sv_purchase_pending.$op['.read'];assert.deepEqual(r,before);r.sv_purchase_pending.$op['.read']=expression;
 assert.equal(vm.runInNewContext(expression,{oldRead:true,strictIdentity:false}),true);assert(!expression.includes('expiresAt'));assert(!expression.includes('/ready'));
 assert.throws(()=>P.install(r,'strictIdentity'));for(const broad of [{'.read':true,sv_purchase_pending:before.sv_purchase_pending},{sv_purchase_pending:{...before.sv_purchase_pending,'.read':true}}])assert.throws(()=>P.install(broad,'strictIdentity'));
});
