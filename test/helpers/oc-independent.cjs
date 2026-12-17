'use strict';
// Laboratory only. A separate device has an explicit reference, never A's storage.
const a=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const fs=require('node:fs'),path=require('node:path');
const Authority=require('../../cotizador/purchase-receipt-authority-v4');
const Identity=require('../../cotizador/purchase-receipt-identity-v4');
const {get}=require('./purchase-order-receipt-persistence.fixture.cjs');
const Durable=require('./oc-durable-client.cjs');
const peer=dir=>path.join(dir,'device-B');
function handoff(dir,{operationId,orderKey},{eventHash,uid,databaseId,cutId}){
  fs.mkdirSync(peer(dir));
  const client=Durable.local(peer(dir),true);
  client.close();
  const db=new DatabaseSync(path.join(peer(dir),'client.sqlite'));
  try{
    db.exec('PRAGMA synchronous=FULL; CREATE TABLE ticket(id INTEGER PRIMARY KEY,body TEXT NOT NULL)');
    db.prepare('INSERT INTO ticket VALUES(1,?)').run(JSON.stringify({operationId,orderKey,eventHash,uid,databaseId,cutId}));
  }finally{db.close();}
}
function measure(db,stats){
  return {prepare(sql){
    const q=db.prepare(sql);
    return {get(...args){
      const row=q.get(...args);
      if(sql.startsWith('PRAGMA'))stats.checks++;
      else{
        stats.selects++;
        stats.bytes+=Buffer.byteLength(row?.body??'');
      }
      return row;
    }};
  }};
}
async function restore(db,client,ticket,session){
  const {uid,databaseId,cutId,operationId,orderKey,eventHash}=ticket;
  if(!session.allowed||databaseId!==Durable.base||session.databaseId!==databaseId||
    session.uid!==uid||session.cutId!==cutId)return false;
  const revision=()=>db.prepare('PRAGMA data_version').get().data_version;
  const rev=revision();
  const tree=JSON.parse(db.prepare('SELECT body FROM state WHERE id=1').get().body);
  await Authority.create({authenticatedActor:async()=>session.identity,readFresh:async p=>get(tree,p)})
    .authorize({uid,orderKey,operationId});
  const row=db.prepare(`SELECT a.body FROM ack a JOIN correlation c ON c.id=a.id
    WHERE c.id=? AND c.base=? AND c.uid=? AND c.oc=? AND c.cut=? AND c.event=?
    AND c.fp=json_extract(a.body,'$.fingerprint')`).get(operationId,databaseId,uid,orderKey,cutId,eventHash);
  if(!row||rev!==revision())return false;
  const ack=JSON.parse(row.body);
  if(ack.committed!==true||ack.operationId!==operationId||ack.actorUid!==uid||ack.cutId!==cutId)return false;
  const order=get(tree,'sisventas/ordenes/'+orderKey);
  const record=get(tree,Identity.path(operationId));
  const marker=get(tree,'sisventas/config/stockFlow');
  if(marker?.ready!==true||marker.schema!==1||marker.cutId!==cutId||record?.eventHash!==eventHash||
    record.actorUid!==uid||record.reversedBy)return false;
  Identity.verify({orderKey,operationId,order,record});
  const event=order.recepciones.find(e=>e.id===operationId);
  const products=[...new Set(event.items.map(i=>order.items[i.index].productoKey))];
  const value={schema:2,databaseId,uid,orderKey,operationId,cutId,stamp:event.ts,products,eventHash};
  const key='sv.oc.receipt.pending.v1:'+databaseId+':'+uid+':'+orderKey;
  const previous=client.pendingStorage.getItem(key);
  if(previous!==null)return require('node:util').isDeepStrictEqual(JSON.parse(previous),value);
  client.pendingStorage.setItem(key,JSON.stringify(value));
  return true;
}
const counters=()=>({reads:0,sends:0,selects:0,checks:0,bytes:0});
// Control only, after both clients have finished. Use the original adapter
// and the same conditional authority. No extra lookup of the SQLite ACK.
async function baseline(dir,db,session,pending,ok){
  const Adapter=require('../../js/core/purchase-order-receipt-adapter.v1');
  const Joint=require('../../js/core/v4/receipt-joint');
  const stats=counters();
  const sql=measure(db,stats);
  const tmp=fs.mkdtempSync(path.join(dir,'control-'));
  const control=Durable.local(tmp,true);
  const {orderKey,uid,operationId,cutId,databaseId}=JSON.parse(pending);
  const actor={uid},live=()=>session.allowed&&session.uid===uid&&session.cutId===cutId&&session.databaseId===databaseId;
  const forbid=()=>{stats.sends++;throw Error('no send');};
  const version=()=>sql.prepare('PRAGMA data_version').get().data_version;
  const readFresh=async p=>{
    const v=version();
    const tree=JSON.parse(sql.prepare('SELECT body FROM state WHERE id=1').get().body);
    await Authority.create({readFresh:async k=>get(tree,k),authenticatedActor:async()=>session.identity})
      .authorize({uid,orderKey,operationId});
    a.equal(version(),v);
    stats.reads++;
    return get(tree,p);
  };
  try{
    control.pendingStorage.setItem('sv.oc.receipt.pending.v1:'+databaseId+':'+uid+':'+orderKey,pending);
    const at=performance.now();
    const client=Adapter.create({...control,readFresh,capture:()=>actor,current:live,canReceive:live,operationId:forbid,
      ...Joint.client(forbid,q=>readFresh(Identity.path(q.operationId))).create({actor,current:live,cutId})});
    const result=await client.resolve(orderKey);
    stats.ms=performance.now()-at;
    a.equal(result.operationId,operationId);
    a.equal(result.status,ok?'committed':'unknown');
    a.equal(stats.sends,0);
    return stats;
  }finally{control.close();}
}
async function verify(t,dir,db,ok,kind){
  const peerDb=new DatabaseSync(path.join(peer(dir),'client.sqlite'));
  const server=new DatabaseSync(path.join(dir,'synthetic.sqlite'),{readOnly:true});
  const b=Durable.local(peer(dir));
  const session={uid:'actor',allowed:true,databaseId:Durable.base,cutId:'fixture-cut',
    identity:{uid:'actor',claims:{uid:'actor',svAccessVersion:8}}};
  const statB=counters(),statA=counters(),ref=counters();
  try{
    const raw=peerDb.prepare('SELECT body FROM ticket WHERE id=1').get().body;
    const ticket=JSON.parse(raw),{orderKey,operationId}=ticket;
    a.equal(b.pending(),undefined);
    a.equal((await Durable.reader(server,b,session,ref).resolve(orderKey)).status,'none');
    a.equal(ref.reads,0);
    for(const invalid of [{uid:'other'},{databaseId:'B'},{cutId:'other'},{allowed:false}])
      a.equal(await restore(server,b,ticket,{...session,...invalid}),false);
    await a.rejects(restore(server,b,ticket,{...session,identity:{uid:'other'}}),{code:'SV_PURCHASE_AUTH_CHANGED'});
    for(const invalid of [{eventHash:'0'.repeat(64)},{operationId:'other'},{orderKey:'other'}])
      a.equal(await restore(server,b,{...ticket,...invalid},session),false);
    a.equal(b.pending(),undefined);
    const start=performance.now();
    const measured=measure(server,statB);
    a.equal(await restore(measured,b,ticket,session),ok);
    if(ok){
      const r=await Durable.reader(measured,b,session,statB).resolve(orderKey);
      a.equal(r.operationId,operationId);
      a.equal(r.status,'committed');
      a.equal(r.recovered,true);
      a.equal(peerDb.prepare('DELETE FROM ticket WHERE id=1 AND body=?').run(raw).changes,1);
    }
    statB.ms=performance.now()-start;
    a.equal(b.pending(),undefined);
    a.equal(peerDb.prepare('SELECT body FROM ticket WHERE id=1').get()?.body,ok?undefined:raw);
    a.equal(server.prepare('SELECT total_changes() AS n').get().n,0);
    // Only now open A. B has completed without access to A's pending store.
    const original=Durable.local(dir);
    try{
      const pending=original.pending();
      a.equal(JSON.parse(pending).operationId,operationId);
      const at=performance.now();
      const left=Durable.reader(measure(db,statA),original,session,statA);
      const r=await left.resolve(orderKey);
      statA.ms=performance.now()-at;
      a.equal(r.status,ok?'committed':'unknown');
      a.equal(r.operationId,operationId);
      a.equal(original.pending(),ok?undefined:pending);
      if(ok){
        a.equal((await left.resolve(orderKey)).status,'none');
        a.equal((await Durable.reader(server,b,session,statB).resolve(orderKey)).status,'none');
      }
      a.equal(statA.sends+statB.sends+ref.sends,0);
      const joint=await baseline(dir,db,session,pending,ok);
      a.equal(statA.reads,joint.reads);
      a.equal(statA.selects,joint.selects+Number(ok));
      if(ok)a.equal(statB.selects,joint.selects+3);
      t.diagnostic(JSON.stringify({kind,ok,operationId,joint,ticketBytes:Buffer.byteLength(raw),
        pendingBytes:Buffer.byteLength(pending),statA,statB}));
    }finally{original.close();}
  }finally{b.close();server.close();peerDb.close();}
}
module.exports={handoff,verify};
