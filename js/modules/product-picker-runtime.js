(function(root,factory){
 'use strict';
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 else{
  root.SVProductPickerRuntime=api;let instance,base;
  const current=()=>{const next=root.SISVENTAS_FUNCTIONS?.cotizadorProveedor;if(!instance||base!==next){instance?.close();base=next;instance=api.create({root,baseUrl:base});}return instance;};
  root.SVProductSelector=Object.freeze({open:options=>current().open(options),openLegacySelection:options=>current().openLegacySelection(options),openClassicSession:options=>current().openClassicSession(options),referenceOT:options=>current().referenceOT(options),close:()=>instance?.close()});
 }
})(typeof window==='object'?window:globalThis,function(){
 'use strict';
 const shared={quotePolicy:'required',currencies:['ARS','USD'],bases:['unit-sale'],rateKinds:['oficial','blue','mep','venta']};
 const cost={quotePolicy:'required',currencies:['ARS','USD'],bases:['unit-cost'],rateKinds:['oficial','blue','mep','venta']};
 const policies={venta:shared,presupuesto:shared,asistente:shared,kits:{...cost,currencies:['ARS']},'ot-adicional':{...shared,currencies:['ARS']},'ot-correccion':{...shared,currencies:['ARS']},'compra-manual':{...cost,quotePolicy:'optional',currencies:['ARS']},'compra-exterior':cost,'distribuidora-comprobante':shared,'distribuidora-lista':{...shared,currencies:['USD']},'stock-oficina':{quotePolicy:'none'},relevamientos:{quotePolicy:'none'}};
 const contextFields={venta:['documentId','currency','operation'],presupuesto:['documentId','currency','operation'],asistente:['documentId','currency','operation','itemType'],kits:['documentId','operation'],'ot-adicional':['documentId','currency','otKey'],'ot-correccion':['documentId','currency','otKey','rowIndex'],'compra-manual':['documentId','providerKey'],'compra-exterior':['documentId','productKey','method','providerKey'],'distribuidora-comprobante':['documentId','currency'],'distribuidora-lista':['documentId','currency','ownerUid'],'stock-oficina':['documentId'],relevamientos:['documentId','kind']};
 const filters=['field','category','brand'];
 function projectContext(consumer,value){
  const fields=contextFields[consumer];
  if(!fields||!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!fields.includes(k)&&!filters.includes(k)))throw Error('El contexto del buscador cambió. Volvé a abrirlo.');
  const out={};for(const k of fields.concat(filters))if(Object.hasOwn(value,k))out[k]=value[k];
  return structuredClone(out);
 }
 const modelHash='2a31d38a75d84a9e6f18edf73a5d6b41e7bb8a4d3a55d668785aa782364016bd';
 function currentAuthority(root){
  const user=root.fbAuth?.currentUser,uid=root.currentUserUid,role=root.currentRole,revision=root.PERMISOS_ROLES?.[role]?.indiceRevision;
  return {allowed:!!user&&user.uid===uid&&!!root.fbDB&&Number.isSafeInteger(revision)&&!root._impersonacionOriginal,
   viewing:!!root._impersonacionOriginal,uid:uid||'',epoch:root._svOperacionesSesionEpoch||0,role:role||'',revision};
 }
 function createSource({root,baseUrl,remote,fetchImpl,headers}){
  const rest=root.SVProductPickerFirebaseREST,facts=root.SVProductPickerDirectFacts,direct=root.SVProductPickerDirectSource;
  if(!rest?.create||!facts?.create||!direct?.create||!root.SVProductPickerQuote?.quoteProduct||!root.SVFirebaseKeyOrder?.compareKeys)
   throw Error('No está disponible la consulta directa de productos. Recargá la pantalla.');
  const getUser=()=>root.fbAuth?.currentUser,databaseURL=root.fbApp?.options?.databaseURL;
  const firebase=rest.create({databaseURL,getUser,...(fetchImpl?{fetch:fetchImpl}:{})});
  const ports=facts.create({getUser,currentAuthority:()=>currentAuthority(root),quoteProduct:root.SVProductPickerQuote.quoteProduct,modelHash});
  const projection=remote.create({baseUrl,projectContext,...(fetchImpl?{fetchImpl}:{}),headers});
  return direct.create({firebase,capture:ports.capture,verifyProduct:ports.verifyProduct,remote:projection,
   compareKeys:root.SVFirebaseKeyOrder.compareKeys,modelHashes:{internal:modelHash}});
 }
 function create({root=globalThis,baseUrl,source:provided,core=root.SVProductPicker,remote=root.SVProductPickerRemote,host=root.SVProductPickerHost,bindings=root.SVProductPickerBindings,document=root.document,readiness=root.SVDataReadiness,fetchImpl,headers}={}){
  if(!core?.createProductPicker||!host?.create||!bindings)throw Error('No está disponible el buscador de productos. Recargá la pantalla.');
  const source=provided||createSource({root,baseUrl,remote,fetchImpl,headers:headers||((initial)=>root.SVServiceAuth.headers(initial))});
  const tracked={};
  for(const method of ['search','verify','referenceOT']){
   if(typeof source[method]!=='function'){if(method==='referenceOT')continue;throw Error('La fuente de productos está incompleta.');}
   tracked[method]=async request=>{const ticket=readiness?.beginSource('productPicker','product-picker:'+method);try{const result=await source[method](request);request.signal?.throwIfAborted();ticket?.ready();return result;}catch(error){if(request.signal?.aborted||error.name==='AbortError')ticket?.cancel();else ticket?.error(error.message);throw error;}finally{ticket?.cancel();}};
  }
  const incorporation={
   venta:(item,detail)=>root.SVProductPickerDirectFacts.bindSale(item,detail),
   presupuesto:(item,detail)=>root.SVProductPickerDirectFacts.bindSale(item,detail),
   asistente:(item,detail,context)=>root.SVProductPickerDirectFacts.bindSale(item,detail,context),
   'compra-manual':(item,detail,context)=>bindings.manual(item,detail,context.providerKey),
   'compra-exterior':bindings.exterior,
   'distribuidora-comprobante':(item,detail,context)=>bindings.documentLine(item,detail,context.currency),
   'distribuidora-lista':(item,detail,context)=>bindings.distributorList(item,detail,context.currency)
  };
  const picker=core.createProductPicker({source:tracked,quotePolicyByConsumer:policies,incorporationByConsumer:incorporation}),view=host.create({picker,document});
  function openLegacySelection({candidate,consumer,captureContext,getContext,onAdd}){
   if(!Object.hasOwn(policies,consumer)||!candidate||typeof candidate.productKey!=='string')throw Error('Producto inválido.');
   const {productKey,code,name,unit,indicativeQuote,offerKey}=candidate;
   const hint=structuredClone({productKey,code,name,unit,indicativeQuote,...(offerKey?{offerKey}:{})});
   const headless=core.createProductPicker({
    source:{search:async request=>consumer==='compra-exterior'&&!offerKey?tracked.search(request):({items:[hint],nextCursor:null}),verify:tracked.verify},
    quotePolicyByConsumer:{[consumer]:policies[consumer]},incorporationByConsumer:Object.hasOwn(incorporation,consumer)?{[consumer]:incorporation[consumer]}:{}
   }).openProductPicker({consumer,captureContext,getContext,onAdd});
   let started=false;
   return Object.freeze({async select(){
    if(started)return {status:'ignored'};
    started=true;
    const result=await headless.search('');
    if(result.status!=='results')return result;
    if(result.items.length!==1||result.hasMore)throw Error('Elegí un proveedor con una única oferta vigente para este producto.');
    return headless.select(result.items[0].resultRef);
   },acceptReview:headless.acceptReview,close:headless.close});
  }
  return Object.freeze({open(options){if(!Object.hasOwn(policies,options?.consumer))throw Error('Este formulario no admite el selector.');return view.open(options);},openLegacySelection,openClassicSession(options){if(!Object.hasOwn(policies,options?.consumer))throw Error('Este formulario no admite el selector.');return picker.openProductPicker(options);},close:()=>view.close(),referenceOT:request=>{if(!tracked.referenceOT)throw Error('No está disponible la referencia de la OT.');return tracked.referenceOT(request);}});
 }
 return {create,projectContext,currentAuthority,createSource};
});
