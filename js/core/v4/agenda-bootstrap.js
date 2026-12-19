(function(root,factory){
 'use strict';
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 else{
  root.SVAgendaBootstrapV4=api;
  if(root.document?.addEventListener)api.bind(root);
 }
})(globalThis,function(){
 'use strict';
 const hosts=new WeakMap();
 const fail=()=>{throw Object.assign(Error('Verificá el estado del evento antes de continuar.'),{code:'SV_SAVE_PENDING'});};
 const validKey=k=>typeof k==='string'&&/^[-_a-zA-Z0-9]{1,160}$/.test(k)&&!['constructor','prototype','__proto__'].includes(k);
 function recovery(root,session,currentHost){
  const actor=session.capture(),db=root.fbDB,user=root.fbAuth?.currentUser;
  const url=root.fbApp.options.databaseURL,identity=new URL(url).origin;
  const slot='sv.agenda.v4/'+encodeURIComponent(identity)+'/'+encodeURIComponent(actor.uid);
  const digest=root.SVStockImages.sourceDigest;
  const valid=()=>currentHost()&&session.current(actor)&&root.fbDB===db&&root.fbAuth?.currentUser===user&&
   root.fbApp?.options?.databaseURL===url&&!actor.viewing&&session.canOpen(actor,'agenda')&&session.canRead(actor,'agenda');
  const reader=root.SVOTFirebaseRead.createAgenda({databaseURL:url,capture:()=>({uid:actor.uid,user}),current:valid,
   fetch:root.fetch.bind(root),maxBytes:262144});
  function pending(){
   try{
    const raw=root.sessionStorage.getItem(slot);
    if(raw===null)return null;
    const item=JSON.parse(raw);
    if(item?.v===1&&validKey(item.key)&&typeof item.hash==='string'&&/^[a-f0-9]{64}$/.test(item.hash))return item;
   }catch{}
   return {key:'',blocked:true};
  }
  function clear(key){
   try{
    if(validKey(key)&&pending()?.key===key)root.sessionStorage.removeItem(slot);
   }catch{} // No convertir una confirmación en un segundo envío.
  }
  async function begin(key,data){
   if(!validKey(key)||!valid()||pending())fail();
   const hash=await digest(data);
   if(!valid()||pending()||!(/^[a-f0-9]{64}$/).test(hash))fail();
   try{root.sessionStorage.setItem(slot,JSON.stringify({v:1,key,hash}));}catch{fail();}
   const item=pending();
   if(item?.key!==key||item.hash!==hash)fail();
  }
  async function confirm(key){
   const item=pending();
   if(!valid()||!validKey(key)||item?.key!==key||root.navigator?.onLine===false)fail();
   await reader.refreshAccess();
   const row=await reader.readFresh('sisventas/agenda/'+key);
   if(!row||row.tipo!=='interno'||await digest(row)!==item.hash||!valid())fail();
   const latest=pending();
   if(latest?.key!==key||latest.hash!==item.hash)fail();
   clear(key);
   return true;
  }
  return Object.freeze({pending,begin,clear,confirm});
 }
 function bind(root){
  if(hosts.has(root))return hosts.get(root);
  const doc=root.document,session=root.SVV4Session.bind(root);
  let host=null,disposed=false,epoch=0,task=null;
  function stop(){epoch++;host?.retire();host=null;task=null;}
  function resolve(){
   if(!host)return Promise.resolve(false);
   if(task)return task;
   const n=epoch;
   task=host.resolve().then(ok=>ok&&epoch===n).finally(()=>{if(epoch===n)task=null;});
   return task;
  }
  function mount(actor,n,replace){
   const db=root.fbDB,app=root.fbApp,url=app.options.databaseURL,auth=root.fbAuth,user=auth.currentUser;
   const valid=root.svCapturarContextoOperacion();
   const journal=recovery(root,session,()=>!disposed&&epoch===n);
   // Los widgets llegan después de session-ready. Sólo un gesto de apertura
   // puede renovar el contexto, nunca un guardado ni un callback ya retirado.
   function renewOpen(...args){
    if(disposed||epoch!==n||root.fbDB!==db||root.fbApp!==app||app.options.databaseURL!==url||
       root.fbAuth!==auth||auth.currentUser!==user||root._impersonacionOriginal)return false;
    if(!valid()){
     if(root.currentUserUid===actor.uid&&root.currentRole===actor.role&&(root._svOperacionesSesionEpoch||0)===actor.epoch)
      root.notify('Cambiaron los permisos. Recargá la aplicación antes de crear el evento.');
     return false;
    }
    try{
     const next=session.capture();
     if(next.viewing||next.uid!==actor.uid||next.role!==actor.role||next.name!==actor.name||
        next.epoch!==actor.epoch||next.permissionRevision!==actor.permissionRevision||disposed||epoch!==n)return false;
     if(!session.canOpen(next,'agenda')||!session.canRead(next,'agenda')||!session.canWrite(next,'agenda.crear')){
      if(session.current(next)&&!disposed&&epoch===n)root.notify('No tenés permiso para crear eventos en Agenda.');
      return false;
     }
     host=mount(next,n+1,host);
     epoch++;task=null;
    }catch{
     if(!disposed&&epoch===n)root.notify('No se pudo abrir el evento. Volvé a entrar en Agenda.');
     return false;
    }
    return root.agAbrirNuevoEvento(...args);
   }
   return root.SVAgendaControllerV4.install(root,{journal,renewOpen,replace});
  }
  async function start(){
   stop();
   if(disposed)return false;
   const n=epoch;
   try{
    const actor=session.capture();
    if(actor.viewing||!session.canOpen(actor,'agenda')||!session.canRead(actor,'agenda'))return false;
    host=mount(actor,n);
    if(host.pending()!==null){
     const ok=await resolve();
     if(n===epoch&&ok)root.notify('Evento confirmado después de recuperar la sesión.');
    }
    return n===epoch;
   }catch{
    if(n===epoch&&host)root.notify('Hay un evento sin confirmar. Volvé a verificarlo en Agenda.');
    return false;
   }
  }
  const end=['sisventas:session-ended','firebase-ready'];
  const renewal=['sisventas:session-ready','sisventas:session-changed','sisventas:role-changed','sisventas:permissions-changed','sisventas:database-changed'];
  function ready(){
   stop();
   const n=epoch;
   // Dejar que terminen los listeners de retiro del host anterior.
   Promise.resolve().then(()=>{if(epoch===n&&!disposed)return start();});
  }
  const retry=()=>{if(host?.pending())resolve().catch(()=>false);};
  function dispose(){
   disposed=true;stop();hosts.delete(root);
   for(const e of end)doc.removeEventListener(e,stop);
   for(const e of renewal)doc.removeEventListener(e,ready);
   root.removeEventListener?.('online',retry);
  }
  const api=Object.freeze({start,resolve,dispose,pending:()=>host?.pending()??null});
  hosts.set(root,api);
  for(const e of end)doc.addEventListener(e,stop);
  for(const e of renewal)doc.addEventListener(e,ready);
  root.addEventListener?.('online',retry);
  if(root.isAuthenticated===true)ready();
  return api;
 }
 return Object.freeze({bind});
});
