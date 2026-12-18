'use strict';
// Sólo datos ficticios. El capturador nunca abre sockets ni devuelve permisos al cliente.
const a=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {createLaborRtdbStore}=require('../../cotizador/labor-rtdb-store');
const {createCoordinatedBackend}=require('./coordinated-backend.cjs');
const {lab,path,get,Lists}=require('./qa-ot-screen.cjs');
const {digest,child,parts,put}=require('../../cotizador/labor-guard');
const Graph=require('../../cotizador/sale-delete-target-index');
const F=require('../../cotizador/sale-financial-dependencies-model');
const Service=require('../../cotizador/ot-coordinated-delivery-local-v4');
const Adapter=require('../../js/core/stock-clean-ot-adapter.v1');
const Client=require('../../js/core/v4/ot-joint-session');
const {isService}=require('../../js/core/ot-firebase-read.v1');
const marker={schema:1,verified:true,canonicalOT:true,inventory:true,rulesDigest:'f'.repeat(64)};
async function seed(general=2){
 const {db}=await lab(general);
 const data=db.sisventas;
 data.ventas.v.clienteFbKey='c';
 data.ordenes_trabajo.ot.clienteFbKey='c';
 data.listados_resumen.ordenes_trabajo.ot=Lists.summary('ordenes_trabajo',data.ordenes_trabajo.ot);
 const b=await createCoordinatedBackend(data);
 let state=b.state;
 for(const [domain,index] of [['ordenes_trabajo','listados_resumen'],['inventario_operativo','compras_resumen']]){
  const rows=b.get('sisventas/'+domain)||{};
  state=put(state,['sisventas',index,domain,'_svCoverage'],{schema:1,ready:true,baselineCount:Object.keys(rows).length,sourceHash:digest(rows)});
 }
 const config={schema:1,ready:true,generation:'demo-ot'};
 state.sv_operational_read_config=config;
 state.sv_record_list_config=config;
 Object.assign(state.sv_labor_config,{otLifecycleVersion:1,otDeliveryVersion:1});
 state.sv_chat_directorio={u:{nombre:'QA'}};
 state.sv_permisos=require('../../js/core/permission-index').build({admin:{bloqueados:[],permitidos:[]}});
 const financial=await F.prepare({ventas:b.get('sisventas/ventas'),gastos:{},ctaemp:{},comisiones_generacion:{},sv_commission_generation:{}},{generation:'demo-fin'});
 const graph=await Graph.prepare(Object.fromEntries(Graph.roots.map(p=>[p,b.get(p)])),{generation:'demo-graph'});
 for(const patch of [financial.patch,graph.patch])for(const [p,v] of Object.entries(patch))state=put(state,parts(p),v);
 return F.normalizeRtdb(state);
}
async function intent(before,kind,operationId=randomUUID(),{uid='u',capturePatch}={}){
 a.ok(['delivery','undoDelivery'].includes(kind));
 const original=get(before,path),previous=original.stockTransition?.operationId;
 if(kind==='undoDelivery')a.ok(previous&&original.remitosEntrega?.[previous]);
 const role=before.sv_chat_roles[uid].rol;
 const actor={uid,role,name:before.sv_chat_directorio[uid].nombre,permissionRevision:before.sv_permisos[role].indiceRevision,
  accessVersion:before.sv_access_resets?.[uid]?.version??null};
 const pending=new Map();
 const pendingStorage={getItem:k=>pending.get(k)??null,setItem:(k,v)=>pending.set(k,v),removeItem:k=>pending.delete(k)};
 let request;
 const adapter=Adapter.create({pendingStorage,databaseId:'demo',capture:()=>actor,current:value=>value===actor,
  readFresh:p=>get(before,p),isService,operationId:()=>operationId,update:a.fail,
  joint:draft=>{
   capturePatch?.(structuredClone(draft.expectedPatch));
   return Client.create(body=>{request=body;throw Error('Sólo preparar');})(draft);
  }});
 const handle=await adapter.prepare({otKey:'ot',kind:'delivery',expectedRevision:original.stockFlowRevision});
 await a.rejects(adapter.save(handle,kind==='delivery'?[{rowKey:'0',productKey:'p',quantity:3}]:[{undoDelivery:previous}]),
  {code:'SV_STOCK_WRITE_UNCONFIRMED'});
 a.ok(request);
 return request;
}
async function prepare({kind,before,general=2,leafWire=false}={}){
 if(!before){a.equal(kind,'delivery');before=await seed(general);}
 const body=await intent(before,kind);
 const events=[],identity={uid:'u',claims:{uid:'u'}},archive=new Map();
 let after=structuredClone(before);
 const store=createLaborRtdbStore({databaseURL:'http://127.0.0.1/?ns=demo-local',accessToken:async()=>'fictional',
  verifyOTDeliveryFence:async()=>marker,fetchImpl:async(url,init)=>{
   a.equal(url.hostname,'127.0.0.1');
   if(init.method==='GET'){
    const path=decodeURIComponent(url.pathname.slice(1,-5));
    a.ok(path);
    return Response.json(child(after,parts(path)));
   }
   a.ok(['PUT','PATCH','DELETE'].includes(init.method));
   const data=init.body?JSON.parse(init.body):null;
   const identity=JSON.parse(url.searchParams.get('auth_variable_override'));
   events.push({method:init.method,body:data,identity});
   if(init.method==='PATCH')for(const [p,v] of Object.entries(data))after=put(after,parts(p),v);
   return new Response(null,{status:200});
  }});
 // El respaldo se conserva fuera del árbol. Esta captura sólo prepara los eventos,
 // no demuestra persistencia atómica ni admisión de reglas.
 const port={...store,kind:'v4-fictional',readBackup:id=>archive.get(id),async commitWithBackup(patch,lease,writer,backup,current){
  current();
  a.equal(patch['sv_labor_receipts/'+lease.opId].result.backupHash,digest(backup));
  await store.commit(patch,lease,writer);
  archive.set(lease.opId,structuredClone(backup));
 }};
 const service=Service.create({mode:'v4-fictional',store:port,session:()=>identity,isService,leafWire});
 await service.execute(body);
 await store.abort(events[0].body);
 a.deepEqual(events.map(e=>e.method),['PUT','PATCH','DELETE']);
 return {before,after:F.normalizeRtdb(after),events};
}
module.exports=Object.assign(prepare,{prepare,seed,intent});
