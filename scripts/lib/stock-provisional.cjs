'use strict';
// Pure preflight only. Does not authorize or perform a database write.
const {quantitySum}=require('../../js/core/commercial-money.v1');
const quantity=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
function provisional({general,reservado=0,enCompra=0,assignments=[],receipts=[],regularized=false}){
 if(![general,reservado,enCompra,...assignments,...receipts].every(quantity))throw Error('Cantidad inválida');
 const held=quantitySum(receipts),assigned=quantitySum(assignments);
 if(held>reservado)throw Error('La custodia excede la reserva');
 const available=quantitySum([general,reservado,-held]);
 if(!quantity(available))throw Error('Saldo provisional inválido');
 return {available,held,assigned,enCompra,assignedMismatch:assigned!==reservado,regularized,needsPhysicalCount:true};
}
module.exports={provisional};
