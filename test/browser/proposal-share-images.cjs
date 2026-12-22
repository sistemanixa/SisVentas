'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const root=path.resolve(process.cwd()),{createServer,createMemoryStore}=require(root+'/scripts/dev-proposal-share.cjs'),{createProposalShare}=require(root+'/cotizador/proposal-share-server');
const own='http://127.0.0.1:58417',front='http://127.0.0.1:8766',out=process.env.SV_QR_QA_DIR||path.join(require('os').tmpdir(),'sisventas-proposal-qr-qa');
const budget={id:'PP-FICTICIO',fecha:'2026-11-15',clienteFbKey:'cliente-ficticio',cliente:'Cliente de prueba',direccionCliente:'Domicilio ficticio',tituloSolucion:'Acceso inteligente',observaciones:'NO-PUBLICAR-NOTA',total:110,subtotal:100,iva:21,descuentoAmt:11,descuentoPct:10,items:[{cod:'P-62934',desc:'Terminal biométrica',qty:2,costoUnitarioCompra:777,proveedor:'NO-PUBLICAR-PROVEEDOR'}]};
(async()=>{fs.mkdirSync(out,{recursive:true});let clock=Date.now(),reads=0,creates=0,tokenSequence=12;const selections=[],shares=createProposalShare({randomBytes:()=>Buffer.alloc(32,++tokenSequence),authorize:async()=>({uid:'admin-ficticio',role:'admin',allowed:true}),readBudget:async(_,key)=>{reads++;assert.ok(['p1','p2','p3'].includes(key));return {...structuredClone(budget),id:'PP-FICTICIO-'+key,tituloSolucion:key==='p2'?'SOLUCION VIDEO PORTERO Y CONTROL DE ACCESO CON TAG':budget.tituloSolucion};},store:createMemoryStore({now:()=>clock}),now:()=>clock,buildProposal:(record,options)=>require(root+'/cotizador/proposal-share-model').buildPublicProposal(record,options,()=>require(root+'/js/core/proposal-presentation-context').APPROVED_CLOSING)}),server=require(root+"/proposal-viewer/server").createServer({allowLocalReview:true,allowFixtureHttp:true,shares:{...shares,create:async(...args)=>{creates++;selections.push(args[1].budgetKeys);return shares.create(...args);}},root,frontendOrigin:front,publicOrigin:own});
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(58417,'127.0.0.1',resolve);});const adminServer={close(){}};let browser;
 try{browser=await chromium.launch({channel:'chrome',headless:true});const admin=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true}),page=await admin.newPage(),errors=[],requests=[];page.on('pageerror',e=>errors.push(e.message));await page.route(front+'/**',r=>r.fulfill({contentType:'text/html',body:'<meta name="viewport" content="width=device-width,initial-scale=1"><button id=launch>Open</button>'}));await page.route(own+'/api/proposal-shares',async r=>{const result=await shares.create({},r.request().postDataJSON());await r.fulfill({json:{...result,viewerBase:own+'/propuestas-compartidas.html'}})});await page.goto(front+'/qr-fixture');await page.addStyleTag({content:fs.readFileSync(path.join(root,'css/app.css'),'utf8')});const originalColorScheme=await page.evaluate(()=>getComputedStyle(document.documentElement).colorScheme);for(const name of ['css/proposal-deck.css','css/proposal-share.css'])await page.addStyleTag({content:fs.readFileSync(path.join(root,name),'utf8')});assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).colorScheme),originalColorScheme);for(const name of ['js/core/loading-indicator.js','js/core/presentation-files.js','js/vendor/qrcodegen.js','js/modules/proposal-share.js','js/core/proposal-presentation-context.js','js/core/proposal-deck-model.js','js/core/proposal-slide.js','js/modules/proposal-deck.js'])await page.addScriptTag({content:fs.readFileSync(path.join(root,name),'utf8')});
  const safe=require(root+'/cotizador/proposal-share-model').buildPublicProposal(budget,{exchangeRate:1500,exchangeLabel:'Blue'});await page.evaluate(({own,dto})=>{window.SVProposalPresentationContext={...SVProposalPresentationContext,forRecord:async()=>structuredClone(SVProposalPresentationContext.APPROVED_CLOSING)};window.ctx={allowed:true,uid:'admin-ficticio',role:'admin',epoch:1};window.SISVENTAS_PROPOSAL_SHARE_API=own;window.SVServiceAuth={headers:async extra=>({...extra,Authorization:'Bearer FICTION.ONLY.TOKEN'})};const records=['p1'].map(fbKey=>({fbKey,clienteFbKey:'cliente-ficticio',items:[{qty:2}]}));document.getElementById('launch').onclick=()=>SVProposalDeck.open({records,context:()=>ctx,readRecord:async key=>records.find(r=>r.fbKey===key),rate:()=>({exchangeRate:1500,exchangeLabel:'Blue'}),build:r=>({...dto,number:'PP-FICTICIO-'+r.fbKey,items:[{code:'62934',description:'Equipo de prueba',quantity:2}],status:'READY'})});},{own,dto:safe});
page.setDefaultTimeout(6000);
await page.click('#launch');await page.locator('.sv-pd-choice input').first().waitFor();assert.ok(await page.locator('.sv-pd-choice input').first().isChecked());
await page.getByRole('switch').uncheck();await page.locator('select').selectOption('USD');
const photos=['videovigilancia','portero-columna','cerradura-teclado'];
const fields=page.locator('.sv-pd-options input[type=file]'),n=await fields.count();
assert.equal(n,3);for(let i=0;i<n;i++){const chooser=page.waitForEvent('filechooser');await fields.nth(i).tap();await (await chooser).setFiles(root+'/assets/proposal-scenes/'+photos[i]+'.jpg');
 await page.locator('.sv-pd-options img').nth(i).waitFor();
}
const src=await page.locator('.sv-pd-options img').evaluateAll(imgs=>imgs.map(im=>im.src));
await page.getByRole('button',{name:'Presentar propuestas',exact:true}).click();
await page.locator('.sv-share-qr svg').waitFor({state:'attached',timeout:2500}).catch(async e=>{console.log(errors,await page.locator('body').innerText());throw e});
  await page.addScriptTag({content:fs.readFileSync(path.join(root,'js/vendor/zxing/zxing-browser-0.1.5.min.js'),'utf8')});const decoded=await page.evaluate(async()=>{const svg=document.querySelector('.sv-share-qr svg'),img=new Image();img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(svg));await img.decode();const c=document.createElement('canvas');c.width=c.height=svg.viewBox.baseVal.width*12;const cx=c.getContext('2d');cx.imageSmoothingEnabled=false;cx.fillStyle='white';cx.fillRect(0,0,c.width,c.height);cx.drawImage(img,0,0,c.width,c.height);return (await new ZXingBrowser.BrowserQRCodeReader().decodeFromCanvas(c)).getText();});
assert.ok(decoded.startsWith(own+'/propuestas-compartidas.html#'));
const guest=await browser.newPage({viewport:{width:390,height:844}});
guest.setDefaultTimeout(5000);
guest.on('console',m=>{if(m.text().includes('Content Security Policy'))console.log('CSP image blocked')});
await guest.goto(decoded);await guest.locator('.sv-share-card').click();
for(let i=0;i<n;i++){
 const img=guest.locator('.sv-pd-slide img');
 await img.waitFor();
 const info=await img.evaluate(async(im,source)=>{try{await im.decode()}catch{}return [im.src===source,im.naturalWidth,im.getBoundingClientRect().width]},src[i]);
 console.log('QR page',i+1,info);assert.ok(info[0]&&info[1]>0&&info[2]>0);
 await guest.keyboard.press('ArrowRight');await guest.locator('.sv-share-controls').filter({hasText:(i+2)+' /'}).waitFor();
}
if(n===3){assert.match(await guest.locator('.sv-pd-total-value').innerText(),/USD/);assert.equal(new Set(src).size,3);}
assert.deepEqual(errors,[]);
}finally{await browser?.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
