const {test}=require('node:test'),assert=require('node:assert/strict');
const {chromium}=require('playwright'),{start}=require('../scripts/dev-sales-indexed.cjs');
test('Dashboard reuses verified annual sales after minimize and refreshes on revision',async()=>{
 const local=await start();let browser;
 try{
  browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
  const page=await browser.newPage();page.setDefaultTimeout(8000);
  let requests=0;
  page.on('request',req=>{if(req.url().includes('/api/read'))requests++;});
  await page.goto(local.url);
  await page.locator('#ventas-tbody tr').nth(49).waitFor();
  await page.evaluate(()=>{
   window.labels=0;window.reads=[];
   new MutationObserver(records=>{for(const record of records)for(const node of record.addedNodes)
    if(node.getAttribute?.('role')==='status'&&node.textContent.includes('Cargando Ventas'))labels++;
   }).observe(document.body,{childList:true,subtree:true});
   const get=fbGet;window.fbGet=ref=>{reads.push(JSON.stringify(ref));return get(ref)};
   fixtureRoute='dashboard';document.dispatchEvent(new Event('sisventas:page-changed'));
  });
  await page.waitForFunction(()=>!!SVCommercialPagesHost.financialState());
  await page.evaluate(()=>SVCommercialPagesHost.dashboardPainted());
  await page.waitForFunction(()=>labels===1&&!document.body.innerText.includes('Cargando Ventas'));
  requests=0;
  await page.evaluate(()=>{
   reads.length=0;
   for(const value of [true,false]){
    Object.defineProperty(document,'hidden',{value,configurable:true});
    document.dispatchEvent(new Event('visibilitychange'));
   }
  });
  await page.waitForFunction(()=>reads.length>=4);
  await page.waitForLoadState('networkidle');
  const result=await page.evaluate(()=>({labels,extra:reads.filter(r=>!r.includes('coverage')&&!r.includes('pages_config')).length}));
  assert.deepEqual(result,{labels:1,extra:0});
  assert.equal(requests,4);
  const before=requests;
  const next=page.waitForRequest(req=>req.url().includes('/api/read'),{timeout:5000});
  await page.evaluate(()=>{const m=SVCommercialPagesHost.financialState();fixtureCoverageEmit({ready:true,schema:1,revision:m.revision+1,generation:m.generation});});
  await page.waitForLoadState('networkidle');
  await next;
  assert.ok(requests>before);
 }finally{await browser?.close();await new Promise(r=>local.server.close(r));}
});
