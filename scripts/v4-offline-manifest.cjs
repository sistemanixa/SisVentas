'use strict';
// Local only. Rebuild after composing the reviewed V4 client and before staging it.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8').replace(/\r\n/g,'\n');
const sha=data=>crypto.createHash('sha256').update(data).digest('hex');
const literal=/const SHELL = \[[\s\S]*?\];/;
const marker=/const BUILD_CACHE = CACHE \+ '-[0-9a-f]{64}';/;
const isText=file=>/\.(?:html|m?js|css|webmanifest|svg|map)$/i.test(file)||/(?:^|\/)LICENSE(?:-library)?$/.test(file);
const extra=[
 './','./index.html','./push-sw.js','./js/core/version.js','./manifest.webmanifest',
 './nixa-icon-192.png','./nixa-icon-512.png','./js/vendor/zxing/zxing-browser-0.1.5.min.js',
 './js/modules/document-pdf-preview.v1.mjs'
];
const fileOf=url=>url.split('?')[0].replace(/^\.\//,'')||'index.html';
function page(html){
 const tags=html.replace(/<!--[\s\S]*?-->/g,'').match(/<(?:script|link)\b[^>]*>/gi)||[];
 const urls=[];
 for(const tag of tags){
  const value=tag.match(/\s(?:src|href)\s*=\s*["']([^"']+)["']/i)?.[1];
  if(!value||/^(?:https?:|\/\/|data:)/i.test(value)||!/[.](?:m?js|css)(?:\?|$)/i.test(value))continue;
  const url='./'+value.replace(/^(?:\.\/|\/)/,'');
  if(urls.some(prior=>fileOf(prior)===fileOf(url)))throw Error('Activo duplicado en la página: '+url);
  urls.push(url);
 }
 return urls;
}
function build(files,source=read){
 const worker=source('sw.js'),index=source('index.html');
 const version=index.match(/src=["']\.\/js\/app\.(v4\.\d+\.\d+)\.js["']/)?.[1];
 if(!version||!worker.includes("const CACHE = 'sisventas-"+version+"'")||!marker.test(worker)||!literal.test(worker))throw Error('Se requiere V4 con versión, shell y huella de caché válidos');
 const unique=new Set(files);
 if(unique.size!==files.length)throw Error('Archivo duplicado en Hosting');
 const check=url=>{
  if(!/^\.\/[a-z0-9_./-]*(?:\?[a-z0-9_.=&-]+)?$/i.test(url)||url.includes('..')||!unique.has(fileOf(url)))throw Error('Activo no publicado o inválido: '+url);
 };
 const finance=source('js/modules/private-finance-portal.js').match(/frame\.src=['"](\.\/personal-finance\.html[^'"]*)['"]/)?.[1];
 if(!finance)throw Error('No se encontró la entrada de finanzas');
 const main=page(index),privatePage=page(source('personal-finance.html'));
 const lazy=Array.from(source('js/core/session-assets.js').matchAll(/\bsrc\s*:\s*['"](\.\/[^'"]+)['"]/g),m=>m[1]);
 if(!lazy.length)throw Error('Faltan los activos diferidos de sesión');
 const required=new Set([...main,...privatePage,finance,...extra]);
 const paths=new Map();
 for(const url of [...required,...lazy]){
  check(url);
  const file=fileOf(url);
  if(url!=='./'&&paths.has(file))throw Error('Dos referencias para '+file);
  if(url!=='./')paths.set(file,url);
 }
 const previous=Array.from(worker.match(literal)[0].matchAll(/['"]([^'"]+)['"]/g),m=>m[1]);
 // Never prune a newly introduced dynamic resource merely because it is absent from HTML.
 for(const url of previous){
  if(required.has(url)||(paths.has(fileOf(url))&&!lazy.includes(paths.get(fileOf(url))))||fileOf(url)==='js/core/purchase-split-model.js')continue;
  throw Error('Revisar recurso previo antes de retirarlo: '+url);
 }
 const shell=[...new Set([...previous.filter(url=>required.has(url)),...required])];
 const body='const SHELL = [\n'+shell.map(url=>"  '"+url+"',").join('\n')+'\n];';
 const draft=worker.replace(literal,body).replace(marker,"const BUILD_CACHE = CACHE + '-"+'0'.repeat(64)+"';");
 const inventory=Array.from(unique).sort().map(file=>{
  const retained=/^js\/(?:app|core\/version)\.v\d+\.\d+\.\d+\.js$/.test(file)&&!paths.has(file);
  if(retained)return {file,kind:'retained'};
  const data=file==='sw.js'?draft:isText(file)?source(file):fs.readFileSync(path.join(root,file));
  const url=paths.get(file);
  const kind=file==='sw.js'?'worker-template':!url?'other':required.has(url)?'shell':'session';
  return {file,kind,url,bytes:Buffer.byteLength(data),sha256:sha(data)};
 });
 const fingerprint=sha(JSON.stringify(inventory.filter(row=>row.kind!=='retained')));
 const next=draft.replace(marker,"const BUILD_CACHE = CACHE + '-"+fingerprint+"';");
 const summary={version,fingerprint,changed:next!==worker,shell:shell.length,session:lazy.length,served:inventory.length,added:shell.filter(u=>!previous.includes(u)),removed:previous.filter(u=>!required.has(u))};
 return {next,summary,inventory};
}
if(require.main===module){
 const args=process.argv.slice(2);
 if(args.some(a=>!['--write','--inventory'].includes(a)))throw Error('Uso: node scripts/v4-offline-manifest.cjs [--write] [--inventory]');
 const result=build(require('./deploy-secure-hosting.cjs').files());
 if(result.summary.changed){
  if(args.includes('--write'))fs.writeFileSync(path.join(root,'sw.js'),result.next);
  else process.exitCode=1;
 }
 console.log(JSON.stringify(args.includes('--inventory')?{...result.summary,files:result.inventory}:result.summary,null,2));
}
module.exports={build,page};
