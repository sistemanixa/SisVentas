'use strict';
// Navegador real con origen interceptado, sin servidor. Sólo se simulan datos y transporte.
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright'),{lab,path:otPath,sku,mirror,get,set,Lists}=require('./helpers/qa-ot-screen.cjs');
const files=['commercial-money','stock-clean','stock-clean-commit','stock-clean-ot-patch','stock-clean-ot-adapter','stock-clean-ot-lifecycle-bridge','stock-clean-ot-session'].map(n=>'core/'+n+'.v1').concat('modules/ot-lifecycle','modules/ot-delivery-selection.v1','modules/ot-material-custody');
const source=files.map(f=>fs.readFileSync(path.join(__dirname,'../js',f+'.js'),'utf8')).join('\n;\n');
async function start(){
 const actor={uid:'actor'};
 Object.assign(window,{currentRole:'admin',currentUserUid:'actor',currentUser:'QA',fbAuth:{currentUser:actor},fbApp:{options:{databaseURL:'https://qa.invalid/'}},fbDB:{},PERMISOS_ROLES:{admin:{indiceRevision:1}},fbRef:()=>{},fbUpdate(){throw Error('Fuera del servicio conjunto');},
 tienePermiso:k=>['ot.entregarMateriales','ot.rendirMateriales'].includes(k),svConfirm:async text=>confirm(text),notify:msg=>document.querySelector('output').textContent=msg});
 SVOTLifecycle.installDirect({readFresh:window.readPoint,joint:window.submitJoint,isService:(_,p)=>p.service,accessVersion:()=>null});
 async function render(){
  const show=location.hash==='#ot';
  document.querySelector('main').hidden=!show;
  document.querySelector('main').classList.toggle('active',show);
  document.querySelector('a').hidden=show;
  window.otActualId=show?'ot':null;
  if(show){
   const current={...await readPoint('sisventas/ordenes_trabajo/ot'),fbKey:'ot'};
   window.otData=[current];otCustodiaRenderMateriales(current);
  }
 }
 window.addEventListener('hashchange',render);await render();
}
const html='<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><meta charset="utf-8"><a href="#ot">Abrir OT</a><main id="page-ordentrabajo" hidden><section id="ot-detalle-view"><button onclick="history.back()">Volver</button><table><tbody id="ot-materiales"></tbody></table><div id="ot-custodia-resumen"></div><div id="ot-custodia-estado"></div></section></main><output></output><script src="/ui.js"></script>';
for(const width of [390,1280])test('OT en navegador '+width,async t=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.SV_TEST_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 try{
 for(const [initial,qty] of [[5,1],[null,1],[0,1],[2,3]])await t.test('saldo '+initial+' entrega '+qty,async()=>{
  const f=await lab(initial,db=>{
   const ot=get(db,otPath);Object.assign(ot.materiales[0],{vendida:qty,cod:'P',desc:'Cable QA',unidad:'Unidad'});
   set(db,otPath,ot);set(db,'sisventas/listados_resumen/ordenes_trabajo/ot',Lists.summary('ordenes_trabajo',ot));
   Object.assign(db.sisventas.ventas.v,{total:20*qty,costoTotal:10*qty});
  }),ctx=await browser.newContext({viewport:{width,height:844},hasTouch:width===390,isMobile:width===390,serviceWorkers:'block'});
  const errors=[],external=[],before=structuredClone(f.db.sisventas.ventas);
  try{
   await ctx.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.origin!=='https://qa.invalid'){external.push(url.origin);return route.abort();}
    if(url.pathname==='/ui.js')return route.fulfill({contentType:'application/javascript',body:source+'\n;('+start.toString()+')()'});
    return route.fulfill({contentType:'text/html',body:html});
   });
   const page=await ctx.newPage();page.setDefaultTimeout(5000);
   page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
   await page.exposeFunction('readPoint',p=>get(f.db,p));
   await page.exposeFunction('submitJoint',async input=>{const ack=await f.joint(input);if(initial===2&&f.writes.length===1)throw Error('Respuesta perdida');return ack;});
   const click=l=>width===390?l.tap():l.click(),button=name=>page.getByRole('button',{name,exact:true});
   const open=()=>click(page.getByRole('link',{name:'Abrir OT'}));
   const balance=n=>{for(const p of [sku,mirror])a.equal(get(f.db,p).general,n);};
   const receipt=page.locator('[data-delivery-receipt]');
   async function deliver(){
    await click(button('Entregar'));await page.locator('dialog input').fill(String(qty));await click(button('Confirmar entrega'));
    await receipt.waitFor();a.match(await receipt.innerText(),/^RE-OT-1-/);balance(Math.max(0,(initial??0)-qty));
   }
   await page.goto('https://qa.invalid/');await open();await deliver();
   await click(button('Volver'));await open();await click(page.locator('[data-remito]'));
   await button('Entregar').waitFor();a.equal(await receipt.count(),0);balance(initial??0);
   await page.reload();await deliver();const stock=structuredClone(get(f.db,sku));
   await click(button('Marcar instalado'));await page.getByText('Rendición completa',{exact:true}).waitFor();
   await page.reload();await page.getByText('Rendición completa',{exact:true}).waitFor();await receipt.waitFor();
   a.equal(await page.locator('[data-remito]').count(),0);a.equal(await receipt.count(),1);
   a.equal(get(f.db,otPath).materiales[0].instalada,qty);a.deepEqual(get(f.db,sku),stock);
   a.equal(f.writes.length,4);a.equal(new Set(f.writes).size,4);a.deepEqual(f.db.sisventas.ventas,before);
   a.deepEqual(external,[]);a.deepEqual(errors,[]);
  }catch(e){const p=ctx.pages()[0];throw Error(JSON.stringify({errors,writes:f.writes.length,visible:await p.locator('body').innerText().catch(()=>null)})+' '+e.message,{cause:e});}
  finally{await ctx.close();}
 });
 }finally{await browser.close();}
});
