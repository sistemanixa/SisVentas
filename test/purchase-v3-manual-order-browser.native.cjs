'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {setTimeout:delay}=require('node:timers/promises');

const sourceRoot=path.resolve(process.env.SV_PURCHASE_SOURCE_ROOT||path.join(__dirname,'..'));
const Native=require(path.join(sourceRoot,'test/helpers/purchase-native-runtime.cjs'));
const Browser=require(path.join(sourceRoot,'test/helpers/purchase-native-browser.cjs'));
const runtime=Native.prerequisites();

const product={codigo:'P1',nombre:'Producto ficticio',activo:true};
const provider={nombre:'Proveedor ficticio',activo:true,pais:'Argentina'};
const physical={general:3,reservado:1,consumido:2,enCompra:0};
const orderPath=key=>'sisventas/ordenes/'+key;
const stockPath='sisventas/inventario_operativo/product';

async function afterCommit(ui,native,count,kind){
  const deadline=Date.now()+25000;
  while(ui.commits.length<count&&Date.now()<deadline&&!ui.errors.length)await delay(20);
  assert.equal(ui.commits.length,count,'Un solo efecto por acción en la orden manual');
  const id=ui.commits.at(-1),request=await native.get('sv_purchase_requests/'+id);
  assert.equal(request.kind,kind);
  assert.equal((await native.get('sv_purchase_receipts/'+id)).committed,true);
  assert.equal(await native.get('sv_purchase_pending/'+id),true);
  assert.equal(await ui.page.evaluate(()=>SVPurchaseCommercial.hasPending()),true);
  return {id,request};
}

async function project(ui,native,id){
  assert.equal((await ui.project()).projected,true);
  await ui.page.waitForFunction(()=>!SVPurchaseCommercial.hasPending()&&SisVentasCompras.state.purchaseCommercialPending===false);
  assert.equal(await native.get('sv_purchase_pending/'+id),null);
}

test('orden manual desde la pantalla: crear, editar, enviar, cancelar y borrar un segundo borrador', {
  timeout:240000,skip:runtime.missing.length?runtime.missing.join('; '):false
},async t=>{
  const f=await Native.create({runtime,originals:{
    productos:{product},proveedores:{provider},inventario_operativo:{product:physical}
  }});
  let ui;
  try{
    ui=await Browser.purchaseNativeBrowser({
      native:f.native,issuer:f.issuer,projector:f.projector,sourceRoot,preview:true,holdProject:true,
      width:Number(process.env.SV_PURCHASE_UI_WIDTH||390),masters:{
        products:{product:{...product,fbKey:'product'}},providers:[{...provider,fbKey:'provider'}]
      }
    });
    const {page}=ui,manual=page.locator('#oc-manual-modal'),detail=page.locator('#oc-order-modal');
    const orderTable=page.locator('#oc2-orders-table');
    const dialog=page.locator('.sv-system-dialog-overlay');
    const get=p=>f.native.get(p);
    const newKey=f.raw.require('./purchase-manual-order-plan').newKey;
    await page.waitForFunction(()=>SisVentasCompras.state.loaded.ordenes&&SisVentasCompras.state.loaded.inventario_operativo&&
      SisVentasCompras.state.purchaseCommercialPending===false);
    async function createDraft(quantity,unitCost,count){
      await page.locator('#page-ordenes button[onclick="abrirNuevaOrden()"]:visible').first().click();
      await manual.waitFor({state:'visible'});
      await manual.locator('#oc-manual-provider').selectOption('provider');
      await manual.locator('#oc-manual-date').fill('2026-12-05');
      await manual.locator('#oc-manual-product-search').fill('P1');
      await manual.locator('#oc-manual-product-search').press('Enter');
      await manual.locator('.oc-manual-qty').fill(String(quantity));
      await manual.locator('.oc-manual-cost').fill(String(unitCost));
      const save=manual.locator('#oc-manual-save');
      await save.click();
      const {id,request}=await afterCommit(ui,f.native,count,'manual-order');
      const key=newKey(id),order=await get(orderPath(key));
      assert.equal(await manual.isVisible(),true);
      assert.equal(await save.isDisabled(),true);
      assert.deepEqual(request.input.items,[{productKey:'product',quantity,unitCost}]);
      assert.equal(order.proveedorKey,'provider');
      assert.equal(order.fecha,'2026-12-05');
      assert.equal(order.estado,'borrador');
      assert.equal(order.total,quantity*unitCost);
      assert.equal(await get(stockPath+'/enCompra'),quantity);
      await project(ui,f.native,id);
      await manual.waitFor({state:'hidden'});
      return {key,number:order.numero};
    }
    async function openOrder(number){
      await orderTable.getByText(number,{exact:true}).click();
      await detail.waitFor({state:'visible'});
      assert.match(await detail.locator('#oc-order-modal-title').innerText(),new RegExp(number));
    }
    async function decline(){
      const cancel=dialog.getByRole('button',{name:'Cancelar',exact:true});
      await cancel.focus();
      await page.keyboard.press('Enter');
      await dialog.waitFor({state:'hidden'});
    }
    async function approve(){
      await dialog.getByRole('button',{name:'Confirmar',exact:true}).click();
      await dialog.waitFor({state:'hidden'});
    }

    const first=await createDraft(2,10,1);
    await openOrder(first.number);
    await detail.getByRole('button',{name:'Editar',exact:true}).click();
    await manual.waitFor({state:'visible'});
    await manual.locator('.oc-manual-qty').fill('3');
    await manual.locator('.oc-manual-cost').fill('11');
    await manual.locator('#oc-manual-save').click();
    const edited=await afterCommit(ui,f.native,2,'edit-order');
    assert.equal(edited.request.input.orderKey,first.key);
    assert.equal(await get(orderPath(first.key)+'/total'),33);
    assert.equal(await get(stockPath+'/enCompra'),3);
    await project(ui,f.native,edited.id);
    await manual.waitFor({state:'hidden'});

    // El detalle vuelve tras editar. Enviar desde allí debe usar el hash nuevo.
    await detail.getByRole('button',{name:'Marcar enviada',exact:true}).click();
    const sent=await afterCommit(ui,f.native,3,'order-status');
    assert.equal(sent.request.input.status,'enviada');
    assert.equal(await get(orderPath(first.key)+'/estado'),'enviada');
    await project(ui,f.native,sent.id);
    await detail.getByRole('button',{name:'Marcar enviada',exact:true}).waitFor({state:'hidden'});

    const beforeCancel=await get(orderPath(first.key));
    const cancel=detail.getByRole('button',{name:'Cancelar',exact:true});
    await cancel.click();
    await decline();
    assert.deepEqual(await get(orderPath(first.key)),beforeCancel);
    assert.equal(ui.commits.length,3);
    assert.equal(Object.keys(await get('sv_purchase_requests')).length,3);
    await cancel.click();
    await approve();
    const cancelled=await afterCommit(ui,f.native,4,'order-status');
    assert.equal(cancelled.request.input.status,'cancelada');
    assert.equal(await get(orderPath(first.key)+'/estado'),'cancelada');
    assert.equal(await get(stockPath+'/enCompra'),0);
    await project(ui,f.native,cancelled.id);
    await cancel.waitFor({state:'hidden'});
    await detail.getByRole('button',{name:'Cerrar detalle de orden'}).click();
    await detail.waitFor({state:'hidden'});

    const second=await createDraft(2,12,5);
    assert.notEqual(second.key,first.key);
    await openOrder(second.number);
    const remove=detail.getByRole('button',{name:'Eliminar borrador',exact:true});
    await remove.click();
    await decline();
    assert.equal(await get(orderPath(second.key)+'/estado'),'borrador');
    assert.equal(await get(stockPath+'/enCompra'),2);
    assert.equal(ui.commits.length,5);
    await remove.click();
    await approve();
    const removed=await afterCommit(ui,f.native,6,'order-delete');
    assert.equal(removed.request.input.orderKey,second.key);
    assert.equal(await get(orderPath(second.key)),null);
    await project(ui,f.native,removed.id);
    await detail.waitFor({state:'hidden'});
    await orderTable.getByText(second.number,{exact:true}).waitFor({state:'hidden'});

    assert.equal(await get(orderPath(first.key)+'/estado'),'cancelada');
    assert.deepEqual(Object.keys(await get('sisventas/ordenes')),[first.key]);
    const stock=await get(stockPath);
    for(const [field,value]of Object.entries(physical))assert.equal(stock[field],value,field);
    assert.equal(new Set(ui.commits).size,6);
    assert.equal(Object.keys(await get('sv_purchase_requests')).length,6);
    assert.equal(await get('sv_purchase_commercial_active'),null);
    assert.equal(await page.evaluate(()=>httpWrites),0);
    assert.deepEqual(await page.evaluate(()=>sdkFailures),[]);
    assert.deepEqual(ui.unexpectedHttp,[]);
    assert.deepEqual(ui.errors,[]);
  }catch(error){
    if(ui)t.diagnostic(JSON.stringify({
      commits:ui.commits,workerErrors:ui.errors.map(e=>e.message),
      browser:await ui.page.evaluate(()=>({notes:window.notes,sdkFailures:window.sdkFailures})).catch(()=>null)
    }));
    throw error;
  }finally{
    try{await ui?.close();}
    finally{t.diagnostic(JSON.stringify(await f.close()));}
  }
});
