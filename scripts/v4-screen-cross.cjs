'use strict';
const registry=require('../js/core/v4/operation-registry');
function cross(evidence){
 if(evidence?.kind!=='v4-static-screen-evidence'||evidence.schema!==1)throw TypeError('Inventario QA inválido');
 const pages=new Set(),matched=new Set(),unmatched=[],dynamic=[];
 const rows=evidence.pages.map(page=>{
  const {id,permissionModule,inlineActions,literalEntryCount}=page;
  if(pages.has(id))throw Error('Página duplicada '+id);
  pages.add(id);
  const ops=permissionModule===id?registry.list(id):[];
  if(!ops.length)unmatched.push(id);
  else matched.add(id);
  if(!literalEntryCount)dynamic.push(id);
  const calls=new Set(evidence.handlers.filter(h=>h.page===id).map(h=>h.name));
  return {id,inlineActions,operations:ops.length,direct:ops.filter(o=>calls.has(o.reader)||calls.has(o.writer)).map(o=>o.id)};
 });
 const withoutPage=[...new Set(registry.list().map(op=>op.module))].filter(m=>!matched.has(m));
 return {rows,matched:matched.size,unmatched,dynamic,withoutPage,secondary:evidence.secondary.length,handlers:evidence.handlers.length};
}
if(require.main===module){
 const fs=require('node:fs'),data=JSON.parse(fs.readFileSync(process.argv[2],'utf8').replace(/^\uFEFF/,''));
 const html=fs.readFileSync(require('node:path').resolve(__dirname,'../index.html'),'utf8').replace(/\r\n/g,'\n');
 const hashes=[html,html.replace(/\n/g,'\r\n')].map(t=>require('node:crypto').createHash('sha256').update(t).digest('hex'));
 if(!hashes.includes(data.source.indexSHA256.toLowerCase()))throw Error('La evidencia pertenece a otro HTML');
 console.log(JSON.stringify(cross(data),null,2));
}
module.exports={cross};
