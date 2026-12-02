'use strict';
// Explicit isolated preview: no production configuration or credentials.
const http=require('node:http'),net=require('node:net'),fs=require('node:fs'),cp=require('node:child_process');
const {start}=require('../test/fixtures/commercial-full-app.cjs'),{apply}=require('../test/helpers/labor-ui-flow.cjs'),{build}=require('./lib/ot-checklist-direct-rules.cjs');
async function main(){
 const ns='demo-ot-checklist-local',listener=net.createServer();await new Promise(r=>listener.listen(0,'127.0.0.1',r));const port=listener.address().port;await new Promise(r=>listener.close(r));
 const log=fs.openSync('C:/SisVentas/tmp/ot-checklist-preview-java.private.log','w');
 const java=cp.spawn('C:/SisVentas/tmp/sales-indexed31719/java/jdk-21.0.13+9-jre/bin/java.exe',['-jar','C:/Users/gon_s/.cache/firebase/emulators/firebase-database-emulator-v4.11.2.jar','--host','127.0.0.1','--port',String(port),'--single_project_mode','Error'],{windowsHide:true,stdio:['ignore',log,log]});
 const base='http://127.0.0.1:'+port;
 async function owner(path='',value){const response=await fetch(base+'/'+path+'.json?ns='+ns,{method:value===undefined?'GET':'PUT',headers:{Authorization:'Bearer owner','Content-Type':'application/json'},...(value===undefined?{}:{body:JSON.stringify(value)}),signal:AbortSignal.timeout(5000)});if(!response.ok)throw Error('Local emulator rejected '+response.status);return response.json();}
 let ready=false;for(let i=0;i<100&&!ready;i++){try{await owner();ready=true;}catch{await new Promise(r=>setTimeout(r,100));}}if(!ready)throw Error('Local emulator unavailable');
 await owner('.settings/rules',build({rules:{'.read':false,'.write':false}}));
 const row={id:'OT-PRUEBA',cliente:'Cliente de prueba',estado:'pendiente',fecha:new Intl.DateTimeFormat('en-CA',{timeZone:'America/Argentina/Buenos_Aires',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()),materiales:[],checks:{preparacion:Array(5).fill(false),instalacion:Array(3).fill(false),verificacion:Array(6).fill(false)},progreso:0,audit:[{accion:'OT de prueba creada'}]};
 await owner('',{sisventas:{ordenes_trabajo:{'ot-prueba':row}},sv_chat_roles:{u:{activo:true,rol:'admin'}},sv_permisos:{admin:{indiceVersion:2,indiceRevision:1,indiceModulos:{ordentrabajo:true},acciones:{ot:{editar:true}}}}});
 const local=await start({count:1});apply(local.backend.state,{'sisventas/ordenes_trabajo/ot-prueba':row});
 const init=`import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import {getDatabase,connectDatabaseEmulator,ref,get,update,onValue,serverTimestamp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';
async function boot(){try{
 const demo=initializeApp({apiKey:'demo-only',projectId:'${ns}',databaseURL:'https://${ns}.firebaseio.com'},'isolated-checklist');const db=getDatabase(demo);connectDatabaseEmulator(db,'127.0.0.1',${port},{mockUserToken:{sub:'u',user_id:'u'}});
 window.SVOTChecklist=SVOTChecklistFactory(window,SVOTChecklistModel);SVOTChecklist.install({ref:(_,path)=>{if(path!=='sv_ot_checklists/ot-prueba')throw Error('Sólo OT de prueba');return ref(db,path);},get,update,onValue,serverTimestamp});
 __moduleAuditSourceControl.release('productos');__moduleAuditSourceControl.release('empleados');document.body.classList.add('dark-mode');
 showPage('ordentrabajo');svCargarDatosDePaginaActual('ordentrabajo');const result=await SVDataReadiness.waitForPage('ordentrabajo');if(!result.ready)throw Error('No se pudo abrir la prueba');await verOT('ot-prueba');otWizardIr('checklist');
 const style=document.createElement('style');style.textContent='#sidebar,.sidebar,#topbar,.topbar,.ot-wizard-nav,.ot-wizard-actions{display:none!important}';document.head.append(style);
 // Checklist is the only interactive operation in this isolated preview.
 document.addEventListener('click',event=>{const target=event.target.closest('button,a,input,select,textarea');if(!target)return;if(target.closest('#checklist-preparacion,#checklist-instalacion,#checklist-verificacion')||/^checklist-(preparacion|instalacion|verificacion)-todos$/.test(target.id))return;event.preventDefault();event.stopImmediatePropagation();},true);
 window.__checklistPreviewReady=true;
 }catch(error){const p=document.createElement('p');p.textContent='No se pudo abrir la prueba local. Volvé a SisVentas con el enlace superior.';document.body.prepend(p);console.error(error);}}
if(document.readyState==='complete')boot();else document.addEventListener('DOMContentLoaded',()=>setTimeout(boot,400),{once:true});`;
 const proxy=http.createServer(async(req,res)=>{try{if(req.url==='/__checklist-preview-init.js'){res.writeHead(200,{'Content-Type':'text/javascript','Cache-Control':'no-store'});return res.end(init);}if(req.method!=='GET'){res.writeHead(405).end();return;}const upstream=await fetch(local.url+req.url);const headers=Object.fromEntries(upstream.headers);delete headers['content-length'];delete headers['content-encoding'];headers['content-security-policy']="default-src 'self'; script-src 'self' 'unsafe-inline' https://www.gstatic.com; style-src 'self' 'unsafe-inline'; connect-src 'self' http://127.0.0.1:* ws://127.0.0.1:*; img-src 'self' data: blob:; font-src 'self' data:; object-src 'none'";let bytes=Buffer.from(await upstream.arrayBuffer());if(new URL(req.url,'http://preview').pathname==='/')bytes=Buffer.from(bytes.toString().replace('</body>','<script type="module" src="/__checklist-preview-init.js"></script></body>'));res.writeHead(upstream.status,headers);res.end(bytes);}catch{res.writeHead(503).end();}});
 await new Promise(r=>proxy.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+proxy.address().port;
 const wrapper='<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SisVentas · Prueba local</title><style>html,body{margin:0;height:100%;background:#0c1423;color:#e7edf7;font:14px system-ui}body{display:flex;flex-direction:column}header{padding:12px 16px;background:#19253b;display:flex;gap:12px;align-items:center;flex-wrap:wrap}a{color:#a9cbff}iframe{flex:1;width:100%;border:0;min-height:0}small{display:block;color:#c1cee1}</style><header><div><b>PRUEBA LOCAL · Checklist corregido · v3.22.16</b><small>OT ficticia. Los checks se guardan en Firebase local; no modifica tus órdenes reales.</small></div><a href="/?local=ot-delivery-c0dc7029#/dashboard">Volver a mi SisVentas habitual</a></header><iframe title="Checklist de OT de prueba" src="'+url+'/"></iframe></html>';
 fs.writeFileSync('C:/SisVentas/tmp/circuit15-public-local-08ab773c/checklist-local.html',wrapper);
 fs.writeFileSync('C:/SisVentas/tmp/ot-checklist-preview.private.json',JSON.stringify({pid:process.pid,javaPid:java.pid,port,namespace:ns,url,wrapper:'http://127.0.0.1:8766/checklist-local.html'}));
 console.log('Isolated checklist preview ready '+url);
 function close(){java.kill();proxy.close();local.server.close();process.exit();}process.on('SIGINT',close);process.on('SIGTERM',close);
}
main().catch(error=>{console.error(error.message);process.exit(1);});
