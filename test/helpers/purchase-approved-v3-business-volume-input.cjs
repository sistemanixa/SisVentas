'use strict';
// Bounded fictional input for the coordinator's complete BusinessPlanner.
// Keeps the previous Receipt-only volume acceptance separate and unchanged.
const path=require('node:path'),make=require('./purchase-approved-v3-volume-fixture.cjs');
module.exports=async function input(options){
 const f=await make(options),state=structuredClone(f.state),op=f.approval.operationId,uid=f.approval.actorUid,F=require(path.join(options.rawRoot||path.join(options.sourceRoot,'cotizador'),'sale-financial-dependencies-model'));
 state.sisventas.proveedores={provider:{nombre:'Proveedor ficticio',activo:true}};
 const order=state.sisventas.ordenes.order,request={schema:1,operationId:op,actorUid:uid,role:'admin',permissionRevision:1,kind:'receipt',input:{expectedHash:F.sourceDigest(order),orderKey:'order',lines:order.items.map((_item,index)=>({index,quantity:2,unitCost:12,providerKey:'provider'}))}};
 const reads=[],queries=[],read=async location=>{reads.push(location);return structuredClone(location.split('/').reduce((v,k)=>v?.[k],state)??null);};
 const query=async(location,field,value)=>{if(location!=='sisventas/ordenes'||field!=='listaMaterialesId'||value!=='list')throw Error('Consulta fuera de la fixture acotada de órdenes.');queries.push({location,field,value});return Object.fromEntries(Object.entries(state.sisventas.ordenes).filter(([,row])=>row.listaMaterialesId===value).map(([key,row])=>[key,structuredClone(row)]));};
 return{...f,state,request,read,query,trace:{reads,queries}};
};
