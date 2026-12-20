'use strict';
const fs=require('node:fs'),vm=require('node:vm'),a=require('node:assert/strict');
const {openTrial,verifyCreation}=require('../../cotizador/claim-sale-creation-trial-v4');
const {digest,child}=require('../../cotizador/labor-guard');
const {apply}=require('./labor-ui-flow.cjs');
const G=require('../../cotizador/sale-delete-target-index'),F=require('../../cotizador/sale-financial-dependencies-model');
async function fixture({sinId=false,numero}={}){
 const claim={id:'R1',estado:'nuevo',clienteFbKey:'c',tecnicoUid:'tech',creadorUid:'other'};
 if(sinId)delete claim.id;
 if(numero!==undefined)claim.numero=numero;
 const b=await require('./coordinated-backend.cjs').createCoordinatedBackend({ventas:{},reclamos:{r:claim}});
 const {state}=b;
 state.sv_access_resets={u:{version:1,required:false}};
 state.sv_permisos={admin:{indiceVersion:2,indiceRevision:1,indiceModulos:{soporte:true,venta:true,detalle:true},acciones:{ventas:{crear:true}}}};
 apply(state,(await G.prepare(Object.fromEntries(G.roots.map(p=>[p,child(state,p.split('/'))])),{generation:'demo-links'})).patch);
 apply(state,(await F.prepare({ventas:{},gastos:{},ctaemp:{},comisiones_generacion:{},sv_commission_generation:{}},{generation:'demo-financial'})).patch);
 const actor={uid:'u',role:'admin',revision:1,access:1,session:'one',base:'demo',active:true,claimWriteAuthorized:true};
 const root={currentUserUid:'u',currentRole:'admin',currentUser:'Demo',document:{},
  obtenerProductoPorCodigoVenta:()=>({compraARS:30}),obtenerCostoUnitarioVenta:()=>30};
 root.window=root;
 vm.runInNewContext(fs.readFileSync(require.resolve('../../js/modules/commercial-document-controls.js'),'utf8'),root);
 root.SVSaleCosts=require('../../js/core/sale-costs.v1').create(root);
 const writer=require('../../js/core/sale-writer.v1').create(root);
 const hooks={};
 const store={...b.store,commitIfCurrent(patch,lease,identity,assertCurrent){
  hooks.before?.();assertCurrent(b.get);
  const committed=b.store.commit(patch,lease,identity);
  return committed.then(()=>hooks.after?.());
 }};
 const authorize=()=>b.gateway.authorize({method:'POST',url:'/laboral/escritura',headers:{authorization:'Bearer fixture-token'}});
 const open=()=>openTrial({kind:'v4-fictional',store,authorize,current:()=>actor,prepareSale:d=>writer.prepare(d)});
 const command={id:'create-demo-01',claimKey:'r',saleKey:'s',claimHash:digest(claim),
  draft:{id:'V1',fecha:'2026-12-19',items:[{cod:'VIS',qty:1,punit:100}],conIva:false}};
 const verify=()=>verifyCreation({claimKey:'r',saleKey:'s',sale:b.get('sisventas/ventas/s'),claim:b.get('sisventas/reclamos/r'),context:actor,readPoint:b.get});
 return {b,state,open,command,hooks,verify,actor};
}
module.exports={fixture};
