'use strict';
// Una preparación comercial y un solo seed. El anfitrión conserva la revisión,
// la exclusión y los comprobantes. No se recompone el árbol entre acciones.
const a=require('node:assert/strict');
const {generateKeyPairSync}=require('node:crypto');
const {purchase,account,check}=require('./f8-linked-purchase.cjs');
const {get,Lists,Op}=require('./qa-ot-screen.cjs');
const {demo}=require('./ot-history-exact.cjs');
const Adapter=require('../../js/core/stock-clean-ot-adapter.v1');
const Joint=require('../../js/core/v4/ot-joint-session');
const {isService}=require('../../js/core/ot-firebase-read.v1');
const F=require('../../cotizador/sale-financial-dependencies-model');
const Graph=require('../../cotizador/sale-delete-target-index');
const purposes=['receipt','delivery','undoDelivery','annul','clientAddress','clientDelete'];
const ids=['receipt01','delivery-f8-01','undo-f8-01','annul01'];
const otPath='sisventas/ordenes_trabajo/ot',sku='sisventas/inventario_operativo/p0';
const cutId='fixture-cut';
async function seed(t){
 const {before:initial,request}=await purchase(t,2,242,{shared:true});
 return {initial,request};
}
function verify(data,initial,orderKey,i){
 const s=data.sisventas,ot=get(data,otPath),stock=get(data,sku),sale=s.ventas.s;
 account(data,242);
 a.deepEqual(s.pagos,initial.sisventas.pagos);
 a.deepEqual(s.config.stockFlow,{schema:1,ready:true,cutId});
 for(const k of ['sv_chat_roles','sv_access_resets','sv_permisos'])a.deepEqual(data[k],initial[k]);
 a.equal(data.sv_labor_guard,undefined);
 a.equal(sale.items[0].punit,100);
 a.equal(sale.items[0].qty,2);
 a.equal(ot.materiales[0].entregada,i===1?2:0);
 a.equal(ot.materiales[0].instalada,0);
 a.equal(stock.stockFlowRevision,i+1);
 a.deepEqual([stock.general,stock.enCompra,sale.costoTotal],[[2,0,44],[0,0,44],[2,0,44],[0,0,40]][i]);
 const receipts=Object.keys(ot.remitosEntrega||{});
 a.deepEqual(receipts,i===1?[ids[1]]:[]);
 if(i<3)check(data,orderKey,2,stock.general,242);
 else{
  a.equal(data.sv_purchase_receipt_origins.v1.receipt01.reversedBy,ids[3]);
  a.equal(sale._svReadOperation,ids[3]);
  a.deepEqual(F.normalizeRtdb(s.listados_resumen.ordenes_trabajo.ot),F.normalizeRtdb(Lists.summary('ordenes_trabajo',ot)));
  a.deepEqual(s.compras_resumen.inventario_operativo.p0,Op.summary('inventario_operativo',stock));
  a.deepEqual(s.compras_resumen.ordenes[orderKey],Op.summary('ordenes',s.ordenes[orderKey]));
  for(const p of [otPath,'sisventas/ventas/s','sisventas/ordenes/'+orderKey])Graph.validateRecord(p,get(data,p),get(data,Graph.recordPath(p)));
 }
 if(i>=2){
  a.equal(ot.audit.length,1);
  a.equal(ot.audit[0].remito.id,ids[1]);
  a.equal(ot.audit[0].reintegro,2);
 }
}
async function move({lab,current,pairs,purpose,operationId,before}){
 const input=before.data,raw=get(input,otPath),uid=current().uid;
 const actor={uid,role:'admin',name:input.sv_chat_directorio[uid].nombre,
  permissionRevision:input.sv_permisos.admin.indiceRevision,accessVersion:current().svAccessVersion};
 const pending=new Map(),pendingStorage={getItem:k=>pending.get(k)??null,setItem:(k,v)=>pending.set(k,v),removeItem:k=>pending.delete(k)};
 let command,ack,sends=0;
 const port=demo({lab,current,pairs});
 function client(data){
  return Adapter.create({pendingStorage,databaseId:new URL(lab.databaseURL).searchParams.get('ns'),isService,
   capture:()=>actor,current:x=>x===actor&&current().uid===uid&&current().svAccessVersion===actor.accessVersion,
   operationId:()=>operationId,readFresh:p=>get(data,p),update:a.fail,joint:Joint.create(async intent=>{
    a.equal(++sends,1);
    command=structuredClone(intent);
    ack=await port.execute(intent);
    a.equal(ack.operationId,operationId);
    a.equal(ack.committed,true);
    throw Error('Respuesta perdida tras el guardado');
   })});
 }
 const session=client(input);
 const handle=await session.prepare({otKey:'ot',kind:'delivery',expectedRevision:raw.stockFlowRevision});
 await a.rejects(session.save(handle,purpose==='delivery'?[{rowKey:'0',productKey:'p0',quantity:2}]:[{undoDelivery:ids[1]}]),
  e=>e.code==='SV_STOCK_WRITE_UNCONFIRMED'&&e.cause?.message==='Respuesta perdida tras el guardado');
 a.equal(pending.size,1);
 const saved=await lab.read();
 const reopened=client(saved.data);
 a.deepEqual(await demo({lab,current,pairs}).resolve(command),ack);
 const result=await reopened.resolve({otKey:'ot'});
 a.equal(result.status,'committed');
 a.equal(result.operationId,operationId);
 a.equal((await reopened.resolve({otKey:'ot'})).status,'none');
 a.equal(pending.size,0);
 a.equal(sends,1);
 return saved;
}
async function run(t,{open,oc,observe,setup,final}){
 const claims=Object.freeze({uid:'u',svAccessVersion:1}),current=()=>claims;
 const keys=Object.fromEntries(purposes.map(k=>[k,generateKeyPairSync('ed25519')]));
 const publicKeys=Object.freeze(Object.fromEntries(purposes.map(k=>[k,keys[k].publicKey])));
 const lab=await open({current,publicKeys});
 const {databaseURL}=lab;
 a.match(databaseURL,/^http:\/\/127\.0\.0\.1:\d+\/\?ns=demo-[a-z0-9-]+$/);
 const {initial,request}=await seed(t),{orderKey}=request;
 const role=structuredClone(initial.sv_permisos);
 await setup?.(initial);
 a.deepEqual(initial.sv_permisos,role);
 account(initial,242);
 await lab.seed(initial);
 let prior=await lab.read();
 a.deepEqual(prior.data,F.normalizeRtdb(initial));
 const records=[],events=[];
 const pairs={delivery:keys.delivery,undoDelivery:keys.undoDelivery};
 for(const [i,operationId] of ids.entries()){
  const purpose=purposes[i];
  a.equal(lab.databaseURL,databaseURL);
  let saved;
  if(i===0||i===3){
   const output=await oc({lab,current,keys:keys[purpose],request:structuredClone(request),purpose,operationId});
   a.equal(output.reply.status,200);
   a.equal(output.packet.frame.operationId,operationId);
   saved=await lab.read();
   a.deepEqual(saved.data,output.tree);
  }else saved=await move({lab,current,pairs,purpose,operationId,before:prior});
  const {revision,data}=saved;
  a.equal(revision,prior.revision+1);
  verify(data,initial,orderKey,i);
  if(i===1||i===2)for(const k of ['ventas','ordenes','pagos'])a.deepEqual(data.sisventas[k],prior.data.sisventas[k]);
  if(i===3)a.deepEqual(get(data,otPath),get(prior.data,otPath));
  const record=await lab.recover(operationId);
  a.equal(record.receipt.actorUid,claims.uid);
  a.equal(record.receipt.result.operationId,operationId);
  if(i===1||i===2){
   a.equal(record.receipt.result.backupHash,F.digest(record.backup));
   for(const p of [otPath,sku])a.deepEqual(record.backup.originals[p],get(prior.data,p));
  }else a.deepEqual(record.backup,prior.data);
  records.push(record);
  const event={purpose,operationId,revision,data};
  await observe?.(structuredClone(event));
  events.push({purpose,operationId,revision});
  prior={revision,data};
 }
 const result=await final?.({lab,current,keys:{clientAddress:keys.clientAddress,clientDelete:keys.clientDelete},observe});
 const end=await lab.read();
 a.equal(lab.databaseURL,databaseURL);
 if(!final)a.deepEqual(end,prior);
 else{
  verify(end.data,initial,orderKey,3);
  for(const p of [otPath,sku,'sisventas/ventas/s','sisventas/ordenes/'+orderKey])a.deepEqual(get(end.data,p),get(prior.data,p));
 }
 for(const [i,id]of ids.entries())a.deepEqual(await lab.recover(id),records[i]);
 return {events,revision:end.revision,data:end.data,orderKey,result};
}
module.exports={seed,run};
