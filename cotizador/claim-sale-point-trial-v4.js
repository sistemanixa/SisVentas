'use strict';
// Laboratorio. Sólo el anfitrión de confianza proporciona el corte y la cuenta.
// El único resultado público es la vista mínima de openTrial.
const {isDeepStrictEqual:same}=require('node:util');
const {openTrial}=require('./claim-sale-read-trial-v4');
const {verifyCreation}=require('./claim-sale-creation-trial-v4');
const {moduleAllowed}=require('./commercial-ownership');
const policy=require('./domain-read-policy');
const {key}=require('./commercial-pages-model');
function check(ok){if(!ok)throw Error('Corte de ensayo no disponible');}
function original(row,id){
 check(row&&typeof row==='object'&&!Array.isArray(row)&&(!Object.hasOwn(row,'fbKey')||row.fbKey===id));
 return {...row,fbKey:id};
}
function openPointTrial({kind,current,withSnapshot}){
 check(kind==='v4-fictional'&&typeof current==='function'&&typeof withSnapshot==='function');
 async function readCut({claimKey,saleKey,context}){
  const {uid,role,access,revision,saleRevision,claimRevision}=context;
  const fresh=()=>check(same(current(),context));
  fresh();
  const result=await withSnapshot(structuredClone(context),async source=>{
   check(source.base===context.base&&same(source.context,context));
   const point=async path=>{
    fresh();
    return structuredClone(await source.readPoint(path));
   };
   const [profile,reset,permissions]=await Promise.all([
    point('sv_chat_roles/'+uid),point('sv_access_resets/'+uid),point('sv_permisos/'+role)
   ]);
   check(profile?.activo===true&&profile.rol===role&&(!Object.hasOwn(profile,'uid')||profile.uid===uid));
   check(reset?.version===access&&reset.required===false);
   check(permissions?.indiceVersion===2&&permissions.indiceRevision===revision);
   const allowed=m=>permissions.bloqueados?.[m]!==true&&moduleAllowed(role,m,{[role]:permissions});
   check(allowed('detalle')&&policy.allows('reclamos',role,allowed)&&policy.allows('ventas',role,allowed));
   const claimPath='sisventas/reclamos/'+claimKey,salePath='sisventas/ventas/'+saleKey;
   fresh();
   const authorized=await source.readClaimAsUser(claimPath,structuredClone(context));
   check(authorized?.authorized===true&&authorized.revision===claimRevision);
   const claim=original(structuredClone(authorized.value),claimKey);
   check(claim.ventaFbKey===saleKey&&claim.ventaId&&!claim.eliminado);
   for(const alias of ['ventaKey','ventaFBKey','ventaGeneradaFbKey']){
    check(!Object.hasOwn(claim,alias)||claim[alias]===saleKey);
   }
   fresh();
   check(await source.revisionOf(salePath)===saleRevision);
   const sale=original(await point(salePath),saleKey);
   check(sale.id===claim.ventaId&&sale.origen==='reclamo'&&!sale.eliminado);
   // El alta de Soporte puede carecer de número. La clave viene del punto autorizado.
   const labels=['id','numero'].filter(k=>Object.hasOwn(claim,k)).map(k=>claim[k]);
   const claimId=labels.length?labels[0]:claimKey;
   check(typeof claimId==='string'&&claimId.length>0&&claimId.trim()===claimId&&labels.every(v=>v===claimId));
   check((sale.reclamoKey??sale.reclamoFbKey)===claimKey&&sale.reclamoId===claimId);
   for(const alias of ['reclamoKey','reclamoFbKey','reclamoFBKey']){
    check(!Object.hasOwn(sale,alias)||sale[alias]===claimKey);
   }
   let creation=null;
   if(role!=='admin'&&sale.responsableUid!==uid){
    check(key(sale._svClaimSaleCreationId));
    const readPoint=path=>{
     const op=sale._svClaimSaleCreationId;
     check(path==='sv_claim_sale_creation/v1/bySale/'+saleKey||
      (key(op)&&path==='sv_labor_receipts/'+op));
     return point(path);
    };
    creation=await verifyCreation({saleKey,claimKey,sale,claim,context,readPoint});
    check(creation?.actorUid===uid);
   }
   const summary=await point('sv_commercial_pages/v1/records/sales/'+saleKey);
   check(await source.isCurrent()===true);
   fresh();
   return {context,profile,permissions,reset,claimAuthorized:true,claim,sale,summary,creation};
  });
  fresh();
  return result;
 }
 return openTrial({kind,current,readCut});
}
module.exports={openPointTrial};
