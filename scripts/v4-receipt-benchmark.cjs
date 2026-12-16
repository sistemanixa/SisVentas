'use strict';
const {performance}=require('node:perf_hooks');
const {createHash}=require('node:crypto');
const Request=require('../cotizador/purchase-commercial-request');

async function sample({indexes=[1,97],repeat=false,delay=0,failAt=-1,onRead=()=>{},omit=-1}={}) {
 const items=Array.from({length:100},(_,i)=>({
  productoKey:'P'+(repeat&&i===97?1:i),codigo:'P'+i,cantidadOrdenada:2,cantidadRecibida:0,costoUnitario:10
 }));
 if(omit>=0)delete items[omit];
 const order={estado:'borrador',items},paths=[];
 const lines=indexes.map(index=>({index,expectedItem:items[index],quantity:1,unitCost:12,provider:'Demo',providerKey:'demo'}));
 let active=0,peak=0,bytes=0;
 const read=async path=>{
  onRead(path);paths.push(path);peak=Math.max(peak,++active);
  try {
   if(delay)await new Promise(resolve=>setTimeout(resolve,delay));
   else await Promise.resolve();
   if(path==='sisventas/inventario_operativo/P'+failAt)throw Error('lectura fallida');
   const value=path==='sisventas/ordenes/o'?order:{general:10,enCompra:4,stockFlowRevision:3};
   bytes+=Buffer.byteLength(JSON.stringify(value));return structuredClone(value);
  } finally {active--;}
 };
 const start=performance.now();
 const result=await Request.plan({actor:'demo',stamp:1234,request:{kind:'receipt',operationId:'operation_100',orderKey:'o',lines},read,maxTargets:4096});
 const ms=performance.now()-start;
 const hash=createHash('sha256').update(JSON.stringify([result.records,result.targets])).digest('hex');
 return {ms,paths,peak,bytes,hash,result};
}
async function run(){
 for(const repeat of [false,true]){
  const times=[];let last;
  for(let i=0;i<30;i++){last=await sample({repeat,delay:2});times.push(last.ms);}
  times.sort((a,b)=>a-b);
  const {paths,peak,bytes,hash,result}=last;
  console.log(JSON.stringify({repeat,n:times.length,msPorLecturaSimulada:2,p50:times[14],p95:times[28],reads:paths.length,peak,bytes,hash,destinations:result.targets.length}));
 }
}
module.exports={sample};
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1;});
