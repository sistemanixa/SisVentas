'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const Issuer=require('../cotizador/purchase-commercial-issuer'),{createLaborGuard,child,parts,put}=require('../cotizador/labor-guard');
const volume=require('./helpers/purchase-approved-v3-volume-fixture.cjs');
async function run(change){
 const id='volume_request_001',uid='fixture_admin',v=await volume({sourceRoot:require('node:path').resolve(__dirname,'..'),count:12,operationId:id});
 let state=v.state,active=0,peak=0,bytes=0,commits=0;
 const set=(p,x)=>state=put(state,parts(p),x),get=p=>structuredClone(child(state,parts(p)));
 const records=Object.entries(v.afterRecords).map(([path,after])=>({path,after,before:get(path)}));
 set('sv_labor_config',{schema:1,ready:true,writerSchema:2});
 set('sv_chat_roles/'+uid,{rol:'admin',activo:true});
 set('sv_permisos/admin',{indiceVersion:2,indiceRevision:1,indiceModulos:{ordenes:true,detalle:true,balancecompra:true},acciones:{ordenes:{registrarRecepcion:true}}});
 set('sv_purchase_requests/'+id,{schema:1,operationId:id,actorUid:uid,role:'admin',permissionRevision:1,kind:'receipt',input:{orderKey:'order'}});
 const counts={},pause=Number(process.env.OC_TEST_MS||0);
 const store={read:async p=>{
 const n=counts[p]=(counts[p]||0)+1;
 const inv=p.includes('/inventario_operativo/'),x=get(p);
 if(inv){peak=Math.max(peak,++active);await new Promise(r=>setTimeout(r,pause));active--;}
 if(n===2&&p===change)throw Error('offline');
 if(n===2&&p===change?.path)x.general++;
 bytes+=Buffer.byteLength(JSON.stringify(x));return x;
 },exists:async p=>get(p)!==null,query:async()=>({}),acquire:async l=>set('sv_labor_guard',l),abort:async()=>set('sv_labor_guard',null),
 commit:async(patch,l,actor)=>{Issuer.commitClaims(actor.purchaseApprovalProof,actor,l,patch);commits++;for(const [p,x] of Object.entries(patch))set(p,x);}};
 const guard=createLaborGuard({store,now:()=>100,uuid:()=> 'fence-approval-1',commercialPages:true,clientAccounts:true,saleDeleteRelations:true,purchaseProjections:true,purchaseCommercialWrites:true});
 const issuer=Issuer.create({guard,store,planner:async()=>({purpose:'purchase-receipt',records}),enabled:true,now:()=>100});
 const start=performance.now();
 if(change){await a.rejects(issuer.process(id));a.equal(active,0);a.equal(commits,0);return;}
 await issuer.process(id);
 console.log({pause,peak,bytes,calls:Object.values(counts).reduce((x,y)=>x+y,0),ms:Math.round(performance.now()-start)});
 a.deepEqual(require('../js/core/purchase-approved-wire.v1').buildPatch(get('sv_purchase_approvals/'+id)),v.patch);
 for(const p of Object.keys(counts).filter(p=>p.includes('/inventario_operativo/')))a.equal(counts[p],2);
 a.equal((await issuer.process(id)).alreadyProcessed,true);a.equal(commits,1);
 a.equal(peak,Number(process.env.OC_TEST_PEAK||4));
}
test('recepción 12 SKU conserva Wire y replay',()=>run());
for(const path of ['sisventas/inventario_operativo/product_002','sisventas/compras_resumen/inventario_operativo/product_002']){
 test('cambio '+path,()=>run({path}));
 test('error '+path,()=>run(path));
}
