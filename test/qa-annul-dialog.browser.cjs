'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {functionSource}=require('./helpers/app-functions.cjs');
const read=n=>fs.readFileSync(require.resolve('../js/modules/'+n),'utf8');
const indexed=read('collections-indexed-host.v1'),pages=read('commercial-pages-host.v1');
const viewSource=read('commercial-pages-view.v1');
const source=['svSincronizarPilaModales','_svModalEsVisible','_svCrearDialogoSistema','svDialogoSistema','svConfirm','svPrompt','svCapturarContextoOperacion','anularPago'].map(functionSource).join('\n')+'\n'+
 indexed.split('\n').filter(s=>/^const (capture|authorized|sameActor|same)=/.test(s)).join('\n')+'\n'+
 indexed.slice(indexed.indexOf('async function action('),indexed.indexOf('function retire('))+'\n'+

 'window.runPaged=(row)=>{const page={revision:1,rows:[row]},source=()=>page,type="payments",epoch=0,blocked=false,status=()=>{},onAction=paymentAction;let busy=false,error="";\n'+
 pages.slice(pages.indexOf('function capture()'),pages.indexOf('function eligible()'))+
 pages.slice(pages.indexOf('async function paymentAction('),pages.indexOf('function sameActor('))+
 pages.split('\n').find(s=>s.startsWith('function sameActor('))+'\n'+
 viewSource.slice(viewSource.indexOf('async function action('),viewSource.indexOf('async function open('))+
 'return action("annul",row).then(()=>{if(error)throw Error(error)});};';
function setup(){
 const payment={fbKey:'pay',ventaFbKey:'v',monto:100},row={key:'pay',saleKey:'v',amountCents:10000};
 Object.assign(window,{root:window,currentUserUid:'u',currentUser:'Demo',currentRole:'admin',PERMISOS_ROLES:{admin:{indiceRevision:1}},
 fbAuth:{currentUser:{uid:'u'}},fbDB:{},_histDomicilioSeleccionado:'a',_historialPagosCompleto:[payment],
 _svResolverVentaRegistro:p=>({fbKey:p.ventaFbKey}),_cobrosAnulando:new Map(),_cobroProgresoAnulacion(){},
 permisoModulo:m=>m==='cobranzas',tienePermiso:p=>p==='cobranzas.anular',notes:[],notify:m=>notes.push(m),svFechaLocalISO:()=>new Date().toISOString().slice(0,10),
 active:()=>true,actions:new Map(),annulling:new Map(),paintAnnulButton(){},state:{rows:[row]},refresh(){},
 route:()=> 'cobranzas',allowed:()=>true,_svDialogoCola:Promise.resolve(),_svModalSyncPendiente:false,
 writes:[],SVFinancialCommands:{annul:async(k,v,meta)=>{writes.push([k,v,meta.motivo]);return true;}}});
 document.querySelector('#open').onclick=ev=>{
 window.job=pathway==='directa'?anularPago('pay'):pathway==='indexada'?action('annul','pay',ev.target):runPaged(row);
 };
}
test('Anulación con diálogo activo y receptor en memoria',async t=>{
 const browser=await require('playwright').chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
 t.after(()=>browser.close());
 const ctx=await browser.newContext({serviceWorkers:'block'}),blocked=[];
 await ctx.route('**/*',r=>{blocked.push(r.request().url());return r.abort()});
 const views=process.env.QA_PAYMENT_PATHS==='all'?['directa','indexada','paginada']:['directa','indexada'];
 for(const view of views)for(const mode of ['confirmar','vacío','cancelar','importe','sede'])await t.test(view+' '+mode,async sub=>{
 const p=await ctx.newPage();sub.after(()=>p.close());p.setDefaultTimeout(2500);
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.setContent('<button id="open">Anular cobro</button>');
 await p.addScriptTag({content:source});
 await p.evaluate(setup);await p.evaluate(v=>window.pathway=v,view);
 await p.locator('#open').click();
 const click=name=>p.getByRole('button',{name,exact:true}).click();
 await click('Confirmar');
 const input=p.locator('input,textarea');await input.waitFor();
 const reason=mode==='vacío'?'':'Duplicado ficticio';
 await input.fill(reason);
 await p.evaluate(mode=>{
 if(mode==='importe'){_historialPagosCompleto[0].monto=135;state.rows[0].amountCents=13500;}
 if(mode==='sede')window._histDomicilioSeleccionado='b';
 },mode);
 await click(mode==='cancelar'?'Cancelar':'Confirmar');
 const result=await p.evaluate(async()=>{await job;return {writes,notes}});
 sub.diagnostic(JSON.stringify(result));
 assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
 assert.deepEqual(result.writes,['confirmar','vacío'].includes(mode)?[['pay','v',reason]]:[]);
 if(!result.writes.length)assert.ok(!result.notes.some(n=>/^✓?\s*Cobro anulado/i.test(n)));
 });
});
