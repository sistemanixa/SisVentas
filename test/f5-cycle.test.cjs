'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {fixture}=require('./helpers/claim-sale-creation-demo.cjs');
const {openTrial}=require('../cotizador/claim-sale-retire-trial-v4');
const {openPointTrial}=require('../cotizador/claim-sale-point-trial-v4');
const {digest,child,createLaborGuard}=require('../cotizador/labor-guard');
const sale='sisventas/ventas/s',claim='sisventas/reclamos/r',active='sv_claim_sale_creation/v1/bySale/s';
const summary='sv_commercial_pages/v1/records/sales/s';
const request={action:'claim.sale.read',claimKey:'r',saleKey:'s'};
const expected={saleKey:'s',claimKey:'r',claimId:'r',saleId:'V1',date:'2026-12-19',totalCents:10000};
function point(f,uid,override={}){
 const role=f.state.sv_chat_roles[uid].rol;
 const current=()=>({uid,role,base:'demo',session:'one',access:1,revision:1,saleRevision:f.b.commits.length,claimRevision:f.b.commits.length});
 const withSnapshot=async(context,read)=>{
  const copy=structuredClone(f.state),revision=digest(copy);
  const point=p=>Object.hasOwn(override,p)?override[p]:child(copy,p.split('/'));
  return read({base:'demo',context:current(),readPoint:point,
   readClaimAsUser:(path,who)=>({value:point(path),authorized:path===claim&&who.uid===uid&&context.uid===uid,revision:context.claimRevision}),
   revisionOf:path=>path===sale?context.saleRevision:null,isCurrent:()=>digest(f.state)===revision});
 };
 return {current,port:openPointTrial({kind:'v4-fictional',current,withSnapshot})};
}
function reader(f,uid,override){
 return point(f,uid,override).port.read(request);
}
async function reassign(f,to,opId){
 const source=require('./helpers/active-app').readActiveApp().source;
 const fn=source.match(/^function cambiosCreadorComercial\([^]*?^}/m)[0];
 const change=require('node:vm').runInNewContext('('+fn+')');
 const guard=createLaborGuard({store:f.b.store,commercialPages:true,clientAccounts:true,clientHistory:true,
  operationalSummaries:true,saleDeleteRelations:true,saleFinancialDependencies:true});
 await guard.run({uid:'admin',claims:{uid:'admin',svAccessVersion:1},mode:'user',role:'admin',operation:'demo-reassign',opId,transportDigest:digest({sale,to})},async scope=>{
  const original=await scope.get(sale);
  const changes=structuredClone(change(original,'venta',{uid:to,nombre:'Otro',rol:'vendedor'},'Demo'));
  await scope.update({[sale]:{...original,...changes}});
  return {ok:true,committed:true};
 });
}
async function initialClaim(){
 const f=await fixture({sinId:true}),{state,b}=f;
 // Perfiles sintéticos fijos durante todo el ciclo.
 const admin={...f.actor,uid:'admin'};
 f.actor.role='vendedor';
 state.sv_permisos.vendedor=structuredClone(state.sv_permisos.admin);
 state.sv_permisos.admin.acciones={ventas:{eliminar:true},soporte:{eliminar:true}};
 for(const uid of ['u','admin','b','tech','otherOwner']){
  state.sv_chat_roles[uid]={activo:true,rol:uid==='admin'?'admin':'vendedor'};
  state.sv_access_resets[uid]={version:1,required:false};
 }
 const permissions=digest(state.sv_permisos);
 await f.open().create(f.command);
 return {f,state,b,admin,permissions};
}
test('F5 navegación desde el botón retira la lectura en vuelo y la ficha visible',async()=>{
 const {f,state,b}=await initialClaim();
 await reassign(f,'b','assign-demo-01');
 a.equal(b.get(summary).ownerUid,'b');
 const before=digest(state),selector=require('./helpers/f5-support-selector.cjs');
 for(const uid of ['u','b']){
  const {port,current}=point(f,uid);
  let leave;
  const observed={read(input){const result=port.read(input);leave?.();return result;}};
  await selector(f,uid,{port:observed,current},true,async({c,click,region,requests,full})=>{
   c.CustomEvent=CustomEvent;
   const page=id=>{
    c.location.hash='#/'+id;
    c.document.querySelector=q=>q==='.page.active'?{id:'page-'+id}:null;
    c.SisVentas.Access.emit('page-changed',{page:id});
   };
   const blank=()=>{a.equal(region.hidden,true);a.equal(region.textContent,'');};
   leave=()=>{page('dashboard');blank();page('soporte');};
   a.equal(await click(),false);blank();
   a.deepEqual(requests,[request]);
   leave=null;
   c.spAbrirModal('r');
   a.equal(await click(),true);a.equal(region.hidden,false);a.match(region.textContent,/Venta V1/);
   page('dashboard');blank();page('soporte');blank();
   a.deepEqual(requests,[request,request]);a.deepEqual(full,[]);
  });
 }
 a.equal(digest(state),before);
});
test('F5 alta sin id, reasignación, lectura por vínculo, retiro y ciclo nuevo',async()=>{
 const {f,state,b,admin,permissions}=await initialClaim();
 const event=b.get(active),origin='sv_labor_receipts/'+f.command.id,old=b.get(origin);
 a.equal(event.creation.actorUid,'u');
 a.equal(b.get(claim).id,undefined);a.equal(b.get(claim).numero,undefined);
 a.equal(b.get(sale).reclamoId,'r');
 await reassign(f,'b','assign-demo-01');
 a.equal(b.get(summary).ownerUid,'b');
 a.deepEqual(b.get(active),event);
 for(const uid of ['u','b','admin'])a.deepEqual(await reader(f,uid),expected);
 const selector=require('./helpers/f5-support-selector.cjs');
 const beforeView=digest(state);
 for(const uid of ['u','b','tech'])await selector(f,uid,point(f,uid),uid!=='tech');
 a.equal(digest(state),beforeView);
 const denied={code:'SV_CLAIM_SALE_DENIED'};
 await a.rejects(reader(f,'tech'),denied);
 let revision;
 const store={...b.store,saleDeleteFenceReady:true,saleDeleteActivityFenceReady:true,
  saleDeleteFinancialEvidence:require('../cotizador/sale-financial-dependencies-provider').create(),
  async readAsUser(path,actor){a.equal(actor.uid,'admin');return b.get(path);},
  async query(path,field,value){
   a.match(path,/^sisventas\/.+/);a.ok(value!=null);
   return Object.fromEntries(Object.entries(b.get(path)||{}).filter(([,v])=>v?.[field]===value));
  },
  async acquire(lease){await b.store.acquire(lease);revision=digest(state);},
  async commitIfCurrent(patch,lease,id,validate){
   validate(b.get);a.equal(revision,digest(state));
   await b.store.commit(patch,lease,id);
  }
 };
 const open=()=>openTrial({kind:'v4-fictional',store,current:()=>admin,authorize:async()=>({uid:'admin',claims:{uid:'admin',svAccessVersion:1}})});
 const body={id:'remove-demo-01',reclamoKey:'r',expectedHash:digest(b.get(claim)),mode:'detach-sale',targetKey:'s',targetHash:digest(b.get(sale))};
 const input={body,saleKey:'s',creationId:f.command.id},removed=await open()(input);
 for(const uid of ['u','b','admin'])await a.rejects(reader(f,uid),denied);
 a.equal(b.get(active),null);
 const next={...f.command,id:'create-demo-02',claimHash:digest(b.get(claim))};
 await f.open().create(next);
 a.equal(b.get(active).operationId,next.id);
 a.deepEqual(await reader(f,'u'),expected);
 a.deepEqual(await reader(f,'admin'),expected);
 await a.rejects(reader(f,'b'),denied);
 await selector(f,'b',point(f,'b'),false);
 await reassign(f,'otherOwner','assign-demo-02');
 a.equal(b.get(summary).ownerUid,'otherOwner');
 for(const uid of ['u','otherOwner','admin'])a.deepEqual(await reader(f,uid),expected);
 await a.rejects(reader(f,'b'),denied);
 const newReceipt='sv_labor_receipts/'+next.id;
 await a.rejects(reader(f,'u',{[active]:event}),denied);
 await a.rejects(reader(f,'u',{[newReceipt]:old}),denied);
 await a.rejects(reader(f,'u',{[active]:event,[newReceipt]:old}),denied);
 a.deepEqual(b.get('sv_claim_sale_creation/v1/retired/'+f.command.id).event,event);
 const stable=digest(state);
 await a.rejects(f.open().recover(f.command),{code:'SV_CLAIM_SALE_CREATE_REVIEW'});
 a.deepEqual(await open()(input),removed);
 await a.rejects(open()({...input,body:{...body,id:'remove-demo-02',expectedHash:digest(b.get(claim)),targetHash:digest(b.get(sale))}}),{code:'SV_RETIRE_REVIEW'});
 a.equal(b.commits.length,5);
 a.equal(digest(state),stable);
 a.deepEqual(b.get(origin),old);
 a.equal(digest(state.sv_permisos),permissions);
});
