(function(root){
 'use strict';
 // Compute locally against a frozen-in-time copy. Writers must still check current originals.
 async function plan(kind,input,{signal}={}){
  signal?.throwIfAborted();
  const data=structuredClone(input);
  const rows=[data.before,data.claim,data.ot,data.sale,data.list];
  if(kind==='cancelPreparation'){
   const children=Object.values(data.children??{});
   if(children.length>20)throw Error('Demasiadas fuentes en la preparación.');
   rows.push(...children);
  }
  const images=await root.SVStockImages.prepare(rows.filter(row=>row!=null));
  signal?.throwIfAborted();
  if(kind==='cancelPreparation')return root.SVPurchasePreparationCancelClean.create(images).plan(data);
  if(kind==='repairClaim')return root.SVClaimLinkRepair.create(images).plan(data);
  if(!['createClaim','addNote','transition'].includes(kind))throw Error('Operación local desconocida.');
  const close=root.SVOTCloseDomainModel.create(root.SVOTMaterialRows,root.SVCommercialMoney);
  const model=root.SVClaimBusinessModel.create(root.SVClaimDeletePolicy,root.SVRecordListModel,images,close);
  const result=model[kind](data);
  result.patch['sisventas/listados_resumen/reclamos/'+result.claimKey]=result.summary;
  return result;
 }
 root.SVStockLocalBusiness=Object.freeze({plan});
})(globalThis);
