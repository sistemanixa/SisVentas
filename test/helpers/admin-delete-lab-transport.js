(function(root,factory){
 'use strict';
 if(typeof module==='object'&&module.exports)module.exports=factory();
 else root.SVAdminDeleteLabTransportV4=factory();
})(globalThis,function(){
 'use strict';
 function create({port,authorization}){
  if(!Number.isInteger(port)||port<1024||port>65535||[8080,9046].includes(port)||
   typeof authorization!=='function')throw Error('Laboratorio inválido');
  return async function send(action,payload){
   const token=authorization();
   if(!token)throw Error('Sesión vencida');
   const res=await fetch('http://127.0.0.1:'+port+'/',{
    method:'POST',redirect:'error',credentials:'omit',cache:'no-store',
    headers:{'content-type':'application/json',authorization:token},
    body:JSON.stringify({action,payload})
   });
   if(res.status!==200)throw Error('Revisá la operación');
   return res.json();
  };
 }
 return Object.freeze({create});
});
