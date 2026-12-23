'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{chromium}=require('playwright');
test('Lector de stock: vincular, contar y revisar con acceso vigente',async()=>{
 const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 try{for(const width of [390,1280]){
  const p=await b.newPage({viewport:{width,height:820}});p.setDefaultTimeout(3500);
  await p.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><body><main></main>'}));
  await p.goto('http://demo.invalid/');
  await p.addStyleTag({path:require.resolve('../css/app.css')});
  if(require('node:fs').existsSync(__dirname+'/../js/core/inventory-balance-consumers.v1.js')){
   for(const name of ['inventory-balance.v1','inventory-balance-consumers.v1'])await p.addScriptTag({path:require.resolve('../js/core/'+name+'.js')});
  }
  await p.addScriptTag({path:require.resolve('../js/modules/count-reader.js')});
  await p.addScriptTag({path:require.resolve('../js/modules/office-stock.js')});
  await p.evaluate(()=>{
   const row={key:'p',productKey:'p',name:'Monitor',code:'P-5171',inventory:{general:1},unitLabel:'Unidad'};
   Object.assign(window,{fbDB:{},fbApp:{options:{databaseURL:'demo.invalid'}},currentUserUid:'u',currentRole:'administrativo',fbAuth:{currentUser:{uid:'u'}},
    permisoModulo:()=>true,tienePermiso:()=>true,SVSerialCamera:{embedded:()=>({close(){},open({onRead}){onRead('4006381333931')}})},saves:0,links:{},fbRef:(_,k)=>k,fbGet:async k=>({val:()=>links[k]||null}),fbSet:async(k,v)=>{links[k]=v}});
   SVOfficeStock.mount(document.querySelector('main'),{session:()=>({uid:'u',active:true,allowed:true,role:currentRole}),
    adapter:{detail:async()=>({inventory:row.inventory,expectedHash:'hash'}),list:async()=>({rows:[row]}),save:async()=>{saves++}}});
  });
  const d=p.locator('[data-count-reader]');
  await p.locator('[data-count-launch]').click();
  assert.ok(await d.evaluate(e=>e.scrollWidth<=e.clientWidth));

  await d.locator('select').selectOption('0');
  await d.locator('[data-link]').click();
  assert.equal(await p.evaluate(()=>links['sv_product_ean/4006381333931']),'p');
  await d.locator('[type=number]').fill('30');
  await d.locator('[data-result] button').click();
  assert.equal(await p.locator('[name=quantity]').inputValue(),'30');
  await p.locator('[data-cancel]').click();
  await p.locator('[data-count-launch]').click();

  assert.match(await d.locator('[data-result] strong').innerText(),/Monitor/);
  assert.equal(await p.evaluate(()=>saves),0);
  assert.equal(await p.evaluate(()=>{tienePermiso=k=>k!=='stock.lector';document.dispatchEvent(new Event('sisventas:permissions-changed'));return SVCountReader.allowed()}),false);
  assert.equal(await d.isVisible(),false);
  await p.close();
 }}finally{await b.close()}
});
