(function(root,factory){'use strict';const api=factory(typeof module==='object'&&module.exports?require('./commercial-money.v1'):root.SVCommercialMoney);if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.SVInventoryCountModel=api;})(typeof window==='object'?window:null,function(Money){
'use strict';
function parseQuantity(value,entry){
 if(value==null||typeof value==='string'&&!value.trim())throw Error('Ingresá la cantidad contada.');
 const invalid=()=>Error('Cantidad inválida: usá hasta dos decimales, sin valores negativos.');
 if(typeof value!=='number'&&typeof value!=='string')throw invalid();
 const raw=String(value).trim().replace(/^\.(?=\d)/,'0.').replace(/(\d)\.$/,'$1');
 let exact;
 try{exact=Money.decimal(raw);}catch{throw invalid();}
 if(exact.n<0n||exact.n>1000000000n*exact.d||(entry&&exact.n*100n%exact.d!==0n))throw invalid();
 const n=Number(raw),stored=Money.decimal(n);
 if(exact.n*stored.d!==stored.n*exact.d)throw invalid();
 return n;
}
const quantity=value=>parseQuantity(value,true);
const stored=value=>parseQuantity(value,false);
function plan(current,command){
 if(!command||!/^[-a-zA-Z0-9_]{1,100}$/.test(command.id||'')||!String(command.uid||'').trim())throw Error('No se identificó el ajuste.');
 const target=quantity(command.count),reason=String(command.reason||'').trim();if(reason.length<5||reason.length>500)throw Error('Indicá un motivo de entre 5 y 500 caracteres.');
 if(command.unitCount&& !Number.isInteger(target))throw Error('Este producto se cuenta en unidades enteras.');
 const clean=Object.hasOwn(command,'expectedRevision');
 if(clean&&Object.hasOwn(command,'expectedReserved')||!clean&&current?.stockFlowRevision!=null)throw Error('El formato de stock cambió. Volvé a abrir el recuento.');
 const original=current||{},ledger=original.ajustesConteo||{},found=ledger[command.id];
 if(clean){
  const prior=command.expectedRevision;
  if((prior!==null&&(!Number.isSafeInteger(prior)||prior<0||prior>=Number.MAX_SAFE_INTEGER))||
     !Number.isSafeInteger(command.ts)||command.ts<=0||
     ['reservado','consumido','asignaciones','rendicionesOT','confirmacionesOT','regularizacionesOT','cancelacionesOT','correccionesOT'].some(k=>Object.hasOwn(original,k)))
   throw Error('El stock cambió durante el conteo. Actualizá y revisá la cantidad antes de guardar.');
  if(found){
   const before=stored(command.expectedGeneral);
   if(!Number.isSafeInteger(original.stockFlowRevision)||original.stockFlowRevision<=(prior??0)||
      found.tipo!=='conteo_oficina'||Object.hasOwn(found,'reservadoAlContar')||found.fecha!==command.ts||
      found.cantidadAnterior!==before||found.diferencia!==Money.quantitySum([target,-before])||
      (prior===null&&before!==0)||(original.stockFlowRevision===(prior??0)+1&&original.general!==target))
    throw Error('El comprobante no coincide con el recuento original.');
  }
 }
 if(found){if(found.usuarioUid!==command.uid||found.cantidadContada!==target||found.motivo!==reason)throw Error('La referencia del ajuste ya tiene otros datos.');return JSON.parse(JSON.stringify(original));}
 if(clean){
  const initial=command.expectedRevision===null;
  if(initial?current!=null:original.stockFlowRevision!==command.expectedRevision||
    typeof original.general!=='number'||!Number.isFinite(original.general)||original.general!==stored(original.general))
    throw Error('El stock cambió durante el conteo. Actualizá y revisá la cantidad antes de guardar.');
 }
 const before=stored(original.general??0),reserved=stored(original.reservado??0);
 if(before!==stored(command.expectedGeneral)||(!clean&&reserved!==stored(command.expectedReserved)))throw Error('El stock cambió durante el conteo. Actualizá y revisá la cantidad antes de guardar.');
 if(before===target)throw Error('No hay diferencia para ajustar.');
 const next=JSON.parse(JSON.stringify(original));next.general=target;
 if(clean)next.stockFlowRevision=(command.expectedRevision??0)+1;
 next.codigo=String(command.code||'');next.descripcion=String(command.description||'');next.actualizadoEn=command.ts;
 next.ajustesConteo=next.ajustesConteo||{};next.ajustesConteo[command.id]={tipo:'conteo_oficina',cantidadAnterior:before,cantidadContada:target,diferencia:Money.quantitySum([target,-before]),...(clean?{}:{reservadoAlContar:reserved}),motivo:reason,usuarioUid:command.uid,usuario:String(command.user||''),fecha:command.ts};
 return next;
}
function step(value,delta){return quantity(Money.quantitySum([quantity(value),delta]));}
return Object.freeze({quantity,plan,step});
});
