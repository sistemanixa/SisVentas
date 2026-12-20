const fs=require('node:fs'),{test}=require('node:test'),a=require('node:assert/strict');
const raw=fs.readFileSync(require.resolve('./v4-client-delete-provider.test.cjs'),'utf8');
const {setup,site}=Function('require',raw.slice(0,raw.indexOf('for(const scope of'))+';return {setup,site}')(require);
const {functionSource}=require('./helpers/app-functions.cjs');
const code=['_svModalEsVisible','svSincronizarPilaModales','_svCrearDialogoSistema','svDialogoSistema','svConfirm','svCapturarContextoOperacion','revisarBorradoClienteV4'].map(functionSource).join('\n');
test('F4 ancla y revisión de origen',async t=>{
 const browser=await require('playwright').chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
 t.after(()=>browser.close());
 for(const width of [390,1280])for(const mode of ['rápida','botón','sede','error','vigente'])await t.test(width+' '+mode,async sub=>{
 const f=setup(sub),{host,api}=await f.start();
 a.equal((await api.confirm(await api.preview(api.request(site('principal'))))).status,'committed');
 const before=f.read(),index=before['sisventas/clientes_unificados_indice'];
 a.equal(index.principal.sinDomicilio,true);
 const clients=Object.entries(before['sisventas/clientes']).filter(([k])=>['principal','segunda'].includes(k)).map(([fbKey,r])=>({...r,fbKey}));
 const sent=[],errors=[],p=await browser.newPage({viewport:{width,height:900},serviceWorkers:'block'});
 sub.after(()=>p.close());p.setDefaultTimeout(2600);
 await p.route('**/*',r=>{errors.push('red');return r.abort()});p.on('pageerror',e=>errors.push(e.message));
 await p.exposeFunction('lab',async(action,body)=>{
  sent.push(action);
  if(mode==='error'||action==='confirm'&&mode!=='vigente')throw Error('Rechazo de ensayo');
  return host.send(action,body);
 });
 await p.setContent('<button id="start" data-cid="principal" data-alcance="grupo" onclick="window.job=revisarBorradoClienteV4(this)">Eliminar grupo</button>');
 for(const name of ['admin-delete-controller','client-group-review'])await p.addScriptTag({path:'js/core/v4/'+name+'.js'});
 await p.addScriptTag({content:code});
 await p.evaluate(({index,clients,uid,databaseId})=>{
 const db={app:{options:{databaseURL:'https://a.invalid'}}},map=new Map();
 location.hash='#/clientes';
 Object.assign(window,{fbDB:db,currentUserUid:uid,currentRole:'admin',fbAuth:{currentUser:{uid}},PERMISOS_ROLES:{admin:{indiceRevision:1}},
 _svModalSyncPendiente:false,_svDialogoCola:Promise.resolve(),_svSolicitudFichaRevision:1,
 esAdmin:()=>true,tienePermiso:k=>k==='clientes.eliminar',clientesData:clients,clientesUnificadosIndice:index,
 clienteRaizRegistro:()=>clients.find(c=>c.fbKey==='principal'),clientesDelGrupo:()=>clients,_clienteCategoriaSede:()=> 'Sede',
 notes:[],reloads:0,notify:m=>notes.push(m),svAlert:m=>notes.push(m),
 SVClientGroupPort:{uid,db,databaseId,current:()=>currentUserUid===uid,authorizePending:()=>true,send:lab,reload:async()=>reloads++,
 storage:{getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)}}});
 window.prompts=0;const ask=svConfirm;window.svConfirm=(...args)=>{prompts++;return ask(...args)};
 },{clients,index,uid:host.uid,databaseId:host.databaseId});
 const button=p.getByRole('button',{name:'Eliminar definitivamente'});
 try{
 await p.locator('#start').click();
 if(mode!=='error'){
 await button.waitFor();await p.getByText(/Ficha principal sin domicilio/).first().waitFor();
 if(mode==='vigente')await button.click();
 else await p.evaluate(mode=>{
 if(mode==='rápida'){
  location.hash='#/agenda';_svSolicitudFichaRevision++;location.hash='#/clientes';_svSolicitudFichaRevision++;
  [...document.querySelectorAll('button')].find(el=>el.textContent==='Eliminar definitivamente').click();return;
 }
 if(mode==='botón')document.querySelector('#start').dataset.cid='segunda';
 if(mode==='sede')clientesUnificadosIndice.segunda.sedeKey='otra';
 document.dispatchEvent(new Event('sisventas:data-state-changed'));
 },mode);
 await button.waitFor({state:'detached'});
 }
 await p.evaluate(()=>job);
 const state=await p.evaluate(()=>({notes,reloads,prompts}));
 a.equal(state.prompts,mode==='error'?0:1);
 a.deepEqual(errors,[]);a.equal(state.reloads,Number(mode==='vigente'));
 if(mode==='vigente'){
 a.deepEqual(sent,['preview','confirm']);a.match(state.notes.join(' '),/confirmada con respaldo/);
 const after=f.read()['sisventas/clientes'];a.ok(!after.principal&&!after.segunda);a.deepEqual(after.otro,before['sisventas/clientes'].otro);
 }else{
 a.ok(!sent.includes('confirm'));a.equal(sent[0],'preview');a.deepEqual(f.read(),before);
 if(mode==='error')a.match(state.notes.join(' '),/No se pudo confirmar/);else a.deepEqual(state.notes,[]);
 }
 }finally{sub.diagnostic(JSON.stringify({sent,errors,...await p.evaluate(()=>({notes,reloads,prompts}))}));}
 });
});
