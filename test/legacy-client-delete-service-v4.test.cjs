'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {roots}=require('../cotizador/legacy-client-delete-plan-v4');
const {create}=require('../cotizador/legacy-client-delete-service-v4');
const review={code:'SV_CLIENT_DELETE_REVIEW'},unknown={code:'SV_CLIENT_DELETE_UNCONFIRMED'};
const input={clientKey:'old'};
function fixture(mode){
 const originals=Object.fromEntries(roots.map(p=>[p,{}]));
 originals['sisventas/clientes']={old:{nombre:'Cliente ficticio'},other:{nombre:'Otro'}};
 originals['sisventas/ventas'].v={clienteFbKey:'old',total:25};
 originals['sisventas/pagos'].p={ventaFbKey:'v',monto:25};
 originals['sisventas/presupuestos'].b={clienteKey:'old',total:14};
 originals['sisventas/ordenes_trabajo'].ot={ventaKey:'v'};
 let live={actor:{uid:'admin1',role:'admin',canDeleteClient:true,impersonating:false,permissionRevision:7},
  snapshot:{databaseId:'demo',cutId:'cut',exhaustive:true,originals}};
 let calls=0,published=0,staged=0,late;
 const service=create({provider:{
  reserve:r=>mode==='occupied'?null:structuredClone(r),
  inspect:async()=>structuredClone(live),
  async conditionalCommit({clientKey,operationId,roots:required,decide}){
   calls++;a.deepEqual(required,roots);late=decide;
   const ack={clientKey,operationId,status:'committed',committed:true};
   if(mode==='offline')throw Error('offline');
   if(mode==='skip')return ack;
   const prior=structuredClone(live);
   const patch=decide(structuredClone(prior));
   const next=structuredClone(prior);
   for(const [path,value] of Object.entries(patch)){
    a.equal(value,null);
    const split=path.lastIndexOf('/'),rows=next.snapshot.originals[path.slice(0,split)],key=path.slice(split+1);
    a.ok(Object.hasOwn(rows,key));
    delete rows[key];staged++;
    if(mode==='second'&&staged===2)throw Error('failure before publication');
   }
   if(mode==='late')live.snapshot.originals['sisventas/pagos'].new={ventaKey:'v',monto:1};
   if(!require('node:util').isDeepStrictEqual(prior,live))return {...ack,status:'aborted',committed:false};
   live=next;published++;
   if(mode==='lost')throw Error('lost ACK');
   if(mode==='wrong')return {...ack,clientKey:'other'};
   return ack;
  }
 }});
 return {service,get live(){return live;},stats:()=>[calls,staged,published],late:()=>late(live)};
}
test('one exact proposal, two simultaneous confirmations, single publication',async()=>{
 const f=fixture(),h=await f.service.prepare(input);
 a.deepEqual(Object.keys(h).sort(),['clientKey','counts','operationId']);
 a.deepEqual(h.counts,{clientes:1,ventas:1,presupuestos:1,ordenes_trabajo:1,pagos:1});
 await a.rejects(f.service.commit({...h}),review);
 const [first,next]=await Promise.allSettled([f.service.commit(h),f.service.commit(h)]);
 a.equal(first.value.committed,true);a.equal(next.reason.code,review.code);
 a.deepEqual(f.stats(),[1,5,1]);a.throws(f.late,review);
 const remaining=Object.values(f.live.snapshot.originals).flatMap(Object.keys);
 a.deepEqual(remaining,['other']);
});
test('missing atomic provider rejects before inspection',async()=>{
 let calls=0;
 await a.rejects(create().prepare(input),review);
 await a.rejects(create({provider:{inspect(){calls++;}}}).prepare(input),review);
 a.equal(calls,0);
});
for(const [label,change] of Object.entries({
 payment:s=>s.snapshot.originals['sisventas/pagos'].new={ventaKey:'v',monto:2},
 site:s=>s.snapshot.originals['sisventas/clientes_unificados_indice'].old={sedeKey:'s'},
 cost:s=>s.snapshot.originals['sisventas/ventas'].v.costoTotal=3,
 deleted:s=>delete s.snapshot.originals['sisventas/pagos'].p,
 actor:s=>s.actor.uid='other',role:s=>s.actor.role='administrativo',revision:s=>s.actor.permissionRevision++,
 permission:s=>s.actor.canDeleteClient=false,base:s=>s.snapshot.databaseId='other',cut:s=>s.snapshot.cutId='later',
 coverage:s=>delete s.snapshot.originals.sv_fiscal_emissions
}))test('reject before publication on '+label,async()=>{
 const f=fixture(),h=await f.service.prepare(input);change(f.live);
 const before=structuredClone(f.live);
 await a.rejects(f.service.commit(h),review);
 a.deepEqual(f.live,before);a.deepEqual(f.stats(),[1,0,0]);
});
for(const mode of ['skip','offline','second','late','lost','wrong'])test('provider '+mode,async()=>{
 const f=fixture(mode),before=structuredClone(f.live),h=await f.service.prepare(input);
 await a.rejects(f.service.commit(h),['second','lost','wrong'].includes(mode)?{...unknown,operationId:h.operationId}:review);
 await a.rejects(f.service.commit(h),review);a.throws(f.late,review);
 const [calls,staged,writes]=f.stats();a.equal(calls,1);
 if(mode==='second')a.equal(staged,2);
 if(mode==='late')before.snapshot.originals['sisventas/pagos'].new={ventaKey:'v',monto:1};
 if(['lost','wrong'].includes(mode)){a.equal(writes,1);a.equal(f.live.snapshot.originals['sisventas/clientes'].old,undefined);}
 else{a.equal(writes,0);a.deepEqual(f.live,before);}
});
test('two independent preparations cannot both delete the same originals',async()=>{
 const f=fixture(),p=await f.service.prepare(input),q=await f.service.prepare(input);
 await f.service.commit(q);await a.rejects(f.service.commit(p),review);a.deepEqual(f.stats(),[2,5,1]);
});

test('occupied intention prevents dispatch',async()=>{
 const f=fixture('occupied'),h=await f.service.prepare(input);
 await a.rejects(f.service.commit(h),{...review,reason:'intent'});
 a.deepEqual(f.stats(),[0,0,0]);
});
