'use strict';
// Sólo contrato interno, sin rutas ni escritura. El anfitrión aporta un corte
// exhaustivo y manifiestos de propiedad sin valores de las credenciales.
const Legacy=require('./legacy-client-delete-plan-v4');
const {digest}=require('./labor-guard');
const {isDeepStrictEqual:same}=require('node:util');
const base='sisventas/', clients=base+'clientes',groups=clients+'_unificados',index=groups+'_indice';
const modern=base+'credencialesPorCliente',legacy=base+'credenciales';
const roots=Object.freeze([...Legacy.roots,modern,legacy].sort());
const key=x=>typeof x==='string'&&/^[-a-zA-Z0-9_]{1,128}$/.test(x)&&!['__proto__','constructor','prototype'].includes(x);
const map=x=>x!=null&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype;
function check(ok,reason){
 if(!ok)throw Object.assign(Error('Revisá los vínculos antes de continuar.'),{code:'SV_CLIENT_DELETE_REVIEW',reason});
}
function build({actor,target,snapshot}){
 Legacy.assertActor(actor);
 check(map(target)&&key(target.groupKey)&&['grupo','domicilio'].includes(target.scope),'scope');
 const {groupKey,scope,clientKey}=target,all=scope==='grupo';
 check(all?same(target,{groupKey,scope}):key(clientKey)&&same(target,{groupKey,scope,clientKey}),'target');
 check(map(snapshot)&&map(snapshot.originals)&&same(Object.keys(snapshot.originals).sort(),roots),'coverage');
 const raw=snapshot.originals;
 for(const root of roots)check(map(raw[root])&&Object.entries(raw[root]).every(([id,row])=>key(id)&&map(row)),'root');
 const group=raw[groups][groupKey],members=group?.legacyFbKeys,primary=group?.principalLegacyFbKey;
 check(group?.esquema===1&&Object.keys(group).every(x=>['esquema','nombre','principalLegacyFbKey','legacyFbKeys','cantidadSedes','sedes','actualizadoEn'].includes(x))&&Array.isArray(members)&&members.every(key)&&members.includes(primary)&&key(primary)&&
  new Set(members).size===members.length&&(map(group.sedes)||group.sedes===undefined&&group.cantidadSedes===0)&&group.cantidadSedes===Object.keys(group.sedes||{}).length,'structure');
 check(all||members.includes(clientKey),'address');
 const owners=new Set(),sites=new Set(),aliases=new Map();
 const addressOwners=new Set();
 for(const [k,row] of Object.entries(raw[clients])){
  for(const alias of [row.id,row.codigo,k].filter(x=>x!==undefined&&x!==null&&x!=='')){
   const value=String(alias);check(key(value),'alias');
   const refs=aliases.get(value)||new Set();refs.add(k);aliases.set(value,refs);
  }
  if(members.includes(row.clientePrincipalFbKey))check(members.includes(k),'outside-child');
 }
 for(const k of members){
  const row=raw[clients][k],link=raw[index][k];
  check(Object.keys(link||{}).every(x=>['clienteKey','sedeKey','actualizadoEn','sinDomicilio'].includes(x)),'index-fields');
  check(row&&(!row.fbKey||row.fbKey===k)&&link?.clienteKey===groupKey,'index');
  check(!row.clientePrincipalFbKey||(k!==primary&&row.clientePrincipalFbKey===primary),'parent');
  if(link.sinDomicilio===true){
   check(k===primary&&!link.sedeKey&&!row.dir&&!row.direccion,'anchor');
  }else{
   const site=group.sedes?.[link.sedeKey];
   check(key(link.sedeKey)&&map(site)&&site.legacyFbKey===k&&String(site.legacyId||'')===String(row.id||'')&&
    (site.direccion||'')===(row.dir||row.direccion||'')&&(!row.dir||!row.direccion||row.dir===row.direccion),'address-map');
   sites.add(link.sedeKey);addressOwners.add(k);
  }
  owners.add(k);
 }
 check(sites.size===group.cantidadSedes&&(all||addressOwners.has(clientKey)),'site-count');
 for(const [k,link] of Object.entries(raw[index]))if(link.clienteKey===groupKey)check(owners.has(k),'extra-index');
 for(const [k,g] of Object.entries(raw[groups]))if(k!==groupKey){
  check(Array.isArray(g.legacyFbKeys)&&(map(g.sedes)||g.sedes===undefined&&g.cantidadSedes===0)&&![g.principalLegacyFbKey,...g.legacyFbKeys,...Object.values(g.sedes||{}).map(s=>s?.legacyFbKey)].some(x=>owners.has(x)),'shared');
 }
 const selected=all?members:[clientKey],patch={},counts={clientes:0,domicilios:0,credenciales:0};
 const copy=structuredClone(snapshot),records=copy.originals;
 delete records[modern];delete records[legacy];delete records[groups][groupKey];
 for(const k of members){
  delete records[index][k];
  delete records[clients][k].clientePrincipalFbKey;
 }
 // El plan individual ya verifica relaciones por ID, alias y número.
 // Las referencias a una sede o al grupo también impiden un borrado aislado.
 const labels=new Set([groupKey,...sites]);
 function mentions(x){
  if(x&&typeof x==='object')return Object.entries(x).some(([k,v])=>labels.has(k)||mentions(v));
  return labels.has(String(x));
 }
 for(const root of Legacy.roots)check(!mentions(records[root]),'site-reference');
 for(const k of selected){
  const one=Legacy.prepare({actor,clientKey:k,snapshot:copy});
  check(Object.keys(one.patch).length===1,'business');
  const row=raw[clients][k];
  for(const [path,alias] of [[modern,k],[legacy,String(row.id||row.codigo||k)]]){
   check(aliases.get(alias)?.size===1,'ambiguous-owner');
   const manifest=raw[path][alias];
   if(!manifest)continue;
   check(same(Object.keys(manifest).sort(),['count','exclusive','owner','revision'])&&manifest.owner===k&&
    manifest.exclusive===true&&Number.isSafeInteger(manifest.count)&&manifest.count>0&&
    typeof manifest.revision==='string'&&/^[0-9a-f]{64}$/.test(manifest.revision),'credential-ownership');
   patch[path+'/'+alias]=null;counts.credenciales+=manifest.count;
  }
  for(const path of [modern,legacy])for(const [alias,proof]of Object.entries(raw[path])){
   if(proof.owner===k||aliases.get(alias)?.has(k))check(Object.hasOwn(patch,path+'/'+alias),'other-owner');
  }
  if(addressOwners.has(k))counts.domicilios++;
  if(!all&&k===primary){
   // Mantener ficha y relación con el grupo, sin elegir una nueva sede.
   for(const name of ['dir','direccion'])if(Object.hasOwn(row,name))patch[clients+'/'+k+'/'+name]=null;
   patch[index+'/'+k]={clienteKey:groupKey,sinDomicilio:true};
  }else{
   patch[clients+'/'+k]=null;patch[index+'/'+k]=null;counts.clientes++;
  }
 }
 if(all)patch[groups+'/'+groupKey]=null;
 else{
  const path=groups+'/'+groupKey+'/';
  patch[path+'sedes/'+raw[index][clientKey].sedeKey]=null;
  patch[path+'cantidadSedes']=group.cantidadSedes-1;
  if(clientKey!==primary)patch[path+'legacyFbKeys']=members.filter(x=>x!==clientKey);
 }
 return {counts,patch};
}
function create(){
 const reviews=new WeakMap();
 function prepare(context,inspect){
  const {counts,patch}=build(context);
  if(inspect)inspect(structuredClone(patch));
  const sourceHash=digest(context.snapshot);
  const handle=Object.freeze({target:Object.freeze({...context.target}),counts:Object.freeze(counts),sourceHash});
  reviews.set(handle,structuredClone(context));
  return handle;
 }
 // Sólo dentro de la decisión indivisible del proveedor. El comprobante de
 // respaldo lo verifica el anfitrión, nunca se toma de la solicitud de pantalla.
 function decide(handle,current,backup){
  const previous=reviews.get(handle);reviews.delete(handle);
  check(previous&&same(previous,current),'stale');
  check(backup?.verified===true&&backup.sourceHash===handle.sourceHash&&backup.databaseId===current.snapshot.databaseId&&
    backup.cutId===current.snapshot.cutId&&key(backup.backupId),'backup');
  return build(current).patch;
 }
 function decidePermanent(handle,current){
  const previous=reviews.get(handle);reviews.delete(handle);
  check(previous&&same(previous,current),'stale');
  return build(current).patch;
 }
 return Object.freeze({prepare,decide,decidePermanent});
}
module.exports=Object.freeze({create,roots});
