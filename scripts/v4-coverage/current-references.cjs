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
function build(rows=review()){
 const pending=new Map(registry.list().filter(r=>r.status==='pending').map(r=>[r.id,r]));
 const entries=rows.map(r=>{
  const op=pending.get(r.id);
  if(!op)throw Error('Operación repetida o ajena '+r.id);
  pending.delete(r.id);
  const excluded=['facturas','creditofiscal'].includes(op.module);
  const reader=excluded?null:reference(r,r.reader),writer=excluded?null:reference(r,r.writer);
  if(!excluded&&!reader&&!writer&&r.id!=='tareas.consultar')throw Error('Sin referencia '+r.id);
  return {id:r.id,module:op.module,caseId:r.caseId,team:r.team,priority:r.priority,
   registered:op.transport,reviewed:r.transport,differs:op.transport!==r.transport,
   reader,writer,blocker:r.blocker,scope:excluded?'excluded':!reader&&!writer?'policy':'static',status:op.status};
 });
 if(pending.size)throw Error('Faltan operaciones '+Array.from(pending.keys()).join(', '));
 return {basis:'39963ca1',total:entries.length,cases:new Set(entries.map(x=>x.caseId)).size,
  differences:entries.filter(x=>x.differs).length,conditions:entries.filter(x=>x.blocker).length,
  entries};
}
module.exports={build,reference};
if(require.main===module)console.log(JSON.stringify(build(),null,2));
