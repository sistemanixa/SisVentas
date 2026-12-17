'use strict';
// Node-only lab. No SDK, credentials, external destination or application route.
const http=require('node:http');
const {randomUUID}=require('node:crypto');
const {once}=require('node:events');
const {isDeepStrictEqual:same}=require('node:util');
const {get,set}=require('./purchase-order-receipt-persistence.fixture.cjs');
const Graph=require('../../cotizador/sale-delete-target-index');
const List=require('../../cotizador/record-list-model');
const Summary=require('../../cotizador/operational-read-model');
const Transport=require('../../cotizador/ot-joint-transport-v4');
const Minimal=require('../../cotizador/ot-delivery-minimal-v4');
const Adapter=require('../../js/core/stock-clean-ot-adapter.v1');
const Client=require('../../js/core/v4/ot-joint-session');
const {closed}=require('../../cotizador/ot-lifecycle-model');
const path='sisventas/ordenes_trabajo/ot',sku='sisventas/inventario_operativo/product';
const databaseURL='https://demo.invalid',cutId='cut';
const size=v=>Buffer.byteLength(JSON.stringify(v));
const fail=()=>{throw Error('missing evidence');};
async function seed(){
 const state={};
 const original={id:'OT-1',estado:'en_curso',stockFlowRevision:2,_svListRevision:5,_svListOperation:'old',
  materiales:{0:{productoKey:'product',vendida:3,entregada:0,instalada:0,cod:'P',desc:'Producto',notas:'no copiar'}},
  firma:'intacta',ventaFbKey:'sale',eliminado:false,adjuntos:[{archivoData:'adjunto-ficticio'}],
  notasTecnico:[{foto:'data:image/jpeg;base64,'}]};
 original.notasTecnico[0].foto+='A'.repeat(1389483-size(original.notasTecnico));
 original.materiales[0].detalle='';
 original.materiales[0].detalle='m'.repeat(896-size(original.materiales));
 original.observaciones='';
 original.observaciones='n'.repeat(1403315-size(original));
 const stock={general:11,stockFlowRevision:2,_svReadRevision:5,_svReadOperation:'oc1',enCompra:1};
 set(state,path,original);set(state,sku,stock);
 set(state,'sisventas/listados_resumen/ordenes_trabajo/ot',List.summary('ordenes_trabajo',original));
 set(state,'sisventas/compras_resumen/inventario_operativo/product',Summary.summary('inventario_operativo',stock));
 set(state,'sisventas/productos/product',{service:false,unidad:'Unidad'});
 set(state,'sisventas/ventas/sale',{total:42});
 set(state,'sv_chat_roles/actor',{rol:'admin',activo:true});
 set(state,'sv_permisos/admin',{indiceVersion:2,indiceRevision:1,indiceModulos:{ordentrabajo:true},acciones:{ot:{entregarMateriales:true,rendirMateriales:true}}});
 set(state,'sv_chat_directorio/actor',{nombre:'Admin'});
 set(state,'sisventas/config/stockFlow',{schema:1,ready:true,cutId});
 const graph=await Graph.prepare(Object.fromEntries(Graph.roots.map(p=>[p,get(state,p)])),{generation:'joint-test'});
 for(const [p,v] of Object.entries(graph.patch))set(state,p,v);
 return state;
}
async function start(t,compact){
 const lab={state:await seed(),clock:1800000000000,epoch:1,posts:0,commits:0,attempts:0,events:[],pending:new Map()};
 const now=()=>lab.clock,auth='Bearer '+randomUUID(),internal='Bearer '+randomUUID();
 const isService=(_,p)=>p.service,actor={uid:'actor',name:'Admin',role:'admin',permissionRevision:1,accessVersion:null};
 const server=http.createServer(async(req,res)=>{
  const reply=(status,value)=>{
   const body=JSON.stringify(value);
   res.writeHead(status,{'Content-Type':'application/json','Content-Length':Buffer.byteLength(body),'Cache-Control':'no-store'});
   res.end(body);
  };
  try{
   const token=req.headers.authorization;
   if(req.method==='GET'&&req.url.startsWith('/point/')){
    const p=decodeURIComponent(req.url.slice(7));
    if(!p.includes('/')||p.split('/').some(k=>!/^[-a-zA-Z0-9_]+$/.test(k)||['constructor','__proto__','prototype'].includes(k)))return reply(400,null);
    if(token!==internal&&(token!==auth||!clientPaths.has(p)))return reply(403,null);
    if(lab.deny===p)return reply(403,null);
    return reply(200,get(lab.state,p));
   }
   if(token!==auth||req.method!=='POST')return reply(403,null);
   const parts=[];for await(const part of req)parts.push(part);
   const body=JSON.parse(Buffer.concat(parts));
   if(body.databaseURL!==databaseURL||body.cutId!==cutId)return reply(409,null);
   if(req.url==='/v4/ot/materials'&&!compact){
    const r=await standard(req,req.url,body);return reply(r.status,r.body);
   }
   if(!compact)return reply(404,null);
   if(req.url==='/prepare'){
    if(slot||expires!==undefined||body.otKey!=='ot')return reply(409,null);
    const prepared=await minimal.prepare(body);
    slot={id:randomUUID(),expires:now()+5000,confirm:prepared.confirm};
    return reply(200,{id:slot.id,projection:prepared.projection});
   }
   if(req.url!=='/confirm'||!slot||slot.id!==body.id||now()>=slot.expires||
      Object.keys(body).sort().join(',')!=='cutId,databaseURL,id,intent'||
      Object.keys(body.intent??{}).sort().join(',')!=='at,cutId,expectedRevision,hash,kind,lines,operationId,otKey')return reply(409,null);
   const {confirm}=slot;expires=slot.expires;slot=null;
   const r=await confirm(body.intent);
   return reply(200,{action:'ot-materials',operationId:r.operationId,status:'committed'});
  }catch(e){return reply(e.code==='SV_OT_JOINT_UNKNOWN'||lab.commits?503:409,null);}
 });
 const clientPaths=new Set([path,path+'/stockTransition',sku,sku+'/stockTransition',
  'sisventas/config/stockFlow','sisventas/productos/product','sisventas/compras_resumen/inventario_operativo/product']);
 let slot,id,phase='prepare';
 server.listen(0,'127.0.0.1');
 await once(server,'listening');
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 const port=server.address().port;
 // One HTTP/1.1 exchange per socket. Count both directions including headers.
 function request(leg,url,body){
  return new Promise((resolve,reject)=>{
   const payload=body===undefined?'':JSON.stringify(body);
   const req=http.request({host:'127.0.0.1',port,agent:false,path:url,method:payload?'POST':'GET',
    headers:{authorization:leg==='provider'?internal:auth,'Content-Length':Buffer.byteLength(payload),'Content-Type':'application/json'}},res=>{
     const socket=res.socket,parts=[];
     res.on('error',reject).on('data',v=>parts.push(v)).on('end',()=>{
      const buf=Buffer.concat(parts);
      lab.events.push({leg,phase,url,status:res.statusCode,request:socket.bytesWritten,response:socket.bytesRead,
       sent:Buffer.byteLength(payload),received:buf.length});
      try{resolve({status:res.statusCode,body:JSON.parse(buf)});}catch(e){reject(e);}
     });
    });
   req.on('error',reject);req.setTimeout(5000,()=>req.destroy(Error('timeout')));req.end(payload);
  });
 }
 const read=leg=>async p=>{
  const r=await request(leg,'/point/'+encodeURIComponent(p));
  if(r.status!==200)fail();
  return r.body;
 };
 const readFresh=read('provider'),userRead=read('client');
 const readAsUser=async(p,user)=>{
  if(user.uid!=='actor'||p!==path||lab.revoked)fail();
  return readFresh(p);
 };
 const conflict=()=>{throw Object.assign(Error('OLD'),{code:'SV_OT_JOINT_CONFLICT'});};
 const atomicCommit=async plan=>{
  lab.attempts++;
  lab.beforeApply?.();
  if(compact&&(!Number.isSafeInteger(expires)||now()>=expires||lab.epoch!==1||lab.revoked))conflict();
  for(const [p,v] of Object.entries(plan.preconditions))if(!same(get(lab.state,p),v))conflict();
  const next=structuredClone(lab.state);
  for(const [p,v] of Object.entries(plan.patch))set(next,p,v);
  lab.plan=plan;lab.state=next;lab.commits++;
  if(lab.lost)throw Error('lost ack');
  return {committed:true,operationId:plan.operationId};
 };
 let expires;
 const common={Adapter,now,readFresh,readAsUser,isService,atomicCommit};
 const standard=Transport.create({...common,databaseURL,businessAuth:{verifyIdToken:async token=>{
  if('Bearer '+token!==auth||lab.revoked)fail();
  return {uid:'actor'};
 }}});
 const minimal=Minimal.create({...common,enabled:compact,databaseId:'demo',
  authenticatedActor:async()=>{if(lab.revoked)fail();return {...actor,databaseId:'demo',epoch:lab.epoch};},
  authorize:async({original,readFresh:raw})=>{
   if(original.ventaFbKey!=='sale'||!await raw('sisventas/ventas/sale')||
      (await raw('sv_chat_directorio/actor'))?.nombre!==actor.name)fail();
   return {allowed:true,closed:closed(original)};
  }});
 const joint=Client.create(async intent=>{
  lab.posts++;
  const body={databaseURL,cutId,intent};
  if(compact)body.id=id;
  lab.alter?.(body);
  lab.last=structuredClone(body);
  const result=await request('client',compact?'/confirm':'/v4/ot/materials',body);
  if(result.status===409||result.status===403)throw Object.assign(Error('denied'),{code:'VALIDATION_FAILED'});
  if(result.body?.status!=='committed'||result.status!==200)fail();
  return {committed:true,operationId:result.body.operationId};
 });
 const sessionStorage={getItem:k=>lab.pending.get(k)??null,setItem:(k,v)=>lab.pending.set(k,v),removeItem:k=>lab.pending.delete(k)};
 const open=()=>Adapter.create({joint,now,pendingStorage:sessionStorage,databaseId:'demo',operationId:()=> 'op',
  update:fail,capture:()=>actor,current:v=>v===actor,isService,readFresh:async p=>{
   if(!compact||p!==path)return userRead(p);
   const r=await request('client','/prepare',{databaseURL,cutId,otKey:'ot',expectedRevision:2,expectedListRevision:5});
   if(r.status!==200||!r.body?.id||!r.body?.projection)fail();
   id=r.body.id;
   lab.projection=r.body.projection;
   return lab.projection;
  }});
 const api=open();
 lab.prepare=async()=>{lab.handle=await api.prepare({kind:'delivery',otKey:'ot',expectedRevision:2});};
 lab.save=()=>{phase='save';return api.save(lab.handle,[{rowKey:'0',productKey:'product',quantity:1}]);};
 lab.replay=()=>request('client','/confirm',lab.last);
 lab.resolve=()=>{phase='resolve';return open().resolveReceipt('ot');};
 return lab;
}
module.exports={start,path,sku};
