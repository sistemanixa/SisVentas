const fs=require('node:fs'),vm=require('node:vm'),{test}=require('node:test'),a=require('node:assert/strict');
const raw=fs.readFileSync(require.resolve('./v4-client-delete-provider.test.cjs'),'utf8');
const bits=raw.slice(0,raw.indexOf('for(const scope of'))+raw.slice(raw.indexOf('function ui()'),raw.indexOf('for(const scenario of'));
const {setup,ui,site}=Function('require','vm',bits+';return {setup,ui,site}')(require,vm);
const {load,functionSource}=require('./helpers/app-functions.cjs');
test('F4 ancla con diálogo de producto',async t=>{
 const browser=await require('playwright').chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
 t.after(()=>browser.close());
 for(const mode of ['revisión','sesión'])await t.test(mode,async sub=>{
 const page=await browser.newPage({viewport:{width:mode==='revisión'?390:1280,height:900},serviceWorkers:'block'});
 sub.after(()=>page.close());
 const blocked=[];await page.route('**/*',r=>{blocked.push(r.request().url());return r.abort()});
 page.setDefaultTimeout(3500);
 await page.addScriptTag({content:'var _svModalSyncPendiente=false,_svDialogoCola=Promise.resolve();\n'+['_svModalEsVisible','svSincronizarPilaModales','_svCrearDialogoSistema','svDialogoSistema','svConfirm'].map(functionSource).join('\n')});
 const f=setup(sub),{host,api}=await f.start();
 const first=await api.preview(api.request(site('principal')));
 a.equal((await api.confirm(first)).status,'committed');
 const before=f.read(),index=before['sisventas/clientes_unificados_indice'];
 a.equal(index.principal.sinDomicilio,true);
 const clients=Object.entries(before['sisventas/clientes']).filter(([key])=>['principal','segunda'].includes(key)).map(([fbKey,row])=>({...row,fbKey}));
 const sent=[],listeners=new Map(),notes=[],db={};
 const port={...host,db,storage:f.storage,reload:async()=>{},send:async(action,body)=>{
 sent.push(action);if(action==='confirm')throw Error('No autorizado por el ensayo');return host.send(action,body);
 }};
 const c={SVClientGroupPort:port,SVClientGroupReview:ui(),fbDB:db,location:{hash:'#/clientes'},currentUserUid:host.uid,
 currentRole:'admin',fbAuth:{currentUser:{uid:host.uid}},document:{addEventListener(k,fn){listeners.set(k,fn)},removeEventListener(k){listeners.delete(k)}},esAdmin:()=>true,tienePermiso:()=>true,
 PERMISOS_ROLES:{admin:{indiceRevision:1}},clientesData:clients,clienteRaizRegistro:()=>clients.find(x=>x.fbKey==='principal'),
 clientesDelGrupo:()=>clients,_clienteCategoriaSede:()=> 'Sede',clientesUnificadosIndice:index,
 notify:m=>notes.push(m),svAlert:m=>notes.push(m)};
 let closing;
 c.svConfirm=async(msg,opts)=>{
 const {onConfirmMounted,...rest}=opts;
 await page.evaluate(({msg,rest})=>{window.answer=svConfirm(msg,{...rest,onConfirmMounted:close=>window.dismiss=close})},{msg,rest});
 const button=page.getByRole('button',{name:'Eliminar definitivamente'});
 await button.waitFor();await page.getByText(/Ficha principal sin domicilio/).first().waitFor();
 onConfirmMounted(()=>{closing=page.evaluate(()=>window.dismiss())});
 if(mode==='revisión')c.PERMISOS_ROLES.admin.indiceRevision++;else f.user.sessionId='otra';
 const type=mode==='revisión'?'sisventas:permissions-changed':'sisventas:session-changed';
 listeners.get(type)({type});await closing;
 await button.waitFor({state:'detached'});return page.evaluate(()=>window.answer);
 };
 c.window=c;load(c,['svCapturarContextoOperacion','revisarBorradoClienteV4']);
 await c.revisarBorradoClienteV4({dataset:{cid:'principal',alcance:'grupo'}});
 a.ok(closing,JSON.stringify(notes));a.deepEqual(notes,[]);a.deepEqual(sent,['preview']);a.deepEqual(f.read(),before);a.equal(listeners.size,0);a.deepEqual(blocked,[]);
 });
});
