(function(root,factory){
 'use strict';
 if(typeof module==='object'&&module.exports)module.exports=factory(require('./receipt-joint'));
 else root.SVReceiptTransportV4=factory(root.SVReceiptJointV4);
})(globalThis,function(Joint){
 'use strict';
 const route='/v4/purchase/receipt/';
 const conflict=()=>Object.assign(Error('Operación rechazada antes de confirmar.'),{code:'SV_OC_RECEIPT_CONFLICT'});
 function create({serviceOrigin,databaseURL,timeout=20000,readReceiptOrigin}){
  if(new URL(serviceOrigin).origin!==serviceOrigin||!serviceOrigin.startsWith('https://')||
     !databaseURL||!Number.isSafeInteger(timeout)||timeout<1)throw TypeError('Configuración inválida');
  function connect({root,current,actor,cutId,database}){
   const user=root.fbAuth?.currentUser;
   function check(){
    if(!current()||actor.viewing||!user||user.uid!==actor.uid||user!==root.fbAuth.currentUser||
       database!==root.fbDB||root.fbApp?.options?.databaseURL!==databaseURL||!cutId)throw conflict();
   }
   check();
   if(!root.SVServiceAuth?.headers||!root.fetch)throw conflict();
   return async function send(action,intent){
    check();
    let headers;
    try{headers=await root.SVServiceAuth.headers({'Content-Type':'application/json'});}
    catch{throw conflict();}
    check();
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeout);
    try{
     const response=await root.fetch(serviceOrigin+(action==='ot-materials'?'/v4/ot/materials':route+action),{method:'POST',headers,
      body:JSON.stringify({databaseURL,cutId,intent}),signal:controller.signal,redirect:'error',
      cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'});
     const ack=await response.json();
     if(!current()||ack?.operationId!==intent.operationId||ack.action!==action)throw Error('Acuse pendiente');
     if(action==='annul'&&intent.declaration?.kind==='incorrect-entry'&&response.status===409&&
        ack.status==='rejected'&&ack.code==='SV_OC_RECEIPT_ORIGIN_REVIEW'&&
        Object.keys(ack).sort().join(',')==='action,code,operationId,status'){
      throw Object.assign(Error('Revisá el ingreso y sus comprobantes.'),{code:ack.code});
     }
     if([401,409].includes(response.status)&&ack.status==='rejected'){
      if(action==='annul'&&Object.keys(ack).sort().join(',')!=='action,operationId,status')throw Error('Acuse pendiente');
      throw conflict();
     }
     if(response.status!==200||!(ack.status==='committed'||action==='annul'&&ack.status==='replay'))throw Error('Acuse pendiente');
     return {operationId:ack.operationId,status:ack.status,committed:true};
    }finally{clearTimeout(timer);}
   };
  }
  return Object.freeze({
   create(context){
    const send=connect(context);
    return Joint.client(intent=>send('confirm',intent),readReceiptOrigin).create(context);
   },
   otMaterials(context){
    const send=connect(context);
    return async intent=>{
     try{return await send('ot-materials',intent);}
     catch(e){
      if(e?.code==='SV_OC_RECEIPT_CONFLICT')throw Object.assign(Error('OT rechazada'),{code:'VALIDATION_FAILED'});
      throw e;
     }
    };
   },
   cancellation(context){
    const send=connect(context);
    return intent=>send('annul',intent);
   }
  });
 }
 return Object.freeze({create});
});
