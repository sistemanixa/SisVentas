'use strict';
const {create:service}=require('./sale-withdrawal-custody-v4');
const {digest}=require('./labor-guard');
const impact='/comerciales/ventas/eliminacion/impacto';
const confirm='/comerciales/ventas/retiro/confirmar';
const resolve='/comerciales/ventas/retiro/verificar';
const paths=Object.freeze({impact,confirm,resolve});
function check(ok,statusCode=409){
 if(!ok)throw Object.assign(Error('No se pudo verificar el retiro protegido.'),{code:'SV_SALE_WITHDRAWAL',statusCode});
}
function exact(body,names){
 check(body&&typeof body==='object'&&!Array.isArray(body)&&Object.keys(body).length===names.length&&names.every(k=>Object.hasOwn(body,k)),400);
}
// La instalación de confianza aporta la custodia, nunca los parámetros HTTP.
// Sin montaje se conserva el impacto histórico. Ninguna ruta de restauración pública.
function create({guard,store,authorize,enabled=false,custody,legacy}={}){
 const tickets=new Map();
 if(custody!=null)check(typeof custody.access==='function'&&typeof authorize==='function'&&
  guard?.saleDeleteRelations===true&&guard.clientAccounts===true&&guard.saleDeleteActivity===true&&
  require('./sale-delete-targeted-evidence').isProvider(store.saleDeleteTargetedEvidence),503);
 const headers={'Cache-Control':'private, no-store'};
 const reply=body=>({statusCode:200,headers,body:{ok:true,...body}});
 const active=enabled===true&&custody!=null;
 const api=active?service({guard,store,storage:custody.storage,databaseId:custody.databaseId,cutId:custody.cutId,
  async authority(req,purpose){
   const actor=await authorize(req);
   const grant=await custody.access(actor,purpose);
   return {...grant,actor};
  }
 }):null;
 function prune(){for(const [k,t] of tickets)if(t.until<=Date.now()){tickets.delete(k);t.plan.cancel();}}
 async function handle(req,body){
  const url=new URL(req.url,'http://local.invalid');
  check(req.method==='POST'&&!url.search&&Object.values(paths).includes(url.pathname),400);
  if(url.pathname===impact){
   exact(body,['ventaKey','expectedHash']);
   if(!active)return legacy.handle(req,body);
   prune();
   check(tickets.size<128,503);
   const plan=await api.preview(req,body);
   check(tickets.size<128,503);
   tickets.set(plan.reference.id,{plan,until:Date.now()+120000});
   return reply({impact:plan.impact,withdrawal:{version:1,...plan.reference}});
  }
  check(active,503);
  if(url.pathname===resolve){
   exact(body,['id','digest']);return reply(await api.resolveAttempt(req,body));
  }
  exact(body,['id','ventaKey','expectedHash']);prune();
  const ticket=tickets.get(body.id);
  check(ticket&&digest(ticket.plan.reference)===digest(body));
  // La confirmación consume la autorización en memoria. Un reintento sólo consulta.
  tickets.delete(body.id);
  return reply(await ticket.plan.confirm(req));
 }
 return Object.freeze({handle,paths});
}
module.exports=Object.freeze({create,paths});
