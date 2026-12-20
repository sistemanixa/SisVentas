'use strict';
// Sólo lectura del archivo de ensayo. La copia de los destinos retirados vive
// en otra conexión SQLite, en memoria, sin un archivo intermedio que publicar.
const {DatabaseSync}=require('node:sqlite');
const fs=require('node:fs'),{pathToFileURL}=require('node:url');
const {isDeepStrictEqual:same}=require('node:util');
const {digest,put}=require('../../cotizador/labor-guard');
const Directory=require('../../cotizador/client-account-directory');
const {checkOwners,target}=require('./f4-group-contract.cjs');
const Point=require('./f4-point.cjs');
const check=ok=>{if(!ok)throw Error('F4_RESTORE');};
function validate(saved){
 const {old,row,review}=saved;
 check(same(row.paths,Object.keys(old).sort())&&same(review.target,target)&&same(row.target,target));
 check(same(row.counts,review.counts)&&row.counts.credenciales===3&&row.counts.clientes===3&&row.counts.domicilios===3);
 const clients={},index={},structures={demoSites:old['sisventas/clientes_unificados/demoSites']};
 const main=old['sisventas/credencialesPorCliente/demoMain'],legacy=old['sisventas/credenciales/102'];
 const expected={'sisventas/clientes_unificados/demoSites':structures.demoSites,
  'sisventas/credencialesPorCliente/demoMain':main,'sisventas/credenciales/102':legacy};
 for(const [proof,count] of [[main,1],[legacy,2]]){
  check(same(Object.keys(proof).sort(),['count','exclusive','owner','revision'])&&proof.count===count&&/^[a-f0-9]{64}$/.test(proof.revision));
 }
 for(const k of ['demoMain','demoSecond','demoKeep']){
  const cp='sisventas/clientes/'+k,ip='sisventas/clientes_unificados_indice/'+k;
  clients[k]=expected[cp]=old[cp];index[k]=expected[ip]=old[ip];
  const link=index[k],seat=structures.demoSites.sedes[link.sedeKey];
  check(link.clienteKey==='demoSites'&&seat.legacyFbKey===k&&seat.legacyId===clients[k].id);
  check(k==='demoMain'?!clients[k].clientePrincipalFbKey:clients[k].clientePrincipalFbKey==='demoMain');
 }
 check(Object.keys(structures.demoSites.sedes).length===3);
 checkOwners({'sisventas/clientes':clients,'sisventas/clientes_unificados':structures,
  'sisventas/clientes_unificados_indice':index,'sisventas/credencialesPorCliente':{demoMain:main},'sisventas/credenciales':{'102':legacy}});
 check(same({...expected,...Directory.prepare({clients,index,structures})},old));
}
function restore({kind,file,session,receipt,observe=()=>{},checkpoint=()=>{}}){
 let copy,source,api;
 try{
  const ack=structuredClone(receipt),id=ack.id;
  check(kind==='v4-fictional'&&typeof id==='string'&&/^[a-f0-9-]{36}$/.test(id)&&ack.status==='committed');
  const slot='_local_f4/backups/'+digest(id);
  const allowed=new Set([slot,'sv_labor_receipts/'+id,'sv_chat_roles/u','sv_access_resets/u','sv_permisos/admin']);
  const identity=()=>{
   const row=fs.lstatSync(file,{bigint:true});
   check(row.isFile());
   return [row.dev,row.ino,row.size,row.ctimeNs,row.mtimeNs];
  };
  const stamp=identity(),actor=structuredClone(session());
  const active=fs.existsSync(file+'-wal');
  const pinned=()=>{
   check(same(actor,session())&&same(stamp,identity())&&!fs.existsSync(file+'-journal'));
   // No usar immutable si existen páginas pendientes. No crear auxiliares faltantes.
   for(const suffix of ['-wal','-shm']){
    check(fs.existsSync(file+suffix)===active);
    if(active)check(fs.lstatSync(file+suffix).isFile());
   }
  };
  pinned();
  const url=pathToFileURL(file).href+'?mode=ro'+(active?'':'&immutable=1');
  source=new DatabaseSync(url,{readOnly:true});
  source.exec('PRAGMA query_only=ON');
  const select=source.prepare('SELECT path,value FROM oc_data WHERE path=? UNION ALL SELECT path,value FROM oc_data WHERE path>=? AND path<? ORDER BY path');
  const find=source.prepare('SELECT body,hash FROM oc_ack WHERE id=?');
  // Mismo contrato de snapshot que el escritor, sin abrir su conexión de escritura.
  function storeFactory(_,base){
   check(source.prepare('SELECT name FROM oc_scope WHERE id=1').get()?.name===base);
   return {close(){},snapshot(){
    source.exec('BEGIN');
    return {close:()=>source.exec('ROLLBACK'),one(key){
     check(key===id);observe('oc_ack/'+key);
     const row=find.get(key),body=JSON.parse(row.body);
     check(body.operationId===key&&digest(body)===row.hash);
     return body;
    },read(p){
     check(allowed.has(p));observe(p);
     const rows=select.all(p,p+'/',p+'0');
     check(rows[0]?.path===p);
     let result=JSON.parse(rows[0].value);
     if(rows.length>1)check(rows[0].value==='{}');
     for(const row of rows.slice(1)){
      const keys=row.path.slice(p.length+1).split('/');
      check(keys.every(k=>k&&!['constructor','prototype','__proto__'].includes(k)));
      result=put(result,keys,JSON.parse(row.value));
     }
     if(p===slot)saved=JSON.parse(result);
     return result;
    }};
   }};
  }
  let saved;
  api=Point.open({kind,file,session,storeFactory});
  // La constancia externa fija el respaldo exacto antes de extraer la revisión.
  observe(slot);
  const first=JSON.parse(JSON.parse(source.prepare('SELECT value FROM oc_data WHERE path=?').get(slot).value));
  check(digest(first)===ack.backupHash&&first.review.id===id);
  check(same(api.resolve(first.review),ack)&&same(first,saved));
  validate(saved);
  copy=new DatabaseSync(':memory:');
  copy.exec('PRAGMA temp_store=MEMORY; CREATE TABLE restored(path TEXT PRIMARY KEY,body TEXT NOT NULL)');
  const add=copy.prepare('INSERT INTO restored VALUES(?,?)');
  for(const [p,v] of Object.entries(saved.old))add.run(p,JSON.stringify(v));
  copy.exec('PRAGMA query_only=ON');
  const point=copy.prepare('SELECT body FROM restored WHERE path=?');
  const read=p=>JSON.parse(point.get(p)?.body??'null');
  check(copy.prepare('PRAGMA integrity_check').get().integrity_check==='ok');
  check(same(Object.fromEntries(saved.row.paths.map(p=>[p,read(p)])),saved.old));
  checkpoint('verified');
  pinned();
  check(same(api.resolve(first.review),ack)&&same(saved,first));
  pinned();
  return Object.freeze({read,paths:Object.freeze([...saved.row.paths]),receipt:ack,close:()=>copy.close()});
 }catch{
  copy?.close();
  throw Error('F4_RESTORE_DENIED');
 }finally{api?.close();source?.close();}
}
module.exports={restore};
