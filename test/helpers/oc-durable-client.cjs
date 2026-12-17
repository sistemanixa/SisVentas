'use strict';
// Synthetic Joint provider. The two files represent distinct trust domains.
const {DatabaseSync}=require('node:sqlite');
const path=require('node:path');
const Authority=require('../../cotizador/purchase-receipt-authority-v4');
const Identity=require('../../cotizador/purchase-receipt-identity-v4');
const Adapter=require('../../js/core/purchase-order-receipt-adapter.v1');
const Joint=require('../../js/core/v4/receipt-joint');
const {get}=require('./purchase-order-receipt-persistence.fixture.cjs');
const base='synthetic-A';
function local(dir,create=false){
  const db=new DatabaseSync(path.join(dir,'client.sqlite'));
  if(create)db.exec('PRAGMA synchronous=FULL; CREATE TABLE pending(k TEXT PRIMARY KEY,v TEXT NOT NULL)');
  const observed=new Map();
  const pendingStorage={
    getItem(k){
      const v=db.prepare('SELECT v FROM pending WHERE k=?').get(k)?.v??null;
      observed.set(k,v);
      return v;
    },
    setItem(k,v){db.prepare('INSERT INTO pending VALUES(?,?)').run(k,v);},
    removeItem(k){
      const v=observed.get(k);
      if(!v)throw Error('missing pending');
      db.prepare('DELETE FROM pending WHERE k=? AND v=?').run(k,v);
    }
  };
  return {pendingStorage,databaseId:base,close:()=>db.close(),
    pending:()=>db.prepare('SELECT v FROM pending').get()?.v};
}
function bind(db,r){
  const origin=r.patch[Identity.path(r.operationId)];
  if(!origin||origin.actorUid!==r.actorUid||origin.orderKey!==r.orderKey)throw Error('origin');
  db.prepare('INSERT INTO correlation VALUES(?,?,?,?,?,?,?)').run(
    r.operationId,base,r.actorUid,r.orderKey,r.cutId,origin.eventHash,r.fingerprint);
}
function reader(db,client,session,stats,beforeMarker){
  const {uid,databaseId,cutId}=session;
  const actor={uid};
  const live=()=>session.uid===uid&&session.databaseId===databaseId&&session.cutId===cutId&&session.allowed===true;
  const revision=()=>db.prepare('PRAGMA data_version').get().data_version;
  const snapshot=()=>JSON.parse(db.prepare('SELECT body FROM state WHERE id=1').get().body);
  const forbid=()=>{stats.sends++;throw Error('no resend');};
  async function resolve(orderKey){
    let intent;
    return Adapter.create({
      ...Joint.client(forbid,async q=>{
        if(q.operationId!==intent.operationId||q.uid!==uid||q.orderKey!==orderKey||q.cutId!==cutId)return;
        const origin=await readFresh(Identity.path(q.operationId));
        const ack=db.prepare('SELECT a.body FROM ack a JOIN correlation c ON a.id=c.id WHERE c.id=? AND c.base=? AND c.uid=? AND c.oc=? AND c.cut=? AND c.event=? AND c.fp=json_extract(a.body,\'$.fingerprint\')')
          .get(q.operationId,databaseId,uid,orderKey,cutId,intent.eventHash);
        if(!ack)return;
        const record=JSON.parse(ack.body);
        if(record.committed!==true||record.operationId!==q.operationId||record.actorUid!==uid||record.cutId!==cutId)return;
        return origin;
      }).create({actor,current:live,cutId}),
      databaseId,pendingStorage:client.pendingStorage,capture:()=>actor,current:live,
      canReceive:live,operationId:forbid,readFresh
    }).resolve(orderKey);
    async function readFresh(p){
      if(!live()||databaseId!==base)throw Error('scope');
      if(!intent){
        const raw=client.pendingStorage.getItem('sv.oc.receipt.pending.v1:'+databaseId+':'+uid+':'+orderKey);
        if(!raw)throw Error('pending');
        intent=JSON.parse(raw);
      }
      if(beforeMarker&&p==='sisventas/config/stockFlow')await beforeMarker();
      stats.reads++;
      const version=revision();
      const tree=snapshot();
      const auth=Authority.create({readFresh:async k=>get(tree,k),authenticatedActor:async()=>session.identity});
      await auth.authorize({uid,orderKey,operationId:intent.operationId});
      if(!live()||revision()!==version)throw Error('session or snapshot changed');
      return get(tree,p);
    }
  }

  return {resolve};
}
module.exports={local,bind,reader,base};
