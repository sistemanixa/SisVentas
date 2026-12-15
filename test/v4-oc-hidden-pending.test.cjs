'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'../js/modules/purchase-orders.js'),'utf8');
const tick=()=>new Promise(r=>setImmediate(r));
function fixture(id='oc-order-modal-body'){
 const input={value:'3,25'},modal={style:{display:'flex'}},waiting=[];
 const style={display:'grid',getPropertyValue(){return this.display},getPropertyPriority(){return ''},setProperty(k,v){this[k]=v},removeProperty(k){delete this[k]}};
 const element=()=>({dataset:{},setAttribute(){},append(...xs){this.button=xs.at(-1)},remove(){this.removed=true},querySelector(){return null}});
 const body={...element(),id,input,style,querySelectorAll:()=>[],inert:false,isConnected:true,closest:()=>modal,before(n){this.note=n},prepend(n){this.note=n}};
 const button={disabled:false,dataset:{},getAttribute:()=>'ocRegistrarRecepcion()',closest:()=>body};
 body.querySelectorAll=()=>button.dataset.purchasePendingDisabled?[button]:[];
 const state={detailEpoch:1,epoch:1,activeOrder:{fbKey:'o'},activeList:{fbKey:'l'},lists:[{fbKey:'l',_svReadRevision:2}],loaded:{listas_materiales:true},errors:{}};
 const read=()=>new Promise((resolve,reject)=>waiting.push({resolve,reject}));
 const window={SVPurchaseCommercial:{capture:read,hasPending:()=>false},permisoModulo:()=>true,fbGet:read,fbRef:()=>0,SVOperationalReadModel:{index:'summary',parseIndex:(_,x)=>x}};
 const ctx={window,state,renderBalanceCompra(){state.painted=true},document:{querySelectorAll:s=>s.startsWith('#oc-order-modal-body')?[body]:[button],createElement:element},
 PATH_LISTS:'lists',PATH_ORDERS:'orders',commercialSnapshots:new Map([['orders/o',{expectedHash:'v1'}],['lists/l',{expectedHash:'v1'}]]),
 captureReadContext:()=>({epoch:state.epoch}),sameReadContext:c=>c.epoch===state.epoch,applyPurchaseActionVisibility(){},canVerifyPurchasePending:()=>true,verifyCommercialPending(){}};
 vm.runInNewContext(src.slice(src.indexOf('  function applyCommercialPending('),src.indexOf('  async function verifyCommercialPending(')),ctx);
 return {body,button,state,input,waiting,window,apply(pending){state.purchaseCommercialPending=pending;ctx.applyCommercialPending()}};
}
for(const id of ['oc-order-modal-body','oc-material-list-modal-body','oc-manual-modal-body'])test('conserva formulario y bloquea interacción '+id,async()=>{
 const f=fixture(id);f.state.editingOrderKey='o';f.apply(true);a.equal(f.body.style.display,'none');a.equal(f.body.inert,true);a.match(f.body.note.textContent,/Actualizando/);
 f.apply(false);a.equal(f.body.inert,true);f.waiting[0].resolve({expectedHash:'v1'});await tick();
 a.equal(f.body.style.display,'grid');a.equal(f.body.inert,false);a.equal(f.body.input,f.input);a.equal(f.input.value,'3,25');
});
test('otra actualización invalida la respuesta anterior y un cambio impide mostrar precios anteriores',async()=>{
 const f=fixture();f.apply(true);f.apply(false);f.apply(true);f.apply(false);
 f.waiting[0].resolve({expectedHash:'v1'});await tick();a.equal(f.body.inert,true);
 f.waiting[1].resolve({expectedHash:'v2'});await tick();a.equal(f.body.inert,true);a.match(f.body.note.textContent,/cambió/);
});
test('otra sesión descarta la lectura',async()=>{
 const f=fixture();f.apply(true);f.apply(false);f.state.epoch++;f.waiting[0].resolve({expectedHash:'v1'});await tick();a.equal(f.body.inert,true);
});
test('error y reintento conservan el borrador',async()=>{
 const f=fixture();f.apply(true);f.apply(false);f.waiting[0].reject(Error());await tick();a.equal(f.body.inert,true);f.body.note.button.onclick();f.waiting[1].resolve({expectedHash:'v1'});await tick();a.equal(f.body.inert,false);
});
test('balance conserva ocultos los importes mientras difieran las revisiones',async()=>{
 const f=fixture('balance-compra-content');f.apply(true);f.apply(false);f.waiting[0].resolve({val:()=>({l:{_svReadRevision:3}})});await tick();a.equal(f.body.inert,true);
 a.equal(f.state.painted,undefined);f.state.lists[0]._svReadRevision=3;f.apply(false);f.waiting[1].resolve({val:()=>({l:{_svReadRevision:3}})});await tick();a.equal(f.state.painted,true);a.equal(f.body.inert,false);
});
test('verificar guardado sigue fuera del contenido oculto',()=>{
 const f=fixture();f.state.commercialUncertain=true;f.window.SVPurchaseCommercial.hasPending=()=>true;f.apply(false);a.equal(f.body.note.button.dataset.purchaseKind,'resolve');a.equal(f.body.inert,true);
});
test('no habilita el guardado al caer el aviso antes de la captura ni altera un bloqueo previo',async()=>{
 for(const disabled of [true,false]){
  const f=fixture();f.button.disabled=disabled;f.apply(true);f.apply(false);
  a.equal(f.button.disabled,true);f.waiting[0].resolve({expectedHash:'v1'});await tick();
  a.equal(f.button.disabled,disabled);
 }
});
