'use strict';
// Sólo ensayo. El anfitrión aporta dos cortes puntuales de autoridad, nunca el navegador.
// readCut resuelve autorización del reclamo y evidencia de alta en la misma revisión.
const {isDeepStrictEqual:same}=require('node:util');
const {moduleAllowed}=require('./commercial-ownership');
const policy=require('./domain-read-policy');
const Pages=require('./commercial-pages-model');
const Money=require('./commercial-models/commercial-money');
const deny=()=>Object.assign(Error('Venta de reclamo no disponible.'),{code:'SV_CLAIM_SALE_DENIED',statusCode:403});
const check=ok=>{if(!ok)throw deny();};
const plain=x=>!!x&&Object.getPrototypeOf(x)===Object.prototype;
const key=k=>Pages.key(k)&&k.trim()===k;
const uid=k=>key(k)&&/^[A-Za-z0-9_-]{1,128}$/.test(k);
const label=x=>typeof x==='string'&&x.trim()===x&&x.length>0&&x.length<=128;
const positive=n=>Number.isSafeInteger(n)&&n>0;
const aliases=(o,fields,value)=>fields.every(k=>!Object.hasOwn(o,k)||o[k]===value);
function identity(c){
 check(plain(c)&&uid(c.uid)&&uid(c.role)&&label(c.base)&&label(c.session));
 for(const k of ['access','revision','saleRevision','claimRevision'])check(positive(c[k]));
 check(!c.impersonating&&!c.viewing&&!c.passwordChangeRequired&&c.active!==false);
 check(aliases(c,['authUid','realUid'],c.uid));
 return structuredClone(c);
}
function author(sale,claim,creation,actor){
 const fields=['creadorOriginalUid','creadaPorUid','creadoPorUid'];
 if(!fields.some(k=>Object.hasOwn(sale,k))||!aliases(sale,fields,actor))return false;
 // Nunca atribuir una venta a partir del presupuesto, técnico, empleado o comisión.
 return plain(creation)&&creation.kind==='sale-created'&&creation.actorUid===actor&&
  creation.saleKey===sale.fbKey&&creation.saleId===sale.id&&
  creation.claimKey===claim.fbKey&&creation.claimId===claim.id&&
  creation.conversionId===sale.conversionId&&creation.presupuestoFbKey===sale.presupuestoFbKey;
}
function inspect(cut,context,claimKey,saleKey){
 const {profile,permissions:p,reset,claim:original,sale,summary,creation}=cut;
 // La venta de visita guarda r.id || r.numero || rKey. Sólo se admite
 // la clave como último recurso si faltan ambos campos en el original.
 check(plain(original));
 const claim=Object.hasOwn(original,'id')?original:
  {...original,id:Object.hasOwn(original,'numero')?original.numero:claimKey};
 const {uid:actor,role}=context;
 check(same(context,cut.context)&&cut.claimAuthorized===true);
 check(plain(profile)&&profile.activo===true&&profile.rol===role&&aliases(profile,['uid'],actor));
 check(plain(reset)&&reset.version===context.access&&reset.required===false);
 check(plain(p)&&p.indiceVersion===2&&p.indiceRevision===context.revision);
 const allowed=m=>p.bloqueados?.[m]!==true&&moduleAllowed(role,m,{[role]:p});
 check(allowed('detalle')&&policy.allows('ventas',role,allowed,()=>false));
 for(const r of [sale,claim])check(plain(r)&&label(r.id)&&!r._svPagedSummary&&!r._svListSummary&&!r.eliminado);
 check(sale.fbKey===saleKey&&claim.fbKey===claimKey&&sale.origen==='reclamo');
 check(claim.ventaFbKey===saleKey&&claim.ventaId===sale.id&&
  aliases(claim,['ventaKey','ventaFBKey','ventaGeneradaFbKey'],saleKey)&&aliases(claim,['venta'],sale.id));
 check(sale.reclamoId===claim.id&&(sale.reclamoKey===claimKey||sale.reclamoFbKey===claimKey)&&
  aliases(sale,['reclamoKey','reclamoFbKey','reclamoFBKey'],claimKey));
 check(aliases(claim,['ventaConversionId','conversionId'],sale.conversionId)&&
  aliases(claim,['presupuestoFbKey'],sale.presupuestoFbKey));
 if(sale.conversionId!==undefined)check(key(sale.conversionId)&&
  (claim.ventaConversionId===sale.conversionId||claim.conversionId===sale.conversionId));
 if(sale.presupuestoFbKey!==undefined)check(key(sale.presupuestoFbKey)&&claim.presupuestoFbKey===sale.presupuestoFbKey);
 if(sale.clienteFbKey!==undefined||claim.clienteFbKey!==undefined)
  check(key(sale.clienteFbKey)&&sale.clienteFbKey===claim.clienteFbKey);
 check(plain(summary)&&summary._svPagedSummary===true&&summary.key===saleKey&&summary.number===sale.id);
 check(uid(sale.responsableUid)&&summary.ownerUid===sale.responsableUid);
 check(summary.conversionId===sale.conversionId&&summary.presupuestoFbKey===sale.presupuestoFbKey&&
  summary.clientRecordKey===(sale.clienteFbKey||sale.clienteKey||''));
 check(role==='admin'||sale.responsableUid===actor||author(sale,claim,creation,actor));
 const date=Pages.date(sale.fechaOrden||sale.fecha,sale.ts);
 check(date!=='0000-00-00'&&summary.date===date&&Number.isFinite(sale.total)&&sale.total>=0);
 const totalCents=Money.cents(Money.decimal(sale.total));
 check(Number.isSafeInteger(totalCents)&&summary.totalCents===totalCents);
 return {saleKey,saleId:sale.id,claimKey,claimId:claim.id,date,totalCents};
}
function openTrial({kind,current,readCut}){
 check(kind==='v4-fictional'&&typeof current==='function'&&typeof readCut==='function');
 async function read(input){
  try{
   check(plain(input)&&Object.keys(input).sort().join(',')==='action,claimKey,saleKey');
   const {action,claimKey,saleKey}=input;
   check(action==='claim.sale.read'&&key(claimKey)&&key(saleKey));
   const context=identity(current());
   const fresh=()=>check(same(identity(current()),context));
   async function point(){
    fresh();
    const cut=structuredClone(await readCut({claimKey,saleKey,context:structuredClone(context)}));
    fresh();
    return cut;
   }
   const first=await point();
   const view=inspect(first,context,claimKey,saleKey);
   const last=await point();
   check(same(first,last));
   fresh();
   return Object.freeze(view);
  }catch{throw deny();}
 }
 return Object.freeze({read});
}
module.exports={openTrial};
