'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {openTrial}=require('../cotizador/claim-sale-read-trial-v4');
const {saleRow}=require('../cotizador/commercial-pages-model');
const request={action:'claim.sale.read',claimKey:'r',saleKey:'s'};
const expected={saleKey:'s',saleId:'V1',claimKey:'r',claimId:'R1',date:'2026-12-19',totalCents:10000};
function session(uid,role='vendedor'){
 const live={uid,role,base:'demo',session:'one',access:1,revision:4,saleRevision:2,claimRevision:3};
 const sale={fbKey:'s',id:'V1',origen:'reclamo',reclamoKey:'r',reclamoId:'R1',
  responsableUid:'b',creadorOriginalUid:'a',fecha:expected.date,total:100,obs:'solo-interno'};
 const claim={fbKey:'r',id:'R1',ventaFbKey:'s',ventaId:'V1',creadorUid:'third'};
 const state={live,sale,claim,reads:0,creation:{kind:'sale-created',actorUid:'a',saleKey:'s',saleId:'V1',claimKey:'r',claimId:'R1'}};
 const current=()=>({...live});
 state.provider=openTrial({kind:'v4-fictional',current,readCut:async()=>{
  const cut={context:current(),profile:{activo:true,rol:role},reset:{version:1,required:false},
   permissions:{indiceVersion:2,indiceRevision:4,indiceModulos:{detalle:true,venta:true}},claimAuthorized:true,
   sale,claim,summary:saleRow('s',sale,[],{ownerUid:sale.responsableUid}),creation:state.creation};
  const snapshot=structuredClone(cut);const turn=++state.reads;state.transform?.(snapshot,turn);
  return snapshot;
 }});
 return state;
}
async function denied(s){
 await assert.rejects(s.provider.read({...request}),e=>e.code==='SV_CLAIM_SALE_DENIED'&&!String(e).includes('solo-interno'));
}
async function accepted(s){assert.deepEqual(await s.provider.read({...request}),expected);}
test('Separar registrador del reclamo, técnico, autor acreditado y responsable',async()=>{
 const third=session('third');third.sale.tecnicoFbKey='third';third.sale.empleadoFbKey='third';
 await denied(third);
 await accepted(session('a'));
 for(const uid of ['a','b','admin']){
  const s=session(uid,uid==='admin'?'admin':'vendedor');
  delete s.creation;
  if(uid==='a')await denied(s);else await accepted(s);
 }
});
test('Una auditoría repetida y autor declarado no sustituyen el comprobante',async()=>{
 const s=session('a');delete s.creation;
 s.sale.audit=[{usuario:'A',accion:'Venta creada automáticamente desde reclamo de soporte',creadorOriginalUid:'a'}];
 s.sale.empleadoUid='a';s.sale.tecnicoFbKey='a';s.claim.creadorUid='a';
 await denied(s);
});
test('Reasignar B a C entre lecturas invalida la respuesta y exige una nueva apertura',async()=>{
 const s=session('b');
 s.transform=(_,turn)=>{if(turn===1){s.sale.responsableUid='c';s.live.saleRevision++;}};
 await denied(s);
 await denied(s);
 for(const uid of ['a','c']){
  const next=session(uid);next.sale.responsableUid='c';next.live.saleRevision++;
  await accepted(next);
 }
});
for(const [name,change] of Object.entries({
 author:c=>c.creation.actorUid='third',claim:c=>c.creation.claimId='R2',
 owner:c=>c.summary.ownerUid='third',active:c=>c.profile.activo=false,
 revision:c=>c.permissions.indiceRevision++,detail:c=>c.permissions.indiceModulos.detalle=false,
 link:c=>c.claim.ventaId='V2',reset:c=>c.reset.required=true
}))test('Cambio en segunda lectura '+name,async()=>{
 const s=session('a');s.transform=(cut,n)=>{if(n===2)change(cut);};
 await denied(s);assert.equal(s.reads,2);
});
test('Misma clave y comprobante de otro ciclo no sirven como origen',async()=>{
 const s=session('a');
 for(const row of [s.sale,s.claim,s.creation])Object.assign(row,{conversionId:'cycle2',presupuestoFbKey:'budget'});
 await accepted(s);
 s.creation.conversionId='cycle1';await denied(s);
 s.creation.conversionId='cycle2';s.creation.presupuestoFbKey='previous';await denied(s);
});
test('El cambio de cuenta al recibir el segundo corte impide entregar el resultado',async()=>{
 const s=session('admin','admin');
 s.transform=(_,turn)=>{if(turn===2)s.live.uid='third';};
 await denied(s);assert.equal(s.reads,2);
});
