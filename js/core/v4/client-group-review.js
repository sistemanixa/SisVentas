(function(root){
 'use strict';
 // An explicit provider owns the transaction. The UI never deletes child paths.
 const busy=new WeakSet();
 async function review({port,target,title,names,keys,anchorKey=null,current,ask,report}){
  if(!port||!current()||busy.has(port))return;
  busy.add(port);
  let api;
  try{
   api=root.SVAdminDeleteControllerV4.create(port);
   const outstanding=api.pending();
   if(outstanding){
    const previous=await api.resolve(outstanding);
    if(!current())return;
    if(previous.status==='prepared'){
     if(await ask('Hay una revisión anterior pendiente. ¿Querés cancelarla antes de continuar?',{titulo:'Revisión pendiente',textoAceptar:'Cancelar revisión'})&&current())
      return await api.cancel(outstanding);
    }
    return previous;
   }
   const preview=await api.preview(api.request(target));
   if(!current()){await api.cancel(preview);return;}
   const n=preview.counts,group=target.scope==='grupo';
   // Sin claves, el contrato anterior sólo admite una ficha por sede en el grupo.
   const count=keys===undefined?names.length:keys?.length;
   const invalidKeys=keys!==undefined&&(!Array.isArray(keys)||new Set(keys).size!==count||
    keys.some(k=>typeof k!=='string'||!k)||(!group&&keys[0]!==target.clientKey));
   const anchor=anchorKey!==null;
   const mismatch=invalidKeys||!count||n.domicilios!==names.length||
    (anchor&&(!group||!Array.isArray(keys)||!keys.includes(anchorKey)))||count!==names.length+Number(anchor)||
    (group?n.clientes!==count:count!==1||n.clientes>1)||Object.entries(n).some(([k,v])=>v&&!['domicilios','clientes','credenciales'].includes(k));
   if(mismatch){
    await api.cancel(preview);
    if(current())await report('Hay vínculos adicionales o la ficha cambió. Revisá los domicilios y el historial antes de continuar.');
    return;
   }
   const question=group?'Se eliminará el grupo completo con sus domicilios.':'Se eliminará únicamente este domicilio. Se conserva el grupo.';
   const detail=[...(anchor?['Ficha principal sin domicilio']:[]),...names.map(name=>'• '+name)].join('\n');
   const message=[title,question,detail,'Credenciales a eliminar: '+n.credenciales,
     'Se guardará un respaldo antes del borrado. ¿Confirmás?'].join('\n\n');
   const ok=await ask(message,{titulo:group?'Eliminar grupo':'Eliminar domicilio',textoAceptar:'Eliminar definitivamente',peligro:true});
   if(ok!==true||!current())return await api.cancel(preview);
   return await api.confirm(preview);
  }finally{api?.dispose();busy.delete(port);}
 }
 root.SVClientGroupReview=Object.freeze({review});
})(globalThis);
