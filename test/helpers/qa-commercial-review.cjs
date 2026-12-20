'use strict';
const {open}=require('../../cotizador/client-delete-coordinator-v4');
const {isDeepStrictEqual}=require('node:util');
// Adaptador de consulta para un corte comercial ficticio. No confirma ni sincroniza bajas.
function mount({directory,session,backend,view,storage,trace}){
 const seed=structuredClone(backend.state),user=session(),db=view.fbDB;
 if(!db||view.SVClientGroupPort||user.uid!==view.currentUserUid)throw Error('Contexto incompatible');
 const host=open({directory,mode:'v4-fictional',session,seed:{kind:'v4-fictional',data:seed}});
 const current=()=>view.SVClientGroupPort===port&&db===view.fbDB&&user.uid===view.currentUserUid&&
  host.current()&&isDeepStrictEqual(seed,backend.state);
 const port=Object.freeze({uid:host.uid,databaseId:host.databaseId,db,storage,current,
  async send(action,payload){
   if(!current()||!['preview','cancel','resolve'].includes(action))throw Error('Operación fuera del ensayo');
   trace.push(action);
   return host.send(action,structuredClone(payload));
  },
  async reload(){throw Error('La vista previa no admite confirmación');}
 });
 view.SVClientGroupPort=port;
 return ()=>{if(view.SVClientGroupPort===port)delete view.SVClientGroupPort;host.close();};
}
module.exports={mount};
