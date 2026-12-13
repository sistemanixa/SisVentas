(function(root,factory){'use strict';const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.SVPurchaseProjectionAvailability=api;})(typeof window==='object'?window:globalThis,function(){
 'use strict';const hubs=new WeakMap(),paths=['sv_commercial_pages_config','sv_client_accounts_config'];
 function actor(root){return{uid:root.currentUserUid,user:root.fbAuth?.currentUser,db:root.fbDB,app:root.fbApp,dbApp:root.fbDB?.app,databaseURL:root.fbDB?.app?.options?.databaseURL??root.fbApp?.options?.databaseURL,auth:root.fbAuth,role:root.currentRole,epoch:root._svOperacionesSesionEpoch||0,revision:root.PERMISOS_ROLES?.[root.currentRole]?.indiceRevision,permissions:JSON.stringify(root.PERMISOS_ROLES?.[root.currentRole]??null),ref:root.fbRef,onValue:root.fbOnValue};}
 function same(root,a){const b=actor(root);return !!a.uid&&Number.isSafeInteger(a.revision)&&a.revision>=0&&a.user?.uid===a.uid&&!root._impersonacionOriginal&&!root.document?.hidden&&a.uid===b.uid&&a.user===b.user&&a.db===b.db&&a.app===b.app&&a.dbApp===b.dbApp&&a.databaseURL===b.databaseURL&&a.auth===b.auth&&a.role===b.role&&a.epoch===b.epoch&&a.revision===b.revision&&a.permissions===b.permissions&&a.ref===b.ref&&a.onValue===b.onValue;}
 function subscribe(root,{current,onState}={}){
  if(typeof current!=='function'||typeof onState!=='function')throw Error('Falta el contexto de disponibilidad.');
  let hub=hubs.get(root);if(hub&&!same(root,hub.actor)){hub.close();hub=null;}
  if(!hub){
   const captured=actor(root),subscribers=new Set(),stops=new Map(),values=new Map(),errors=new Set();let closed=false,started=false,last='',state=Object.freeze({status:'checking',revision:''});
   const events=['sisventas:session-ended','sisventas:session-changed','sisventas:role-changed','visibilitychange'];
   const active=sub=>!closed&&same(root,captured)&&sub.current()===true;
   function close(){if(closed)return;closed=true;for(const stop of stops.values())stop();stops.clear();events.forEach(name=>root.document?.removeEventListener?.(name,changed));subscribers.clear();if(hubs.get(root)===hub)hubs.delete(root);}
   function changed(){if(!same(root,captured))close();}
   function publish(status){if(closed||!same(root,captured))return close();const revision=JSON.stringify(paths.map(path=>{const value=values.get(path);return[value?.schema,value?.ready,value?.generation];})),signature=status+'|'+revision;if(signature===last)return;last=signature;state=Object.freeze({status,revision});for(const sub of [...subscribers]){if(active(sub))sub.onState(state);else subscribers.delete(sub);}if(!subscribers.size)close();}
   function evaluate(){if(errors.size)return publish('error');const entries=paths.map(path=>values.get(path));if(entries.some(value=>value===undefined))return publish('checking');const valid=entries.every(value=>value&&value.schema===1&&typeof value.ready==='boolean'&&typeof value.generation==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(value.generation));publish(!valid?'error':entries.every(value=>value.ready===true)?'ready':'updating');}
   function listen(path){if(closed)return;let stop;try{stop=captured.onValue(captured.ref(captured.db,path),snapshot=>{if(!same(root,captured))return close();errors.delete(path);values.set(path,snapshot.val());evaluate();},()=>{errors.add(path);publish('error');});}catch{errors.add(path);publish('error');}if(typeof stop==='function'){if(closed)stop();else stops.set(path,stop);}}
   hub={actor:captured,subscribers,close,get state(){return state;},retry(){if(closed||!same(root,captured)||state.status!=='error')return;const failed=errors.size?[...errors]:paths;for(const path of failed){stops.get(path)?.();stops.delete(path);values.delete(path);errors.delete(path);}publish('checking');for(const path of failed)listen(path);},start(){if(started||closed)return;started=true;if(!same(root,captured)||!captured.db||typeof captured.ref!=='function'||typeof captured.onValue!=='function'){state=Object.freeze({status:'error',revision:''});for(const sub of subscribers)if(sub.current())sub.onState(state);return;}
    events.forEach(name=>root.document?.addEventListener?.(name,changed));for(const path of paths)listen(path);
   }};hubs.set(root,hub);
  }
  const entry={current,onState};hub.subscribers.add(entry);if(current())onState(hub.state);hub.start();let stopped=false;const stop=()=>{if(stopped)return;stopped=true;hub.subscribers.delete(entry);if(!hub.subscribers.size)hub.close();};stop.retry=()=>{if(!stopped&&current())hub.retry();};return stop;
 }
 return Object.freeze({subscribe});
});
