'use strict';
const path=require('node:path'),fs=require('node:fs');
const {initial,cancellation,seedLinkedSale}=require('./v4-oc-draft-cancel.fixture.cjs');
module.exports=async function mount({width}){
 const {data,origins}=await initial(),x=await require('./purchase-commercial-browser.cjs')({width,initial:data}),root=path.resolve(__dirname,'../..');
 try{
  x.f.state.sv_purchase_receipt_origins=origins;await seedLinkedSale(x.f.state);
  const api=cancellation(x.f.state,{onCommit:async(patch,state)=>{x.f.writes.push(patch);await x.page.evaluate(state=>applyFixtureState(state),state);}});
  await x.page.exposeFunction('fixtureAnnulRead',api.readFresh);await x.page.exposeFunction('fixtureAnnulSend',api.sendIntent);
  for(const file of ['js/core/commercial-money.v1.js','js/core/inventory-balance.v1.js','js/core/v4/receipt-annul-session.js'])await x.page.addScriptTag({content:fs.readFileSync(path.join(root,file),'utf8')});
  await x.page.evaluate(permissions=>{
   if(permissions.admin.indiceRevision!==window.PERMISOS_ROLES.admin.indiceRevision)throw Error('Fixture permission revision changed after SDK startup');
   window.PERMISOS_ROLES=permissions;
   const user=fbAuth.currentUser,db=fbDB,role=currentRole,revision=PERMISOS_ROLES[role].indiceRevision,epoch=window._svOperacionesSesionEpoch||0;
   const current=()=>fbAuth.currentUser===user&&currentUserUid===user.uid&&fbDB===db&&currentRole===role&&PERMISOS_ROLES[role].indiceRevision===revision&&(window._svOperacionesSesionEpoch||0)===epoch;
   const port=SVReceiptAnnulSessionV4.create({databaseId:'draft_demo',cutId:'fixture-cut',storage:sessionStorage,capture:()=>({uid:user.uid}),current,operationId:()=> 'draft-ui-annul-1',now:()=>300,readFresh:fixtureAnnulRead,sendIntent:fixtureAnnulSend});SisVentasCompras.installCancellation(port);
  },structuredClone(x.f.state.sv_permisos));
  return {...x,annul:api,initial:data,receivedNumber:data.ordenes.order.numero};
 }catch(error){await x.close();throw error;}
};
