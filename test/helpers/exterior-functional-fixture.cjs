'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const sourceRoot=path.resolve(process.env.SV_PURCHASE_SOURCE_ROOT||path.join(__dirname,'../..'));
const source=fs.readFileSync(path.join(sourceRoot,'js/modules/purchase-orders.js'),'utf8');
const Prep=require(path.join(sourceRoot,'js/modules/exterior-preparation.js')),Plan=require(path.join(sourceRoot,'js/core/purchase-exterior-close-plan.v1.js'));
const clone=structuredClone;
async function fixture(){
 const list={fbKey:'L',estado:'preparacion',origen:'venta',ventaFbKey:'S',simuladorParaguay:{version:6,parameters:{usd:100,usdMode:'manual',usdtExchange:'manual'}},items:[{linea:0,productoKey:'P',codigo:'A',cantidadNecesaria:1,cantidadComprar:1,usarExistente:0,incluir:true,descripcion:'Producto ficticio',proveedorKey:'F',proveedor:'Proveedor ficticio',costoUnitario:500}]};
 const sale={id:'V1',cliente:'Cliente ficticio',subtotal:1000,iva:210,total:1210,descuento:0,observaciones:'Cambio de otro usuario',audit:{antiguo:{accion:'Venta editada'}},pagos:[{id:'pago-original'}],comisionados:['empleado-original'],items:[{productoKey:'P',cod:'A',qty:1,punit:1000,sub:1000,costoUnitarioCompra:500,costoTotalCompra:500,costoUnitarioPresupuestado:500,costoTotalPresupuestado:500}]};
 const inventory={P:{general:7,reservado:2,consumido:1,enCompra:3,asignaciones:{ajena:{reservado:2,consumido:1,liberado:0}},operaciones:{pasada:50}}};
 const business={listas_materiales:{L:clone(list)},ventas:{S:clone(sale)},inventario_operativo:clone(inventory),ordenes:{},pagos:{original:{ventaFbKey:'S',monto:10}},comisiones:{original:{ventaFbKey:'S',monto:5}}};
 const snapshot=Prep.calculateDraft({parameters:{usd:100,usdMode:'manual',payment:'USD',usdtExchange:'manual',remoteTotalARS:0,revenue:1000,baseline:500},rows:[{key:'P|0|F',productKey:'P',code:'A',description:'Producto ficticio',sourceLine:0,method:'exterior',providerKey:'F',provider:'Proveedor ficticio',needed:1,existing:0,qty:1,agreed:2,baselineUnit:500}],extras:[],chosen:'remote'});
 let draft=null,opened,sequence=0;const calls=[],commits=[],reads=[],notices=[];
 const currentUser={uid:'fixture_admin'},window={currentUserUid:'fixture_admin',currentUser:'Administrador ficticio',currentRole:'admin',fbAuth:{currentUser},fbDB:{},PERMISOS_ROLES:{admin:{indiceRevision:1}},permisoModulo:()=>true,svCapturarContextoOperacion:()=>()=>true,SVPurchasePDF:{},SVExteriorPreparation:{open:ctx=>{opened=ctx;},previousExpenses:()=>null},SVPurchaseExteriorClosePlan:Plan,prodData:{},proveedoresData:[],notify:message=>notices.push(message),SVGuardedWrites:{errorMessage:error=>error.message},fbRef:(_db,p)=>p,fbGet:async p=>{reads.push(p);const keys=p.split('/');return{val:()=>clone(business[keys[1]]?.[keys[2]]??null)};}};
 const api={captureDraft:async()=>({draft:clone(draft),revision:draft?.revision??0}),watchDraft:()=>()=>{},hasPending:()=>false,resolvePending:async()=>({pending:false})};
 for(const action of ['saveDraft','discardDraft','closeExteriorPurchase'])api[action]=async input=>{
  assert.equal(input.listKey,'L');assert.equal(input.expectedRevision,draft?.revision??0,'La preparación cambió; no se reemplaza una revisión nueva');
  calls.push({action,input:clone(input)});const operationId='functional_operation_'+(++sequence),kind={saveDraft:'exterior-draft-save',discardDraft:'exterior-draft-discard',closeExteriorPurchase:'exterior-close'}[action];
  if(action==='closeExteriorPurchase'){
   const raw=clone(business.listas_materiales.L),base={listKey:'L',list:raw,draft:clone(draft),simulator:input.snapshot,operationId,expectedDraftRevision:input.expectedRevision,actorUid:window.currentUserUid,stamp:100,date:'2026-12-05',sales:clone(business.ventas),inventory:clone(business.inventario_operativo),providers:{F:{activo:true,nombre:'Proveedor ficticio'}}};
   base.orders=Object.fromEntries(Plan.orderKeysFor(base).map(key=>[key,null]));const plan=Plan.plan(base);
   for(const row of plan.records){const [,domain,key]=row.path.split('/');assert.deepEqual(business[domain]?.[key]??null,row.before);business[domain]??={};business[domain][key]=clone(row.after);}
   draft=clone(plan.draftAfter);commits.push(plan);
  }else draft={...draft,schema:1,flow:'exterior-direct',status:action==='discardDraft'?'discarded':'draft',revision:input.expectedRevision+1,operationId,simulator:clone(input.snapshot||draft?.simulator),documents:{...draft?.documents,...input.documents}};
  return{committed:true,projected:true,operationId,draftRevision:draft.revision,kind,listKey:'L'};
 };
 window.SVPurchaseExteriorDirect=api;
 vm.runInNewContext(source,{window,document:{addEventListener(){},getElementById:()=>null,querySelectorAll:()=>[]},structuredClone,console,setTimeout,clearTimeout,URL,AbortController},{filename:'purchase-orders.js'});
 const state=window.SisVentasCompras.state;state.activeList=list;state.lists=[list];
 return{window,list,business,snapshot,calls,commits,reads,notices,draft:()=>draft,setDraft:value=>{draft=clone(value);},open:async()=>{await window.ocAbrirSimuladorParaguay();assert.ok(opened,'real public exterior entry point opened');return opened;}};
}
module.exports={fixture};
