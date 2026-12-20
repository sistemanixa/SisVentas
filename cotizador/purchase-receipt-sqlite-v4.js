'use strict';
// Local isolated SQLite storage only. One file per trusted database identifier.
// WAL readers provide a stable snapshot without locking out a competing writer.
const {DatabaseSync}=require('node:sqlite');
const {digest}=require('./sale-financial-dependencies-model');
function ensure(ok){if(!ok)throw Error('Almacén de compras inconsistente');}
function open(file,databaseId){
 ensure(typeof databaseId==='string'&&databaseId.length>0);
 ensure(require('node:fs').statSync(file).isFile());
 const connect=(readOnly=false)=>{
  const db=new DatabaseSync(file,{readOnly});
  try{
   db.exec('PRAGMA synchronous=FULL');
   ensure(db.prepare('SELECT name FROM oc_scope WHERE id=1').get()?.name===databaseId);
   ensure(db.prepare('PRAGMA journal_mode').get().journal_mode==='wal');
   return db;
  }catch(e){db.close();throw e;}
 };
 const writer=connect();
 function reader(db){
  // Preserve the serialized order of source records. Some versions of the
  // account projection compare JSON text. Parent markers retain empty objects.
  const query=db.prepare('SELECT rowid,path,value FROM oc_data WHERE path=? UNION ALL SELECT rowid,path,value FROM oc_data WHERE path>=? AND path<? ORDER BY rowid');
  const ancestor=db.prepare("SELECT 1 AS invalid FROM oc_data WHERE path=? AND value<>'{}'");
  const find=db.prepare('SELECT body,hash FROM oc_ack WHERE id=?');
  function read(p){
   ensure(typeof p==='string'&&p&&!p.includes('//')&&!p.endsWith('/'));
   const rows=query.all(p,p+'/',p+'0');
   if(!rows.length){
    // A malformed parent is not proof of a missing child.
    for(let i=p.indexOf('/');i>0;i=p.indexOf('/',i+1))ensure(!ancestor.get(p.slice(0,i)));
    return null;
   }
   const tree={};
   for(const row of rows){
    const value=JSON.parse(row.value);
    if(row.path===p){if(rows.length===1)return value;ensure(row.value==='{}');continue;}
    const segments=row.path.slice(p.length+1).split('/');
    let obj=tree;
    for(const [i,segment] of segments.entries()){
     ensure(segment&&!['__proto__','prototype','constructor'].includes(segment));
     if(i===segments.length-1){
      ensure(!Object.hasOwn(obj,segment));
      obj[segment]=value;
     }else{
      if(!Object.hasOwn(obj,segment))obj[segment]={};
      ensure(obj[segment]&&Object.getPrototypeOf(obj[segment])===Object.prototype);
      obj=obj[segment];
     }
    }
   }
   return tree;
  }
  function one(id){
   const row=find.get(id);
   if(!row)return null;
   const ack=JSON.parse(row.body);
   ensure(ack.operationId===id&&row.hash===digest(ack));
   return ack;
  }
  // A pending batch is a veto. Never materialize its records to test absence.
  const pending=db.prepare("SELECT 1 FROM oc_data WHERE path=? OR (path>=? AND path<?) LIMIT 1");
  function hasPending(){
   const p='sv_purchase_pending';
   return !!pending.get(p,p+'/',p+'0');
  }
  const indexed=!!db.prepare("SELECT 1 FROM sqlite_master WHERE type='index' AND name='oc_material_sale' AND tbl_name='oc_data'").get();
  function materialKeys(field,value){
   ensure(indexed&&!ancestor.get('sisventas')&&!ancestor.get('sisventas/listas_materiales'));
   ensure(['ventaFbKey','ventaId'].includes(field)&&typeof value==='string'&&value.length>0);
   const rows=db.prepare("SELECT path FROM oc_data INDEXED BY oc_material_sale WHERE path GLOB 'sisventas/listas_materiales/*/venta*' AND value=? ORDER BY path").all(JSON.stringify(value));
   const keys=[];
   for(const {path} of rows){
    const parts=path.split('/');
    if(parts.length===4&&parts[3]===field)keys.push(parts[2]);
   }
   return keys;
  }
  // Verify signed search leaves without fetching other terms. The range
  // count tolerates up to 64 empty object markers left by SQLite deletes.
  // Reject a non-exact nonempty prefix, even if a
  // different operation merely added an unrelated entry under it.
  function exactSearch(path,expected){
   ensure(/^sv_(commercial_pages|client_accounts)\/v1\/search(ByStatus)?\/[^/]+$/.test(path));
   ensure(expected&&typeof expected==='object'&&Buffer.byteLength(JSON.stringify(expected))<=16384);
   const eq=db.prepare('SELECT 1 FROM oc_data WHERE path=? AND value=?');
   let n=0,leaves=0;
   function visit(p,v){
    const object=v!==null&&typeof v==='object'&&!Array.isArray(v);
    if(!object)leaves++;
    ensure(++n<=2048&&eq.get(p,object?'{}':JSON.stringify(v)));
    if(object)for(const [k,x] of Object.entries(v)){
     ensure(k&&!k.includes('/')&&!['__proto__','prototype','constructor'].includes(k));
     visit(p+'/'+k,x);
    }
   }
   visit(path,expected);
   const rows=db.prepare("SELECT COUNT(*) AS n, SUM(nonempty) AS leaves FROM (SELECT value<>'{}' AS nonempty FROM oc_data WHERE path>=? AND path<? LIMIT ?)").get(path+'/',path+'0',n+64);
   ensure(leaves>0&&rows.n<n+64&&rows.leaves===leaves);
   return n;
  }
  return {read,one,hasPending,exactSearch,materialKeys};
 }
 function snapshot(){
  const db=connect(true);
  try{
   db.exec('BEGIN');
   let closed=false;
   return {...reader(db),close(){if(!closed){closed=true;db.close();}}};
  }catch(e){db.close();throw e;}
 }
 const access=reader(writer),insert=writer.prepare('INSERT INTO oc_data(path,value) VALUES(?,?)');
 const remove=writer.prepare('DELETE FROM oc_data WHERE path=? OR (path>=? AND path<?)');
 const ackInsert=writer.prepare('INSERT INTO oc_ack VALUES(?,?,?)');
 const add=(p,value)=>ensure(insert.run(p,value).changes===1);
 const parent=writer.prepare('SELECT value FROM oc_data WHERE path=?');
 function put(p,value){
  if(value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length){
   add(p,'{}');
   for(const [k,v] of Object.entries(value)){
    ensure(k&&!k.includes('/')&&!['__proto__','prototype','constructor'].includes(k));
    put(p+'/'+k,v);
   }
  }else add(p,JSON.stringify(value));
 }
 function write(p,value){
  const parts=p.split('/');
  ensure(parts.every(k=>k&&!['__proto__','prototype','constructor'].includes(k)));
  for(let i=1;i<parts.length;i++){
   const prefix=parts.slice(0,i).join('/'),row=parent.get(prefix);
   if(row){
    ensure(row.value==='{}');
   }else if(value!==null){
    add(prefix,'{}');
   }
  }
  ensure(value!==undefined);
  remove.run(p,p+'/',p+'0');
  if(value!==null)put(p,value);
 }
 function atomic(fn){
  writer.exec('BEGIN IMMEDIATE');
  let active=true;
  const scoped=fn=>(...args)=>{ensure(active);return fn(...args);};
  try{
   const result=fn({read:scoped(access.read),one:scoped(access.one),hasPending:scoped(access.hasPending),exactSearch:scoped(access.exactSearch),
    materialKeys:scoped(access.materialKeys),write:scoped(write),
    insert:scoped(ack=>ensure(ackInsert.run(ack.operationId,JSON.stringify(ack),digest(ack)).changes===1))});
   active=false;
   ensure(!result?.then);
   writer.exec('COMMIT');
   return result;
  }catch(e){active=false;writer.exec('ROLLBACK');throw e;}
 }
 return Object.freeze({databaseId,snapshot,atomic,close:()=>writer.close()});
}
module.exports=Object.freeze({open});
