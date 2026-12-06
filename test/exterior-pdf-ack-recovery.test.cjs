'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const sourceRoot=path.resolve(process.env.SV_PURCHASE_SOURCE_ROOT||path.join(__dirname,'..'));
const source=fs.readFileSync(path.join(sourceRoot,'js/modules/exterior-preparation.js'),'utf8'),Prep=require(path.join(sourceRoot,'js/modules/exterior-preparation.js'));
const clone=structuredClone;
function section(start,end){const a=source.indexOf(start),b=source.indexOf(end,a);assert.ok(a>=0&&b>a,'current UI section is required');return source.slice(a,b);}
class Control{
 constructor(attr){this.attributes=new Set(attr?[attr]:[]);this.disabled=false;this.hidden=false;this.isConnected=true;this.textContent='';this.classList={toggle(){}};}
 setAttribute(name){this.attributes.add(name);}hasAttribute(name){return this.attributes.has(name);}focus(){}
}
function fixture(mode){
 const input={key:'P|0|F',productKey:'P',code:'P',description:'Producto ficticio',sourceLine:0,needed:1,qty:1,existing:0,method:'exterior',providerKey:'F',provider:'Proveedor ficticio',agreed:1,reference:{amount:1,currency:'USD'},baselinePart:50};
 const initial=Prep.calculateDraft({rows:[input],extras:[],parameters:{usd:100,payment:'USD',remoteTotalARS:0,revenue:200,baseline:50},chosen:'remote'});
 const d={saved:clone(initial),rows:clone(initial.rows),extras:[],parameters:clone(initial.parameters),chosen:'remote'},business={sale:{total:242,items:[{punit:200}],pagos:[{monto:20}]},inventory:{general:7,reservado:2,enCompra:3}},before=clone(business);
 const doc={id:'a'.repeat(64),name:'Comprobante ficticio.pdf',size:9,mime:'application/pdf',data:'data:application/pdf;base64,JVBERi0xLjQK',analyzedAt:1,type:'cotizacion'};
 let pending=false,live=true,writes=0,resolves=0,renders=0,persisted=null,documents={},buttons=[],controls=[],notice;
 const actions={appendChild(button){buttons.push(button);controls.push(button);}};
 const frame={querySelector(selector){if(selector==='.ep-foot-actions')return actions;if(selector==='.ep-foot > [role=status]')return notice;const match=selector.match(/^\[([^=\]]+)\]$/);return match?controls.find(node=>node.hasAttribute(match[1]))||null:null;},querySelectorAll(selector){return selector==='input,select,button'||selector==='button,input,select'?controls:[];}};
 const ctx={direct:true,available:()=>7,resolvePending:async()=>{resolves++;assert.ok(pending);pending=false;return{committed:true,projected:true,kind:'exterior-draft-save',listKey:'L',operationId:'fixture_pdf_operation',draftRevision:1,simulator:clone(persisted),documents:clone(documents)};},saveDraft:async payload=>{
  writes++;assert.equal(payload.pdfImport.id,doc.id);
  if(mode==='permanent')throw Error('Comprobante rechazado');
  persisted=clone(payload);delete persisted.pdfImport;documents[doc.id]=clone(payload.pdfImport);
  if(mode==='revoked'){live=false;pending=true;controls.forEach(node=>{node.isConnected=false;});throw Error('La sesión fue revocada');}
  if(mode==='uncertain'){pending=true;throw Error('ACK incierto');}
  return clone(persisted);
 }};
 const c={ctx,d,root:{currentUser:'Administrador ficticio'},frame,el:{contains:()=>false},document:{body:{},activeElement:null,createElement:()=>new Control()},readOnly:false,frozen:false,busy:false,status:'',dirty:true,cleanState:'older',owner:'actor',copy:clone,num:value=>Number(value)||0,current:()=>live,ownRecovery:()=>pending,recoveryUnavailable:()=>false,blocked:()=>pending||c.reopenRequired,reopenRequired:false,projectionPending:false,projectionError:false,purchaseClosed:false,maySeparate:()=>false,mayClosePurchase:()=>false,editState:()=>JSON.stringify([d.rows,d.parameters,d.extras]),calculateDraft:Prep.calculateDraft,revisePDF:Prep.revisePDF,reviewedPreview:()=>Prep.calculateDraft(d),refreshAmounts(){},close(){throw Error('PDF recovery must keep this editor open');}};
 c.document.activeElement=c.document.body;
 vm.createContext(c);
 vm.runInContext(section('    function refreshSaveState(){','    const priorFocus='),c);
 vm.runInContext(section('    async function applyPDF(','    function close(force)'),c);
 const toolbar=section("      const actions=frame.querySelector('.ep-foot-actions');","      if(tab==='summary')root.SisVentas");
 c.render=()=>{
  renders++;controls.forEach(node=>{node.isConnected=false;});buttons=[];controls=[new Control('data-save'),new Control('data-confirm'),new Control('data-close'),new Control()];notice={textContent:''};
  vm.runInContext('(function(){'+toolbar+'})()',c);
  vm.runInContext("frame.querySelectorAll('button,input,select').forEach(node=>{if(busy||blocked()&&!node.hasAttribute('data-close')&&!node.hasAttribute('data-purchase-recovery'))node.disabled=true;});",c);
 };
 c.render();
 return{c,d,business,before,doc,change:[{key:input.key,before:1,after:2,currency:'USD'}],verify:()=>frame.querySelector('[data-purchase-recovery]'),stats:()=>({writes,resolves,renders,pending,live}),documents:()=>documents};
}
test('PDF ACK incierto vuelve visible Verificar sin nueva escritura y recupera el comprobante guardado',async()=>{
 const f=fixture('uncertain'),savedBefore=clone(f.d.saved);assert.equal(f.verify().hidden,true);
 await assert.rejects(f.c.applyPDF(f.change,f.doc),/ACK incierto/);
 assert.equal(f.verify().hidden,false,'Verificar must be visible after an uncertain PDF ACK');assert.equal(f.stats().renders,2,'failure must refresh the real recovery toolbar');assert.equal(f.verify().disabled,false);assert.equal(f.c.busy,false);assert.equal(f.stats().writes,1);assert.deepEqual(f.d.saved,savedBefore);assert.deepEqual(f.business,f.before);assert.equal(f.documents()[f.doc.id].type,'cotizacion');
 await assert.rejects(f.c.applyPDF(f.change,f.doc),/Esperá/);assert.equal(f.stats().writes,1,'pending state rejects a second import/save');
 await f.c.preparationAction('recover');assert.equal(f.stats().writes,1);assert.equal(f.stats().resolves,1);assert.equal(f.verify().hidden,true);assert.equal(f.d.rows[0].agreed,2);assert.equal(f.d.saved.importHistory[0].documentId,f.doc.id);assert.deepEqual(f.c.ctx.documents[f.doc.id],f.doc);assert.equal(f.c.dirty,false);assert.deepEqual(f.business,f.before);
});
test('error permanente conserva formulario e importación abierta sin inventar recuperación',async()=>{
 const f=fixture('permanent'),before=clone(f.d);await assert.rejects(f.c.applyPDF(f.change,f.doc),/rechazado/);assert.equal(f.stats().renders,1,'permanent error remains in the existing import dialog');assert.equal(f.verify().hidden,true);assert.equal(f.stats().pending,false);assert.equal(f.c.busy,false);assert.deepEqual(f.d,before);assert.deepEqual(f.business,f.before);assert.deepEqual(f.documents(),{});
});
test('sesión revocada no repinta ni aplica el snapshot al editor anterior',async()=>{
 const f=fixture('revoked'),before=clone(f.d);await assert.rejects(f.c.applyPDF(f.change,f.doc),/revocada/);assert.equal(f.stats().renders,1);assert.equal(f.stats().live,false);assert.equal(f.c.busy,false);assert.deepEqual(f.d,before);assert.deepEqual(f.business,f.before);
});
test('PDF confirmado mantiene el render normal, el archivo y dirty false sólo tras guardar',async()=>{
 const f=fixture('success');await f.c.applyPDF(f.change,f.doc);assert.equal(f.stats().writes,1);assert.equal(f.stats().renders,2);assert.equal(f.verify().hidden,true);assert.equal(f.d.rows[0].agreed,2);assert.equal(f.d.saved.importHistory[0].documentId,f.doc.id);assert.equal(f.c.dirty,false);assert.match(f.c.status,/comprobante guardados/);assert.deepEqual(f.documents()[f.doc.id],f.doc);assert.deepEqual(f.business,f.before);
});
