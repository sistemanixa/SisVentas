'use strict';
// Isolated decision test. Synthetic SQLite state only. No production provider.
const {test}=require('node:test');
const a=require('node:assert/strict');
const {isDeepStrictEqual:same}=require('node:util');
const {DatabaseSync}=require('node:sqlite');
const fs=require('node:fs'), path=require('node:path');
const {fixture,get,set}=require('./helpers/purchase-order-receipt-persistence.fixture.cjs');
const {capture}=require('./helpers/v4-oc-plan-measure.fixture.cjs');
const Consumer=require('../cotizador/purchase-receipt-internal-consumer-v4');
const Adapter=require('../js/core/purchase-order-receipt-adapter.v1');
const Projection=require('../js/core/purchase-order-sale-projection.v1');
const Joint=require('../js/core/v4/receipt-joint');
const Independent=require('./helpers/oc-independent.cjs');
const Durable=require('./helpers/oc-durable-client.cjs');
const conflict=()=>{throw Object.assign(Error('stale'),{code:'SV_OC_RECEIPT_CONFLICT'});};
const json=x=>JSON.parse(JSON.stringify(x));
function identity({operationId,actorUid,cutId,fingerprint}){
  return {operationId,actorUid,cutId,fingerprint};
}
function resolveExact(one,q){
  const saved=one(q.operationId);
  return saved&&same(identity(saved),identity(q))?saved:null;
}
async function trial(t,kind,mode,cut,durable){
  const {before,after,plan}=await capture(kind);
  const f=await fixture();
  if(kind==='linked'){
    const s=await require('./purchase-order-sale-projection.test.cjs').fixture();
    f.request={orderKey:s.orderKey,expectedRevision:s.order._svReadRevision||0,lines:s.lines};
  }
  const dir=cut?process.cwd():fs.mkdtempSync(path.join(require('node:os').tmpdir(),'oc-decision-'));
  const file=path.join(dir,'synthetic.sqlite');
  let db=new DatabaseSync(file);
  if(cut)db.exec('PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL');
  else t.after(()=>{try{db.close();}finally{fs.rmSync(dir,{recursive:true,force:true});}});
  db.exec('CREATE TABLE state(id INTEGER PRIMARY KEY, body TEXT NOT NULL); CREATE TABLE ack(id TEXT PRIMARY KEY, body TEXT NOT NULL)');
  db.prepare('INSERT INTO state VALUES(1,?)').run(JSON.stringify(before));
  const local=durable?Durable.local(dir,true):null;
  if(local)db.exec('CREATE TABLE correlation(id TEXT PRIMARY KEY,base TEXT,uid TEXT,oc TEXT,cut TEXT,event TEXT,fp TEXT)');
  const snapshot=()=>JSON.parse(db.prepare('SELECT body FROM state WHERE id=1').get().body);
  const independent=durable==='independent';
  const meter=()=>({reads:0,pointBytes:0,rowBytes:0});
  const metrics={client:meter(),consumer:meter()};
  let phase=metrics.client;
  const readFresh=async p=>{
    const tree=snapshot(),value=get(tree,p);
    if(independent){
      phase.reads++;
      phase.pointBytes+=Buffer.byteLength(JSON.stringify(value));
      phase.rowBytes+=Buffer.byteLength(JSON.stringify(tree));
    }
    return value;
  };
  const save=tree=>db.prepare('UPDATE state SET body=? WHERE id=1').run(JSON.stringify(tree));
  const one=id=>JSON.parse(db.prepare('SELECT body FROM ack WHERE id=?').get(id)?.body??'null');
  const expected=json(before);
  let calls=0,queries=0,applied=0,request,rolledBack=false;
  function decide(r){
    db.exec('BEGIN IMMEDIATE');
    try{
      const prior=one(r.operationId);
      if(prior){
        if(!same(identity(prior),identity(r)))conflict();
        db.exec('COMMIT');
        return prior;
      }
      const tree=snapshot();
      // The driver is private to this request and its initial snapshot.
      // Include derived destinations that the planner writes without reading.
      for(const [p,v] of Object.entries(r.preconditions))if(!same(get(tree,p),v))conflict();
      for(const p of Object.keys(r.patch))if(!same(get(tree,p),get(before,p)))conflict();
      if((mode==='expired'?r.expiresAt:f.options.now())>=r.expiresAt)conflict();
      for(const [p,v] of Object.entries(r.patch))set(tree,p,v);
      save(tree);
      if(mode==='fault')throw Error('fault before receipt');
      const ack={committed:true,...identity(r)};
      db.prepare('INSERT INTO ack VALUES(?,?)').run(r.operationId,JSON.stringify(ack));
      if(local)Durable.bind(db,r);
      if(cut==='before')stopAtCut(cut,db);
      db.exec('COMMIT');
      if(cut==='after')stopAtCut(cut,db);
      applied++;
      return ack;
    }catch(e){db.exec('ROLLBACK');rolledBack=true;throw e;}
  }
  const conditionalDriver={
    commit(r){
      calls++;
      request=r;
      const p=mode==='nested'?(kind==='linked'?'sisventas/pagos/pay':'sisventas/inventario_operativo/product'):
        mode==='role'?'sv_permisos/administrativo':
        mode==='origin'?Object.keys(r.preconditions).find(k=>k.startsWith('sv_purchase_receipt_origins/')&&r.preconditions[k]===null):
        mode==='derived'?Object.keys(r.patch).find(k=>!Object.hasOwn(r.preconditions,k)):null;
      if(p){
        set(expected,p,{...get(expected,p),concurrent:true});
        save(expected);
      }
      if(cut){
        a.equal(calls,1);
        a.deepEqual(r.preconditions,plan.preconditions);
        a.deepEqual(r.patch,plan.patch);
        // Test oracle and correlation key only. Never read these as an ACK.
        fs.writeFileSync('oracle.json',JSON.stringify({before,after,query:identity(r)}),{flag:'wx'});
      }
      if(local){
        const pending=JSON.parse(local.pending());
        a.equal(pending.operationId,r.operationId);
        a.equal(pending.schema,2);
      }
      if(independent)fs.writeFileSync('counts.json',JSON.stringify({...metrics,
        old:Object.keys(r.preconditions).length,targets:Object.keys(r.patch).length,calls}));
      decide(r);
      db.close();
      db=new DatabaseSync(file);
      throw Error('lost ACK');
    },
    resolve(q){
      queries++;
      return resolveExact(one,q);
    }
  };
  const consumer=Consumer.create({Adapter,Projection,Joint,conditionalDriver,readFresh,now:f.options.now,
    authenticatedActor:async()=>({uid:'actor',claims:{uid:'actor',svAccessVersion:8}})});
  let failure;
  const port=Joint.client(body=>{
    if(independent){
      Independent.handoff(dir,body,JSON.parse(local.pending()));
      phase=metrics.consumer;
    }
    return consumer.confirm(body).catch(e=>{failure=e.code;throw e;});
  }).create({current:()=>true,actor:f.options.capture(),cutId:'fixture-cut'});
  const client=Adapter.create({...f.options,...local,readFresh,...port,projectSale:Projection.create()});
  const attempt=client.commit(await client.prepare(f.request));
  if(mode==='lost')a.equal((await attempt).status,'committed');
  else await a.rejects(attempt);
  a.equal(calls,1);
  a.deepEqual(request.preconditions,plan.preconditions);
  a.deepEqual(request.patch,plan.patch);
  a.equal(queries,['lost','fault'].includes(mode)?1:0);
  if(mode!=='lost'){
    a.ok(rolledBack);
    a.equal(failure,mode==='fault'?'SV_OC_RECEIPT_UNCONFIRMED':'SV_OC_RECEIPT_CONFLICT');
    a.equal(one(request.operationId),null);
    a.equal(applied,0);
    a.deepEqual(snapshot(),expected);
    return;
  }
  a.deepEqual(snapshot(),json(after));
  a.equal(snapshot().sisventas.inventario_operativo.product.general,11);
  if(kind==='linked'){
    const v=snapshot().sisventas.ventas.sale;
    a.equal(v.items[0].costoTotalCompra,16);
    a.equal(v.comisionTotal,8);
    a.deepEqual(v.pagos,before.sisventas.ventas.sale.pagos);
  }
  a.equal(queries,1);
  a.deepEqual(decide(request),one(request.operationId));
  for(const k of ['actorUid','cutId','fingerprint']){
    const other={...request,[k]:'other'};
    a.equal(conditionalDriver.resolve(other),null);
    a.throws(()=>decide(other),{code:'SV_OC_RECEIPT_CONFLICT'});
  }
  a.equal(applied,1);
  a.deepEqual(snapshot(),json(after));
}
function stopAtCut(cut,db){
  a.equal(db.isTransaction,cut==='before');
  process.send({cut,pid:process.pid});
  // No DB close, catch, rollback or normal exit before the parent kills this child.
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,20000);
  throw Error('missing termination');
}

async function recover(t,dir,db,ok,mode){
  const client=Durable.local(dir);
  try{
    const raw=client.pending();
    const {orderKey,operationId}=JSON.parse(raw);
    const stats={sends:0,reads:0};
    const session={uid:'actor',databaseId:Durable.base,cutId:'fixture-cut',allowed:true,
      identity:{uid:'actor',claims:{uid:'actor',svAccessVersion:8}}};
    const read=(overrides={})=>Durable.reader(db,client,{...session,...overrides},stats).resolve(orderKey);
    for(const invalid of [{uid:'other'},{databaseId:'synthetic-B'}]){
      a.equal((await read(invalid)).status,'none');
    }
    await a.rejects(read({allowed:false}),{code:'SV_OC_RECEIPT_SESSION'});
    a.equal(stats.reads,0);
    for(const identity of [{uid:'other',claims:{uid:'other'}},{uid:'actor',claims:{uid:'actor',svAccessVersion:7}}]){
      await a.rejects(read({identity}),{code:'SV_PURCHASE_AUTH_CHANGED'});
    }
    a.equal((await read({cutId:'other'})).status,'unknown');
    a.equal(client.pending(),raw);
    a.equal(db.prepare('SELECT COUNT(*) AS n FROM correlation').get().n,Number(ok));
    if(mode==='replacement'){
      const competitor=new DatabaseSync(path.join(dir,'client.sqlite'));
      try{
        const newer=JSON.stringify({...JSON.parse(raw),operationId:'another-attempt'});
        const remove=client.pendingStorage.removeItem;
        client.pendingStorage.removeItem=k=>{
          // Swap after the adapter's last lookup and before the conditional DELETE.
          a.equal(competitor.prepare('UPDATE pending SET v=? WHERE k=? AND v=?').run(newer,k,raw).changes,1);
          remove(k);
        };
        await a.rejects(read(),{code:'SV_OC_RECEIPT_CLEANUP_REQUIRED',operationId,committed:true});
        a.equal(client.pending(),newer);
        a.equal(stats.sends,0);
        t.diagnostic(JSON.stringify({operationId,replacementPreserved:true,...stats}));
        return;
      }finally{competitor.close();}
    }
    if(mode==='race'){
      const other=Durable.local(dir);
      const second=new DatabaseSync(path.join(dir,'synthetic.sqlite'),{readOnly:true});
      try{
        let release,arrivals=0;
        const gate=new Promise(resolve=>{release=resolve;});
        const rendezvous=async()=>{if(++arrivals===2)release();await gate;};
        const left=Durable.reader(db,client,session,stats,rendezvous);
        const right=Durable.reader(second,other,structuredClone(session),stats,rendezvous);
        const both=await Promise.all([left.resolve(orderKey),right.resolve(orderKey)]);
        a.equal(arrivals,2);
        for(const r of both){
          a.equal(r.operationId,operationId);
          a.equal(r.status,'committed');
          a.equal(r.recovered,true);
        }
        a.equal((await left.resolve(orderKey)).status,'none');
        a.equal((await right.resolve(orderKey)).status,'none');
        a.equal(second.prepare('SELECT total_changes() AS n').get().n,0);
        a.equal(client.pending(),undefined);
        a.equal(stats.sends,0);
        t.diagnostic(JSON.stringify({operationId,arrivals,confirmed:both.length,...stats}));
        return;
      }finally{second.close();other.close();}
    }
    if(mode==='negative'){
      // Separate fixture connection simulates revocation and damaged evidence.
      const admin=new DatabaseSync(path.join(dir,'synthetic.sqlite'));
      try{
        const original=admin.prepare('SELECT body FROM state WHERE id=1').get().body;
        const revoked=JSON.parse(original);
        revoked.sv_permisos.administrativo.acciones.ordenes.registrarRecepcion=false;
        const change=admin.prepare('UPDATE state SET body=? WHERE id=1');
        change.run(JSON.stringify(revoked));
        await a.rejects(read(),{code:'SV_PURCHASE_AUTH_CHANGED'});
        a.equal(client.pending(),raw);
        change.run(original);
        const swap=admin.prepare('UPDATE correlation SET fp=? WHERE id=?');
        const fp=admin.prepare('SELECT fp FROM correlation WHERE id=?').get(operationId).fp;
        swap.run('wrong',operationId);
        a.equal((await read()).status,'unknown');
        a.equal(client.pending(),raw);
        swap.run(fp,operationId);
        const revokedAtEnd=Durable.reader(db,client,session,stats,async()=>{
          change.run(JSON.stringify(revoked));
        });
        a.equal((await revokedAtEnd.resolve(orderKey)).status,'unknown');
        a.equal(client.pending(),raw);
        change.run(original);
      }finally{admin.close();}
    }
    const result=await read();
    a.equal(result.operationId,operationId);
    a.equal(result.status,ok?'committed':'unknown');
    if(ok){
      a.equal(result.recovered,true);
      a.equal((await read()).status,'none');
    }
    a.equal(client.pending(),ok?undefined:raw);
    a.equal(stats.sends,0);
    t.diagnostic(JSON.stringify({operationId,status:result.status,...stats}));
  }finally{client.close();}
}

async function restart(t,kind,cut,durable=''){
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'joint-cut-'));
  const env={...process.env};
  delete env.NODE_TEST_CONTEXT;
  const child=require('node:child_process').fork(__filename,['oc-cut',kind,cut,durable],{
    cwd:dir,env,execArgv:[],stdio:['ignore','ignore','inherit','ipc']
  });
  const exit=require('node:events').once(child,'exit');
  const timer=setTimeout(()=>child.kill('SIGKILL'),30000);
  let marker;
  child.once('message',m=>{marker=m;child.kill('SIGKILL');});
  try{
    const [code,signal]=await exit;
    a.deepEqual(marker,{cut,pid:child.pid});
    a.notEqual(child.pid,process.pid);
    a.equal(code,null);
    a.equal(signal,'SIGKILL');
    const {before,after,query}=JSON.parse(fs.readFileSync(path.join(dir,'oracle.json'),'utf8'));
    const file=path.join(dir,'synthetic.sqlite');
    const journal=fs.existsSync(file+'-journal');
    a.equal(journal,cut==='before');
    const db=new DatabaseSync(file);
    try{
      db.exec('PRAGMA query_only=ON');
      a.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
      const tree=JSON.parse(db.prepare('SELECT body FROM state WHERE id=1').get().body);
      const one=id=>JSON.parse(db.prepare('SELECT body FROM ack WHERE id=?').get(id)?.body??'null');
      const ok=cut==='after';
      a.deepEqual(tree,ok?after:before);
      a.equal(tree.sisventas.inventario_operativo.product.general,ok?11:10);
      a.equal(db.prepare('SELECT COUNT(*) AS n FROM ack').get().n,Number(ok));
      if(durable){
        fs.unlinkSync(path.join(dir,'oracle.json'));
        if(durable==='independent'){
          const counts=JSON.parse(fs.readFileSync(path.join(dir,'counts.json'),'utf8'));
          a.equal(counts.calls,1);
          t.diagnostic(JSON.stringify({kind,ok,...counts}));
          await Independent.verify(t,dir,db,ok,kind);
        }else await recover(t,dir,db,ok,durable);
        a.deepEqual(JSON.parse(db.prepare('SELECT body FROM state WHERE id=1').get().body),tree);
      }
      for(let i=0;i<2;i++)a.deepEqual(resolveExact(one,query),ok?{committed:true,...query}:null);
      for(const k of Object.keys(query))a.equal(resolveExact(one,{...query,[k]:'other'}),null);
      a.equal(db.prepare('SELECT total_changes() AS n').get().n,0);
      t.diagnostic(JSON.stringify({kind,cut,writer:child.pid,reader:process.pid,signal,journal,
        stock:tree.sisventas.inventario_operativo.product.general,ack:Number(ok),readerWrites:0}));
    }finally{db.close();}
  }finally{
    clearTimeout(timer);
    fs.rmSync(dir,{recursive:true,force:true,maxRetries:3});
  }
}

if(require.main===module&&process.send&&process.argv[2]==='oc-cut'){
  trial(null,process.argv[3],'lost',process.argv[4],process.argv[5]).catch(e=>{console.error(e);process.exitCode=1;});
}else for(const kind of ['standalone','linked']){
  for(const mode of ['negative','race','replacement']){
    test('Joint durable '+mode+' '+kind,t=>restart(t,kind,'after',mode));
  }
  for(const cut of ['before','after']){
    test('Joint independent '+kind+' '+cut,t=>restart(t,kind,cut,'independent'));
    test('Joint durable restart '+kind+' '+cut,t=>restart(t,kind,cut,'client'));
    test('Joint process cut '+kind+' '+cut,t=>restart(t,kind,cut));
  }
  for(const mode of ['lost','nested','origin','role','expired','fault',...(kind==='linked'?['derived']:[])]){
    test('SQLite Joint '+kind+' '+mode,t=>trial(t,kind,mode));
  }
}
