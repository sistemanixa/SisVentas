(function(root,factory){
 'use strict';
 if(typeof module==='object'&&module.exports)module.exports=factory();
 else root.SVExteriorCancelReview=factory();
})(globalThis,function(){
 'use strict';
 const key=k=>typeof k==='string'&&/^[-A-Za-z0-9_]{1,128}$/.test(k)&&!['__proto__','prototype','constructor'].includes(k);
 const fail=()=>{throw Error('Revisá el corte, la sesión y los datos de Exterior.');};
 async function review(root,listKey){
  const {fbDB:db,fbApp:app,fbAuth:auth,currentRole:role,currentUserUid:uid,
   _svOperacionesSesionEpoch:epoch,SVExteriorCancelConfig:config}=root;
  const user=auth?.currentUser,actor={uid,user},url=config?.databaseURL,cutId=config?.cutId;
  const current=a=>a===actor&&root.SVExteriorCancelPreview===true&&['localhost','127.0.0.1'].includes(root.location?.hostname)&&
   root.SVExteriorCancelConfig===config&&config?.cutId===cutId&&config.databaseURL===url&&
   root.fbDB===db&&db.app===app&&app.options?.databaseURL===url&&root.fbApp===app&&root.fbAuth===auth&&auth.app===app&&
   auth.currentUser===user&&user.uid===uid&&root.currentUserUid===uid&&root.currentRole===role&&
   root._svOperacionesSesionEpoch===epoch&&!root._impersonacionOriginal&&root.navigator?.onLine!==false&&
   root.permisoModulo?.('balancecompra')===true;
  const check=()=>{if(!current(actor))fail();};
  const digest=root.SVPurchaseCanonicalProjections?.financial?.sourceDigest;
  if(!key(listKey)||!key(cutId)||!db||!app||!role||!uid||!user||typeof url!=='string'||
   [digest,root.SVOTFirebaseRead?.create,root.SVPurchaseExteriorPorts?.create,root.crypto?.randomUUID].some(f=>typeof f!=='function'))fail();
  check();
  const session={capture:()=>actor,current};
  const port=root.SVPurchaseExteriorPorts.create(root,{...session,canCancel:(a,k)=>current(a)&&k===listKey});
  const reader=root.SVOTFirebaseRead.create({...session,databaseURL:url});
  async function cut(){
   check();
   const marker=await reader.readFresh('sisventas/config/stockFlow');
   check();
   if(marker?.schema!==1||marker.ready!==true||marker.cutId!==cutId)fail();
  }
  await reader.refreshAccess();
  await cut();
  const expectedHashes={};
  async function load(id){
   check();
   const snap=await root.fbGet(root.fbRef(db,'sisventas/listas_materiales/'+id));
   check();
   const row=snap.val();
   if(!row)fail();
   expectedHashes[id]=digest(row);
   return row;
  }
  const parent=await load(listKey);
  if(parent.origen==='conjunta'){
   if(!Array.isArray(parent.sources)||parent.sources.length<2||parent.sources.length>20)fail();
   for(const child of parent.sources){
    if(!key(child?.listId)||Object.hasOwn(expectedHashes,child.listId))fail();
    await load(child.listId);
   }
  }
  const plan=await port.plan({listKey,expectedHashes,operationId:root.crypto.randomUUID(),at:Date.now()});
  await cut();
  if(plan?.readyToCommit!==false||plan.physicalDelta!==0)fail();
  return Object.freeze({reviewed:true,committed:false});
 }
 return Object.freeze({review});
});
