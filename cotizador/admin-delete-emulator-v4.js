'use strict';
// Almacén cerrado para ensayos. Nunca selecciona proyecto, credenciales ni reglas.
const {createHmac,randomUUID}=require('node:crypto');
const {isDeepStrictEqual:same}=require('node:util');
const Plan=require('./local-admin-delete-plan-v4');
const {check,rights}=Plan;
const {digest}=require('./labor-guard');
const Controller=require('../js/core/v4/admin-delete-controller');
const namespace='demo-v4-delete-lab';

function store({host,databaseId,secret}){
 check(typeof host==='string'&&/^127\.0\.0\.1:[1-9]\d{3,4}$/.test(host)&&!['8080','9046'].includes(host.split(':')[1])&&
  /^[a-f0-9-]{36}$/.test(databaseId)&&Number(host.split(':')[1])<=65535&&Buffer.isBuffer(secret)&&secret.length===32,'lab');
 const url=name=>'http://'+host+'/sv_v4_delete_lab/'+databaseId+'/'+name+'.json?ns='+namespace;
 const seal=(name,body)=>createHmac('sha256',secret).update(JSON.stringify([databaseId,name,body])).digest('hex');
 async function read(name){
  const res=await fetch(url(name),{redirect:'error',headers:{'X-Firebase-ETag':'true'}});
  const tag=res.headers.get('etag');
  check(res.status===200&&tag,'read');
  const value=await res.json();
  if(value===null)return {tag,data:null};
  check(typeof value.body==='string'&&value.mac===seal(name,value.body),'integrity');
  return {tag,data:JSON.parse(value.body)};
 }
 async function save(name,tag,data){
  const body=JSON.stringify(data);
  const wire=JSON.stringify({body,mac:seal(name,body)});
  check(Buffer.byteLength(wire)<900000,'size');
  const res=await fetch(url(name),{method:'PUT',redirect:'error',body:wire,
   headers:{'content-type':'application/json','if-match':tag}});
  await res.arrayBuffer();
  check([200,412].includes(res.status),'write');
  return res.status===200;
 }
 return {read,save};
}

function laboratory(options){
 const {mode,databaseId,authenticate}=options;
 check(mode===namespace&&typeof authenticate==='function','mode');
 const {read,save}=store(options);
 const reversals=['canReverseStock','canReversePurchase','canReversePayment'];
 function integral(actor){
  const profile=rights(actor);
  return profile.canDeleteSale&&profile.canDeleteOT&&reversals.every(k=>actor[k]===true);
 }
 function settlementActor(token,state,expected){
  const source=authenticate(token),actor=rights(source);
  check(state.integral===true&&integral(source)&&same(actor,state.grant)&&(!expected||same(actor,expected)),'settlement-authority');
  return actor;
 }
 // Entrada exclusiva del anfitrión. Nunca acepta comprobantes desde dispatch.
 async function refreshSettlement(token,saleKey){
  check(typeof options.readSettlement==='function','settlement-source');
  const target=Controller.input({target:{scope:'venta',saleKey},reverseSales:[]}).target;
  return transaction(async state=>{
   const actor=settlementActor(token,state);
   const context={databaseId,cutId:state.cutId,sourceHash:digest(state.raw),saleKey:target.saleKey};
   const evidence=structuredClone(await options.readSettlement(Object.freeze(context)));
   if(evidence!==null){
    require('./f8-reconciliation-trial-v4').verifySettlement(state.raw,{...context,target},evidence);
   }
   settlementActor(token,state,actor);
   // También una revocación o reemisión idéntica invalida todas las vistas previas.
   state.settlement=evidence===null?null:{revision:randomUUID(),evidence};
   return {write:true,value:state.settlement?.revision??null};
  });
 }
 async function verifyFresh(op){
  check(typeof options.readSettlement==='function','settlement-source');
  const evidence=await options.readSettlement(Object.freeze({databaseId,cutId:op.cutId,sourceHash:op.sourceHash,saleKey:op.target.saleKey}));
  check(same(evidence,op.settlement),'settlement-changed');
 }
 function currentSettlement(state,op){
  check(state.settlement?.revision===op.settlementRevision&&same(state.settlement.evidence,op.settlement),'settlement-changed');
  const ids=[op.settlement.recovery.id,op.settlement.supplier.id,op.settlement.refund.id];
  check(!ids.some(id=>state.usedEvidence?.includes(id)),'settlement-used');
  return ids;
 }
 async function prepareF8(token,saleKey){
  const input=Controller.input({target:{scope:'venta',saleKey},reverseSales:[]});
  return transaction(async state=>{
   const actor=settlementActor(token,state);
   check(state.settlement?.evidence.saleKey===saleKey,'settlement-source');
   const op={...input,id:randomUUID(),at:Date.now(),actor,databaseId,cutId:state.cutId,sourceHash:digest(state.raw),
    settlement:state.settlement.evidence,settlementRevision:state.settlement.revision};
   currentSettlement(state,op);await verifyFresh(op);
   const {proof}=await calculate(op,state.raw);
   state.reviews[op.id]={op,proof,status:'prepared'};
   settlementActor(token,state,actor);
   return {write:true,value:{...input,id:op.id,reviewHash:digest({op,proof}),counts:proof.counts,stock:proof.stock,archive:proof.archive}};
  });
 }
 async function initialize(seed,grant){
  check(seed.kind==='v4-fictional','fixture');
  const raw=structuredClone(seed.originals),views=await Plan.project(raw);
  const first=await read('state');
  check(!first.data&&await save('state',first.tag,{databaseId,grant:rights(grant),integral:integral(grant),cutId:randomUUID(),
   raw,views,reviews:{},blockedClients:[],blockedGroups:[],blockedSales:[]}),'exists');
 }
 async function transaction(fn){
  for(let n=0;n<5;n++){
   const {tag,data}=await read('state');
   check(data?.databaseId===databaseId,'database');
   const result=await fn(data);
   if(!result.write||await save('state',tag,data))return result.value;
  }
  check(false,'conflict');
 }
 function guards({blockedClients,blockedGroups,blockedSales}){
  return {blockedClients,blockedGroups,blockedSales};
 }
 async function vault(reviewHash,operation,source){
  const key='vault/'+operation.id;
  const expected={id:operation.id,databaseId,cutId:operation.cutId,reviewHash,...(operation.settlement?{settlement:operation.settlement,settlementRevision:operation.settlementRevision}:{}),raw:source?.raw,guards:source?structuredClone(guards(source)):undefined};
  const first=await read(key);
  if(!first.data&&source)await save(key,first.tag,expected);
  const {data}=await read(key);
  check(data&&digest(data.raw)===operation.sourceHash&&same(data,{...expected,raw:source?.raw||data.raw,guards:expected.guards||data.guards}),'backup');
  return data;
 }
 async function calculate(op,raw){
  if(op.settlement){
   const plan=await require('./f8-reconciliation-trial-v4').compensation({raw,databaseId,cutId:op.cutId,hash:op.sourceHash},op,op.settlement);
   const patch={...plan.patch,...plan.finish({sourceHash:op.sourceHash,raw})};
   return {patch,proof:{counts:plan.counts,stock:plan.stock,archive:plan.archive,planHash:digest(patch)}};
  }
  const data=await Plan.build({raw,actor:op.actor,operation:op,databaseId,cutId:op.cutId});
  const patch={...data.patch,...data.finish({id:op.id,databaseId,cutId:op.cutId,raw})};
  return {patch,proof:{counts:data.counts,stock:data.stock,planHash:digest(patch)}};
 }
 function fence(state,target,next){
  const raw=state.raw;
  if(target.scope==='grupo'){
   state.blockedGroups.push(target.groupKey);
   state.blockedClients.push(...raw['sisventas/clientes_unificados'][target.groupKey].legacyFbKeys);
  }
  if(target.scope==='domicilio')state.blockedClients.push(target.clientKey);
  for(const key of Object.keys(raw['sisventas/ventas'])){
   if(!same(raw['sisventas/ventas'][key],next['sisventas/ventas'][key]))state.blockedSales.push(key);
  }
 }
 async function dispatch(token,action,payload){
  const initial=rights(authenticate(token));
  function authorize(state){
   const actor=rights(authenticate(token));
   check(same(actor,initial)&&same(actor,state.grant),'revoked');
   return actor;
  }
  if(action==='preview'){
   const input=Controller.input(payload);
   return transaction(async state=>{
    const actor=authorize(state);
    const op={...input,id:randomUUID(),at:Date.now(),actor,databaseId,cutId:state.cutId,sourceHash:digest(state.raw)};
    const {proof}=await calculate(op,state.raw);
    const reviewHash=digest({op,proof});
    state.reviews[op.id]={op,proof,status:'prepared'};
    authorize(state);
    return {write:true,value:{...input,id:op.id,reviewHash,counts:proof.counts,stock:proof.stock}};
   });
  }
  const ticket=Controller.ticket(payload);
  check(same(ticket,payload)&&['confirm','cancel','resolve','backup'].includes(action),'request');
  const {id,reviewHash}=ticket;
  const result=await transaction(async state=>{
   const actor=authorize(state),row=state.reviews[id];
   check(row&&same(row.op.actor,actor)&&digest({op:row.op,proof:row.proof})===reviewHash,'ticket');
   const {op,proof}=row;
   if(op.settlement)settlementActor(token,state,actor);
   if(row.status==='committed'){
    const backup=await vault(reviewHash,op);
    check(row.receipt.backupHash===digest(backup)&&row.receipt.reviewHash===reviewHash,'receipt');
    if(op.settlement){
     settlementActor(token,state,actor);
     check(same(row.receipt.archive,proof.archive)&&digest(backup.settlement)===proof.archive.proofHash,'archive');
    }
    authorize(state);
    return {value:{...ticket,status:row.status,receiptHash:digest(row.receipt),
     backupHash:row.receipt.backupHash,cutId:row.receipt.cutId}};
   }
   check(action!=='backup','pending');
   if(row.status==='prepared'&&action!=='cancel'&&op.settlement&&(state.cutId!==op.cutId||state.settlement?.revision!==op.settlementRevision))
    return {value:{...ticket,status:'stale'}};
   if(row.status!=='prepared'||action==='resolve')return {value:{...ticket,status:row.status}};
   if(action==='cancel')row.status='cancelled';
   else if(state.cutId!==op.cutId||digest(state.raw)!==op.sourceHash)row.status='stale';
   else{
    const ids=op.settlement?currentSettlement(state,op):null;
    const backup=await vault(reviewHash,op,state);
    const plan=await calculate(op,backup.raw);
    check(same(plan.proof,proof),'plan');
    const next=Plan.apply(state.raw,plan.patch);
    fence(state,op.target,next);
    state.raw=next;
    state.views=await Plan.project(next);
    state.cutId=randomUUID();
    row.receipt={reviewHash,actor,cutId:state.cutId,backupHash:digest(backup),after:digest(next),views:digest(state.views)};
    if(ids){
     check(digest(await vault(reviewHash,op))===row.receipt.backupHash,'backup');
     await verifyFresh(op);
     settlementActor(token,state,actor);
     state.usedEvidence=[...(state.usedEvidence||[]),...ids];
     row.receipt.archive=proof.archive;
     state.settlement=null;
    }
    row.status='committed';
   }
   authorize(state);
   return {write:true,value:{...ticket,status:row.status}};
  });
  if(result.status==='committed'&&!result.receiptHash)return dispatch(token,'resolve',ticket);
  return result;
 }
 // Sólo escritor interno de altas ficticias con vínculo canónico obligatorio.
 async function insert(kind,key,owner,amount){
  check(['ventas','pagos'].includes(kind)&&[key,owner].every(v=>typeof v==='string'&&/^[a-zA-Z0-9-]+$/.test(v))&&
   Number.isSafeInteger(amount)&&amount>0,'input');
  return transaction(async state=>{
   const raw=state.raw,rows=raw['sisventas/'+kind];
   check(!(key in rows),'duplicate');
   if(kind==='ventas'){
    const group=raw['sisventas/clientes_unificados_indice'][owner]?.clienteKey;
    check(Object.hasOwn(raw['sisventas/clientes'],owner)&&!state.blockedGroups.includes(group)&&
     !state.blockedClients.includes(owner)&&!state.blockedSales.includes(key),'scope');
    rows[key]={id:'V-'+key,clienteFbKey:owner,total:amount/100};
   }else{
    check(Object.hasOwn(raw['sisventas/ventas'],owner)&&!state.blockedSales.includes(owner),'scope');
    rows[key]={ventaFbKey:owner,monto:amount/100};
   }
   state.views=await Plan.project(raw);
   state.cutId=randomUUID();
   return {write:true};
  });
 }
 // Ensayo interno. Una copia nueva por comprobación, nunca sustituye state.
 async function rehearse(token,ack){
  const ticket=Controller.ticket(ack);
  check(same(await dispatch(token,'backup',ticket),ack),'ack');
  const {data}=await read('state');
  const row=data.reviews[ticket.id];
  const backup=await vault(ticket.reviewHash,row.op);
  check(digest(backup)===ack.backupHash&&backup.guards,'backup');
  const views=await Plan.project(backup.raw);
  const image={databaseId,cutId:backup.cutId,raw:backup.raw,views,...backup.guards};
  const name='rehearsal/'+randomUUID();
  const empty=await read(name);
  check(!empty.data&&await save(name,empty.tag,image),'copy');
  const restored=(await read(name)).data;
  check(same(image,restored)&&same(await Plan.project(restored.raw),restored.views),'restore');
  const replay=await calculate(row.op,restored.raw);
  const next=Plan.apply(restored.raw,replay.patch);
  check(same(replay.proof,row.proof)&&digest(next)===row.receipt.after&&
   digest(await Plan.project(next))===row.receipt.views,'replay');
  check(same(await dispatch(token,'backup',ticket),ack),'authority');
  return restored;
 }
 async function recoverF8(token,saleKey){
  Controller.input({target:{scope:'venta',saleKey},reverseSales:[]});
  const {data}=await read('state');
  check(data?.databaseId===databaseId,'database');
  const actor=settlementActor(token,data);
  const found=[];
  for(const row of Object.values(data.reviews)){
   const {op,proof}=row;
   if(!op.settlement||op.target.saleKey!==saleKey||!same(op.actor,actor))continue;
   found.push(await dispatch(token,'resolve',{id:op.id,reviewHash:digest({op,proof})}));
  }
  return found;
 }
 return {initialize,dispatch,insert,rehearse,refreshSettlement,prepareF8,recoverF8,inspect:async()=>(await read('state')).data,
  revoke:()=>transaction(state=>{state.grant=null;return {write:true};})};
}
module.exports={laboratory,namespace};
