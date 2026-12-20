'use strict';
// Laboratorio F4: una sola transición admitida desde un corte exhaustivo ya
// aprobado. Sólo la recepción F2 identificada y firmada, sin cambios intercalados.
const {DatabaseSync}=require('node:sqlite');
const {randomUUID,createPublicKey}=require('node:crypto');
const {isDeepStrictEqual:same}=require('node:util');
const Point=require('./f4-point.cjs');
const Port=require('./oc-point-backup.cjs');
const {databaseURL}=require('./oc-point-command.cjs');
const {base}=require('./oc-integral-sqlite.cjs');
const Store=require('../../cotizador/purchase-receipt-sqlite-v4');
const {digest}=require('../../cotizador/labor-guard');
const {wire}=require('./v4-oc-lease-local.cjs');
const {target}=require('./f4-group-contract.cjs');
const check=v=>{if(!v)throw Error('F4_RESTART_REVIEW');};
const valid='_local_f4/valid',slot='_local_f4/plan/demoSites',pin='_local_f4/resume/demoSites';
const sale='sisventas/ventas/s',stock='sisventas/inventario_operativo/p0';
const roots=['sv_chat_roles/u','sv_access_resets/u','sv_permisos/admin','sisventas/config/stockFlow','sv_labor_config',
 'sv_client_history/v1/state','sv_client_history_config','sv_client_accounts_config','sv_sale_delete_relations/config'];
const covers=['sv_sale_delete_relations/v1/coverage','sv_sale_financial_dependencies/v1/coverage'];
function guard(read,session,row){
 const actor=session(),values=roots.map(read),[profile,reset,cfg,flow]=values;
 check(actor.uid==='u'&&actor.authUid==='u'&&actor.accessVersion===1&&actor.sessionId&&!actor.impersonating&&!actor.viewing&&!actor.passwordChangeRequired);
 check(profile.activo===true&&profile.rol==='admin'&&!reset.required&&reset.version===1);
 check(row.authority.stamp===digest([profile,reset,cfg,actor])&&row.authority.permissionRevision===cfg.indiceRevision);
 check(flow.ready&&flow.cutId==='fixture-cut'&&values.slice(4).every(x=>x.ready===true));
 check(read('sv_labor_guard')===null&&same(row.target,target));
 check(digest(Object.fromEntries(row.paths.map(p=>[p,read(p)])))===row.beforeHash);
 check(same(session(),actor));
 return digest(values);
}
// Los dos extremos delimitan el BEGIN IMMEDIATE del receptor OC, sin copiar el
// documento ni registrar campos comerciales. Cualquier escritura exterior vence el corte.
function boundaries(file,install=false){
 const db=new DatabaseSync(file,{readOnly:!install});
 try{
  if(install)db.exec(`BEGIN IMMEDIATE;
   CREATE TABLE f4_boundary(id INTEGER PRIMARY KEY CHECK(id=1),start INTEGER,finish INTEGER,frame TEXT,starts INTEGER DEFAULT 1);
   CREATE TRIGGER f4_start BEFORE INSERT ON oc_data WHEN NEW.path='sv_labor_guard'
   BEGIN
    INSERT INTO f4_boundary(id,start) SELECT 1,n FROM f4_epoch WHERE 1
     ON CONFLICT(id) DO UPDATE SET starts=starts+1;
   END;
   CREATE TRIGGER f4_finish AFTER INSERT ON oc_ack WHEN NEW.id='receipt01'
   BEGIN UPDATE f4_boundary SET finish=(SELECT n FROM f4_epoch),frame=json_extract(NEW.body,'$.frameHash') WHERE id=1 AND finish IS NULL; END;
   COMMIT;`);
  return db.prepare('SELECT n,start,finish,frame,starts FROM f4_epoch LEFT JOIN f4_boundary ON id=1').get();
 }finally{db.close();}
}
function arm({file,kind,session,publicKeys,storeFactory=Store.open},ticket){
 check(kind==='v4-fictional');
 const keys={};
 for(const purpose of ['receipt','annul']){
  const k=publicKeys[purpose];
  check(k.type==='public'&&k.asymmetricKeyType==='ed25519');
  keys[purpose]=k.export({format:'pem',type:'spki'});
 }
 check(keys.receipt!==keys.annul);
 const api=Point.open({kind,file,session,storeFactory});
 try{check(same(ticket,api.preview()));}finally{api.close();}
 const store=storeFactory(file,base);
 try{
  boundaries(file,true);
  store.atomic(tx=>{
   const row=JSON.parse(tx.read(slot)),edge=boundaries(file);
   check(row.originalSeed&&digest(row)===ticket.reviewHash&&tx.read(valid)===true&&edge.start===null&&!tx.read(pin));
   const ids=tx.read(sale).ordenesCompraIds;
   check(ids.length===1&&/^plan_local_[a-f0-9]+$/.test(ids[0]));
   // El filtro conservador de referencias sólo cubre estas identidades exactas.
   const group=tx.read('sisventas/clientes_unificados/demoSites');
   check(same([...group.legacyFbKeys].sort(),['demoKeep','demoMain','demoSecond']));
   for(const k of group.legacyFbKeys){
    const c=tx.read('sisventas/clientes/'+k),site=group.sedes['sede_'+k];
    check(c.id===(k==='demoSecond'?'102':k)&&site.legacyFbKey===k&&site.legacyId===c.id&&c.nombre==='Grupo');
    check(Object.keys(c).every(field=>['nombre','id','activo','activoRevision','dir','direccion','clientePrincipalFbKey'].includes(field)));
   }
   const rows=[sale,stock,'sisventas/ordenes/'+ids[0],...covers];
   const prior=Object.fromEntries(rows.map(p=>[p,digest(wire(tx.read(p)))]));
   const stamp=guard(tx.read,session,row);
   tx.write(pin,JSON.stringify({schema:1,epoch:edge.n,keys,prior,orderKey:ids[0],stamp,reviewHash:ticket.reviewHash}));
  });
 }finally{store.close();}
}
// Sólo registros que no pueden modificar identificadores ni vínculos del grupo.
// Rechazo conservador incluso si una coincidencia aparece en una descripción.
function independent(path,row){
 const labels=['demoSites','demoMain','demoKeep','demoSecond','102','Grupo','sede_demoMain','sede_demoSecond','sede_demoKeep'];
 const norm=x=>String(x).trim().replace(/^0+(?=\d+$)/,'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 const blocked=new Set(labels.map(norm));
 function visit(x){
  if(x&&typeof x==='object')for(const [k,v] of Object.entries(x)){check(!blocked.has(norm(k)));visit(v);}
  else check(!blocked.has(norm(x)));
 }
 check(row&&typeof row==='object'&&!Array.isArray(row));
 if(path===sale)check(row.clienteFbKey==='c'&&(!row.fbKey||row.fbKey==='s'));
 visit(row);
}
function resume({file,kind,session,storeFactory=Store.open}){
 check(kind==='v4-fictional');
 const store=storeFactory(file,base);
 try{
  const actor=structuredClone(session());
  const current=()=>{check(same(actor,session()));return {uid:actor.uid,svAccessVersion:actor.accessVersion};};
  const snapshot=store.snapshot();
  let cert;
  try{
   cert=JSON.parse(snapshot.read(pin));
   const old=JSON.parse(snapshot.read(slot));
   check(cert?.schema===1&&digest(old)===cert.reviewHash&&guard(snapshot.read,session,old)===cert.stamp);
  }finally{snapshot.close();}
  const publicKeys=Object.fromEntries(Object.entries(cert.keys).map(([k,v])=>[k,createPublicKey(v)]));
  const port=Port.open({file,current,databaseURL,publicKeys,storeFactory});
  let sealed;
  try{sealed=port.readBackup('receipt01');}finally{port.close();}
  check(sealed);
  const {frame}=sealed.backup,{lease,patch,preconditions:old}=frame;
  check(sealed.backup.guardBefore===null&&same(old.sv_labor_guard,lease)&&patch.sv_labor_guard===null);
  check(require('../../cotizador/sale-financial-dependencies-model').validateCoverage(patch[covers[1]]).unresolved===0);
  require('../../cotizador/sale-delete-target-index').validateCoverage(patch[covers[0]]);
  check(frame.purpose==='receipt'&&frame.orderKey===cert.orderKey&&frame.actorUid===actor.uid&&frame.role==='admin'&&frame.accessVersion===actor.accessVersion);
  check(lease.actorUid===actor.uid&&sealed.receipt.result.committed&&sealed.receipt.result.operationId==='receipt01');
  for(const [p,h] of Object.entries(cert.prior))check(Object.hasOwn(old,p)&&digest(wire(old[p]))===h&&Object.hasOwn(patch,p));
  for(const p of [sale,stock,'sisventas/ordenes/'+cert.orderKey])independent(p,patch[p]);
  return store.atomic(tx=>{
   const edge=boundaries(file),row=JSON.parse(tx.read(slot));
   check(edge.starts===1&&edge.start===cert.epoch&&edge.finish===edge.n&&edge.frame===frame.frameHash);
   check(tx.read(valid)===false&&same(JSON.parse(tx.read(pin)),cert)&&digest(row)===cert.reviewHash&&!tx.one(row.id));
   check(tx.one('receipt01')?.hash===digest(sealed.backup)&&frame.permissionRevision===row.authority.permissionRevision);
   for(const [path,value] of Object.entries(patch)){
    check(path==='sv_labor_guard'||path.includes('/')||/^sv_[a-z_]+_config$/.test(path));
    if(path.startsWith('sisventas/'))check(Object.hasOwn(cert.prior,path)||path.startsWith('sisventas/compras_resumen/'));
    check(!path.startsWith('sv_client_accounts/v1/directory/')&&same(wire(tx.read(path)),wire(value)));
   }
   check(guard(tx.read,session,row)===cert.stamp);
   current();
   const next={...row,id:randomUUID(),cutId:randomUUID(),source:digest({previous:row.source,frame:frame.frameHash,epoch:edge.n})};
   tx.write(slot,JSON.stringify(next));tx.write(valid,true);
   return {id:next.id,cutId:next.cutId,target,counts:next.counts,reviewHash:digest(next)};
  });
 }finally{store.close();}
}
module.exports={arm,resume};
