(function(root,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object' && module.exports) module.exports=api;
  else root.SVV4Session=api;
})(globalThis,function(){
  'use strict';
  const bindings=new WeakMap();
  const events=['sisventas:session-ready','sisventas:session-ended','sisventas:session-changed',
    'sisventas:role-changed','sisventas:permissions-changed','sisventas:database-changed','firebase-ready'];
  const validString=x=>typeof x==='string' && x.trim().length>0;
  const privateModule='gastospersonales';
  const stale=()=>Object.assign(Error('La sesión cambió. Volvé a abrir la operación.'),{code:'SV_V4_SESSION'});

  // One binding per host. Firebase, backend and operation-specific checks remain authoritative.
  function bind(root=globalThis){
    if(bindings.has(root)) return bindings.get(root);
    const doc=root.document;
    if(!doc?.addEventListener || !doc.removeEventListener) throw TypeError('Falta el ciclo de sesión.');
    let active=null,disposed=false,ended=false,generation=0;
    function invalidate(){
      const previous=active;
      active=null;
      generation++;
      previous?.controller.abort();
    }
    function changed(event){
      if(event.type==='sisventas:session-ended') ended=true;
      if(event.type==='sisventas:session-ready') ended=false;
      invalidate();
    }
    function state(){
      const app=root.fbApp,db=root.fbDB,auth=root.fbAuth,user=auth?.currentUser;
      const uid=root.currentUserUid,role=root.currentRole,view=root._impersonacionOriginal;
      const url=app?.options?.databaseURL,epoch=root._svOperacionesSesionEpoch??0;
      const roles=root.PERMISOS_ROLES;
      if(disposed || ended || root.isAuthenticated!==true || !app || db?.app!==app ||
         auth?.app!==app || !validString(url) || !validString(uid) || uid!==user?.uid ||
         !validString(role) || !roles || !Object.hasOwn(roles,role) ||
         !Number.isSafeInteger(epoch) || epoch<0 || (view && view.uid!==uid)) return null;
      const cfg=roles[role],revision=cfg?.indiceRevision??null;
      if(!cfg || typeof cfg!=='object' || Array.isArray(cfg) ||
         (revision!==null && (!Number.isSafeInteger(revision)||revision<0))) return null;
      // In-place edits and legacy widget overrides may precede an index revision.
      const permissions=JSON.stringify([cfg,root.DASH_WIDGETS_CONFIG]);
      return {app,db,auth,user,url,uid,role,epoch,view,viewKey:view?.usuarioFbKey,
        name:typeof root.currentUser==='string'?root.currentUser:'',cfg,revision,permissions,portal:root.SVPrivateFinancePortal,
        read:root.svPuedeLeerDominio,action:root.tienePermiso,module:root.permisoModulo,
        actions:root.SISVENTAS_PERMISOS_ACCION,guard:root.svCapturarContextoOperacion};
    }
    function snapshot(){
      try{return state();}catch{return null;}
    }
    function current(actor){
      const entry=active;
      if(!entry || entry.actor!==actor) return false;
      const now=snapshot();
      try{
        if(now && Object.keys(entry.context).every(k=>entry.context[k]===now[k]) &&
           entry.valid()===true && entry===active) return true;
      }catch{}
      if(entry===active) invalidate();
      return false;
    }
    function capture(){
      if(active && current(active.actor)) return active.actor;
      if(active) return capture(); // An abort subscriber may have already recaptured.
      const context=snapshot();
      if(!context || typeof context.guard!=='function') throw stale();
      const valid=root.svCapturarContextoOperacion();
      const controller=new AbortController();
      const actor=Object.freeze({uid:context.uid,role:context.role,name:context.name,
        epoch:context.epoch,permissionRevision:context.revision,viewing:!!context.view,
        generation,signal:controller.signal});
      active={actor,context,controller,valid};
      if(!current(actor)) throw stale();
      return actor;
    }
    function check(actor,fn){
      if(!current(actor)) return false;
      try{return fn()===true && current(actor);}catch{return false;}
    }
    function canRead(actor,domain){
      return validString(domain) && domain!==privateModule &&
        check(actor,()=>root.svPuedeLeerDominio(domain));
    }
    function canOpen(actor,moduleId){
      return validString(moduleId) && moduleId!==privateModule &&
        check(actor,()=>root.permisoModulo(moduleId));
    }
    function canWrite(actor,action,context){
      return validString(action) && !actor?.viewing && check(actor,()=>{
        const catalog=root.SISVENTAS_PERMISOS_ACCION;
        return !!catalog && Object.hasOwn(catalog,action) && catalog[action]?.modulo!==privateModule &&
          root.tienePermiso(action,context)===true;
      });
    }
    // Visibility only. The private portal retains its own capability and request lifecycle.
    function privateAvailable(actor){
      return !actor?.viewing && check(actor,()=>root.SVPrivateFinancePortal?.allowed());
    }
    // Los identificadores del registro documentan los flujos. Cada permiso es explícito.
    function editGuard(operationId,context){
      const op=root.SVOperationRegistryV4.requireOperation(operationId);
      const actions={'venta.guardar':'ventas.editar','presupuesto.guardar':'presupuestos.editar','clientes.guardar':'clientes.editar'};
      if(!op.writer||!Object.hasOwn(actions,op.id))throw stale();
      const actor=capture(),action=actions[op.id];
      return ()=>canWrite(actor,action,context);
    }
    function dispose(){
      if(disposed) return;
      disposed=true;
      for(const type of events) doc.removeEventListener(type,changed);
      bindings.delete(root);
      invalidate();
    }
    const api=Object.freeze({capture,current,canRead,canOpen,canWrite,editGuard,privateAvailable,invalidate,dispose});
    bindings.set(root,api);
    for(const type of events) doc.addEventListener(type,changed);
    return api;
  }
  return Object.freeze({bind});
});
