'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');
const source=path.resolve(process.env.SV_PURCHASE_SOURCE_ROOT||path.join(__dirname,'..'));

for(const width of [390,1280])test('acciones de preparación ejecutables desde el formulario en '+width,async()=>{
  const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
  try{
    const page=await browser.newPage({viewport:{width,height:900}});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.route('**/*',route=>route.abort());
    await page.setContent('<body class="dark-mode"><button id="start">Abrir compra</button></body>');
    await page.addStyleTag({path:path.join(source,'css/app.css')});
    await page.addScriptTag({path:path.join(source,'js/core/commercial-money.v1.js')});
    await page.addScriptTag({path:path.join(source,'js/modules/exterior-preparation.js')});
    await page.evaluate(()=>{
      window.currentUserUid='fixture';
      window.permisoModulo=()=>true;
      window.confirm=()=>true;
      window.obtenerDolarReferenciaProducto=()=>({valor:1000});
      window.calls=[];
      window.accept=false;
      window.pending=false;
      window.svConfirm=async()=>window.accept;
      window.openFixture=(kind)=>{
        document.querySelector('#start').focus();
        const rows=[{key:'P|0|L',code:'P',productKey:'P',description:'Producto ficticio',sourceLine:0,method:'local',
          needed:1,qty:1,existing:0,agreed:100,provider:'Local',providerKey:'L',reference:{amount:100,currency:'ARS'}}];
        const closed=kind==='close';
        return SVExteriorPreparation.open({
          customer:'Cliente ficticio',rows,available:()=>5,closed,
          saved:closed?{version:6,rows,parameters:{usd:1000},extras:[],result:{orderTotal:100},complete:true}:undefined,
          projectionCheckRequired:true,watchProjection:callback=>{
            window.updateProjection=callback;callback({pending:window.pending,error:false});return ()=>{};
          },
          authorizeConfirm:async snapshot=>{window.calls.push('authorize');window.authorized=snapshot;return window.accept;},
          save:async()=>{window.calls.push('save');},
          confirm:async snapshot=>{window.calls.push(snapshot===window.authorized?'confirm':'wrong snapshot');return true;},
          ...(kind==='separate'?{ungroup:async()=>{window.calls.push('separate');return true;}}:{}),
          ...(closed?{closePurchase:async()=>{window.calls.push('close');return 'Compra cerrada.';},canClosePurchase:()=>true}:{}),
          recoveryState:()=>({pending:window.pending}),
          resolvePending:async()=>{window.calls.push('resolve');window.pending=false;window.updateProjection({pending:false,error:false});return {committed:true};}
        });
      };
    });

    await page.evaluate(()=>openFixture('confirm'));
    await page.locator('[data-tab="summary"]').click();
    await page.locator('[data-confirm]').click();
    assert.deepEqual(await page.evaluate(()=>calls),['authorize']);
    await page.locator('[data-confirm]').waitFor();
    await page.evaluate(()=>{window.accept=true;});
    await page.locator('[data-confirm]').click();
    await page.locator('#py-planner').waitFor({state:'detached'});
    assert.deepEqual(await page.evaluate(()=>calls),['authorize','authorize','save','confirm']);
    assert.equal(await page.evaluate(()=>document.activeElement.id),'start');

    await page.evaluate(()=>{window.calls=[];window.accept=false;return openFixture('separate');});
    await page.locator('[data-field="agreed"]').fill('125');
    await page.locator('[data-joint-separate]').click();
    assert.deepEqual(await page.evaluate(()=>calls),[]);
    assert.equal(await page.locator('[data-field="agreed"]').inputValue(),'125');
    await page.evaluate(()=>{window.accept=true;});
    await page.locator('[data-joint-separate]').click();
    await page.locator('#py-planner').waitFor({state:'detached'});
    assert.deepEqual(await page.evaluate(()=>calls),['save','separate']);

    await page.evaluate(()=>{window.calls=[];return openFixture('close');});
    await page.locator('[data-reconcile]').click();
    await page.locator('#py-planner [role=status]').getByText('Compra cerrada.').waitFor();
    assert.deepEqual(await page.evaluate(()=>calls),['close']);
    assert.equal(await page.locator('[data-reconcile]').count(),0);
    await page.locator('[data-close]').click();

    await page.evaluate(()=>{window.calls=[];window.pending=true;return openFixture('separate');});
    const recovery=page.locator('[data-purchase-recovery]');
    assert.equal(await recovery.isVisible(),true);
    assert.equal(await page.locator('[data-joint-separate]').isDisabled(),true);
    await recovery.click();
    await page.locator('#py-planner [role=status]').getByText(/Guardado confirmado/).waitFor();
    assert.deepEqual(await page.evaluate(()=>calls),['resolve']);
    assert.equal(await page.locator('[data-joint-separate]').isDisabled(),true);
    assert.equal(await page.locator('[data-close]').isVisible(),true);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    assert.deepEqual(errors,[]);
  }finally{await browser.close();}
});
