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
const id='a'.repeat(64),original={id,name:'original.pdf',data:'ficticio',unknownMetadata:'keep'};
const renamed={id,name:'copia.pdf',data:'ficticio'};
const history={documentId:id,name:'original.pdf',changes:[{after:12}],at:1,by:'ficticio'};
const simulator=(entries=[],price=10)=>({version:6,importHistory:entries,rows:[{key:'p',method:'local',needed:1,requestedQty:1,agreed:price}],extras:[],opaque:'keep'});
const duplicate=/ya fue aplicado/;
function extract(file,start,end,context){
 const text=read(file),begin=text.indexOf(start),stop=text.indexOf(end,begin);
 assert.ok(begin>=0&&stop>begin);
 vm.runInNewContext(text.slice(begin,stop),context);
}
function view({saved=simulator(),save}){
 const c={d:{saved:structuredClone(saved),rows:structuredClone(saved.rows),extras:[]},ctx:{save},blocked:()=>false,busy:false,frozen:false,current:()=>true,
  root:{currentUser:'Ficticio'},owner:'fake',revisePDF:real.revisePDF,calculateDraft:d=>({version:6,rows:d.rows,extras:d.extras}),
  frame:{querySelectorAll:()=>[]},copy:structuredClone,editState:()=>'',render:()=>{}};
 extract('js/modules/exterior-preparation.js','    async function applyPDF(','    function draftSnapshot(',c);
 return {apply:(doc,before,after)=>c.applyPDF([{key:'p',before,after,currency:'ARS'}],doc),read:()=>c.d};
}
function saveAdapter({remote,operational,loseAck=false}){
 let attempts=0,commits=0;
 const win={currentUserUid:'u',fbDB:{},fbRef:(_,p)=>({path:p,toString:()=> 'http://fixture.invalid/'+p}),
  SVPurchaseSourceSnapshot:{normalize:v=>v},SVGuardedWrites:{equal:(a,b)=>JSON.stringify(a)===JSON.stringify(b)},
  SVOperationalWrites:operational||{purchaseTransaction:async(_,fn)=>{attempts++;remote=fn(structuredClone(remote));commits++;if(loseAck&&commits===1)throw Error('ACK ficticio perdido');return {committed:true};}}};
 const c={window:win,PATH_LISTS:'sisventas/listas_materiales',structuredClone,materialListLocked:()=>false,detail:async()=>structuredClone(remote)};
 extract('js/modules/purchase-orders.js','  async function savePreparationAndSaleCosts(','  function watchMaterialProjection(',c);
 return {bind(saved){const local={fbKey:'list',simuladorParaguay:saved};return async snapshot=>{
   const {pdfImport,...clean}=snapshot;
   await c.savePreparationAndSaleCosts(local,clean,{['comprobantesCompra/'+pdfImport.id]:pdfImport});
   return local.simuladorParaguay;
 };},read:()=>remote,counts:()=>({attempts,commits})};
}
const entry=(price=12)=>({simuladorParaguay:simulator([history],price),comprobantesCompra:{[id]:original}});
test('lector real produce SHA idéntico con nombres distintos usando respuesta simulada',async()=>{
 const prev={fetch:global.fetch,window:global.window};
 try{
  global.window={SVServiceAuth:{headers:async h=>h}};
  global.fetch=async()=>({ok:true,json:async()=>({content:[{text:'{"items":[{"id":0,"unit":12,"currency":"ARS"}]}'}]})});
  const bytes=new TextEncoder().encode('%PDF-1.4\n% fixture'),file=name=>({name,size:bytes.length,arrayBuffer:async()=>bytes.buffer});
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
 const saved=simulator(),adapter=saveAdapter({remote:{simuladorParaguay:saved,comprobantesCompra:{[id]:original}}});
 await view({saved,save:adapter.bind(saved)}).apply(renamed,10,12);
 const row=adapter.read();
 assert.equal(row.simuladorParaguay.importHistory.length,1);
 assert.equal(row.simuladorParaguay.rows[0].agreed,12);
 assert.deepEqual(row.comprobantesCompra[id],original);
 assert.equal(row.simuladorParaguay.opaque,'keep');
});
test('tras ACK incierto el mismo SHA no se escribe de nuevo',async()=>{
 const saved=simulator(),adapter=saveAdapter({remote:{simuladorParaguay:saved},loseAck:true});
 const f=view({saved,save:adapter.bind(saved)});
 await assert.rejects(f.apply(original,10,12),/ACK ficticio/);
 await assert.rejects(f.apply(renamed,10,12),duplicate);
 assert.deepEqual(adapter.counts(),{attempts:2,commits:1});
 assert.equal(adapter.read().simuladorParaguay.importHistory.length,1);
 assert.equal(adapter.read().comprobantesCompra[id].name,'original.pdf');
});
test('una edición posterior queda intacta al reimportar el PDF original',async()=>{
 const f=view({saved:simulator([history],44),save:()=>assert.fail('recotización indebida')});
 await assert.rejects(f.apply(original,44,12),duplicate);
 assert.equal(f.read().rows[0].agreed,44);
});
test('contexto desactualizado encuentra el SHA remoto y el contrato real no envía un PATCH',async()=>{
 const remote=entry(44),old=simulator();
 const root={SVOperationalReadModel:model,currentUserUid:'u',currentRole:'admin',fbDB:{},fbAuth:{currentUser:{uid:'u'}},crypto};
 let updates=0;
 const op=writes.create(root);
 op.install({sdk:{ref:(_,p)=>({path:p}),get:async()=>({val:()=>structuredClone(remote)}),update:async()=>{updates++;assert.fail('No se debe enviar PATCH');}}});
 const adapter=saveAdapter({remote,operational:op});
 await assert.rejects(view({saved:old,save:adapter.bind(old)}).apply(renamed,10,12),duplicate);
 const noop=await op.purchaseTransaction({toString:()=> 'http://fixture.invalid/sisventas/listas_materiales/list'},current=>current);
 assert.equal(noop.committed,true);
 assert.equal(noop.operationId,undefined);
 assert.equal(updates,0);
 assert.equal(remote.simuladorParaguay.rows[0].agreed,44);
 assert.equal(remote.simuladorParaguay.importHistory.length,1);
 assert.deepEqual(remote.comprobantesCompra[id],original);
});

function element(){
 const children=new Map(),classes=new Set();
 return {style:{},hidden:false,files:[],textContent:'',isConnected:true,innerHTML:'',
  classList:{add:x=>classes.add(x),remove:x=>classes.delete(x),contains:x=>classes.has(x),
   toggle:(x,on)=>on?classes.add(x):classes.delete(x)},
  setAttribute(){},appendChild(){},addEventListener(){},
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
  const sandbox={window:root,document:{createElement:element},URL:{createObjectURL:()=> 'blob:fake'},
   crypto:crypto.webcrypto,TextDecoder,AbortController,Uint8Array,btoa,setTimeout,clearTimeout,
   fetch:async()=>{started();await pending;return {ok:true,json:async()=>({content:[{text:'{"items":[{"id":0,"unit":12,"currency":"ARS"}]}'}]})};}};
  root.SVServiceAuth={headers:async h=>h};
  vm.runInNewContext(read('js/modules/purchase-pdf-import.js'),sandbox);
  const ui=root.SVPurchasePDF.mount({host:element(),currencyAware:true,isCurrent:context.current,
   rows:()=>[{code:'P',key:'p',description:'Ficticio',usd:10,currency:'ARS'}],apply:async()=>{applyCalls++;}});
  const bytes=new TextEncoder().encode('%PDF-1.4\n% fixture');
  await ui.querySelector('[data-pdf-file]').onchange({target:{files:[{name:'prueba.pdf',type:'application/pdf',size:bytes.length,arrayBuffer:async()=>bytes.buffer}]}});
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
