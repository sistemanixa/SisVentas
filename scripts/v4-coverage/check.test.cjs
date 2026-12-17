'use strict'
const fs=require('node:fs'),p=require('node:path'),a=require('node:assert/strict'),test=require('node:test')
const {spawnSync}=require('node:child_process')
const src=p.resolve(process.env.V4_SOURCE||'.')
const scenarios={
 'ruta sin inventariar':['cotizador/index.js',s=>s+"\nif(pathname==='/synthetic/new'){}",'ruta nueva'],
 'Tareas adquiere fuente propia':['js/app.v4.0.0.js',s=>s+"\n'sisventas/tareas'",'revisar Tareas'],
 'falta historial Oficina':['js/modules/office-stock-adapter.js',s=>s.replaceAll("request('historial'","request('other'"),'office-stock-adapter.js'],
 'carga retirada':['index.html',s=>s.replaceAll('js/core/v4/agenda-bootstrap.js','removed.js'),'falta carga'],
 'ruta duplicada':['docs/V4_SERVER_ACTIONS.json',s=>{const x=JSON.parse(s);x.routes.push(x.routes[0]);return JSON.stringify(x)},'acción repetida'],
 'cambio de fuente sin cambio de ID':['js/app.v4.0.0.js',s=>s+'\n','Cambió la cobertura'],
 'baja de operación histórica':['docs/V4_OPERACIONES_SERVIDOR.md',s=>s.replace(/^\| 1 \|.*$/m,''),'182 !== 183']
}
if(process.argv[2]==='child'){
 const which=scenarios[process.argv[3]],read=fs.readFileSync
 fs.readFileSync=function(file,...args){
  const s=read.call(this,file,...args)
  return which&&typeof file==='string'&&p.resolve(file)===p.resolve(src,which[0])?which[1](s):s
 }
 process.argv.splice(2,2,src)
 require('./verify.cjs')
}else{
 for(const name of ['control',...Object.keys(scenarios)])test(name,t=>{
  const dir=fs.mkdtempSync(p.join(require('node:os').tmpdir(),'matrix-v4-'))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  const r=spawnSync(process.execPath,[__filename,'child',name,dir],{encoding:'utf8'})
  if(name==='control'){
   a.equal(r.status,0,r.stderr)
   const evidence=JSON.parse(fs.readFileSync(p.join(dir,'evidence.json'),'utf8'))
   a.deepEqual(evidence.result,require('./expected.json'))
   for(const [table,count]of Object.entries(evidence.result.rows)){
    const lines=fs.readFileSync(p.join(dir,table+'.csv'),'utf8').trim().split('\n')
    a.equal(lines.length,count+1,table)
   }
  }else{
   a.equal(r.status,1,r.stderr);a.ok(r.stderr.includes(scenarios[name][2]),r.stderr.slice(0,500))
  }
 })
}
