'use strict';

// Transport for the single linked scenario in the isolated RTDB proof.
const {paths}=require('../../scripts/lib/ot-linked-direct-lab-rules.cjs');
const line='materiales/0';

function connect({sdk,db,uid,permissionRevision}){
 const ref=path=>path?sdk.ref(db,path):sdk.ref(db);
 const read=async path=>(await sdk.get(ref(path))).val();
 async function plan({id,kind,qty}){
  const [ot,stock]=await Promise.all([read(paths.ot),read(paths.stock)]);
  const nextRevision=ot._svListRevision+1;
  const receipt={id,kind,qty,uid,permissionRevision,revision:nextRevision,at:sdk.serverTimestamp()};
  const patch={[paths.history+'/'+id]:receipt};
  function order(field,value){
   patch[paths.ot+'/'+field]=value;
   patch[paths.summary+'/'+field]=value;
  }
  order('_svListRevision',nextRevision);
  order('_svListOperation',id);
  if(kind==='delivery'){
   order(line+'/entregada',ot.materiales[0].entregada+qty);
   order(line+'/custodiaActiva',true);
   patch[paths.ot+'/remitosEntrega/'+id]={id,entregadoPorUid:uid,fecha:sdk.serverTimestamp(),
    items:[{cantidad:qty,index:0,productoKey:'p',ventaFbKey:'sale'}]};
  }else if(kind==='installation'){
   order(line+'/instalada',ot.materiales[0].instalada+qty);
   Object.assign(patch,Object.fromEntries(Object.entries({
    reservado:stock.reservado-qty,
    consumido:stock.consumido+qty,
    'asignaciones/sale/reservado':stock.asignaciones.sale.reservado-qty,
    'asignaciones/sale/consumido':stock.asignaciones.sale.consumido+qty,
    _svReadRevision:stock._svReadRevision+1,
    _svReadOperation:id
   }).map(([field,value])=>[paths.stock+'/'+field,value])));
  }else if(kind==='close'){
   order('estado','completada');
   order('conformidadCliente','conforme');
   order('progreso',100);
   patch[paths.sale+'/estadoInst']='instalado';
   patch[paths.saleView+'/installation']='instalado';
  }else throw Error('Operación de OT desconocida.');
  return patch;
 }
 async function execute(command){
  if(!command||typeof command.id!=='string'||!/^[A-Za-z0-9_-]{8,120}$/.test(command.id)||!Number.isSafeInteger(command.qty)||command.qty<0)
   throw Error('Operación de OT no válida.');
  const path=paths.history+'/'+command.id;
  const matches=event=>event?.id===command.id&&event.uid===uid&&event.kind===command.kind&&event.qty===command.qty;
  const prior=await read(path);
  if(prior){
   if(!matches(prior))throw Error('La operación ya tiene otro resultado.');
   return {confirmed:true,replayed:true};
  }
  const patch=await plan(command);
  try{await sdk.update(ref(),patch);}
  catch(error){
   if(!matches(await read(path)))throw error;
   return {confirmed:true,replayed:true};
  }
  return {confirmed:true,replayed:false};
 }
 return {execute,plan};
}
module.exports={connect};
