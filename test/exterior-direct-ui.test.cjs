'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const sourceRoot=path.resolve(process.env.SV_PURCHASE_SOURCE_ROOT||path.join(__dirname,'..'));
const purchaseSource=fs.readFileSync(path.join(sourceRoot,'js/modules/purchase-orders.js'),'utf8');
const editorSource=fs.readFileSync(path.join(sourceRoot,'js/modules/exterior-preparation.js'),'utf8');
const clone=value=>JSON.parse(JSON.stringify(value));
const simulator=()=>({version:6,complete:true,parameters:{usd:1000,usdtExchange:'manual'},rows:[{key:'P|0|F',productKey:'P',sourceLine:0,code:'P',qty:2,needed:2,existing:0,method:'exterior',agreed:1,providerKey:'F'}],extras:[],result:{orderTotal:2000}});
function fixture({gathered=false,sourceRevision=7,initialDraft=null}={}){
 const list={fbKey:'L',numero:'Lista ficticia',origen:'stock_paraguay',estado:'preparacion',items:[],simuladorParaguay:{version:6,parameters:{usdtExchange:'manual'}}};
 if(gathered){list._svReadRevision=sourceRevision;list.gatherAdditions=[{operationId:'fixture_gather_1',revision:sourceRevision,baseDraftRevision:initialDraft?.revision??0,simulator:{version:6,parameters:{usdtExchange:'manual'},rows:[],extras:[],complete:false}}];}
 const business={list:clone(list),sale:{items:[{precioUnitario:123.45,costoUnitarioCompra:75}],pagos:[{monto:10}],comision:7},stock:{general:7,reservado:2,enCompra:3}};
 const calls=[],notices=[],reads=[];let draft=clone(initialDraft),counter=null,opened,pending=null;const commercialCalls=[];
 const user={uid:'actor'},root={currentUserUid:'actor',currentRole:'admin',currentUser:'Administrador ficticio',fbAuth:{currentUser:user},fbDB:{},PERMISOS_ROLES:{admin:{indiceRevision:1}},permisoModulo:()=>true,svCapturarContextoOperacion:()=>()=>true,prodData:{},proveedoresData:[],SVPurchasePDF:{},SVExteriorPreparation:{open:ctx=>{opened=ctx;},previousExpenses:()=>null},notify:message=>notices.push(message),SVGuardedWrites:{errorMessage:error=>error.message},fbRef:(_db,p)=>p,fbGet:async p=>{reads.push(p);return{val:()=>clone(business.list)};}};
 const api={captureDraft:async()=>({draft:clone(draft),counter:clone(counter),discarded:draft===null&&counter!==null,revision:draft?.revision??counter?.revision??0}),watchDraft:()=>()=>{},hasPending:()=>pending!==null,resolvePending:async()=>{const result=pending;if(result===null)return{pending:false};pending=null;return clone(result);}};
 for(const action of ['saveDraft','discardDraft','closeExteriorPurchase'])api[action]=async input=>{
  calls.push({action,input:clone(input)});assert.equal(input.listKey,'L');assert.equal(input.expectedRevision,draft?.revision??counter?.revision??0,'CAS uses the reviewed revision');
  const operationId='fixture_operation_'+calls.length;
  draft={...draft,schema:1,flow:'exterior-direct',status:action==='saveDraft'?'draft':action==='discardDraft'?'discarded':'committed',revision:input.expectedRevision+1,operationId};
  if(input.snapshot)draft.simulator=clone(input.snapshot);if(input.documents)draft.documents={...draft.documents,...clone(input.documents)};
  const revision=draft.revision;if(action==='discardDraft'){counter={schema:1,status:'discarded',revision,operationId};draft=null;}
  return{committed:true,projected:true,operationId,draftRevision:revision,kind:{saveDraft:'exterior-draft-save',discardDraft:'exterior-draft-discard',closeExteriorPurchase:'exterior-close'}[action],listKey:input.listKey};
 };
 require('./helpers/purchase-action-ui-fixture.cjs').configure(root);
 root.SVPurchaseCommercial={capture:async path=>{reads.push(path);assert.equal(path,'sisventas/listas_materiales/L');return{value:clone(business.list),expectedHash:'a'.repeat(64)};},execute:async(kind,input,snapshot)=>{assert.equal(kind,'discard-preparation');assert.equal(input.listKey,'L');assert.deepEqual(snapshot.value,business.list);commercialCalls.push(kind);business.list=null;return{committed:true,projected:true};},hasPending:()=>false};
 root.SVPurchaseGatherDraftView=require(path.join(sourceRoot,'js/core/purchase-gather-draft-view.js'));root.SVPurchaseExteriorDirect=api;root.SVPurchaseExteriorClosePlan={countBusinessRecords:()=>({records:5,maxRecords:64,overLimit:false})};
 const document={addEventListener(){},getElementById:()=>null,querySelectorAll:()=>[]};
 vm.runInNewContext(purchaseSource,{window:root,document,structuredClone,console,setTimeout,clearTimeout,URL,AbortController},{filename:'purchase-orders.js'});
 const state=root.SisVentasCompras.state;state.activeList=list;state.lists=[list];
 return{root,state,list,business,calls,commercialCalls,notices,reads,api,open:async()=>{await root.ocAbrirSimuladorParaguay();assert.ok(opened,'real public exterior entry point opened');return opened;},draft:()=>draft,setDraft:value=>{draft=clone(value);},setPending:value=>{pending=clone(value);}};
}
function actions(ctx,confirm=true){
 const log=[],review=simulator(),c={ctx,root:{currentUser:'Administrador ficticio',svConfirm:async()=>confirm},money:value=>String(value),d:{saved:{}},cleanState:'before',dirty:true,busy:false,gatherPending:false,status:'',readOnly:false,frozen:false,purchaseClosed:false,reopenRequired:false,copy:clone,editState:()=>'edited',owner:'actor',current:()=>true,blocked:()=>false,render:()=>review,calculateDraft:()=>review,refreshSaveState(){},close:force=>log.push(['close',force]),frame:{querySelector:()=>null},el:{contains:()=>false},document:{activeElement:null,body:{}},mayClosePurchase:()=>true,maySeparate:()=>false,ownRecovery:()=>false,num:value=>Number(value)||0};
 vm.createContext(c);const start=editorSource.indexOf('    function draftSnapshot('),end=editorSource.indexOf('    function close(force)',start);assert.ok(start>=0&&end>start);vm.runInContext(editorSource.slice(start,end),c);
 c.ownRecovery=()=>ctx.recoveryState?.()?.pending===true;c.recoveryUnavailable=()=>ctx.recoveryState?.()?.unavailable===true;c.blocked=()=>c.reopenRequired||c.ownRecovery()||c.recoveryUnavailable();
 return{c,log};
}
test('real exterior entry point saves only standalone draft and preserves business originals',async()=>{
 const f=fixture(),before=clone(f.business),ctx=await f.open(),saved=await ctx.saveDraft(simulator());
 assert.equal(saved.version,6);assert.deepEqual(f.calls.map(x=>x.action),['saveDraft']);assert.equal(f.draft().revision,1);assert.equal(f.draft().simulator.exteriorAppliedAt,undefined);assert.deepEqual(f.business,before);assert.equal(f.reads.length,0,'draft save does not reread source lists');
});
test('PDF is separated from simulator and kept in draft documents without source writes',async()=>{
 const f=fixture(),before=clone(f.business),ctx=await f.open(),doc={id:'a'.repeat(64),name:'Ficticio.pdf',size:9,mime:'application/pdf',data:'data:application/pdf;base64,JVBERi0xLjQK',analyzedAt:1};
 await ctx.saveDraft({...simulator(),pdfImport:doc});assert.equal(f.calls[0].input.snapshot.pdfImport,undefined);assert.deepEqual(f.calls[0].input.documents[doc.id],doc);assert.deepEqual(f.draft().documents[doc.id],doc);assert.deepEqual(f.business,before);
 const bad=fixture(),badCtx=await bad.open();await assert.rejects(badCtx.saveDraft({...simulator(),pdfImport:{...doc,size:2097153}}),/comprobante/);assert.equal(bad.calls.length,0);
});
test('discard deletes the standalone snapshot and source through its protected command, preserving sale and stock',async()=>{
 const f=fixture(),ctx=await f.open();await ctx.saveDraft(simulator());const before=clone(f.business);await ctx.discardDraft();
 assert.equal(f.draft(),null);assert.equal(f.business.list,null);assert.deepEqual(f.calls.map(x=>x.action),['saveDraft','discardDraft']);assert.deepEqual(f.commercialCalls,['discard-preparation']);assert.deepEqual(f.business.sale,before.sale);assert.deepEqual(f.business.stock,before.stock);assert.deepEqual(f.reads,['sisventas/listas_materiales/L']);assert.equal(f.state.lists.length,0);
});

test('Cancel on the single final confirmation performs no save and no business operation',async()=>{
 const f=fixture(),ctx=await f.open(),before=clone(f.business),{c,log}=actions(ctx,false);await c.save(true);assert.equal(f.calls.length,0);assert.equal(f.draft(),null);assert.deepEqual(f.business,before);assert.deepEqual(log,[]);assert.equal(c.busy,false);
});
test('final button sends unsaved reviewed snapshot once and closes only after projected receipt',async()=>{
 const f=fixture(),ctx=await f.open(),{c,log}=actions(ctx);await c.save(true);assert.deepEqual(f.calls.map(x=>x.action),['closeExteriorPurchase']);assert.equal(f.calls[0].input.snapshot.rows[0].agreed,1);assert.equal(f.calls[0].input.expectedRevision,0);assert.deepEqual(log,[['close',true]]);assert.equal(f.reads.length,1,'source list refresh follows confirmed final operation only');assert.equal(c.busy,false);
});
test('concurrent draft change does not silently replace the editor review revision',async()=>{
 const f=fixture(),ctx=await f.open();f.setDraft({schema:1,flow:'exterior-direct',status:'draft',revision:1,operationId:'other_operation',simulator:simulator()});await assert.rejects(ctx.saveDraft(simulator()),/CAS uses the reviewed revision/);assert.equal(f.calls[0].input.expectedRevision,0);assert.equal(f.draft().operationId,'other_operation');
});
test('missing adapter and unprojected final ACK preserve form and expose no false success',async()=>{
 for(const missing of [true,false]){const f=fixture(),ctx=await f.open();if(missing)delete f.root.SVPurchaseExteriorDirect;else f.api.closeExteriorPurchase=async()=>({committed:true,projected:false,operationId:'fixture_operation_1',draftRevision:1});const {c,log}=actions(ctx);await c.save(true);assert.deepEqual(log,[]);assert.match(c.status,/disponible|confirm/);assert.equal(c.busy,false);}
});
test('role or permission revision revoked during save cannot update the visible editor',async()=>{
 for(const change of [f=>{f.root.currentRole='tecnico';},f=>{f.root.PERMISOS_ROLES.admin.indiceRevision++;}]){const f=fixture(),ctx=await f.open(),original=f.api.saveDraft;f.api.saveDraft=async input=>{const result=await original(input);change(f);return result;};await assert.rejects(ctx.saveDraft(simulator()),/sesión|permisos/i);assert.equal(f.reads.length,0);}
});
test('already applied historical preparation is read-only and never restored or repriced',async()=>{
 const f=fixture();f.list.simuladorParaguay.exteriorAppliedAt=123;const ctx=await f.open(),before=clone(f.business);assert.equal(ctx.closed,true);await assert.rejects(ctx.saveDraft(simulator()),/registrados/);assert.equal(f.calls.length,0);assert.deepEqual(f.business,before);
});
test('visible card watches are bounded to 15 and stopped callbacks cannot retire replacements',()=>{
 let serial=1,stops=0,rendered=0;const calls=[],observers=[],cards=Array.from({length:20},(_,i)=>({dataset:{exteriorDraftKey:'L'+i},isConnected:true,querySelector:()=>null,appendChild(){}}));
 const document={hidden:false,createElement:()=>({dataset:{},setAttribute(){}})},window={SVPurchaseExteriorDirect:{watchDraftCard(input,callback){calls.push({input,callback});return()=>{stops++;};}},IntersectionObserver:class{constructor(callback){this.callback=callback;observers.push(this);}observe(){}disconnect(){}}};
 window.permisoModulo=()=>true;const c={window,document,Map,structuredClone,captureReadContext:()=>({serial}),sameReadContext:context=>context.serial===serial,purchasePageVisible:()=>true,renderBalanceCompra:()=>{rendered++;}};
 vm.createContext(c);const start=purchaseSource.indexOf('  var exteriorDraftViews='),end=purchaseSource.indexOf('  async function captureExteriorDraft(',start);assert.ok(start>=0&&end>start);vm.runInContext(purchaseSource.slice(start,end),c);
 for(const card of cards)c.exteriorDraftStatusViews.set(card.dataset.exteriorDraftKey,{context:{serial},known:true,status:'draft'});const target={querySelectorAll:()=>cards};c.watchExteriorDraftCards(target);observers.at(-1).callback(cards.map(target=>({target,isIntersecting:true})));assert.equal(calls.length,15);
 const first=calls[0];c.stopExteriorDraftCard('L0');observers.at(-1).callback([{target:cards[0],isIntersecting:true}]);assert.equal(calls.length,16);const beforeLate=stops;
 first.callback({draft:null,revision:0});assert.equal(stops,beforeLate,'retired callback must not stop new subscription for same key');assert.equal(rendered,0);
 calls.at(-1).callback({simulator:{version:6,rows:[]}});assert.equal(rendered,1);serial++;calls.at(-1).callback({draft:{schema:1,flow:'exterior-direct',status:'draft',revision:1},revision:1});assert.equal(rendered,1,'revoked context cannot publish new card data');
 c.stopExteriorDraftCards();assert.equal(stops,16);document.hidden=true;c.watchExteriorDraftCards(target);assert.equal(calls.length,16,'hidden page starts no new reads');
});
test('candidate discovery uses source list kind, not an already modified sale or catalogue',()=>{
 const c={exteriorDraftStatus:()=>null,saleRef:()=>null,window:{}};vm.createContext(c);
 const start=purchaseSource.indexOf('  function balanceExplicitExteriorList('),end=purchaseSource.indexOf('\n  window.ocRenombrarCompra',start);assert.ok(start>=0&&end>start);vm.runInContext(purchaseSource.slice(start,end),c);
 assert.equal(c.balanceTieneCompraExterior({fbKey:'L',origen:'venta',estado:'preparacion'}),false);const meta={numero:'Compra ficticia',fecha:'2026-12-06',usuario:'Operador ficticio',ts:1,estado:'preparacion'};assert.equal(c.balanceTieneCompraExterior({...meta,origen:'stock_paraguay'}),true);assert.equal(c.balanceTieneCompraExterior({...meta,origen:'conjunta',sources:[{listId:'a',ventaFbKey:'sale_a'},{listId:'b',ventaFbKey:'sale_b'}]}),true);
});
test('canonical final preview reproduces the 9-cent witness without changing the generic calculation',()=>{
 const api=require(path.join(sourceRoot,'js/modules/exterior-preparation.js')),Quote=require(path.join(sourceRoot,'js/core/purchase-exterior-close-money.v1.js'));
 const row=(id,qty,agreed)=>({key:id,productKey:id,code:id,description:id,needed:qty,existing:0,qty,method:'exterior',agreed,baselineUnit:20,providerKey:'F',reference:{amount:agreed,currency:'USD'}});
 const rows=[{...row('A',2,1),existing:1,qty:1,requestedQty:1,stockUnit:20},row('B',3,1.5)];for(let i=1;i<61;i++)rows.push(row('P'+i,i===60?1.25:1,1.5));
 const snapshot=api.calculateDraft({parameters:{usd:1000,payment:'USDT',usdt:1012.5,usdtPerUsd:1.01,balance:10,valuation:'historic',historic:900,fee:0,remoteTotalARS:37.125,revenue:20000,baseline:100},rows,extras:[{...row('EX',2,2),destination:'stock'}],chosen:'remote'}),before=clone(snapshot);
 const preview=api.canonicalClosePreview(snapshot,Quote),quote=Quote.quote(snapshot),total=quote.rows.reduce((n,row)=>n+row.landedCents,0);
 assert.equal(Math.round(snapshot.result.orderTotal*100),10104680,'the old estimate remains an explicit regression witness');assert.equal(total,10104671);assert.equal(Math.round(preview.result.orderTotal*100),total);assert.equal(preview.result.purchaseBreakdown.length,quote.rows.length);
 for(let i=0;i<quote.rows.length;i++)assert.equal(Math.round(preview.result.purchaseBreakdown[i].total*100),quote.rows[i].landedCents);
 assert.deepEqual(snapshot,before,'display never rewrites the snapshot or historical inputs');assert.throws(()=>api.canonicalClosePreview(snapshot,{}),/cálculo exacto/);
});
test('record limit is explained before consent or any SDK final operation',async()=>{
 const f=fixture(),ctx=await f.open();f.root.SVPurchaseExteriorClosePlan.countBusinessRecords=()=>({records:70,maxRecords:64,overLimit:true});const {c,log}=actions(ctx);let asked=0;c.root.svConfirm=async()=>{asked++;return true;};await c.save(true);assert.match(c.status,/70.*64/);assert.equal(asked,0);assert.equal(f.calls.length,0);assert.deepEqual(log,[]);
});
test('real discard card captures CAS before confirmation and rejects a newer concurrent draft',async()=>{
 const f=fixture(),ctx=await f.open();await ctx.saveDraft(simulator());const before=clone(f.business);
 f.root.svConfirm=async()=>{f.setDraft({...f.draft(),revision:2,operationId:'concurrent_operation'});return true;};
 await f.root.ocEliminarPreparacionExterior('L');assert.equal(f.calls.at(-1).action,'discardDraft');assert.equal(f.calls.at(-1).input.expectedRevision,1);assert.equal(f.draft().revision,2);assert.equal(f.draft().status,'draft');assert.deepEqual(f.business,before);assert.ok(f.notices.some(message=>/CAS uses the reviewed revision/.test(message)));assert.ok(!f.notices.some(message=>/Preparación descartada/.test(message)));
});
test('uncertain draft ACK blocks a new timestamped save and verification restores confirmed draft without another write',async()=>{
 const f=fixture(),ctx=await f.open(),original=f.api.saveDraft;f.api.saveDraft=async input=>{const result=await original(input);f.setPending(result);throw Error('ACK incierto ficticio');};
 await assert.rejects(ctx.saveDraft(simulator()),/ACK incierto/);const before=clone(f.business),{c,log}=actions(ctx);await c.save(false);await c.save(true);assert.equal(f.calls.length,1,'no new inputHash or save while pending');
 await c.preparationAction('recover');assert.equal(f.calls.length,1);assert.equal(f.reads.length,0);assert.deepEqual(f.business,before);assert.equal(c.d.saved.version,6);assert.equal(c.dirty,false);assert.equal(c.reopenRequired,false);assert.deepEqual(log,[]);assert.match(c.status,/guardada y verificada/);
 f.api.saveDraft=original;await ctx.saveDraft(simulator());assert.equal(f.calls[1].input.expectedRevision,1,'verified draft revision advances the editor CAS');
});
test('reopening an editor with uncertain final ACK verifies the same result and closes once',async()=>{
 const f=fixture(),ctx=await f.open(),original=f.api.closeExteriorPurchase;f.api.closeExteriorPurchase=async input=>{const result=await original(input);f.setPending(result);throw Error('ACK incierto ficticio');};
 await assert.rejects(ctx.closeExteriorPurchase(simulator()),/ACK incierto/);const reopened=await f.open(),{c,log}=actions(reopened);await c.preparationAction('recover');assert.equal(f.calls.length,1);assert.equal(f.reads.length,1);assert.deepEqual(log,[['close',true]]);assert.equal(c.purchaseClosed,true);assert.equal(c.busy,false);
});
test('recovery error or wrong-list receipt keeps the editor open and preserves business',async()=>{
 for(const otherList of [false,true]){const f=fixture(),ctx=await f.open(),before=clone(f.business);f.setPending({committed:true,projected:true,operationId:'fixture_other_operation',draftRevision:1,kind:'exterior-close',listKey:'OTHER'});if(!otherList)f.api.resolvePending=async()=>{throw Error('La verificación sigue pendiente');};const {c,log}=actions(ctx);await c.preparationAction('recover');assert.deepEqual(log,[]);assert.equal(c.busy,false);assert.match(c.status,/pendiente|intento/);assert.deepEqual(f.business,before);assert.equal(f.reads.length,0);}
});

for(const reason of ['actor','roleRevision','database','permission','list'])test('discard holds original consent through '+reason+' change',async()=>{
 const f=fixture();await f.open();
 const before=clone(f.business);f.root.svConfirm=async()=>{
  if(reason==='actor'){f.root.fbAuth.currentUser={uid:'other'};f.root.currentUserUid='other';}
  if(reason==='database')f.root.fbDB={};
  if(reason==='roleRevision')f.root.PERMISOS_ROLES.admin.indiceRevision++;
  if(reason==='permission')f.root.permisoModulo=()=>false;
  if(reason==='list')f.state.lists[0]._svReadRevision=19;
  return true;
 };
 await f.root.ocEliminarPreparacionExterior('L');
 assert.equal(f.calls.length,0);assert.deepEqual(f.business,before);
 assert.ok(!f.notices.some(message=>/Preparación descartada/.test(message)));
});

test('Finalizar caller forwards the reviewed gather source revision without an automatic draft save',async()=>{const f=fixture({gathered:true}),ctx=await f.open();assert(ctx.gatherReview);await ctx.closeExteriorPurchase(simulator());assert.deepEqual(f.calls.map(x=>x.action),['closeExteriorPurchase']);assert.equal(f.calls[0].input.expectedSourceRevision,7);assert.equal(f.calls[0].input.expectedRevision,0);});
test('Finalizar caller rejects a changed source revision before invoking the adapter',async()=>{const f=fixture({gathered:true}),ctx=await f.open();f.list._svReadRevision=8;await assert.rejects(ctx.closeExteriorPurchase(simulator()),/misma revisión/);assert.equal(f.calls.length,0);assert.equal(f.commercialCalls.length,0);});
test('a gather awaiting canonical draft revision never forces a draft save to finalize',async()=>{const f=fixture({gathered:true}),ctx=await f.open(),{c,log}=actions(ctx);c.gatherPending=!!ctx.gatherReview;await c.save(true);assert.equal(f.calls.length,0);assert.equal(f.commercialCalls.length,0);assert.deepEqual(log,[]);});
test('Finalizar caller rejects a revoked actor without changing reviewed grouping',async()=>{const f=fixture({gathered:true}),ctx=await f.open();f.root.currentRole='tecnico';await assert.rejects(ctx.closeExteriorPurchase(simulator()),/sesión|permisos/i);assert.equal(f.calls.length,0);assert.equal(f.list._svReadRevision,7);});
test('Finalizar cannot replace a discordant draft source revision through a current gather view',async()=>{const initialDraft={schema:1,flow:'exterior-direct',status:'draft',revision:1,sourceReadRevision:6,operationId:'previous_draft_1',simulator:simulator()},f=fixture({gathered:true,initialDraft}),ctx=await f.open();assert(ctx.gatherReview);await assert.rejects(ctx.closeExteriorPurchase(simulator()),/misma revisión/);assert.equal(f.calls.length,0);assert.equal(f.commercialCalls.length,0);assert.deepEqual(f.draft(),initialDraft);});
test('Descartar desde editor conserva la revisión de origen revisada al abrir',async()=>{
 const f=fixture({gathered:true}),ctx=await f.open();
 await ctx.discardDraft();
 assert.equal(f.calls[0].input.expectedSourceRevision,7);
 assert.equal(f.calls[0].input.expectedRevision,0);
});
test('Descartar desde editor rechaza la lista renovada sin tocar el guardado',async()=>{
 const f=fixture({gathered:true}),ctx=await f.open();
 f.state.lists[0]._svReadRevision=8;
 await assert.rejects(async()=>ctx.discardDraft(),/cambió|revisión/);
 assert.deepEqual(f.calls,[]);assert.deepEqual(f.commercialCalls,[]);
});
test('acuse de descarte recuperado con borrador nulo cierra una vez sin reenviar',async()=>{
 const f=fixture(),ctx=await f.open(),original=f.api.discardDraft;
 f.api.discardDraft=async input=>{const receipt=await original(input);f.setPending(receipt);throw Error('corte');};
 await assert.rejects(ctx.discardDraft(),/corte/);
 const reopened=await f.open(),{c,log}=actions(reopened);
 await c.preparationAction('recover');
 assert.deepEqual(log,[['close',true]]);assert.equal(f.draft(),null);
 assert.equal(f.calls.length,1);assert.deepEqual(f.commercialCalls,['discard-preparation']);
});
