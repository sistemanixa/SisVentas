'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{chromium}=require('playwright');
test('Lector de stock: vincular, contar y revisar con acceso vigente',async()=>{
 const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 try{for(const width of [390,1280]){
  const p=await b.newPage({viewport:{width,height:820}});p.setDefaultTimeout(3500);
  await p.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><body><main></main>'}));
  await p.goto('https://demo.invalid/');
  for(const file of ['commercial-money.v1','office-stock-adjustment'])await p.addScriptTag({path:require.resolve('../js/core/'+file+'.js')});
  await p.addStyleTag({path:require.resolve('../css/app.css')});
  if(require('node:fs').existsSync(__dirname+'/../js/core/inventory-balance-consumers.v1.js')){
   for(const name of ['inventory-balance.v1','inventory-balance-consumers.v1'])await p.addScriptTag({path:require.resolve('../js/core/'+name+'.js')});
  }
  await p.addScriptTag({path:require.resolve('../js/modules/count-reader.js')});
  await p.addScriptTag({path:require.resolve('../js/modules/office-stock.js')});
  await p.evaluate(()=>{
   const row={key:'p',productKey:'p',name:'Monitor',code:'P-5171',inventory:{general:1},unitLabel:'Unidad'};
   Object.assign(window,{fbDB:{},fbApp:{options:{databaseURL:'demo.invalid'}},currentUserUid:'u',currentRole:'administrativo',fbAuth:{currentUser:{uid:'u'}},
    permisoModulo:()=>true,tienePermiso:()=>true,SVSerialCamera:{embedded:()=>({close(){},open({onRead}){onRead('4006381333931')}})},attempts:[],saves:0,links:{},fbRef:(_,k)=>k,fbGet:async k=>({val:()=>links[k]||null}),fbSet:async(k,v)=>{links[k]=v}});
   SVOfficeStock.mount(document.querySelector('main'),{session:()=>({uid:'u',active:true,allowed:true,role:currentRole}),
    adapter:{detail:async()=>({inventory:row.inventory,expectedHash:'hash'}),list:async()=>({rows:[row]}),save:async c=>{attempts.push(c.id);if(attempts.length===5){saves++;return {inventory:{general:Number(c.quantity)}}}throw Object.assign(Error('Pendiente'),{code:['SV_LABOR_COMMIT_UNCONFIRMED','SV_LABOR_REJECTED','SV_LABOR_CANCELLED','SV_LABOR_CANCELLED'][attempts.length-1]})}}});
  });
  const d=p.locator('[data-count-reader]');
  await p.locator('[data-count-launch]').click();
  assert.ok(await d.evaluate(e=>e.scrollWidth<=e.clientWidth));

  await d.locator('section select').selectOption('0');
  await d.locator('[data-link]').click();
  assert.equal(await p.evaluate(()=>links['sv_product_ean/4006381333931']),'p');
  await d.locator('[type=number]').fill('30');
  assert.equal(await d.locator('[data-before]').inputValue(),'1');
  assert.equal(await d.locator('small').innerText(),'Diferencia +29');
  assert.equal(await d.getByRole('radio',{name:'Verificar stock'}).isChecked(),true);
  await d.getByRole('radio',{name:'Agregar unidades'}).check();
  assert.equal(await d.locator('[type=number]').inputValue(),'');
  await d.locator('[type=number]').fill('29');
  assert.equal(await d.locator('small').innerText(),'Stock final 30');
  assert.equal(await p.locator('dialog[open]').count(),1);
  for(let i=0;i<5;i++)await d.getByRole('button',{name:'Guardar conteo'}).click();
  assert.equal(await d.locator('[data-before]').inputValue(),'30');
  assert.equal(await d.locator('small').innerText(),'Conteo guardado');
  const ids=await p.evaluate(()=>attempts);
  assert.equal(ids.length,5);
  assert.equal(ids[0],ids[1]);
  assert.notEqual(ids[1],ids[2]);
  assert.notEqual(ids[2],ids[3]);
  await d.locator('[data-close]').click();
  await p.locator('[data-count-launch]').click();

  assert.match(await d.locator('[data-result] strong').innerText(),/Monitor/);
  assert.equal(await p.evaluate(()=>saves),1);
  assert.equal(await p.evaluate(()=>{tienePermiso=k=>k!=='stock.lector';document.dispatchEvent(new Event('sisventas:permissions-changed'));return SVCountReader.allowed()}),false);
  assert.equal(await d.isVisible(),false);
  await p.close();
 }}finally{await b.close()}
});
