(function(root,factory){
 'use strict';
 if(typeof module!=='object'&&typeof root.SVReceiptBootstrapV4?.bind==='function'){
  if(root.document?.addEventListener)root.SVReceiptBootstrapV4.bind(root);
  return;
 }
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 else{
  root.SVReceiptBootstrapV4=api;
  if(root.document?.addEventListener)api.bind(root);
 }
})(globalThis,function(){
 'use strict';
 const hosts=new WeakMap(),conditionalBases=new WeakSet(),conditionalOrigins=new Set(),marker='sisventas/config/stockFlow';
 const fail=code=>{throw Object.assign(Error('No se pudo verificar la sesión o el corte de la recepción.'),{code});};
 function bind(root){
  if(hosts.has(root))return hosts.get(root);
  const session=root.SVV4Session.bind(root),doc=root.document;
  let active=null,disposed=false,reason='waiting';
  let annul=null,approvedOptIn=false;
  // Remember every observed provider for this page, including re-created SDK handles.
  function observeProvider(){
   const provider=root.SVReceiptConditionalV4,db=root.fbDB;
   let origin;
   try{origin=new URL(db?.app?.options?.databaseURL||root.fbApp?.options?.databaseURL).origin;}catch{}
   if(provider!==undefined){
    if(db&&typeof db==='object')conditionalBases.add(db);
    if(origin&&origin!=='null')conditionalOrigins.add(origin);
   }
   const pinned=provider!==undefined||conditionalBases.has(db)||conditionalOrigins.has(origin);
   if(pinned){
    approvedOptIn=false;
    if(active?.historical||active?.approved)retireReceipt();
   }
   return {provider,pinned};
  }
  function retireAnnul(){
   const old=annul;annul=null;old?.host?.retire();
  }
  function refreshAnnul(){
   const ui=root.SisVentasCompras,provider=observeProvider().provider;
   if(annul?.attached()&&(!annul.host||annul.host.current()))return annul.task;
   retireAnnul();
   if(disposed||!ui?.installCancellation||!provider?.cancellation||
      !root.SVReceiptAnnulHostV4?.install)return Promise.resolve(false);
   const state={};annul=state;
   state.attached=()=>!disposed&&annul===state&&ui===root.SisVentasCompras&&provider===observeProvider().provider;
   state.task=Promise.resolve().then(()=>root.SVReceiptAnnulHostV4.install(root,provider,state.attached))
    .then(host=>{
     if(!state.attached()){host.retire();return false;}
     state.host=host;return true;
    }).catch(()=>{if(annul===state)retireAnnul();return false;});
   return state.task;
  }
  function retire(){retireAnnul();retireReceipt();}
  function retireReceipt(){
   const old=active;active=null;reason='waiting';
   if(old?.installed)old.ui.uninstallReceiptSession(old.installed);
  }
  function eligible(s){
   const {provider}=observeProvider();
   return !disposed&&active===s&&s.ui===root.SisVentasCompras&&root.fbDB===s.db&&
    root.fbAuth?.currentUser===s.user&&root.fbApp?.options?.databaseURL===s.databaseURL&&
    provider===s.conditional&&
    (!(s.historical||s.approved)||s.approved===approvedOptIn&&root.SVPurchaseCommercial===s.commercial)&&
    session.current(s.actor)&&!s.actor.viewing&&
    session.canOpen(s.actor,'ordenes')&&session.canRead(s.actor,'ordenes')&&
    root.SVPurchaseActionPolicy?.allowed({role:s.actor.role,permissions:root.PERMISOS_ROLES,kind:'receipt',input:{}})===true;
  }
  async function refresh(){
   const [receipt]=await Promise.all([refreshReceipt(),refreshAnnul()]);
   return receipt;
  }
  function openHistorical(snapshot){
   if(disposed||observeProvider().pinned||approvedOptIn)return false;
   if(!snapshot){if(active?.historical)retireReceipt();return false;}
   return refreshReceipt(snapshot);
  }
  function refreshReceipt(snapshot){
   if(disposed)return Promise.resolve(false);
   const observed=observeProvider();
   if(active&&eligible(active)&&(!active.historical||!snapshot))return active.task;
   retireReceipt();
   const ui=root.SisVentasCompras;
   if(!ui?.installReceiptSession||!ui.uninstallReceiptSession){reason='module';return Promise.resolve(false);}
   let actor;
   try{actor=session.capture();}catch{reason='session';return Promise.resolve(false);}
   const s={actor,ui,db:root.fbDB,user:root.fbAuth?.currentUser,databaseURL:root.fbApp?.options?.databaseURL,
    conditional:observed.provider,approved:approvedOptIn,commercial:root.SVPurchaseCommercial};
   s.historical=!s.approved&&!observed.pinned;
   if(s.historical&&!snapshot){reason='order-required';return Promise.resolve(false);}
   active=s;
   const current=()=>eligible(s);
   function check(){if(!current()||root.navigator?.onLine===false)fail('SV_OC_SESSION');}
   s.task=Promise.resolve().then(async()=>{
    check();
    if(s.approved){
     if(s.conditional||typeof ui.installApprovedReceiptSession!=='function'||typeof s.commercial?.verifyReceiptAccess!=='function')fail('SV_OC_APPROVED_PORT_CONFLICT');
     await s.commercial.verifyReceiptAccess();check();
     s.installed=ui.installApprovedReceiptSession(undefined,check);
     if(!s.installed)fail('SV_OC_INSTALL');
     reason='approved-local';return true;
    }
    if(s.historical){
     if(typeof ui.installHistoricalReceiptSession!=='function'||typeof s.commercial?.verifyHistoricalReceiptAccess!=='function'||
        typeof s.commercial.hasPending!=='function')fail('SV_OC_CONDITIONAL_REQUIRED');
     s.commercial.verifyHistoricalReceiptAccess(snapshot);check();
     // Same namespace as purchase-order-receipt-adapter.v1. Never consume a Joint intent here.
     const dbId=new URL(s.databaseURL).hostname.replaceAll('.','_');
     function guard(orderKey){
      check();
      if(root.sessionStorage.getItem('sv.oc.receipt.pending.v1:'+dbId+':'+actor.uid+':'+orderKey)!==null)
       fail('SV_OC_RECEIPT_UNCONFIRMED');
     }
     s.installed=ui.installHistoricalReceiptSession({guard,unavailable(){
      if(active!==s)return;
      retireReceipt();reason='SV_OC_EXCLUSION_UNAVAILABLE';
     }});
     if(!s.installed)fail('SV_OC_INSTALL');
     reason='commercial-v3';return true;
    }
    if(typeof s.conditional?.create!=='function')fail('SV_OC_CONDITIONAL_REQUIRED');
    if(typeof root.SVOTFirebaseRead?.createReceipt!=='function')fail('SV_OC_READER_REQUIRED');
    if(typeof root.SVPurchaseOrderSaleProjection?.create!=='function'||!root.SVPurchaseCanonicalProjections||
       !root.SVPurchaseOrderReceiptSession?.create||typeof root.crypto?.randomUUID!=='function')fail('SV_OC_DEPENDENCIES');
    const reader=root.SVOTFirebaseRead.createReceipt({databaseURL:s.databaseURL,
     capture:()=>({uid:actor.uid,user:s.user}),current,fetch:root.fetch.bind(root)});
    await reader.refreshAccess();check();
    const readFresh=async path=>{
     check();const value=await reader.readFresh(path);check();
     if(path===marker&&s.cutId&&(value?.cutId!==s.cutId||value.schema!==1||value.ready!==true))fail('SV_OC_CUT_CHANGED');
     return value;
    };
    const fence=root.SVStockCleanCommit.create({readFresh,current,update:()=>fail('SV_OC_CONDITIONAL_REQUIRED')});
    s.cutId=await fence.fence();check();
    const projectSale=root.SVPurchaseOrderSaleProjection.create({canonical:root.SVPurchaseCanonicalProjections});
    const port=await s.conditional.create({root,session,actor,current,cutId:s.cutId,database:s.db,readFresh});
    check();
    if(typeof port?.compareAndUpdate!=='function')fail('SV_OC_CONDITIONAL_REQUIRED');
    const compareAndUpdate=request=>{
     check();
     const cut=request.preconditions?.[marker];
     if(request.actor?.uid!==actor.uid||cut?.schema!==1||cut.ready!==true||cut.cutId!==s.cutId)fail('SV_OC_CUT_CHANGED');
     return port.compareAndUpdate(request);
    };
    s.installed=ui.installReceiptSession({readFresh,compareAndUpdate,projectSale,jointRecovery:port.jointRecovery,
     operationId:()=>root.crypto.randomUUID(),sessionCurrent:current});
    if(!s.installed)fail('SV_OC_INSTALL');
    reason='installed';return true;
   }).catch(e=>{
    if(active===s){retireReceipt();reason=e?.code||'SV_OC_UNAVAILABLE';}
    return false;
   });
   return s.task;
  }
  const end=['sisventas:session-ended','firebase-ready'];
  const renew=['sisventas:session-ready','sisventas:database-changed','sisventas:session-changed','sisventas:role-changed','sisventas:permissions-changed'];
  function ended(){observeProvider();approvedOptIn=false;retire();}
  function changed(event){
   observeProvider();
   if(event?.type==='sisventas:database-changed'||event?.type==='sisventas:session-changed')approvedOptIn=false;
   retire();Promise.resolve().then(refresh);
  }
  function retry(){if(!active||!annul)refresh();}
  function enableLocalApproved(){
   const location=root.location;
   if(disposed||observeProvider().pinned||location?.protocol!=='http:'||!['127.0.0.1','localhost','[::1]'].includes(location.hostname))return Promise.resolve(false);
   if(!approvedOptIn){retireReceipt();approvedOptIn=true;}
   return refresh();
  }
  function disableLocalApproved(){
   if(!approvedOptIn)return false;
   approvedOptIn=false;retireReceipt();return true;
  }
  function dispose(){
   observeProvider();disposed=true;retire();hosts.delete(root);
   for(const type of end)doc.removeEventListener(type,ended);
   for(const type of renew)doc.removeEventListener(type,changed);
   root.removeEventListener?.('online',retry);
  }
  const api=Object.freeze({refresh,observeConditional:()=>observeProvider().pinned,openHistorical,dispose,enableLocalApproved,disableLocalApproved,state:()=>reason,annulReady:()=>annul?.host?.current()===true});
  hosts.set(root,api);
  for(const type of end)doc.addEventListener(type,ended);
  for(const type of renew)doc.addEventListener(type,changed);
  root.addEventListener?.('online',retry);
  observeProvider();
  if(root.isAuthenticated===true)refresh();
  return api;
 }
 return Object.freeze({bind});
});
