'use strict';
const {realpathSync}=require('node:fs');
const {digest}=require('../../cotizador/labor-guard');
const {base}=require('./oc-integral-sqlite.cjs');
const Site=require('./f4-site-port.cjs'),Group=require('./f4-controller-port.cjs');
const Controller=require('../../js/core/v4/admin-delete-controller');
const check=x=>{if(!x)throw Error('F4_UI_UNAVAILABLE');};
function open({view,options,phase,storage,reload}){
 const db=view.fbDB,session=view.svCapturarContextoOperacion();
 check(options.kind==='v4-fictional'&&db?.kind===options.kind&&!db.ref&&db.file===realpathSync(options.file));
 check(['principal','grupo'].includes(phase)&&typeof reload==='function');
 const selection=()=>{
  const rows=view.clientesData.filter(c=>c.fbKey==='demoMain');
  check(rows.length===1);
  const primary=view.clienteRaizRegistro(rows[0]).fbKey;
  const link=view.clientesUnificadosIndice[primary];
  check(link.sinDomicilio===true&&!link.sedeKey&&!rows[0].dir&&!rows[0].direccion);
  return {primary,anchorKey:primary,keys:view.clientesDelGrupo(rows[0]).map(c=>c.fbKey),
   target:{scope:'grupo',groupKey:link.clienteKey}};
 };
 const shared=options.sharedJournal===true?require('./f4-shared-journal.cjs').open(options,phase):null;
 if(shared)options={...options,storeFactory:shared.factory};
 const host=phase==='principal'?Site.open({...options,clientKey:'demoMain',storage}):
  Group.openAfterPrimary({...options,selection,storage});
 const raw=shared?shared.wrap(host.port):host.port;
 const other=['f4-'+digest([base,db.file]),...['demoMain','demoSecond','demoKeep'].map(k=>'f4-site-'+digest([db.file,k]))]
  .filter(id=>id!==raw.databaseId).map(id=>'sv.admin.delete.v4:'+JSON.stringify([id,raw.uid]));
 function current(){
  return session()&&view.fbDB===db&&view.SVClientGroupPort===port&&view.currentUserUid===raw.uid&&
   view.fbAuth.currentUser?.uid===raw.uid&&view.currentRole==='admin'&&view.esAdmin()&&!view._impersonacionOriginal&&
   view.tienePermiso('clientes.eliminar')===true&&raw.current()&&other.every(k=>storage.getItem(k)===null);
 }
 const port=Object.freeze({...raw,db,current,async reload(){check(current());await reload();check(current());},
  async send(action,payload){
   check(current());
   const result=await raw.send(action,payload);
   check(current());
   return result;
  }});
 async function consult(ask){
  check(current());
  const api=Controller.create(port);
  try{
   const ref=api.pending();
   check(ref&&await ask(ref.id)===true&&current());
   const result=await api.resolve(ref,{pendingOnly:true});
   if(result.status==='committed')await port.reload();
   return result;
  }finally{api.dispose();}
 }
 return {port,consult,close(){host.close();shared?.close();}};
}
module.exports={open};
