'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const root=path.resolve(process.cwd()),{createServer,createMemoryStore}=require(root+'/scripts/dev-proposal-share.cjs'),{createProposalShare}=require(root+'/cotizador/proposal-share-server');
const own='http://127.0.0.1:58417',front='http://127.0.0.1:8766',out=process.env.SV_QR_QA_DIR||path.join(require('os').tmpdir(),'sisventas-proposal-qr-qa');
const budget={id:'PP-FICTICIO',fecha:'2026-11-15',clienteFbKey:'cliente-ficticio',cliente:'Cliente de prueba',direccionCliente:'Domicilio ficticio',tituloSolucion:'Acceso inteligente',observaciones:'NO-PUBLICAR-NOTA',total:110,subtotal:100,iva:21,descuentoAmt:11,descuentoPct:10,items:[{cod:'P-62934',desc:'Terminal biométrica',qty:2,costoUnitarioCompra:777,proveedor:'NO-PUBLICAR-PROVEEDOR'}]};
(async()=>{fs.mkdirSync(out,{recursive:true});let clock=Date.now(),reads=0,creates=0,tokenSequence=12;const selections=[],shares=createProposalShare({randomBytes:()=>Buffer.alloc(32,++tokenSequence),authorize:async()=>({uid:'admin-ficticio',role:'admin',allowed:true}),readBudget:async(_,key)=>{reads++;assert.ok(['p1','p2','p3'].includes(key));return {...structuredClone(budget),id:'PP-FICTICIO-'+key,tituloSolucion:key==='p2'?'SOLUCION VIDEO PORTERO Y CONTROL DE ACCESO CON TAG':budget.tituloSolucion};},store:createMemoryStore({now:()=>clock}),now:()=>clock,buildProposal:(record,options)=>require(root+'/cotizador/proposal-share-model').buildPublicProposal(record,options,()=>require(root+'/js/core/proposal-presentation-context').APPROVED_CLOSING)}),server=require(root+"/proposal-viewer/server").createServer({allowLocalReview:true,allowFixtureHttp:true,shares:{...shares,create:async(...args)=>{creates++;selections.push(args[1].budgetKeys);return shares.create(...args);}},root,frontendOrigin:front,publicOrigin:own});
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(58417,'127.0.0.1',resolve);});const adminServer={close(){}};let browser;
 try{browser=await chromium.launch({channel:'chrome',headless:true});const admin=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true}),page=await admin.newPage(),errors=[],requests=[];page.on('pageerror',e=>errors.push(e.message));await page.route(front+'/**',r=>r.fulfill({contentType:'text/html',body:'<meta name="viewport" content="width=device-width,initial-scale=1"><button id=launch>Open</button>'}));await page.route(own+'/api/proposal-shares',async r=>{const result=await shares.create({},r.request().postDataJSON());await r.fulfill({json:{...result,viewerBase:own+'/propuestas-compartidas.html'}})});await page.goto(front+'/qr-fixture');await page.addStyleTag({content:fs.readFileSync(path.join(root,'css/app.css'),'utf8')});const originalColorScheme=await page.evaluate(()=>getComputedStyle(document.documentElement).colorScheme);for(const name of ['css/proposal-deck.css','css/proposal-share.css'])await page.addStyleTag({content:fs.readFileSync(path.join(root,name),'utf8')});assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).colorScheme),originalColorScheme);for(const name of ['js/core/loading-indicator.js','js/core/presentation-files.js','js/vendor/qrcodegen.js','js/modules/proposal-share.js','js/core/proposal-presentation-context.js','js/core/proposal-deck-model.js','js/core/proposal-slide.js','js/modules/proposal-deck.js'])await page.addScriptTag({content:fs.readFileSync(path.join(root,name),'utf8')});
  const safe=require(root+'/cotizador/proposal-share-model').buildPublicProposal(budget,{exchangeRate:1500,exchangeLabel:'Blue'});await page.evaluate(({own,dto})=>{window.SVProposalPresentationContext={...SVProposalPresentationContext,forRecord:async()=>structuredClone(SVProposalPresentationContext.APPROVED_CLOSING)};window.ctx={allowed:true,uid:'admin-ficticio',role:'admin',epoch:1};window.SISVENTAS_PROPOSAL_SHARE_API=own;window.SVServiceAuth={headers:async extra=>({...extra,Authorization:'Bearer FICTION.ONLY.TOKEN'})};const records=['p1','p2','p3'].map(fbKey=>({fbKey,clienteFbKey:'cliente-ficticio',items:[{qty:2}]}));document.getElementById('launch').onclick=()=>SVProposalDeck.open({records,context:()=>ctx,readRecord:async key=>records.find(r=>r.fbKey===key),rate:()=>({exchangeRate:1500,exchangeLabel:'Blue'}),build:r=>({...dto,number:'PP-FICTICIO-'+r.fbKey,items:[{code:'62934',description:'Equipo de prueba',quantity:2}],status:'READY'})});},{own,dto:safe});
page.setDefaultTimeout(6000);
await page.click('#launch');const viewport=page.locator('.sv-pd-frame');
const client=await admin.newCDPSession(page);
const touch=(type,x,y)=>client.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y}]});
async function dragCard(selector,dy){
 const el=page.locator(selector).first();
 await el.evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));
 const b=await el.boundingBox();const x=Math.round(b.x+b.width/2),y=Math.round(b.y+b.height/2);
 const before=await viewport.evaluate(v=>[v.scrollTop,v.scrollHeight,v.clientHeight]);
 console.log(selector,before,await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.className,{x,y}));
 await touch('touchStart',x,y);
 for(let i=1;i<=10;i++){await touch('touchMove',x,y+dy*i);await page.waitForTimeout(20)}
 await touch('touchEnd');await page.waitForTimeout(400);
 const after=await viewport.evaluate(v=>v.scrollTop);console.log('after',after);
 if((before[0]-after)*Math.sign(dy)<30)throw Error('scroll blocked');
}
await dragCard('.sv-pd-choice .sv-pd-cover-art,.sv-pd-choice img',-12);
await dragCard('.sv-pd-choice strong',-12);
assert.equal(await page.locator('.sv-pd-choice input:checked').count(),0);
await page.locator('.sv-pd-choice strong').first().tap();
assert.equal(await page.locator('.sv-pd-choice input:checked').count(),1);
await dragCard('.sv-pd-choice input',12);
await dragCard('.sv-pd-choice strong',12);
assert.equal(await page.locator('.sv-pd-choice input:checked').count(),1);
await page.locator('.sv-pd-choice input').nth(1).check();
await page.getByRole('button',{name:'Presentar propuestas',exact:true}).click();
await page.locator('.sv-share-qr svg').waitFor({state:'attached'});
await page.setViewportSize({width:740,height:360});
assert.ok(await viewport.evaluate(v=>v.scrollHeight>v.clientHeight));console.log('menu horizontal',await page.locator('.sv-pd-frame,.sv-pd-body,.sv-pd-footer,.sv-pd-grid').evaluateAll(els=>els.map(e=>[e.className,e.clientHeight,e.scrollHeight,Math.round(e.getBoundingClientRect().bottom)])));
await page.locator('.sv-pd-footer').scrollIntoViewIfNeeded();assert.ok(await page.locator('.sv-pd-footer').evaluate(e=>e.getBoundingClientRect().bottom<=innerHeight+1));await page.setViewportSize({width:390,height:680});
await dragCard('.sv-pd-card strong',-10);
assert.equal(await page.locator('.sv-pd-stage').count(),0);

assert.deepEqual(errors,[]);
}finally{await browser?.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
