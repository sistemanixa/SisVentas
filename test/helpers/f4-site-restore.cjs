'use strict';
// Recuperación puntual demoSites. No se monta y no acepta semilla ni rutas de destino.
const {DatabaseSync}=require('node:sqlite');
const fs=require('node:fs'),{pathToFileURL}=require('node:url');
const {isDeepStrictEqual:same}=require('node:util');
const {digest,child,put}=require('../../cotizador/labor-guard');
const {ticket}=require('../../js/core/v4/admin-delete-controller');
const Site=require('./f4-site-port.cjs');
const Group=require('./f4-group-contract.cjs');
const Directory=require('../../cotizador/client-account-directory');
const check=v=>{if(!v)throw Error('F4_SITE_COPY');};
const slot='_local_f4/plan/demoSites',group='sisventas/clientes_unificados/demoSites';
const main='sisventas/credencialesPorCliente/demoMain',legacy='sisventas/credenciales/102';
const ids=['demoMain','demoSecond','demoKeep'];
const bytes=v=>Buffer.byteLength(JSON.stringify(v));
function rebuild(row,saved,live,key){
 const {review,patch,old}=saved;
 check(same(review.target,{scope:'domicilio',groupKey:'demoSites',clientKey:key}));
 check(review.revision===digest(row)&&same(row.target,Group.target)&&same(row.authority,review.authority));
 check(same(Object.keys(patch).sort(),Object.keys(old).sort()));
 const copy=structuredClone(live);
 for(const [p,value] of Object.entries(patch)){
  const root=row.paths.find(k=>p===k||p.startsWith(k+'/'));
  check(root&&old[p]!=null);
  const tail=p===root?[]:p.slice(root.length+1).split('/');
  check(same(child(live[root],tail),value));
  copy[root]=put(copy[root],tail,old[p]);
 }
 // No se atribuyen datos nuevos a la revisión perdida. Se exige igualdad íntegra.
 check(digest(copy)===row.beforeHash);
 const clients={},index={},structures={demoSites:copy[group]};
 for(const k of ids){
  clients[k]=copy['sisventas/clientes/'+k];
  index[k]=copy['sisventas/clientes_unificados_indice/'+k];
  const link=index[k],seat=structures.demoSites.sedes[link.sedeKey];
  check(link.clienteKey==='demoSites'&&seat.legacyFbKey===k&&seat.legacyId===clients[k].id&&seat.direccion===clients[k].dir);
  check(k==='demoMain'?!clients[k].clientePrincipalFbKey:clients[k].clientePrincipalFbKey==='demoMain');
 }
 Group.checkOwners({'sisventas/clientes':clients,'sisventas/clientes_unificados':structures,
  'sisventas/clientes_unificados_indice':index,'sisventas/credencialesPorCliente':{demoMain:copy[main]},'sisventas/credenciales':{'102':copy[legacy]}});
 const directory=Directory.prepare({clients,index,structures});
 const expected={[group]:structures.demoSites,[main]:copy[main],[legacy]:copy[legacy],...directory};
 for(const k of ids){
  expected['sisventas/clientes/'+k]=clients[k];
  expected['sisventas/clientes_unificados_indice/'+k]=index[k];
  if(k!==key)check(same(live['sisventas/clientes/'+k],clients[k])&&same(live['sisventas/clientes_unificados_indice/'+k],index[k]));
 }
 check(same(expected,copy));
 for(const [path,owner,count] of [[main,'demoMain',1],[legacy,'demoSecond',2]]){
  const m=copy[path];
  check(same(m,{owner,count,exclusive:true,revision:m.revision})&&/^[a-f0-9]{64}$/.test(m.revision));
  check(owner===key?live[path]===null:same(live[path],m));
 }
 return copy;
}
async function restoreSite({kind,file,session,clientKey,ref,checkpoint=()=>{},observe=()=>{}}){
 let db,copy,host;
 try{
  const t=ticket(ref),actor=structuredClone(session()),id=t.id;
  check(kind==='v4-fictional'&&ids.includes(clientKey));
  const archive='_local_f4/site/archives/'+id,reviewPath='_local_f4/site/reviews/'+id;
  const allowed=new Set(['sv_chat_roles/u','sv_permisos/admin','sv_access_resets/u','sv_labor_receipts/'+id,archive,reviewPath,slot]);
  const seen=new Set(),cost={reads:0,rows:0,jsonBytes:0};
  const note=(p,value,n)=>{
   seen.add(p);cost.reads++;cost.rows+=n;cost.jsonBytes+=bytes(value);observe(p);
   return value;
  };
  const identity=()=>{
   const s=fs.lstatSync(file,{bigint:true});
   check(s.isFile()&&!fs.existsSync(file+'-journal'));
   const wal=fs.existsSync(file+'-wal');
   check(wal===fs.existsSync(file+'-shm'));
   if(wal)for(const suffix of ['-wal','-shm'])check(fs.lstatSync(file+suffix).isFile());
   return {wal,dev:s.dev,ino:s.ino,size:s.size,mtime:s.mtimeNs,ctime:s.ctimeNs};
  };
  const original=identity();
  db=new DatabaseSync(pathToFileURL(file).href+'?mode=ro'+(original.wal?'':'&immutable=1'),{readOnly:true});
  db.exec('PRAGMA query_only=ON');
  const version=()=>db.prepare('PRAGMA data_version').get().data_version;
  const start=version();
  const fresh=()=>check(same(actor,session())&&same(original,identity())&&start===version());
  const select=db.prepare('SELECT path,value FROM oc_data WHERE path=? UNION ALL SELECT path,value FROM oc_data WHERE path>=? AND path<? ORDER BY path');
  const ack=db.prepare('SELECT body,hash FROM oc_ack WHERE id=?');
  let saved;
  function read(p){
   check(allowed.has(p));
   const rows=select.all(p,p+'/',p+'0');
   if(!rows.length)return note(p,null,0);
   check(rows[0].path===p&&(rows.length===1||rows[0].value==='{}'));
   let value=JSON.parse(rows[0].value);
   for(const r of rows.slice(1)){
    const parts=r.path.slice(p.length+1).split('/');
    check(parts.every(k=>k&&!['constructor','prototype','__proto__'].includes(k)));
    value=put(value,parts,JSON.parse(r.value));
   }
   if(p===archive)saved=JSON.parse(value);
   return note(p,value,rows.length);
  }
  const storeFactory=(_,base)=>{
   check(db.prepare('SELECT name FROM oc_scope WHERE id=1').get().name===base);
   return {close(){},snapshot(){
    db.exec('BEGIN');
    return {read,close:()=>db.exec('ROLLBACK'),one(key){
     check(key===id);
     const r=ack.get(id),body=JSON.parse(r.body);
     check(body.operationId===id&&r.hash===digest(body));
     return note('oc_ack/'+key,body,1);
    }};
   }};
  };
  host=Site.open({kind,file,session,clientKey,storeFactory});
  const receipt=await host.port.send('backup',t);
  check(receipt.status==='committed'&&(same(t,ref)||same(receipt,ref)));
  fresh();
  db.exec('BEGIN');
  const installed=JSON.parse(read(slot));
  let row=installed;
  if(installed.chain){
   check(clientKey==='demoMain'&&digest(installed.chain)===installed.source&&same(installed.chain.receipt,receipt));
   row=installed.chain.prior;
  }
  check(digest(row)===saved.review.revision&&row.paths.length===20&&new Set(row.paths).size===20);
  const live={};
  for(const p of row.paths){
   check([group,main,legacy].includes(p)||ids.some(k=>p==='sisventas/clientes/'+k||p==='sisventas/clientes_unificados_indice/'+k||
    p.startsWith('sv_client_accounts/v1/directory/')&&p.endsWith('/'+k))||p==='sv_client_accounts/v1/directory/structures/demoSites');
   allowed.add(p);live[p]=read(p);
  }
  db.exec('ROLLBACK');
  const records=rebuild(row,saved,live,clientKey);
  copy=new DatabaseSync(':memory:');
  copy.exec('PRAGMA temp_store=MEMORY; CREATE TABLE restored(path TEXT PRIMARY KEY,body TEXT NOT NULL)');
  const add=copy.prepare('INSERT INTO restored VALUES(?,?)');
  for(const [p,v] of Object.entries(records))add.run(p,JSON.stringify(v));
  copy.exec('PRAGMA query_only=ON');
  const one=copy.prepare('SELECT body FROM restored WHERE path=?');
  const point=p=>JSON.parse(one.get(p)?.body??'null');
  check(copy.prepare('PRAGMA integrity_check').get().integrity_check==='ok');
  check(digest(Object.fromEntries(row.paths.map(p=>[p,point(p)])))===row.beforeHash);
  await checkpoint('verified');
  fresh();
  check(same(receipt,await host.port.send('backup',t)));
  fresh();
  return Object.freeze({receipt,point,paths:Object.freeze(row.paths),cost:{...cost,distinct:seen.size,copyBytes:bytes(records)},close:()=>copy.close()});
 }catch{
  copy?.close();
  throw Error('F4_SITE_RESTORE_DENIED');
 }finally{host?.close();db?.close();}
}
module.exports={restoreSite};
