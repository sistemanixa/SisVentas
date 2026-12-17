'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const rootDir=path.resolve(__dirname,'../..');
function audit(root=rootDir){
 const {index,source}=require(path.join(root,'test/helpers/active-app')).readActiveApp();
 const policy=require(path.join(root,'js/core/domain-read-policy'));
 return ['procesos','tareas'].map(domain=>{
  const pagePresent=new RegExp('id=["\x27]page-'+domain+'["\x27]').test(index);
  const processReader=domain==='procesos'&&source.includes("'sisventas/procesos/cotizador/' + jobId")&&source.includes('window.fbOnValue(progresoRef');
  return {domain,policy:policy.domains[domain],pagePresent,processReader,accepted:false,
   status:pagePresent?'REVIEW':processReader?'EMBEDDED_PRICE_UPDATER_PROGRESS':domain==='tareas'?'NO_IMPLEMENTED_READER_IDENTIFIED':'REVIEW'};
 });
}
function verify(root=rootDir,transform=(f,s)=>s){
 const files=new Map();
 function read(f){
  if(!files.has(f))files.set(f,transform(f,fs.readFileSync(path.join(root,f),'utf8').replaceAll('\r\n','\n')));
  return files.get(f);
 }
 const html=fs.readdirSync(root).filter(f=>f.endsWith('.html')).sort();
 assert(html.includes('index.html'));
 const app='js/'+require(path.join(root,'test/helpers/active-app')).readActiveApp().filename;
 const scan=new Set([...html,app,'sw.js','cotizador/index.js']);
 for(const f of html)for(const [,file] of read(f).matchAll(/<script\b[^>]*?\bsrc=["'](?:\.\/|\/)?(js\/[^"'?#]+\.js)/gi))scan.add(file);
 function walk(dir){
  for(const item of fs.readdirSync(path.join(root,dir),{withFileTypes:true})){
   if(item.isSymbolicLink()||['node_modules','.git','test','fixtures'].includes(item.name))continue;
   const f=dir+'/'+item.name;
   if(item.isDirectory())walk(f);
   else if(/\.[cm]?js$/.test(f))scan.add(f);
  }
 }
 for(const dir of ['js/core','js/modules','cotizador'])walk(dir);
 const registry=require(path.join(root,'js/core/v4/operation-registry')).list();
 assert.equal(registry.length,183);assert.equal(new Set(registry.map(r=>r.module)).size,45);
 const catalog=require(path.join(root,'js/core/permission-index')).modules;
 for(const row of audit(root)){
  assert(!row.pagePresent&&catalog.includes(row.domain)&&row.policy.modules.includes('ordentrabajo'));
  const op=registry.filter(r=>r.id===row.domain+'.consultar');
  assert.equal(op.length,1);assert.equal(op[0].writer,null);
 }
 for(const f of scan){
  const text=read(f);
  assert(!/(?:page|nav)-(?:procesos|tareas)\b|(?:showPage|svNavegarDirecto|svPuedeLeerDominio)\s*\(\s*["'`#]+(?:procesos|tareas)\b|(?:sisventas|api)\/+tareas\b|["'`]\/tareas\b/i.test(text),'Revisar entrada o ruta '+f);
  if(!/(?:permission-index|domain-read-policy|operation-registry|purchase-canonical-projections\.v1)\.js$/.test(f))
   assert(!/["'`](?:tareas|procesos)["'`]/i.test(text),'Revisar referencia dinámica '+f);
  const expected=f===app||f==='cotizador/index.js'?1:0;
  assert.equal((text.match(/sisventas\/procesos\b/g)||[]).length,expected,'Revisar consumidor de Procesos '+f);
 }
 function hit(f,s){
  const text=read(f),pos=text.indexOf(s);assert(pos>=0,'Falta '+s+' en '+f);
  return f+':'+text.slice(0,pos).split('\n').length;
 }
 const producer='cotizador/index.js',progress='sisventas/procesos/cotizador/';
 const page=hit('index.html','id="page-actualizadorprecios"'),guard=hit('js/modules/action-permissions.js',"'actualizador.consultar':");
 const entry=hit(app,'function _svCargaOperacion_ejecutarActualizadorMasivoBiosegur(');
 for(const marker of [progress,'window.fbOnValue(progresoRef','window.fbRemove(progresoRef','jobId:jobId'])assert.equal(read(app).split(marker).length,2,marker);
 assert.equal(read(producer).split(progress).length,2);
 const action=hit(app,"setAttribute('onclick', 'ejecutarActualizadorMasivoBiosegur()')");
 const process=[page,action,entry,guard,hit(app,'if (!autorizado()) { fallo(); return; }'),hit(app,'if (autorizado() && window.fbRemove)'),hit(app,progress),hit(app,'window.fbOnValue(progresoRef'),hit(app,'jobId:jobId'),hit(app,"+ '/cotizar-lote'"),hit(producer,"pathname === '/cotizar-lote' ? await cotizarLote(body)"),hit(producer,progress),hit(producer,'progreso.update(datos)'),hit(app,'cancelarProgreso();'),hit(app,'window.fbRemove(progresoRef')];
 const tasks=[hit('js/core/domain-read-policy.js','tareas:{modules:'),hit('index.html','id="ag-mios"'),hit(app,'function agCoincideFiltro('),hit(app,"subscribeDateRange('sisventas/agenda'")];
 const rows=[
  [125,'V4-46','procesos.consultar','Embebido en Actualizador de precios','actualizador.consultar','SDK por jobId, baja del listener y limpieza condicional','POST /cotizar-lote del trabajo existente, sin segunda solicitud',[...new Set(process)].join(' · ')],
  [170,'V4-47','tareas.consultar','Política sin pantalla ni lector propio','tareas u ordentrabajo según política y rol','Ninguna lectura propia. Solo mis tareas filtra Agenda en memoria','Sin ruta propia localizada',tasks.join(' · ')]
 ];
 const csv=read('docs/v4/coverage/result/183.csv').replace(/^\uFEFF/,'').trimEnd().split('\n');
 assert.equal(csv.length,184);
 for(const [n,,id] of rows)assert.equal(csv[n].split('","')[3],id);
 return {html,sources:scan.size,rows};
}
function table({rows}){
 return [['N','Caso','Operación','Clasificación','Control','Paso local o SDK','Servidor','Referencias'],...rows]
  .map(row=>row.map(x=>'"'+String(x).replaceAll('"','""')+'"').join(',')).join('\n')+'\n';
}
// Only replace descriptive columns. Preserve the shared registry status and provenance.
function updateRows(lines,report){
 assert.equal(lines.length,184);
 for(const [n,,id,usage,control,sdk,,refs] of report.rows){
  const fields=lines[n];
  assert.equal(fields.length,17);assert.equal(String(fields[0]),String(n));assert.equal(fields[3],id);
  const embedded=id==='procesos.consultar';
  fields[5]=usage;
  fields[6]=embedded?'Mostrar avance del lote autorizado':'Sin operación propia. El filtro de Agenda pertenece a Agenda';
  fields[7]=embedded?sdk:'—';
  fields[10]=embedded?'Trabajo /cotizar-lote existente, sin otro envío. Limpiar sólo con permiso vigente':'—';
  fields[11]=control+'. '+(embedded?'Mantener seguimiento puntual hasta tener señal equivalente y retiro de sesión.':'No contar tráfico. Revisar ante pantalla, ruta o lector nuevo.');
  fields[12]=embedded?'Actualizador de precios · ejecutarActualizadorMasivoBiosegur':'Sin entrada propia';
  fields[13]=refs;
 }
 return lines;
}
function overlay(source,report){
 const lines=source.replaceAll('\r\n','\n').trimEnd().split('\n');
 const rows=lines.slice();
 for(const [n] of report.rows)rows[n]=lines[n].slice(1,-1).split('","');
 updateRows(rows,report);
 for(const [n] of report.rows)lines[n]='"'+rows[n].join('","')+'"';
 return lines.join('\n')+'\n';
}
if(require.main===module){
 if(process.argv[2]==='--merge')process.stdout.write(overlay(fs.readFileSync(path.join(rootDir,'docs/v4/coverage/result/183.csv'),'utf8'),verify()));
 else if(process.argv[2]==='--csv')process.stdout.write(table(verify()));
 else if(process.argv[2]==='--verify')console.log(JSON.stringify(verify(),null,2));
 else console.log(JSON.stringify(audit(),null,2));
}
module.exports={audit,verify,table,overlay,updateRows};
