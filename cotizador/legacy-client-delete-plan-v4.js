'use strict';
// Experimental server-side planner. No storage or authorization provider.
// The trusted host supplies original maps at one cut, never a filtered UI cache.
const {isDeepStrictEqual:same}=require('node:util');
const Graph=require('./sale-delete-target-index');
const Match=require('./payment-membership-matcher');
const Money=require('./commercial-models/commercial-money');
const base='sisventas/';
const domains=['clientes','ventas','presupuestos','ordenes_trabajo','pagos'];
const roots=Object.freeze([...new Set([...Graph.roots,...domains.map(d=>base+d),
 base+'clientes_unificados',base+'clientes_unificados_indice',base+'inventario_operativo',
 base+'cobros_grupos',base+'comprobantesVenta','sv_fiscal_emissions'])].sort());
const clientRefs=['clienteFbKey','clienteKey','fbKeyCliente'];
const aliases=['clienteId','idCliente','idClienteOriginal','id_cli'];
const names=['cliente','clienteNombre','nombreCliente'];
const key=s=>typeof s==='string'&&/^[-A-Za-z0-9_]{1,128}$/.test(s)&&!['constructor','prototype','__proto__'].includes(s);
const plain=o=>o!==null&&typeof o==='object'&&Object.getPrototypeOf(o)===Object.prototype;
const text=v=>String(v??'').trim();
const num=v=>text(v).replace(/^0+(?=\d+$)/,'');
const name=v=>text(v).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ').toLowerCase();
const budgetID=v=>text(v).replace(/^#/,'').toUpperCase();
const vals=(r,fields)=>fields.map(f=>r[f]).filter(v=>v!==undefined&&v!==null&&v!=='');
const refs=(r,fields)=>[...new Set(vals(r,fields))];
// Mirror the origin aliases used by _presupuestosOrigenDeVenta. A hit can
// only veto a removal. No display reference is proof of sole ownership.
function budgetReferences(sales){
 const keys=new Set(),numbers=new Set(),origins=new Set();
 for(const [key,sale] of sales){
  for(const v of vals(sale,['presupuestoFbKey','pptoFbKey']))keys.add(text(v));
  for(const v of vals(sale,['presupuestoId','pptoOrigen','presupuestoOrigen','pptoId']))numbers.add(budgetID(v));
  for(const v of [key,...vals(sale,['id','numero'])])origins.add(budgetID(v));
 }
 numbers.delete('');origins.delete('');
 return (key,budget)=>keys.has(key)||
  vals(budget,['id','numero','nro']).some(v=>numbers.has(budgetID(v)))||
  vals(budget,['ventaFbKey','ventaGeneradaFbKey','ventaId','ventaGeneradaId']).some(v=>origins.has(budgetID(v)));
}
function requireThat(ok,reason){
 if(!ok)throw Object.assign(Error('Revisá las dependencias del cliente.'),{code:'SV_CLIENT_DELETE_REVIEW',reason});
}
function validateJSON(v){
 if(v===null||typeof v==='boolean'||typeof v==='string'||Number.isFinite(v))return;
 if(Array.isArray(v)){requireThat(Object.keys(v).length===v.length,'sparse');for(const el of v)validateJSON(el);return;}
 requireThat(plain(v),'raw');
 for(const [k,x] of Object.entries(v)){requireThat(key(k),'key');validateJSON(x);}
}
const common=['id','fbKey','fecha','estado','_svReadRevision','_svReadOperation',...clientRefs,...aliases,...names];
const allowed={
 clientes:['nombre','empresa','razonSocial','dir','direccion','activo','activoRevision','telefono','email','mail','dni','cuit','localidad','provincia','observaciones'],
 ventas:['total','subtotal','iva','estadoPago','moneda','monedaOperativa','fechaVenta'],
 presupuestos:['total','subtotal','iva','moneda','validez'],
 ordenes_trabajo:['hora','tecnico','tecnicoFbKey','tipo','tipoVisita','direccion','dir','obs','prioridad',...Match.TECHNICAL_FIELDS,...Match.BUSINESS_FIELDS],
 pagos:['monto','moneda','metodo','fechaPago',...Match.TECHNICAL_FIELDS,...Match.BUSINESS_FIELDS]
};
function controlled(domain,r){
 if(domain==='pagos'||domain==='ventas'){
  requireThat(!Object.hasOwn(r,'moneda')||r.moneda==='ARS','currency');
  requireThat(Object.hasOwn(r,domain==='pagos'?'monto':'total'),'amount');
 }
 // La revisión persistida comienza en 1. La ausencia identifica fichas antiguas.
 if(domain==='clientes'){
  if(Object.hasOwn(r,'activo'))requireThat(typeof r.activo==='boolean','status-revision');
  if(Object.hasOwn(r,'activoRevision'))requireThat(Number.isSafeInteger(r.activoRevision)&&r.activoRevision>0&&typeof r.activo==='boolean','status-revision');
 }
 if(domain==='ventas'&&Object.hasOwn(r,'monedaOperativa')){
  requireThat(r.monedaOperativa==='ARS'&&(!Object.hasOwn(r,'moneda')||r.moneda==='ARS'),'currency');
 }
 const accept=new Set([...common,...allowed[domain]]);
 for(const [k,v] of Object.entries(r)){
  requireThat(accept.has(k)&&(!v||typeof v!=='object'),'unsupported:'+domain+':'+k);
  if(['monto','total','subtotal','iva'].includes(k))requireThat(Number.isFinite(v)&&v>=0&&Money.isAmount(v),'amount');
 }
}
function assertActor(actor){
 requireThat(plain(actor)&&Object.keys(actor).length===5&&key(actor.uid)&&actor.role==='admin'&&actor.impersonating===false&&
  actor.canDeleteClient===true&&Number.isSafeInteger(actor.permissionRevision)&&actor.permissionRevision>=0,'authority');
}
function prepare({actor,clientKey,snapshot}){
 assertActor(actor);
 requireThat(key(clientKey)&&plain(snapshot)&&Object.keys(snapshot).length===4&&key(snapshot.databaseId)&&key(snapshot.cutId)&&
  snapshot.exhaustive===true&&plain(snapshot.originals)&&same(Object.keys(snapshot.originals).sort(),roots),'coverage');
 const raw=snapshot.originals;
 for(const path of roots){
  requireThat(plain(raw[path]),'missing-root');
  validateJSON(raw[path]);
  requireThat(Object.values(raw[path]).every(plain),'malformed-root:'+path);
 }
 const rows=d=>Object.entries(raw[base+d]);
 const clients=raw[base+'clientes'],client=clients[clientKey];
 requireThat(plain(client)&&Object.hasOwn(clients,clientKey),'client');
 const clientIDs=new Set([clientKey,...vals(client,['id',...aliases,...clientRefs])].map(num));
 requireThat(vals(client,['id',...aliases]).every(v=>typeof v==='string'||Number.isSafeInteger(v)),'id-type');
 const clientNames=new Set(vals(client,['nombre','empresa','razonSocial','cliente']).map(name).filter(Boolean));
 requireThat(!clientIDs.has(''),'client-id');
 const patch={},counts=Object.fromEntries(domains.map(d=>[d,0])),tokens=new Set(clientIDs);
 const sales=new Map(),budgetIDs=new Set();
 function include(d,k,r){
  controlled(d,r);
  const path=base+d+'/'+k;
  requireThat(!Object.hasOwn(patch,path),'duplicate');
  patch[path]=null;counts[d]++;tokens.add(k);
  if(text(r.id))tokens.add(text(r.id));
  if(d==='presupuestos'&&budgetID(r.id))budgetIDs.add(budgetID(r.id));
 }
 for(const [k,r] of rows('clientes')){
  requireThat(plain(r)&&(!Object.hasOwn(r,'fbKey')||r.fbKey===k),'source-key');
  if(k!==clientKey)requireThat(![k,...vals(r,['id',...aliases,...clientRefs])].some(v=>clientIDs.has(num(v))),'client-alias');
  requireThat(!clientIDs.has(num(r.clientePrincipalFbKey)),'site');
 }
 requireThat(!vals(client,clientRefs).some(v=>v!==clientKey),'client-owner');
 include('clientes',clientKey,client);
 for(const d of domains.slice(1))for(const [k,r] of rows(d)){
  requireThat(plain(r)&&(!Object.hasOwn(r,'fbKey')||r.fbKey===k),'source-key');
  const owners=refs(r,clientRefs),legacy=vals(r,aliases),links=refs(r,Match.TECHNICAL_FIELDS);
  requireThat(owners.every(key)&&links.every(key),'malformed-link');
  const direct=owners.includes(clientKey),linked=links.some(v=>sales.has(v));
  const possible=legacy.some(v=>clientIDs.has(num(v)))||(!owners.length&&!legacy.length&&vals(r,names).some(v=>clientNames.has(name(v))));
  const human=Object.fromEntries(Match.BUSINESS_FIELDS.map(f=>[f,r[f]]));
  const possibleSale=d!=='ventas'&&[...sales.values()].some(s=>Match.belongsToSale(human,s));
  if(!direct&&!linked){
   requireThat(!possible&&!possibleSale,'ambiguous');
   continue;
  }
  requireThat(owners.every(v=>v===clientKey)&&legacy.every(v=>clientIDs.has(num(v)))&&
   links.length<=1&&links.every(v=>sales.has(v)),'shared');
  if(d!=='ventas'&&vals(r,Match.BUSINESS_FIELDS).length){
   requireThat(linked&&Match.BUSINESS_FIELDS.every(f=>!text(r[f])||Match.belongsToSale({[f]:r[f]},sales.get(links[0]))),'sale-alias');
  }
  include(d,k,r);
  if(d==='ventas')sales.set(k,{...r,fbKey:k});
 }
 // Additional references, including keys in assignment maps, may veto only.
 // Never use a textual or numeric coincidence to authorize a deletion.
 const referencesOwner=budgetReferences(sales);
 const referencesOther=budgetReferences(rows('ventas').filter(([k])=>!sales.has(k)));
 for(const [k,r] of rows('presupuestos')){
  const own=Object.hasOwn(patch,base+'presupuestos/'+k);
  requireThat(!(own?referencesOther:referencesOwner)(k,r),'shared');
 }
 const visibleSales=new Set([...sales.values()].flatMap(s=>Match.saleKeys(s).nums));
 function intersects(value,field=''){
  if(value&&typeof value==='object')return Object.entries(value).some(([k,v])=>tokens.has(k)||intersects(v,k));
  if(typeof value!=='string'&&typeof value!=='number')return false;
  // Preserve the budget when an outside sale only carries its display number.
  if(/ppto|presupuesto|budget/i.test(field)&&budgetIDs.has(budgetID(value)))return true;
  if(/venta|sale/i.test(field)&&visibleSales.has(text(value).replace(/\D/g,'')))return true;
  return tokens.has(text(value))||clientIDs.has(num(value))||clientNames.has(name(value));
 }
 for(const path of roots)for(const [k,r] of Object.entries(raw[path])){
  if(Object.hasOwn(patch,path+'/'+k))continue;
  // A homonym with its own unique technical owner is not a match by name.
  const primary=domains.some(d=>path===base+d);
  const owners=primary?refs(r,clientRefs):[];
  const independent=path===base+'clientes'||(owners.length===1&&Object.hasOwn(clients,owners[0]));
  const labels=path===base+'clientes'?['nombre','empresa','razonSocial',...names]:names;
  const original=independent?Object.fromEntries(Object.entries(r).filter(([field])=>!labels.includes(field))):r;
  requireThat(!tokens.has(k)&&!intersects(original),'external:'+path);
 }
 return {clientKey,actor:structuredClone(actor),preconditions:structuredClone(snapshot),patch,counts};
}
// Call only INSIDE a host primitive that compares the complete cut, including
// absences, and commits all dependent changes atomically or none. Never GET+update.
function revalidate({proposal,actor,snapshot}){
 requireThat(plain(proposal)&&same(proposal.actor,actor)&&same(proposal.preconditions,snapshot),'stale');
 const next=prepare({actor,clientKey:proposal.clientKey,snapshot});
 requireThat(same(next,proposal),'proposal');
 return next.patch;
}
module.exports=Object.freeze({roots,prepare,revalidate,assertActor,budgetReferences});
