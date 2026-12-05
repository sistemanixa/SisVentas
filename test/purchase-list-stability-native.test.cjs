'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),{chromium}=require('playwright'),{functionSource}=require('./helpers/app-functions.cjs');
for(const width of [390,768,1280])test('purchase supplier search and detail keep columns, page and scroll '+width,{timeout:30000},async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.SV_TEST_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 try{const page=await browser.newPage({viewport:{width,height:900}});let external=0;await page.route('**/*',r=>{external++;r.abort();});await page.setContent('<!doctype html><html class="dark-mode"><body class="dark-mode"><div class="content" style="height:850px;flex:none;overflow-y:auto"><div class="page active" id="page-ordenes"></div></div></body></html>');
 await page.addStyleTag({content:fs.readFileSync('css/app.css','utf8')+fs.readFileSync('css/surface-scroll.css','utf8')+'body{margin:0;overflow:hidden}.page.active{display:block!important}'});
 await page.addScriptTag({content:"window.permisoModulo=()=>true;window.tienePermiso=()=>true;window.notify=()=>{};window._svModalSyncPendiente=false;"+functionSource('_svModalEsVisible')+functionSource('svSincronizarPilaModales')+"new MutationObserver(()=>svSincronizarPilaModales()).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['style']});"});
 for(const file of ['js/modules/purchase-order-search.v1.js','js/modules/purchase-orders.js'])await page.addScriptTag({content:fs.readFileSync(file,'utf8')});
 await page.evaluate(()=>{window.fixtureOrders=Object.fromEntries(Array.from({length:123},(_,i)=>['f'+i,{fbKey:'f'+i,numero:'OC-F-'+i,estado:'recibida',fecha:'2026-11-01',proveedor:i===122?'Proveedor Único':'Proveedor Ficticio',total:10,items:[{codigo:'P-'+i,descripcion:'Material ficticio '+i,cantidadOrdenada:1,cantidadRecibida:1}]}]));window.currentUserUid='fixture';window.currentRole='admin';window.fbAuth={currentUser:{uid:'fixture'}};window.fbDB={};window.fbRef=(_,p)=>p;window.fixtureReads=0;window.fbGet=async p=>{fixtureReads++;return{val:()=>structuredClone(fixtureOrders[p.split('/').at(-1)])};};window.fbUpdate=window.fbSet=window.fbRemove=()=>{throw Error('No writes');};SisVentasCompras.state.orders=Object.values(fixtureOrders);SisVentasCompras.renderAll();});
 await page.getByRole('searchbox').fill('proveedor unico');assert.equal(await page.locator('#oc2-orders-table tbody tr').count(),1);assert.match(await page.locator('#oc2-orders-table tbody').innerText(),/OC-F-122/);assert.equal(await page.evaluate(()=>fixtureReads),0);await page.getByRole('button',{name:'Quitar búsqueda',exact:true}).click();await page.getByRole('button',{name:'Siguiente',exact:true}).click();await page.evaluate(()=>{document.querySelector('.content').scrollTop=250;window.fixtureTable=document.getElementById('oc2-orders-table');});
 const geometry=()=>page.evaluate(()=>{const t=document.getElementById('oc2-orders-table'),r=t.getBoundingClientRect();return{table:t===fixtureTable,width:r.width,left:r.left,columns:[...t.querySelectorAll('thead th')].map(e=>e.getBoundingClientRect().width),scroll:document.querySelector('.content').scrollTop,rows:[...t.querySelectorAll('tbody tr')].map(e=>e.firstElementChild.textContent)};});await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));const before=await geometry();assert.equal(before.scroll,250,'the scroll baseline is settled before opening the detail');
 // Open an order already visible at the measured scroll position. Locator.click()
 // can scroll an offscreen row into view before the application receives the click.
 const point=await page.evaluate(()=>{
  const content=document.querySelector('.content'),bounds=content.getBoundingClientRect();
  for(const cell of document.querySelectorAll('#oc2-orders-table tbody tr > td:first-child')){
   const rect=cell.getBoundingClientRect(),left=Math.max(rect.left,bounds.left,0),right=Math.min(rect.right,bounds.right,innerWidth);
   const top=Math.max(rect.top,bounds.top,0),bottom=Math.min(rect.bottom,bounds.bottom,innerHeight);
   if(right<=left||bottom<=top)continue;
   const x=(left+right)/2,y=(top+bottom)/2;
   if(cell.contains(document.elementFromPoint(x,y)))return{x,y,number:cell.textContent.trim()};
  }
  return null;
 });
 assert(point,'there must be a visible order to open without scrolling');
 await page.evaluate(()=>document.addEventListener('click',()=>{window.scrollOnOrderClick=document.querySelector('.content').scrollTop;},{capture:true,once:true}));
 await page.mouse.click(point.x,point.y);await page.getByRole('dialog').waitFor();
 assert.equal(await page.evaluate(()=>scrollOnOrderClick),before.scroll);
 assert.match(await page.getByRole('dialog').getAttribute('aria-labelledby'),/oc-order-modal-title/);
 assert((await page.locator('#oc-order-modal-title').innerText()).includes(point.number));
 await page.waitForFunction(()=>document.body.classList.contains('sv-modal-stack-open'));assert.deepEqual(await geometry(),before);await page.getByRole('button',{name:'Cerrar detalle de orden',exact:true}).click();await page.waitForFunction(()=>!document.body.classList.contains('sv-modal-stack-open'));assert.deepEqual(await geometry(),before);assert.equal(await page.evaluate(()=>fixtureReads),1);assert.equal(external,0);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 }finally{await browser.close();}
});
