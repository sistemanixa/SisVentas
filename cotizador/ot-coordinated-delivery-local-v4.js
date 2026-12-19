'use strict';
// Adaptador exclusivamente local. Sin router, SDK ni selección automática de transporte.
const {createLaborGuard,digest,child,parts,put}=require('./labor-guard');
const {createOTDelivery}=require('./ot-delivery');
const Policy=require('./ot-lifecycle-policy');
const {closed}=require('./ot-lifecycle-model');
const {key}=require('./ot-delivery-model');
const Joint=require('./ot-joint-commit-v4');
const Adapter=require('../js/core/stock-clean-ot-adapter.v1');
const Graph=require('./sale-delete-target-index');
const Financial=require('./sale-financial-dependencies-model');
const stock='sisventas/inventario_operativo/';
function check(ok,reason){
 if(!ok)throw Object.assign(Error('Revisá la entrega coordinada de OT.'),{code:'SV_OT_COORDINATED_REVIEW',reason});
}
// Estas operaciones no regeneran la venta ni sus importes. Si las copias
// consultadas no convergen, no confirmar stock sobre ese estado.
async function saleEvidence(scope,saleKey,sale,history){
 const names=['sv_client_history/v1/sources/ventas/'+saleKey,
  'sv_client_accounts/v1/sources/sales/'+saleKey,'sv_commercial_pages/v1/records/sales/'+saleKey];
 for(const root of [Financial.ROOT,Graph.FINANCIAL_ROOT])names.push(root+'/coverage',root+'/sales/'+saleKey);
 const [source,account,page,coverage,record,mirrorCoverage,mirror]=await Promise.all(names.map(scope.get));
 const row=source?.row;
 check(row?.domain==='ventas'&&row.key===saleKey&&row.generation===history.generation&&
  Number.isSafeInteger(row.revision)&&row.revision>0&&row.revision<=history.revision&&
  account?.key===saleKey&&account.public?.key===saleKey&&page?.key===saleKey&&
  row.accountId&&row.accountId===account.accountId,'sale-identity');
 for(const k of ['totalCents','paidCents','balanceCents']){
  check(Number.isSafeInteger(row[k])&&row[k]===account.public[k]&&row[k]===page[k],'sale-balance');
 }
 const hash=Financial.sourceDigest(sale);
 for(const [state,entry] of [[coverage,record],[mirrorCoverage,mirror]]){
  const {generation}=Financial.validateCoverage(state);
  check(entry?.sourceHash===hash&&entry.generation===generation,'sale-source');
 }
}
// Las hojas se obtienen del plan recalculado. Los proyectores conservan la
// autoridad sobre el resultado completo, los índices y el comprobante.
function deliveryLeaves(patch,expected,originals){
 const wire={...patch},rows=new Map();
 for(const [p,v] of Object.entries(expected)){
  if(!p.startsWith('sisventas/'))continue;
  const keys=parts(p);
  const depth=['listados_resumen','compras_resumen'].includes(keys[1])?4:3;
  const root=keys.slice(0,depth).join('/');
  check(keys.length>depth&&Object.hasOwn(originals,root)&&Object.hasOwn(patch,root)&&!Object.hasOwn(patch,p),'wire');
  const old=rows.has(root)?rows.get(root):originals[root];
  const suffix=keys.slice(depth);
  const prior=child(old,suffix);
  if(Financial.sourceDigest(prior)===Financial.sourceDigest(v)){
   rows.set(root,old);
   continue;
  }
  if(suffix.length===1&&suffix[0]==='audit'){
   const prefix=prior??[];
   check(Array.isArray(prefix)&&Array.isArray(v)&&v.length===prefix.length+1&&
    digest(prefix)===digest(v.slice(0,-1)),'wire-audit');
   wire[p+'/'+prefix.length]=structuredClone(v.at(-1));
   rows.set(root,put(old,[...suffix,String(prefix.length)],v.at(-1)));
  }else{
   wire[p]=structuredClone(v);
   rows.set(root,put(old,suffix,v));
  }
 }
 for(const [root,value] of rows){
  check(Financial.sourceDigest(value)===Financial.sourceDigest(patch[root]),'wire-parity');
  delete wire[root];
 }
 check(rows.size>=4&&!Object.keys(wire).some(p=>p.startsWith('sisventas/')&&!Object.hasOwn(expected,p)&&
  !Object.hasOwn(expected,p.slice(0,p.lastIndexOf('/')))),'wire-empty');
 return wire;
}
function create({mode,store,session,isService,leafWire=false,exactTrial=false}){
 check(exactTrial===false||exactTrial===true&&leafWire===true,'exact-host');
 check(mode==='v4-fictional'&&store?.kind===mode&&typeof session==='function'&&typeof isService==='function'&&
  typeof store.commitWithBackup==='function'&&typeof store.readBackup==='function','host');
 async function run(request,resolveOnly){
  const body=structuredClone(request),identity=session();
  check(identity?.uid&&identity.uid===identity.claims?.uid&&!identity.viewing&&!identity.impersonating&&key(identity.uid),'session');
  const sessionHash=digest(identity.claims);
  const {uid}=identity,{kind,operationId,otKey,cutId,lines}=body;
  check(kind==='delivery'&&key(operationId)&&key(otKey)&&key(cutId)&&Array.isArray(lines)&&lines.length&&lines.length<=100&&
   Object.keys(body).sort().join(',')==='at,cutId,expectedRevision,hash,kind,lines,operationId,otKey','input');
  const path='sisventas/ordenes_trabajo/'+otKey;
  const current=()=>check(session()===identity&&!identity.viewing&&!identity.impersonating&&
   digest(identity.claims)===sessionHash&&identity.uid===uid&&(!identity.realUid||identity.realUid===uid)&&identity.claims?.uid===uid&&!identity.claims.svPasswordChangeRequired,'session');
  const read=p=>store.read(p);
  const auth=async()=>{
   current();
   const profile=await read('sv_chat_roles/'+uid);
   check(key(profile?.rol),'profile');
   const cfg=await read('sv_permisos/'+profile.rol),access=Policy.authority(profile,cfg,kind);
   const reset=await read('sv_access_resets/'+uid);
   check(!reset?.required&&(reset?.version??null)===(identity.claims.svAccessVersion??null)&&
    Number.isSafeInteger(access.permissionRevision)&&access.permissionRevision>=0,'access');
   if(lines.some(l=>l?.undoDelivery))check(access.role==='admin','undo');
   return access;
  };
  const access=await auth();
  const checkCut=async()=>{
   const marker=await read('sisventas/config/stockFlow');
   check(marker?.schema===1&&marker.ready===true&&marker.cutId===cutId,'cut');
  };
  await checkCut();
  const protocol=createOTDelivery({store,enabled:true,commercialPages:true});
  const ready=await protocol.available(identity,{otKey});
  const initial=await store.readAsUser(path,identity),saleKey=initial?.ventaFbKey;
  check(key(saleKey)&&ready.expectedOTHash===digest(initial),'source');
  const actor={uid,claims:identity.claims,mode:'user',...access,opId:operationId,operation:'ot-lifecycle',
   transportDigest:digest({operation:'coordinated-delivery-v4',uid,body}),requiresClientHistory:true,
   otLifecycle:Policy.issue({uid,otKey,saleKey,operationId,kind,...access})};
  let expected,backup,originalsByPath;
  const port=Object.create(store);
  // Sólo ensayo. Capturar lo leído por los proyectores bajo exclusión,
  // incluidos los resultados nulos. Nunca aceptar OLD en el pedido del usuario.
  const observed=new Map();
  function record(p,v){
   check(v!==undefined&&(!observed.has(p)||digest(observed.get(p))===digest(v)),'changed-old');
   if(!observed.has(p))observed.set(p,structuredClone(v));
   return v;
  }
  if(exactTrial){
   port.read=async p=>record(p,await store.read(p));
   port.readAsUser=async(p,user)=>record(p,await store.readAsUser(p,user));
  }
  port.commit=async(patch,lease,writer)=>{
   current();
   check(expected&&backup&&writer.clientHistoryWriterVersion===1&&writer.saleDeleteRelationsWriterVersion===1&&
    writer.clientAccountsWriterVersion===1&&patch[Graph.recordPath(path)],'derived');
   // Los dos proyectores generan sus propias revisiones. Comparar cada hoja del plan aprobado.
   for(const [p,v]of Object.entries(expected)){
    let prefix=p;
    while(!Object.hasOwn(patch,prefix)&&prefix.includes('/'))prefix=prefix.slice(0,prefix.lastIndexOf('/'));
    check(Object.hasOwn(patch,prefix),'missing:'+p);
    const actual=prefix===p?patch[p]:child(patch[prefix],parts(p.slice(prefix.length+1)));
    check(digest(actual)===digest(v),'parity:'+p);
   }
   const wire=leafWire===true?deliveryLeaves(patch,expected,originalsByPath):patch;
   if(exactTrial){
    for(const [p,v] of Object.entries(originalsByPath))record(p,v);
    const missing=new Set(['sv_labor_guard','sv_labor_receipts/'+operationId,'sv_labor_config',
     'sv_operational_read_config','sv_record_list_config','sv_commercial_pages_config','sv_commercial_pages/v1/coverage']);
    for(const p of Object.keys(wire)){
     let root=p;
     while(!observed.has(root)&&root.includes('/'))root=root.slice(0,root.lastIndexOf('/'));
     if(!observed.has(root))missing.add(p);
    }
    const extra=[...missing].filter(p=>!observed.has(p));
    for(let i=0;i<extra.length;i+=6)await Promise.all(extra.slice(i,i+6).map(port.read));
    current();
    check(digest(observed.get('sv_labor_guard'))===digest(lease)&&observed.get('sv_labor_receipts/'+operationId)===null,'lease');
    const frame=structuredClone({schema:1,purpose:lines[0]?.undoDelivery?'undoDelivery':'delivery',
     actorUid:uid,role:access.role,permissionRevision:access.permissionRevision,accessVersion:identity.claims.svAccessVersion??null,
     operationId,cutId,otKey,lease,preconditions:Object.fromEntries(observed),patch:wire});
    frame.frameHash=digest(frame);
    return store.commitWithBackup(wire,lease,writer,backup,current,frame);
   }
   await store.commitWithBackup(wire,lease,writer,backup,current);
  };
  const guard=createLaborGuard({store:port,operationalSummaries:true,commercialPages:true,clientAccounts:true,
   clientHistory:true,saleFinancialDependencies:true,saleDeleteRelations:true});
  async function receipt(){
   const saved=await read('sv_labor_receipts/'+operationId);
   if(!saved)return null;
   check(saved.actorUid===uid&&saved.digest===actor.transportDigest&&saved.result?.operationId===operationId,'receipt');
   return saved.result;
  }
  const binding={role:access.role,permissionRevision:access.permissionRevision,permissionDigest:access.permissionDigest,
   accessVersion:identity.claims.svAccessVersion??null,otKey,saleKey};
  const result=resolveOnly?await receipt():await guard.run(actor,async scope=>{
   const before=await scope.getAsUser(path);
   check(digest(before)===digest(initial),'stale');
   const directory=await scope.get('sv_chat_directorio/'+uid);
   check(typeof directory?.nombre==='string'&&directory.nombre.trim(),'directory');
   const sale=await scope.get('sisventas/ventas/'+saleKey);
   check(sale&&Number.isSafeInteger(before.stockFlowRevision)&&before.stockFlowRevision>=0,'sale');
   require('./ot-stock-origin-v4').verify(before,sale);
   const history=await scope.get('sv_client_history/v1/state');
   await saleEvidence(scope,saleKey,sale,history);
   const source=await scope.get('sv_client_history/v1/sources/ordenes_trabajo/'+otKey);
   check(source?.row?.saleKey===saleKey&&source.row.key===otKey&&source.row.generation===history.generation&&
    Number.isSafeInteger(source.row.revision)&&source.row.revision>0&&source.row.revision<=history.revision&&source.row.domain==='ordenes_trabajo','history');
   for(const index of ['sisventas/listados_resumen/ordenes_trabajo','sisventas/compras_resumen/inventario_operativo']){
    const coverage=await scope.get(index+'/_svCoverage');
    check(coverage?.ready===true&&coverage.schema===1&&Number.isSafeInteger(coverage.baselineCount)&&
     coverage.baselineCount>=0&&/^[a-f0-9]{64}$/.test(coverage.sourceHash),'coverage');
   }
   const planner=Joint.create({Adapter,isService,readFresh:scope.get,
    authenticatedActor:async()=>({uid,...access,name:directory.nombre,accessVersion:identity.claims.svAccessVersion??null}),
    authorize:async({original})=>({allowed:digest(original)===digest(before),closed:closed(original)}),
    atomicCommit:async({patch,preconditions})=>{
     check(!expected,'duplicate');
     expected=patch;
     originalsByPath=preconditions;
     const originals={},delta={};
     for(const [p,value]of Object.entries(patch)){
      if(!(p.startsWith(path+'/')||p.startsWith(stock)))continue;
      const root=p.split('/').slice(0,3).join('/');
      check(Object.hasOwn(preconditions,root),'original');
      originals[root]=preconditions[root];
      if(!/\/(_svListRevision|_svListOperation|_svReadRevision|_svReadOperation)$/.test(p))delta[p]=value;
     }
     backup={uid,operationId,cutId,requestHash:actor.transportDigest,originals};
     if(exactTrial)backup.binding=binding;
     await scope.update(delta);
     scope.beforeCommit(async({readFresh,readFreshAsUser})=>{
      check(digest(await auth())===digest(access)&&digest(await readFreshAsUser(path))===digest(before),'stale');
      for(const [p,v]of Object.entries(preconditions))check(digest(await readFresh(p))===digest(v),'stale');
      check((await protocol.available(identity,{otKey})).expectedOTHash===digest(before),'protocol');
     });
     return {committed:true,operationId};
    }});
   await planner(body);
   check(backup,'plan');
   return {operationId,committed:true,backupHash:digest(backup)};
  });
  check(digest(await auth())===digest(access),'authority');
  await checkCut();
  if(resolveOnly&&!result){current();return {operationId,committed:false,status:'unconfirmed'};}
  check(digest(await receipt())===digest(result),'receipt');
  const archived=await store.readBackup(operationId);
  check(result.operationId===operationId&&result.committed===true&&archived?.requestHash===actor.transportDigest&&
   archived.uid===uid&&digest(archived)===result.backupHash,'backup');
  if(exactTrial||archived.binding)check(digest(archived.binding)===digest(binding),'binding');
  current();return result;
 }
 return Object.freeze({execute:body=>run(body,false),resolve:body=>run(body,true)});
}
module.exports={create};
