'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {test}=require('node:test'),crypto=require('node:crypto');
const source=path.resolve(process.env.SV_PURCHASE_SOURCE_ROOT||path.join(__dirname,'..'));
const fromSource=file=>require(path.join(source,file));
const read=file=>fs.readFileSync(path.join(source,file),'utf8');
const model=fromSource('js/core/operational-read-model.js');
const writes=fromSource('js/core/operational-writes.js');
const real=fromSource('js/modules/exterior-preparation.js');
const pdf=fromSource('js/modules/purchase-pdf-import.js');
const pdfBytes=fromSource('test/helpers/purchase-example-pdf.cjs')();
const id=crypto.createHash('sha256').update(pdfBytes).digest('hex'),original={id,name:'original.pdf',size:pdfBytes.length,mime:'application/pdf',data:'data:application/pdf;base64,'+pdfBytes.toString('base64'),unknownMetadata:'keep'};
const renamed={...original,name:'copia.pdf'};
const history={documentId:id,name:'original.pdf',changes:[{key:'p',after:12,currency:'ARS',source:{id:0,currency:'ARS',description:'Ficticio',note:''}}],at:1,by:'ficticio'};
const simulator=(entries=[],price=10)=>({version:6,complete:false,parameters:{expensesCopiedFrom:'keep'},importHistory:entries,rows:[{key:'p',method:'local',needed:1,requestedQty:1,agreed:price}],extras:[]});
const duplicate=/ya fue aplicado/;
function extract(file,start,end,context){
 const text=read(file),begin=text.indexOf(start),stop=text.indexOf(end,begin);
 assert.ok(begin>=0&&stop>begin);
 vm.runInNewContext(text.slice(begin,stop),context);
}
function view({saved=simulator(),save}){
 const c={d:{saved:structuredClone(saved),rows:structuredClone(saved.rows),extras:[]},ctx:{saveDraft:save},readOnly:false,reopenRequired:false,projectionPending:false,projectionError:false,busy:false,frozen:false,current:()=>true,
  root:{currentUser:'Ficticio'},owner:'fake',revisePDF:real.revisePDF,calculateDraft:d=>({version:6,rows:d.rows,extras:d.extras}),
  frame:{querySelectorAll:()=>[]},copy:structuredClone,editState:()=>'',render:()=>{}};
 extract('js/modules/exterior-preparation.js','    const ownRecovery=()=>','    const mayClosePurchase=',c);
 extract('js/modules/exterior-preparation.js','    async function applyPDF(','    function draftSnapshot(',c);
 return {apply:(doc,before,after)=>c.applyPDF([{key:'p',before,after,currency:'ARS',source:{id:0,currency:'ARS',description:'Ficticio',note:''}}],doc),read:()=>c.d};
}
const createDirect=require('./purchase-pdf-direct-memory-fixture.cjs');
function saveAdapter({saved=simulator(),documents={},loseAck=false,revision=1}={}){
 const f=createDirect(source,{simulator:saved,documents,loseAck,revision});
 return {...f,bind(expectedRevision=revision){return async snapshot=>{await f.save(snapshot,expectedRevision);return f.read().simulator;};}};
}
const entry=(price=12)=>({simuladorParaguay:simulator([history],price),comprobantesCompra:{[id]:original}});
test('lector real produce SHA idéntico con nombres distintos con PDF.js local',async()=>{
 const prev={fetch:global.fetch,window:global.window};
 try{
  global.window={SVServiceAuth:{headers:async h=>h}};
  global.fetch=async()=>{throw Error('Sin red');};
  const bytes=new Uint8Array(pdfBytes),file=name=>({name,size:bytes.length,arrayBuffer:async()=>bytes.buffer});
  const results=await Promise.all([pdf.analyze(file(original.name),[{code:'P'}]),pdf.analyze(file(renamed.name),[{code:'P'}])]);
  assert.equal(results[0].document.id,results[1].document.id);
 }finally{global.fetch=prev.fetch;global.window=prev.window;}
});
test('PDF aplicado y renombrado se rechaza antes de guardar',async()=>{
 const f=view({saved:simulator([history],12),save:()=>assert.fail('escritura indebida')});
 await assert.rejects(f.apply(renamed,12,30),duplicate);
 assert.equal(f.read().rows[0].agreed,12);
});
test('un adjunto que no se aplicó acepta un historial sin reemplazar metadata',async()=>{
 const saved=simulator(),adapter=saveAdapter({saved,documents:{[id]:original}});
 await view({saved,save:adapter.bind()}).apply(renamed,10,12);
 const row=adapter.read();assert.equal(row.simulator.importHistory.length,1);assert.equal(row.simulator.rows[0].agreed,12);assert.deepEqual(row.documents[id],original);assert.equal(row.simulator.parameters.expensesCopiedFrom,'keep');assert.deepEqual(adapter.business(),adapter.original);assert.equal(adapter.stats().updates,1);
});
test('tras ACK incierto el mismo SHA no se escribe de nuevo',async()=>{
 const saved=simulator(),adapter=saveAdapter({saved,loseAck:true});
 const f=view({saved,save:adapter.bind()});await assert.rejects(f.apply(original,10,12),/ACK ficticio/);assert.equal(adapter.pending(),true);assert.equal(adapter.stats().updates,1);await assert.rejects(f.apply(renamed,10,12),/Primero verificá/);assert.equal(adapter.stats().updates,1,'pending journal forbids a new import write');
 const op=Object.keys(adapter.patches[0]).find(p=>p.startsWith('sv_purchase_exterior_draft_ops/')).split('/').at(-1);
 const result=await adapter.resolve();assert.equal(result.operationId,op);assert.equal(result.draftRevision,2);assert.equal(adapter.pending(),false);
 const recovered=view({saved:adapter.read().simulator,save:()=>assert.fail('No retry write')});await assert.rejects(recovered.apply(renamed,12,30),duplicate);
 assert.deepEqual(adapter.stats(),{updates:1,resolves:1});assert.equal(adapter.read().simulator.importHistory.length,1);assert.deepEqual(adapter.read().documents[id],original);assert.deepEqual(adapter.business(),adapter.original);
});
test('una edición posterior queda intacta al reimportar el PDF original',async()=>{
 const f=view({saved:simulator([history],44),save:()=>assert.fail('recotización indebida')});
 await assert.rejects(f.apply(original,44,12),duplicate);
 assert.equal(f.read().rows[0].agreed,44);
});
test('contexto desactualizado conserva el SHA remoto y el writer real rechaza antes de PATCH',async()=>{
 const remote=simulator([history],44),old=simulator(),adapter=saveAdapter({saved:remote,documents:{[id]:original},revision:2});
 await assert.rejects(view({saved:old,save:adapter.bind(1)}).apply(renamed,10,12),error=>error.code==='SV_PURCHASE_EXTERIOR_REVIEW'&&/preparación cambió/.test(error.message));
 assert.equal(adapter.stats().updates,0);assert.equal(adapter.pending(),false);assert.equal(adapter.read().simulator.rows[0].agreed,44);assert.equal(adapter.read().simulator.importHistory.length,1);assert.deepEqual(adapter.read().documents[id],original);assert.deepEqual(adapter.business(),adapter.original);
});

function element(){
 const children=new Map(),classes=new Set();
 return {style:{},hidden:false,files:[],textContent:'',isConnected:true,innerHTML:'',
  classList:{add:x=>classes.add(x),remove:x=>classes.delete(x),contains:x=>classes.has(x),
   toggle:(x,on)=>on?classes.add(x):classes.delete(x)},
  setAttribute(){},appendChild(){},addEventListener(){},showModal(){this.open=true;},
  querySelector(name){if(!children.has(name))children.set(name,element());return children.get(name);}
 };
}

for(const scenario of ['epoch','database','permissions','externalGuard','unchanged']){
 test('lectura pendiente valida el contexto original: '+scenario,async()=>{
  let intact=true,applyCalls=0;
  const root={currentUserUid:'u',currentRole:'admin',fbAuth:{currentUser:{uid:'u'}},fbDB:{id:'original'},
   PERMISOS_ROLES:{admin:{indiceRevision:4}},_svOperacionesSesionEpoch:2,permisoModulo:()=>true,
   svCapturarContextoOperacion:()=>()=>intact};
  const priorUser=root.fbAuth.currentUser;
  const context={root,document:{activeElement:null},closed:false,el:{isConnected:true}};
  extract('js/modules/exterior-preparation.js','    const priorFocus=document.activeElement;','    const el=document.createElement',context);
  let release,started;
  const pending=new Promise(resolve=>{release=resolve;}),requestStarted=new Promise(resolve=>{started=resolve;});
  const sandbox={window:root,document:Object.assign(new EventTarget(),{createElement:element}),URL:{createObjectURL:()=> 'blob:fake'},
   crypto:crypto.webcrypto,TextDecoder,AbortController,Uint8Array,btoa,setTimeout,clearTimeout,
   fetch:async()=>{throw Error('No se permite red');}};
  root.SVServiceAuth={headers:async h=>h};
  vm.runInNewContext(read('js/modules/purchase-pdf-import.js'),sandbox,{filename:path.join(source,'js/modules/purchase-pdf-import.js'),importModuleDynamically:vm.constants.USE_MAIN_CONTEXT_DEFAULT_LOADER});
  const ui=root.SVPurchasePDF.mount({host:element(),currencyAware:true,isCurrent:context.current,
   rows:()=>[{code:'P1',key:'p',description:'Ficticio',usd:10,currency:'ARS'}],apply:async()=>{applyCalls++;}});
  ui.open();
  const bytes=new Uint8Array(pdfBytes);
  await ui.querySelector('[data-pdf-file]').onchange({target:{files:[{name:'prueba.pdf',type:'application/pdf',size:bytes.length,arrayBuffer:async()=>{started();await pending;return bytes.buffer;}}]}});
  const analysis=ui.querySelector('[data-pdf-analyze]').onclick();
  await requestStarted;
  const statusBefore=ui.querySelector('[data-pdf-status]').textContent;
  if(scenario==='epoch')root._svOperacionesSesionEpoch++;
  if(scenario==='database')root.fbDB={id:'new'};
  if(scenario==='permissions')root.PERMISOS_ROLES.admin.indiceRevision++;
  if(scenario==='externalGuard')intact=false;
  release();await analysis;
  assert.equal(root.currentUserUid,'u');assert.equal(root.fbAuth.currentUser,priorUser);
  const review=ui.querySelector('[data-pdf-review]');
  if(scenario==='unchanged'){
   assert.match(review.innerHTML,/Aplicar precios revisados/);
  }else{
   assert.equal(review.innerHTML,'');
   assert.equal(ui.querySelector('[data-pdf-status]').textContent,statusBefore);
  }
  assert.equal(applyCalls,0);
 });
}
