'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const DB=require('./oc-integral-sqlite.cjs'),Store=require('../../cotizador/purchase-receipt-sqlite-v4');
const {digest}=require('../../cotizador/labor-guard'),{normalizeRtdb}=require('../../cotizador/payment-membership-index');
const {createLab}=require('./shared-rtdb-lab.cjs');
const sessionId='demo-pagos123',current=()=>({uid:'u',svAccessVersion:1});
const map=(obj,fn)=>Object.fromEntries(Object.entries(obj).map(([k,v])=>[k,fn(v)]));
const toText=k=>k.export({format:'pem',type:'spki'}),toKey=s=>crypto.createPublicKey(s);
function writer(t,dir,id){
 const file=path.join(dir,'archive.sqlite');
 DB.open(file,{}).close();
 const stores=[Store.open(file,DB.base),Store.open(file,DB.base)];
 const archiveHost=({publicKeys,preparationKeys})=>{
  const key=crypto.randomBytes(32);
  fs.writeFileSync(path.join(dir,'host.json'),JSON.stringify({key:key.toString('base64'),publicKeys:map(publicKeys,toText),
   preparationKeys:map(preparationKeys,toText)}),{flag:'wx',mode:0o600});
  return {mode:'new',sessionId,key};
 };
 function connection(store){
  return async(url,init)=>{
   const result=store.atomic(tx=>{
    const raw=tx.read('document'),prior=JSON.parse(raw),rev=prior?.revision??0;
    if(init.method!=='PUT')return Response.json(prior,{headers:{etag:JSON.stringify(String(rev))}});
    if(new Headers(init.headers).get('if-match')!==JSON.stringify(String(rev)))return Response.json(null,{status:412});
    const next=normalizeRtdb(JSON.parse(init.body));
    a.equal(next.revision,rev+1);
    const entry=next.archive?.[digest(id)];
    if(entry){
     a.equal(entry.revision,next.revision);
     a.deepEqual(JSON.parse(entry.backup),prior.data);
     tx.write('previousHash',digest(prior.data));
    }
    tx.write('document',JSON.stringify(next));
    tx.write('revision',next.revision);
    return entry?'cut':Response.json(next);
   });
   if(result==='cut')process.exit(76); // committed, before HTTP response and readback
   return result;
  };
 }
 return require('./f2-chain.cjs').run(t,...stores.map(connection),{archiveHost});
}
async function reopen(dir,id){
 const host=JSON.parse(fs.readFileSync(path.join(dir,'host.json')));
 const file=path.join(dir,'archive.sqlite'),db=DB.open(file);
 try{
  const revision=db.point('revision'),raw=db.point('document'),state=JSON.parse(raw);
  a.equal(revision,id==='receipt01'?5:8);
  const options={current,publicKeys:map(host.publicKeys,toKey),preparationKeys:map(host.preparationKeys,toKey),
   durable:{mode:'recover',key:Buffer.from(host.key,'base64'),revision,sessionId},
   request:async(url,init)=>{a.equal(init.method??'GET','GET');return Response.json(JSON.parse(db.point('document')),{headers:{etag:'"sealed"'}});}};
  const lab=createLab(options);
  for(const name of ['seed','commit','prepare','read'])a.equal(lab[name],undefined);
  const {receipt,backup}=await lab.recover(id);
  a.equal(digest(backup),db.point('previousHash'));
  a.deepEqual(receipt,state.data.sv_labor_receipts[state.archive[digest(id)].opId]);
  if(id==='receipt01'){
   const sale=backup.sisventas.ventas.s;
   a.equal(Object.hasOwn(sale,'costoTotal'),false);
   a.deepEqual([sale.items[0].qty,sale.items[0].costoUnitarioCompra,sale.items[0].costoTotalCompra],[2,20,40]);
  }
  const values=d=>[d.sisventas.inventario_operativo.p0.general,d.sisventas.ventas.s.costoTotal];
  a.deepEqual([values(backup),values(state.data)],id==='receipt01'?[[0,undefined],[2,44]]:[[2,44],[0,40]]);
  for(const data of [backup,state.data]){
   a.equal(data.sv_client_history.v1.state.ready,true);a.ok(data.sv_sale_financial_dependencies.v1.coverage);
  }
  await a.rejects(lab.recoverMany(revision,[id,id]),/ids/);
  await a.rejects(createLab({...options,durable:{...options.durable,revision:revision-1}}).recover(id),/version/);
  await a.rejects(createLab({...options,durable:{...options.durable,key:crypto.randomBytes(32)}}).recover(id),/seal/);
  const {receipt:r,annul:b}=options.publicKeys;
  await a.rejects(createLab({...options,publicKeys:{...options.publicKeys,receipt:b,annul:r}}).recover(id),/seal/);
  await a.rejects(createLab({...options,durable:{...options.durable,sessionId:'demo-different'}}).recover(id),/seal/);
  for(const field of ['backup','receipt']){
   const bad=structuredClone(state);bad.archive[digest(id)][field]='{}';
   await a.rejects(createLab({...options,request:async()=>Response.json(bad,{headers:{etag:'"bad"'}})}).recover(id),/seal/);
  }
  // Local consumer ledger only. Recovery remains repeatable, consumption is unique.
  const actor=current(),changed=createLab({...options,current:()=>({...actor})});
  actor.svAccessVersion++;
  await a.rejects(changed.recover(id),/session/);
  const store=Store.open(file,DB.base);
  try{
   const proof=digest([id,revision,receipt,backup]);
   const result=store.atomic(tx=>{
    a.equal(tx.read('document'),raw);a.equal(tx.read('revision'),revision);
    const prior=tx.one(id);
    if(prior){a.equal(prior.proof,proof);return 'already';}
    tx.insert({operationId:id,proof});return 'consumed';
   });
   a.equal(db.count(),1);a.equal(db.point('document'),raw);
   process.stdout.write(result);
  }finally{store.close();}
 }finally{db.close();}
}
const [, ,mode,dir,id]=process.argv;
if(mode==='write')require('node:test')('cut',t=>writer(t,dir,id));
else reopen(dir,id).catch(e=>{console.error(e);process.exitCode=1;});
