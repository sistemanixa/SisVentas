(function(root,factory){
 'use strict';
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.SVReceiptAnnulHostV4=api;
})(globalThis,function(){
 'use strict';
 const hosts=new WeakMap(),marker='sisventas/config/stockFlow';
 const events=['sisventas:session-ended','sisventas:database-changed','sisventas:session-changed',
  'sisventas:role-changed','sisventas:permissions-changed','firebase-ready'];
 async function install(root,provider,attached=()=>true){
  const ui=root.SisVentasCompras,database=root.fbDB,user=root.fbAuth?.currentUser,doc=root.document;
  if(!ui?.installCancellation||!ui.uninstallCancellation||!provider?.cancellation||
    !root.SVReceiptAnnulSessionV4?.create||!root.crypto?.randomUUID)throw Error('Faltan dependencias de anulación');
  const session=root.SVV4Session.bind(root),actor=session.capture();
  const databaseURL=root.fbApp.options.databaseURL;
  if(!/^https:\/\/[a-z0-9.-]+\/?$/i.test(databaseURL)||database?.app!==root.fbApp)throw Error('Base no disponible');
  let token,cutId,retired=false;
  function current(){
   return !retired&&attached()&&session.current(actor)&&!actor.viewing&&actor.uid===user?.uid&&root.fbAuth?.currentUser===user&&
    root.fbApp?.options?.databaseURL===databaseURL&&database===root.fbDB&&root.SisVentasCompras===ui&&
    session.canOpen(actor,'ordenes')&&session.canRead(actor,'ordenes')&&
    root.SVPurchaseActionPolicy?.allowed({role:actor.role,permissions:root.PERMISOS_ROLES,kind:'order-cancel-received'})===true;
  }
  function check(){if(!current()||root.navigator?.onLine===false)throw Error('Sesión de anulación no disponible');}
  function retire(){
   if(retired)return;
   retired=true;
   for(const event of events)doc.removeEventListener(event,retire);
   if(hosts.get(root)===retire)hosts.delete(root);
   if(token)ui.uninstallCancellation(token);
  }
  check();
  hosts.get(root)?.();hosts.set(root,retire);
  try{
   for(const event of events)doc.addEventListener(event,retire);
   const reader=root.SVOTFirebaseRead.createReceipt({databaseURL,capture:()=>({uid:actor.uid,user}),current,fetch:root.fetch.bind(root)});
   await reader.refreshAccess();check();
   async function readFresh(path){
    check();const value=await reader.readFresh(path);check();
    if(path===marker&&cutId&&value?.cutId!==cutId)throw Error('Cambió el corte');
    return value;
   }
   cutId=await root.SVStockCleanCommit.create({current,readFresh,update:()=>{throw Error('Sólo lectura');}}).fence();
   check();
   const sendIntent=provider.cancellation({root,current,actor,cutId,database});
   const port=root.SVReceiptAnnulSessionV4.create({databaseId:new URL(databaseURL).hostname.replaceAll('.','_'),
    cutId,storage:root.sessionStorage,capture:()=>actor,current,operationId:()=>root.crypto.randomUUID(),readFresh,sendIntent});
   check();token=ui.installCancellation(port);
   if(!token)throw Error('Anulación sin instalar');
   return Object.freeze({retire,current});
  }catch(e){retire();throw e;}
 }
 return Object.freeze({install});
});
