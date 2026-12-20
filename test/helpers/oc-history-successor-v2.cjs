'use strict';
// F6, SQLite de ensayo. Una renovación y hasta un cobro por recibo. Sin listeners.
// El escritor de OC conserva el contrato previo. Su constancia se amplía en el
// mismo INSERT, sin sustituir hashes históricos ni presentar lecturas ficticias.
const {isDeepStrictEqual:same}=require('node:util');
const {createLaborGuard,digest}=require('../../cotizador/labor-guard');
const {createPaymentCommands}=require('../../cotizador/payment-commands');
const Provider=require('../../cotizador/purchase-receipt-conditional-provider-v4');
const Authority=require('../../cotizador/purchase-receipt-authority-v4');
const Cut=require('../../cotizador/purchase-coordinated-cut-v4');
const I=require('../../cotizador/payment-membership-index');
const H=require('../../cotizador/sale-payment-history-projection');
const {check,key,paymentCommand}=require('../../cotizador/sale-payment-history-invalidation');
const lock='sv_labor_guard',config='sisventas/config/stockFlow';
const history=['sv_client_history_config','sv_client_history/v1/state'];
const successor=(id,n=1)=>'history:v2:'+n+':'+id; // prefijo reservado, fuera de las claves de comando
const hash=(tx,paths)=>digest(paths.map(p=>[p,tx.read(p)]));
// Changes to the OC, inventory, origin, prices, costs or commissions cannot
// be explained by a payment or by renewing its projection.
function invariant(tx,ack){
 const salePath=ack.targets.find(p=>p.startsWith('sisventas/ventas/'));
 const {totalPagado,estadoPago,...commercial}=tx.read(salePath);
 const unchanged=ack.targets.filter(p=>p!==salePath&&
  (p.startsWith('sisventas/')||p.startsWith('sv_purchase_receipt_origins/')));
 return digest([commercial,hash(tx,unchanged)]);
}
const proof=(tx,ack)=>({
 fixed:invariant(tx,ack),
 after:hash(tx,ack.targets),retainedHash:hash(tx,ack.retained||[]),indexProof:hash(tx,history),
 projection:digest(tx.read(H.ROOT)),membership:digest(tx.read(I.INDEX_ROOT)),
 payments:digest(tx.read('sisventas/pagos')),sales:digest(tx.read('sisventas/ventas'))
});
function initial(tx,ack){
 check(ack.committed===true&&ack.targets.length<=256&&ack.indexProof&&
  (ack.retained||[]).length<=512&&['receipt','annul'].includes(ack.kind));
 const sales=ack.targets.filter(p=>/^sisventas\/ventas\/[^/]+$/.test(p));
 check(sales.length===1);
 const saleKey=key(sales[0].split('/')[2]);
 const flag=H.ROOT+'/current/'+saleKey+'/complete';
 check(ack.targets.includes(flag)&&tx.read(flag)===false);
 const value=proof(tx,ack);
 check(value.after===ack.after&&value.indexProof===ack.indexProof&&
  (!ack.retained||value.retainedHash===ack.retainedHash));
 return {saleKey,value};
}
function checkBaseline(tx){
 const snapshot={sales:tx.read('sisventas/ventas'),payments:tx.read('sisventas/pagos'),
  index:tx.read(I.INDEX_ROOT),previous:tx.read(H.ROOT)};
 check(Buffer.byteLength(JSON.stringify(snapshot))<=8*1024*1024);
 const fresh=H.prepare(snapshot)[H.ROOT];
 fresh.coverage.revision--;
 for(const name of Object.keys(fresh.current)){
  fresh.current[name].revision--;
  fresh.records[name].revision--;
 }
 check(same(snapshot.previous,fresh));
}
function create(options){
 const {instance,store,authenticatedActor,current,databaseId,cutId,coordinatedSession,cashier}=options;
 check(instance&&databaseId==='synthetic-A'&&databaseId===store.databaseId&&coordinatedSession);
 function scope(tx){
  check(tx.read('localPaymentLab/databaseId')===instance&&tx.read(lock)===null);
  const marker=tx.read(config);
  check(marker?.schema===1&&marker.ready===true&&marker.cutId===cutId);
  Cut.requireCut(tx.read,coordinatedSession);
 }
 // Additional evidence only at the actual commit inside the existing writer.
 const original=Provider.create({...options,store:{...store,atomic:fn=>store.atomic(tx=>{
  let prior,started=false;
  return fn({...tx,
  write(p,v){
   if(!started){scope(tx);checkBaseline(tx);started=true;}
   if(p.startsWith(H.ROOT+'/')){
    check(!prior&&v===false&&/^sv_sale_payment_history\/v1\/current\/[^/]+\/complete$/.test(p));
    const marker=tx.read(p.slice(0,p.lastIndexOf('/'))),coverage=tx.read(H.ROOT+'/coverage');
    check(marker?.complete===true&&marker.generation===coverage.generation&&marker.revision===coverage.revision);
    prior=p;
   }
   tx.write(p,v);
  },
  insert(ack){
   scope(tx);
   const {saleKey,value}=initial(tx,ack);
   check(prior===H.ROOT+'/current/'+saleKey+'/complete'&&
    !tx.one(successor(ack.operationId))&&!tx.one(successor(ack.operationId,2))&&!tx.read('sv_labor_receipts/'+ack.operationId));
   tx.insert({...ack,historyV2:{schema:2,instance,saleKey,initial:value}});
  }});
 })}});
 function readAck(tx,id){
  scope(tx);
  Cut.requireFreeId(tx.read,id);
  const ack=tx.one(id),contract=ack?.historyV2;
  check(contract?.schema===2&&contract.instance===instance&&ack.operationId===id&&ack.committed===true&&
   ack.databaseId===databaseId&&ack.coordinatedSession===coordinatedSession&&ack.cutId===cutId&&
   !tx.read('sv_labor_receipts/'+id)&&invariant(tx,ack)===contract.initial.fixed);
  return ack;
 }
 function latest(tx,id){return tx.one(successor(id,2))||tx.one(successor(id));}
 function unchanged(tx,id){
  const ack=readAck(tx,id),before=initial(tx,ack);
  check(!latest(tx,id)&&same(before.value,ack.historyV2.initial)&&before.saleKey===ack.historyV2.saleKey);
  return ack;
 }
 function verify(tx,id){
  const ack=readAck(tx,id),first=tx.one(successor(id)),second=tx.one(successor(id,2));
  if(!first)return unchanged(tx,id);
  let parent=ack,value=ack.historyV2.initial;
  for(const next of [first,second].filter(Boolean)){
   check(next.schema===2&&next.instance===instance&&next.parent===digest(parent)&&
    next.operationId===successor(id,parent===ack?1:2)&&next.from===digest(value));
   if(parent!==ack)check(parent.action==='renew'&&next.action==='registrar');
   parent=next;value=next.to;
  }
  const next=second||first;
  check(same(proof(tx,ack),next.to)&&tx.read(H.ROOT+'/current/'+ack.historyV2.saleKey+'/complete')===true);
  check(hash(tx,next.paths)===next.output);
  if(next.paymentId){
   check(next.action==='registrar');
   const receipt=tx.read('sv_labor_receipts/'+next.paymentId);
   check(receipt?.result?.committed===true&&digest(receipt)===next.receiptHash&&
    receipt.actorUid===next.actorUid&&receipt.digest===next.requestDigest&&
    digest(tx.one(next.paymentId))===next.paymentProof);
  }else check(next.action==='renew');
  return ack;
 }
 function permission(tx,who){
  check(who?.uid&&who.claims?.uid===who.uid&&same(who,cashier()));
  const profile=tx.read('sv_chat_roles/'+who.uid),cfg=tx.read('sv_permisos/admin');
  const reset=tx.read('sv_access_resets/'+who.uid);
  check(!who.viewing&&(!who.realUid||who.realUid===who.uid)&&!who.claims.svPasswordChangeRequired&&
   reset?.required!==true&&(reset?.version??null)===(who.claims.svAccessVersion??null));
  check(profile?.rol==='admin'&&profile.activo===true&&cfg?.indiceVersion===2&&
   Number.isSafeInteger(cfg.indiceRevision)&&cfg.indiceModulos?.detalle===true&&cfg.indiceModulos?.cobranzas===true&&
   cfg.acciones?.cobranzas?.registrar===true&&!Object.values(cfg.bloqueados||{}).some(m=>['cobranzas','detalle'].includes(m)));
  return cfg;
 }
 function restore(tx,ack,who,changes=[],extra={}){
  const parent=latest(tx,ack.operationId);
  check(!parent||parent.action==='renew'&&extra.paymentId);
  const previous=tx.read(H.ROOT),id=ack.operationId,k=ack.historyV2.saleKey;
  check(previous.current[k]?.complete===!!parent);
  const next=H.prepare({sales:tx.read('sisventas/ventas'),payments:tx.read('sisventas/pagos'),
   index:tx.read(I.INDEX_ROOT),previous})[H.ROOT];
  check(next.coverage.revision===previous.coverage.revision+1&&next.coverage.generation===previous.coverage.generation&&
   next.coverage.sequence===previous.coverage.sequence+(extra.paymentId?1:0)&&
   next.coverage.saleCount===previous.coverage.saleCount&&2*next.coverage.saleCount+1<=18000&&
   Buffer.byteLength(JSON.stringify(next))<=8*1024*1024);
  for(const name of Object.keys(next.current)){
   const old=previous.current[name];
   check(old?.complete===(!!parent||name!==k)&&same({...old,complete:true,revision:next.coverage.revision},next.current[name]));
   check(previous.records[name]?.revision===previous.coverage.revision&&previous.records[name].complete===true);
   if(name!==k||!extra.paymentId)check(same({...previous.records[name],revision:next.coverage.revision},next.records[name]));
  }
  tx.write(H.ROOT,next);
  const paths=[...changes].sort();
  check(paths.length<=18000);
  tx.insert({operationId:successor(id,parent?2:1),schema:2,instance,parent:digest(parent||ack),actorUid:who.uid,
   from:digest(parent?.to||ack.historyV2.initial),to:proof(tx,ack),paths,output:hash(tx,paths),action:'renew',...extra});
  permission(tx,who);
  verify(tx,id);
 }
 function renew(id){
  const who=structuredClone(cashier());
  return store.atomic(tx=>{
   permission(tx,who);
   if(latest(tx,id)){verify(tx,id);return 'current';}
   const ack=unchanged(tx,id);
   restore(tx,ack,who);
   return 'renewed';
  });
 }
 async function pay(id,body){
  const who=structuredClone(cashier()),request=structuredClone(body);
  check(request?.kind==='registrar'&&request.opciones?.solicitudes?.length===1&&request.id!==id);
  const view=store.snapshot(),old=new Map();
  function point(p){
   if(!old.has(p))old.set(p,view.read(p));
   return structuredClone(old.get(p));
  }
  try{
   const ack=verify(view,id),k=ack.historyV2.saleKey;
   permission(view,who);
   check(request.opciones.solicitudes[0].ventaFbKey===k);
   Cut.requireFreeId(point,request.id);
   const prior=latest(view,id);
   if(prior?.paymentId){
    check(prior.paymentId===request.id&&prior.actorUid===who.uid&&prior.requestDigest===digest(request));
    return store.atomic(tx=>{
     permission(tx,who);verify(tx,id);Cut.requireFreeId(tx.read,request.id);
     check(same(prior,latest(tx,id)));
     return {committed:true,replayed:true};
    });
   }
   check(point('sv_labor_receipts/'+request.id)===null&&!view.one(request.id));
   let lease;
   const port={
    read:async p=>point(p),exists:async p=>point(p)!==null,
    readAsUser:async(p,user)=>{check(user.uid===who.uid);permission(view,who);return point(p);},
    async acquire(n){check(!lease&&n.actorUid===who.uid&&n.opId===request.id);lease=structuredClone(n);},
    async abort(){lease=null;},
    async commit(patch,n,actor){
     check(same(n,lease)&&paymentCommand(actor)&&actor.uid===who.uid&&actor.operation==='payment-registrar'&&
      actor.permissionDigest===digest(permission(view,who))&&n.digest===digest(request)&&patch[lock]===null);
     store.atomic(tx=>{
      check(same(ack,verify(tx,id))&&same(prior,latest(tx,id))&&!tx.one(request.id));
      check(actor.permissionDigest===digest(permission(tx,who)));
      for(const p of Object.keys(patch))point(p);
      for(const [p,v] of old)check(same(tx.read(p),v));
      const receipt=patch['sv_labor_receipts/'+request.id];
      check(receipt?.result?.committed===true&&receipt.actorUid===who.uid&&receipt.digest===n.digest&&receipt.fence===n.fence);
      for(const [p,v] of Object.entries(patch))tx.write(p,v);
      const c=I.validateCoverage(tx.read(I.COVERAGE_PATH));
      const payment={operationId:request.id,kind:request.kind,uid:who.uid,databaseId:instance,
       requestDigest:n.digest,generation:c.generation,sequence:c.sequence};
      tx.insert(payment);
      tx.write('localPaymentLab/last/'+who.uid,request.id);
      const rev=tx.read('localPaymentLab/revision');
      check(Number.isSafeInteger(rev)&&rev>0&&rev<Number.MAX_SAFE_INTEGER);
      tx.write('localPaymentLab/revision',rev+1);
      restore(tx,ack,who,Object.keys(patch).filter(p=>p!==lock),{action:'registrar',paymentId:request.id,
       paymentProof:digest(payment),requestDigest:n.digest,receiptHash:digest(receipt)});
      check(n.expiresAt>Date.now());
     });
    }
   };
   const guard=createLaborGuard({store:port,salePaymentHistory:true,salePaymentHistorySequence:true,
    operationalSummaries:true,commercialPages:true,clientAccounts:true,clientHistory:true,saleFinancialDependencies:true,saleDeleteRelations:true});
   const db={ref:p=>({get:async()=>({val:()=>point(p)})})};
   const api=createPaymentCommands({db,guard,store:port,enabled:true,authorize(){throw Error('Sólo actor local');}});
   return await api.execute(who,request);
  }finally{view.close();}
 }
 async function evidence(kind,orderKey,id,body){
  check(['receipt','annul'].includes(kind));
  const view=store.snapshot();
  try{
   const actor=structuredClone(await authenticatedActor()),uid=actor.uid;
   const authority=Authority.create({kind:kind==='annul'?'order-cancel-received':'receipt',readFresh:async p=>view.read(p),authenticatedActor});
   const {preconditions}=await authority.authorize({uid,orderKey,operationId:id});
   const ack=verify(view,id),version=latest(view,id);
   function validate(tx,full=true){
    check(current(actor)&&ack.actorUid===uid&&ack.accessVersion===actor.claims.svAccessVersion&&
     ack.kind===kind&&ack.orderKey===orderKey);
    for(const [p,value] of Object.entries(preconditions))check(same(tx.read(p),value));
    if(full)check(same(ack,verify(tx,id)));
    else scope(tx);
    check(same(version,latest(tx,id)));
   }
   store.atomic(validate);
   if(body){
    const identity={operationId:id,orderKey,actorUid:uid,kind,databaseId,cutId,coordinatedSession,accessVersion:ack.accessVersion};
    check(ack.bind===digest({body,identity}));
    return store.atomic(tx=>{validate(tx);return {status:'replay',operationId:id};});
   }
   const allowed=new Map([[config,view.read(config)]]);
   for(const p of ack.targets)if(p==='sisventas/ordenes/'+orderKey||
    p.startsWith('sisventas/inventario_operativo/')||p.startsWith('sv_purchase_receipt_origins/v1/'))allowed.set(p,view.read(p));
   return Object.freeze({
    async readFresh(p){
     check(allowed.has(p));
     store.atomic(tx=>{validate(tx,false);check(same(tx.read(p),allowed.get(p)));});
     return structuredClone(allowed.get(p));
    },
    clear(remove){return store.atomic(tx=>{validate(tx);return remove();});}
   });
  }finally{view.close();}
 }
 async function send(kind,intent){
  const input=structuredClone(intent),view=store.snapshot();
  let exists;
  try{exists=!!view.one(input.operationId);}finally{view.close();}
  if(exists)return evidence(kind,input.orderKey,input.operationId,input);
  return original.send(kind,input);
 }
 return Object.freeze({send,renew,pay,evidence:(kind,orderKey,id)=>evidence(kind,orderKey,id)});
}
module.exports=Object.freeze({create});
