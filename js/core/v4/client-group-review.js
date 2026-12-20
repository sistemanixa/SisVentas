(function(root){
 'use strict';
 // An explicit provider owns the transaction. The UI never deletes child paths.
 const busy=new WeakSet(),last=new WeakMap();
 async function review({port,target,title,names,keys,anchorKey=null,current,ask,report}){
  if(!port||!current()||busy.has(port))return;
  busy.add(port);
  let api,consulting=false;
  try{
   // El controlador retira el ticket al recibir una respuesta vigente. Si
   // se dejó la ficha antes de verla, debe seguir disponible para consulta.
   api=root.SVAdminDeleteControllerV4.create({...port,current:()=>port.current()===true&&(!consulting||current())});
   let outstanding;
   try{outstanding=api.pending();}
   catch(error){if(error?.code==='SV_DELETE_SESSION')return;throw error;}
   if(outstanding){
    const id=outstanding.id,previous=last.get(port);
    const verified=typeof port.authorizePending==='function';
    const same=verified&&previous?.id===id&&previous.reviewHash===outstanding.reviewHash&&previous.anchorKey===anchorKey&&previous.scope===target.scope&&
     previous.groupKey===target.groupKey&&previous.clientKey===target.clientKey;
    if(!same){
     const accepted=await ask('Hay una operación anterior pendiente'+(verified?' ('+id+')':'')+'. Puede corresponder a otra ficha. ¿Consultar sólo su estado? No se enviará una baja.',{titulo:'Verificar operación anterior',textoAceptar:'Consultar estado'},'Consultando operación anterior…');
     if(accepted!==true||!current())return;
    }
    let result;
    consulting=true;
    try{result=await api.resolve(outstanding,{pendingOnly:true});}
    catch(error){
     if(!current())return;
     if(error?.code==='SV_DELETE_SESSION'||error?.code==='SV_DELETE_JOURNAL')throw error;
     if(current())await report('No se pudo consultar la operación anterior'+(verified?' '+id:'')+'. Verificá su estado antes de continuar. No se envió una baja.');
     return;
    }finally{consulting=false;}
    if(!current())return;
    if(result.status==='prepared'){
     if(await ask('La operación '+id+' está preparada y no se confirmó. ¿Cancelar esa revisión?',{titulo:'Revisión pendiente',textoAceptar:'Cancelar revisión'},'Cancelando revisión anterior…')===true&&current()){
      const cancelled=await api.cancel(outstanding);
      if(current()&&same)return cancelled;
      if(current())await report('Operación '+id+(cancelled.status==='cancelled'?' cancelada.':' pendiente de verificar.'));
     }
     return;
    }
    if(same)return result;
    const message={committed:'confirmada',restored:'restaurada',cancelled:'cancelada',stale:'desactualizada',unknown:'sin confirmar'};
    await report('Operación anterior'+(verified||result.status!=='unknown'?' '+id:'')+': '+message[result.status]+'. No se inició una baja desde esta ficha.');
    return;
   }
   last.delete(port);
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
     'Esta acción no se puede deshacer. Si querés conservar los datos, elegí Inactivar. ¿Confirmás la eliminación definitiva?'].join('\n\n');
   const ok=await ask(message,{titulo:group?'Eliminar grupo':'Eliminar domicilio',textoAceptar:'Eliminar definitivamente',peligro:true});
   if(ok!==true||!current()){
    const cancelled=await api.cancel(preview);
    return current()?cancelled:undefined;
   }
   const result=await api.confirm(preview);
   if(!current())return;
   if(result.status==='unknown')last.set(port,{...preview.target,anchorKey,id:preview.id,reviewHash:preview.reviewHash});
   return result;
  }finally{api?.dispose();busy.delete(port);}
 }
 root.SVClientGroupReview=Object.freeze({review});
})(globalThis);
