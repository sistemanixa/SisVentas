'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {fixture}=require('./helpers/claim-sale-creation-demo.cjs');
const ownership=require('./helpers/commercial-ownership-fixtures.cjs');
const {saleRow}=require('../cotizador/commercial-pages-model');
const {openPointTrial}=require('../cotizador/claim-sale-point-trial-v4');
const {verifyCreation}=require('../cotizador/claim-sale-creation-trial-v4');
const input={action:'claim.sale.read',claimKey:'r',saleKey:'s'};
const path='sisventas/ventas/s',claimPath='sisventas/reclamos/r';
async function setup(registrar='other'){
 const source=await fixture({sinId:true});
 if(registrar!=='other'){
  source.state.sisventas.reclamos.r.creadorUid=registrar;
  const index=require('../cotizador/sale-delete-target-index');
  const image=Object.fromEntries(index.roots.map(p=>[p,source.b.get(p)]));
  const prepared=await index.prepare(image,{generation:'registrar-demo'});
  require('./helpers/labor-ui-flow.cjs').apply(source.state,prepared.patch);
  source.command.claimHash=require('../cotizador/labor-guard').digest(source.b.get(claimPath));
 }
 const created=await source.open().create(source.command);a.equal(created.committed,true);
 const claim=source.b.get(claimPath),commercial=ownership.fixture();
 a.equal(claim.creadorUid,registrar);a.equal(claim.tecnicoUid,'tech');
 commercial.db.root.sisventas.ventas.s=source.b.get(path);
 const currentSale=()=>structuredClone(commercial.db.root.sisventas.ventas.s);
 const event=source.b.get('sv_claim_sale_creation/v1/bySale/s');
 const receipt=source.b.get('sv_labor_receipts/'+source.command.id);
 a.equal(event.creation.actorUid,'u');a.equal(receipt.actorUid,'u');
 a.equal(currentSale().creadorOriginalUid,'u');
 const proof=()=>verifyCreation({claimKey:'r',saleKey:'s',sale:currentSale(),claim,context:source.actor,readPoint:source.b.get});
 async function assign(uid){
  const before=currentSale();
  const assigned=await commercial.api.assign(await commercial.auth('admin'),{
   id:'s',uid,revision:before.responsableRevision||0,owner:before.responsableUid});
  a.equal(assigned.record.responsableUid,uid);
  a.equal(assigned.record.creadorOriginalUid,'u');
  a.equal((await proof()).actorUid,'u');
 }
 function reader(uid,hook=()=>{}){
  // Misma habilitación de módulos para aislar la relación. No se modifica ningún perfil persistente.
  const role=uid==='admin'?'admin':uid==='tech'?'tecnico_vendedor':uid==='b'?'administrativo':'vendedor';
  const state={authorized:true,revision:1,cuts:0};
  const current=()=>({base:'demo',session:'reader',uid,role,access:1,revision:state.revision,
   claimRevision:1,saleRevision:1+(currentSale().responsableRevision||0)});
  const provider=openPointTrial({kind:'v4-fictional',current,withSnapshot:async(context,read)=>{
   const sale=currentSale(),turn=++state.cuts;
   const values={
    ['sv_chat_roles/'+uid]:{uid,rol:role,activo:true},
    ['sv_access_resets/'+uid]:{version:1,required:false},
    ['sv_permisos/'+role]:{indiceVersion:2,indiceRevision:state.revision,indiceModulos:{soporte:true,detalle:true,venta:true}},
    [path]:sale,'sv_commercial_pages/v1/records/sales/s':saleRow('s',sale,[],{ownerUid:sale.responsableUid}),
    'sv_claim_sale_creation/v1/bySale/s':event,['sv_labor_receipts/'+source.command.id]:receipt
   };
   const cut=await read({context,base:'demo',readPoint:p=>{a.ok(Object.hasOwn(values,p));return values[p];},
    readClaimAsUser:(p,c)=>({authorized:state.authorized&&p===claimPath&&c.uid===uid,revision:1,value:claim}),
    revisionOf:p=>p===path?context.saleRevision:null,isCurrent:()=>true});
   await hook(turn,state);return cut;
  }});
  return {state,read:()=>provider.read(input)};
 }
 return {reader,assign,claim,currentSale};
}
async function expectRead(reader,allowed){
 if(!allowed){await a.rejects(reader.read(),{code:'SV_CLAIM_SALE_DENIED'});return;}
 a.deepEqual(await reader.read(),{claimId:'r',claimKey:'r',saleKey:'s',saleId:'V1',totalCents:10000,date:'2026-12-19'});
}
test('Un alta, registrador distinto, dos reasignaciones comerciales y seis cuentas',async t=>{
 const f=await setup();
 for(const owner of ['u','b','a']){
  if(owner!=='u')await f.assign(owner);
  for(const uid of ['other','u','b','a','admin','tech']){
   const allowed=uid==='admin'||uid==='u'||uid===owner;
   const reader=f.reader(uid);await expectRead(reader,allowed);
   t.diagnostic(JSON.stringify({owner,uid,allowed,cuts:reader.state.cuts}));
  }
 }
});
test('Reasignación entre cortes retira la lectura anterior aun con módulos vigentes',async()=>{
 const f=await setup();await f.assign('b');
 const old=f.reader('b',async n=>{if(n===1)await f.assign('a');});
 await expectRead(old,false);a.equal(old.state.cuts,1);
 await expectRead(f.reader('a'),true);await expectRead(f.reader('b'),false);
 await expectRead(f.reader('u'),true);await expectRead(f.reader('other'),false);
});
test('Revocación puntual y revisión cambiada tras la lectura para cada vía válida',async()=>{
 const f=await setup();await f.assign('b');
 for(const uid of ['u','b','admin']){
  const revoked=f.reader(uid,(n,s)=>{if(n===1)s.authorized=false;});
  await expectRead(revoked,false);a.equal(revoked.state.cuts,2);
  const changed=f.reader(uid,(n,s)=>{if(n===2)s.revision++;});
  await expectRead(changed,false);a.equal(changed.state.cuts,2);
 }
});
test('El registrador accede sólo durante su asignación y pierde la lectura al reasignar',async()=>{
 const f=await setup('b');
 await expectRead(f.reader('b'),false);
 await f.assign('b');await expectRead(f.reader('b'),true);
 await f.assign('a');await expectRead(f.reader('b'),false);
 a.equal(f.claim.creadorUid,'b');a.equal(f.currentSale().creadorOriginalUid,'u');
});
