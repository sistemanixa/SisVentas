'use strict';
// Local SQLite composition only. No listener, environment flag, or release binding.
const {isDeepStrictEqual:same}=require('node:util');
const {createLaborGuard,digest}=require('./labor-guard');
const {createLaborWriteGateway}=require('./labor-write-gateway');
const {createHandler}=require('./purchase-delete-server');
const {createPurchaseOrderDelete}=require('./purchase-order-delete');
const Policy=require('./purchase-draft-delete-policy');
const Cut=require('./purchase-coordinated-cut-v4');
const History=require('./sale-payment-history-invalidation');
const receiptRoot='sv_labor_receipts/';
const settings=Object.freeze({operationalSummaries:true,commercialPages:true,clientAccounts:true,
 clientHistory:true,saleFinancialDependencies:true,saleDeleteRelations:true,salePaymentHistory:true});

function check(ok,statusCode=409){
 if(!ok)throw Object.assign(Error('No se pudo verificar la operación de Compras.'),{statusCode,code:'OC_HISTORY_REVIEW'});
}

function identity(read,binding,actor){
 const {uid,claims}=actor;
 const role=read('sv_chat_roles/'+uid)?.rol;
 const reset=read('sv_access_resets/'+uid),permissions=read('sv_permisos/'+role);
 check(typeof uid==='string'&&uid.length>0&&uid===binding.uid&&claims?.uid===uid&&role==='admin'&&role===binding.role&&
  Number.isSafeInteger(binding.accessVersion)&&claims.svAccessVersion===binding.accessVersion&&claims.svPasswordChangeRequired!==true&&
  reset?.version===binding.accessVersion&&reset.required!==true&&
  Number.isSafeInteger(binding.permissionRevision)&&permissions?.indiceRevision===binding.permissionRevision&&
  permissions.indiceVersion===2&&permissions.indiceModulos?.ordenes===true&&
  permissions.acciones?.ordenes?.eliminar===true&&!Object.values(permissions.bloqueados||{}).includes('ordenes'),403);
 const marker=read('sisventas/config/stockFlow'),cfg=read('sv_purchase_protocol/config');
 check(marker?.schema===1&&marker.ready===true&&marker.cutId&&marker.cutId===binding.cutId&&
  cfg?.schema===2&&cfg.approvalSchema===2&&cfg.ready===true&&/^demo-[-\w]{8,80}$/.test(binding.sessionId)&&
  cfg.paymentHistorySession===binding.sessionId);
}

function create({salePaymentHistory,store,current,auth,checkRules,readAsUser,allowedOrigins=new Set()}={}){
 if(salePaymentHistory!==true)return null;
 check(store?.databaseId==='synthetic-A'&&typeof store.atomic==='function'&&typeof store.snapshot==='function'&&
  [current,auth?.verifyIdToken,checkRules,readAsUser].every(fn=>typeof fn==='function'));
 return async function handle(req,res){
  const binding=structuredClone(current());
  const view=store.snapshot(),old=new Map();
  let lease,written=false;
  function read(path){
   if(!old.has(path))old.set(path,view.read(path));
   return structuredClone(old.get(path));
  }
  function live(){
   check(binding&&Object.keys(binding).every(k=>['uid','role','permissionRevision','accessVersion','sessionId','cutId'].includes(k))&&
    same(current(),binding),403);
  }
  function verify(tx){
   live();
   for(const [path,value] of old)check(same(tx.read(path),value));
  }
  function proof(reader,id,receipt){
   const ack=reader.one(id);
   check(receipt?ack?.operationId===id&&ack.kind==='purchase-delete-history-v1'&&
    ack.receiptHash===digest(receipt)&&same(binding,ack.binding)&&receipt.actorUid===binding.uid:ack===null);
  }
  const port={
   async read(path){
    const value=read(path);
    if(path.startsWith(receiptRoot)){
     const id=path.slice(receiptRoot.length);
     Cut.requireFreeId(read,id);
     proof(view,id,value);
    }
    return value;
   },
   async readAsUser(path,actor){
    live();
    check(actor.uid===binding.uid&&actor.claims.uid===actor.uid,403);
    const value=await readAsUser(path,actor);
    check(same(read(path),value),403);
    return value;
   },
   async exists(path){return read(path)!==null;},
   // Optimistic local lease. The only writer obtains BEGIN IMMEDIATE at commit
   // and rechecks the complete observed read set and all target preimages.
   async acquire(next){
    live();
    check(!lease&&read('sv_labor_guard')===null&&next.actorUid===binding.uid);
    Cut.requireCut(read,binding.sessionId);
    Cut.requireFreeId(read,next.opId);
    check(read(receiptRoot+next.opId)===null);
    proof(view,next.opId,null);
    lease=structuredClone(next);
   },
   async abort(){lease=null;},
   async commit(patch,nonce,actor){
    check(lease&&same(nonce,lease)&&actor.uid===binding.uid&&patch.sv_labor_guard===null);
    const id=lease.opId,receipt=patch[receiptRoot+id];
    check(receipt?.fence===lease.fence&&receipt.actorUid===binding.uid&&receipt.digest===lease.digest);
    const targets=Object.keys(patch);
    const retired=History.invalidate(patch);
    const saleKeys=Object.keys(retired).map(p=>p.split('/')[3]);
    check(same(Object.fromEntries(Object.entries(patch).filter(([p])=>p.startsWith(History.ROOT+'/'))),retired));
    check(saleKeys.length<=1&&!Object.hasOwn(retired,History.ROOT+'/coverage/ready'));
    if(actor.operation==='resolve'){
     check(targets.length===2&&receipt.result.code==='SV_LABOR_CANCELLED'&&receipt.result.committed===false);
    }else{
     check(['purchase-order-delete','purchase-order-cancel'].includes(actor.operation)&&
      actor.financialAction==='ordenes.eliminar'&&receipt.result.committed===true&&
      targets.includes('sisventas/ordenes/'+actor.input.orderKey));
    }
    for(const path of targets)read(path);
    for(const k of saleKeys){
     const before=read(History.ROOT+'/current/'+k),sale=read('sisventas/ventas/'+k);
     const coverage=read(History.ROOT+'/coverage');
     check(typeof before?.complete==='boolean'&&before.generation===coverage.generation&&before.revision===coverage.revision&&
      sale?.id!=null&&before.saleId===String(sale.id)&&(sale.conversionId??null)===(before.conversionId??null));
    }
    await checkRules();
    store.atomic(tx=>{
     verify(tx);
     proof(tx,id,null);
     check(Date.now()<lease.expiresAt);
     for(const path of targets)tx.write(path,patch[path]);
     for(const [p,value] of Object.entries(retired))check(tx.read(p)===value);
     check(same(tx.read(receiptRoot+id),receipt));
     // Historical evidence of retirement, never a requirement that the current
     // projection remain incomplete after a later authorized reconstruction.
     const evidence=saleKeys.map(k=>({
      key:k,wasComplete:read(History.ROOT+'/current/'+k)?.complete===true,sale:digest(tx.read('sisventas/ventas/'+k)),
      marker:digest(tx.read(History.ROOT+'/current/'+k)),
      coverage:digest(tx.read(History.ROOT+'/coverage'))
     }));
     check(Date.now()<lease.expiresAt);
     live();
     tx.insert({operationId:id,kind:'purchase-delete-history-v1',binding,receiptHash:digest(receipt),
      operation:actor.operation,retired,evidence,patchHash:digest(patch)});
    });
    written=true;
   }
  };
  const guard=createLaborGuard({...settings,store:port});
  const gateway=createLaborWriteGateway({auth,db:{ref:path=>({get:async()=>({val:()=>read(path)})})},guard,store:port,enabled:true});
  async function authorize(req){
   live();
   const actor=await gateway.authorize(req);
   live();
   identity(read,binding,actor);
   return actor;
  }
  async function checked(run){
   const result=await run();
   if(!written)store.atomic(tx=>{
    verify(tx);
    for(const [p,value] of old)if(p.startsWith(receiptRoot))proof(tx,p.slice(receiptRoot.length),value);
   });
   live();
   return result;
  }
  function command(operation){
   const review=Policy.create({operation,runtime:()=>({...settings,coordinated:true,readOnly:false})});
   const api=createPurchaseOrderDelete({operation,review,guard,authorize,store:port,enabled:true});
   return {capability:()=>checked(async()=>{
    Cut.requireCut(read,binding.sessionId);
    return api.capability();
   }),handle:(...args)=>checked(()=>api.handle(...args))};
  }
  try{
   const handler=createHandler({authorize,command:command('delete'),cancelCommand:command('cancel'),
    checkRules,allowedOrigins,resolve:async(actor,body)=>{
     await checkRules();
     return checked(()=>gateway.resolve(actor,body));
    }});
   await handler(req,res);
  }finally{view.close();}
 };
}
module.exports=Object.freeze({create});
