'use strict';
// Laboratorio exclusivo. El anfitrión aporta la verificación de su corte y el cargador ficticio.
const a=require('node:assert/strict');
const {fixture}=require('./ot-lifecycle-fixture.cjs');
const {digest,createLaborGuard}=require('../../cotizador/labor-guard');
const {createLaborRtdbStore}=require('../../cotizador/labor-rtdb-store');
const {createOTLifecycle}=require('../../cotizador/ot-lifecycle');
const List=require('../../cotizador/record-list-model');
const url='http://127.0.0.1:9064/?ns=demo-ot-lifecycle';
const path='sisventas/ordenes_trabajo/ot',stock='sisventas/inventario_operativo/product';
function seed(){
 const f=fixture('admin'),data={};
 for(const k of ['sv_operational_read_config','sv_labor_config','sv_record_list_config','sv_chat_roles','sv_chat_directorio','sv_permisos','sisventas'])data[k]=f.get(k);
 data.sv_labor_config.otDeliveryVersion=1;
 data.sv_operational_read_config.generation='ot-stock-fixture';
 const ot=data.sisventas.ordenes_trabajo.ot;
 Object.assign(ot,{tecnico:'Técnico ficticio',custodiaIniciada:false,custodiaRendida:false,
  notas:'n'.repeat(2000),fotos:['f'.repeat(5000)],materiales:[{cod:'P-FICTICIO',desc:'Producto',productoKey:'product',
   vendida:3,entregada:0,instalada:0,devuelta:0,devueltaPendiente:0,enTecnico:0,danada:0,faltante:0,custodiaActiva:false,custodiaClasificada:false}]});
 data.sisventas.inventario_operativo.product={general:2,reservado:5,consumido:0,enCompra:7,_svReadRevision:1,asignaciones:{foreign:{reservado:5,consumido:0}}};
 data.sisventas.listados_resumen.ordenes_trabajo.ot=List.summary('ordenes_trabajo',ot);
 return data;
}
async function exercise({databaseURL,loadFixture,accessToken,verifyOTDeliveryFence,fetchImpl=fetch,revocation=false,compact=true}){
 a.equal(databaseURL,url);
 const original=seed();
 await loadFixture(structuredClone(original));
 const identity={uid:'person',claims:{uid:'person'}},writes=[];
 let lose=false;
 const service=()=>{
  const store=createLaborRtdbStore({databaseURL,accessToken,otStockWireLab:compact,verifyOTDeliveryFence,fetchImpl:async(u,options)=>{
   a.equal(u.origin,'http://127.0.0.1:9064');a.equal(u.searchParams.get('ns'),'demo-ot-lifecycle');
   const update=options.method==='PATCH';
   if(update){
    const patch=JSON.parse(options.body);
    a.equal(Object.hasOwn(patch,path),!compact);
    if(compact){
     a.ok(Object.hasOwn(patch,path+'/materiales'));
     a.ok(!Object.hasOwn(patch,path+'/fotos')&&!Object.hasOwn(patch,path+'/notas'));
    }
    writes.push(Buffer.byteLength(options.body));
    if(revocation)await revocation();
   }
   const response=await fetchImpl(u,{...options,redirect:'error'});
   if(update&&revocation)a.ok([401,403].includes(response.status));
   if(update&&lose&&response.ok){
    lose=false;await response.body?.cancel();
    throw Object.assign(Error('Acuse interrumpido después del PATCH'),{code:'LAB_LOST_ACK'});
   }
   return response;
  }});
  const db={ref:p=>({get:async()=>({val:()=>store.read(p)})})};
  return {store,api:createOTLifecycle({db,store,guard:createLaborGuard({store,operationalSummaries:true}),enabled:true})};
 };
 const {api,store}=service(),read=p=>store.read(p);
 const start=await read(path),initial=await read(stock);
 const command={id:'fixture-delivery-001',kind:'delivery',otKey:'ot',expectedOTHash:digest(start),changes:{entregas:[{index:0,cantidad:3}]},action:'Entrega ficticia'};
 if(revocation){
  await a.rejects(api.execute(identity,command));
  a.equal(writes.length,1);
  a.deepEqual(await read(path),start);a.deepEqual(await read(stock),initial);
  a.equal(await read('sv_labor_receipts/'+command.id),null);
  return writes;
 }
 await api.execute(identity,command);
 const delivered=await read(path),inventory=await read(stock);
 a.equal(delivered.deshacerEntrega.adjustment,1);
 a.equal(inventory.general,0);
 a.deepEqual(inventory.asignaciones.foreign,initial.asignaciones.foreign);
 const undo={...command,id:'fixture-undo-0001',expectedOTHash:digest(delivered),changes:{undoDelivery:command.id}};
 await a.rejects(api.execute(identity,{...undo,id:'fixture-stale-001',expectedOTHash:digest(start)}));
 a.deepEqual(await read(stock),inventory);a.equal(writes.length,1);
 lose=true;
 await a.rejects(api.execute(identity,undo),{code:'LAB_LOST_ACK'});
 const recovered=await service().api.execute(identity,undo);
 a.equal(recovered.committed,true);a.equal(writes.length,2);
 const after=await read(stock),ot=await read(path);
 a.equal(after.general,initial.general);a.equal(after.reservado,initial.reservado);
 a.deepEqual(after.asignaciones.foreign,initial.asignaciones.foreign);
 a.equal(ot.deshacerEntrega,undefined);a.equal(ot.materiales[0].entregada,0);
 a.deepEqual(ot.fotos,start.fotos);a.equal(ot.notas,start.notas);
 a.ok(await read('sv_labor_receipts/'+undo.id));
 return writes;
}
module.exports={exercise,url,seed};
