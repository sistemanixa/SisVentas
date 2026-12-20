'use strict';
// Exclusivo para la semilla demoSites sin ventas propias. No recibe destinos del cliente.
const {DatabaseSync}=require('node:sqlite');
const {randomUUID}=require('node:crypto');
const {isDeepStrictEqual:same}=require('node:util');
const Store=require('../../cotizador/purchase-receipt-sqlite-v4');
const DB=require('./oc-integral-sqlite.cjs');
const Plan=require('../../cotizador/local-admin-delete-plan-v4');
const Directory=require('../../cotizador/client-account-directory');
const {target,checkOwners}=require('./f4-group-contract.cjs');
const {child,digest}=require('../../cotizador/labor-guard');
const check=x=>{if(!x)throw Error('F4_POINT_REVIEW');};
const valid='_local_f4/valid',slot='_local_f4/plan/demoSites';
const backup=id=>'_local_f4/backups/'+digest(id),receipt=id=>'sv_labor_receipts/'+id;
const get=(tree,p)=>child(tree,p.split('/'));
function rights(read,actor){
 check(actor.uid==='u'&&actor.authUid==='u'&&actor.sessionId&&!actor.viewing&&!actor.impersonating&&!actor.passwordChangeRequired);
 const profile=read('sv_chat_roles/u'),reset=read('sv_access_resets/u'),cfg=read('sv_permisos/admin');
 check(profile?.activo===true&&profile.rol==='admin'&&reset?.version===1&&actor.accessVersion===1&&!reset.required);
 check(cfg.indiceVersion===2&&cfg.acciones.clientes.eliminar===true&&cfg.acciones.ventas.crear===true&&cfg.acciones.presupuestos.editar===true);
 for(const m of ['clientes','venta','presupuesto'])check(cfg.indiceModulos[m]===true&&!cfg.bloqueados?.[m]&&!Object.values(cfg.bloqueados||{}).includes(m));
 return {stamp:digest([profile,reset,cfg,actor]),permissionRevision:cfg.indiceRevision};
}
// Sólo al crear una base nueva. No se reconstruye cobertura desde lecturas incompletas.
async function planFor({kind,initial,session}){
 check(kind==='v4-fictional'&&!initial._local_f4&&!initial.sv_labor_guard);
 const data=structuredClone(initial),read=p=>get(data,p);
 check(read('sisventas/config/stockFlow/ready')===true&&read('sisventas/config/stockFlow/cutId')==='fixture-cut');
 const authority=rights(read,session());
 const actor=Plan.rights({uid:'u',role:'admin',permissionRevision:authority.permissionRevision,impersonating:false,canDeleteClient:true});
 for(const p of ['sv_client_accounts_config','sv_client_history_config','sv_labor_config','sv_client_history/v1/state',
  'sv_sale_financial_dependencies/v1/coverage','sv_sale_delete_relations/v1/coverage','sv_sale_delete_relations/config'])check(read(p)?.ready===true);
 check(read('sv_sale_financial_dependencies/v1/coverage').unresolved===0);
 const raw=Object.fromEntries(Plan.roots.map(p=>[p,read(p)??{}]));
 checkOwners(raw);
 const id=randomUUID(),cutId=randomUUID(),args={databaseId:DB.base,cutId};
 const plan=await Plan.build({...args,raw,actor,operation:{id,target,reverseSales:[]}});
 check(!Object.keys(plan.patch).length&&plan.counts.clientes===3&&plan.counts.credenciales===3);
 const patch=plan.finish({...args,id,raw:structuredClone(raw)});
 const directory=r=>Directory.prepare({clients:r['sisventas/clientes'],index:r['sisventas/clientes_unificados_indice'],structures:r['sisventas/clientes_unificados']});
 const before=directory(raw),after=directory(Plan.apply(raw,patch));
 for(const p of new Set([...Object.keys(before),...Object.keys(after)])){
  check(same(read(p),before[p]));
  if(!Object.hasOwn(after,p))patch[p]=null;
  else check(same(after[p],before[p]));
 }
 const old={};
 for(const [p,v] of Object.entries(patch)){
  check(v===null&&read(p)!=null&&/^(sisventas\/(clientes|clientes_unificados|clientes_unificados_indice|credenciales|credencialesPorCliente)\/[^/]+|sv_client_accounts\/v1\/.+)$/.test(p));
  old[p]=read(p);
 }
 const planRow={id,cutId,authority,target,counts:plan.counts,source:digest(raw),beforeHash:digest(old),paths:Object.keys(old).sort()};
 return {...planRow,seedHash:digest(initial)};
}
function addGroup(initial){
 const s=structuredClone(initial),raw=s.sisventas;
 check(!s.sv_chat_roles.u&&!s.sv_access_resets.u&&!s.sv_permisos.admin&&!s.sv_labor_config);
 check(!raw.clientes&&!raw.clientes_unificados&&!raw.clientes_unificados_indice&&!raw.credenciales&&!raw.credencialesPorCliente);
 s.sv_chat_roles.u={activo:true,rol:'admin'};
 s.sv_access_resets.u={version:1,required:false};
 s.sv_permisos.admin={indiceVersion:2,indiceRevision:1,indiceModulos:{clientes:true,venta:true,presupuesto:true},
  acciones:{clientes:{eliminar:true},ventas:{crear:true},presupuestos:{editar:true}}};
 s.sv_labor_config={ready:true,schema:1};
 const members=['demoMain','demoSecond','demoKeep'];
 const group={esquema:1,nombre:'Grupo',principalLegacyFbKey:'demoMain',legacyFbKeys:members,cantidadSedes:3,sedes:{}};
 raw.clientes={};raw.clientes_unificados_indice={};raw.clientes_unificados={demoSites:group};
 for(const k of members){
  const id=k==='demoSecond'?'102':k,sedeKey='sede_'+k;
  raw.clientes[k]={id,activo:false,activoRevision:2,nombre:'Grupo',dir:k,direccion:k,...(k==='demoMain'?{}:{clientePrincipalFbKey:'demoMain'})};
  raw.clientes_unificados_indice[k]={clienteKey:'demoSites',sedeKey};
  group.sedes[sedeKey]={legacyFbKey:k,legacyId:id,activo:false,direccion:k};
 }
 const marker=(owner,count)=>({owner,count,exclusive:true,revision:'a'.repeat(64)});
 raw.credencialesPorCliente={demoMain:marker('demoMain',1)};
 raw.credenciales={'102':marker('demoSecond',2)};
 const directory=Directory.prepare({clients:raw.clientes,index:raw.clientes_unificados_indice,structures:raw.clientes_unificados});
 for(const p of Object.keys(directory))check(get(s,p)===null);

 initial.sv_chat_roles.u=s.sv_chat_roles.u;
 initial.sv_access_resets.u=s.sv_access_resets.u;
 initial.sv_permisos.admin=s.sv_permisos.admin;
 initial.sv_labor_config=s.sv_labor_config;
 for(const k of ['clientes','clientes_unificados','clientes_unificados_indice','credenciales','credencialesPorCliente'])initial.sisventas[k]=raw[k];
 require('./labor-ui-flow.cjs').apply(initial,directory);
 return initial;
}
// Sólo instalación: compara en SQLite la semilla del anfitrión sin traer registros.
// Los disparadores conservan nombres de destinos escritos, nunca sus valores.
function installFence(file,data){
 const db=new DatabaseSync(file);
 try{
  db.exec('BEGIN IMMEDIATE; CREATE TEMP TABLE expected(path TEXT PRIMARY KEY,value TEXT)');
  const insert=db.prepare('INSERT INTO expected VALUES(?,?)');
  function flatten(p,v){
   const nested=v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length;
   insert.run(p,nested?'{}':JSON.stringify(v));
   if(nested)for(const [k,x] of Object.entries(v))flatten(p+'/'+k,x);
  }
  for(const [k,x] of Object.entries(data))flatten(k,x);
  check(!db.prepare('SELECT 1 FROM (SELECT path,value FROM oc_data EXCEPT SELECT path,value FROM expected) LIMIT 1').get());
  check(!db.prepare('SELECT 1 FROM (SELECT path,value FROM expected EXCEPT SELECT path,value FROM oc_data) LIMIT 1').get());
  db.exec('CREATE TABLE f4_delta(path TEXT PRIMARY KEY);CREATE TABLE f4_epoch(n INTEGER);INSERT INTO f4_epoch VALUES(0)');
  for(const action of ['INSERT','UPDATE','DELETE']){
   const row=action==='DELETE'?'OLD':'NEW';
   db.exec("CREATE TRIGGER f4_"+action+" AFTER "+action+" ON oc_data WHEN "+row+".path NOT GLOB '_local_f4*' BEGIN "+
    "UPDATE f4_epoch SET n=n+1; INSERT OR IGNORE INTO f4_delta VALUES("+row+".path); UPDATE oc_data SET value='false' WHERE path='_local_f4/valid' AND value='true'; END");
  }
  db.exec('COMMIT');
 }finally{db.close();}
}
function epoch(file){
 const db=new DatabaseSync(file,{readOnly:true});
 try{return db.prepare('SELECT n FROM f4_epoch').get().n;}
 finally{db.close();}
}
// Sólo nombres de registros modificados desde la siembra. Cualquier otro
// dominio con dependencias del plan exige una revisión nueva fuera de este ensayo.
function delta(file){
 const db=new DatabaseSync(file,{readOnly:true});
 try{
  const roots=[...Plan.roots,'sv_client_accounts/v1/directory','sv_chat_roles','sv_permisos','sv_access_resets'];
  const sql="WITH roots(p) AS (SELECT value FROM json_each(?)), names AS "+
   "(SELECT p,substr(path,length(p)+2) AS suffix FROM roots JOIN f4_delta ON path GLOB p||'/*') "+
   "SELECT DISTINCT p||'/'||substr(suffix,1,instr(suffix||'/','/')-1) AS path FROM names LIMIT 17";
  const points=db.prepare(sql).all(JSON.stringify(roots)).map(x=>x.path);
  check(points.length<=16);
  return points;
 }finally{db.close();}
}
function changed(file){
 const db=new DatabaseSync(file,{readOnly:true});
 try{return db.prepare('SELECT path FROM f4_delta').all().map(x=>x.path);}
 finally{db.close();}
}
async function install({file,kind,initial,session,storeFactory=Store.open}){
 const data=structuredClone(initial),row=await planFor({kind,initial:data,session});
 const store=storeFactory(file,DB.base);
 try{
  installFence(file,data);
  store.atomic(tx=>{
   check(!changed(file).length&&tx.read(slot)===null);
   tx.write(slot,JSON.stringify(row));tx.write(valid,true);
  });
 }finally{store.close();}
}
async function seed(options){
 const fs=require('node:fs');
 check(options.kind==='v4-fictional');
 fs.closeSync(fs.openSync(options.file,'wx',0o600));
 DB.open(options.file,options.initial).close();
 await install(options);
}
function open({kind,file,session,observe=()=>{},checkpoint=()=>{},storeFactory=Store.open,initial,readOC}){
 check(kind==='v4-fictional');
 const store=storeFactory(file,DB.base),actor=structuredClone(session());
 function read(v){return p=>{observe(p);return v.read(p);};}
 function live(point,stamp){
  check(same(actor,session())&&same(rights(point,actor),stamp)&&same(actor,session()));
 }
 function snapshot(fn){
  const v=store.snapshot();
  try{return fn(v,read(v));}finally{v.close();}
 }
 function prepared(point){
  check(point(valid)===true&&!point('sv_labor_guard'));
  const row=JSON.parse(point(slot));
  check(same(row.target,target)&&row.paths.every(p=>/^(sisventas\/(clientes|clientes_unificados|clientes_unificados_indice|credenciales|credencialesPorCliente)\/[^/]+|sv_client_accounts\/v1\/.+)$/.test(p)));
  live(point,row.authority);
  const {id,counts,cutId}=row;
  return {row,review:{id,counts,cutId,target,reviewHash:digest(row)}};
 }
 function proof(v,point,t){
  check(typeof t?.id==='string'&&/^[a-f0-9-]{36}$/.test(t.id)&&same(actor,session()));
  const authority=rights(point,actor);
  const ack=v.one(t.id);
  if(!ack)return null;
  const saved=JSON.parse(point(backup(t.id))),r=point(receipt(t.id));
  check(saved&&r&&ack.hash===digest(saved)&&ack.receiptHash===digest(r)&&ack.operationId===t.id);
  check(same(saved.review,t)&&digest(saved.row)===t.reviewHash&&saved.row.id===t.id&&digest(saved.old)===saved.row.beforeHash);
  check(r.actorUid===actor.uid&&r.digest===t.reviewHash&&r.result.backupHash===ack.hash&&r.result.id===t.id);
  check(same(authority,saved.row.authority));live(point,saved.row.authority);
  return {status:'committed',id:t.id,reviewHash:t.reviewHash,cutId:r.result.cutId,backupHash:ack.hash,receiptHash:ack.receiptHash};
 }
 const preview=()=>snapshot((v,p)=>prepared(p).review);
 const resolve=t=>snapshot((v,p)=>{
  const result=proof(v,p,t);
  check(result);return result;
 });
 function confirm(ticket){
  const t=structuredClone(ticket);
  const result=store.atomic(tx=>{
   const point=read(tx),prior=proof(tx,point,t);
   if(prior)return prior;
   const {review,row}=prepared(point);
   check(same(t,review)&&!point(receipt(t.id))&&!point(backup(t.id)));
   const old=Object.fromEntries(row.paths.map(p=>[p,point(p)]));
   check(digest(old)===row.beforeHash);
   const saved={review,row,old},hash=digest(saved),cutId=randomUUID();
   const r={actorUid:actor.uid,digest:t.reviewHash,confirmedAt:Date.now(),fence:randomUUID(),result:{id:t.id,cutId,backupHash:hash}};
   tx.write(backup(t.id),JSON.stringify(saved));
   for(const p of row.paths)tx.write(p,null);
   tx.write(receipt(t.id),r);
   tx.insert({operationId:t.id,hash,receiptHash:digest(r)});
   checkpoint('staged');
   check(point(valid)===false&&row.paths.every(p=>point(p)===null));
   return proof(tx,point,t);
  });
  checkpoint('committed');
  return result;
 }
 async function refreshPrepared({receiptId}={}){
  const version=epoch(file),data=structuredClone(initial),seedHash=digest(data);
  const points=delta(file);
  const prior=snapshot((v,p)=>{
   const row=JSON.parse(p(slot));
   live(p,row.authority);
   check(p(valid)===false&&!v.one(row.id)&&!p('sv_labor_guard')&&(row.originalSeed??row.seedHash)===seedHash);
   for(const kind of ['prepare-sale','save-materials','confirm']){
    const id='f8-fixture-'+kind,ack=v.one(id),r=p('sv_purchase_receipts/'+id);
    check(ack?.operationId===id&&ack.kind===kind&&ack.committed&&r?.operationId===id&&r.committed&&r.actorUid===actor.uid&&digest(r)===ack.proof);
   }
   return row;
  });
  const allowed=new Set(['sisventas/inventario_operativo/p0','sisventas/ventas/s','sisventas/listas_materiales/venta_s']);
  let sealed;
  if(receiptId!==undefined){
   check(receiptId==='receipt01'&&typeof readOC==='function');
   const result=await readOC(receiptId);
   sealed=result.backup;
   const {frame}=sealed;
   check(frame.operationId===receiptId&&frame.actorUid===actor.uid&&frame.purpose==='receipt'&&result.receipt.result.committed===true);
   allowed.add(receipt(frame.lease.opId));

  }
  snapshot((v,p)=>{
   live(p,prior.authority);
   const keys=p('sisventas/ventas/s').ordenesCompraIds;
   check(keys.length===1&&/^plan_local_[a-f0-9]+$/.test(keys[0]));
   allowed.add('sisventas/ordenes/'+keys[0]);
   if(sealed){
    check(sealed.frame.orderKey===keys[0]&&v.one(receiptId)?.hash===digest(sealed));
    const {wire}=require('./v4-oc-lease-local.cjs');
    for(const [path,value] of Object.entries(sealed.frame.patch)){
     check(path==='sv_labor_guard'||path.includes('/')||/^sv_[a-z_]+_config$/.test(path));
     check(same(wire(p(path)),wire(value)));
    }
   }
   const patch={};
   for(const path of points){check(allowed.has(path));patch[path]=p(path);}
   require('./labor-ui-flow.cjs').apply(data,patch);
   for(const path of ['sv_client_accounts_config','sv_client_history_config','sv_labor_config','sv_sale_delete_relations/config',
    'sv_client_history/v1/state','sisventas/config/stockFlow'])
    check(same(p(path),get(data,path)));
   for(const model of [require('../../cotizador/sale-delete-target-index'),require('../../cotizador/sale-financial-dependencies-model')]){
    const path=model.ROOT+'/coverage',old=get(data,path),fresh=model.validateCoverage(p(path));
    check(fresh.generation===old.generation&&fresh.revision>=old.revision);
    data[path.split('/')[0]].v1.coverage=fresh;
   }
  });
  const G=require('../../cotizador/sale-delete-target-index'),F=require('../../cotizador/sale-financial-dependencies-model');
  for(const model of [G,F]){
   const path=model.ROOT+'/coverage',actual=get(data,path);
   const sources=model===G?Object.fromEntries(G.roots.map(k=>[k,get(data,k)])):
    Object.fromEntries(['ventas',...F.domains].map(k=>[k,(k==='sv_commission_generation'?data[k]:data.sisventas[k])||{}]));
   const generated=await model.prepare(sources,{generation:actual.generation});
   check(same({...generated.patch[path],revision:actual.revision},actual));
  }
  const next=await planFor({kind,initial:data,session});
  next.originalSeed=seedHash;
  return store.atomic(tx=>{
   const point=read(tx);
   check(epoch(file)===version&&point(valid)===false&&same(JSON.parse(point(slot)),prior)&&!tx.one(prior.id));
   live(point,prior.authority);
   tx.write(slot,JSON.stringify(next));tx.write(valid,true);
   return prepared(point).review;
  });
 }
 async function refresh(input){
  const patch=structuredClone(input.patch);
  snapshot((v,p)=>{
   const prior=JSON.parse(p(slot));
   live(p,prior.authority);
   check(p(valid)===false&&!v.one(prior.id));
  });
  const entries=Object.entries(patch),receipts=entries.filter(([p])=>p.startsWith('sv_labor_receipts/'));
  check(receipts.length===1&&typeof readOC==='function');
  const [rp,r]=receipts[0],id=r.result.operationId;
  check(typeof id==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(id));
  const {backup:sealed,receipt:ack}=await readOC(id);
  const {frame}=sealed;
  check(frame.operationId===id&&frame.purpose==='receipt'&&same(frame.patch,patch)&&same(ack,r)&&rp===receipt(frame.lease.opId));
  const {wire}=require('./v4-oc-lease-local.cjs');
  const data=structuredClone(initial),seedHash=digest(data);
  require('./labor-ui-flow.cjs').apply(data,patch);
  const next=await planFor({kind,initial:wire(data),session});
  const ocSlot='_local_oc/backups/'+digest(id);
  return store.atomic(tx=>{
   const point=read(tx),prior=JSON.parse(point(slot));
   check(prior.seedHash===seedHash&&point(valid)===false&&!point('sv_labor_guard')&&!tx.one(prior.id));
   live(point,prior.authority);
   check(same(prior.authority,next.authority)&&tx.one(id)?.hash===digest(sealed)&&same(JSON.parse(point(ocSlot)),sealed));
   const destinations=[...Object.keys(patch),ocSlot];
   for(const p of changed(file))check(destinations.some(d=>p===d||p.startsWith(d+'/')||d.startsWith(p+'/')));
   for(const [p,v] of entries){
    check(p==='sv_labor_guard'||p.includes('/')||/^sv_[a-z_]+_config$/.test(p));
    check(same(wire(point(p)),wire(v)));
   }
   tx.write(slot,JSON.stringify(next));tx.write(valid,true);
   return prepared(point).review;
  });
 }
 return Object.freeze({preview,resolve,confirm,refresh,refreshPrepared,close:store.close});
}
module.exports={seed,open,install,addGroup};
