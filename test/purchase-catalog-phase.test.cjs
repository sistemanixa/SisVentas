'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),Issuer=require('../cotizador/purchase-commercial-issuer'),Graph=require('../cotizador/sale-delete-target-index'),{createLaborGuard,child,parts,put}=require('../cotizador/labor-guard');
async function fixture(){
 const sale={id:'V-FICTICIA',cliente:'Cliente ficticio',creadorUid:'original_creator',responsableUid:'assigned_user',comisionados:[{uid:'employee',porcentaje:12}],pagos:{embedded:{monto:30}},items:[{cod:'P1',productoFbKey:'p1',qty:2,punit:200,sub:400,costoUnitarioCompra:35,costoTotalCompra:70,costoCapturadoEn:100,costoStockReferencia:{orden:'old_order',numero:'OC-HISTORICA',fecha:'2020-01-01',cantidad:1,costoUnitario:35,cantidadFueraStock:1},observacion:'Snapshot histórico'}],subtotal:400,iva:84,total:484,fecha:'2020-01-01',audit:[{accion:'Original',usuario:'original_creator'}]},product={codigo:'P1',nombre:'Kit instalación material',activo:true,unidad:'Unidad',proveedores:[{proveedorKey:'v1',nombre:'Proveedor uno',precio:60,disponibilidad:'disponible',actualizado:'2026-12-04'},{proveedorKey:'v2',nombre:'Proveedor dos',precio:90,disponibilidad:'disponible'}]},tree={sisventas:{ventas:{sale},listas_materiales:{},productos:{p1:product},proveedores:{v1:{nombre:'Proveedor uno',activo:true,pais:'Argentina'},v2:{nombre:'Proveedor dos',activo:true,pais:'Argentina'}}}};const before=sale;
 const state={sv_operational_read_config:{schema:1,ready:true},sv_labor_config:{schema:1,ready:true,writerSchema:2},sv_chat_roles:{admin:{activo:true,rol:'admin'}},sv_permisos:{admin:{indiceVersion:2,indiceRevision:1,indiceModulos:{detalle:true,balancecompra:true,ordenes:true},acciones:{ventas:{corregirCosto:true}}}},sv_purchase_protocol:{config:{schema:1,ready:true,approvalSchema:2}},sv_purchase_requests:{operation1:{schema:1,operationId:'operation1',actorUid:'admin',role:'admin',permissionRevision:1,kind:'prepare-sale',input:{saleKey:'sale',expectedHash:require('../cotizador/sale-financial-dependencies-model').sourceDigest(sale)}}},sisventas:tree.sisventas};
 function set(path,value){const next=put(state,parts(path),value);for(const name of Object.keys(state))delete state[name];Object.assign(state,next);}
 const built=await Graph.prepare(Object.fromEntries(Graph.roots.map(path=>[path,path==='sisventas/ventas'?{sale:before}:null])),{generation:'fixture-generation'});for(const [path,value]of Object.entries(built.patch))set(path,value);
 const f={state,set,commits:0,mutate:false};
 const store={read:async path=>structuredClone(child(state,parts(path))),exists:async path=>child(state,parts(path))!==null,query:async()=>({}),acquire:async lease=>set('sv_labor_guard',lease),abort:async()=>set('sv_labor_guard',null),commit:async(patch,lease,actor)=>{
  const claims=Issuer.commitClaims(actor.purchaseApprovalProof,actor,lease,patch);assert.equal(claims.svPurchaseCommercialApprovalOperationId,actor.input.operationId);assert.equal(Object.keys(patch).some(path=>path.startsWith('sisventas/')),false);f.commits++;for(const [path,value]of Object.entries(patch))set(path,value);
 }};
 const guard=createLaborGuard({store,now:()=>1000,uuid:()=> 'fence-approval-1',commercialPages:true,clientAccounts:true,saleDeleteRelations:true,purchaseProjections:true,purchaseCommercialWrites:true});
 const planner=require('../cotizador/purchase-business-planner').plan;
 f.store=store;f.issuer=Issuer.create({guard,store,planner,enabled:true,now:()=>1000});return f;
}
async function run(change){
 const f=await fixture(),read=f.store.read,counts={},delay=Number(process.env.SV_LOCAL_DELAY||0);
 let bytes=0,queries=0,shallow=0;
 const root=require('../cotizador/sale-financial-dependencies-model').ROOT,exists=f.store.exists;
 f.store.exists=async p=>{if(p===root)shallow++;return exists(p);};
 f.store.query=async()=>{queries++;return {};};
 f.store.read=async path=>{
  const n=counts[path]=(counts[path]||0)+1;
  if(delay)await new Promise(r=>setTimeout(r,delay));
  if(n===2&&change?.source===path)change.apply(f);
  const v=await read(path);bytes+=Buffer.byteLength(JSON.stringify(v));return v;
 };
 const start=performance.now();
 if(change){await assert.rejects(f.issuer.process('operation1'));assert.equal(f.commits,0);return;}
 await f.issuer.process('operation1');
 const approval=f.state.sv_purchase_approvals.operation1;
 assert.equal(approval.status,undefined,JSON.stringify(approval));
 const wire=require('../cotizador/commercial-models/purchase-approved-wire.v1');
 const patch=wire.buildPatch(approval);
 // 792f4ae8: comprobar la aprobación histórica completa y reconstruir su documento
 // sin retirar condiciones del objeto aprobado ni del documento actual.
 assert.equal(approval.lastPreconditionSlot,'53');
 assert.equal(approval.preconditions.length,54);
 assert.deepEqual(approval.preconditions.slice(51),
  ['listaMaterialesId','compraEstado','_svPurchaseOperation'].map((field,i)=>({
   path:'sisventas/ventas/sale/'+field,present:false,previousSlot:String(50+i)
  })));
 const prior={...structuredClone(approval),lastPreconditionSlot:'50'};
 prior.preconditions.length=51;
 const {digest}=require('../cotizador/labor-guard');
 assert.equal(digest(prior),'68d6cfe0b5ad5fac7a3331f907ca2bffe9f3900ba4af8502b1ce68a3624de042');
 const expected=wire.buildPatch(prior);
 assert.equal(require('../cotizador/labor-guard').digest(expected),'e979645a556742094572b7a2a0f43d4a2ae8914aa7cae03a05ac0d6f8a30b28a');
 const proof=expected['sv_purchase_receipts/operation1'].proofs.preconditions;
 for(const slot of ['51','52','53']){
  assert.equal(Object.hasOwn(proof,slot),false);
  proof[slot]=true;
 }
 assert.deepEqual(patch,expected);
 assert.equal(Object.keys(patch).length,173);
 assert.equal(queries,4);
 // Two null coverage responses and two independent shallow absence checks.
 assert.equal(shallow,2);
 const {[root+'/coverage']:coverageReads,...priorCounts}=counts;
 assert.equal(coverageReads,2);
 assert.equal(bytes,5548+2*Buffer.byteLength('null'));
 assert.equal(Object.keys(priorCounts).length,24);
 assert.equal(Object.values(priorCounts).reduce((sum,n)=>sum+n,0),52);
 assert.equal(digest(priorCounts),'ee4ce087dd774f9f0fdd83864b4f89ea48adc0a7b748fce552e1e972badfb3c5');
 const sub=Object.keys(counts).filter(p=>/^sisventas\/(productos|proveedores)\//.test(p)&&p.split('/').length>3);
 console.log(JSON.stringify({calls:Object.values(counts).reduce((x,y)=>x+y,0),queries,bytes,sub:sub.length,delay,ms:Math.round(performance.now()-start),wire:require('../cotizador/labor-guard').digest(patch)}));
 for(const path of ['productos/p1','proveedores/v1','proveedores/v2'])assert.equal(counts['sisventas/'+path],2);
 assert.equal((await f.issuer.process('operation1')).alreadyProcessed,true);assert.equal(f.commits,1);
 assert.deepEqual(sub,[]);
}
test('materiales y proveedores: una lectura por original en cada fase',()=>run());
for(const [source,field,value] of [['productos/p1','proveedores/0/precio',300],['proveedores/v1','activo',false],['proveedores/v2','nombre','Cambio']]){
 test('conflicto sin aprobación '+source,()=>run({source:'sisventas/'+source,apply:f=>f.set('sisventas/'+source+'/'+field,value)}));
}
test('error al releer proveedor sin usar la foto previa',()=>run({source:'sisventas/proveedores/v1',apply(){throw Error('offline');}}));
