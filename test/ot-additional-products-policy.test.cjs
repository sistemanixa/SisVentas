'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const P=require('../cotizador/ot-additional-products-policy'),{digest}=require('../cotizador/labor-guard');
const {fixture}=require('./helpers/ot-additional-products-fixture.cjs');
for(const role of ['admin','administrativo'])test('capacidad exacta '+role+' conserva históricos y revalida antes de commit',async()=>{
 const f=fixture(role),issued=await P.issue(f),checks=[],scope={get:f.read,beforeCommit:fn=>checks.push(fn)};
 const result=await P.verify({...f,...issued,scope});assert.equal(result.salePath,f.salePath);assert.equal(checks.length,1);await checks[0]({readFresh:f.read,readFreshAsUser:f.readAsUser});assert(!f.reads.includes(f.salePath));
 await assert.rejects(P.verify({...f,...issued,scope}));
});
for(const [name,change]of Object.entries({
 historical:f=>{f.body.value[f.salePath+'/items'][0]={...f.body.value[f.salePath+'/items'][0],costoUnitarioCompra:99};},
 payment:f=>{f.rows[f.salePath].totalPagado=1;},
 closed:f=>{f.rows[f.otPath].estado='finalizada';},
 role:f=>{f.rows['sv_chat_roles/u'].rol='vendedor';},
 reset:f=>{f.rows['sv_access_resets/u'].required=true;},
 claim:f=>{f.rows[f.claimPath].otKey='OTHER';},
 quantity:f=>{f.body.value[f.salePath+'/items'][1].qty=9;},
 unrelated:f=>{f.body.value['sisventas/inventario_operativo/P']={stock:1};},
 missingCost:f=>{delete f.body.value[f.salePath+'/items'][1].costoUnitarioCompra;},
 unknownItem:f=>{f.body.value[f.salePath+'/items'][1].arbitrary='bad';},
 total:f=>{f.body.value[f.salePath+'/total']=0;},
 delivered:f=>{f.body.value[f.otPath+'/materiales'][0].entregada=2;},
 installed:f=>{f.body.value[f.otPath+'/materiales'][0].instalada=2;},
 custody:f=>{f.body.value[f.otPath+'/materiales'][0].custodiaActiva=true;},
 pendingStock:f=>{f.body.value[f.otPath+'/materiales'][0].stockPendiente=true;}
 ,negativeAlias:f=>{f.body.value[f.salePath+'/items'][1].costo=-1;}
 ,conflictingAlias:f=>{f.body.value[f.salePath+'/items'][1].costoTotalCompra=99;}
 ,laborType:f=>{f.body.value[f.salePath+'/items'][1].esManoDeObra='true';}
 ,productKey:f=>{f.body.value[f.otPath+'/materiales'][0].productoKey='bad/key';}
 ,priorReturn:f=>{f.body.value[f.otPath+'/materiales'][0].devuelta=1;}
 ,priorTechnician:f=>{f.body.value[f.otPath+'/materiales'][0].enTecnico=1;}
}))test('rechaza '+name,async()=>{const f=fixture();change(f);await assert.rejects(P.issue(f));});
test('revocación al final falla y no hay escritura en política',async()=>{const f=fixture(),issued=await P.issue(f),checks=[];await P.verify({...f,...issued,scope:{get:f.read,beforeCommit:fn=>checks.push(fn)}});f.rows['sv_permisos/administrativo'].acciones.ot.corregirMateriales=false;await assert.rejects(checks[0]({readFresh:f.read,readFreshAsUser:f.readAsUser}));});
test('capacidad fabricada no permite la lectura privilegiada',async()=>{const f=fixture();let reads=0;await assert.rejects(P.verify({...f,proof:{},scope:{get:()=>{reads++;}}}));assert.equal(reads,0);});
test('cálculo canónico conserva IVA explícito y acepta costo cero confirmado',async()=>{
 const f=fixture();Object.assign(f.rows[f.salePath],{conIva:true,iva:21,total:121});f.body.expectedHashes[f.salePath]=digest(f.rows[f.salePath]);f.body.value[f.salePath+'/iva']=29.4;f.body.value[f.salePath+'/total']=169.4;f.body.value[f.salePath+'/items'][1].costoUnitarioCompra=0;await P.issue(f);
 f.body.value[f.salePath+'/iva']=29.41;await assert.rejects(P.issue(f));
});
test('cantidades fraccionarias usan Money y no recalculan el renglón histórico',async()=>{
 const f=fixture(),old=f.rows[f.salePath].items[0];Object.assign(old,{qty:0.5,punit:19.99,sub:10});Object.assign(f.rows[f.salePath],{subtotal:10,total:10});f.body.expectedHashes[f.salePath]=digest(f.rows[f.salePath]);f.body.value[f.salePath+'/subtotal']=50;f.body.value[f.salePath+'/total']=50;await P.issue(f);assert.equal(f.rows[f.salePath].items[0].sub,10);
});
for(const [domain,field]of [['otPath','fbKey'],['salePath','fbKey'],['claimPath','fbKey'],['otPath','reclamoFbKey'],['claimPath','ventaKey'],['salePath','reclamoFbKey'],['claimPath','otFbKey'],['claimPath','ordenTrabajoKey'],['salePath','otFbKey']])test('rechaza alias contradictorio '+domain+'/'+field,async()=>{const f=fixture();f.rows[f[domain]][field]='OTHER';await assert.rejects(P.issue(f));});
test('SKU repetido agrega renglón documental separado y conserva historia física anterior',async()=>{
 const f=fixture(),material=f.body.value[f.otPath+'/materiales'][0],oldMaterial={...material,entregada:2,instalada:2,custodiaActiva:true,custodiaClasificada:true,estadoCustodia:'instalado'},oldItem={...f.body.value[f.salePath+'/items'][1]};
 f.rows[f.otPath].materiales=[oldMaterial];f.rows[f.salePath].items.push(oldItem);Object.assign(f.rows[f.salePath],{subtotal:140,total:140});
 Object.assign(material,{qty:1,vendida:1,cantidad:1,sub:20});f.body.value[f.otPath+'/materiales'].unshift(oldMaterial);
 f.body.value[f.salePath+'/items'].splice(1,1,oldItem,{...oldItem,qty:1,sub:20,costoUnitarioCompra:6});
 f.body.value[f.salePath+'/subtotal']=160;f.body.value[f.salePath+'/total']=160;
 for(const p of Object.keys(f.body.expectedHashes))f.body.expectedHashes[p]=digest(f.rows[p]);await P.issue(f);
 f.body.value[f.otPath+'/materiales'][0]={...oldMaterial,instalada:3};await assert.rejects(P.issue(f));
});
test('candidato de cobro no reflejado en cabecera mantiene el carril cerrado',async()=>{
 const f=fixture(),I=require('../cotizador/payment-membership-index'),bucket=I.queryPaths({...f.rows[f.salePath],fbKey:'S'})[0];f.rows[bucket]={PAYMENT:true};await assert.rejects(P.issue(f));
});
test('membresía inválida o pendiente no se interpreta como ausencia de pagos',async()=>{
 const f=fixture(),I=require('../cotizador/payment-membership-index');f.rows[I.COVERAGE_PATH].ready=false;await assert.rejects(P.issue(f));
});
test('cambio de cuerpo después de emitir capacidad no ejecuta lecturas privilegiadas',async()=>{
 const f=fixture(),issued=await P.issue(f);f.body.value[f.salePath+'/items'][1].punit=30;let reads=0;await assert.rejects(P.verify({...f,...issued,scope:{get:()=>{reads++;}}}));assert.equal(reads,0);
});
test('gateway limita bypass CAS a la venta probada, mantiene modo command y OT/reclamo como usuario',async()=>{
 const f=fixture(),{createLaborWriteGateway}=require('../cotizador/labor-write-gateway'),checks=[];let commits=0,observed;
 const store={read:f.read,readAsUser:f.readAsUser};
 const guard={run:async(actor,work)=>{observed=actor;const scope={assertActive(){},get:f.read,getAsUser:()=>{throw Error('No disponible en command');},beforeCommit:fn=>checks.push(fn),update:async patch=>{assert.deepEqual({...patch},f.body.value);}};const result=await work(scope);for(const check of checks)await check({readFresh:f.read,readFreshAsUser:f.readAsUser});commits++;return result;}};
 const db={ref:path=>({get:async()=>({val:()=>structuredClone(f.rows[path]??null)})})};
 const gateway=createLaborWriteGateway({guard,store,db,enabled:true});
 assert.deepEqual(await gateway.write(f.actor,f.body),{ok:true,committed:true});assert.equal(commits,1);assert.equal(observed.uid,'u');assert.equal(observed.mode,'command');assert.equal(observed.role,'administrativo');assert.equal(observed.recoverReceipt,true);assert(!f.reads.includes(f.salePath));
});
