'use strict';
// Ensayo acotado al paso demoMain -> demoSites. Sin modificar los dos escritores.
const {DatabaseSync}=require('node:sqlite');
const {randomUUID}=require('node:crypto');
const {isDeepStrictEqual:same}=require('node:util');
const {digest,child,put}=require('../../cotizador/labor-guard');
const Plan=require('../../cotizador/local-admin-delete-plan-v4');
const Directory=require('../../cotizador/client-account-directory');
const Store=require('../../cotizador/purchase-receipt-sqlite-v4');
const {base}=require('./oc-integral-sqlite.cjs');
const Group=require('./f4-group-contract.cjs'),Point=require('./f4-point.cjs'),Site=require('./f4-site-port.cjs');
const {ticket}=require('../../js/core/v4/admin-delete-controller');
const check=v=>{if(!v)throw Error('F4_CHAIN_REVIEW');};
const slot='_local_f4/plan/demoSites',valid='_local_f4/valid',recipe='_local_f4/chain/main';
const primary={scope:'domicilio',groupKey:'demoSites',clientKey:'demoMain'};
const main='sisventas/credencialesPorCliente/demoMain',group='sisventas/clientes_unificados/demoSites';
const siteArchive=id=>'_local_f4/site/archives/'+id;
const directory=r=>Directory.prepare({clients:r['sisventas/clientes'],index:r['sisventas/clientes_unificados_indice'],structures:r['sisventas/clientes_unificados']});
const get=(obj,p)=>child(obj,p.split('/'));
function authority(v,row,session,actor){
 const profile=v.read('sv_chat_roles/u'),reset=v.read('sv_access_resets/u'),cfg=v.read('sv_permisos/admin');
 check(same(session(),actor)&&actor.uid==='u'&&actor.authUid==='u'&&actor.accessVersion===1&&actor.sessionId);
 check(profile.activo===true&&profile.rol==='admin'&&!reset.required&&reset.version===actor.accessVersion);
 check(cfg.indiceRevision===row.authority.permissionRevision&&row.authority.stamp===digest([profile,reset,cfg,actor]));
 check(v.read('sv_labor_guard')===null&&same(row.target,Group.target));
}
// Mismo corte exhaustivo de la instalación. Guardar sólo huellas y recuentos.
async function install({kind,file,initial,session,storeFactory=Store.open}){
 check(kind==='v4-fictional');
 const actor=structuredClone(session()),data=structuredClone(initial),store=storeFactory(file,base);
 try{
  const view=store.snapshot();
  let row,site;
  try{
   row=JSON.parse(view.read(slot));
   site=JSON.parse(view.read('_local_f4/site/plan/demoMain'));
   authority(view,row,session,actor);
   check(view.read(valid)===true&&site.seedHash===row.seedHash&&row.seedHash===digest(data));
  }finally{view.close();}
  const raw=Object.fromEntries(Plan.roots.map(p=>[p,get(data,p)??{}]));
  check(digest(raw)===row.source);
  const next=Plan.apply(raw,site.patch);
  const who=Plan.rights({uid:'u',role:'admin',impersonating:false,permissionRevision:row.authority.permissionRevision,canDeleteClient:true});
  const id=randomUUID(),args={databaseId:base,cutId:randomUUID()};
  const plan=await Plan.build({...args,actor:who,raw:next,operation:{id,target:Group.target,reverseSales:[]}});
  check(!Object.keys(plan.patch).length&&plan.counts.clientes===3&&plan.counts.domicilios===2&&plan.counts.credenciales===2);
  const patch=plan.finish({...args,id,raw:structuredClone(next)});
  const before=directory(next),after=directory(Plan.apply(next,patch));
  check(same(before,directory(raw)));
  for(const p of Object.keys(before)){
   if(!Object.hasOwn(after,p))patch[p]=null;
   else check(same(after[p],before[p]));
  }
  check(Object.values(patch).every(v=>v===null)&&same(Object.keys(patch).sort(),row.paths.filter(p=>p!==main)));
  const expected=Object.fromEntries(Object.keys(patch).map(p=>{
   if(Object.hasOwn(before,p))return [p,before[p]];
   const root=Plan.roots.find(r=>p.startsWith(r+'/'));
   check(root);return [p,get(next[root],p.slice(root.length+1))];
  }));
  const spec={seedHash:row.seedHash,original:row.beforeHash,patchHash:digest(site.patch),counts:plan.counts,
   paths:Object.keys(patch).sort(),beforeHash:digest(expected)};
  const sql=new DatabaseSync(file);
  try{
   sql.exec(`BEGIN IMMEDIATE;
    CREATE TABLE f4_site_boundary(id TEXT PRIMARY KEY,epoch INTEGER,proof TEXT);
    CREATE TRIGGER f4_site_ack AFTER INSERT ON oc_ack
    WHEN EXISTS(SELECT 1 FROM oc_data WHERE path='_local_f4/site/archives/'||NEW.id)
    BEGIN INSERT INTO f4_site_boundary SELECT NEW.id,n,NEW.hash FROM f4_epoch; END;
    COMMIT;`);
  }finally{sql.close();}
  store.atomic(tx=>{
   authority(tx,row,session,actor);
   check(tx.read(valid)===true&&same(JSON.parse(tx.read(slot)),row)&&!tx.read(recipe));
   tx.write(recipe,JSON.stringify(spec));
  });
 }finally{store.close();}
}
function pinned(file,id,ack){
 const sql=new DatabaseSync(file,{readOnly:true});
 try{
  const edge=sql.prepare('SELECT epoch,proof,n FROM f4_site_boundary CROSS JOIN f4_epoch WHERE id=?').get(id);
  check(edge&&edge.epoch===edge.n&&edge.proof===digest(ack));
 }finally{sql.close();}
}
async function first(options,ref){
 const host=Site.open({...options,clientKey:'demoMain'});
 try{
  const r=await host.port.send('backup',ticket(ref));
  check(r.status==='committed'&&(same(ref,ticket(ref))||same(ref,r)));
  return r;
 }finally{host.close();}
}
function proof(v,receipt){
 const id=receipt.id,ack=v.one(id),site=JSON.parse(v.read(siteArchive(id)));
 check(ack?.hash===receipt.backupHash&&digest(site)===receipt.backupHash&&ack.receiptHash===receipt.receiptHash);
 check(digest(v.read('sv_labor_receipts/'+id))===receipt.receiptHash&&site.review.id===id&&digest(site.review)===receipt.reviewHash);
 check(same(site.review.target,primary)&&digest(site.patch)===site.review.patchHash&&digest(site.old)===site.review.oldHash);
 return {ack,site};
}
async function renew(options,ref){
 const {kind,file,session,storeFactory=Store.open}=options;
 check(kind==='v4-fictional');
 const actor=structuredClone(session()),receipt=await first(options,ref),store=storeFactory(file,base);
 try{
  return store.atomic(tx=>{
   const row=JSON.parse(tx.read(slot)),spec=JSON.parse(tx.read(recipe)),{ack,site}=proof(tx,receipt);
   authority(tx,row,session,actor);pinned(file,receipt.id,ack);
   check(tx.read(valid)===false&&site.review.revision===digest(row)&&!tx.one(row.id));
   check(spec.seedHash===(row.originalSeed??row.seedHash)&&spec.original===row.beforeHash&&site.review.patchHash===spec.patchHash);
   check(same(spec.paths,row.paths.filter(p=>p!==main))&&tx.read(main)===null);
   const live=Object.fromEntries(spec.paths.map(p=>[p,tx.read(p)]));
   check(digest(live)===spec.beforeHash&&live[group].cantidadSedes===2);
   const link={receipt,prior:row};
   const next={id:randomUUID(),cutId:randomUUID(),authority:row.authority,target:Group.target,
    counts:spec.counts,paths:spec.paths,beforeHash:spec.beforeHash,source:digest(link),chain:link};
   tx.write(slot,JSON.stringify(next));tx.write(valid,true);
   authority(tx,next,session,actor);
   return {id:next.id,reviewHash:digest(next),cutId:next.cutId,target:next.target,counts:next.counts};
  });
 }finally{store.close();}
}
// La segunda decisión debe comprobar dentro del bloqueo también la primera.
// El comprobante anterior no se sustituye por una mera marca de vigencia.
function open(options){
 const {storeFactory=Store.open,file,session}=options;
 const actor=structuredClone(session());
 const guarded=(name,scope)=>{
  const store=storeFactory(name,scope);
  function verify(v){
   const row=JSON.parse(v.read(slot)),{receipt,prior}=row.chain;
   const {site,ack}=proof(v,receipt);
   check(digest(row.chain)===row.source&&digest(prior)===site.review.revision);
   check(same(row.authority,site.review.authority)&&same(row.authority,prior.authority));
   authority(v,row,session,actor);
   if(!v.one(row.id))pinned(file,receipt.id,ack);
  }
  return {...store,atomic:fn=>store.atomic(tx=>{verify(tx);return fn(tx);}),snapshot(){
   const v=store.snapshot();
   try{verify(v);return v;}catch(error){v.close();throw error;}
  }};
 };
 const writer=Point.open({...options,storeFactory:guarded});
 return Object.freeze({preview:writer.preview,confirm:writer.confirm,resolve:writer.resolve,close:writer.close});
}
// Ambas imágenes quedan sólo en memoria. Ninguna consulta de colecciones.
async function recover(options,ref,review){
 const {session,file,storeFactory=Store.open}=options;
 const actor=structuredClone(session()),receipt=await first(options,ref);
 const point=Point.open(options),store=storeFactory(file,base);
 try{
  const ack=point.resolve(review),v=store.snapshot();
  try{
   const {site}=proof(v,receipt);
   const saved=JSON.parse(v.read('_local_f4/backups/'+digest(review.id)));
   check(digest(saved)===ack.backupHash&&same(saved.review,review));
   const {row,old}=saved,{prior}=row.chain;
   check(same(row.chain.receipt,receipt)&&digest(row.chain)===row.source&&digest(prior)===site.review.revision);
   authority(v,row,session,actor);
   const original=structuredClone(old);
   for(const [p,val] of Object.entries(site.patch)){
    const root=prior.paths.find(k=>p===k||p.startsWith(k+'/'));
    check(root);
    const keys=p===root?[]:p.slice(root.length+1).split('/');
    check(same(child(old[root]??null,keys),val));
    original[root]=put(original[root],keys,site.old[p]);
   }
   check(digest(original)===prior.beforeHash&&digest(old)===row.beforeHash&&same(session(),actor));
   return {receipt,ack,beforeSite:original,beforeGroup:old};
  }finally{v.close();}
 }finally{point.close();store.close();}
}
module.exports={install,renew,open,recover};
