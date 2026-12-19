'use strict';
const a=require('node:assert/strict');
const {randomUUID,sign}=require('node:crypto');
const {digest,child,createLaborGuard}=require('../../cotizador/labor-guard');
const {createLaborRtdbStore}=require('../../cotizador/labor-rtdb-store');
const {createBackend}=require('./labor-ui-flow.cjs');
const Plan=require('../../cotizador/local-admin-delete-plan-v4');
const Address=require('./client-address-exclusive-trial.cjs');
const Fields=require('../../cotizador/ot-fields-model');
const Lists=require('../../cotizador/record-list-model');
const {addClients}=require('./client-shared-seed.cjs');
const get=(root,path)=>child(root,path.split('/'));
const copy=structuredClone;
function authority(data,session,claims,purpose){
 const {uid,accessVersion}=session;
 a.ok(uid==='u'&&uid===session.authUid&&session.sessionId&&!session.viewing&&!session.impersonating&&!session.passwordChangeRequired);
 a.ok(claims.uid===uid&&claims.svAccessVersion===accessVersion&&accessVersion===1);
 const profile=data.sv_chat_roles[uid],cfg=data.sv_permisos.admin,reset=data.sv_access_resets[uid];
 a.ok(profile.activo===true&&profile.rol==='admin'&&reset.version===accessVersion&&reset.required!==true);
 a.ok(cfg.indiceVersion===2&&Number.isSafeInteger(cfg.indiceRevision)&&cfg.indiceRevision>=0);
 for(const name of ['clientes','venta','presupuesto',...(purpose==='clientAddress'?['ordentrabajo']:[])]){
  a.ok(cfg.indiceModulos[name]===true&&!Object.values(cfg.bloqueados||{}).includes(name));
 }
 a.ok(cfg.acciones.ventas.crear===true&&cfg.acciones.presupuestos.editar===true);
 if(purpose==='clientDelete')a.equal(cfg.acciones.clientes.eliminar,true);
 else a.ok(cfg.acciones.clientes.editar===true&&cfg.acciones.ot.editar===true&&cfg.acciones.ot.editarDatosAdministrativos===true);
 const cutId=data.sisventas.config.stockFlow.cutId;
 a.ok(cutId==='fixture-cut'&&data.sisventas.config.stockFlow.ready===true&&
  data.sv_sale_delete_relations.config.ready===true&&data.sv_sale_delete_relations.v1.coverage.ready===true&&
  data.sv_client_accounts_config.ready===true&&data.sv_client_history_config.ready===true&&data.sv_labor_config.ready===true&&data.sv_client_history.v1.state.ready===true&&
  data.sv_sale_financial_dependencies.v1.coverage.ready===true&&data.sv_sale_financial_dependencies.v1.coverage.unresolved===0);
 return {uid,role:'admin',permissionRevision:cfg.indiceRevision,accessVersion,cutId,context:digest([session,claims,cfg,profile,reset])};
}
const Group=require('./f4-group-contract.cjs');
function deleteTarget(clientKey){
 if(clientKey==='demoDelete')return {scope:'grupo',groupKey:'demoDeleteGroup'};
 a.ok(['demoMain','demoSecond'].includes(clientKey));
 return {scope:'domicilio',groupKey:'demoSites',clientKey};
}
async function deletion(data,t,db,capture){
 const raw=Object.fromEntries(Plan.roots.map(p=>[p,get(data,p)??{}]));
 const actor=Plan.rights({uid:t.actor.uid,role:'admin',permissionRevision:t.actor.permissionRevision,impersonating:false,canDeleteClient:true});
 const multi=t.clientKey===Group.key;
 const target=multi?Group.target:deleteTarget(t.clientKey);
 if(multi)Group.checkOwners(raw);
 else if(target.scope==='grupo')a.deepEqual(raw['sisventas/clientes_unificados'][target.groupKey].legacyFbKeys,[t.clientKey]);
 const args={databaseId:db,cutId:t.actor.cutId};
 const plan=await Plan.build({...args,raw,actor,operation:{id:t.id,target,reverseSales:[]}});
 a.deepEqual(plan.patch,{});
 const patch=plan.finish({...args,id:t.id,raw:copy(raw)});
 if(!capture)return plan.counts;
 const b=createBackend({}, {coordinated:true});
 for(const k of Object.keys(b.state))delete b.state[k];
 Object.assign(b.state,copy(data));
 const identity=await b.gateway.authorize({method:'POST',url:'/laboral/escritura',headers:{authorization:'Bearer fixture-token'}});
 a.equal(identity.uid,t.actor.uid);
 const original=b.store.commit;
 b.store.commit=async(...args)=>{capture('commit',args);return original(...args);};
 const guard=createLaborGuard({store:b.store,clientAccounts:true,clientHistory:true,commercialPages:true,
   saleFinancialDependencies:true,saleDeleteRelations:true,operationalSummaries:true,uuid:randomUUID});
 await guard.run({...identity,opId:t.id,transportDigest:t.hash,mode:'user',operation:'v4-fictional-client-delete'},async scope=>{
  await scope.update(patch);return {operationId:t.id,counts:plan.counts};
 });
 a.equal(b.commits.length,1);
}
function inspect(frame,claims,reader,cut){
 const {purpose,clientKey,actorUid,permissionRevision,patch,lease,operationId,preconditions:old}=frame;
 const address=purpose==='clientAddress';
 a.ok(address||purpose==='clientDelete');
 const multi=!address&&clientKey===Group.key;
 if(!multi)a.ok(!Object.hasOwn(frame,'review'));
 if(address)a.equal(clientKey,'demoAddr');else if(!multi)deleteTarget(clientKey);
 a.equal(actorUid,claims.uid);a.equal(claims.svAccessVersion,1);
 a.equal(operationId,lease.opId);
 const cfg=reader('sv_permisos/admin');
 a.equal(permissionRevision,cfg.indiceRevision);
 a.equal(cfg.acciones.clientes[address?'editar':'eliminar'],true);
 a.ok(cfg.acciones.ventas.crear===true&&cfg.acciones.presupuestos.editar===true);
 a.equal(cfg.indiceVersion,2);
 for(const name of ['venta','presupuesto','clientes',...(address?['ordentrabajo']:[])])
  a.ok(cfg.indiceModulos[name]===true&&!Object.values(cfg.bloqueados||{}).includes(name));
 if(address)a.ok(cfg.acciones.ot.editar&&cfg.acciones.ot.editarDatosAdministrativos);
 for(const p of ['sv_client_history/v1/state','sv_sale_financial_dependencies/v1/coverage','sv_sale_delete_relations/v1/coverage']){
  a.equal(old[p].ready,true);
 }
 for(const [p,v] of Object.entries(old))a.deepEqual(reader(p),v);
 if(multi)return Group.inspect(frame,claims,reader,cut);
 for(const p of Object.keys(patch)){
  a.ok(Object.hasOwn(old,p));
  if(!p.startsWith('sisventas/')){
   const allowed=address?['sv_client_history/v1/','sv_sale_delete_relations/v1/']:['sv_client_accounts/v1/'];
   a.ok(p==='sv_labor_guard'||p==='sv_labor_receipts/'+operationId||
    address&&(p==='sv_client_address_trial/'+operationId||p==='sv_ot_fields_audit/demoOrder/'+operationId)||
    allowed.some(prefix=>p.startsWith(prefix)));
  }else{
   const [,domain,k]=p.split('/');
   a.ok(['clientes','clientes_unificados','clientes_unificados_indice'].includes(domain)?
    k===(domain==='clientes_unificados'?(address?clientKey+'Group':deleteTarget(clientKey).groupKey):clientKey):
    address&&(domain==='ordenes_trabajo'&&k==='demoOrder'||domain==='listados_resumen'&&p==='sisventas/listados_resumen/ordenes_trabajo/demoOrder'));
  }
 }
 const receipt=patch['sv_labor_receipts/'+operationId];
 a.equal(receipt.digest,lease.digest);a.equal(receipt.actorUid,actorUid);
 if(address){
  const record=patch['sv_client_address_trial/'+operationId];
  a.equal(record.scope.clientKey,clientKey);a.equal(record.uid,actorUid);
  a.equal(receipt.result.recordHash,digest(record));
  a.deepEqual(record.scope.orders,['demoOrder']);
  const dir=record.scope.address,ot='sisventas/ordenes_trabajo/demoOrder';
  const event=patch['sv_ot_fields_audit/demoOrder/'+operationId];
  a.equal(digest(event),record.events.demoOrder);
  a.equal(event.uid,actorUid);a.equal(event.id,operationId);
  for(const p of ['clientes/demoAddr/dir','clientes/demoAddr/direccion','clientes_unificados/demoAddrGroup/sedes/sede_demoAddr/direccion'])
   a.equal(patch['sisventas/'+p],dir);
  a.equal(patch['sisventas/clientes_unificados/demoAddrGroup/actualizadoEn'],record.at);
  const planned=Fields.plan(old[ot],'direccion',{dir,direccion:dir,direccionPersonalizada:false},{id:operationId,uid:actorUid,at:record.at});
  a.deepEqual(event,planned.change);
  a.deepEqual(Fields.sourceOT(patch[ot]),Fields.sourceOT(old[ot]));
  a.equal(patch[ot].dir,dir);a.equal(patch[ot]._svListOperation,operationId);
  a.equal(patch[ot]._svOTFieldsOperation,operationId);
  a.deepEqual(patch['sisventas/listados_resumen/ordenes_trabajo/demoOrder'],Lists.summary('ordenes_trabajo',patch[ot]));
  a.equal(Object.keys(patch).filter(p=>p.startsWith('sisventas/')).length,6);
  a.ok(patch['sv_client_history/v1/state']&&patch['sv_sale_delete_relations/v1/coverage']);
 }else{
  a.equal(receipt.result.operationId,operationId);
  const target=deleteTarget(clientKey);
  const Scope=require('../../cotizador/client-scope-plan-v4');
  const originals=Object.fromEntries(Scope.roots.map(p=>[p,reader(p)??{}]));
  const cp='sisventas/clientes/'+clientKey,ip='sisventas/clientes_unificados_indice/'+clientKey;
  const gp='sisventas/clientes_unificados/'+target.groupKey;
  const expected={};
  if(target.scope==='grupo'){
   a.deepEqual(reader(gp).legacyFbKeys,[clientKey]);
   expected[cp]=expected[ip]=expected[gp]=null;
  }else{
   const group=reader(gp),link=reader(ip);
   a.equal(group.principalLegacyFbKey,'demoMain');
   a.equal(link.clienteKey,target.groupKey);
   a.equal(group.sedes[link.sedeKey].legacyFbKey,clientKey);
   expected[gp+'/sedes/'+link.sedeKey]=null;
   expected[gp+'/cantidadSedes']=group.cantidadSedes-1;
   if(clientKey===group.principalLegacyFbKey){
    expected[cp+'/dir']=expected[cp+'/direccion']=null;
    expected[ip]={clienteKey:target.groupKey,sinDomicilio:true};
   }else{
    expected[cp]=expected[ip]=null;
    expected[gp+'/legacyFbKeys']=group.legacyFbKeys.filter(k=>k!==clientKey);
   }
  }
  a.deepEqual(Object.fromEntries(Object.entries(patch).filter(([p])=>p.startsWith('sisventas/'))),expected);
  if(target.scope==='grupo')a.ok(Object.keys(patch).some(p=>p.startsWith('sv_client_accounts/v1/')));
  else{
   // La cuenta conserva la identidad del principal aunque deje de tener dirección.
   const Directory=require('../../cotizador/client-account-directory');
   const directory=raw=>Directory.prepare({clients:raw['sisventas/clientes'],index:raw['sisventas/clientes_unificados_indice'],structures:raw['sisventas/clientes_unificados']});
   const before=directory(originals),after=directory(Plan.apply(originals,expected));
   const paths=new Set([...Object.keys(before),...Object.keys(after)]);
   for(const p of paths){
    a.deepEqual(reader(p),before[p]??null);
    a.deepEqual(Object.hasOwn(patch,p)?patch[p]:reader(p),after[p]??null);
   }
   for(const p of Object.keys(patch))if(p.startsWith('sv_client_accounts/'))a.ok(paths.has(p));
  }
 }
}
function open({kind,lab,session,current,pairs}){
 a.equal(kind,'v4-fictional');
 const databaseURL=lab.databaseURL,databaseId=new URL(databaseURL).searchParams.get('ns');
 a.match(databaseURL,/^http:\/\/127\.0\.0\.1:\d+\/\?ns=demo-[a-z0-9-]+$/);
 a.notEqual(new URL(databaseURL).port,'8080');
 const pending=new Map();
 async function prepare(purpose,{clientKey,address}){
  const {data,revision}=await lab.read();
  a.ok(!data.sv_labor_guard);
  const actor=authority(data,session(),current(),purpose);
  const store={kind,image:data,reviews:new Map()};
  const t={purpose,clientKey,actor,revision,source:digest(data),databaseId};
  if(purpose==='clientAddress'){
   a.equal(clientKey,'demoAddr');
   Object.assign(t,Address.open({kind,store,session}).prepare({clientKey,address}));
   a.deepEqual(t.scope.orders,['demoOrder']);
  }else{
   if(clientKey!==Group.key)deleteTarget(clientKey);
   t.id=randomUUID();t.counts=await deletion(data,t,databaseId);
   t.hash=digest(t);
  }
  pending.set(t.id,{store,t:copy(t)});
  return t;
 }
 async function verify(ticket,saved){
  const t=copy(ticket),{data,revision}=saved||await lab.read();
  a.equal(t.databaseId,databaseId);
  a.deepEqual(authority(data,session(),current(),t.purpose),t.actor);
  const result=data.sv_labor_receipts?.[t.id]?await lab.recover(t.id):null;
  if(result){
   const {backup,receipt}=result;
   a.deepEqual(authority(data,session(),current(),t.purpose),t.actor);
   a.equal(digest(backup),t.source);a.equal(receipt.actorUid,t.actor.uid);a.equal(receipt.digest,t.hash);
   if(t.purpose==='clientAddress'){
    a.equal(t.clientKey,'demoAddr');a.equal(t.scope.clientKey,t.clientKey);
    a.equal(t.hash,digest({id:t.id,op:'v4-fictional-client-address',actor:{
     uid:t.actor.uid,sessionId:session().sessionId,role:t.actor.role,revision:t.actor.permissionRevision,
     stamp:digest({session:session(),profile:backup.sv_chat_roles.u,cfg:backup.sv_permisos.admin,reset:backup.sv_access_resets.u})},
     scope:t.scope,source:t.source}));
    const record=data.sv_client_address_trial[t.id];
    a.equal(digest(record),receipt.result.recordHash);a.deepEqual(record.scope,t.scope);
    a.equal(digest(data.sv_ot_fields_audit.demoOrder[t.id]),record.events.demoOrder);
   }else{
    const {hash,...body}=t;a.equal(hash,digest(body));a.equal(receipt.result.operationId,t.id);
   }
   return {backup,status:'committed',id:t.id,operationId:t.id};
  }
  a.ok(!data.sv_labor_receipts?.[t.id]);
  a.equal(revision,t.revision);a.equal(digest(data),t.source);
  a.deepEqual(pending.get(t.id)?.t,t);
  return {status:'prepared',data};
 }
 async function recover(ticket){
  const {backup,data,...status}=await verify(ticket);return status;
 }
 async function confirm(ticket){
  const t=copy(ticket),{purpose,id,actor,clientKey}=t;
  const checked=await verify(t);
  if(checked.status==='committed')return {status:'committed',id,operationId:id};
  const data=checked.data;
  let args;
  function capture(action,values){if(action==='commit'){a.ok(!args);args=values;}}
  if(purpose==='clientAddress'){
   await Address.open({kind,store:pending.get(id).store,session,capture}).confirm(t);
  }else await deletion(data,t,databaseId,capture);
  const [patch,lease,writer]=args;
  const locked={...data,sv_labor_guard:lease};
  const reader=p=>get(locked,p);
  const paths=new Set([...Object.keys(patch),'sv_chat_roles/u','sv_access_resets/u','sv_permisos/admin',
   'sv_client_history/v1/state','sv_sale_financial_dependencies/v1/coverage','sv_sale_delete_relations/v1/coverage',
   ...Plan.roots]);
  const preconditions=Object.fromEntries([...paths].map(p=>[p,reader(p)]));
  const frame={schema:1,purpose,clientKey,operationId:id,actorUid:actor.uid,role:actor.role,
   permissionRevision:actor.permissionRevision,accessVersion:actor.accessVersion,cutId:actor.cutId,lease,patch,preconditions};
  if(clientKey===Group.key)frame.review=copy(t);
  await inspect(frame,current(),reader,{data,revision:t.revision,databaseId});
  frame.frameHash=digest(frame);
  const {privateKey,publicKey}=pairs[purpose];
  const signature=sign(null,Buffer.from(JSON.stringify(['demo-joint-exact-v1',databaseURL,frame.frameHash])),privateKey).toString('base64');
  const cfg={databaseURL,purpose,publicKey,current};
  let packet;
  const port=createLaborRtdbStore({databaseURL,accessToken:async()=>'fictional',fetchImpl:async(url,init)=>{
   if(init.method==='GET')return Response.json(reader(decodeURIComponent(url.pathname.slice(1,-5))));
   a.equal(init.method,'PATCH');a.ok(!packet);a.deepEqual(JSON.parse(init.body),patch);
   init.redirect='error';init.demoFrame={frame,signature};init.headers['x-sv-demo-frame-hash']=frame.frameHash;
   packet={revision:t.revision,cfg,url,init};
   return new Response(null,{status:204});
  }});
  a.deepEqual(authority(data,session(),current(),purpose),actor);
  await port.commit(patch,lease,{...writer,claims:current()});
  a.ok(packet);a.deepEqual(authority(data,session(),current(),purpose),actor);
  let saved,error;
  try{saved=await lab.commit(packet);}catch(e){error=e;}
  const {status,operationId}=await verify(t,saved);
  const result={status,id,operationId};
  if(error&&result.status!=='committed')throw error;
  a.equal(result.status,'committed');
  pending.delete(id);return result;
 }
 return {prepareAddress:x=>prepare('clientAddress',x),prepareDelete:async x=>{const {clientKey}=x;deleteTarget(clientKey);return prepare('clientDelete',{clientKey});},
  prepareManifestGroup:()=>prepare('clientDelete',{clientKey:Group.key}),
  confirm,recover,backup:async t=>(await verify(t)).backup};
}
async function final({lab,current,keys,observe}){
 const session=()=>({uid:'u',authUid:'u',sessionId:'sess',accessVersion:current().svAccessVersion});
 const outcomes=[];
 const opts={kind:'v4-fictional',lab,current,pairs:keys,session};
 const api=open(opts);
 for(const purpose of ['clientAddress','clientDelete']){
  const ticket=purpose==='clientAddress'?await api.prepareAddress({clientKey:'demoAddr',address:'Nueva'}):
    await api.prepareDelete({clientKey:'demoDelete'});
  const {operationId}=await api.confirm(ticket);
  const {revision,data}=await lab.read();
  a.equal(revision,ticket.revision+1);
  const fresh=open(opts);
  a.deepEqual(await fresh.confirm(ticket),{status:'committed',id:operationId,operationId});
  const backup=await fresh.backup(ticket);
  for(const domain of ['ventas','pagos','inventario_operativo','ordenes'])a.deepEqual(data.sisventas[domain],backup.sisventas[domain]);
  a.deepEqual(data.sisventas.ordenes_trabajo.ot,backup.sisventas.ordenes_trabajo.ot);
  a.equal(data.sisventas.ordenes_trabajo.demoOrder.dir,'Nueva');
  if(purpose==='clientDelete')a.ok(!data.sisventas.clientes.demoDelete);
  outcomes.push({purpose,operationId,revision});
  await observe?.({purpose,operationId,revision,data});
 }
 return outcomes;
}
module.exports={open,inspect,addClients,setup:addClients,final};
