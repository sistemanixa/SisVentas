'use strict';
// Server-only reconstruction of the complete coordinated PATCH. The input plan
// must be produced by the compound planner from fresh authorized originals.
const req=require;
const G=req('./labor-guard'),{pool}=req('./payment-snapshot');
async function project({plan,actor,lease,readFresh,existsFresh,runtime}){
 if(!runtime||runtime.coordinated!==true||runtime.readOnly!==false||runtime.operationalSummaries!==true||runtime.commercialPages!==true||!plan?.patch||actor?.operation!=='ot-delete'||actor.opId!==lease?.opId)throw Error('No está preparado el circuito compuesto.');
 const patch=structuredClone(plan.patch),snapshots=new Map(),checks=[];
 async function raw(p){if(!snapshots.has(p))snapshots.set(p,structuredClone(await readFresh(p)));return structuredClone(snapshots.get(p));}
 async function get(p){let value=await raw(p);for(const[k,v]of Object.entries(patch)){if(k===p)value=structuredClone(v);else if(p.startsWith(k+'/'))value=G.child(v,p.slice(k.length+1).split('/'));else if(k.startsWith(p+'/'))value=G.put(value,k.slice(p.length+1).split('/'),v);}return value;}
 const result={ok:true,otKey:plan.removedOTKey},args={patch,raw,get,enabled:true,actor,result,operationId:lease.opId};
 await req('./operational-projections').augment(args);
 await req('./record-list-projections').augment(args);
 await req('./commercial-pages-projections').augment({patch,raw,get});
 if(runtime.clientAccounts===true){await req('./client-account-projections').augment({patch,raw,get});await req('./client-account-scope-plan').augment({actor,patch,raw});}
 if(runtime.clientHistory===true){if(runtime.clientAccounts!==true)throw Error('Falta el cierre de historial.');await req('./client-history-projections').augment({patch,raw,get,enabled:true});}
 if(runtime.dashboardActivity===true)await req('./dashboard-commercial-activity-proposal').augment({patch,raw,get,beforeCommit:fn=>checks.push(fn)});
 else if(await existsFresh('sv_dashboard_commercial_activity_proposal')!==false)throw Error('Estadísticas instaladas sin coordinación.');
 if(runtime.saleFinancialDependencies===true)await req('./sale-financial-dependencies-projections').augment({patch,raw,get,exists:async()=>await existsFresh('sv_sale_financial_dependencies')});
 // This is the real Graph producer, including its canonical source-shape
 // output. It is reconstructed rather than ignored or broadly whitelisted.
 await req('./sale-delete-target-projections').augment({patch,raw,get,exists:existsFresh});
 async function assertCurrent(){for(const check of checks)await check({readFresh});await pool([...snapshots],async([p,v])=>{if(G.digest(await readFresh(p))!==G.digest(v))throw Error('Las fuentes de la proyección cambiaron.');},6);}
 const wire=await require('./ot-delete-stock-wire').normalize({patch,readFresh:raw,operationId:lease.opId,otKey:plan.removedOTKey});
 await assertCurrent();return{patch:wire,assertCurrent};
}
module.exports={project};
