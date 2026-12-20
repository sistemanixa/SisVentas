(function(root,factory){
 'use strict';
 if(typeof module==='object'&&module.exports)module.exports=factory;
 else factory(root);
})(globalThis,function install(root){
 'use strict';
 if('SVClientGroupPort' in root)throw Error('Ya existe un puerto para Clientes.');
 let port;
 const allowed=()=>root.SISVENTAS_FUNCTIONS?.clientGroupCommercial===true&&root.currentRole==='admin'&&
  !root._impersonacionOriginal&&root.currentUserUid&&root.currentUserUid===root.fbAuth?.currentUser?.uid&&
  root.tienePermiso?.('clientes.eliminar')===true;
 const fail=()=>{throw Error('No se pudo verificar la operación de Clientes.');};
 function bind(){
  const db=root.fbDB,user=root.fbAuth.currentUser,uid=user.uid,url=db?.app?.options?.databaseURL;
  const service=root.SISVENTAS_FUNCTIONS.cotizadorProveedor;
  if(!url||!service||!root.SVServiceAuth?.headers||!root.SVAdminDeleteControllerV4)return;
  const endpoint=new URL(service),databaseId=new URL(url).hostname.split('.')[0];
  if(endpoint.protocol!=='https:'||endpoint.username||endpoint.password||endpoint.search||endpoint.hash)return;
  const revision=root.PERMISOS_ROLES?.admin?.indiceRevision,epoch=root._svOperacionesSesionEpoch;
  const current=()=>allowed()&&root.fbDB===db&&root.fbAuth.currentUser===user&&url===db.app.options.databaseURL&&
   root.SISVENTAS_FUNCTIONS.cotizadorProveedor===service&&root.PERMISOS_ROLES?.admin?.indiceRevision===revision&&root._svOperacionesSesionEpoch===epoch;
  function members(target){
   const ids=target.scope==='grupo'?root.clientesUnificadosData?.[target.groupKey]?.legacyFbKeys:[target.clientKey];
   if(!Array.isArray(ids)||!ids.length)fail();
   return ids.slice().sort().map(k=>{
    const rows=root.clientesData.filter(c=>c.fbKey===k),c=rows[0],link=root.clientesUnificadosIndice[k];
    if(rows.length!==1||link?.clienteKey!==target.groupKey)fail();
    return [k,link.sedeKey||null,c.id??null,c.nombre||c.razonSocial||'',c.dir||c.direccion||'',c.activo??null,c.activoRevision??null];
   });
  }
  async function send(action,payload){
   if(!current()||!['preview','confirm','resolve','cancel'].includes(action))fail();
   const body=JSON.stringify({permanent:true,databaseId,payload,...(action==='preview'?{members:members(payload.target)}:{})});
   const headers=await root.SVServiceAuth.headers({'Content-Type':'application/json'});
   if(!current())fail();
   const response=await root.fetch(service.replace(/\/$/,'')+'/clientes/grupo/'+action,
    {method:'POST',body,headers,credentials:'omit',cache:'no-store',redirect:'error'});
   if(!current())fail();
   if(!response.ok){
    if(action==='preview'&&response.status===409){
     const issue=(await response.json().catch(()=>null))?.issue;
     if(current()&&['linked','shared','review'].includes(issue))throw Object.assign(Error('Revisá la ficha.'),{code:'SV_GROUP_PREVIEW',issue});
    }
    fail();
   }
   const result=await response.json();
   if(!current())fail();
   return result;
  }
  async function reload(){
   if(!current())fail();
   root.fbCargarClientes();root.fbCargarClientesUnificados();
   root.invalidarCacheClientes?.();
  }
  return Object.freeze({permanent:true,db,uid,databaseId,current,send,reload,storage:root.sessionStorage});
 }
 Object.defineProperty(root,'SVClientGroupPort',{get(){
  try{
   if(!allowed()){port=null;return;}
   if(!port?.current())port=bind();
   return port;
  }catch{port=null;}
 }});
});
