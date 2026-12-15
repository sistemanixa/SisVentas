'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const base=process.env.SV_EXTERIOR_UI_ROOT||path.join(__dirname,'..');
for(const width of [390,1280])test('UI conjunta cantidades menores y mayores conserva acuerdo y total '+width,async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.SV_CHROME_PATH?{executablePath:process.env.SV_CHROME_PATH}:{})});
 try{
  const page=await browser.newPage({viewport:{width,height:900}}),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>r.abort());await page.setContent('<html><body class="dark-mode"></body></html>');
  await page.addStyleTag({content:fs.readFileSync(path.join(base,'css/app.css'),'utf8')});
  await page.evaluate(()=>{const actor={uid:'fixture'};Object.assign(window,{currentUserUid:'fixture',currentRole:'admin',PERMISOS_ROLES:{admin:{indiceRevision:1}},fbAuth:{currentUser:actor},fbDB:{},permisoModulo:()=>true,obtenerDolarReferenciaProducto:()=>({valor:1000})});});
  for(const file of ['js/core/commercial-money.v1.js','js/core/inventory-balance.v1.js','js/modules/exterior-preparation.js'])await page.addScriptTag({content:fs.readFileSync(path.join(base,file),'utf8')});
  await page.evaluate(async()=>{const rows=['a','b'].map(id=>({key:'P|'+id+':0|E',productKey:'P',code:'P',description:'Producto ficticio',sourceListId:id,sourceLine:id+':0',needed:3,qty:3,baselinePart:21000,providerKey:'E',include:true}));window.syntheticSaved=[];window.syntheticDraft={version:6,chosen:'remote',parameters:{usd:1000,usdMode:'manual',usdt:1000,expensesInitialized:true,remoteTotalARS:6000,revenue:120000,baseline:42000},rows:rows.map(r=>({...r,method:'exterior',agreed:12,requestedQty:3,existing:0,reference:{providerKey:'E',currency:'USD',amount:10}}))};window.syntheticOriginal=JSON.stringify(syntheticDraft);await SVExteriorPreparation.open({joint:true,rows,catalog:[{key:'P',providers:[{proveedorKey:'E',nombre:'Exterior',exterior:true,usd:10}]}],saved:syntheticDraft,available:()=>0,watchProjection(cb){cb({pending:false,error:false});return()=>{};},async saveDraft(snapshot){syntheticSaved.push(structuredClone(snapshot));return structuredClone(snapshot);}});});
  const decimal=page.locator('[data-field=requestedQty]');
  await decimal.fill('');await decimal.pressSequentially('0,301');
  assert.equal(await decimal.inputValue(),'0,30');
  assert.doesNotMatch(await page.locator('[role=status]').first().textContent(),/decimal/i);
  await decimal.fill('');await decimal.press('Tab');
  assert.equal(await decimal.inputValue(),'0,3');
  for(const qty of [1,8]){
   const input=page.locator('[data-field=requestedQty]');await input.click();await input.fill(String(qty));assert.equal(await input.getAttribute('max'),null);assert.equal(await page.locator('[data-field=agreed]').inputValue(),'12');await page.locator('[data-save]').click();await page.waitForFunction(n=>syntheticSaved.length===n,qty===1?1:2);
   const snapshot=await page.evaluate(()=>syntheticSaved.at(-1));assert.equal(snapshot.complete,true);assert.equal(snapshot.result.orderTotal,qty*12000+6000);assert.equal(snapshot.result.logistics,6000);assert.equal(snapshot.rows.reduce((n,r)=>n+Number(r.qty),0),qty);assert.deepEqual(snapshot.rows.map(r=>[r.sourceListId,r.sourceLine,r.needed,r.agreed]),[['a','a:0',3,12],['b','b:0',3,12]]);assert.equal(await page.evaluate(()=>JSON.stringify(syntheticDraft)===syntheticOriginal),true);assert.equal(await page.getByRole('button',{name:'Separar',exact:true}).count(),0);
  }
  assert.deepEqual(errors,[]);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  if(process.env.SV_EXTERIOR_UI_OUTPUT){fs.mkdirSync(process.env.SV_EXTERIOR_UI_OUTPUT,{recursive:true});await page.screenshot({path:path.join(process.env.SV_EXTERIOR_UI_OUTPUT,'exterior-joint-'+width+'.png'),fullPage:true});}
 }finally{await browser.close();}
});
