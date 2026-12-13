(function(root,factory){'use strict';if(typeof module==='object'&&module.exports)module.exports=factory(require('./ot-material-rows-model'),require('./commercial-money.v1'),require('./stock-model-digest').digest);else root.SVOTCloseDomainModel=Object.freeze({create:factory});})(typeof globalThis==='object'?globalThis:this,function factory(Rows,Money,digest){
'use strict';

const units=value=>{if(typeof value!=='number'||!Number.isFinite(value)||value<0)throw Object.assign(Error('Hay cantidades de custodia o stock inválidas.'),{statusCode:409,code:'SV_OT_MATERIAL_REVIEW'});return Money.quantitySum([value]);},sum=values=>Money.quantitySum(values);
function bounds(row,{unchanged=false}={}){
 const delivered=row.entregada==null?null:units(row.entregada),known=sum(['instalada','devueltaPendiente','devuelta','enTecnico','danada','faltante'].filter(name=>row[name]!=null).map(name=>units(row[name])));
 if(delivered!==null&&known>delivered||delivered===null&&known>0&&!unchanged)throw fail('La instalación y clasificación superan la entrega verificada.');
}

const State={bounds};

const copy=v=>structuredClone(v),fail=m=>Object.assign(Error(m),{statusCode:409});
function appendHistory(history,event,label){
 if(history==null)return[copy(event)];
 if(Array.isArray(history))return[...copy(history),copy(event)];
 if(typeof history!=='object'||![Object.prototype,null].includes(Object.getPrototypeOf(history))||Object.entries(history).some(([k,v])=>!k||/[.#$\[\]\/]/.test(k)||['__proto__','constructor','prototype'].includes(k)||!v||typeof v!=='object'||Array.isArray(v)))throw fail('El historial de '+label+' requiere revisión.');
 const result=copy(history),prefix='ot-lifecycle-'+digest(event);let key=prefix,n=0;
 while(Object.hasOwn(result,key))key=prefix+'-'+(++n);
 result[key]=copy(event);return result;
}
const normalized=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase().replace(/[ -]+/g,'_');
const closed=o=>['completada','completado','completo','finalizada','finalizado','cerrada','cerrado','terminada','terminado','con_observaciones'].includes(normalized(o?.estado));
const amount=v=>{const n=Number(v??0);if(!Number.isFinite(n)||n<0)throw fail('Hay cantidades inválidas en los materiales.');return n;};
const CHECK_COUNTS=Object.freeze({preparacion:5,instalacion:3,verificacion:6});
function checksComplete(checks){return Object.entries(CHECK_COUNTS).every(([phase,count])=>{const original=checks?.[phase],values=Array.isArray(original)?original:original&&typeof original==='object'?Array.from({length:count},(_,i)=>original[i]):[];return Array.from({length:count},(_,i)=>values[i]===true).every(Boolean);});}
function service(m,p={}){const txt=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();return m.esManoDeObra===true||p.esManoDeObra===true||['SERVICIO','MANO DE OBRA'].includes(txt(m.tipo||m.clase||p.tipo||p.clase))||/MANO DE OBRA|SERVICIO/.test(txt(m.categoria||p.categoria))||/INSTALACION|CONFIGURACION/.test(txt(p.categoria))||/^(?:\d+\s*-\s*)?(?:INSTALACION|CONFIGURACION|MANTENIMIENTO|VISITA TECNICA)\b/.test(txt(m.desc||m.descripcion||p.nombre||p.descripcion));}
function custody(ot,products={}){
 const rows=Rows.view(ot).filter(m=>Rows.quantity(m)>0&&!service(m,products[m.productoKey||m.cod||m.codigo]));let pending=false;
 for(const m of rows){if(m._recuperado||m.stockPendiente)throw fail('Hay materiales pendientes de confirmar o registrar.');const delivered=amount(m.entregada),classified=Money.quantitySum(['instalada','devueltaPendiente','devuelta','enTecnico','danada','faltante'].map(k=>amount(m[k])));
  if(m.custodiaActiva!==true||delivered<Rows.quantity(m)||classified>delivered)throw fail('Revisá la entrega y la rendición de materiales.');
  if(classified<delivered||['devueltaPendiente','enTecnico','danada','faltante'].some(k=>amount(m[k])>0))pending=true;
 }
 if(rows.length&&(!ot.custodiaIniciada||!ot.custodiaRendida))throw fail('Falta registrar la entrega o rendición de materiales.');
 return {pending,physical:rows.length};
}
const materialFields=new Set(['entregada','entregadoEn','entregadoPor','entregadoA','instalada','cantidadInstalada','devueltaPendiente','devuelta','enTecnico','danada','faltante','custodiaActiva','custodiaClasificada','estadoCustodia','recibidoEn','recibidoPor','stockRegistro','stockRevision','stockPendiente','stockBaseInstalada']);
function materialChanges(beforeOT,after,kind){
 const changes=State.transitions(beforeOT,after),before=changes.map(c=>c.row),targets=changes.map(c=>c.target);
 for(let i=0;i<before.length;i++){const a=before[i],b=targets[i];for(const k of new Set([...Object.keys(a),...Object.keys(b)]))if(!materialFields.has(k)&&!(k==='productoKey'&&changes[i].productCompletion)&&JSON.stringify(a[k])!==JSON.stringify(b[k]))throw fail('La rendición no puede cambiar los productos de la OT.');
  if(changes[i].unchanged)continue;
  for(const k of ['entregada','custodiaActiva','entregadoEn','entregadoPor','entregadoA'])if(!changes[i].recovery&&JSON.stringify(a[k])!==JSON.stringify(b[k]))throw fail('La rendición no puede cambiar la entrega.');
  if(changes[i].historical&&(changes[i].recovery&&(kind==='return'||amount(b.entregada)!==Rows.quantity(a)||b.custodiaActiva!==true||b.instalada!==Rows.quantity(a))||changes[i].needsStockReceipt&&b.custodiaActiva!==true))throw fail('El material histórico necesita entrega y consumo verificados.');
  if(kind!=='return'&&amount(a.devuelta)!==amount(b.devuelta))throw fail('Las devoluciones requieren recepción administrativa.');
  if(kind==='return')for(const k of materialFields)if(!['devueltaPendiente','devuelta','recibidoEn','recibidoPor','estadoCustodia'].includes(k)&&JSON.stringify(a[k])!==JSON.stringify(b[k]))throw fail('La recepción sólo puede registrar devoluciones.');
  if(kind==='return'&&(amount(b.devuelta)!==Money.quantitySum([amount(a.devuelta),amount(a.devueltaPendiente)])||amount(b.devueltaPendiente)!==0))throw fail('La recepción no coincide con las unidades pendientes.');
 }
 return changes;
}
function validLink(ot,sale,otKey,primary,others){
 if(sale.otId===otKey)return true;
 const norm=v=>String(v||'').replace(/^#/,'').trim().toUpperCase();
 const row=others[otKey],main=others[sale.otId];
 // Older automatic OTs can have a verified forward link without a primary
 // pointer on the sale. Do not invent/reassign that pointer or accept aliases
 // to another OT: the original and its exact indexed revision must agree.
 if(sale.otId==null&&!['otFbKey','otKey','ordenTrabajoId','ordenTrabajoFbKey','ot','otNumero'].some(k=>sale[k]!=null)&&Object.hasOwn(others,otKey)&&row&&typeof ot.id==='string'&&ot.id.length>0&&row.id===ot.id&&Number.isSafeInteger(row._svListRevision)&&row._svListRevision>0&&row._svListRevision===ot._svListRevision&&row.ventaFbKey===ot.ventaFbKey&&row.ventaId===sale.id&&ot.ventaId===sale.id)return true;
 return !!(primary&&row&&main&&primary.ventaFbKey===ot.ventaFbKey&&norm(primary.ventaId)===norm(sale.id)&&row.ventaFbKey===ot.ventaFbKey&&norm(row.ventaId)===norm(sale.id)&&main.ventaFbKey===ot.ventaFbKey&&norm(main.ventaId)===norm(sale.id)&&main._svListRevision===(primary._svListRevision||0));
}
function plan({before,changes,kind='close',sale,primary=null,others={},products={},actor,at,action,allowPending=false}){
 if(kind!=='close'||allowPending)throw fail('Este puerto admite sólo cierre sin excepciones.');
 if(!before||!['close','custody','return'].includes(kind)||!changes||typeof changes!=='object'||Array.isArray(changes))throw fail('Solicitud de OT inválida.');
 const closeFields=['conformidadCliente','nombreConformidad','observacionesCierre'],custodyFields=['materiales','custodiaIniciada','custodiaRendida','custodiaRendidaEn','custodiaRendidaPor'];
 if(Object.keys(changes).some(k=>!(kind==='close'?closeFields:custodyFields).includes(k)))throw fail('El guardado contiene campos no autorizados.');
 if(kind==='close'&&closed(before))throw fail('La OT ya está cerrada.');
 for(const field of closeFields)if(Object.hasOwn(changes,field)&&typeof changes[field]!=='string')throw fail('Revisá los datos del acta.');
 for(const field of ['custodiaIniciada','custodiaRendida'])if(Object.hasOwn(changes,field)&&typeof changes[field]!=='boolean')throw fail('Revisá la rendición de materiales.');
 const cleanChanges=copy(changes);delete cleanChanges.custodiaRendidaEn;delete cleanChanges.custodiaRendidaPor;
 const next={...copy(before),...cleanChanges};
 if(!changes.materiales)for(const row of Rows.view(next))State.bounds(row,{unchanged:true});
 if(changes.materiales)materialChanges(before,changes.materiales,kind);
 if(kind==='close'){
  if(!checksComplete(next.checks))throw fail('Falta completar el checklist.');
  if(!['conforme','con_observaciones','no_conforme'].includes(normalized(next.conformidadCliente)))throw fail('Seleccioná la conformidad del cliente.');
  if(String(next.nombreConformidad||'').length>160||String(next.observacionesCierre||'').length>4000)throw fail('El texto del acta supera el espacio disponible.');
  const localDate=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Argentina/Buenos_Aires',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(at));
  next.progreso=100;next.fechaCierre=before.fechaCierre||localDate;next.fechaCompletada=before.fechaCompletada||localDate;
 }
 if(kind!=='close'&&changes.custodiaRendida===true){next.custodiaRendidaEn=Date.parse(at);next.custodiaRendidaPor=actor.name;}
 let observation=null;if(closed(before)||kind==='close'){try{observation=custody(next,products);}catch(error){if(!allowPending)throw error;observation={pending:true};}}
 if(observation){const badConformity=normalized(next.conformidadCliente)!=='conforme';next.cierreConObservaciones=observation.pending||badConformity;next.estado=next.cierreConObservaciones?'con_observaciones':'completada';}
 next.audit=appendHistory(before.audit,{fecha:at,usuario:actor.name,actorUid:actor.uid,accion:action||({close:'OT finalizada con estado de venta sincronizado',custody:'Rendición guardada con estado de venta sincronizado',return:'Devolución recibida con estado de venta sincronizado'}[kind]),tipo:'ot_lifecycle',kind},'la OT');
 let saleStatus=null,saleChanges={};
 if(sale){const saleKey=before.ventaFbKey,id=String(sale.id||sale.numero||'').replace(/^#/,'').trim().toUpperCase(),otId=String(before.ventaId||before.venta||'').replace(/^#/,'').trim().toUpperCase();
  if(!saleKey||!id||id!==otId||!validLink(before,sale,actor.otKey,primary,others)||sale.anulada||['anulada','anulado','cancelada','cancelado'].includes(normalized(sale.estado)))throw fail('El vínculo de la OT con la venta requiere revisión.');
  const linked=Object.entries(others).filter(([k,o])=>k!==actor.otKey&&(o.ventaFbKey===saleKey||String(o.ventaId||'').replace(/^#/,'').trim().toUpperCase()===id));
  const unresolved=linked.some(([,o])=>!closed(o)||normalized(o.estado)==='con_observaciones');
  const state=closed(next)&&!next.cierreConObservaciones&&!unresolved?'instalado':'en_instalacion';saleStatus={saleKey,estadoInst:state};
  if(sale.estadoInst!==state)saleChanges={estadoInst:state,audit:appendHistory(sale.audit,{fecha:at,usuario:actor.name,actorUid:actor.uid,accion:'Estado de instalación actualizado por el circuito de OT',otId:before.id,antes:sale.estadoInst??null,despues:state},'la venta')};
 }
 return {ot:next,saleStatus,saleChanges};
}
return Object.freeze({closed,custody,plan,service,CHECK_COUNTS,checksComplete,create:factory});

});
