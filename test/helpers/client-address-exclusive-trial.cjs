'use strict';
// Laboratorio en memoria. No se importa desde la aplicación, el router o el escritor.
const {randomUUID}=require('node:crypto');
const {isDeepStrictEqual:same}=require('node:util');
const {createCoordinatedBackend}=require('./coordinated-backend.cjs');
const {digest,createLaborGuard}=require('../../cotizador/labor-guard');
const Fields=require('../../cotizador/ot-fields-model');
const List=require('../../cotizador/record-list-model');
const {summaryDigest}=require('../../cotizador/ot-summary-digest');
const Client=require('../../js/core/v4/client-address-edit');
const op='v4-fictional-client-address',copy=structuredClone;
const valid=k=>Fields.key(k)&&!['constructor','prototype','__proto__'].includes(k);
function check(test,reason){
 if(!test)throw Object.assign(Error('No se confirmó el domicilio.'),{code:'SV_CLIENT_ADDRESS_TRIAL',reason});
}
function authority(image,session){
 const {uid,sessionId}=session||{},profile=image.sv_chat_roles?.[uid],role=profile?.rol;
 const cfg=image.sv_permisos?.[role],reset=image.sv_access_resets?.[uid];
 check(valid(uid)&&valid(sessionId)&&session.authUid===uid&&!session.viewing&&!session.passwordChangeRequired&&
  reset?.required!==true&&(reset?.version==null||reset.version===session.accessVersion)&&
  profile?.activo===true&&['admin','administrativo'].includes(role)&&cfg?.indiceVersion===2&&
  Number.isSafeInteger(cfg.indiceRevision)&&cfg.indiceRevision>=0,'session');
 for(const name of ['clientes','ordentrabajo']){
  check(cfg.indiceModulos?.[name]===true&&!Object.values(cfg.bloqueados||{}).includes(name),'module');
 }
 check(cfg.acciones?.clientes?.editar===true&&cfg.acciones?.ot?.editar===true&&
  cfg.acciones.ot.editarDatosAdministrativos===true,'permission');
 return {uid,sessionId,role,revision:cfg.indiceRevision,stamp:digest({session,profile,cfg,reset:reset??null})};
}
function select(image,clientKey,address,allowEmpty=false){
 check(valid(clientKey)&&typeof address==='string'&&address.trim()===address&&address.length>0,'input');
 const raw=image.sisventas,client=raw.clientes[clientKey],index=raw.clientes_unificados_indice[clientKey];
 check(client&&client.activo!==false&&(!client.fbKey||client.fbKey===clientKey)&&valid(index?.clienteKey)&&valid(index.sedeKey),'client');
 const group=raw.clientes_unificados[index.clienteKey],office=group?.sedes?.[index.sedeKey];
 const keys=group?.legacyFbKeys;
 check(group?.esquema===1&&Array.isArray(keys)&&keys.every(valid)&&keys.includes(clientKey)&&keys.includes(group.principalLegacyFbKey)&&
  new Set(keys).size===keys.length&&group.cantidadSedes===keys.length&&Object.keys(group.sedes).length===keys.length&&
  keys.every(k=>Object.values(group.sedes).some(o=>o.legacyFbKey===k))&&
  office?.legacyFbKey===clientKey&&(!office.legacyId||office.legacyId===client.id)&&office.activo!==false,'binding');
 const from=Client.address(client);
 check(from&&from.toUpperCase()!==address.toUpperCase()&&office.direccion===from&&
  [client.dir,client.direccion].every(v=>v==null||v===from)&&!client.domicilio&&!client.direccionInstalacion,'address');
 const list=List.parseIndex('ordenes_trabajo',raw.listados_resumen.ordenes_trabajo);
 const orders=raw.ordenes_trabajo,ids=[];
 check(same(Object.keys(list).sort(),Object.keys(orders).sort()),'coverage');
 for(const [key,row] of Object.entries(orders)){
  check(valid(key)&&summaryDigest(List.summary('ordenes_trabajo',row))===summaryDigest(list[key]),'summary');
  if(!Client.boundOT(row,clientKey,client)){
   const references=[row.domicilioFbKey,row.sedeFbKey,row.clienteSedeFbKey,row.domicilioId,row.sedeId,
    row.clienteFbKey,row.clienteKey,row.clienteId,row.idCliente,row.id_cli];
   if(references.includes(clientKey))check(row.eliminado===true||row.direccionPersonalizada===true||
    /^(completad[ao]|finalizad[ao]|cancelad[ao]|anulad[ao]|cerrad[ao]|terminad[ao]|con_observaciones)$/i.test(row.estado),'ambiguous');
   continue;
  }
  check(!row.fbKey||row.fbKey===key,'order');
  check(!row.domicilio&&!row.direccionInstalacion&&!row.cerrada&&!row.finalizada&&!row._svListSummary&&
   [row.clienteFbKey,row.clienteKey].every(k=>!k||k===clientKey)&&
   [row.clienteId,row.idCliente,row.id_cli].every(k=>!k||k===clientKey||k===client.id)&&
   /^(pendiente|programada|en[_ -]+curso|en[_ -]+progreso|en[_ -]+instalaci[oó]n|iniciada|asignada)$/i.test(row.estado),'order');
  ids.push(key);
 }
 check((allowEmpty||ids.length>0)&&ids.length<=62,'scope');
 return {clientKey,group:index.clienteKey,office:index.sedeKey,from,address,orders:ids.sort()};
}
function open({kind,store,session,capture,checkpoint=()=>{}}){
 check(kind==='v4-fictional'&&store?.kind===kind&&typeof session==='function','lab');
 const current=()=>authority(store.image,session());
 function prepare({clientKey,address,...extra}){
  check(!Object.keys(extra).length,'input');
  const actor=current(),scope=select(store.image,clientKey,address);
  return issue(actor,scope);
 }
 function issue(actor,scope){
  const review={id:randomUUID(),op,actor,scope,source:digest(store.image)};
  store.reviews.set(review.id,review);
  return {id:review.id,hash:digest(review),scope:copy(scope)};
 }
 function verified(ticket){
  const review=store.reviews.get(ticket?.id);
  check(review&&ticket.hash===digest(review)&&same(review.scope,ticket.scope),'ticket');
  check(same(current(),review.actor),'authority');
  return review;
 }
 function resolve(ticket,anchor){return proof(ticket,store.image,anchor);}
 function proof(ticket,image,anchor){
  const r=verified(ticket),receipt=image.sv_labor_receipts?.[r.id];
  if(!receipt)return {status:digest(store.image)===r.source?'prepared':'stale'};
  const record=image.sv_client_address_trial?.[r.id];
  check(receipt.actorUid===r.actor.uid&&receipt.digest===ticket.hash&&receipt.result?.id===r.id&&
   record?.uid===r.actor.uid&&record.id===r.id&&same(record.scope,r.scope)&&record.source===r.source,'receipt');
  if(Object.hasOwn(record,'proofVersion')){
   require('./client-address-server-time.cjs').recover({review:r,record,receipt,image,anchor});
   return {status:'committed',id:r.id,record:copy(record)};
  }
  check(receipt.result.recordHash===digest(record),'receipt');
  for(const key of r.scope.orders){
   const event=image.sv_ot_fields_audit?.[key]?.[r.id];
   check(event&&event.uid===r.actor.uid&&event.id===r.id&&digest(event)===record.events[key],'event');
  }
  return {status:'committed',id:r.id,record:copy(record)};
 }
 function prepareAddress({clientKey,address,baseline,structure,group,office,orders,uid,role,revision}){
  const actor=current(),raw=store.image.sisventas;
  check(actor.uid===uid&&actor.role===role&&actor.revision===revision,'actor');
  check(same(raw.clientes[clientKey],baseline)&&(!structure||same(raw.clientes_unificados[group],structure)),'baseline');
  const scope=select(store.image,clientKey,address,true);
  check(scope.group===group&&scope.office===office&&same(scope.orders,[...orders].sort()),'scope');
  return issue(actor,scope);
 }
 async function confirm(ticket,validate=()=>{}){
  const t=copy(ticket),review=verified(t),previous=resolve(t);
  if(previous.status==='committed')return previous;
  check(previous.status==='prepared','stale');
  const source=copy(store.image);
  check(!source.sv_labor_guard&&!source.sv_client_address_trial?.[t.id]&&source.sv_labor_config?.ready===true&&
   source.sv_record_list_config?.ready===true&&source.sv_client_history_config?.ready===true&&
   source.sv_client_accounts_config?.ready===true&&source.sv_commercial_pages_config?.ready===true,'coordinator');
  const b=await createCoordinatedBackend();
  for(const k of Object.keys(b.state))delete b.state[k];
  Object.assign(b.state,copy(source));
  const identity=await b.gateway.authorize({method:'POST',url:'/laboral/escritura',headers:{authorization:'Bearer fixture-token'}});
  check(identity.uid===review.actor.uid&&same(review.scope,select(source,t.scope.clientKey,t.scope.address,true)),'identity');
  const actor={...identity,opId:t.id,operation:op,mode:'user',transportDigest:t.hash};
  const {clientKey,group,office,address,orders}=review.scope;
  const cp='sisventas/clientes/'+clientKey,gp='sisventas/clientes_unificados/'+group;
  const clock=Date.now();
  const record={id:t.id,uid:actor.uid,scope:review.scope,permissionRevision:review.actor.revision,
   at:clock,source:review.source,events:{}};
  const intended={[cp+'/dir']:address,[cp+'/direccion']:address,[gp+'/sedes/'+office+'/direccion']:address,
   [gp+'/actualizadoEn']:clock};
  for(const key of orders){
   check(!source.sv_ot_fields_audit?.[key]?.[t.id],'duplicate');
   const row=source.sisventas.ordenes_trabajo[key];
   const plan=Fields.plan(row,'direccion',{dir:address,direccion:address,direccionPersonalizada:false},
    {id:t.id,uid:identity.uid,at:clock});
   record.events[key]=digest(plan.change);
   Object.assign(intended,Fields.wire(key,plan));
  }
  intended['sv_client_address_trial/'+t.id]=record;
  const recheck=()=>{
   validate();
   verified(t);
   check(digest(store.image)===review.source,'stale');
  };
  if(capture)for(const action of ['acquire','commit']){
   const original=b.store[action];
   b.store[action]=async(...args)=>{await capture(action,args);return original.apply(b.store,args);};
  }
  const guard=createLaborGuard({store:b.store,clientAccounts:true,clientHistory:true,commercialPages:true,saleFinancialDependencies:true,saleDeleteRelations:source.sv_sale_delete_relations?.config?.ready===true,operationalSummaries:true,uuid:randomUUID});
  const result=await guard.run(actor,async scope=>{
   recheck();
   for(const path of [cp,gp,'sisventas/clientes_unificados_indice/'+clientKey,...orders.flatMap(k=>[
    'sisventas/ordenes_trabajo/'+k,'sisventas/listados_resumen/ordenes_trabajo/'+k])]){
    check(same(await scope.getAsUser(path),b.get(path)),'read');
   }
    // El proyector coordinado produce la revisión y el resumen una sola vez.
   const delta=Object.fromEntries(Object.entries(intended).filter(([path])=>
    !path.startsWith('sisventas/listados_resumen/')&&!/\/_svList(Revision|Operation)$/.test(path)));
   await scope.update(delta);
   scope.beforeCommit(recheck);
   return {id:t.id,recordHash:digest(record)};
  });
  check(b.commits.length===1&&result.id===t.id&&!b.state.sv_labor_guard,'commit');
  for(const [path,value]of Object.entries(intended))check(same(b.get(path),value),'postcondition');
  for(const key of orders){
   const row=b.state.sisventas.ordenes_trabajo[key];
   check(summaryDigest(List.summary('ordenes_trabajo',row))===summaryDigest(b.state.sisventas.listados_resumen.ordenes_trabajo[key])&&
    same(Fields.sourceOT(row),Fields.sourceOT(source.sisventas.ordenes_trabajo[key])),'origin');
  }
  check(proof(t,b.state).status==='committed','receipt');
  await checkpoint('prepared');
  // La única publicación del ensayo es este intercambio síncrono en memoria.
  const latest=resolve(t);
  if(latest.status==='committed')return latest;
  recheck();
  store.image=b.state;
  await checkpoint('committed');
  return resolve(t);
 }
 return Object.freeze({prepare,prepareAddress,confirm,resolve});
}
module.exports={open};
