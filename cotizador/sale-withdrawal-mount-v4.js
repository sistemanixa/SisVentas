'use strict';
const Sale=require('./sale-delete-http-adapter');
const Claim=require('./claim-delete-http-adapter');
const Withdrawal=require('./sale-withdrawal-http-v4');
const blocked=()=>{throw Object.assign(Error('La venta requiere vista previa y custodia verificable.'),{statusCode:409,code:'SV_SALE_CUSTODY_REQUIRED'});};
function create({authorize,guard,store,enabled=false,databaseURL}={}){
 const options={authorize,guard,store,enabled};
 // El contrato histórico conserva autorización, serialización y recibos previos.
 // Nunca alcanza el plan de una baja nueva, incluso si se retira la custodia.
 const historical={...guard,async run(actor){
  if(!/^[a-zA-Z0-9_-]{8,160}$/.test(actor.opId)||actor.operation!=='sale-delete'||
     !await store.read('sv_labor_receipts/'+actor.opId))blocked();
  return guard.run(actor,blocked);
 }};
 const saleDeleteService=Sale.createSaleDeleteHttpAdapter({...options,guard:historical});
 // En reclamos mantener los comandos independientes y la consulta de intentos previos.
 const claimGuard={...guard,run(actor,work){
  return guard.run(actor,scope=>work({...scope,async update(patch){
   if(Object.entries(patch).some(([p,v])=>/^sisventas\/ventas\/[^/]+$/.test(p)&&v===null))blocked();
   return scope.update(patch);
  }}));
 }};
 const claimDeleteService=Claim.create({...options,guard:claimGuard});
 function route(custody){return Withdrawal.create({...options,legacy:saleDeleteService,custody});}
 let current=route(null),installed=false;
 const saleWithdrawalService=Object.freeze({paths:Withdrawal.paths,handle:(req,body)=>current.handle(req,body)});
 function installLocal(custody){
  if(installed||!enabled||!custody||typeof databaseURL!=='string'||
     !/^https:\/\/demo[-a-z0-9]*\.invalid\/?$/.test(databaseURL)||
     custody.databaseId!==new URL(databaseURL).hostname.split('.')[0]||typeof custody.access!=='function')blocked();
  current=route(custody);installed=true;
  return saleWithdrawalService;
 }
 return Object.freeze({saleDeleteService,claimDeleteService,saleWithdrawalService,installLocal});
}
module.exports=Object.freeze({create});
