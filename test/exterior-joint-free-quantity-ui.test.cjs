'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const base=process.env.SV_EXTERIOR_UI_ROOT||path.join(__dirname,'..');
const {createDocument,Element}=require(path.join(base,'test/helpers/exterior-tabs-dom.cjs'));
if(!Element.prototype.replaceChildren)Element.prototype.replaceChildren=function(...children){this.textContent='';this.append(...children);};
async function fixture(needs=[3,3]){
 const document=createDocument();document.documentElement=document.body;const saved=[];
 const root={SVInventoryBalance:require(path.join(base,"js/core/inventory-balance.v1.js")),document,currentUserUid:'fixture',currentRole:'admin',PERMISOS_ROLES:{admin:{indiceRevision:1}},fbAuth:{currentUser:{uid:'fixture'}},fbDB:{},permisoModulo:()=>true,obtenerDolarReferenciaProducto:()=>({valor:1000}),addEventListener(){},removeEventListener(){},requestAnimationFrame:f=>f(),cancelAnimationFrame(){},SVCommercialMoney:require(path.join(base,'js/core/commercial-money.v1.js'))};
 const c={window:root,document,console,structuredClone,setTimeout,clearTimeout};vm.createContext(c);vm.runInContext(fs.readFileSync(path.join(base,'js/modules/exterior-preparation.js'),'utf8'),c);
 const rows=['a','b'].map((id,index)=>({key:'P|'+id+':0|E',productKey:'P',code:'P',description:'Producto ficticio',sourceListId:id,sourceLine:id+':0',needed:needs[index],qty:needs[index],baselinePart:21000,providerKey:'E',include:true}));
 const draft={version:6,chosen:'remote',parameters:{usd:1000,usdMode:'manual',usdt:1000,expensesInitialized:true,remoteTotalARS:6000,revenue:120000,baseline:42000},rows:rows.map(r=>({...r,method:'exterior',agreed:12,requestedQty:needs[0]===3?r.needed:0,existing:0,reference:{providerKey:'E',currency:'USD',amount:10}}))};
 const original=structuredClone(draft);
 await root.SVExteriorPreparation.open({joint:true,rows,catalog:[{key:'P',providers:[{proveedorKey:'E',nombre:'Exterior',exterior:true,usd:10}]}],saved:draft,available:()=>0,watchProjection(cb){cb({pending:false,error:false});return()=>{};},async saveDraft(snapshot){saved.push(structuredClone(snapshot));return structuredClone(snapshot);}});
 async function event(target,type){const chain=[];for(let n=target;n;n=n.parentElement)chain.push(n);for(const n of chain)for(const callback of n.listeners.get(type)||[])await callback({target,preventDefault(){}});}
 return {document,saved,draft,original,field:()=>document.querySelector('[data-field=requestedQty]'),async buy(qty){const input=this.field();input.value=String(qty);await event(input,'input');},async save(){await event(document.querySelector('[data-save]'),'click');},root};
}
for(const qty of [1,8]){
 test('conjunto UI compra '+qty+' conserva acuerdo, origen, precio y total al guardar',async()=>{
  const f=await fixture();assert.equal(f.document.querySelectorAll('[data-field=requestedQty]').length,1,'mismo SKU agrupado');
  const input=f.field();await f.buy(qty);assert.equal(f.field(),input,'sin reconstrucción del control al escribir');assert.equal(f.document.querySelector('[data-field=agreed]').value,'12','no cambia por catálogo actual 10');
  assert.match(f.document.querySelector('[data-purchase-total=exterior]').textContent,new RegExp((qty*12000).toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2}).replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
  await f.save();assert.equal(f.saved.length,1);const s=f.saved[0];assert.equal(s.rows.reduce((n,r)=>n+Number(r.qty),0),qty);assert.equal(s.result.orderTotal,qty*12000+6000);assert.deepEqual(s.rows.map(r=>[r.sourceListId,r.sourceLine,r.needed,r.agreed]),[['a','a:0',3,12],['b','b:0',3,12]]);assert.equal(s.result.logistics,6000);assert.deepEqual(f.draft,f.original,'no reescribe histórico recibido');assert.equal(f.document.querySelectorAll('button').some(b=>b.textContent.trim()==='Separar'),false);
 });
 test('conjunto UI compra '+qty+' no exige igualar cantidad vendida para quedar completo',async()=>{const f=await fixture();await f.buy(qty);await f.save();assert.equal(f.saved.length,1);assert.equal(f.saved[0].complete,true,JSON.stringify(f.saved[0].pending));assert.doesNotMatch(f.document.querySelector('.ep-profit').textContent,/falta resolver cantidades/);});
}
test('otro actor no guarda la compra conjunta después de editar cantidades',async()=>{const f=await fixture();await f.buy(8);f.root.currentUserUid='otro';await f.save();assert.equal(f.saved.length,0);assert.deepEqual(f.draft,f.original);});

test('metros agrupados se reparten en 0,10 y 0,20 sin residuos y rechazan un tercer decimal nuevo',async()=>{
 const f=await fixture([0.1,0.2]);await f.buy('0.25');await f.buy('0.30');await f.buy('0.301');await f.save();
 assert.equal(f.saved.length,1);assert.deepEqual(f.saved[0].rows.map(r=>r.qty),[0.1,0.2]);assert.equal(f.saved[0].complete,true);
});

test('la cantidad acepta coma o punto y limita el tercer decimal sin aviso',async()=>{
 for(const text of ['0,301','0.301']){
  const f=await fixture([0.1,0.2]);
  await f.buy(text);
  assert.equal(f.field().value,text.slice(0,-1));
  assert.equal(f.field().getAttribute('inputmode'),'decimal');
  assert.doesNotMatch(f.document.querySelector('[role=status]').textContent,/decimal/i);
  await f.save();assert.deepEqual(f.saved[0].rows.map(r=>r.qty),[0.1,0.2]);
 }
});
