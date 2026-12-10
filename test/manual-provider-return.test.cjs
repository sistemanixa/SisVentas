'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const {functionSource}=require('./helpers/app-functions.cjs');
const Core=require('../js/core/product-picker'),Bindings=require('../js/core/product-picker-bindings');
test('Manual permite costo pendiente sin inventar cero; las ventas siguen exigiendo precio',async()=>{
 const item={selection:{productKey:'p'},code:'P',name:'Producto',unit:'Unidad',checkedAt:1,quote:null,incorporation:{providerKey:'s'}},added=[];
 const core=Core.createProductPicker({source:{search:async()=>({items:[{productKey:'p',code:'P',name:'Producto',unit:'Unidad'}]}),verify:async({consumer})=>consumer==='compra-manual'?item:Object.fromEntries(Object.entries(item).filter(([key])=>key!=='incorporation'))},quotePolicyByConsumer:{'compra-manual':{quotePolicy:'optional',currencies:['ARS'],bases:['unit-cost']},venta:{quotePolicy:'required',currencies:['ARS'],bases:['unit-sale']}},incorporationByConsumer:{'compra-manual':(i,d)=>Bindings.manual(i,d,'s')}});
 for(const consumer of ['compra-manual','venta']){const picker=core.openProductPicker({consumer,captureContext:()=>({allowed:true,epoch:1}),getContext:()=>({}),onAdd:(_i,line)=>added.push(line)});const page=await picker.search('P');if(consumer==='venta')await assert.rejects(picker.select(page.items[0].resultRef),/precio verificado/);else assert.equal((await picker.select(page.items[0].resultRef)).status,'added');}
 assert.equal(added.length,1);assert.equal(added[0].costoUnitario,null);assert.throws(()=>Bindings.manual(item,item.incorporation,'foreign'),/verificado/);
 assert.throws(()=>Core.createProductPicker({source:{search(){},verify(){}},quotePolicyByConsumer:{venta:{quotePolicy:'optional',currencies:['ARS'],bases:['unit-sale']}}}),/Política/);
});
test('Ir al producto y regresar conserva callback y descarta sesión cambiada',()=>{
 let page='ordenes',opened=0,returned=0,closed=0;const c={window:null,prodData:[{fbKey:'p'}],_svManualProductEditorReturn:null,document:{querySelector:()=>null},notify:()=>{},_hide:()=>{},_svCloseProductSelection:()=>closed++,abrirFormProducto:key=>{assert.equal(key,'p');opened++;},svNavegarDirecto:(next,fn)=>{page=next;fn();return true;}};c.window=c;c.currentUserUid='u';c._svOperacionesSesionEpoch=7;c.tienePermiso=()=>true;vm.createContext(c);vm.runInContext(functionSource('_svOpenManualProductEditor')+'\n'+functionSource('_svReturnManualProductEditor'),c);
 const row={qty:2,cost:37};assert.equal(c._svOpenManualProductEditor('p',()=>{returned++;assert.deepEqual(row,{qty:2,cost:37});}),true);assert.equal(page,'productos');assert.equal(opened,1);assert.equal(closed,1);assert.equal(c._svReturnManualProductEditor(),true);assert.equal(returned,1);assert.equal(page,'ordenes');assert.equal(c._svReturnManualProductEditor(),false);
 c._svOpenManualProductEditor('p',()=>returned++);c._svOperacionesSesionEpoch++;c._svReturnManualProductEditor();assert.equal(returned,1);
 c.tienePermiso=()=>false;assert.equal(c._svOpenManualProductEditor('p',()=>returned++),false);
});

test('el aviso conserva el contexto durante el clic Ir al producto y cancelar no navega',async()=>{
 let navigations=0,answer=true;const context={captureContext:()=>({allowed:true}),onEditProduct:key=>{assert.equal(key,'p');navigations++;}};
 const c={_svManualClassicContext:context,_svLegacyReviewOpen:false,document:{getElementById:()=>({selectedOptions:[{textContent:'Proveedor de prueba'}]})},svConfirm:async(message,options)=>{assert.equal(c._svLegacyReviewOpen,true);assert.match(message,/no está agregado/);assert.equal(options.textoAceptar,'Ir al producto');return answer;}};
 vm.createContext(c);vm.runInContext(functionSource('_svManualMissingProvider'),c);
 await c._svManualMissingProvider(context,'p');assert.equal(navigations,1);assert.equal(c._svLegacyReviewOpen,false);
 answer=false;await c._svManualMissingProvider(context,'p');assert.equal(navigations,1);assert.equal(c._svLegacyReviewOpen,false);
 c.svConfirm=async()=>{throw Error('retirado');};await assert.rejects(c._svManualMissingProvider(context,'p'),/retirado/);assert.equal(c._svLegacyReviewOpen,false);
});