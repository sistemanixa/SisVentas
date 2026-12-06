'use strict';
// Chrome exercises the active handler and styles with a small DOM and an in-memory command.
// The confirmation dialog and command transport are fixtures, not a full-app backend test.
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const {test}=require('node:test');
const {createRequire}=require('node:module');
const root=path.resolve(process.env.SV_RELEASE_ROOT||path.join(__dirname,'..'));
const load=createRequire(path.join(root,'index.html'));
const {functionSource}=load('./test/helpers/app-functions.cjs');
const {chromium}=load('playwright');
const out=process.env.SV_RELEASE_QA_OUT;
if(out)fs.mkdirSync(out,{recursive:true});

test('OT muestra progreso en el botón mientras lee y limpia al cancelar, fallar o finalizar',{timeout:65000},async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||
  (process.platform==='win32'?'C:/Program Files/Google/Chrome/Application/chrome.exe':undefined)});
 try{
  for(const width of [390,1280])for(const status of ['cancel','error','success','hidden','timeout']){
   const page=await browser.newPage({viewport:{width,height:844},serviceWorkers:'block'});
   page.setDefaultTimeout(6000);
   try{
    await page.route('**/*',route=>route.abort());
    await page.routeWebSocket('**/*',socket=>socket.close());
    await page.setContent(`<body><table><tbody id="ot-tbody"><tr data-ot-row-key="qa_ot">
     <td><button aria-label="Eliminar orden de trabajo" onclick="eliminarOT('qa_ot',this)">Eliminar</button></td>
     </tr></tbody></table><dialog id="confirm"><p></p><button data-answer="no">Cancelar</button>
     <button data-answer="yes">Confirmar ficticio</button></dialog><div id="notice" role="status"></div></body>`);
    await page.addStyleTag({path:path.join(root,'css/operation-feedback.css')});
    await page.evaluate(()=>{
     const row={id:'OT-FICTICIA',fbKey:'qa_ot',materiales:[]};
     Object.assign(window,{otData:[row],FB_PATHS:{ordenesTrabajo:'sisventas/ordenes_trabajo'},
      qa:{reads:[],confirmations:0,commands:0,returns:0},fbDB:{},
      tienePermiso:action=>action==='ot.eliminar',svCapturarContextoOperacion:()=>()=>true,
      fbRef:(_db,path)=>path,
      fbGet(ref){
       qa.reads.push(ref);
       return new Promise((resolve,reject)=>{
        window.releaseOT=error=>error?reject(Error('Lectura ficticia rechazada')):resolve({val:()=>structuredClone(row)});
       });
      },
      svConfirm(message){
       qa.confirmations++;
       const dialog=document.getElementById('confirm');
       dialog.querySelector('p').textContent=message;
       dialog.showModal();
       return new Promise(resolve=>dialog.onclick=event=>{
        const answer=event.target.dataset.answer;
        if(!answer)return;
        dialog.close();
        resolve(answer==='yes');
       });
      },
      SVFinancialCommands:{async deleteOT(record){qa.commands++;if(record.fbKey!=='qa_ot')throw Error('Referencia no ficticia');return {ok:true};}},
      notify(message){document.getElementById('notice').textContent=message;},
      volverListaOT(){qa.returns++;}
     });
    });
    await page.addScriptTag({path:path.join(root,'js/core/foreground-session.js')});
    await page.addScriptTag({content:['svCrearLecturaPreparacionOT','spLeerReclamoParaDesvincular','eliminarOT'].map(functionSource).join('\n')});
    const button=page.locator('#ot-tbody button');
    await button.click();
    const spinner=button.locator('.sv-operation-spinner');
    await spinner.waitFor();
    assert.equal(await button.isDisabled(),true);
    assert.equal(await button.getAttribute('aria-busy'),'true');
    assert.equal(await page.locator('#confirm').isVisible(),false);
    await page.waitForFunction(()=>qa.reads.length===1);
    assert.equal(await page.evaluate(()=>_svOTDeletePreparationStatus.waitingFor),'sdk');
    assert.deepEqual(await page.evaluate(()=>qa),{
     reads:['sisventas/ordenes_trabajo/qa_ot'],confirmations:0,commands:0,returns:0
    });
    const ring=await spinner.evaluate(node=>{
     const r=node.getBoundingClientRect(),css=getComputedStyle(node);
     return {width:r.width,height:r.height,border:parseFloat(css.borderTopWidth),style:css.borderTopStyle,color:css.borderTopColor};
    });
    assert.ok(ring.width>=10&&ring.height>=10&&ring.border>0&&ring.style==='solid');
    assert.notEqual(ring.color,'rgba(0, 0, 0, 0)');
    if(out&&status==='cancel')await page.screenshot({path:path.join(out,'ot-eliminar-espera-'+width+'.png'),animations:'disabled'});
    if(status==='hidden'){
     await page.evaluate(()=>{
      Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});
      document.dispatchEvent(new Event('visibilitychange'));
     });
     await page.getByText(/No se eliminó la OT: La preparación fue cancelada/).waitFor();
     await page.evaluate(()=>releaseOT(false));
     assert.equal(await page.evaluate(()=>_svOTDeletePreparationStatus.status),'cancelled');
    }else if(status==='timeout'){
     await page.getByText(/No se pudo verificar la OT seleccionada a tiempo/).waitFor({timeout:24000});
     const result=await page.evaluate(()=>_svOTDeletePreparationStatus);
     assert.equal(result.errorCode,'SV_OT_DELETE_PREPARATION_TIMEOUT');
     assert.ok(result.elapsedMs>=19800);
     await page.evaluate(()=>releaseOT(false));
    }else if(status==='error'){
     await page.evaluate(()=>releaseOT(true));
     await page.getByText(/No se pudo verificar la OT seleccionada/).waitFor();
     assert.equal(await page.evaluate(()=>_svOTDeletePreparationStatus.errorCode),'SV_OT_DELETE_PREPARATION_READ_FAILED');
    }else{
     await page.evaluate(()=>releaseOT(false));
     await page.locator('#confirm[open]').waitFor();
     assert.equal(await button.isDisabled(),true);
     assert.equal(await page.evaluate(()=>qa.commands),0);
     await page.getByRole('button',{name:status==='success'?'Confirmar ficticio':'Cancelar'}).click();
    }
    await spinner.waitFor({state:'detached'});
    assert.equal(await page.locator('#confirm').isVisible(),false);
    assert.equal(await button.isEnabled(),true);
    assert.equal(await button.getAttribute('aria-busy'),null);
    assert.equal(await button.getAttribute('aria-label'),'Eliminar orden de trabajo');
    assert.equal(await page.evaluate(()=>_svOTDeletePending.size),0);
    if(status==='success'){
     assert.deepEqual(await page.evaluate(()=>[qa.confirmations,qa.commands,qa.returns,otData.length]),[1,1,1,0]);
    }else{
     await page.waitForFunction(()=>document.activeElement===document.querySelector('#ot-tbody button'));
     assert.deepEqual(await page.evaluate(()=>[qa.confirmations,qa.commands,qa.returns,otData.length]),
      [status==='cancel'?1:0,0,0,1]);
    }
   }finally{await page.close();}
  }
 }finally{await browser.close();}
});
