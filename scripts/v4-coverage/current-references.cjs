'use strict';
// Informe estático. No ejecuta acciones ni cambia la clasificación operativa.
const fs=require('node:fs'),path=require('node:path');
const {locate}=require('../v4-operation-map.cjs');
const {review}=require('./review-operations.cjs');
const registry=require('../../js/core/v4/operation-registry');
const scopes=new Map([
 ['SVCommercialOwnership.prepare','js/core/commercial-ownership.js'],
 ['SVStockPurchaseCosts.load','js/core/stock-purchase-costs.v1.js'],
 ['detalle.comision/read','js/core/labor-writes.js'],
 ['gastos.reembolsar/pay','js/core/v4/financial-forms-host.js'],
 ['usuarios.guardar/guardarUsuarioConAccesoChat','js/modules/chat-access.js'],
 ['ordentrabajo.checklist/load','js/modules/ot-checklist-direct.js'],
 ['soporte.cerrar-visita/atomic','js/core/labor-writes.js']
]);
const consumers=new Map([
 ['clientes.guardar/SVClientAddressCoordinator.resolve',['js/core/v4/client-address-edit.js',/\bport\.resolve\(/]],
 ['clientes.eliminar/SVLegacyClientDeleteV4.prepare',['js/app.v4.0.0.js',/\bpreparar\s*=\s*port\.prepare\b/]],
 ['catalogo.solicitudes/fbUpdate',['js/modules/public-catalog-requests.js',/\broot\.fbUpdate\s*\(/]]
]);
function reference(row,name){
 if(!name)return null;
 const file=scopes.get(name)||scopes.get(row.id+'/'+name);
 const symbol=name.split('.').at(-1);
 if(!/^[a-zA-Z_$][\w$]*$/.test(symbol))throw Error('Símbolo inválido '+name);
 const use=consumers.get(row.id+'/'+name);
 if(use){
  const [source,match]=use;
  const lines=fs.readFileSync(path.resolve(__dirname,'../..',source),'utf8').split(/\r?\n/);
  const line=lines.findIndex(s=>match.test(s));
  if(line<0||!row.sources.includes(source))throw Error('Falta consumidor '+name);
  return {name,kind:'consumer',source,line:line+1};
 }
 const locations=locate(file?{...row,sources:[file]}:row,symbol);
 const links=[...locations.matchAll(/\]\(\.\.\/([^#]+)#L(\d+)\)/g)];
 if(links.length!==1)throw Error('Referencia ambigua '+row.id+' '+name);
 return {name,kind:'declaration',source:links[0][1],line:Number(links[0][2])};
}
function build(rows=review(),evidence=require('./transport-evidence.json')){
 const decisions=new Map(evidence.map(r=>[r.id,r]));
 if(decisions.size!==evidence.length)throw Error('Evidencia duplicada');
 const files=new Map();
 const pending=new Map(registry.list().filter(r=>r.status==='pending').map(r=>[r.id,r]));
 const entries=rows.map(r=>{
  const op=pending.get(r.id);
  if(!op)throw Error('Operación repetida o ajena '+r.id);
  pending.delete(r.id);
  const excluded=['facturas','creditofiscal'].includes(op.module);
  const item=decisions.get(r.id);
  const previous=item?.previous??op.transport;
  if(Boolean(item)!==(previous!==r.transport))throw Error('Falta conciliar '+r.id);
  let decision=null;
  if(item){
   decisions.delete(r.id);
   if(!item.reason?.trim()||!item.limits?.trim())throw Error('Evidencia incompleta '+r.id);
   if(excluded){
    if(item.transport!=='excluded'||item.needle!==null||item.source!==null||op.transport!==previous)
     throw Error('Acción excluida '+r.id);
    decision={result:'excluded',reason:item.reason,limits:item.limits};
   }else{
    if(op.transport!==item.transport)throw Error('Canal no conciliado '+r.id);
    const {source,needle,reason,limits}=item;
    if(!/^(?:js|cotizador)\/[\w./-]+\.js$/.test(source)||source.includes('..')||!needle?.trim())
     throw Error('Fuente no válida '+r.id);
    if(!files.has(source))files.set(source,fs.readFileSync(path.resolve(__dirname,'../..',source),'utf8').split(/\r?\n/));
    const lines=files.get(source),i=lines.findIndex(line=>line.includes(needle));
    if(i<0||lines.findIndex((line,j)=>j>i&&line.includes(needle))>=0)throw Error('Evidencia no única '+r.id);
    decision={result:op.transport===previous?'retained':'updated',source,line:i+1,reason,limits};
   }
  }
  const reader=excluded?null:reference(r,r.reader),writer=excluded?null:reference(r,r.writer);
  if(!excluded&&!reader&&!writer&&r.id!=='tareas.consultar')throw Error('Sin referencia '+r.id);
  return {id:r.id,module:op.module,caseId:r.caseId,team:r.team,priority:r.priority,
   previous,registered:op.transport,reviewed:r.transport,differs:op.transport!==r.transport,decision,
   reader,writer,blocker:r.blocker,scope:excluded?'excluded':!reader&&!writer?'policy':'static',status:op.status};
 });
 if(pending.size)throw Error('Faltan operaciones '+Array.from(pending.keys()).join(', '));
 if(decisions.size)throw Error('Evidencia fuera de alcance');
 return {basis:'39963ca1',baseline:'e8993949',total:entries.length,cases:new Set(entries.map(x=>x.caseId)).size,
  differences:entries.filter(x=>x.previous!==x.reviewed).length,
  currentDifferences:entries.filter(x=>x.differs).length,conditions:entries.filter(x=>x.blocker).length,
  entries};
}
module.exports={build,reference};
if(require.main===module)console.log(JSON.stringify(build(),null,2));
