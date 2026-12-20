(function(root,factory){
 'use strict';
 if(typeof module==='object'&&module.exports)module.exports=factory();
 else root.SVClaimSaleViewTrialV4=factory();
})(globalThis,function(){
 'use strict';
 const key=v=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=768&&!/[.#$\[\]\/\x00-\x1f\x7f]/.test(v)&&!['__proto__','constructor','prototype'].includes(v);
 const label=v=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=128&&!/[\x00-\x1f\x7f]/.test(v);
 const positive=n=>Number.isSafeInteger(n)&&n>0;
 const guarded=['session-ended','session-changed','role-changed','permissions-changed','database-changed','page-changed','foreground-paused'];
 // Un anfitrión de ensayo aporta una región vacía, el contexto y la selección
 // actuales. Sin puerto, el llamador conserva su circuito habitual.
 function create({kind,port,current,selected,region,events}={}){
  if(port==null)return null;
  if(kind!=='v4-fictional'||typeof port.read!=='function'||typeof current!=='function'||typeof selected!=='function'||
     !region||!events?.addEventListener||!events.removeEventListener)throw Error('Ensayo de lectura inválido.');
  const read=port.read;
  let active=null,disposed=false;
  function snapshot(){
   const c=current(),r=selected();
   const id=r&&(Object.hasOwn(r,'id')?r.id:Object.hasOwn(r,'numero')?r.numero:r.fbKey);
   if(!region.isConnected||events.hidden||port.read!==read||!c||!r||!key(c.uid)||!key(c.role)||
      !label(c.session)||!label(c.base)||c.active===false||c.viewing||c.impersonating||c.passwordChangeRequired||
      [c.authUid,c.realUid].some(uid=>uid!==undefined&&uid!==c.uid)||
      ![c.access,c.revision,c.saleRevision,c.claimRevision].every(positive)||
      !key(r.fbKey)||!key(r.ventaFbKey)||!label(id)||!label(r.ventaId)||r.eliminado||
      [r.ventaKey,r.ventaFBKey,r.ventaGeneradaFbKey].some(k=>k!==undefined&&k!==r.ventaFbKey)||
      (r.venta!==undefined&&r.venta!==r.ventaId))return null;
   return {claimKey:r.fbKey,claimId:id,saleKey:r.ventaFbKey,saleId:r.ventaId,signature:JSON.stringify([c.uid,c.role,c.base,c.session,c.access,c.revision,c.saleRevision,c.claimRevision,
    c.route,r.fbKey,r.id,r.numero,r.ventaFbKey,r.ventaId,r.ventaConversionId,r.conversionId,r.presupuestoFbKey,r.clienteFbKey,r.otKey,r.otId])};
  }
  function close(){
   if(!active)return;
   active=null;region.textContent='';region.hidden=true;
   for(const name of guarded)events.removeEventListener('sisventas:'+name,close);
   events.removeEventListener('sisventas:data-state-changed',refresh);
   events.removeEventListener('visibilitychange',refresh);
  }
  function refresh(){
   if(!active)return false;
   try{if(snapshot()?.signature===active.signature)return true;}catch{}
   close();return false;
  }
  function open(){
   if(disposed)return Promise.resolve(false);
   let state;
   try{state=snapshot();}catch{}
   if(!state){close();return Promise.resolve(false);}
   if(active?.signature===state.signature&&!active.failed)return active.job;
   close();
   active=state;
   for(const name of guarded)events.addEventListener('sisventas:'+name,close);
   events.addEventListener('sisventas:data-state-changed',refresh);
   events.addEventListener('visibilitychange',refresh);
   region.textContent='Consultando venta…';region.hidden=false;
   state.job=Promise.resolve().then(async()=>{
    if(active!==state||!refresh())return false;
    const {claimKey,claimId,saleKey,saleId}=state;
    const row=await read.call(port,{action:'claim.sale.read',claimKey,saleKey});
    if(active!==state||!refresh())return false;
    if(!row||Object.keys(row).sort().join(',')!=='claimId,claimKey,date,saleId,saleKey,totalCents'||
       row.claimKey!==claimKey||row.saleKey!==saleKey||row.claimId!==claimId||row.saleId!==saleId||
       typeof row.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(row.date)||
       new Date(row.date).toISOString().slice(0,10)!==row.date||!Number.isSafeInteger(row.totalCents)||row.totalCents<0)throw Error();
    const cents=String(row.totalCents).padStart(3,'0');
    region.textContent='Venta '+saleId+' · Reclamo '+(claimId===claimKey?'vinculado':claimId)+' · '+row.date.split('-').reverse().join('/')+' · Total $ '+cents.slice(0,-2)+','+cents.slice(-2);
    return true;
   }).catch(()=>{
    if(active===state&&refresh()){state.failed=true;region.textContent='Venta de reclamo no disponible.';region.hidden=false;}
    return false;
   });
   return state.job;
  }
  return Object.freeze({open,refresh,close,dispose(){close();disposed=true;}});
 }
 // Sólo para el selector de una VM local. El cierre deja intacto el lector habitual.
 const mounts=new WeakSet();
 function installSelector({kind,root,port,current,region}={}){
  if(port==null)return null;
  const demand=root?.SVPostventaDemand,events=root?.document;
  if(kind!=='v4-fictional'||!root||root!==root.window||mounts.has(root)||
     typeof demand?.open!=='function'||typeof root.spCerrarModal!=='function'||
     typeof root.spAbrirModal!=='function'||typeof current!=='function')throw Error('Selector de ensayo inválido.');
  const previous=demand.open,show=root.spAbrirModal,hide=root.spCerrarModal;
  let origin=null,mounted=true;
  function selected(){
   const o=origin,r=root.SP_DATA?.[root.SP_MODAL_KEY];
   if(!o||!r||root.SP_MODAL_KEY!==o.key||o.record!==r||!o.valid()||
      (Object.hasOwn(r,'fbKey')&&r.fbKey!==o.key))return null;
   return {...r,fbKey:o.key};
  }
  function context(){
   const c=current(),o=origin;
   if(!c||!o||root.SVPostventaDemand!==demand||demand.open!==open||
      root.isAuthenticated!==true||root.fbAuth?.currentUser!==o.user||o.user?.uid!==c.uid||
      root.currentUserUid!==c.uid||root.currentRole!==c.role||root.fbDB!==o.db||!o.db||
      o.url!==o.db.app?.options?.databaseURL||root._impersonacionOriginal||
      root.PERMISOS_ROLES?.[c.role]?.indiceRevision!==c.revision||
      events.querySelector('.page.active')?.id!=='page-soporte'||
      !root.permisoModulo('soporte')||!root.permisoModulo('detalle')||
      !root.svPuedeLeerDominio('reclamos')||!root.svPuedeLeerDominio('ventas'))return null;
   return {...c,route:root.location.hash};
  }
  const view=create({kind,port,current:context,selected,region,events});
  function close(){view.close();origin=null;}
  function open(row,ot,valid){
   const key=root.SP_MODAL_KEY,r=root.SP_DATA?.[key];
   if(!mounted||!r||row?.fbKey!==key||typeof valid!=='function'||!valid()||
      row.ventaFbKey!==r.ventaFbKey||row.ventaId!==r.ventaId||
      (ot&&([ot.ventaFbKey,ot.ventaKey].some(k=>k&&k!==r.ventaFbKey)||ot.ventaId&&ot.ventaId!==r.ventaId))){
    close();return Promise.resolve(false);
   }
   if(origin&&(!selected()||!context()))close();
   origin={key,record:r,valid,user:root.fbAuth?.currentUser,db:root.fbDB,url:root.fbDB?.app?.options?.databaseURL};
   return view.open();
  }
  function showClaim(...args){close();return show.apply(this,args);}
  function hideClaim(...args){close();return hide.apply(this,args);}
  demand.open=open;root.spAbrirModal=showClaim;root.spCerrarModal=hideClaim;mounts.add(root);
  return Object.freeze({refresh:view.refresh,dispose(){
   if(!mounts.has(root)||!mounted)return;
   mounted=false;close();view.dispose();mounts.delete(root);
   if(demand.open===open)demand.open=previous;
   if(root.spAbrirModal===showClaim)root.spAbrirModal=show;
   if(root.spCerrarModal===hideClaim)root.spCerrarModal=hide;
  }});
 }
 return Object.freeze({create,installSelector});
});
