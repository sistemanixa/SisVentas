'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

const source=process.env.SV_GATHER_MODULE_ROOT||path.resolve(__dirname,'..');
const chrome=process.env.SV_CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe';
const scripts=[
 'js/core/purchase-source-snapshot.v1.js','js/core/purchase-gather-draft-view.js',
 'js/core/purchase-simulator-dto.v1.js','js/core/purchase-gather-list-state.v1.js',
 'js/core/firebase-key-order.v1.js','js/core/purchase-gather-binding.js',
 'js/modules/purchase-gather-sources.js','js/core/purchase-gather-direct-source.js',
 'js/modules/purchase-gather-runtime.js'
];

for(const width of [390,1280])test('Gather product preview in Chromium '+width,{timeout:30000},async()=>{
 const {chromium}=require('playwright');
 const browser=await chromium.launch({headless:true,executablePath:chrome});
 try{
  const page=await browser.newPage({viewport:{width,height:740},hasTouch:width===390,isMobile:width===390});
  page.setDefaultTimeout(5000);
  const errors=[],external=[];
  page.on('pageerror',error=>errors.push(error.message));
  const fixtureURL='https://gather-ui.fixture.invalid/';
  await page.route('**/*',route=>{
   if(route.request().url()===fixtureURL&&route.request().isNavigationRequest())return route.fulfill({contentType:'text/html',body:'<meta name="viewport" content="width=device-width, initial-scale=1"><body class="dark-mode" style="min-height:2800px"><button id="opener" style="position:fixed;top:8px">Abrir</button></body>'});
   external.push(route.request().method());return route.abort();
  });
  await page.goto(fixtureURL);
  for(const file of ['css/app.css','css/catalog-product-picker.css'])await page.addStyleTag({content:fs.readFileSync(path.join(source,file),'utf8')});
  await page.evaluate(()=>{
   const permission={indiceVersion:2,indiceRevision:1,indiceModulos:{ordenes:true,detalle:true,balancecompra:true,presupuesto:true}};
   const budget={id:'Presupuesto ficticio',cliente:'Cliente ficticio',items:Array.from({length:80},(_,i)=>({descripcion:'Producto <ficticio> '+(i+1),qty:i+2}))};
   const reads=[],writes=[];
   const values={
    'sv_chat_roles/actor':{activo:true,rol:'admin'},'sv_permisos/admin':permission,
    'sisventas/ventas':null,'sisventas/presupuestos':{budget},
    'sv_commercial_pages_config':{schema:1,ready:true,generation:'fixture-generation'},
    'sv_commercial_pages/v1/coverage':{schema:1,ready:true,generation:'fixture-generation',revision:1},
    'sv_commercial_pages/v1/pages/all/sales':null,
    'sisventas/listas_materiales/prep':{origen:'stock_paraguay',estado:'preparacion',_svReadRevision:1}
   };
   Object.assign(window,{
    qa:{reads,writes},currentRole:'admin',currentUserUid:'actor',PERMISOS_ROLES:{admin:permission},
    permisoModulo:key=>permission.indiceModulos[key]===true,
    fbDB:{},fbAuth:{currentUser:{uid:'actor',getIdToken:async()=>'fixture-token'}},
    fbApp:{options:{databaseURL:'https://firebase.fixture.invalid/'}},
    SISVENTAS_FUNCTIONS:{cotizadorProveedor:'https://cotizador.fixture.invalid'},
    SVServiceAuth:{headers(){throw Error('No se esperaba solicitar headers de servicio');}},
    SVPurchaseCommercial:{gatherSources(input){writes.push(input);throw Error('No se esperaba guardar');}},
    fetch:async(raw,init)=>{
     const url=new URL(raw),key=url.pathname.slice(1,-5);
     if(url.origin!=='https://firebase.fixture.invalid'||init.method!=='GET'||url.searchParams.get('auth')!=='fixture-token')throw Error('Transporte inesperado');
     reads.push(key);
     if(key==='sv_commercial_pages/v1/pages/all/sales'&&(url.searchParams.get('limitToFirst')!=='26'||url.searchParams.get('orderBy')!=='"$key"'))throw Error('Consulta de ventas sin límite cronológico');
     if(['sisventas/ventas','sisventas/presupuestos'].includes(key)&&url.searchParams.get('limitToLast')!=='26')throw Error('Consulta sin límite');
     if(Object.hasOwn(values,key))return Response.json(values[key]);
     if(/^sv_purchase_exterior_draft(?:s|_counters)\/prep\/revision$/.test(key))return Response.json(null);
     throw Error('Lectura inesperada: '+key);
    }
   });
  });
  for(const file of scripts)await page.addScriptTag({content:fs.readFileSync(path.join(source,file),'utf8')});
  await page.evaluate(()=>{
   scrollTo(0,220);
   const opener=document.querySelector('#opener');
   opener.focus({preventScroll:true});
   SVPurchaseGatherSources.open({source:SVPurchaseGatherSourceClient,current:()=>true,preparationKey:'prep',onSaved(){throw Error('Guardado inesperado');}});
  });
  const dialog=page.getByRole('dialog',{name:'Sumar a la preparación'});
  await dialog.getByRole('status').filter({hasText:'No hay orígenes disponibles.'}).waitFor();
  await dialog.getByRole('button',{name:'Presupuestos',exact:true}).click();
  const button=dialog.getByRole('button',{name:'Ver productos de Presupuesto ficticio'});
  const preview=dialog.locator('.sv-gather-products');
  const results=dialog.locator('[data-results]');
  await button.waitFor();
  const initial=await page.evaluate(()=>({reads:[...qa.reads],scroll:scrollY}));
  assert.equal(initial.reads.filter(key=>key==='sisventas/presupuestos').length,1);
  assert.equal(initial.reads.filter(key=>key==='sisventas/ventas').length,0,'sales use the existing chronological summary, never raw collection paging');
  assert.equal(await preview.isVisible(),false);
  const size=await button.boundingBox();
  assert(size.width>=44&&size.height>=44);
  if(width===1280){
   await button.hover();assert.equal(await preview.isVisible(),true);
   await dialog.getByRole('heading').hover();assert.equal(await preview.isVisible(),false);
  }
  await dialog.getByRole('checkbox').focus();
  await page.keyboard.press('Tab');
  assert.equal(await button.evaluate(node=>node===document.activeElement),true);
  assert.equal(await preview.isVisible(),true);
  await page.keyboard.press('Escape');
  assert.equal(await preview.isVisible(),false);
  assert.equal(await dialog.isVisible(),true);
  if(width===390)await button.tap();else await button.click();
  assert.equal(await preview.isVisible(),true);
  assert.equal(await preview.getByRole('listitem').count(),80);
  assert.equal(await preview.getByRole('listitem').first().textContent(),'Producto <ficticio> 1 × 2');
  const overflow=await results.evaluate(node=>({height:node.clientHeight,scroll:node.scrollHeight,width:node.clientWidth,content:node.scrollWidth}));
  assert(overflow.scroll>overflow.height&&overflow.content<=overflow.width+1);
  if(width===1280){
   const box=await results.boundingBox();
   await page.mouse.move(box.x+box.width/2,box.y+Math.min(100,box.height/2));
   await page.mouse.wheel(0,240);
   await page.waitForFunction(()=>document.querySelector('[data-purchase-gather] [data-results]').scrollTop>0);
  }else {
   await results.evaluate(node=>{node.scrollTop=240;});
   assert(await results.evaluate(node=>node.scrollTop>0));
  }
  assert.equal(await page.evaluate(()=>scrollY),initial.scroll);
  assert.equal(await dialog.getByRole('checkbox').isChecked(),false);
  await button.focus();
  await page.keyboard.press('Escape');
  assert.equal(await preview.isVisible(),false);
  assert.equal(await dialog.isVisible(),true);
  await page.keyboard.press('Escape');
  assert.equal(await dialog.count(),0);
  assert.equal(await page.locator('#opener').evaluate(node=>node===document.activeElement),true);
  assert.equal(await page.evaluate(()=>scrollY),initial.scroll);
  assert.deepEqual(await page.evaluate(()=>qa),{reads:initial.reads,writes:[]});
  assert.deepEqual(external,[]);
  assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});
