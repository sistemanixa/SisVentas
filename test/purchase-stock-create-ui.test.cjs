'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),{chromium}=require('playwright');
for(const width of [390,1280])test('preparación vacía integra SDK y pantalla aislada '+width,{timeout:30000},async()=>{
 const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 try{
  const page=await browser.newPage({viewport:{width,height:900}}),errors=[],requests=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>requests.push(r.url()));
  await page.route('**/*',r=>r.request().url()==='https://purchase.fixture.invalid/'?r.fulfill({contentType:'text/html',body:'<body class="dark-mode"><main id="page-balancecompra" class="page active"><div id="balance-compra-content"></div></main></body>'}):r.abort());await page.goto('https://purchase.fixture.invalid/');await page.addStyleTag({content:fs.readFileSync('css/app.css','utf8')});
  await page.evaluate(()=>{
   window.data={};window.sdkWrites=[];window.notices=[];window.externalAttempts=[];window.subs=new Map();
   window.read=p=>p.split('/').filter(Boolean).reduce((v,k)=>v?.[k],data)??null;
   window.put=(p,v)=>{let root=data;const parts=p.split('/');for(const k of parts.slice(0,-1))root=root[k]??={};if(v===null)delete root[parts.at(-1)];else root[parts.at(-1)]=structuredClone(v);};
   window.mockSDK={ref:(_db,p='')=>p,get:async p=>({val:()=>structuredClone(read(p))}),update:async(_ref,patch)=>{sdkWrites.push(structuredClone(patch));for(const [p,v]of Object.entries(patch))put(p,v?.['.sv']==='timestamp'?Date.now():v);}};
   window.fbOnValue=(p,cb)=>{const listeners=subs.get(p)||new Set();subs.set(p,listeners);listeners.add(cb);cb({val:()=>read(p)});return()=>{listeners.delete(cb);if(!listeners.size)subs.delete(p);};};
   Object.assign(window,{currentUserUid:'fixture',currentRole:'admin',currentUser:'Admin ficticio',fbAuth:{currentUser:{uid:'fixture'}},fbDB:{},fbRef:mockSDK.ref,fbGet:mockSDK.get,permisoModulo:()=>true,notify:m=>notices.push(m),obtenerDolarReferenciaProducto:()=>({valor:1000}),fetch:async url=>{externalAttempts.push(String(url));throw Error('Network disabled');}});
   window.proveedoresData=[{fbKey:'E',nombre:'Paraguay ficticio',activo:true}];window.prodData={P:{fbKey:'P',codigo:'P-FIC',nombre:'Producto ficticio',proveedores:[{proveedorKey:'E',nombre:'Paraguay ficticio',proveedor:'Paraguay ficticio',precio:10000,precioOriginal:10,monedaOriginal:'USD',disponible:true}]}};
   window.project=()=>{for(const p of [...subs.keys()])if(p.startsWith('sv_purchase_pending/')){put(p,null);for(const cb of subs.get(p)||[])cb({val:()=>null});}};
  });
  for(const file of ['js/core/commercial-money.v1.js','js/core/operational-read-model.js','js/core/operational-writes.js','js/core/loading-indicator.js','js/modules/purchase-pdf-import.js','js/modules/exterior-preparation.js','js/modules/purchase-orders.js'])await page.addScriptTag({content:fs.readFileSync(file,'utf8')});
  await page.evaluate(()=>{SVOperationalWrites.install({sdk:mockSDK});SisVentasCompras.state.loaded.listas_materiales=true;renderBalanceCompra();});
  await page.getByRole('button',{name:'Compra para stock',exact:false}).click();await page.waitForFunction(()=>sdkWrites.length===1&&[...subs.keys()].some(k=>k.startsWith('sv_purchase_pending/')));
  assert.equal(await page.locator('#sv-cargando').isVisible(),true);assert.equal(await page.locator('#py-planner').count(),0);
  // The API rejects a second click while the same operation is waiting.
  await page.evaluate(()=>ocNuevaCompraStock());assert.equal(await page.evaluate(()=>sdkWrites.length),1);
  await page.evaluate(()=>project());await page.locator('[data-save]').waitFor();assert.deepEqual(errors,[]);assert.equal(await page.locator('[data-save]').isDisabled(),true);assert.doesNotMatch(await page.locator('[role=status]').last().innerText(),/Actualizando vínculos|No se pudo comprobar/,JSON.stringify(await page.evaluate(()=>({subs:[...subs.keys()].map(p=>({type:p.includes('purchaseProjectionOperationId')?'pointer':'pending',value:read(p)})),active:!!SisVentasCompras.state.activeList,notices}))));assert.equal(await page.locator('#sv-cargando').isVisible(),false);
  const search=page.locator('[data-search]');if(!await search.isVisible())await page.locator('[data-add-panel]>summary').click();await search.fill('P-FIC');await page.locator('[data-add="P"]').click();assert.equal(await page.locator('[data-save]').isEnabled(),true);
  assert.equal(await page.evaluate(()=>SisVentasCompras.state.lists.length),1);assert.equal(await page.evaluate(()=>sdkWrites.length),1);assert.equal(await page.evaluate(()=>Object.values(data.sisventas.listas_materiales)[0].origen),'stock_paraguay');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.equal(await page.locator('[data-purchase-total]').count(),2);assert.equal(await page.locator('.ep-tab-selector').count(),1);
  const bounds=await page.evaluate(()=>['.ep-head [data-close]','.ep-head>div','.ep-head [data-next]'].map(q=>{const r=document.querySelector(q).getBoundingClientRect();return {left:r.left,right:r.right};}));assert(bounds[0].right<=bounds[1].left&&bounds[1].right<=bounds[2].left,'header controls must not overlap');
  await page.screenshot({path:'C:/SisVentas/tmp/compras-stock-ui-'+width+'.png'});
  await page.evaluate(()=>document.dispatchEvent(new Event('sisventas:session-ended')));assert.equal(await page.locator('[data-save]').count(),0);assert.equal(await page.evaluate(()=>subs.size),0);assert.deepEqual(errors,[]);assert(requests.every(u=>u==='https://purchase.fixture.invalid/'));assert((await page.evaluate(()=>externalAttempts)).every(u=>u.startsWith('https://criptoya.com/')));
 }finally{await browser.close();}
});
