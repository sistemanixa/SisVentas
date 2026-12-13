'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
for(const width of [390,1280])test('stock uses a verified selection without loading the catalogue '+width,{timeout:30000},async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.SV_TEST_CHROMIUM||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 try{const page=await browser.newPage({viewport:{width,height:850}});let unexpected=0;
 await page.route('**/*',route=>route.request().url()==='http://127.0.0.1/selector-stock'?route.fulfill({contentType:'text/html',body:'<!doctype html><main id="host"></main>'}):(unexpected++,route.abort()));
 await page.goto('http://127.0.0.1/selector-stock');for(const file of ["js/core/commercial-money.v1.js","js/core/inventory-balance.v1.js","js/core/inventory-balance-consumers.v1.js"])await page.addScriptTag({content:fs.readFileSync(path.join(__dirname,'..',file),'utf8')});
  await page.addScriptTag({content:fs.readFileSync(path.join(__dirname,'../js/modules/office-stock.js'),'utf8')});
 await page.evaluate(()=>{window.calls={catalog:0,save:0,detail:0,opens:0};window.actor={uid:'ficticio',revision:1,role:'administrativo',active:true,allowed:true};window.SVProductSelector={openClassicSession(options){calls.opens++;window.selection=options;const resultRef={};return{clearSearch(){},async search(){return{status:"results",items:[{name:"Verificado",code:"P-FICTICIO",resultRef}],hasMore:false};},async select(ref){if(ref!==resultRef)throw Error("Resultado incorrecto");options.onAdd({selection:{productKey:"verified-product"},code:"P-FICTICIO",name:"Verificado",unit:"unidad",quote:null,checkedAt:1});return{status:"added"};},close(){}};}};
 window.view=SVOfficeStock.mount(document.getElementById('host'),{session:()=>actor,adapter:{list:async()=>({rows:[]}),products:()=>{calls.catalog++;throw Error('No catalogue');},detail:async()=>{calls.detail++;return{inventory:{general:4,enCompra:0,stockFlowRevision:1},expectedHash:'fictional'};},save:async()=>{calls.save++;throw Error('No writes');}}});});
 await page.getByRole('button',{name:'Agregar stock',exact:true}).click();
 assert.deepEqual(await page.evaluate(()=>({consumer:selection.consumer,context:selection.getContext(),calls})),{consumer:'stock-oficina',context:{documentId:'office-stock'},calls:{catalog:0,save:0,detail:0,opens:1}});
 await page.getByRole('button',{name:'Cancelar',exact:true}).click();await page.locator('dialog').waitFor({state:'detached'});
 await page.getByRole('button',{name:'Agregar stock',exact:true}).click();
 await page.getByRole('searchbox',{name:'Buscar producto para agregar stock'}).fill('P-FICTICIO');await page.getByRole('button',{name:'Verificado · P-FICTICIO',exact:true}).click();
 await page.getByLabel('Cantidad a agregar').waitFor();assert.equal(await page.evaluate(()=>calls.detail),1);assert.equal(await page.evaluate(()=>calls.save),0);
 await page.getByRole('button',{name:'Cancelar',exact:true}).click();
 await page.getByRole('button',{name:'Agregar stock',exact:true}).click();
 assert.equal(await page.evaluate(()=>selection.captureContext().allowed),true);
 await page.evaluate(()=>{actor.active=false;view.sessionChanged();});assert.equal(await page.evaluate(()=>selection.captureContext().allowed),false);
 assert.equal(await page.evaluate(()=>{try{selection.onAdd({selection:{productKey:'late'}});return false;}catch(_){return true;}}),true);
 assert.equal(await page.evaluate(()=>calls.catalog+calls.save),0);assert.equal(unexpected,0);
 }finally{await browser.close();}
});
