'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {openTrial}=require('../cotizador/claim-sale-read-trial-v4');
const {saleRow}=require('../cotizador/commercial-pages-model');
const request={action:'claim.sale.read',claimKey:'r',saleKey:'s'};
const expected={saleKey:'s',saleId:'V1',claimKey:'r',claimId:'R1',date:'2026-12-19',totalCents:10000};
const denied=p=>a.rejects(p,{code:'SV_CLAIM_SALE_DENIED',statusCode:403,message:'Venta de reclamo no disponible.'});
function fixture(uid='a',role='vendedor'){
 const context={uid,role,base:'demo',session:'one',access:1,revision:4,saleRevision:2,claimRevision:3};
 const sale={fbKey:'s',id:'V1',origen:'reclamo',reclamoKey:'r',reclamoFbKey:'r',reclamoId:'R1',
  responsableUid:'b',creadorOriginalUid:'a',fecha:'2026-12-19',total:100,clienteFbKey:'client',
  pagos:[{monto:20}],comisionado:'tech',empleadoUid:'tech',tecnicoFbKey:'tech'};
 const claim={fbKey:'r',id:'R1',ventaFbKey:'s',ventaKey:'s',ventaId:'V1',tecnicoUid:'tech',clienteFbKey:'client'};
 const creation={kind:'sale-created',actorUid:'a',saleKey:'s',saleId:'V1',claimKey:'r',claimId:'R1'};
 const permissions={indiceVersion:2,indiceRevision:4,indiceModulos:{detalle:true,venta:true}};
 const cut={context,claimAuthorized:true,profile:{activo:true,rol:role,uid},reset:{version:1,required:false},permissions,
  sale,claim,creation,summary:saleRow('s',sale,[],{ownerUid:'b'})};
 const log=[];
 let hook;
 const api=openTrial({kind:'v4-fictional',current:()=>context,readCut:async q=>{
  log.push(q);if(hook)await hook(log.length);return cut;
 }});
 return {cut,log,api,read:()=>api.read(request),onRead:fn=>hook=fn};
}
for(const [id,role] of [['a','vendedor'],['b','administrativo'],['root','admin']]){
 test('vista mínima equivalente · '+role,async()=>{
  const f=fixture(id,role),before=structuredClone(f.cut);
  a.deepEqual(await f.read(),expected);a.equal(f.log.length,2);
  for(const q of f.log)a.deepEqual(q,{context:before.context,claimKey:'r',saleKey:'s'});
  a.deepEqual(f.cut,before);a.deepEqual(Object.keys(f.api),['read']);
 });
 test('controles comunes · '+role,async()=>{
  for(const mutate of [
   c=>c.claimAuthorized=false,c=>c.profile.activo=false,c=>c.profile.rol='otro',c=>c.profile.uid='otro',
   c=>c.reset.required=true,c=>c.reset.version++,c=>c.permissions.indiceRevision++,
   c=>c.permissions.indiceModulos.detalle=false,c=>c.permissions.bloqueados=['detalle'],
   c=>c.permissions.bloqueados={detalle:true},c=>c.context.impersonating=true,
   c=>c.context.authUid='otro',c=>c.context.claimRevision=0,c=>c.context.saleRevision=-1,
   c=>c.sale._svPagedSummary=true,c=>c.claim._svListSummary=true,c=>c.claim.eliminado=true,
   c=>c.summary.ownerUid='viejo',c=>c.summary.key='otra',c=>c.summary.number='V2',
   c=>c.summary.date='2026-12-01',c=>c.summary.totalCents++,c=>c.summary.clientRecordKey='otro',
   c=>c.context={...c.context,base:'otra'}
  ]){
   const f=fixture(id,role);mutate(f.cut);await denied(f.read());
  }
 });
 test('nunca aceptar enlaces parciales · '+role,async()=>{
  for(const mutate of [
   c=>delete c.claim.ventaId,c=>delete c.claim.ventaFbKey,c=>c.claim.ventaKey='s2',c=>c.claim.ventaId='V2',
   c=>c.claim.ventaGeneradaFbKey='s2',c=>c.claim.fbKey='r2',c=>c.sale.fbKey='s2',
   c=>delete c.sale.reclamoId,c=>{delete c.sale.reclamoKey;delete c.sale.reclamoFbKey;},
   c=>c.sale.reclamoKey='r2',c=>c.sale.reclamoFbKey='r2',c=>c.sale.reclamoId='R2',
   c=>c.sale.origen='presupuesto',c=>c.claim.clienteFbKey='otro',c=>c.claim.ventaConversionId='otro',
   c=>c.claim.presupuestoFbKey='p',c=>c.sale.reclamoFBKey='otro'
  ]){
   const f=fixture(id,role);mutate(f.cut);await denied(f.read());
  }
 });
}
test('asignación técnica, comisión y terceros sin relación comercial',async()=>{
 for(const role of ['tecnico','tecnico_vendedor','vendedor','administrativo'])await denied(fixture('tech',role).read());
 await denied(fixture('other').read());
});
test('autoría acreditada por alta independiente y UID concordante',async()=>{
 for(const mutate of [
  c=>delete c.creation,c=>c.creation.actorUid='other',c=>c.creation.saleKey='s2',c=>c.creation.claimId='R2',
  c=>c.creation.saleId='V2',c=>c.creation.kind='presupuesto',c=>c.sale.creadoPorUid='b',
  c=>c.sale.creadaPorUid='',c=>{delete c.sale.creadorOriginalUid;c.sale.empleadoUid='a';c.sale.creadaPor='a';}
 ]){
  const f=fixture();mutate(f.cut);await denied(f.read());
 }
 const f=fixture('b');delete f.cut.creation;f.cut.sale.creadoPorUid='otro';
 a.deepEqual(await f.read(),expected);
});
test('conversión exige evidencia del mismo ciclo, incluso con UID derivado',async()=>{
 const f=fixture(),{sale,claim,creation}=f.cut;
 Object.assign(sale,{conversionId:'cycle',presupuestoFbKey:'p'});
 Object.assign(claim,{ventaConversionId:'cycle',presupuestoFbKey:'p'});
 f.cut.summary=saleRow('s',sale,[],{ownerUid:'b'});
 await denied(f.read());
 Object.assign(creation,{conversionId:'cycle',presupuestoFbKey:'p'});
 a.deepEqual(await f.read(),expected);
 creation.conversionId='old';await denied(f.read());
});
test('reasignación entre lecturas invalida el corte aun para quien conserva acceso',async()=>{
 for(const id of ['a','b','c','root']){
  const f=fixture(id,id==='root'?'admin':'vendedor');
  const reassign=()=>{
   f.cut.context.saleRevision++;f.cut.sale.responsableUid='c';f.cut.summary.ownerUid='c';
  };
  if(id==='c'){await denied(f.read());reassign();}
  else{f.onRead(n=>{if(n===2)reassign();});await denied(f.read());}
  if(id==='b')await denied(f.read());else a.deepEqual(await f.read(),expected);
 }
});
test('revocación y cambios durante la entrega, incluso sin avance de revisión',async()=>{
 for(const key of ['uid','role','session','base','access','revision','claimRevision','saleRevision']){
  const f=fixture();f.onRead(n=>{if(n===2){const c=f.cut.context;c[key]=typeof c[key]==='number'?c[key]+1:'cambio';}});
  await denied(f.read());
 }
 for(const mutate of [c=>c.permissions.indiceModulos.detalle=false,c=>c.profile.activo=false,
  c=>c.claimAuthorized=false,c=>delete c.sale.reclamoId,c=>c.sale.responsableUid='c',
  c=>c.creation.actorUid='otro',()=>{throw Error('contenido privado');}]){
  const f=fixture();f.onRead(n=>{if(n===2)mutate(f.cut);});await denied(f.read());
 }
});
test('sin acciones adicionales ni contexto del solicitante',async()=>{
 const f=fixture();
 for(const action of ['payment.read','payment.create','sale.list','sale.edit','sale.assign','commission.read','budget.read'])
  await denied(f.api.read({...request,action}));
 for(const extra of [{role:'admin'},{claimAuthorized:true},{saleKey:'a/b'},{claimKey:''},{creation:f.cut.creation}])
  await denied(f.api.read({...request,...extra}));
 a.equal(f.log.length,0);
 a.throws(()=>openTrial({kind:'online'}),{code:'SV_CLAIM_SALE_DENIED'});
});
