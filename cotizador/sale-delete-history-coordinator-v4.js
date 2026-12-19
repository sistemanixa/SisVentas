'use strict';
// Exclusivo de laboratorio C3. Importación única del corte ficticio ya confirmado.
const {DatabaseSync}=require('node:sqlite');
const {randomUUID}=require('node:crypto');
const {digest}=require('./labor-guard');
const I=require('./payment-membership-index');
const H=require('./sale-payment-history-projection');
const check=x=>{if(!x)throw Error('Corte de baja incompatible');};
const same=(x,y)=>I.canonical(I.normalizeRtdb(x))===I.canonical(I.normalizeRtdb(y));
function authorize(s,user){
 const p=s.permissions;
 check(user?.uid==='u'&&user.sessionId&&user.version==='lab-v1'&&user.active===true&&
  user.permissionRevision===1&&p.indiceRevision===1&&p.indiceVersion===2&&
  s.profile.activo===true&&s.profile.rol==='admin'&&s.reset.required===false&&
  s.reset.version===user.version&&p.indiceModulos.venta===true&&p.indiceModulos.soporte===true&&
  p.acciones.ventas.eliminar===true&&p.acciones.soporte.eliminar===true&&s.guard===null);
 return digest(user);
}
function rebuild(s,previous){
 const {command:c,removal:r,receipt:a,last:b,original,sales,payments,index}=s;
 const k=c.targetKey;
 check(c.mode==='detach-sale'&&c.id!==r.id&&r.mode===undefined&&r.reclamoKey===c.reclamoKey&&
  c.targetHash===digest(original)&&!Object.hasOwn(sales,k)&&s.claim===null&&s.event===null);
 for(const [cmd,row] of [[c,a],[r,b]])check(row.actorUid==='u'&&row.digest===digest(cmd)&&
  row.result.ok===true&&row.result.committed===true&&row.result.reclamoKey===c.reclamoKey);
 check(a.result.detachedKind==='sale'&&a.result.targetKey===k&&a.result.ventaKey===k&&b.result.ventaKey===null);
 const proof=a.result.evidenciaOTRetirada;
 check(proof?.length===1&&proof[0].otKey===original.otId&&s.order===null&&
  proof[0].checklist.sha256===digest(s.checklist)&&proof[0].checklist.revision===s.checklist.revision);
 const rev=previous.coverage.revision;
 check(Number.isSafeInteger(rev)&&rev>0);
 const expected=H.prepare({sales:{...sales,[k]:original},payments,index,
  previous:{coverage:{...previous.coverage,revision:rev-1}}})[H.ROOT];
 expected.current[k].complete=false;
 check(same(previous,expected)&&expected.records[k].paymentHistory.count===0);
 const next=H.prepare({sales,payments,index,previous})[H.ROOT];
 check(next.coverage.revision===rev+1);
 for(const key of Object.keys(sales))check(same(next.records[key],{...previous.records[key],revision:rev+1}));
 return next;
}
function open({directory,mode,current,seed,checkpoint=()=>{}}){
 check(mode==='fictional-c3'&&typeof current==='function');
 const path=require('node:path').join(directory,'sale-delete-history.sqlite');
 const fs=require('node:fs');
 if(seed)fs.closeSync(fs.openSync(path,'wx'));
 else check(fs.existsSync(path));
 const db=new DatabaseSync(path,{readOnly:false,timeout:0});
 function atomic(fn){
  db.exec('BEGIN IMMEDIATE');
  try{const out=fn();db.exec('COMMIT');return out;}
  catch(e){db.exec('ROLLBACK');throw e;}
 }
 try{
  db.exec('PRAGMA synchronous=FULL; PRAGMA busy_timeout=0');
  if(seed)atomic(()=>{
   const {previous,...source}=seed;
   authorize(source,current());
   db.exec('CREATE TABLE cut(id TEXT PRIMARY KEY, rev INTEGER, source TEXT, history TEXT); CREATE TABLE journal(id TEXT PRIMARY KEY,ticket TEXT,receipt TEXT)');
   db.prepare('INSERT INTO cut VALUES(?,?,?,?)').run(randomUUID(),previous.coverage.revision,JSON.stringify(source),JSON.stringify(previous));
  });
 }catch(e){db.close();throw e;}
 function read(){
  const row=db.prepare('SELECT * FROM cut').get();
  const source=JSON.parse(row.source),history=JSON.parse(row.history);
  check(row.rev===history.coverage.revision);
  return {...row,source,history,actor:authorize(source,current())};
 }
 function plan(row,id){
  const next=rebuild(row.source,row.history);
  return {next,ticket:{id,cut:row.id,revision:row.rev,actor:row.actor,source:digest(row.source),
   before:digest(row.history),after:digest(next),operation:row.source.command.id}};
 }
 function find(row,t){
  const entry=db.prepare('SELECT * FROM journal WHERE id=?').get(t.id);
  check(entry&&digest(JSON.parse(entry.ticket))===digest(t)&&row.actor===t.actor&&row.id===t.cut&&digest(row.source)===t.source);
  if(!entry.receipt)return null;
  const result=JSON.parse(entry.receipt);
  check(row.rev===t.revision+1&&digest(row.history)===t.after&&digest(result)===digest({...t,committed:true,newRevision:row.rev}));
  return result;
 }
 return {
  prepare:()=>atomic(()=>{
   const {ticket}=plan(read(),randomUUID());
   db.prepare('INSERT INTO journal VALUES(?,?,NULL)').run(ticket.id,JSON.stringify(ticket));
   return ticket;
  }),
  confirm:ticket=>{
   const t=structuredClone(ticket);
   const result=atomic(()=>{
    const row=read(),prior=find(row,t);
    if(prior)return {receipt:prior};
    check(row.rev===t.revision);
    const planned=plan(row,t.id);
    check(digest(planned.ticket)===digest(t));
    const receipt={...t,committed:true,newRevision:row.rev+1};
    check(db.prepare('UPDATE cut SET history=?,rev=rev+1 WHERE id=? AND rev=?').run(JSON.stringify(planned.next),row.id,row.rev).changes===1);
    check(db.prepare('UPDATE journal SET receipt=? WHERE id=? AND receipt IS NULL').run(JSON.stringify(receipt),t.id).changes===1);
    checkpoint('staged');
    check(authorize(row.source,current())===t.actor);
    return {receipt,written:true};
   });
   if(result.written)checkpoint('committed');
   return result.receipt;
  },
  recover:t=>atomic(()=>find(read(),t)),
  inspect:()=>atomic(read),
  close:()=>db.close()
 };
}
module.exports={open};
