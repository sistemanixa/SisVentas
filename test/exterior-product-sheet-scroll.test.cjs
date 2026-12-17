const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),{chromium}=require('playwright');
const source=fs.readFileSync('js/modules/exterior-preparation.js','utf8');
const sheetStyle=source.match(/host.innerHTML='<style>(.*?)<\/style>';/)[1];
async function wheelOnCard(page,expected) {
 await page.bringToFront();
 const card=page.locator('.card').first();
 await page.mouse.move(1,1);
 await page.evaluate(()=>document.querySelector('.card').addEventListener('pointermove',()=>{window.cardEntered=true;},{once:true}));
 await page.mouse.move(150,150);
 await page.waitForFunction(()=>window.cardEntered);
 assert.equal(await card.evaluate(el=>el.contains(document.elementFromPoint(150,150))),true);
 assert.equal(await page.locator('.sheet').evaluate(el=>el.scrollTop),0);
 assert.equal(await card.evaluate(el=>getComputedStyle(el).overscrollBehaviorY),expected);
 await page.evaluate(()=>{
  document.addEventListener('wheel',e=>{
   // Chromium can scroll before the passive listener runs. The hit test belongs before the wheel.
   requestAnimationFrame(()=>requestAnimationFrame(()=>{window.wheelResult={x:e.clientX,y:e.clientY,delta:e.deltaY};}));
  },{once:true,capture:true,passive:true});
 });
 await page.mouse.wheel(0,400);
 await page.waitForFunction(()=>window.wheelResult);
 assert.deepEqual(await page.evaluate(()=>window.wheelResult),{x:150,y:150,delta:400});
}
for(const width of [390,1280])test('rueda atraviesa tarjetas internas sin mover el fondo '+width,async()=>{
 const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 try{
 const baseline='body{margin:0;height:3000px;overflow:hidden}.sheet{position:fixed;inset:0;overflow:auto;padding:20px}.card{overflow-x:auto;overflow-y:visible;height:350px;margin:20px 0;background:#123;color:white}[role=dialog],[role=dialog] *{overscroll-behavior:contain}';
 const markup='<section class="sheet" role="dialog" aria-label="Ficha del producto de la compra">'+Array.from({length:6},(_,i)=>'<article class="card"><div style="height:200px">Producto '+i+'</div></article>').join('')+'</section>';
 // A new page keeps Chromium from routing the second wheel to the first scroll target.
 async function openSheet(){
  const page=await browser.newPage({viewport:{width,height:800}});
  await page.route('**/*',route=>route.abort());
  await page.setContent('<style>'+baseline+'</style>'+markup);
  return page;
 }
 const control=await openSheet();
 await wheelOnCard(control,'contain');
 assert.equal(await control.locator('.sheet').evaluate(e=>e.scrollTop),0,'reproduce bloqueo anterior');

 const p=await openSheet();
 await p.addStyleTag({content:sheetStyle});await wheelOnCard(p,'auto');await p.waitForFunction(()=>document.querySelector('.sheet').scrollTop>100);assert.ok(await p.locator('.sheet').evaluate(e=>e.scrollTop)>100);assert.equal(await p.evaluate(()=>scrollY),0);assert.equal(await p.locator('.sheet').evaluate(e=>getComputedStyle(e).overscrollBehavior),'contain');
 }finally{await browser.close()}
});
