'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(process.env.SV_PURCHASE_SOURCE_ROOT||path.join(__dirname,'..'));
const source=fs.readFileSync(process.env.SV_PURCHASE_COLLAPSE_SOURCE||path.join(root,'js/modules/purchase-orders.js'),'utf8');
const {createDocument}=require(path.join(root,'test/helpers/exterior-tabs-dom.cjs'));
function extract(name,next){const a=source.indexOf('  function '+name+'('),z=source.indexOf(next,a);assert(a>=0&&z>a);return source.slice(a,z);}
test('real grouping preserves draft identity so one legitimate visible card subscribes its simulator and generic sale remains excluded',()=>{
 const document=createDocument(),target=document.createElement('div');target.id='balance-compra-content';document.body.appendChild(target);
 const toolbar=document.createElement('div');toolbar.className='bc-toolbar';const actions=document.createElement('div');actions.className='bc-toolbar-actions';toolbar.appendChild(actions);target.appendChild(toolbar);
 const grid=document.createElement('div');target.appendChild(grid);const heading=document.createElement('h3');heading.textContent='Activas sin finalizar';grid.appendChild(heading);
 const calls=[],observers=[],window={permisoModulo:()=>true,SVPurchaseExteriorDirect:{watchDraftCard(input,callback){calls.push({input,callback});return()=>{};}},IntersectionObserver:class{constructor(callback){this.callback=callback;observers.push(this);}observe(){}disconnect(){}}};
 const context={document,window,Map,Set,structuredClone,captureReadContext:()=>({epoch:1}),sameReadContext:c=>c.epoch===1,purchasePageVisible:()=>true,renderBalanceCompra(){}};vm.createContext(context);
 const a=source.indexOf('  var exteriorDraftViews='),z=source.indexOf('  async function captureExteriorDraft(',a);assert(a>=0&&z>a);vm.runInContext(source.slice(a,z),context);
 vm.runInContext(extract('balanceExplicitExteriorList','\n  window.ocRenombrarCompra'),context);context.saleRef=()=>null;
 const sources=[{fbKey:'saved',origen:'venta',estado:'preparacion'},{fbKey:'generic',origen:'venta',estado:'preparacion'}];
 context.exteriorDraftStatusViews.set('saved',{context:{epoch:1},known:true,status:'draft'});context.exteriorDraftStatusViews.set('generic',{context:{epoch:1},known:true,status:null});
 const admitted=sources.filter(list=>context.balanceTieneCompraExterior(list));assert.deepEqual(admitted.map(l=>l.fbKey),['saved']);
 for(const list of admitted){const card=document.createElement('article');card.className='card bc-card';card.setAttribute('data-exterior-draft-key',list.fbKey);const head=document.createElement('div');head.className='bc-head';const title=document.createElement('h2');title.textContent='Preparación guardada';head.appendChild(title);card.appendChild(head);const input=document.createElement('input');input.value='captura intacta';card.appendChild(input);grid.appendChild(card);}
 const input=grid.querySelector('input');vm.runInContext(extract('collapseExteriorSections','\n  function renderBalanceCompra('),context);context.collapseExteriorSections(target,new Set(),1,0);
 context.watchExteriorDraftCards(target);const cards=target.querySelectorAll('[data-exterior-draft-key]');assert.equal(cards.length,1,'grouping must retain the key used by the real watcher');assert.equal(cards[0].dataset.exteriorDraftKey,'saved');assert.equal(target.querySelector('input'),input);assert.equal(input.value,'captura intacta');
 observers.at(-1).callback(cards.map(target=>({target,isIntersecting:true})));assert.equal(calls.length,1);assert.equal(calls[0].input.listKey,'saved');calls[0].callback({simulator:{version:6,rows:[{qty:2}]}});assert.equal(context.exteriorCardSimulator({fbKey:'saved'}).rows[0].qty,2);assert.equal(context.exteriorDraftView({fbKey:'saved'}),null,'display data must not fabricate a captured draft or CAS revision');context.stopExteriorDraftCards();
});
