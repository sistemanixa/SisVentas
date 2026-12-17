'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),zlib=require('node:zlib'),{gcloud}=require('./lib/gcloud-cli.cjs');
const project='nixa-sisventas',site='nixa-sisventas-seguro',root=path.resolve(__dirname,'..');
function checkedSource(){
 const {execFileSync}=require('node:child_process'),git=args=>execFileSync('git',args,{cwd:root,encoding:'utf8',windowsHide:true}).trim();
 const at=process.argv.indexOf('--expected-commit'),expected=at>=0?process.argv[at+1]:'';
 if(!/^[a-f0-9]{40}$/.test(expected||'')||git(['rev-parse','HEAD'])!==expected)throw Error('Indicar --expected-commit con el SHA completo revisado');
 if(git(['status','--porcelain','--untracked-files=normal']))throw Error('Publicar solo desde el paquete limpio, sin cambios ajenos');
 const index=fs.readFileSync(path.join(root,'index.html'),'utf8'),version=index.match(/VERSION:\s*'(v[0-9.]+)-firebase'/)?.[1];
 if(!version||!index.includes('js/app.'+version+'.js')||!fs.readFileSync(path.join(root,'sw.js'),'utf8').includes("'sisventas-"+version+"'"))throw Error('Versión de cliente incoherente');
 return {commit:expected,version};
}
let token='';
function accessToken(){return gcloud(['auth','print-access-token']);}
async function api(url,method='GET',data){const r=await fetch(url,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json','X-Goog-User-Project':project},...(data?{body:JSON.stringify(data)}:{}),signal:AbortSignal.timeout(90000)});const text=await r.text();if(!r.ok)throw Error('Hosting HTTP '+r.status+': '+text.slice(0,300));return text?JSON.parse(text):{};}
function retainedApplications(){
 const active=fs.readFileSync(path.join(root,'index.html'),'utf8').match(/src="\.\/js\/(app\.v[0-9.]+\.js)"/)?.[1];
 if(!active)throw Error('No se encontró la aplicación activa del índice');
 const number=name=>name.match(/app\.v(\d+)\.(\d+)\.(\d+)\.js/).slice(1).map(Number);
 const compare=(a,b)=>{const x=number(a),y=number(b);for(let i=0;i<3;i++)if(x[i]!==y[i])return x[i]-y[i];return 0;};
 const names=fs.readdirSync(path.join(root,'js')).filter(n=>/^app\.v\d+\.\d+\.\d+\.js$/.test(n)&&compare(n,active)<=0).sort((a,b)=>compare(b,a)).slice(0,3);
 // Keep each deployable application and its immutable marker together.
 const files=new Set();
 for(const name of names){
  const marker='js/core/'+name.replace(/^app\./,'version.');
  if(!fs.existsSync(path.join(root,marker)))throw Error('Falta el marcador de '+name);
  files.add('js/'+name);
  files.add(marker);
 }
 return files;
}
// Fuentes conservadas para pruebas. Sin consumidores en el paquete web V4.
const excludedV4=new Set([
 'js/core/client-history-reader.v1.js',
 'js/core/dashboard-account-read.v1.js',
 'js/core/ot-office-count-model.v1.js',
 'js/core/purchase-exterior-cancel-ui.v1.js',
 'js/core/purchase-order-actions-adapter.v1.js'
]);
function files(){const out=[],retained=retainedApplications();
const v4=[...retained].some(name=>name.startsWith('js/app.v4.'));for(const dir of ['js','css']){for(const item of fs.readdirSync(path.join(root,dir),{recursive:true,withFileTypes:true})){if(item.isFile()&&/\.(js|css|svg|png|jpg|jpeg|webp|woff2?|ttf|map|mjs)$/i.test(item.name)){const name=path.relative(root,path.join(item.parentPath,item.name)).replaceAll('\\','/');if(name==='js/app.js'||(v4&&excludedV4.has(name)))continue;if(/^js\/(?:app|core\/version)\.v\d+\.\d+\.\d+\.js$/.test(name)&&!retained.has(name))continue;out.push(name);}}}const scenes=path.join(root,'assets/proposal-scenes');if(fs.existsSync(scenes))for(const name of fs.readdirSync(scenes)){if(/^(?:cerradura-camara|cerradura-teclado|portero-pantalla|portero-teclado|videovigilancia|portero-columna)(?:-thumb)?\.jpg$|^cover-fade\.png$/.test(name)&&fs.statSync(path.join(scenes,name)).isFile())out.push('assets/proposal-scenes/'+name);}for(const name of ['index.html','personal-finance.html','catalogo.html','js/vendor/pdfjs/LICENSE','js/vendor/zxing/LICENSE','js/vendor/zxing/LICENSE-library','sw.js','push-sw.js','manifest.webmanifest','logo_blanco.jpg','nixa-icon-192.png','nixa-icon-512.png'])if(fs.existsSync(path.join(root,name)))out.push(name);return out;}
// RTDB usa JSONP /.lp como respaldo tras fallar WebSocket. Autorizar sólo ese
// endpoint, incluidos sus shards dinámicos, sin abrir scripts arbitrarios.
const csp="default-src 'self'; script-src 'self' 'unsafe-inline' https://www.gstatic.com https://www.googleapis.com https://cdn.jsdelivr.net https://cdnjs.cloudflare.com https://unpkg.com https://apis.google.com https://*.firebaseio.com/.lp; style-src 'self' 'unsafe-inline' https:; img-src 'self' https: data: blob:; font-src 'self' https: data:; connect-src 'self' https: wss:; frame-src 'self' https: blob: data:; media-src 'self' https: blob: data:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self' https://accounts.google.com; frame-ancestors 'self'";
const config={headers:[{glob:'**',headers:{'Content-Security-Policy':csp,'X-Frame-Options':'SAMEORIGIN','X-Content-Type-Options':'nosniff','Strict-Transport-Security':'max-age=31536000','Referrer-Policy':'strict-origin-when-cross-origin','Cache-Control':'no-cache','Cross-Origin-Opener-Policy':'same-origin-allow-popups'}}],rewrites:[{glob:'/catalogo',path:'/catalogo.html'},{glob:'/catalogo/**',path:'/catalogo.html'}]};
async function main(){if(!process.argv.includes('--apply')){console.log(JSON.stringify({mode:'plan',project,site,files:files().length,config,note:'Sin autenticación ni cambios remotos. --apply requiere autorización de despliegue separada.'},null,2));return;}const source=checkedSource(),arg=name=>{const at=process.argv.indexOf(name);return at>=0?process.argv[at+1]:'';};const names=files(),rawBuffers=require('./lib/hosting-raw-contract.cjs').loadVerifiedRawArtifact({root:arg('--raw-root')||root,names,manifestPath:arg('--raw-manifest'),expectedManifestSha256:arg('--expected-raw-manifest-sha256'),sourceCommit:arg('--expected-raw-source-commit'),config});token=accessToken();if(!token)throw Error('No hay sesión gcloud válida');const base='https://firebasehosting.googleapis.com/v1beta1';const sites=await api(base+'/projects/'+project+'/sites');if(!(sites.sites||[]).some(s=>s.name.endsWith('/'+site)))await api(base+'/projects/'+project+'/sites?siteId='+site,'POST',{type:'USER_SITE'});const version=await api(base+'/sites/'+site+'/versions','POST',{config});const map={},buffers=new Map();for(const name of names){const compressed=zlib.gzipSync(rawBuffers.get(name));const hash=crypto.createHash('sha256').update(compressed).digest('hex');map['/'+name]=hash;buffers.set(hash,compressed);}let uploaded=0;const entries=Object.entries(map);for(let start=0;start<entries.length;start+=900){const batch=await api(base+'/'+version.name+':populateFiles','POST',{files:Object.fromEntries(entries.slice(start,start+900))});const hashes=batch.uploadRequiredHashes||[];for(let i=0;i<hashes.length;i+=8){await Promise.all(hashes.slice(i,i+8).map(async hash=>{const r=await fetch(batch.uploadUrl+'/'+hash,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/octet-stream'},body:buffers.get(hash),signal:AbortSignal.timeout(90000)});if(!r.ok)throw Error('Carga Hosting HTTP '+r.status);uploaded++;}));}}
await api(base+'/'+version.name+'?update_mask=status','PATCH',{status:'FINALIZED'});await api(base+'/sites/'+site+'/releases?versionName='+version.name,'POST',{});fs.mkdirSync(path.join(root,'tmp'),{recursive:true});fs.writeFileSync(path.join(root,'tmp/secure-hosting-release.json'),JSON.stringify({site,version:version.name,files:names.length,url:'https://'+site+'.web.app',config},null,2));console.log('Hosting preparado: https://'+site+'.web.app · '+names.length+' archivos públicos · '+uploaded+' cargas. DNS sin modificar.');}
if(require.main===module){if(process.argv.includes('--apply')){try{checkedSource();}catch(e){console.error(e.message);process.exitCode=1;return;}}main().catch(e=>{console.error(e.message);process.exitCode=1;});}
module.exports={files,config};
