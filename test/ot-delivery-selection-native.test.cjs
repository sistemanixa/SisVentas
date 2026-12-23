'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),evidence=process.env.SV_DELIVERY_SELECTION_EVIDENCE_DIR;
if(evidence&&!path.isAbsolute(evidence))throw Error('Evidence path must be absolute');
async function fixture(width){
 const files={'/money.js':'js/core/commercial-money.v1.js','/selection.js':'js/modules/ot-delivery-selection.v1.js'};
 const html='<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>:root{--bg2:#131e30;--text:#f0f4fa;--text2:#adbad0;--border:#324159;--red:#ff9292}body{margin:0;background:#09111e;color:var(--text);font:14px Arial;min-height:4000px}button,input{font:inherit;box-sizing:border-box}.btn{padding:10px 14px;border-radius:8px;color:var(--text);background:#25334a;border:1px solid var(--border)}.btn-primary{background:#215bab}.search-input{padding:9px;background:#09111e;color:var(--text);border:1px solid var(--border);border-radius:6px}.flex-end{display:flex;gap:8px;justify-content:flex-end}dialog::backdrop{background:rgba(0,0,0,.75)}#open{position:fixed;left:16px;top:16px}h1{padding:80px 20px}</style><button id="open">Preparar entrega ficticia</button><h1>Fondo de prueba largo</h1><input id="outside" aria-label="Campo del fondo"><script src="/money.js"></script><script src="/selection.js"></script><script>window.errors=[];window.proposals=[];window.sessionValid=true;window.rows=[];window.fetch=()=>{throw Error("No network");};Storage.prototype.setItem=()=>{throw Error("No storage writes");};document.getElementById("open").onclick=()=>{window.lastError=null;window.result="pending";SVOTDeliverySelection.choose({rows,technician:"Técnico ficticio",valid:()=>sessionValid}).then(value=>{window.result=value;if(value)proposals.push(value);}).catch(error=>{window.lastError=error.message;});};</script></html>';
 const server=http.createServer((req,res)=>{res.setHeader('Cache-Control','no-store');if(req.url==='/'){res.setHeader('Content-Type','text/html');return res.end(html);}if(files[req.url]){res.setHeader('Content-Type','text/javascript');return res.end(fs.readFileSync(path.join(root,files[req.url])));}res.writeHead(404).end();});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;let browser;
 try{browser=await chromium.launch({headless:true,executablePath:process.env.SV_TEST_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe'});const context=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block'}),page=await context.newPage(),blocked=[],errors=[];page.setDefaultTimeout(5000);page.on('pageerror',e=>errors.push(e.message));await context.route('**/*',route=>{if(new URL(route.request().url()).origin!==origin){blocked.push(route.request().url());return route.abort();}return route.continue();});await page.goto(origin);return {page,blocked,errors,async close(){await browser.close();await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});}};}catch(error){await browser?.close();await new Promise(resolve=>server.close(resolve));throw error;}
}
const rows=()=>[{index:0,description:'P-0 · Original',unit:'unidades',pending:3,available:2},{index:1,description:'P-0 · Adicional',unit:'metros',pending:1,available:1}];
async function open(page,list=rows()){await page.evaluate(list=>{window.rows=list;window.sessionValid=true;},list);await page.locator('#open').click();await page.locator('dialog').waitFor({state:'visible'});}
async function closed(page){await page.waitForFunction(()=>!document.querySelector('dialog'));assert.equal(await page.evaluate(()=>document.activeElement.id),'open');}
async function capture(page,name){if(evidence){fs.mkdirSync(evidence,{recursive:true});await page.screenshot({path:path.join(evidence,name+'.png')});fs.writeFileSync(path.join(evidence,name+'.json'),JSON.stringify(await page.evaluate(()=>({overflow:document.body.style.overflow,activeTag:document.activeElement.tagName,activeId:document.activeElement.id,dialogs:document.querySelectorAll('dialog').length,result:window.result,proposals:window.proposals})),null,2));}}
for(const width of [390,1280]){
 test('native selector quantities, reset errors and session barrier '+width,{timeout:20000},async()=>{const f=await fixture(width),p=f.page;try{
  await open(p);const inputs=p.locator('dialog input');await inputs.nth(0).fill('0');await inputs.nth(1).fill('0');await p.getByRole('button',{name:'Confirmar entrega',exact:true}).click();await p.getByRole('alert').waitFor({state:'visible'});assert.equal(await p.evaluate(()=>result),'pending');assert.equal(await p.evaluate(()=>proposals.length),0);
  await inputs.nth(0).fill('2');await inputs.nth(1).fill('0,25');assert.equal(await p.getByRole('alert').isVisible(),false);await p.evaluate(()=>sessionValid=false);await p.getByRole('button',{name:'Confirmar entrega',exact:true}).click();assert.match(await p.getByRole('alert').innerText(),/sesión|permisos/);assert.equal(await p.evaluate(()=>proposals.length),0);await capture(p,'session-denied-'+width);await p.getByRole('button',{name:'Cancelar',exact:true}).click();await closed(p);assert.equal(await p.evaluate(()=>result),null);
  await open(p);assert.equal(await p.getByRole('alert').isVisible(),false);await p.locator('dialog input').nth(0).fill('2');await p.locator('dialog input').nth(1).fill('0,25');await capture(p,'quantities-'+width);await p.getByRole('button',{name:'Confirmar entrega',exact:true}).click();await closed(p);assert.deepEqual(await p.evaluate(()=>result),[{index:0,cantidad:2},{index:1,cantidad:0.25}]);assert.deepEqual(await p.evaluate(()=>window.rows),rows());assert.equal(await p.evaluate(()=>proposals.length),1);assert.deepEqual(f.errors,[]);assert.deepEqual(f.blocked,[]);
 }finally{await f.close();}});
 test('native selector Cancel, Enter on Cancel, Escape and Tab focus '+width,{timeout:20000},async()=>{const f=await fixture(width),p=f.page;try{
  await open(p);assert.equal(await p.evaluate(()=>document.activeElement.getAttribute('aria-label')),'Cantidad de P-0 · Original');
  const focusTrace=[];for(let i=0;i<6;i++){await p.keyboard.press('Tab');const focus=await p.evaluate(()=>({tag:document.activeElement.tagName,id:document.activeElement.id,inside:!!document.activeElement.closest('dialog'),hasFocus:document.hasFocus()}));focusTrace.push(focus);assert.notEqual(focus.id,'outside');assert.notEqual(focus.id,'open');assert(focus.inside||focus.tag==='BODY'&&!focus.hasFocus,'Tab may visit browser chrome but cannot focus background content');}
  if(evidence){fs.mkdirSync(evidence,{recursive:true});fs.writeFileSync(path.join(evidence,'focus-'+width+'.json'),JSON.stringify(focusTrace,null,2));}
  await p.getByRole('button',{name:'Cancelar',exact:true}).focus();await p.keyboard.press('Enter');await closed(p);assert.equal(await p.evaluate(()=>result),null);assert.equal(await p.evaluate(()=>proposals.length),0);
  await open(p);await p.keyboard.press('Escape');await closed(p);assert.equal(await p.evaluate(()=>result),null);assert.equal(await p.evaluate(()=>proposals.length),0);await open(p);await p.getByRole('button',{name:'Cancelar',exact:true}).click();await closed(p);assert.deepEqual(f.errors,[]);
 }finally{await f.close();}});
 test('native selector40 rows scroll foreground and preserve background '+width,{timeout:20000},async()=>{const f=await fixture(width),p=f.page;try{
  await p.evaluate(()=>scrollTo(0,600));const before=await p.evaluate(()=>scrollY);await open(p,Array.from({length:40},(_,index)=>({index,description:'P-'+index+' · Material ficticio largo '+index,pending:3,available:2})));
  const body=p.locator('dialog form > div');const box=await body.boundingBox();assert(box);await p.mouse.move(box.x+box.width/2,box.y+box.height/2);await p.mouse.wheel(0,800);await p.waitForFunction(()=>document.querySelector('dialog form > div').scrollTop>0);assert.equal(await p.evaluate(()=>scrollY),before);
  await body.evaluate(node=>{node.scrollTop=node.scrollHeight;});await p.mouse.wheel(0,1000);await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));assert.equal(await p.evaluate(()=>scrollY),before);const bounds=await p.locator('dialog').boundingBox();assert(bounds.x>=0&&bounds.x+bounds.width<=width+1);await capture(p,'scroll40-'+width);await p.getByRole('button',{name:'Cancelar',exact:true}).click();await closed(p);assert.equal(await p.evaluate(()=>scrollY),before);assert.deepEqual(f.errors,[]);assert.deepEqual(f.blocked,[]);
 }finally{await f.close();}});
 test('native selector close event and showModal error restore overflow/focus '+width,{timeout:20000},async()=>{const f=await fixture(width),p=f.page;try{
  await p.evaluate(()=>document.body.style.overflow='auto');await open(p);assert.equal(await p.evaluate(()=>document.body.style.overflow),'hidden');await p.evaluate(()=>document.querySelector('dialog').close());await closed(p);assert.equal(await p.evaluate(()=>document.body.style.overflow),'auto');assert.equal(await p.evaluate(()=>result),null);
  await p.evaluate(()=>{window.originalShow=HTMLDialogElement.prototype.showModal;HTMLDialogElement.prototype.showModal=function(){window.originalShow.call(this);throw Error('Fictional post-show failure');};});await p.locator('#open').click();await p.waitForFunction(()=>lastError==='Fictional post-show failure');await capture(p,'post-show-error-'+width);assert.equal(await p.locator('dialog').count(),0);assert.equal(await p.evaluate(()=>document.body.style.overflow),'auto');assert.equal(await p.evaluate(()=>document.activeElement.id),'open');await p.evaluate(()=>HTMLDialogElement.prototype.showModal=window.originalShow);await open(p);await p.getByRole('button',{name:'Cancelar',exact:true}).click();await closed(p);assert.deepEqual(f.errors,[]);
 }finally{await f.close();}});
 test('native selector external DOM destruction releases its session '+width,{timeout:20000},async()=>{const f=await fixture(width),p=f.page;try{
  await p.evaluate(()=>document.body.style.overflow='auto');await open(p);await p.evaluate(()=>document.querySelector('dialog').remove());await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));await capture(p,'removed-dialog-'+width);assert.equal(await p.evaluate(()=>document.body.style.overflow),'auto','destroyed dialog must not leave page scroll locked');assert.equal(await p.evaluate(()=>result),null);assert.equal(await p.evaluate(()=>document.activeElement.id),'open');
 }finally{await f.close();}});
}
for(const width of [390,1280])test('Escaneo OT '+width,async()=>{
 const f=await fixture(width),p=f.page;
 try{
 await p.evaluate(()=>{window.permisoModulo=window.tienePermiso=()=>true;window.prodData={7:{codigo:'A',fbKey:'a',requiereSerie:true}};window.fbRef=(_,path)=>path;window.fbGet=async path=>({val:()=>path==='sv_product_ean/6941545620572'?'a':null});window.SVSerialCamera={open:({kind,onRead})=>{const start=performance.now();window.done=Promise.resolve(onRead(kind?'6941545620572':'SN-123')).then(()=>performance.now()-start)}}});
 await open(p,[{index:0,description:'Cable',pending:8,productKey:'b'},{index:1,description:'Cámara',pending:2,productKey:'a'}]);
 await p.getByText('Escanear producto',{exact:true}).click();
 const ms=await p.evaluate(()=>window.done);console.log('Escaneo a selección RAM ms',ms);assert.ok(ms<1000);
 assert.deepEqual(await p.locator('dialog input').evaluateAll(xs=>xs.map(x=>x.value)),['0','1']);
 await p.getByText('Confirmar entrega').click();await p.locator('[role=alert]').waitFor();
 await p.getByText('Escanear serie',{exact:true}).click();
 assert.equal(await p.evaluate(()=>document.querySelector('dialog').scrollWidth<=document.querySelector('dialog').clientWidth),true);
 if(process.env.SV_OT_SCREEN)await p.screenshot({path:process.env.SV_OT_SCREEN+width+'.png'});
 await p.getByText('Confirmar entrega').click();
 assert.deepEqual(await p.evaluate(()=>window.result),[{index:1,cantidad:1,series:['SN-123']}]);
 }finally{await f.close()}
});
test('Serie por unidad y sin duplicar en la OT',()=>{
 const M=require('../cotizador/ot-delivery-model'),ot={ventaFbKey:'s',materiales:[{productoKey:'a',vendida:2,entregada:0}]};
 const check=series=>M.selections(ot,[{index:0,qty:2,series}],{a:{requiereSerie:true}});
 assert.throws(()=>check(['A']));assert.throws(()=>check(['A','a']));assert.deepEqual(check(['A','B'])[0].series,['A','B']);
 ot.remitosEntrega={r:{items:[{series:['a']}]}};assert.throws(()=>check(['A','B']));
});
