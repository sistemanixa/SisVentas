'use strict';
// Almacén privado de ensayo. Las tablas de originales y sus índices comparten transacción.
const {DatabaseSync}=require('node:sqlite');
const {randomUUID}=require('node:crypto');
const {parts,put,digest}=require('./labor-guard');
const {isDeepStrictEqual:same}=require('node:util');
const domains=['listas_materiales','ordenes_trabajo','ordenesTrabajo','agenda','ordenes','comisiones_generacion'];
const technical=['ventaFbKey','ventaKey','ventaGeneradaFbKey','ventaOrigenFbKey'];
const visible=['venta','ventaId','idVenta','nroVenta','numeroVenta','ventaNumero'];
const unique=['id','idOriginal','presupuestoFbKey','pptoFbKey'];
const projections=['sv_client_history','sv_client_accounts','sv_commercial_pages'];
const limit=262144;
function check(ok){
 if(!ok)throw Object.assign(Error('El corte comercial requiere revisión.'),{code:'SV_COMMERCIAL_STORAGE',statusCode:409});
}
function validKey(key){
 check(typeof key==='string'&&parts(key).length===1&&!['constructor','prototype','__proto__'].includes(key));
}
function plain(row){
 return row&&typeof row==='object'&&!Array.isArray(row)&&Object.getPrototypeOf(row)===Object.prototype;
}
const literals=fields=>fields.map(f=>"'"+f+"'").join(',');
function open({kind,originals,derived}){
 check(kind==='v4-fictional'&&plain(originals));
 const roots=[...domains,'ventas'];
 for(const name of roots)check(Object.hasOwn(originals,name)&&plain(originals[name]));
 const db=new DatabaseSync(':memory:'),generation=randomUUID();
 const stats={returnStatements:0,returnTokens:0,matched:0,pointStatements:0,pointKeys:0,absenceStatements:0,absenceKeys:0};
 const indexRow=`
  INSERT OR IGNORE INTO refs
  SELECT CASE WHEN NEW.domain='ventas' THEN CASE WHEN j.key IN ('id','idOriginal') THEN 'number' ELSE 'origin' END
              WHEN j.key IN (${literals(technical)}) THEN 'technical' ELSE 'visible' END,
         j.value,NEW.domain,NEW.id
    FROM json_each(NEW.body) j WHERE j.type='text' AND
    ((NEW.domain='ventas' AND j.key IN (${literals(unique)})) OR
     (NEW.domain<>'ventas' AND j.key IN (${literals([...technical,...visible])})));
 `;
 db.exec(`
  CREATE TABLE originals(domain TEXT,id TEXT,body TEXT NOT NULL,PRIMARY KEY(domain,id)) WITHOUT ROWID;
  CREATE TABLE refs(family TEXT,token TEXT,domain TEXT,id TEXT,
   PRIMARY KEY(family,token,domain,id)) WITHOUT ROWID;
  CREATE INDEX by_original ON refs(domain,id);
  CREATE TABLE commits(revision INTEGER PRIMARY KEY,patch TEXT NOT NULL);
  CREATE TABLE points(path TEXT PRIMARY KEY,body TEXT NOT NULL) WITHOUT ROWID;
  CREATE TRIGGER inserted AFTER INSERT ON originals BEGIN ${indexRow} END;
  CREATE TRIGGER changed AFTER UPDATE ON originals BEGIN
   DELETE FROM refs WHERE domain=OLD.domain AND id=OLD.id;
   ${indexRow}
  END;
  CREATE TRIGGER removed AFTER DELETE ON originals BEGIN
   DELETE FROM refs WHERE domain=OLD.domain AND id=OLD.id;
  END;
 `);
 const add=db.prepare('INSERT INTO originals VALUES(?,?,?)');
 const update=db.prepare('UPDATE originals SET body=? WHERE domain=? AND id=?');
 const remove=db.prepare('DELETE FROM originals WHERE domain=? AND id=?');
 const get=db.prepare('SELECT body FROM originals WHERE domain=? AND id=?');
 const point=db.prepare('INSERT INTO points VALUES(?,?)');
 function encode(row){
  check(plain(row));
  const body=JSON.stringify(row);
  check(same(JSON.parse(body),row));
  return body;
 }
 // Las proyecciones de conversión son un corte de sólo lectura, de un único uso.
 function loadPoints(path,row){
  if(path.split('/').length>=4)point.run(path,JSON.stringify(row));
  if(plain(row)||Array.isArray(row))for(const [k,v]of Object.entries(row)){
   validKey(k);loadPoints(path+'/'+k,v);
  }
 }
 try{
  db.exec('BEGIN');
  for(const domain of roots)for(const [id,row]of Object.entries(originals[domain])){
   validKey(id);add.run(domain,id,encode(row));
  }
  if(derived)for(const name of projections){
   check(plain(derived[name]?.v1));
   loadPoints(name+'/v1',derived[name].v1);
  }
  db.exec('COMMIT');
 }catch(e){db.close();throw e;}
 let revision=1;
 const coverage=()=>({generation,revision,schema:1,domains:[...domains]});
 function write(expected,patch,full){
  check(same(expected,coverage())&&plain(patch)&&Object.keys(patch).length);
  db.exec('BEGIN IMMEDIATE');
  try{
   for(const [path,value]of Object.entries(patch)){
    const [prefix,domain,id,...rest]=parts(path);
    if(full&&(prefix!=='sisventas'||!roots.includes(domain))){
     check(prefix!=='sisventas'||domain);
     continue;
    }
    check(prefix==='sisventas'&&roots.includes(domain)&&value!==undefined);
    validKey(id);rest.forEach(validKey);
    const before=get.get(domain,id);
    const next=rest.length?put(before?JSON.parse(before.body):{},rest,value):value;
    if(next===null)remove.run(domain,id);
    else if(before)update.run(encode(next),domain,id);
    else add.run(domain,id,encode(next));
   }
   if(full)db.prepare('INSERT INTO commits VALUES(?,?)').run(revision+1,encode(patch));
   db.exec('COMMIT');revision++;
   return coverage();
  }catch(e){db.exec('ROLLBACK');throw e;}
 }
 // CROSS JOIN fuerza búsquedas por la PK del índice desde los tokens solicitados.
 const sql=`SELECT DISTINCT r.domain,r.id,o.body
  FROM json_each(?) k CROSS JOIN refs r CROSS JOIN originals o
  WHERE r.family=json_extract(k.value,'$[0]') AND r.token=json_extract(k.value,'$[1]')
  AND o.domain=r.domain AND o.id=r.id`;
 const links=db.prepare(sql);
 const points=db.prepare('SELECT k.key AS i,p.body FROM json_each(?) k LEFT JOIN points p ON p.path=k.value');
 const absent=db.prepare(`SELECT k.key AS i,EXISTS(SELECT 1 FROM refs r
  WHERE r.family=json_extract(k.value,'$[0]') AND r.token=json_extract(k.value,'$[1]') AND r.domain='ventas') AS hit
  FROM json_each(?) k`);
 function request(keys,bytes){
  check(bytes===limit&&Array.isArray(keys)&&keys.length>0&&keys.length<=16);
  const json=JSON.stringify(keys);
  check(Buffer.byteLength(json)<=32768);
  return json;
 }
 function readReturnIndex(tokens,bytes){
  const input=request(tokens,bytes);
  for(const [family,value]of tokens)check(['technical','visible'].includes(family)&&typeof value==='string'&&value);
  const rows=[];
  let size=0;
  stats.returnStatements++;stats.returnTokens+=tokens.length;
  for(const {domain,id,body}of links.iterate(input)){
   size+=Buffer.byteLength(body)+Buffer.byteLength(id)+128;
   check(size<=bytes);
   rows.push({domain,id,row:JSON.parse(body)});
   stats.matched++;
  }
  const result={coverage:coverage(),rows,tokens,digest:digest(rows)};
  check(Buffer.byteLength(JSON.stringify(result))<=bytes);
  return result;
 }
 function queryConversionAbsence(keys,bytes){
  request(keys,bytes);
  check(keys.length===4);
  keys.forEach(([path,field,value],i)=>check(path==='sisventas/ventas'&&unique[i]===field&&
   typeof value==='string'&&value&&value===keys[i<2?0:2][2]));
  const pairs=[['number',keys[0][2]],['origin',keys[2][2]]];
  stats.absenceStatements++;stats.absenceKeys+=pairs.length;
  const results=absent.all(JSON.stringify(pairs));
  check(results.length===2&&results.every(row=>row.hit===0));
  return keys.map(key=>({key,value:null}));
 }
 function readConversionPoints(keys,bytes){
  const input=request(keys,bytes);
  check(derived&&revision===1);
  for(const path of keys){
   const names=parts(path);
   check(projections.includes(names[0])&&names[1]==='v1'&&names.length>=4);
  }
  stats.pointStatements++;stats.pointKeys+=keys.length;
  let size=0;
  const out=[];
  for(const {i,body}of points.iterate(input)){
   size+=Buffer.byteLength(body||'null')+Buffer.byteLength(keys[i])+32;
   check(size<=bytes);
   out.push({key:keys[i],value:body===null?null:JSON.parse(body)});
  }
  check(Buffer.byteLength(JSON.stringify(out))<=bytes);
  return out;
 }
 return Object.freeze({apply:(expected,patch)=>write(expected,patch,false),
  appendReturn:(expected,patch)=>write(expected,patch,true),
  confirmed:rev=>JSON.parse(db.prepare('SELECT patch FROM commits WHERE revision=?').get(rev)?.patch||'null'),
  coverage,readReturnIndex,queryConversionAbsence,
  ...(derived?{readConversionPoints}:{}),stats:()=>({...stats}),
  explain:()=>db.prepare('EXPLAIN QUERY PLAN '+sql).all('[]').map(row=>row.detail),
  close:()=>db.close()});
}
module.exports={open};
