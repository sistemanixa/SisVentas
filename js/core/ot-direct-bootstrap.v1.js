(function(root,factory){
 'use strict';
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 else{
  root.SVOTDirectBootstrap=api;
  if(root.document?.addEventListener)api.bind(root);
 }
})(globalThis,function(){
 'use strict';
 const bindings=new WeakMap();
 const retirement=['sisventas:session-ended','sisventas:session-changed','sisventas:role-changed','sisventas:database-changed','firebase-ready'];
 const validCut=id=>typeof id==='string'&&/^[-A-Za-z0-9_]{1,128}$/.test(id)&&!['constructor','prototype','__proto__'].includes(id);
 function bind(root){
  if(bindings.has(root))return bindings.get(root);
  const doc=root.document;
  let active=null,disposed=false;
  function retire(){
   const previous=active;
   active=null;
   if(!previous)return;
   previous.controller.abort();
   try{previous.unsubscribe?.();}finally{previous.lifecycle.uninstallDirect();}
  }
  function valid(s){
   const config=root.SVOTDirectConfig;
   return active===s&&config?.enabled===true&&config.cutId===s.cutId&&config.databaseURL===s.url&&
    root.fbApp===s.app&&root.fbDB===s.db&&root.fbAuth===s.auth&&s.app.options?.databaseURL===s.url&&
    s.auth.currentUser===s.user&&root.currentUserUid===s.uid&&s.user.uid===s.uid&&
    root.currentRole===s.role&&(root._svOperacionesSesionEpoch||0)===s.epoch&&
    root.SVOTLifecycle===s.lifecycle&&!root._impersonacionOriginal;
  }
  async function start(){
   if(disposed)return false;
   if(active&&valid(active))return active.task;
   retire();
   const config=root.SVOTDirectConfig;
   if(config?.enabled!==true||!validCut(config.cutId)||typeof config.databaseURL!=='string')return false;
   const auth=root.fbAuth,user=auth?.currentUser,app=root.fbApp,db=root.fbDB,lifecycle=root.SVOTLifecycle;
   if(!app||!db||!user?.uid||!root.currentRole||app!==db.app||app!==auth.app||
      typeof lifecycle?.uninstallDirect!=='function'||typeof root.SVOTDirectHost?.install!=='function'||
      typeof auth.onAuthStateChanged!=='function')return false;
   const s={app,db,auth,user,uid:user.uid,role:root.currentRole,epoch:root._svOperacionesSesionEpoch||0,
    lifecycle,cutId:config.cutId,url:config.databaseURL,controller:new AbortController(),ready:false};
   active=s;
   if(!valid(s)){active=null;return false;}
   s.task=Promise.resolve().then(async()=>{
    try{
     if(!valid(s))throw Error();
     const stop=()=>{if(active===s)retire();};
     const unsub=auth.onAuthStateChanged(next=>{if(next!==user||!valid(s))stop();},stop);
     if(typeof unsub!=='function')throw Error();
     if(!valid(s)){unsub();throw Error();}
     s.unsubscribe=unsub;
     await root.SVOTDirectHost.install(root,{
      signal:s.controller.signal,expectedCutId:s.cutId,
      confirmCut:async port=>{
       if(!valid(s))return false;
       const marker=await port.readFresh('sisventas/config/stockFlow');
       return valid(s)&&marker?.schema===1&&marker.ready===true&&marker.cutId===s.cutId;
      }
     });
     if(!valid(s)||s.lifecycle.route('return')!=='direct')throw Error();
     s.ready=true;
     return true;
    }catch{
     if(active===s)retire();
     return false;
    }
   });
   return s.task;
  }
  function ready(event){
   if(event?.detail?.uid&&event.detail.uid!==root.currentUserUid)return;
   void start();
  }
  function check(){
   if(active&&!valid(active))retire();
   return !!active?.ready;
  }
  function dispose(){
   if(disposed)return;
   disposed=true;
   retire();
   doc.removeEventListener('sisventas:session-ready',ready);
   doc.removeEventListener('sisventas:ot-opened',check);
   for(const event of retirement)doc.removeEventListener(event,retire);
   bindings.delete(root);
  }
  const api=Object.freeze({start,check,retire,dispose});
  bindings.set(root,api);
  doc.addEventListener('sisventas:session-ready',ready);
  doc.addEventListener('sisventas:ot-opened',check);
  for(const event of retirement)doc.addEventListener(event,retire);
  return api;
 }
 return Object.freeze({bind});
});
