'use strict';
const fail=()=>Object.assign(Error('La lista o sus decisiones cambiaron. Volvé a abrirla.'),{code:'SV_PURCHASE_MATERIALS_REVIEW',statusCode:409});
const key=v=>typeof v==='string'&&/^[-A-Za-z0-9_]{1,160}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v),number=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
function safeProviderUrl(value){
 if(typeof value!=='string'||value.length>4096)return '';
 const text=value.trim();
 if(!/^https?:\/\//i.test(text)||/[\u0000-\u001f\u007f]/.test(text))return '';
 try{const url=new URL(text);return url.hostname&&!url.username&&!url.password?text:'';}catch(_){return '';}
}
function providerUrlForChoice(material,providerKey){
 if(!providerKey)return '';
 if(material.proveedorKey===providerKey&&Object.hasOwn(material,'proveedorUrl')){
  if(typeof material.proveedorUrl!=='string'||material.proveedorUrl.length>4096)throw fail();
  return material.proveedorUrl;
 }
 const options=Array.isArray(material.proveedores)?material.proveedores.filter(option=>option?.proveedorKey===providerKey):[];
 return options.length===1?safeProviderUrl(options[0].url):'';
}
function plan({list,decisions,providers,stamp,actor}){
 if(!list||list.simuladorParaguay||list.compraConjuntaId||list.compraConfirmacion||list.stockExistenteReservado||list.splitBase||list.desagrupada||list.ordenesIds?.length||list.aplicacionExteriorPendiente||list.cancelacionExteriorPendiente||!['preparacion','borrador'].includes(list.estado)||!Array.isArray(list.items)||!Array.isArray(decisions)||!Number.isSafeInteger(stamp)||!key(actor))throw fail();
 const next=structuredClone(list),indices=list.items.map((row,index)=>row.esManoDeObra===true?-1:index).filter(index=>index>=0),seen=new Set();if(decisions.length!==indices.length)throw fail();
 for(const decision of decisions){if(!Number.isSafeInteger(decision.index)||!indices.includes(decision.index)||seen.has(decision.index)||Object.keys(decision).some(k=>!['index','include','existing','providerKey','unitCost'].includes(k))||typeof decision.include!=='boolean'||!number(decision.existing)||!number(decision.unitCost))throw fail();seen.add(decision.index);const row=next.items[decision.index],needed=Number(row.cantidadNecesaria);if(!number(needed)||decision.existing>needed)throw fail();const provider=decision.providerKey?providers[decision.providerKey]:null;if(decision.providerKey&&(!key(decision.providerKey)||!provider||provider.activo===false||typeof provider.nombre!=='string'||!provider.nombre.trim()))throw fail();Object.assign(row,{incluir:decision.include,usarExistente:decision.existing,cantidadComprar:decision.include?needed-decision.existing:0,proveedorKey:decision.providerKey||'',proveedor:provider?.nombre||'',proveedorUrl:providerUrlForChoice(row,decision.providerKey),costoUnitario:decision.unitCost});}
 next.actualizadoEn=stamp;next.actualizadoPor=actor;return next;
}
module.exports=Object.freeze({plan,providerUrlForChoice});
