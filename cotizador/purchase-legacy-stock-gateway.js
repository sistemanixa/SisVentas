'use strict';
const {isDeepStrictEqual:same}=require('node:util');
const protocol='sv_purchase_protocol/config/approvalSchema';
const inventory=['sisventas/inventario_operativo','sisventas/compras_resumen/inventario_operativo'];
const orders=['sisventas/ordenes','sisventas/compras_resumen/ordenes'];
const reject=()=>Object.assign(Error('Actualizá SisVentas para modificar el stock en compra.'),{statusCode:409,code:'SV_PURCHASE_LEGACY_STOCK'});
const rejectOrder=()=>Object.assign(Error('Actualizá SisVentas para guardar una orden de compra.'),{statusCode:409,code:'SV_PURCHASE_LEGACY_ORDER'});
const intersects=(path,root)=>path===root||path.startsWith(root+'/')||root.startsWith(path+'/');
const conflict=()=>Object.assign(Error('Cambió el stock en compra. Volvé a revisar el guardado.'),{statusCode:409,code:'SV_CAS_CONFLICT'});

// The generic user gateway has no approved purchase envelope. Keep OT and
// office stock compatible when they only normalize an absent quantity to zero.
async function protect(scope,patch){
 const targets=new Map();
 let ambiguous=false,legacyOrder=false;
 for(const [path,value] of Object.entries(patch)){
  if(orders.some(root=>intersects(path,root)))legacyOrder=true;
  for(const root of inventory){
   if(path===root||root.startsWith(path+'/')){ambiguous=true;continue;}
   if(!path.startsWith(root+'/'))continue;
   const [id,field,...rest]=path.slice(root.length+1).split('/');
   if(field&&field!=='enCompra')continue;
   if(!id||rest.length||!field&&value!==null&&(typeof value!=='object'||Array.isArray(value))){
    ambiguous=true;
    continue;
   }
   const target=root+'/'+id+'/enCompra';
   if(targets.has(target)){ambiguous=true;continue;}
   targets.set(target,field?value:value?.enCompra??null);
  }
 }
 if(!legacyOrder&&!ambiguous&&!targets.size)return;
 const schema=await scope.get(protocol);
 const originals=new Map();
 if(schema===2){
  if(ambiguous)throw reject();
  if(legacyOrder)throw rejectOrder();
  for(const [path,next]of targets){
   const before=await scope.get(path);
   if(!same(before??0,next??0))throw reject();
   originals.set(path,before);
  }
 }
 scope.beforeCommit(async({readFresh})=>{
  if(!same(await readFresh(protocol),schema))throw conflict();
  for(const [path,before]of originals)if(!same(await readFresh(path),before))throw conflict();
 });
}
module.exports={protect};
