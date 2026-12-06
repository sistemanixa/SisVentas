'use strict';
// The app and recovery UI are real. The browser routes intercept only the
// fixture OT transport; stock and Firebase Rules are covered separately.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {test}=require('node:test');
const {createRequire}=require('node:module');
const root=path.resolve(process.env.SV_RELEASE_ROOT||path.join(__dirname,'..'));
const load=createRequire(path.join(root,'index.html'));
const {chromium}=load('playwright');
const {start}=load('./test/helpers/cold-sale-local.cjs');
const {apply}=load('./test/helpers/labor-ui-flow.cjs');
const RecordList=load('./js/core/record-list-model');
const output=process.env.SV_RELEASE_QA_OUT;
if(output)fs.mkdirSync(output,{recursive:true});
const capability={version:2,enabled:true,prepare:true,unlinkPaidSale:true,heldStockReversal:true,installedConsumptionPreserved:true};
const dto={ok:true,version:2,mode:'linked',readyForConfirmation:true,ot:{key:'qa_ot',label:'OT ficticia QA'},
 sale:{key:'qa_sale',label:'V-FICTICIA'},expectedHash:'a'.repeat(64),
 stock:{products:1,rows:[{rowKey:'r',productKey:'p',held:2,installed:3,received:2}],returnsHeld:true,preservesInstalled:true},
 budget:{transport:'scoped-admin-sdk',authContextUpperBound:1000,authContextMaxBytes:60000,updateMaxBytes:8388608,withinBudget:true}};
const screenshot=(page,name,width)=>output?page.screenshot({path:path.join(output,name+'-'+width+'.png'),animations:'disabled'}):undefined;
const latch=()=>{let release;const promise=new Promise(resolve=>{release=resolve;});return {promise,release};};

async function opened(page,row,keyboard){
 const deleteButton=row.locator('button[onclick^="eliminarOT("]');
 assert.equal(await deleteButton.getAttribute('aria-label'),'Eliminar orden de trabajo');
 const menu=row.locator('.sv-grid-actions-trigger');
 if(!await deleteButton.isVisible()){
  await menu.waitFor();
  if(keyboard){await menu.focus();await page.keyboard.press('Enter');}else await menu.click();
 }
 await deleteButton.waitFor();
 if(keyboard){await deleteButton.focus();await page.keyboard.press('Enter');}else await deleteButton.click();
 return {deleteButton,menu};
}
for(const width of [390,1280])test('OT v2 real full app confirma conservación y recupera ACK en '+width,{timeout:80000},async()=>{
 const local=await start(root,{count:4,currentPrices:true});
 const origin=new URL(local.url).origin;
 const ot={id:'OT-FICTICIA-QA',fecha:'2026-12-06',cliente:'Cliente ficticio',estado:'pendiente',
  origen:'venta',ventaFbKey:'qa_sale',ventaId:'V-FICTICIA',materiales:[]};
 apply(local.backend.state,RecordList.plan('sisventas/ordenes_trabajo/qa_ot',null,ot,'seed_ot_qa'));
 apply(local.backend.state,{'sv_record_list_config':{schema:1,ready:true},
  'sisventas/ventas/qa_sale':{id:'V-FICTICIA',subtotal:10000,iva:2100,total:12100,otId:'qa_ot'},
  'sisventas/pagos/qa_pago':{ventaFbKey:'qa_sale',monto:12100},
  'sisventas/comisiones/qa_comision':{ventaFbKey:'qa_sale',monto:700}});
 const protectedPaths=['sisventas/ventas/qa_sale','sisventas/pagos/qa_pago','sisventas/comisiones/qa_comision'];
 const finance=()=>protectedPaths.map(key=>structuredClone(local.backend.get(key)));
 const before=finance();
 const original=structuredClone(local.backend.state.sisventas);
 const prep=latch(),receipts=latch(),calls=[],unexpectedWrites=[],errors=[];
 let browser,page,stage='inicio',fixtureCommitted=false,commands=0,body,prepareCount=0;
 try{
  browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||
   (process.platform==='win32'?'C:/Program Files/Google/Chrome/Application/chrome.exe':undefined)});
  page=await browser.newPage({viewport:{width,height:width===390?844:900},serviceWorkers:'block'});
  page.setDefaultTimeout(6500);
  page.on('pageerror',error=>errors.push(error.message));
  await page.routeWebSocket('**/*',socket=>socket.close());
  await page.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url());
   if(url.origin!==origin)return route.abort();
   if(['GET','HEAD'].includes(req.method()))return route.continue();
   if(req.method()!=='POST')return route.abort();
   const data=req.postDataJSON(),reply=(payload,status=200)=>route.fulfill({json:payload,status});
   if(url.pathname==='/laboral/capacidades')return reply({ok:true,payments:{version:1,enabled:true},
    adminExpense:{version:1,enabled:true},otDelete:capability});
   if(url.pathname==='/operaciones/ot/eliminar/preparar'){
    calls.push({name:'preview',data});prepareCount++;
    if(prepareCount===1)await prep.promise;
    return reply(dto);
   }
   if(url.pathname==='/operaciones/ot/eliminar'){
    calls.push({name:'delete',data});
    if(!fixtureCommitted){
     body=structuredClone(data);fixtureCommitted=true;commands++;
     apply(local.backend.state,RecordList.plan('sisventas/ordenes_trabajo/qa_ot',ot,null,'qa_delete'));
     return route.abort('connectionreset');
    }
    if(JSON.stringify(data)!==JSON.stringify(body))return reply({ok:false,code:'QA_ID_CHANGED'},409);
    return reply({ok:true,committed:true,otKey:'qa_ot'});
   }
   if(url.pathname==='/laboral/operacion'){
    calls.push({name:'receipt',data});
    await receipts.promise;
    return reply({ok:true,status:fixtureCommitted&&data.id===body?.id?'confirmed':'rejected'});
   }
   unexpectedWrites.push(url.pathname);
   return route.abort();
  });
  await page.goto(local.url);
  await page.locator('#page-detalle.active').waitFor();
  await page.evaluate(()=>{
   __moduleAuditSourceControl.release('productos');__moduleAuditSourceControl.release('empleados');
   showPage('ordentrabajo');svCargarDatosDePaginaActual('ordentrabajo');
  });
  const row=page.locator('#ot-tbody tr[data-ot-row-key="qa_ot"]');
  await row.waitFor();
  stage='preview retenido';
  const initial=await opened(page,row,true);
  const indicator=initial.deleteButton.locator('.sv-operation-spinner');
  await indicator.waitFor();
  assert.equal(await initial.deleteButton.getAttribute('aria-busy'),'true');
  assert.match(await initial.deleteButton.getAttribute('aria-label'),/en curso/i);
  assert.equal(await initial.deleteButton.isDisabled(),true);
  assert.equal(await page.locator('.sv-system-dialog-overlay:visible').count(),0);
  await screenshot(page,'ot-v2-espera',width);
  prep.release();
  stage='confirmación';
  const dialog=page.locator('.sv-system-dialog-overlay:visible');
  await dialog.waitFor();
  const copy=await dialog.innerText();
  assert.match(copy,/venta V-FICTICIA.*cobros, importes y comisiones se conservan/);
  assert.match(copy,/sigue sin instalar y pendiente de devolución/);
  assert.match(copy,/ya instalado permanece consumido/);
  await screenshot(page,'ot-v2-confirmacion',width);
  stage='cancelación';
  await page.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  await page.waitForFunction(()=>!document.querySelector('#ot-tbody [aria-busy="true"]'));
  await page.waitForFunction(()=>document.querySelector('#ot-tbody tr[data-ot-row-key="qa_ot"]').contains(document.activeElement));
  assert.equal(commands,0);
  assert.deepEqual(calls.map(entry=>entry.name),['preview']);
  assert.deepEqual(local.backend.state.sisventas,original);
  assert.deepEqual(await page.evaluate(()=>__moduleAudit.writes),[]);

  stage='segundo intento';
  await opened(page,row,false);
  await dialog.waitFor();
  await dialog.getByRole('button',{name:'Eliminar solo la OT',exact:true}).click();
  stage='ACK pendiente';
  const recoveryDialog=page.getByRole('alertdialog',{name:'Confirmación del guardado',exact:true});
  const recovery=recoveryDialog.getByRole('button',{name:'Consultar operación',exact:true});
  await recovery.waitFor();
  assert.equal(await row.isVisible(),true,'ACK perdido aún no autoriza retirar la fila visible');
  assert.equal(commands,1);
  await screenshot(page,'ot-v2-ack-pendiente',width);
  stage='consulta del ACK';
  await recovery.click();
  await page.waitForFunction(()=>document.getElementById('sv-labor-recovery-status')?.textContent==='Comprobando guardado…');
  assert.equal(calls.filter(entry=>entry.name==='delete').length,1);
  receipts.release();
  await recovery.waitFor({state:'hidden'});
  await row.waitFor({state:'detached'});
  assert.deepEqual(calls.map(entry=>entry.name),['preview','preview','delete','receipt','delete']);
  assert.deepEqual(calls.filter(entry=>entry.name==='delete').map(entry=>entry.data),[body,body]);
  assert.deepEqual({otKey:body.otKey,expectedHash:body.expectedHash},{otKey:'qa_ot',expectedHash:dto.expectedHash});
  assert.equal(calls.find(entry=>entry.name==='receipt').data.id,body.id);
  assert.equal(commands,1,'el replay sólo recupera el resultado ficticio');
  assert.deepEqual(finance(),before);
  assert.deepEqual(unexpectedWrites,[]);
  assert.deepEqual(errors,[]);
  assert.deepEqual(await page.evaluate(()=>__moduleAudit.writes),[]);
 }catch(error){
  console.log(JSON.stringify({width,stage,calls:calls.map(entry=>entry.name),unexpectedWrites,errors}));
  if(page)await Promise.resolve(screenshot(page,'ot-v2-fallo',width)).catch(()=>{});
  throw error;
 }finally{
  prep.release();receipts.release();
  try{await browser?.close();}
  finally{local.server.closeAllConnections();await new Promise(resolve=>local.server.close(resolve));}
 }
});
