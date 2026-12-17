(function(root,factory){
 'use strict';const create=factory();
 if(typeof module==='object'&&module.exports)module.exports={create};
 else root.SVChatReadModel=create(root);
})(typeof window==='object'?window:null,function(){
 'use strict';
 const valid=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,240}$/.test(value)&&!['constructor','prototype','__proto__'].includes(value);
 return function create(root){
  function paths(channel,key){if(!valid(channel)||key!==undefined&&!valid(key))throw Error('Conversación inválida');return {body:'sv_chat/'+channel+(key?'/'+key:''),header:'sv_chat_headers/'+channel+(key?'/'+key:'')};}
  function capture(channel){
   const db=root.fbDB,url=db?.app?.options?.databaseURL,user=root.fbAuth?.currentUser,uid=root.currentUserUid;
   const role=root.currentRole,revision=root.PERMISOS_ROLES?.[role]?.indiceRevision,epoch=root._svOperacionesSesionEpoch;
   return ()=>!!uid&&uid===user?.uid&&uid===root.currentUserUid&&user===root.fbAuth?.currentUser&&
    db===root.fbDB&&url===db?.app?.options?.databaseURL&&!root._impersonacionOriginal&&
    role===root.currentRole&&revision===root.PERMISOS_ROLES?.[role]?.indiceRevision&&epoch===root._svOperacionesSesionEpoch&&
    (!channel||!root.chatPuedeAccederCanal||root.chatPuedeAccederCanal(channel));
  }
  function session(channel){
   const active=capture(channel);
   return ()=>{if(!active())throw Error('La sesión cambió. Volvé a abrir el chat.');};
  }
  async function send(channel,message){
   const check=session(channel);check();const p=paths(channel),reference=root.fbPush(root.fbRef(root.fbDB,p.body));
   const row={...message,autorUid:root.currentUserUid};const target=paths(channel,reference.key),patch={};
   patch[target.body]=row;patch[target.header]=root.SVChatHeaderModel.chat(row);check();
   await root.fbUpdate(root.fbRef(root.fbDB),patch);check();return reference;
  }
  async function markRead(channel,keys){
   const check=session(channel);check();const uid=root.currentUserUid,patch={};
   for(const key of [...new Set(keys)]){const p=paths(channel,key),nonce=root.crypto.randomUUID();patch[p.body+'/leido/'+uid]=true;patch[p.header+'/leido/'+uid]=true;patch[p.body+'/leidoNonce']=nonce;patch[p.header+'/leidoNonce']=nonce;}
   if(!Object.keys(patch).length)return;check();await root.fbUpdate(root.fbRef(root.fbDB),patch);check();
  }
  async function clear(channel){const check=session(channel);check();const p=paths(channel),patch={[p.body]:null,[p.header]:null};await root.fbUpdate(root.fbRef(root.fbDB),patch);check();}
  function listenHeaders(channel,next,error){
   const current=capture(channel),p=paths(channel);let live=true;
   if(!current())throw Error('La sesión cambió. Volvé a abrir el chat.');
   const fail=e=>{if(live&&current())error?.(e);};
   const stop=root.fbOnValue(root.fbRef(root.fbDB,p.header),snap=>{
    if(!live||!current())return;
    try{next(snap);}catch(e){fail(e);}
   },fail);
   return ()=>{if(live){live=false;stop?.();}};
  }
  return Object.freeze({send,markRead,clear,listenHeaders,paths,capture});
 };
});
