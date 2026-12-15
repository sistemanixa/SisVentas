'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {fixture}=require('./v4-sale-advance.fixture.cjs');
const {functionSource}=require('./app-functions.cjs');
const assets=['commercial-money.v1.js','sale-economics-model.v1.js','foreground-session.js','labor-writes.js','labor-write-recovery.js','sale-costs.v1.js','sale-writer.v1.js','commercial-ownership.js'];
async function start(){
 const f=await fixture(),bridge=f.host(),requests=[];let recoveryError=false;f.lose('/laboral/escritura');
 const setup=`
 const query=new URLSearchParams(location.search),scope=query.get('base')||'A',uid=query.get('uid')||'u';
 window.currentUserUid=uid;window.currentRole='admin';window.currentUser='Ficticio';window._svOperacionesSesionEpoch=1;
 window.fbApp={options:{databaseURL:scope==='A'?'https://sale-advance.fixture.invalid':'https://foreign-synthetic.invalid'}};
 window.fbDB={app:fbApp};window.fbAuth={app:fbApp,currentUser:{uid,getIdToken:async()=> 'FICTICIO-SIN-VALIDEZ'}};
 window.FB_PATHS={ventas:'sisventas/ventas'};window.SISVENTAS_FUNCTIONS={cotizadorProveedor:location.origin};
 window.PERMISOS_ROLES=${JSON.stringify(f.backend.state.sv_permisos)};window.tienePermiso=()=>true;
 window.SVServiceAuth={headers:async headers=>({...headers,Authorization:'Bearer fixture-token','X-QA-BASE':scope,'X-QA-UID':uid})};
 window.notify=m=>{document.getElementById('status').textContent=String(m)};
 window.svFechaLocalISO=()=> '2026-12-15';window.fechaVentaOrdenISO=v=>v;
 window.fbRef=(_db,p)=>({path:p,toString:()=>location.origin+'/'+p});
 window.fbGet=async ref=>{const response=await fetch('/qa-read?path='+encodeURIComponent(ref.path),{headers:await SVServiceAuth.headers({}),cache:'no-store'});if(!response.ok)throw Error('Fictitious read denied');const value=await response.json();return{val:()=>value};};
 window.fbPush=()=>({key:'browser_'+crypto.randomUUID().replaceAll('-','')});
 `;
 const boot=`SVLaborWrites.install({endpoint:location.origin+'/laboral/escritura',headers:SVServiceAuth.headers,sdk:{get:fbGet,ref:fbRef,push:fbPush,set(){throw Error('No direct writes')},update(){throw Error('No direct writes')},remove(){throw Error('No direct writes')},runTransaction(){throw Error('No direct writes')}}});
 window.qaSale=${JSON.stringify(f.sale())};window.qaResult=null;window.qaError=null;
 document.getElementById('create').onclick=async()=>{try{qaResult=await SVSaleWriter.save(structuredClone(qaSale));}catch(e){qaError={message:e.message,code:e.code};}};
 document.getElementById('check').onclick=()=>{const a=SVLaborWriteRecovery.restore();if(a)SVLaborWriteRecovery.check(a.id).then(r=>qaResult=r,e=>qaError={message:e.message,code:e.code});};
 window.qaReady=true;`;
 const html='<!doctype html><html lang="es"><meta charset="utf-8"><title>V4-58 ensayo sintético</title><body><h1>Venta pendiente · ensayo sintético</h1><p>Writer/Recovery reales. Backend de ensayo en RAM. Sin Firebase.</p><button id="create">Crear venta ficticia</button><button id="check">Consultar mismo intento</button><output id="status"></output><script>'+setup+'</script>'+assets.map(a=>'<script src="/js/core/'+a+'"></script>').join('')+'<script>'+functionSource('svCapturarContextoOperacion')+'\n'+boot+'</script></body></html>';
 const server=http.createServer(async(req,res)=>{try{
  const url=new URL(req.url,'http://fixture');
  if(req.method==='GET'&&url.pathname==='/'){res.setHeader('Content-Type','text/html');return res.end(html);}
  if(req.method==='GET'&&assets.some(a=>url.pathname==='/js/core/'+a)){res.setHeader('Content-Type','text/javascript');return res.end(fs.readFileSync(path.join(__dirname,'../../',url.pathname)));}
  if(req.method==='GET'&&/^\/comerciales\/ventas\/registro\/browser_[a-f0-9]{32}$/.test(url.pathname)){
   const response=await bridge.root.fetch('https://gateway.invalid'+url.pathname,{method:'GET',headers:{Authorization:req.headers.authorization}});
   res.setHeader('Content-Type','application/json');res.writeHead(response.status);return res.end(JSON.stringify(await response.json()));
  }
  if(!['/qa-read','/laboral/escritura','/laboral/operacion'].includes(url.pathname)){res.writeHead(404);return res.end();}
  const entry={path:url.pathname,method:req.method,base:req.headers['x-qa-base'],uid:req.headers['x-qa-uid']};requests.push(entry);
  if(entry.base!=='A'||entry.uid!=='u'){res.writeHead(403);return res.end(JSON.stringify({ok:false,code:'QA_FOREIGN_SCOPE'}));}
  if(url.pathname==='/qa-read'){const p=url.searchParams.get('path');if(!/^sisventas\/(ventas|inventario_operativo)\/[^/]+$/.test(p||'')){res.writeHead(403);return res.end();}res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(f.backend.get(p)));}
  if(req.method!=='POST'){res.writeHead(405);return res.end();}
  if(url.pathname==='/laboral/operacion'&&recoveryError){res.writeHead(503);return res.end(JSON.stringify({ok:false,mensaje:'Synthetic unavailable recovery'}));}
  let body='';for await(const chunk of req)body+=chunk;
  const response=await bridge.root.fetch('https://gateway.invalid'+url.pathname,{method:'POST',headers:{Authorization:req.headers.authorization},body});
  res.setHeader('Content-Type','application/json');res.writeHead(response.status);res.end(JSON.stringify(await response.json()));
 }catch(error){if(error.message==='Synthetic lost ACK after commit'){res.writeHead(200,{'Content-Type':'application/json'});res.end('{');return;}res.writeHead(500);res.end(JSON.stringify({ok:false,mensaje:error.message}));}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 return{f,requests,assets,url:'http://127.0.0.1:'+server.address().port,recoveryError:value=>{recoveryError=value;},close:()=>new Promise(r=>{server.closeAllConnections();server.close(r);})};
}
module.exports={start};
