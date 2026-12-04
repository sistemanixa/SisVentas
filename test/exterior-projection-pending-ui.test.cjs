'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),{chromium}=require('playwright');
for(const width of [390,1280])test('vínculos pendientes bloquean acciones y conservan edición en '+width,async()=>{
  const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
  try{
    const page=await browser.newPage({viewport:{width,height:900}}),errors=[];
    page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>r.abort());
    await page.setContent('<body class="dark-mode"></body>');await page.addStyleTag({content:fs.readFileSync('css/app.css','utf8')});
    await page.evaluate(()=>Object.assign(window,{currentUserUid:'fixture',permisoModulo:()=>true,obtenerDolarReferenciaProducto:()=>({valor:1000}),writes:0,stops:0,confirm:()=>true}));
    await page.addScriptTag({content:fs.readFileSync('js/core/commercial-money.v1.js','utf8')});
    await page.addScriptTag({content:fs.readFileSync('js/modules/exterior-preparation.js','utf8')});
    await page.evaluate(()=>{
      window.openFixture=(operation='fixture-operation')=>SVExteriorPreparation.open({projectionCheckRequired:true,projectionOperationId:operation,watchProjection:cb=>{window.updateProjection=cb;return()=>window.stops++;},rows:[{key:'A',productKey:'A',code:'A',description:'Producto ficticio',qty:1,needed:1,providerKey:'E',include:true}],catalog:[{key:'A',code:'A',providers:[{proveedorKey:'E',nombre:'Exterior',exterior:true,usd:100}]}],save:async()=>window.writes++,confirm:async()=>window.writes++});
      return openFixture();
    });
    assert.equal(await page.locator('[data-save]').isDisabled(),true);assert.match(await page.locator('[role=status]').innerText(),/Actualizando vínculos/);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    await page.screenshot({path:'C:/SisVentas/tmp/compras-firebase-v3236-20261204/draft-pending-'+width+'.png'});
    await page.locator('[data-field="agreed"]').fill('123');
    await page.evaluate(()=>{window.kept=document.querySelector('[data-field="agreed"]');kept.focus();window.scrollBefore=document.querySelector('.ep-body').scrollTop;document.querySelector('[data-save]').disabled=false;document.querySelector('[data-save]').click();});
    assert.equal(await page.evaluate(()=>writes),0);
    await page.evaluate(()=>updateProjection({pending:false,error:false}));
    assert.equal(await page.evaluate(()=>kept===document.querySelector('[data-field="agreed"]')&&document.activeElement===kept&&kept.value==='123'&&document.querySelector('.ep-body').scrollTop===scrollBefore),true);
    assert.equal(await page.locator('[data-save]').isEnabled(),true);
    await page.evaluate(()=>updateProjection({pending:false,error:true}));assert.equal(await page.locator('[data-save]').isDisabled(),true);assert.match(await page.locator('[role=status]').innerText(),/No se pudo comprobar/);
    // Open summary programmatically to isolate its projection veto from delivery completeness.
    await page.locator('[data-tab="summary"]').evaluate(el=>{el.disabled=false;el.click();});assert.equal(await page.locator('[data-confirm]').isDisabled(),true);
    await page.evaluate(()=>updateProjection({pending:true,error:false}));assert.equal(await page.locator('[data-confirm]').isDisabled(),true);
    await page.evaluate(()=>updateProjection({pending:false,error:false}));await page.locator('[data-save]').click();assert.equal(await page.evaluate(()=>writes),1);
    await page.evaluate(()=>document.dispatchEvent(new Event('sisventas:session-changed')));assert.equal(await page.evaluate(()=>stops),1);assert.equal(await page.locator('[data-save]').count(),0);
    await page.evaluate(()=>updateProjection({pending:false,error:false}));assert.equal(await page.evaluate(()=>writes),1);
    await page.evaluate(()=>openFixture());await page.evaluate(()=>openFixture());assert.equal(await page.evaluate(()=>stops),2);
    await page.evaluate(()=>document.dispatchEvent(new Event('sisventas:session-ended')));assert.equal(await page.evaluate(()=>stops),3);
    await page.evaluate(()=>SVExteriorPreparation.open({projectionOperationId:'unavailable',rows:[],save:async()=>window.writes++}));assert.equal(await page.locator('[data-save]').isDisabled(),true);assert.match(await page.locator('[role=status]').innerText(),/No se pudo comprobar/);
    await page.evaluate(()=>openFixture(''));assert.equal(await page.locator('[data-save]').isDisabled(),true);assert.match(await page.locator('[role=status]').innerText(),/Actualizando vínculos/);
    await page.evaluate(()=>updateProjection({pending:false,error:false}));assert.equal(await page.locator('[data-save]').isEnabled(),true);
    assert.deepEqual(errors,[]);
  }finally{await browser.close();}
});
