'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=process.env.SV_CLASSIC_MODULE_ROOT||path.resolve(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const app=process.env.SV_CLASSIC_BRIDGE_APP?fs.readFileSync(process.env.SV_CLASSIC_BRIDGE_APP,'utf8'):require('./helpers/active-app').readActiveApp().source;
const bridge=app.slice(app.indexOf('async function _svRunClassicVerification('),app.indexOf('function _svClassicResultHTML('));
const runtime=require(process.env.SV_CLASSIC_BRIDGE_RUNTIME||path.join(root,'js/modules/product-picker-runtime.js'));
const core=require(path.join(root,'js/core/product-picker.js')),bindings=require(path.join(root,'js/core/product-picker-bindings.js'));
const warranty={state:'si',months:12,start:'entrega',serialRequired:true};
const reference={amount:65,currency:'USD',providerKey:'py',providerName:'PY',priceDate:''};
function prepare(consumer,options,quote,incorporation){
 const points=[],applied=[],sku={productKey:'prod',code:'CAM',name:'Cámara ficticia',unit:'Unidad'};
 let approvals=0,active=true;
 const source={async verify(args){points.push(args);return {selection:{productKey:sku.productKey},code:sku.code,name:sku.name,unit:sku.unit,quote,...(incorporation?{incorporation}:{}),checkedAt:1};},
  async search(){return {items:[{...sku,indicativeQuote:quote}],nextCursor:null};}};
 const selector=runtime.create({core,bindings,source,host:{create:()=>({open(){assert.fail('Debe conservar el control anterior');}})}});
 const context={window:{SVProductSelector:selector},_svManualClassicContext:null,_svLegacyReviewOpen:false,notify:message=>assert.fail(message),svConfirm:async()=>{approvals++;return true;}};
 vm.runInNewContext(bridge,context);
 return {sku,selector,points,applied,context,get approvals(){return approvals;},revoke(){active=false;},
  parts:{consumer,captureContext:()=>({allowed:active,epoch:1,uid:'fixture',role:'admin',permissionRevision:1}),getContext:()=>options,onAdd:(item,line)=>applied.push({item,line})}};
}
for(const [consumer,options,quote,incorporation] of [
 ['kits',{documentId:'kit',operation:'create'},{amount:7,currency:'ARS',basis:'unit-cost'}],
 ['ot-adicional',{documentId:'ot',otKey:'ot',currency:'ARS'},{amount:101,currency:'ARS',basis:'unit-sale'}],
 ['ot-correccion',{documentId:'ot',otKey:'ot',rowIndex:0,currency:'ARS'},{amount:102,currency:'ARS',basis:'unit-sale'}],
 ['distribuidora-comprobante',{documentId:'doc',currency:'USD'},{amount:103,currency:'USD',basis:'unit-sale'},{warranty}],
 ['distribuidora-lista',{documentId:'lista',currency:'USD'},{amount:104,currency:'USD',basis:'unit-sale'},{providerReference:reference}]
])test(consumer+' usa el puente real para revisar y luego incorporar una sola vez',async()=>{
 const s=prepare(consumer,options,quote,incorporation);
 const result=await s.context.verificarSeleccionProductoClasico({...s.parts,candidate:{...s.sku,indicativeQuote:{...quote,amount:quote.amount-1}}});
 assert.equal(result.status,'added');assert.equal(s.approvals,1);assert.equal(s.points.length,2);assert.equal(s.applied.length,1);
 assert.deepEqual(s.points[0].context.options,options);assert.deepEqual(s.applied[0].item.quote,quote);
 if(consumer==='distribuidora-comprobante')assert.deepEqual(s.applied[0].line.warranty,warranty);
 if(consumer==='distribuidora-lista')assert.deepEqual(s.applied[0].line.providerReference,reference);
});
test('Stock Oficina abre una sesión core de identidad, verifica y no incorpora tras perder permiso',async()=>{
 const s=prepare('stock-oficina',{documentId:'office-stock'},null);
 const picker=s.selector.openClassicSession(s.parts);
 const first=await picker.search('cam');assert.equal(first.status,'results');
 assert.equal((await picker.select(first.items[0].resultRef)).status,'added');
 assert.equal(s.applied[0].item.quote,null);
 const next=await picker.search('cam');s.revoke();
 assert.notEqual((await picker.select(next.items[0].resultRef)).status,'added');
 assert.equal(s.points.length,1);assert.equal(s.applied.length,1);picker.close();
});

function block(file,first,last){
 const js=file===null?app:read(file),start=js.indexOf(first),end=js.indexOf(last,start);
 assert(start>=0&&end>start,first);
 return js.slice(start,end);
}
test('Comprobantes abre su catálogo original y el clic incorpora garantía verificada',async()=>{
 const s=prepare('distribuidora-comprobante',{documentId:'doc',currency:'USD'},{amount:103,currency:'USD',basis:'unit-sale'},{warranty});
 const button={isConnected:true},draft={id:'doc',currency:'USD',items:[]};
 let request;
 Object.assign(s.context,{epoch:3,draft,owner:'fixture',saving:false,options:{rate:1000,products:[{id:'prod',code:'CAM',name:'Cámara ficticia',usd:102}]},productPicker:null,host:{querySelector:()=>button},renderLines(){},update(){}});
 Object.assign(s.context.window,{currentUserUid:'fixture',SVDistribuidora:{allowed:()=>true},verificarSeleccionProductoClasico:s.context.verificarSeleccionProductoClasico,
  SVCatalogProductPicker:{open(value){request=value;},close(){}}});
 // The production module aliases its window as root.
 s.context.root=s.context.window;
 const file='js/modules/distributor-documents.js';
 vm.runInContext(block(file,'  const agreedPrices=','  function closeProductPicker(')+block(file,"   host.querySelector('[data-add]').onclick=event=>","   const refresh=host.querySelector('[data-refresh]')"),vm.createContext(s.context));
 button.onclick({currentTarget:button});
 assert.equal(request.products[0].id,'prod');assert.equal(draft.items.length,0);
 await request.onSelect('prod');
 assert.equal(s.points.length,2);assert.equal(draft.items.length,1);assert.equal(draft.items[0].unitPrice,103);
 assert.deepEqual(draft.items[0].warranty,warranty);
 const {warrantyIssues,printable,total}=require('../js/modules/distributor-documents');
 const doc={...draft,type:'remito',number:'REM-TEST',client:{name:'Cliente de prueba'},createdAt:1,warrantyReport:true,total:total(draft.items)};
 assert.equal(doc.items[0].id,'prod');assert.equal(doc.items[0].code,'CAM');
 assert.match(warrantyIssues(doc).join(' '),/series/);
 doc.items[0].serials=['TEST-001'];
 assert.deepEqual(warrantyIssues(doc),[]);
 const before=JSON.stringify(doc);
 const html=printable(doc);
 for(const expected of ['REM-TEST','CAM','TEST-001','12 meses','entrega confirmada','US$ 103','Guardar como PDF'])assert.ok(html.includes(expected),expected);
 assert.equal(JSON.stringify(doc),before);
});
test('Listas verifica el clic de su grilla y conserva el PVP capturado al cambiar cantidad',async()=>{
 const s=prepare('distribuidora-lista',{documentId:'lista',currency:'USD'},{amount:104,currency:'USD',basis:'unit-sale'},{providerReference:reference});
 const selected={},purchases={};
 Object.assign(s.context,{selected,purchases,listKey:'lista',openListProductPicker:null,valid:()=>true,busy:false,session:1,actor:'fixture',role:'admin',
  products:{prod:{codigo:'CAM',nombre:'Cámara ficticia'}},eligible:product=>!!product,renderProducts(){},exchangeRate:()=>1000,saleAmounts:()=>({usd:103})});
 s.context.root={...s.context.window,verificarSeleccionProductoClasico:s.context.verificarSeleccionProductoClasico};
 vm.runInContext(block('js/modules/paraguay-shopping-access.js','    let verifyingListProduct=false;', "    panel.querySelector('[data-add-products]')"),vm.createContext(s.context));
 await s.context.openListProductPicker({isConnected:true},'prod',2);
 assert.equal(selected.prod,2);assert.equal(purchases.prod.precioVentaUnitarioUSD,104);assert.equal(purchases.prod.precioProveedorInicialUSD,65);
 purchases.prod.precioVentaUnitarioUSD=97;
 await s.context.openListProductPicker({isConnected:true},'prod',3);
 assert.equal(selected.prod,3);assert.equal(purchases.prod.precioVentaUnitarioUSD,97);
});
for(const kind of ['kits','ot-adicional'])test(kind+' incorpora desde el control restaurado con la cotización verificada',async()=>{
 const kit=kind==='kits',options=kit?{documentId:'kit',operation:'edit'}:{documentId:'ot',otKey:'ot',currency:'ARS'};
 const s=prepare(kind,options,{amount:103,currency:'ARS',basis:kit?'unit-cost':'unit-sale'});
 const entries=[],modal={style:{display:'flex'}};
 const document={getElementById:id=>id.endsWith('buscar')?null:modal};
 Object.assign(s.context,{document,prodData:{prod:{fbKey:'prod',codigo:'CAM',nombre:'Cámara ficticia',unidad:'Unidad'}},
  _svProductSelectionScope:()=>s.parts.captureContext,_svPickerDocumentId:(_owner,key)=>key,_svVerifiedQuote:item=>item.quote.amount,
  precioVentaCanonicoProducto:()=>({precioARS:102}),_cfgVmCostoActualArs:()=>102,renderComponentesKit(){},calcKitTotales(){},filtrarSelectorKit(){},
  otRenderCarritoAdicional(){},otFiltrarSelectorProductos(){},_kitComponentesActual:entries,_kitEditandoFbKey:'kit',_svKitCostCaptures:new WeakMap(),
  otData:[{fbKey:'ot'}],otActualId:'ot',_otCarritoAdicional:entries,_otGuardandoDestinoAdicional:false});
 s.context.window.verificarSeleccionProductoClasico=s.context.verificarSeleccionProductoClasico;
 const name=kit?'agregarComponenteKit':'otAgregarAlCarrito',tail=kit?'function guardarKit(':'function otRenderCarritoAdicional(';
 vm.runInContext(block(null,'async function '+name+'(',tail),vm.createContext(s.context));
 await s.context[name]('prod');
 assert.equal(entries.length,1);assert.equal(entries[0].pid,'prod');
 assert.equal(entries[0][kit?'costo':'precio'],103);assert.equal(s.points.length,2);
 if(kit)assert.equal(s.context._svKitCostCaptures.get(entries[0]).costo,103);
});
test('Corrección OT verifica el producto elegido sin enviar un comando antes de confirmar',async()=>{
 const s=prepare('ot-correccion',{documentId:'ot',otKey:'ot',rowIndex:0,currency:'ARS'},{amount:103,currency:'ARS',basis:'unit-sale'});
 const file='js/modules/ot-original-product-correction.v1.js',commands=[];
 Object.assign(s.context,{busy:false,pickerHandle:null,valid:()=>true,settled:false,uid:'fixture',role:'admin',revision:1,epoch:1,
  qty:{value:'2'},ot:{fbKey:'ot'},rowIndex:0,selected:null,selectedQuote:null,error:{},root:s.context.window,update(){},
  key:value=>typeof value==='string'&&!!value,number:Number.isFinite,fail:reason=>assert.fail(reason),
  SVFinancialCommands:{correctOTProduct:input=>commands.push(input)}});
 s.context.window.verificarSeleccionProductoClasico=s.context.verificarSeleccionProductoClasico;
 vm.runInContext(block(file,'   async function chooseProduct(product){','   const catalogRead='),vm.createContext(s.context));
 await s.context.chooseProduct({fbKey:'prod',codigo:'CAM',nombre:'Cámara ficticia',unidad:'Unidad'});
 assert.equal(s.context.selected.fbKey,'prod');assert.equal(s.context.selectedQuote.quote.amount,103);
 assert.equal(s.points.length,2);assert.deepEqual(commands,[]);
});
test('Stock monta el diálogo anterior y verifica el clic con el lector de identidad',async()=>{
 const s=prepare('stock-oficina',{documentId:'office-stock'},null),commands=[];
 const {createDocument,Element}=require(path.join(root,'test/helpers/exterior-tabs-dom.cjs'));
 if(!Element.prototype.replaceChildren)Element.prototype.replaceChildren=function(...items){this.innerHTML='';this.append(...items);};
 const document=createDocument(),host=document.createElement('main'),create=document.createElement.bind(document);
 document.body.append(host);
 host.replaceChildren=(...items)=>{host.innerHTML='';host.append(...items);};
 document.createElement=tag=>{
  const node=create(tag);node.replaceChildren=(...items)=>{node.innerHTML='';node.append(...items);};
  if(tag==='dialog'){node.showModal=()=>{node.open=true;};node.close=()=>{node.open=false;node.fire('close');};}
  if(tag==='form')node.elements={quantity:Object.assign(new EventTarget(),{parentElement:{firstChild:{}},focus(){},select(){}}),reason:{}};
  return node;
 };
 let deferred;
 Object.assign(s.context.window,{document,_svOperacionesSesionEpoch:1,PERMISOS_ROLES:{admin:{indiceRevision:1}}});
 const context=vm.createContext({...s.context,document,setTimeout:fn=>{deferred=fn;return 1;},clearTimeout(){}});
 context.window.SVInventoryBalanceConsumers=require('../js/core/inventory-balance-consumers.v1');
 vm.runInContext(process.env.SV_CLASSIC_STOCK_MODULE?fs.readFileSync(process.env.SV_CLASSIC_STOCK_MODULE,'utf8'):read('js/modules/office-stock.js'),context);
 const view=s.context.window.SVOfficeStock.mount(host,{session:()=>({uid:'fixture',role:'admin',revision:1,active:true,allowed:true}),
  adapter:{list:async()=>({rows:[]}),detail:async key=>{commands.push(['detail',key]);return {inventory:null};},save:input=>commands.push(['save',input])}});
 await new Promise(setImmediate);
 host.querySelector('[data-add]').onclick();
 const dialog=document.querySelector('dialog'),input=dialog.querySelector('input');
 assert.equal(input.placeholder,'Nombre o código del producto');
 input.value='cam';input.oninput();deferred();await new Promise(setImmediate);
 const result=dialog.querySelectorAll('button').find(button=>button.textContent==='Cámara ficticia · CAM');
 assert(result);result.onclick();await new Promise(setImmediate);
 assert.equal(s.points.length,1);assert.deepEqual(commands,[['detail','prod']]);view.destroy();
});
