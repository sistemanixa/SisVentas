'use strict';
const {digest}=require('./labor-guard'),Policy=require('./ot-delete-policy'),{pool}=require('./payment-snapshot');
const fields=['id','removeKey','keepKey','expectedRemoveHash','expectedKeepHash'],pointerAliases=['otKey','otFbKey','ordenTrabajoKey','ordenTrabajoFbKey','ordenTrabajoId','ot'];
const object=v=>!!v&&typeof v==='object'&&!Array.isArray(v),key=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v),text=v=>typeof v==='string'?v.trim():typeof v==='number'&&Number.isFinite(v)?String(v):'',present=v=>v!==null&&v!==undefined&&v!==''&&v!==false;
const fail=(message,code='SV_OT_DUPLICATE_REVIEW',statusCode=409)=>Object.assign(Error(message),{code,statusCode});
function originalHash(row){const copy={...row};delete copy.fbKey;return digest(copy);}
function create({store,guard,verifyActor,enabled=false,now=Date.now}={}){
 if(!store?.read||!store?.readAsUser||!guard?.run||typeof verifyActor!=='function')throw TypeError('Falta el circuito autorizado de OT.');
 async function access(read,actor){
  await verifyActor(actor);
  if(!key(actor?.uid)||actor.claims?.uid!==actor.uid||actor.viewing||actor.realUid&&actor.realUid!==actor.uid||actor.claims.svPasswordChangeRequired===true)throw fail('Volvé a tu cuenta administrativa.','SV_LABOR_AUTH_CHANGED',403);
  const [profile,cfg,reset]=await pool(['sv_chat_roles/'+actor.uid,'sv_permisos/admin','sv_access_resets/'+actor.uid],read,3),blocked=Object.values(cfg?.bloqueados||{});
  if(profile?.activo!==true||profile.rol!=='admin'||cfg?.indiceVersion!==2||!Number.isSafeInteger(cfg.indiceRevision)||cfg.indiceRevision<0||cfg.indiceModulos?.ordentrabajo!==true||cfg.indiceModulos?.venta!==true||blocked.some(m=>['ordentrabajo','venta'].includes(m))||cfg.acciones?.ot?.eliminar===false||cfg.acciones?.ventas?.editar===false||reset?.required===true||reset?.version!=null&&reset.version!==actor.claims.svAccessVersion)throw fail('Sólo el administrador autorizado puede conservar la OT correcta.','SV_LABOR_AUTH_CHANGED',403);
  return{profile,cfg,reset};
 }
 function validateOT(row,id,expected){
  if(!object(row)||row._svListSummary||row._svPagedSummary||row.fbKey!=null&&row.fbKey!==id||originalHash(row)!==expected)throw fail('Las órdenes cambiaron. Volvé a abrirlas antes de confirmar.');
  if(row.origen!=='venta'||!key(row.ventaFbKey)||['reclamoKey','reclamoFbKey','reclamoId','presupuestoFbKey','presupuestoKey'].some(f=>present(row[f]))||/reclamo|post.?venta/i.test(text(row.tipoVisita)))throw fail('Las órdenes no son dos originales de la misma venta.');
  return row;
 }
 function validatePair(remove,keep,sale,body){
  validateOT(remove,body.removeKey,body.expectedRemoveHash);validateOT(keep,body.keepKey,body.expectedKeepHash);
  if(remove.ventaFbKey!==keep.ventaFbKey||!object(sale)||sale._svListSummary||sale._svPagedSummary||sale.fbKey!=null&&sale.fbKey!==remove.ventaFbKey)throw fail('Las órdenes no pertenecen a una única venta original.');
  try{Policy.assertNoActivity(remove);}catch(error){throw Object.assign(error,{statusCode:409});}
  const saleKey=remove.ventaFbKey,saleIdentities=new Set([saleKey,sale.id,sale.numero,sale.ventaId].map(text).filter(Boolean));
  for(const ot of [remove,keep])if(present(ot.ventaKey)&&ot.ventaKey!==saleKey||present(ot.ventaId)&&!saleIdentities.has(text(ot.ventaId)))throw fail('Las referencias de origen requieren revisión.');
  const customers=[remove,keep,sale].map(row=>{const refs=['clienteFbKey','clienteKey'].map(f=>row[f]).filter(present);if(!refs.length||refs.some(v=>!key(v))||new Set(refs).size!==1)throw fail('La identidad del cliente requiere revisión.');return refs[0];});
  if(new Set(customers).size!==1)throw fail('El cliente de las órdenes y la venta no coincide.');
  // The three explicit technical customer keys above are the identity. Legacy
  // display IDs may differ after unification; preserve them without comparing
  // or rewriting them as though they were different current customers.
  if(pointerAliases.some(f=>present(sale[f])))throw fail('La venta conserva otras referencias de OT que requieren revisión.');
  if(sale.otGenerada!=null&&typeof sale.otGenerada!=='boolean')throw fail('El estado del vínculo de la venta requiere revisión.');
  const keepNumber=text(keep.id||keep.numero),removeNumber=text(remove.id||remove.numero);
  if(!keepNumber||!removeNumber||keepNumber===removeNumber||present(keep.id)&&present(keep.numero)&&text(keep.id)!==text(keep.numero)||present(remove.id)&&present(remove.numero)&&text(remove.id)!==text(remove.numero))throw fail('Las identidades visibles de las órdenes requieren revisión.');
  const already=sale.otId===body.keepKey;
  if(sale.otId!==(already?body.keepKey:body.removeKey)||present(sale.otNumero)&&text(sale.otNumero)!==(already?keepNumber:removeNumber))throw fail('La venta apunta a otra OT o tiene referencias contradictorias.');
  return{saleKey,keepNumber,already};
 }
 async function execute(actor,body){
  if(enabled!==true)throw fail('La reparación de vínculos OT todavía no está habilitada.','SV_OT_DUPLICATE_DISABLED',503);
  if(!object(body)||Object.keys(body).length!==fields.length||fields.some(f=>!Object.hasOwn(body,f))||!/^[A-Za-z0-9_-]{8,160}$/.test(body.id||'')||!key(body.removeKey)||!key(body.keepKey)||body.removeKey===body.keepKey||!['expectedRemoveHash','expectedKeepHash'].every(f=>/^[a-f0-9]{64}$/.test(body[f]||'')))throw fail('Seleccioná las dos órdenes originales.','SV_OT_DUPLICATE_INPUT',400);
  if(!guard.affects?.('sisventas/ventas/check'))throw fail('El circuito de vínculos no está disponible.','SV_OT_DUPLICATE_DISABLED',503);
  const authority=await access(p=>store.read(p),actor),removePath='sisventas/ordenes_trabajo/'+body.removeKey,keepPath='sisventas/ordenes_trabajo/'+body.keepKey;
  return guard.run({uid:actor.uid,claims:actor.claims,mode:'user',role:'admin',permissionRevision:authority.cfg.indiceRevision,permissionDigest:digest(authority.cfg),opId:body.id,transportDigest:digest(body),operation:'ot-duplicate-relink',input:body},async scope=>{
   if(digest(await access(scope.get,actor))!==digest(authority))throw fail('Los permisos cambiaron.','SV_LABOR_AUTH_CHANGED');
   const [remove,keep]=await pool([removePath,keepPath],scope.get,2);validateOT(remove,body.removeKey,body.expectedRemoveHash);validateOT(keep,body.keepKey,body.expectedKeepHash);
   const salePath='sisventas/ventas/'+remove.ventaFbKey,sale=await scope.get(salePath),plan=validatePair(remove,keep,sale,body),snapshots=[[removePath,remove],[keepPath,keep],[salePath,sale]];
   async function visible(){const values=await pool(snapshots,([p])=>store.readAsUser(p,actor),3);if(values.some((value,i)=>digest(value)!==digest(snapshots[i][1])))throw fail('No se pudo confirmar el acceso a los tres originales completos.');}
   await visible();
   scope.beforeCommit(async({readFresh})=>{if(digest(await access(readFresh,actor))!==digest(authority))throw fail('Los permisos cambiaron.','SV_LABOR_AUTH_CHANGED');const fresh=await pool(snapshots,([p])=>readFresh(p),3);if(fresh.some((value,i)=>digest(value)!==digest(snapshots[i][1])))throw fail('Las órdenes o la venta cambiaron antes de confirmar.');validatePair(fresh[0],fresh[1],fresh[2],body);await visible();});
   if(!plan.already)await scope.update({[salePath+'/otId']:body.keepKey,[salePath+'/otNumero']:plan.keepNumber,[salePath+'/otGenerada']:true});
   return{ok:true,saleKey:plan.saleKey,keepKey:body.keepKey,removeKey:body.removeKey};
  });
 }
 return Object.freeze({execute});
}
module.exports={create};
