'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),P=require('../scripts/lib/purchase-exterior-draft-document-rules.cjs');
const op='draft_operation_001',now=1000,simulatorShape={type:'object',fields:{version:{type:'enum',values:[6]},parameters:{type:'object',fields:{usd:{type:'number'}},required:['usd']},complete:{type:'boolean'}},required:['version','parameters','complete']};
function snap(tree,path=[]){const read=p=>p.reduce((o,k)=>o?.[k],tree);return{child:p=>snap(tree,[...path,...String(p).split('/')]),parent:()=>snap(tree,path.slice(0,-1)),exists:()=>read(path)!==undefined&&read(path)!==null,val:()=>read(path)??null,isString:()=>typeof read(path)==='string',isNumber:()=>typeof read(path)==='number',isBoolean:()=>typeof read(path)==='boolean',hasChildren:required=>{const value=read(path);return !!value&&typeof value==='object'&&(required?required.every(k=>Object.hasOwn(value,k)):Object.keys(value).length>0);}};}
function fixture(){const root={sv_permisos:{admin:{indiceRevision:1}},sv_purchase_protocol:{config:{exteriorDirectSchema:1,ready:true}},sisventas:{listas_materiales:{L:{estado:'preparacion',_svReadRevision:2}}}},doc={schema:1,flow:'exterior-direct',status:'draft',revision:1,operationId:op,actorUid:'a',updatedAt:now,sourceReadRevision:2,simulator:{version:6,parameters:{usd:1500},complete:false}},receipt={schema:1,flow:'exterior-direct',kind:'exterior-draft-save',operationId:op,actorUid:'a',listKey:'L',inputHash:'a'.repeat(64),beforeRevision:0,afterRevision:1,sourceReadRevision:2,at:now},post=structuredClone(root);post.sv_purchase_exterior_drafts={L:doc};post.sv_purchase_exterior_draft_ops={[op]:receipt};return{root,post,doc,receipt};}
function evaluate(expression,f,{path=['sv_purchase_exterior_drafts','L'],authorized=true,reader=true,uid='a',token={},operation=op}={}){return vm.runInNewContext('String.prototype.matches=function(r){return r.test(String(this));};String.prototype.beginsWith=function(s){return this.startsWith(s);};'+expression,{auth:uid===null?null:{uid,token},authorized,reader,root:snap(f.root),data:snap(f.root,path),newData:snap(f.post,path),$listKey:'L',$op:operation,now});}
function built(){return P.build({rules:{'.read':false,'.write':false,sisventas:{listas_materiales:{$record:{'.read':'reader','.write':'original'}}},sv_purchase_protocol:{config:{}}}},{identity:'authorized',simulatorShape});}
test('standalone draft and its durable operation commit together with list/draft CAS and no server fence',()=>{
 const r=built().rules,f=fixture();a.equal(evaluate(r.sv_purchase_exterior_drafts.$listKey['.write'],f),true);a.equal(evaluate(r.sv_purchase_exterior_draft_ops.$op['.write'],f,{path:['sv_purchase_exterior_draft_ops',op]}),true);
 const edits=[x=>delete x.root.sv_purchase_protocol.config.exteriorDirectSchema,x=>x.root.sv_purchase_protocol.config.ready=false,x=>delete x.post.sv_purchase_exterior_draft_ops,x=>x.doc.sourceReadRevision=1,x=>x.receipt.beforeRevision=2,x=>x.doc.revision=2,x=>x.receipt.inputHash='invalid',x=>x.receipt.actorUid='other',x=>x.root.sisventas.listas_materiales.L.ordenesIds=['old'],x=>x.root.sv_purchase_exterior_draft_ops={[op]:{committed:true}}];
 for(const edit of edits){const x=fixture();edit(x);a.equal(evaluate(r.sv_purchase_exterior_drafts.$listKey['.write'],x),false);}
 a.equal(evaluate(r.sv_purchase_exterior_drafts.$listKey['.write'],fixture(),{authorized:false}),false);a.equal(evaluate(r.sv_purchase_exterior_drafts.$listKey['.write'],fixture(),{token:{svLaborService:true}}),false);
 const independent=fixture();independent.root.sv_labor_guard={expiresAt:now+60000};independent.root.sv_purchase_commercial_active='unrelated';a.equal(evaluate(r.sv_purchase_exterior_drafts.$listKey['.write'],independent),true,'draft never needs commercial lease/event');
});
test('reserved stock, pending journals and malformed current permission revisions cannot be hidden as a draft',()=>{
 const expression=built().rules.sv_purchase_exterior_drafts.$listKey['.write'];
 for(const [field,value]of [['stockExistenteReservado',true],['stockExistenteReservado','false'],['stockExistenteReservado',{}],['recepcionPendiente',{id:'r'}],['cancelacionPendiente',true]]){const f=fixture();f.root.sisventas.listas_materiales.L[field]=value;a.equal(evaluate(expression,f),false);}
 for(const revision of [undefined,'1',-1,0.5,9007199254740992]){const f=fixture();f.root.sv_permisos.admin.indiceRevision=revision;a.equal(evaluate(expression,f),false);}
 const untouched=fixture();untouched.root.sisventas.listas_materiales.L.stockExistenteReservado=false;a.equal(evaluate(expression,untouched),true);
});
test('an otherwise valid save cannot manufacture an extra durable operation result',()=>{
 const f=fixture(),r=built().rules.sv_purchase_exterior_draft_ops.$op,other='unrelated_operation_002';f.post.sv_purchase_exterior_draft_ops[other]={...f.receipt,operationId:other};
 a.equal(evaluate(r['.write'],f,{path:['sv_purchase_exterior_draft_ops',other],operation:other}),false);
 a.equal(evaluate(r['.write'],f,{path:['sv_purchase_exterior_draft_ops',op]}),true);
});
test('point readers preserve source access, receipts remain owner-only and committed drafts cannot be reopened',()=>{
 const f=fixture(),r=built().rules;a.equal(evaluate(r.sv_purchase_exterior_drafts.$listKey['.read'],f,{authorized:false}),true,'legitimate readonly source viewer');a.equal(evaluate(r.sv_purchase_exterior_drafts.$listKey['.read'],f,{reader:false}),false);a.equal(evaluate(r.sv_purchase_exterior_drafts.$listKey['.read'],f,{uid:null}),false);
 f.root.sv_purchase_exterior_draft_ops={[op]:structuredClone(f.receipt)};a.equal(evaluate(r.sv_purchase_exterior_draft_ops.$op['.read'],f,{path:['sv_purchase_exterior_draft_ops',op]}),true);a.equal(evaluate(r.sv_purchase_exterior_draft_ops.$op['.read'],f,{path:['sv_purchase_exterior_draft_ops',op],uid:'b'}),false);
 f.root.sv_purchase_exterior_drafts={L:{...f.doc,status:'committed'}};a.equal(evaluate(r.sv_purchase_exterior_drafts.$listKey['.write'],f),false);
});
test('PDF and image payloads have finite MIME/base64/byte-size consistency, never external URLs',()=>{
 const f=fixture(),id='b'.repeat(64),record={id,name:'fixture.pdf',mime:'application/pdf',size:1,data:'data:application/pdf;base64,AA==',analyzedAt:now};f.doc.documents={[id]:record};const r=built().rules.sv_purchase_exterior_drafts.$listKey.documents.$documentId.data,path=['sv_purchase_exterior_drafts','L','documents',id,'data'];
 a.equal(evaluate(r['.validate'],f,{path}),true);
 for(const bad of ['https://example.test/a.pdf','data:image/png;base64,AA==','data:application/pdf;base64,AAAA','data:application/pdf;base64,AA=','data:application/pdf;base64,!A==']){record.data=bad;a.equal(evaluate(r['.validate'],f,{path}),false);}
});
test('PDF application preserves the optional canonical quotation/invoice selection only',()=>{
 const f=fixture(),id='b'.repeat(64),record={id,name:'fixture.pdf',mime:'application/pdf',size:1,data:'data:application/pdf;base64,AA==',analyzedAt:now};f.doc.documents={[id]:record};const attachment=built().rules.sv_purchase_exterior_drafts.$listKey.documents.$documentId,path=['sv_purchase_exterior_drafts','L','documents',id,'type'];
 for(const type of ['cotizacion','factura_compra']){record.type=type;a.equal(evaluate(attachment.type['.validate'],f,{path}),true);}
 for(const type of ['factura','otro',{},true]){record.type=type;a.equal(evaluate(attachment.type['.validate'],f,{path}),false);}
 a.equal(P.documentShape.required.includes('type'),false);a.equal(attachment.$unknown['.validate'],false);
});
test('discard physically deletes the draft and all files, paired with a minimal counter and immutable receipt',()=>{
 function prepare(){const f=fixture();f.root.sv_purchase_exterior_drafts={L:structuredClone(f.doc)};delete f.post.sv_purchase_exterior_drafts.L;Object.assign(f.receipt,{kind:'exterior-draft-discard',beforeRevision:1,afterRevision:2});f.post.sv_purchase_exterior_draft_counters={L:{schema:1,status:'discarded',revision:2,operationId:op,actorUid:'a',inputHash:f.receipt.inputHash,sourceReadRevision:2,updatedAt:now}};return f;}
 const rules=built().rules,paths=[['sv_purchase_exterior_drafts','L'],['sv_purchase_exterior_draft_counters','L'],['sv_purchase_exterior_draft_ops',op]],nodes=[rules.sv_purchase_exterior_drafts.$listKey,rules.sv_purchase_exterior_draft_counters.$listKey,rules.sv_purchase_exterior_draft_ops.$op];
 for(let i=0;i<paths.length;i++)a.equal(evaluate(nodes[i]['.write'],prepare(),{path:paths[i]}),true);
 for(const change of [f=>delete f.post.sv_purchase_exterior_draft_counters,f=>delete f.post.sv_purchase_exterior_draft_ops,f=>f.post.sv_purchase_exterior_drafts.L=structuredClone(f.root.sv_purchase_exterior_drafts.L),f=>f.root.sv_purchase_exterior_drafts.L.status='committed',f=>f.receipt.beforeRevision=0,f=>f.post.sv_purchase_exterior_draft_counters.L.actorUid='other',f=>f.post.sv_purchase_exterior_draft_counters.L.inputHash='b'.repeat(64),f=>f.root.sv_permisos.admin.indiceRevision=.5,f=>f.root.sisventas.listas_materiales.L.stockExistenteReservado=true]){for(let i=0;i<paths.length;i++){const f=prepare();change(f);a.equal(evaluate(nodes[i]['.write'],f,{path:paths[i]}),false);}}
 const f=fixture();f.doc.status='discarded';f.receipt.kind='exterior-draft-discard';a.equal(evaluate(rules.sv_purchase_exterior_drafts.$listKey.status['.write'],f,{path:['sv_purchase_exterior_drafts','L','status']}),false,'old archive-only discard is no longer permitted');
});
test('a deleted preparation can reopen only after its monotonic counter; an old save cannot replay',()=>{
 const f=fixture(),r=built().rules.sv_purchase_exterior_drafts.$listKey;f.root.sv_purchase_exterior_draft_counters={L:{revision:2}};a.equal(evaluate(r['.write'],f),false);f.doc.revision=3;f.receipt.beforeRevision=2;f.receipt.afterRevision=3;a.equal(evaluate(r['.write'],f),true);
});
test('factory leaves every original/index permission intact and closes unknown draft fields',()=>{
 const r=built().rules;a.equal(r.sisventas.listas_materiales.$record['.write'],'original');a.equal(r.sv_purchase_exterior_drafts['.write'],false);a.equal(r.sv_purchase_exterior_draft_ops['.read'],false);a.equal(r.sv_purchase_exterior_drafts.$listKey.$unknown['.validate'],false);a.equal(r.sv_purchase_exterior_drafts.$listKey.simulator.exteriorAppliedAt['.validate'],false);a.equal(r.sv_purchase_exterior_drafts.$listKey.documents.$documentId.$unknown['.validate'],false);
 for(const bad of [{rules:{'.write':true}},{rules:{'.read':true}}])a.throws(()=>P.build(bad,{identity:'authorized',simulatorShape}));
});
test('existing save has no parent write and documents are create-only, never mutable or deletable',()=>{
 const f=fixture(),r=built().rules.sv_purchase_exterior_drafts.$listKey;f.root.sv_purchase_exterior_drafts={L:structuredClone(f.doc)};f.doc.revision=2;f.doc.operationId='draft_resave_002';f.receipt.operationId=f.doc.operationId;f.receipt.beforeRevision=1;f.receipt.afterRevision=2;delete f.post.sv_purchase_exterior_draft_ops[op];f.post.sv_purchase_exterior_draft_ops[f.doc.operationId]=f.receipt;
 a.equal(evaluate(r['.write'],f),false);a.equal(evaluate(r.simulator['.write'],f,{path:['sv_purchase_exterior_drafts','L','simulator']}),true);
 const id='b'.repeat(64),doc={id,name:'f.pdf',mime:'application/pdf',size:1,data:'data:application/pdf;base64,AA==',analyzedAt:now};f.doc.documents={[id]:doc};a.equal(evaluate(r.documents.$documentId['.write'],f,{path:['sv_purchase_exterior_drafts','L','documents',id]}),true);
 f.root.sv_purchase_exterior_drafts.L.documents={[id]:structuredClone(doc)};a.equal(evaluate(r.documents.$documentId['.write'],f,{path:['sv_purchase_exterior_drafts','L','documents',id]}),false);delete f.doc.documents[id];a.equal(evaluate(r.documents.$documentId['.write'],f,{path:['sv_purchase_exterior_drafts','L','documents',id]}),false);
});
