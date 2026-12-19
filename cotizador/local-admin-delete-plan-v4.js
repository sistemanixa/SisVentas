'use strict';
// Exclusivamente para el corte sintético local. No registra comandos ni rutas.
const {isDeepStrictEqual:same}=require('node:util');
const Scope=require('./client-scope-plan-v4');
const Legacy=require('./legacy-client-delete-plan-v4');
const Match=require('./payment-membership-matcher');
const Financial=require('./sale-delete-live-financial-evidence');
const {createSaleDeleteCommand}=require('./sale-delete-command');
const {derive}=require('./local-delete-projections-v4');
const {digest,put,child}=require('./labor-guard');
const Money=require('./commercial-models/commercial-money');
const History=require('./sale-payment-history-invalidation');
const base='sisventas/';
const roots=Object.freeze([...Scope.roots,'sv_labor_receipts',base+'cobros_adjuntos',base+'cobros_cuenta_adjuntos'].sort());
const plain=v=>!!v&&Object.getPrototypeOf(v)===Object.prototype;
const key=v=>typeof v==='string'&&/^[-A-Za-z0-9_]{1,128}$/.test(v)&&!['constructor','prototype','__proto__'].includes(v);
function check(ok,reason){
 if(!ok)throw Object.assign(Error('Revisá la baja administrativa local.'),{code:'SV_LOCAL_DELETE_REVIEW',reason});
}
function validate(raw){
 check(plain(raw)&&same(Object.keys(raw).filter(p=>p!==History.ROOT).sort(),roots),'coverage');
 if(Object.hasOwn(raw,History.ROOT)){
  const history=raw[History.ROOT];
  check(plain(history)&&Object.keys(history).every(k=>['coverage','records','current'].includes(k))&&
   plain(history.coverage)&&history.coverage.schema===1&&typeof history.coverage.ready==='boolean'&&
   ['records','current'].every(k=>!Object.hasOwn(history,k)||plain(history[k])),'payment-history');
 }
 for(const path of roots){
  check(plain(raw[path]),'collection');
  for(const [id,row]of Object.entries(raw[path])){
   check(key(id)&&plain(row),'record');
   if(path.startsWith(base+'credenciales'))check(
    same(Object.keys(row).sort(),['count','exclusive','owner','revision'])&&key(row.owner)&&
    Number.isSafeInteger(row.count)&&row.count>0&&typeof row.exclusive==='boolean'&&
    typeof row.revision==='string'&&/^[a-f0-9]{64}$/.test(row.revision),'manifest-only');
  }
 }
}
function rights(actor){
 check(plain(actor)&&key(actor.uid)&&actor.role==='admin'&&actor.impersonating===false&&!actor.viewing&&(!actor.realUid||actor.realUid===actor.uid)&&
  Number.isSafeInteger(actor.permissionRevision)&&actor.permissionRevision>=0,'authority');
 return {uid:actor.uid,role:'admin',permissionRevision:actor.permissionRevision,impersonating:false,
  canDeleteClient:actor.canDeleteClient===true,canDeleteSale:actor.canDeleteSale===true,canDeleteOT:actor.canDeleteOT===true};
}
// derive() rota la generación del índice al cambiar el corte. No reutilizar
// cobertura anterior, ni siquiera si la venta sólo tenía pagos embebidos.
function historyDelta(raw,patch){
 if(!Object.hasOwn(raw,History.ROOT))return {};
 const delta=History.invalidate(patch);
 let removed=0;
 for(const [path,value]of Object.entries(patch)){
  if(value!==null||!path.startsWith(base+'ventas/'))continue;
  const id=path.slice((base+'ventas/').length);
  if(!key(id))continue;
  if(Object.hasOwn(raw[base+'ventas'],id))removed++;
  delete delta[History.ROOT+'/current/'+id+'/complete'];
  delta[History.ROOT+'/current/'+id]=null;
  delta[History.ROOT+'/records/'+id]=null;
 }
 if(removed)delta[History.ROOT+'/coverage/saleCount']=Object.keys(raw[base+'ventas']).length-removed;
 if(Object.keys(patch).some(p=>p.startsWith(base)))delta[History.ROOT+'/coverage/ready']=false;
 return delta;
}
function apply(raw,patch){
 const out={...raw};
 const delta=historyDelta(raw,patch);
 for(const [path,value]of Object.entries({...patch,...delta})){
  if(path.startsWith(History.ROOT+'/')){
   check(Object.hasOwn(delta,path)&&(!Object.hasOwn(patch,path)||patch[path]===value),'history-destination');
   // Copiar sólo las ramas modificadas una vez por decisión.
   if(out[History.ROOT]===raw[History.ROOT])out[History.ROOT]={...raw[History.ROOT]};
   const history=out[History.ROOT],parts=path.slice(History.ROOT.length+1).split('/');
   check(parts.every(key),'history-path');
   const [branch,id,field]=parts;
   if(history[branch]===raw[History.ROOT][branch])history[branch]={...history[branch]};
   if(field)history[branch][id]={...history[branch][id],[field]:value};
   else if(value===null)delete history[branch][id];
   else history[branch][id]=value;
   continue;
  }
  const root=roots.find(k=>k.startsWith(base)&&path.startsWith(k+'/'));
  check(root,'destination');
  const parts=path.slice(root.length+1).split('/');
  check(parts.every(key),'path');
  out[root]=put(out[root],parts,value);
 }
 return out;
}
function active(raw){
 const path=base+'ordenes_trabajo';
 return {...raw,[path]:Object.fromEntries(Object.entries(raw[path]).filter(([,r])=>r.eliminado!==true))};
}
async function project(raw){
 validate(raw);
 const images=await derive(active(raw));
 const groups={};
 for(const [id,g]of Object.entries(raw[base+'clientes_unificados'])){
  const primary=g.principalLegacyFbKey,record=raw[base+'clientes'][primary];
  check(key(primary)&&record&&Array.isArray(g.legacyFbKeys)&&g.legacyFbKeys.includes(primary),'primary');
  const addresses=[];
  for(const k of g.legacyFbKeys){
   const link=raw[base+'clientes_unificados_indice'][k],row=raw[base+'clientes'][k];
   check(row&&link?.clienteKey===id,'index');
   if(link.sinDomicilio===true){check(k===primary&&!row.dir&&!row.direccion&&!link.sedeKey,'anchor');continue;}
   const site=g.sedes?.[link.sedeKey];
   check(key(link.sedeKey)&&site?.legacyFbKey===k,'site');
   addresses.push({clientKey:k,siteKey:link.sedeKey,address:site.direccion||''});
  }
  check(g.cantidadSedes===addresses.length&&Object.keys(g.sedes||{}).length===addresses.length,'sites');
  groups[id]={primary,name:record.nombre||g.nombre||'',addresses};
 }
 return {images,groups,stock:structuredClone(raw[base+'inventario_operativo'])};
}
const fields=['clienteFbKey','clienteKey','fbKeyCliente'];
const refs=(row,names)=>names.map(n=>row[n]).filter(v=>v!=null&&v!=='').map(String);
function ownership(raw,row,owner){
 const client=raw[base+'clientes'][owner],link=raw[base+'clientes_unificados_indice'][owner];
 check(client&&refs(row,fields).every(k=>k===owner),'shared-client');
 const aliases=[owner,...refs(client,['id','codigo','clienteId','idCliente'])];
 check(refs(row,['clienteId','idCliente','idClienteOriginal','id_cli']).every(v=>aliases.includes(v)),'client-alias');
 check(!row.clientePrincipalKey||row.clientePrincipalKey===link?.clienteKey,'group');
 check(refs(row,['domicilioFbKey','sedeFbKey','clienteSedeFbKey','domicilioId','sedeId','sedeKey','domicilioKey','clienteSedeKey']).every(k=>k===owner||k===link?.sedeKey),'address');
}
function mentions(value,keys){
 if(value&&typeof value==='object')return Object.entries(value).some(([k,v])=>keys.has(k)||mentions(v,keys));
 return keys.has(String(value));
}
async function salePlan(raw,saleKey,operation,actor,undo){
 check(actor.canDeleteSale,'sale-permission');
 const sale=raw[base+'ventas'][saleKey];
 check(sale&&(!sale.fbKey||sale.fbKey===saleKey),'sale');
 const owner=refs(sale,fields)[0];
 check(key(owner),'sale-owner');ownership(raw,sale,owner);
 const read=async path=>{
  const root=roots.find(r=>path===r||path.startsWith(r+'/'));
  if(!root){
   check(['sv_client_history_config','sv_client_history','sv_sale_financial_dependencies'].includes(path),'read');
   return null; // Este corte guarda proyecciones en una imagen local separada.
  }
  return path===root?structuredClone(raw[root]):child(raw[root],path.slice(root.length+1).split('/'));
 };
 const query=async(path,field,value)=>Object.fromEntries(Object.entries(await read(path)).filter(([,r])=>r[field]===value));
 const store={exists:async path=>(await read(path))!==null};
 store.saleDeleteFinancialEvidence=Financial.create({store});
 const command=createSaleDeleteCommand({store,enabled:false});
 const original={...sale};delete original.fbKey;
 const expectedHash=digest(original),person={uid:actor.uid,role:actor.role,name:actor.uid};
 const permissions={indiceVersion:2,indiceRevision:actor.permissionRevision,
  indiceModulos:{venta:actor.canDeleteSale,ordentrabajo:actor.canDeleteOT},
  acciones:{ventas:{eliminar:actor.canDeleteSale},ot:{eliminar:actor.canDeleteOT}}};
 const {id:operationId,at:timestamp}=operation;
 const {patch,snapshot}=undo?
  await command.prepareCascade(read,query,saleKey,person,timestamp,expectedHash,operationId,permissions,true):
  await command.prepareStockCleanCascade({read,query,saleKey,actor:person,timestamp,expectedHash,operationId,permissions});
 const target={...sale,fbKey:saleKey};
 const keys=new Set([...Match.saleKeys(target).exactas,...Object.keys(snapshot.pagos),...Object.keys(snapshot.ordenes_trabajo)]);
 for(const domain of ['pagos','ordenes_trabajo']){
  for(const [id,r]of Object.entries(snapshot[domain])){
   ownership(raw,r,owner);
   const technical=refs(r,Match.TECHNICAL_FIELDS);
   check(technical.length&&technical.every(k=>k===saleKey),'sale-link');
   for(const field of Match.BUSINESS_FIELDS)if(r[field]!=null&&r[field]!=='')
    check(Match.belongsToSale({[field]:r[field]},target),'sale-alias');
   for(const field of ['presupuestoFbKey','conversionId'])if(r[field]!=null&&r[field]!=='')
    check(r[field]===sale[field],'sale-cycle');
   if(domain==='pagos')check(!refs(r,['grupoId','grupoFbKey','cobroGrupoId','comprobanteFbKey']).length,'shared-payment');
   if(r.id)keys.add(String(r.id));
  }
 }
 for(const r of Object.values(snapshot.agendaOriginals||{}))ownership(raw,r,owner);
 for(const domain of [base+'comprobantesVenta','sv_fiscal_emissions']){
  for(const [k,r]of Object.entries(raw[domain]))
   check(!keys.has(k)&&!mentions(r,keys)&&!Match.belongsToSale(r,target),'shared-document');
 }
 const others=Object.entries(raw[base+'ventas']).filter(([k])=>k!==saleKey);
 for(const [id,budget]of Object.entries(snapshot.budgets)){
  const path=base+'presupuestos/'+id;
  check(!Legacy.budgetReferences(others)(id,budget),'shared-budget');
  ownership(raw,budget,owner);
  // El documento original queda en el respaldo. No reasignar presupuestos.
  if(operation.target.scope!=='venta'){
   check(refs(budget,fields).includes(owner),'budget-owner');
   patch[path]=null;
  }else delete patch[path];
 }
 return patch;
}
// Un archivo puede sobrevivir a un pago. La cabecera monetaria, en cambio,
// no se puede partir ni redistribuir por una baja administrativa.
function documents(raw,patch,sales){
 const payments=raw[base+'pagos'],groups=raw[base+'cobros_grupos'];
 const removed=id=>patch[base+'pagos/'+id]===null;
 const removedIds=new Set(Object.keys(payments).filter(removed));
 const attachments=base+'cobros_adjuntos/',historic=base+'cobros_cuenta_adjuntos/';
 const touched=new Set(),retained=new Set(),groupsUsed=new Set();
 const salesRefs=new Set(sales.flatMap(k=>Match.saleKeys({...raw[base+'ventas'][k],fbKey:k}).exactas));
 function references(set,row,ids){
  for(const doc of [...ids,row.comprobanteRef,row.comprobanteAdjunto?.refKey].filter(Boolean)){
   check(key(doc),'document-key');set.add(attachments+doc);
  }
  const groupKey=row.pagoCuentaGrupo||(row.comprobanteCuenta&&row.grupoPago);
  if(groupKey){check(key(groupKey),'group-key');set.add(historic+groupKey);}
 }
 for(const [id,row]of Object.entries(payments)){
  const selected=removed(id);
  references(selected?touched:retained,row,[id]);
  if(!selected)continue;
  if(row.grupoPago){
   check(groups[row.grupoPago]?.pagoKeys?.[id]===true,'payment-group');
   groupsUsed.add(row.grupoPago);
  }
  if(row.pagoCuentaGrupo)check(row.pagoCuentaGrupo===row.grupoPago,'legacy-group');
 }
 for(const [id,group]of Object.entries(groups)){
  if(!groupsUsed.has(id)){
   check(!mentions(group,removedIds)&&!mentions(group,salesRefs),'shared-document');
   if(group.adjuntoKey)retained.add(attachments+group.adjuntoKey);
   continue;
  }
  check(group.grupoPago===id&&plain(group.pagoKeys),'group-proof');
  const ids=Object.keys(group.pagoKeys);
  check(Object.entries(payments).every(([k,p])=>p.grupoPago!==id||ids.includes(k)),'group-membership');
  check(Object.entries(payments).every(([k,p])=>p.pagoCuentaGrupo!==id||ids.includes(k)),'shared-group');
  check(ids.length>0&&ids.length===group.cantidadImputaciones&&ids.every(k=>group.pagoKeys[k]===true&&
   removed(k)&&payments[k]?.grupoPago===id&&Money.isAmount(payments[k].monto)&&payments[k].monto>0&&
   (!payments[k].moneda||payments[k].moneda==='ARS')),'shared-group');
  check(Money.isAmount(group.monto)&&Money.sum(ids.map(k=>payments[k].monto))===group.monto,'group-amount');
  if(group.adjuntoKey){check(key(group.adjuntoKey),'attachment');touched.add(attachments+group.adjuntoKey);}
  patch[base+'cobros_grupos/'+id]=null;
 }
 // Una venta histórica puede seguir resolviendo un comprobante sin fila global.
 // La posición de una lista no es la clave del pago.
 const deleting=new Set(sales);
 for(const [saleKey,sale]of Object.entries(raw[base+'ventas'])){
  if(deleting.has(saleKey)||sale.pagos==null)continue;
  const list=Array.isArray(sale.pagos);
  check(list||plain(sale.pagos),'payment-history');
  for(const [id,row]of Object.entries(sale.pagos)){
   if(row==null)continue;
   check(plain(row),'payment-history');
   references(retained,row,[row.fbKey,list?null:id]);
   for(const group of [row.grupoPago,row.pagoCuentaGrupo])
    check(!groupsUsed.has(group),'shared-group');
  }
 }
 for(const path of touched){
  const [root,domain,id]=path.split('/');
  if(!retained.has(path)&&Object.hasOwn(raw[root+'/'+domain],id))patch[path]=null;
 }
}
async function build({raw,actor,operation,databaseId,cutId}){
 validate(raw);
 const {target,reverseSales}=operation;
 check(plain(target)&&Array.isArray(reverseSales)&&reverseSales.every(key)&&new Set(reverseSales).size===reverseSales.length,'target');
 const single=target.scope==='venta';
 if(single)check(key(target.saleKey)&&same(target,{scope:'venta',saleKey:target.saleKey}),'sale-target');
 else check(actor.canDeleteClient&&key(target.groupKey)&&['domicilio','grupo'].includes(target.scope),'client-target');
 const members=single?[]:raw[base+'clientes_unificados'][target.groupKey]?.legacyFbKeys;
 check(Array.isArray(members),'members');
 const owners=target.scope==='grupo'?members:[target.clientKey];
 const sales=single?[target.saleKey]:Object.entries(raw[base+'ventas']).filter(([,s])=>
  refs(s,fields).some(k=>owners.includes(k))).map(([k])=>k).sort();
 check(reverseSales.every(k=>sales.includes(k)),'reversal-scope');
 const patch={};
 for(const id of sales){
  const changes=await salePlan(raw,id,operation,actor,reverseSales.includes(id));
  for(const [path,value]of Object.entries(changes)){
   check(!Object.hasOwn(patch,path),'shared-dependency');
   patch[path]=value;
  }
 }
 if(sales.length)documents(raw,patch,sales);
 Object.assign(patch,historyDelta(raw,patch));
 const provisional=apply(raw,patch);
 let finish=()=>({});
 let counts={clientes:0,domicilios:0,credenciales:0};
 if(!single){
  const planner=Scope.create(),{canDeleteSale,canDeleteOT,...clientActor}=actor;
  const remaining=active(provisional);
  const originals=Object.fromEntries(Scope.roots.map(k=>[k,remaining[k]]));
  const context={actor:clientActor,target,snapshot:{databaseId,cutId,exhaustive:true,originals}};
  const handle=planner.prepare(context);counts={...handle.counts};
  finish=backup=>{
   check(backup.databaseId===databaseId&&backup.cutId===cutId&&backup.id===operation.id&&
    same(backup.raw,raw),'backup-source');
   const restored=active(apply(backup.raw,patch));
   const supplied=Object.fromEntries(Scope.roots.map(k=>[k,restored[k]]));
   const snapshot={databaseId,cutId,exhaustive:true,originals:supplied};
   const scoped=planner.decide(handle,{actor:clientActor,target,snapshot},{
    databaseId,cutId,backupId:backup.id,verified:true,sourceHash:digest(snapshot)});
   return sales.length?scoped:{...scoped,...historyDelta(raw,scoped)};
  };
 }
 const stock=Object.entries(patch).filter(([p])=>p.startsWith(base+'inventario_operativo/')).map(([p,after])=>{
  const productKey=p.split('/').at(-1),before=raw[base+'inventario_operativo'][productKey];
  return {productKey,previous:digest(before),next:digest(after),general:after.general-before.general};
 });
 for(const domain of ['ventas','pagos','ordenes_trabajo','agenda','presupuestos','cobros_grupos','cobros_adjuntos','cobros_cuenta_adjuntos'])
  counts[domain]=Object.keys(patch).filter(p=>p.startsWith(base+domain+'/')).length;
 return {counts,stock,patch,finish};
}
module.exports={build,project,apply,rights,check,roots};
