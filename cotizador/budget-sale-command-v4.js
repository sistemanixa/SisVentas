'use strict';
// Internal experiment only. A normal RTDB update cannot implement commitConditional.
// The provider must enforce points, query absence, authority and fence together
// with the complete Guard patch, including indexes and the immutable receipt.
const {createLaborGuard,digest}=require('./labor-guard');
const operation='budget-sale-v4', sales='sisventas/ventas', counter='sisventas/contadores/venta';
function check(ok,statusCode=409){
 if(!ok)throw Object.assign(Error('Conversión sin confirmar'),{statusCode});
}
function create({store,authorize,prepareSale,conversion,guardOptions,now=Date.now}){
 check([store?.commitConditional,store?.highestSaleNumber,authorize,prepareSale,conversion].every(fn=>typeof fn==='function'),503);
 const calls=new (require("node:async_hooks").AsyncLocalStorage)();
 const guarded=Object.create(store);
 // Include every original consulted by Guard projectors in the final comparison.
 for(const method of ['read','readAsUser']){
  guarded[method]=async(path,...args)=>{
   const tracking=calls.getStore();
   const batch=method==='read'&&tracking?.points&&tracking.batch&&
    /^(?:sv_client_history|sv_client_accounts|sv_commercial_pages)\/v1\/[^/]+\/[^/]+/.test(path);
   const value=batch?await tracking.batch(path):await store[method](path,...args);
   if(tracking?.points){
    if(Object.hasOwn(tracking.points,path))check(digest(value)===digest(tracking.points[path]));
    else tracking.points[path]=structuredClone(value);
   }
   return value;
  };
 }
 guarded.commit=async(patch,lease,actor)=>{
  const conditions=calls.getStore();
  check(conditions&&conditions.id===lease.opId&&conditions.fence===lease.fence);
  return store.commitConditional(patch,lease,actor,conditions);
 };
 const guard=createLaborGuard({...guardOptions,store:guarded,commercialPages:true,clientAccounts:true,
  clientHistory:true,operationalSummaries:true,saleFinancialDependencies:true});
 async function invoke(req,body,resolve){
  check(body&&Object.keys(body).sort().join(',')==='budgetKey,expectedHash,id'&&
   Object.values(body).every(v=>typeof v==='string'),400);
  const {id,budgetKey,expectedHash}=body;
  check(/^[A-Za-z0-9_-]{8,160}$/.test(id)&&/^[A-Za-z0-9_-]{1,120}$/.test(budgetKey)&&
   /^[a-f0-9]{64}$/.test(expectedHash),400);
  const saleKey='ppto_'+budgetKey, source='sisventas/presupuestos/'+budgetKey;
  const target=sales+'/'+saleKey, receipt='sv_labor_receipts/'+id;
  const access=async()=>{
   const a=await authorize(req,{budgetKey,saleKey,operation});
   check(a?.uid&&a.claims?.uid===a.uid&&a.nombre&&a.preconditions&&Object.keys(a.preconditions).length,403);
   return a;
  };
  const actor=await access();
  const current=async()=>{
   const a=await access();
   check(a.uid===actor.uid&&digest(a.preconditions)===digest(actor.preconditions),403);
  };
  const transportDigest=digest({uid:actor.uid,operation,id,budgetKey,expectedHash});
  if(resolve){
   const r=await store.read(receipt);
   await current();
   if(!r)return {status:'unknown',id};
   check(r.actorUid===actor.uid&&r.digest===transportDigest&&r.result?.saleKey===saleKey&&r.result.committed===true);
   return r.result;
  }
  return calls.run({id},async()=>{
   const result=await guard.run({uid:actor.uid,claims:actor.claims,mode:'user',opId:id,operation,transportDigest},async scope=>{
    await current();
    const paths=[source,target,counter];
    const [p,prior,n]=await Promise.all(paths.map(path=>scope.getAsUser(path)));
    check(p&&digest(p)===expectedHash&&p.id&&!p.conversionEnCurso&&!p.ventaId&&!p.ventaFbKey&&!p.ventaGeneradaFbKey&&
     ['aprobado','aprobado_int','enviado','visto','aceptado'].includes(p.estado)&&prior===null);
    check(Number.isSafeInteger(n)&&n>=0&&Number.isSafeInteger(n+1));
    // The provider needs an authoritative sequence watermark, never a local sales list.
    const highest=await store.highestSaleNumber();
    check(Number.isSafeInteger(highest)&&highest>=0);
    const sequence=Math.max(n,highest)+1;
    check(Number.isSafeInteger(sequence));
    const number='#V-'+String(sequence).padStart(6,'0');
    const absent=['id','idOriginal','presupuestoFbKey','pptoFbKey'].map(field=>[sales,field,field.startsWith('id')?number:budgetKey]);
    const unique=async(query,active)=>{
     if(typeof store.queryConversionAbsence==='function'){
      active();
      const lookup=require('./commercial-exact-batch-v4').grouped((keys,bytes)=>store.queryConversionAbsence(keys,bytes));
      const rows=await Promise.all(absent.map(lookup));
      active();
      check(rows.every(r=>r===null||r&&typeof r==='object'&&!Array.isArray(r)&&!Object.keys(r).length));
      return;
     }
     for(const args of absent){
      const rows=await query(...args);
      check(rows===null||rows&&typeof rows==='object'&&!Object.keys(rows).length);
     }
    };
    await unique(scope.query,scope.assertActive);
    const stamp=now(), fecha=new Date(stamp).toISOString();
    const base=await prepareSale(structuredClone(p),actor,stamp);
    check(base&&base.items?.length&&base.clienteFbKey===p.clienteFbKey);
    const {venta,event}=conversion(p,{...base,numeroSecuencial:true,id:number,presupuestoFbKey:budgetKey,pptoOrigen:p.id,presupuestoId:p.id},
     {uid:actor.uid,nombre:actor.nombre},stamp);
    check(venta.id===number&&venta.presupuestoFbKey===budgetKey&&event.actorUid===actor.uid);
    const next={...p,estado:'convertido',requiereAprobacion:false,ventaId:number,ventaFbKey:saleKey,ventaGeneradaFbKey:saleKey,
     vistoEn:p.vistoEn||fecha,vistoPor:p.vistoPor||actor.nombre,aceptadoEn:p.aceptadoEn||fecha,aceptadoPor:p.aceptadoPor||actor.nombre,
     audit:[...Object.values(p.audit||{}),{fecha,usuario:actor.nombre,accion:'Aceptado'},event]};
    const points={[source]:p,[target]:null,[counter]:n,[receipt]:null};
    scope.beforeCommit(async({readFreshAsUser,queryFresh,assertActive})=>{
     await current();
     const values=await Promise.all(paths.map(path=>readFreshAsUser(path)));
     check(values.every((v,i)=>digest(v)===digest(points[paths[i]])));
     check(await store.highestSaleNumber()===highest);
     await unique(queryFresh,assertActive);
    });
    Object.assign(calls.getStore(),{fence:scope.lease.fence,points,absent,highest,authority:structuredClone(actor.preconditions)});
    if(typeof store.readConversionPoints==='function'){
     const batch=require('./commercial-exact-batch-v4').grouped((paths,maxBytes)=>store.readConversionPoints(paths,maxBytes));
     Object.defineProperty(calls.getStore(),'batch',{value:batch});
    }
    await scope.update({[source]:next,[target]:venta,[counter]:sequence});
    return {ok:true,committed:true,id,saleKey,number};
   });
   await current();
   return result;
  });
 }
 return {execute:(req,body)=>invoke(req,body,false),resolve:(req,body)=>invoke(req,body,true)};
}
module.exports={create};
