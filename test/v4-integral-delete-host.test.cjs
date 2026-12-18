'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {scenario}=require('./helpers/integral-delete-scenario.cjs');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {digest}=require('../cotizador/labor-guard');
const Provider=require('../cotizador/local-admin-delete-sqlite-v4');
const {openIntegralHost}=require('../cotizador/local-admin-delete-host-v4');
test('baja integral · autoridad vigente, corte persistente, recuperación y respaldo',async t=>{
 const {originals,proof}=await scenario(t);
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'v4-integral-local-'));
 const actor={uid:'u',role:'admin',active:true,impersonating:false,permissionRevision:1,canDeleteSale:true,
  canDeleteOT:true,canDeleteClient:true,canReverseStock:true,canReversePurchase:true,canReversePayment:true};
 const session={uid:'u',authUid:'u',active:true,impersonating:false,permissionRevision:1};
 let available=true;
 const settings={mode:'v4-fictional',directory,authority:()=>actor,session:()=>session,
  settlementEvidence:(saleKey,ctx)=>available&&saleKey==='s'?{...proof,databaseId:ctx.databaseId,cutId:ctx.cutId}:null};
 const handles=[];
 async function open(options={}){
  const host=await openIntegralHost({...settings,...options});handles.push(host);return host;
 }
 t.after(()=>{for(const h of handles)h.close();fs.rmSync(directory,{recursive:true,force:true});});
 const host=await open({seed:{kind:'v4-fictional',originals}});
 const observer=await Provider.open(settings);handles.push(observer);
 const before=observer.inspect();
 const ref=({id,reviewHash})=>({id,reviewHash});
 const cancelled=ref(await host.preview('s'));
 a.equal(host.cancel(cancelled).status,'cancelled');
 a.equal((await host.confirm(cancelled)).status,'cancelled');
 const ticket=ref(await host.preview('s'));
 await a.rejects(host.confirm({...ticket,uid:'u'}),{reason:'input'});
 actor.canReverseStock=false;
 await a.rejects(host.confirm(ticket),{reason:'session'});
 await a.rejects(open(),{reason:'settlement-authority'});
 actor.canReverseStock=true;
 a.deepEqual(observer.inspect(),before);
 host.close();
 const second=await open();
 available=false;
 await a.rejects(second.confirm(ticket),{reason:'settlement-changed'});
 a.deepEqual(observer.inspect(),before);
 available=true;
 const parallel=ref(await second.preview('s'));
 await second.confirm(ticket); // El operador pierde el acuse y el ticket.
 second.close();
 available=false;
 const reload=await open();
 const [found]=reload.recover('s');
 a.deepEqual(found,{...ticket,status:'committed'});
 a.equal(reload.resolve(parallel).status,'stale');
 const ack=reload.resolve(ref(found)),after=observer.inspect();
 a.deepEqual(await reload.confirm(ticket),ack);
 a.equal(reload.backup(ticket).backupHash,ack.backupHash);
 a.deepEqual(reload.backup(ticket).evidence.refund,proof.refund);
 a.equal(after.raw['sisventas/ventas'].s,undefined);
 a.deepEqual(after.raw['sisventas/inventario_operativo'],before.raw['sisventas/inventario_operativo']);
 a.deepEqual(after.raw['sisventas/pagos'].otherPay,before.raw['sisventas/pagos'].otherPay);
 a.deepEqual(observer.inspect(),after);
 // Ninguna conexión previa, memoria del operador ni fuente de eventos en el hijo.
 for(const h of handles)h.close();
 // Ensayo de recuperación independiente. Sólo la bóveda y el recibo viajan al proceso aislado.
 const isolated=path.join(directory,'independent');
 fs.mkdirSync(isolated);
 const copy=path.join(isolated,'vault.sqlite');
 fs.copyFileSync(path.join(directory,'backups','vault.sqlite'),copy);
 const proofFile=fs.readFileSync(copy);
 const restoreCheck=require('node:child_process').execFileSync(process.execPath,['-e',`
  const {DatabaseSync}=require('node:sqlite');
  const a=require('node:assert/strict');
  const {project}=require(process.argv[1]);
  const {digest}=require(process.argv[2]);
  const receipt=JSON.parse(process.argv[3]);
  const db=new DatabaseSync('vault.sqlite',{readOnly:true});
  const {hash,...backup}=JSON.parse(db.prepare('SELECT body FROM backups WHERE id=?').get(receipt.id).body);
  db.close();
  a.equal(hash,receipt.backupHash);
  a.equal(digest(backup),hash);
  a.equal(backup.reviewHash,receipt.reviewHash);
  a.equal(backup.id,receipt.id);
  project(backup.raw).then(views=>process.stdout.write(JSON.stringify({originals:digest(backup.raw),views:digest(views)})));
 `,require.resolve('../cotizador/local-admin-delete-plan-v4'),require.resolve('../cotizador/labor-guard'),JSON.stringify(ack)],
 {cwd:isolated,encoding:'utf8',timeout:30000});
 a.deepEqual(JSON.parse(restoreCheck),{originals:digest(before.raw),views:digest(before.views)});
 a.deepEqual(fs.readFileSync(copy),proofFile);
 a.deepEqual(fs.readdirSync(isolated),['vault.sqlite']);
 const child=require('node:child_process').execFileSync(process.execPath,['-e',`
  const {openIntegralHost}=require('./cotizador/local-admin-delete-host-v4');
  const [directory,actor,session]=JSON.parse(process.argv[1]);
  openIntegralHost({mode:'v4-fictional',directory,authority:()=>actor,session:()=>session,
   settlementEvidence:()=>{throw Error('No consultar eventos vivos en recuperación');}
  }).then(host=>{
   const [{id,reviewHash}]=host.recover('s');
   const result=host.backup({id,reviewHash});
   host.close();
   process.stdout.write(JSON.stringify([result.id,result.receiptHash,result.backupHash]));
  }).catch(e=>{console.error(e);process.exitCode=1;});
 `,JSON.stringify([directory,actor,session])],{cwd:path.resolve(__dirname,'..'),encoding:'utf8'});
 a.deepEqual(JSON.parse(child),[ticket.id,ack.receiptHash,ack.backupHash]);
 const resumed=await open(),reader=await Provider.open(settings);handles.push(reader);
 actor.canReversePayment=false;
 a.throws(()=>resumed.backup(ticket),{reason:'session'});
 a.throws(()=>reader.status(ticket),{reason:'settlement-authority'});
 session.authUid='otro';
 await a.rejects(open(),{reason:'session'});
 session.authUid='u';actor.canReversePayment=true;
 const damaged=path.join(directory,'damaged');
 fs.mkdirSync(path.join(damaged,'backups'),{recursive:true});
 fs.copyFileSync(path.join(directory,'v4-synthetic.sqlite'),path.join(damaged,'v4-synthetic.sqlite'));
 // Bóveda ficticia vacía. No se modifica el original ni se desactivan sus protecciones.
 const vault=new (require('node:sqlite').DatabaseSync)(path.join(damaged,'backups','vault.sqlite'));
 vault.exec('CREATE TABLE backups(id TEXT PRIMARY KEY,body TEXT NOT NULL)');vault.close();
 const incomplete=await open({directory:damaged});
 a.throws(()=>incomplete.resolve(ticket),{reason:'missing'});
 await a.rejects(incomplete.confirm(ticket),{reason:'missing'});
 a.throws(()=>incomplete.recover('s'),{reason:'missing'});
});

test('F8 condicional · respaldo, revocación, competencia y recuperación sin repetir',async t=>{
 const {originals,proof}=await scenario(t);
 const {randomBytes,randomUUID}=require('node:crypto');
 const {laboratory,namespace}=require('../cotizador/admin-delete-emulator-v4');
 const {ticket}=require('../js/core/v4/admin-delete-controller');
 const rows=new Map(),hooks={};
 let seq=0;
 // El contrato usa ETag. Este doble sólo acepta llamadas internas y nunca abre un puerto.
 t.mock.method(globalThis,'fetch',async(url,init)=>{
  const endpoint=new URL(url);
  a.equal(endpoint.origin,'http://127.0.0.1:9876');
  const name=endpoint.pathname;
  const tag=()=>'"'+(rows.get(name)?.seq||0)+'"';
  if(init.method==='PUT'){
   if(name.endsWith('/state.json')&&hooks.before){
    const fn=hooks.before;delete hooks.before;await fn();
   }
   if(init.headers['if-match']!==tag())return new Response(null,{status:412});
   rows.set(name,{seq:++seq,text:init.body});
   if(name.endsWith('/state.json')&&hooks.lost){delete hooks.lost;throw Error('acuse perdido');}
  }else a.equal(init.method??'GET','GET');
  return new Response(rows.get(name)?.text||'null',{headers:{etag:tag()}});
 });
 const actor={uid:'u',role:'admin',impersonating:false,permissionRevision:1,canDeleteSale:true,canDeleteOT:true,
  canReversePayment:true,canReverseStock:true,canReversePurchase:true};
 let live=proof;
 const token=randomUUID(),options={mode:namespace,host:'127.0.0.1:9876',databaseId:randomUUID(),secret:randomBytes(32),
  authenticate:id=>id===token?actor:null,
  readSettlement:({databaseId,cutId})=>live&&({...live,databaseId,cutId})};
 const lab=laboratory(options);
 await lab.initialize({kind:'v4-fictional',originals},actor);
 const original=await lab.inspect();
 const send=(action,ref)=>lab.dispatch(token,action,ref);
 await a.rejects(send('preview',{target:{scope:'venta',saleKey:'s'},reverseSales:[]}),{code:'SV_SALE_DELETE_ACTIVITY'});
 await a.rejects(lab.prepareF8(token,'s'),{reason:'settlement-source'});
 await lab.refreshSettlement(token,'s');
 const cancelled=ticket(await lab.prepareF8(token,'s'));
 a.equal((await send('cancel',cancelled)).status,'cancelled');
 a.equal((await send('confirm',cancelled)).status,'cancelled');
 const first=ticket(await lab.prepareF8(token,'s'));
 actor.canReversePurchase=false;
 await a.rejects(send('confirm',first),{reason:'settlement-authority'});
 actor.canReversePurchase=true;
 live=null;
 await a.rejects(send('confirm',first),{reason:'settlement-changed'});
 live=proof;
 hooks.before=async()=>{live=null;await lab.refreshSettlement(token,'s');};
 a.equal((await send('confirm',first)).status,'stale');
 a.deepEqual((await lab.inspect()).raw,original.raw);
 live=proof;await lab.refreshSettlement(token,'s');
 const review=await lab.prepareF8(token,'s'),winner=ticket(review),other=ticket(await lab.prepareF8(token,'s'));
 a.equal(review.archive.net,0);
 hooks.lost=true;
 await a.rejects(send('confirm',winner),/acuse perdido/);
 const writes=seq;
 live=null;
 const reboot=laboratory({...options,readSettlement:undefined});
 const recovered=await reboot.recoverF8(token,'s');
 const ack=recovered.find(r=>r.status==='committed');
 a.equal(ack.id,winner.id);a.equal(recovered.filter(r=>r.status==='committed').length,1);
 a.deepEqual(await reboot.dispatch(token,'confirm',winner),ack);
 a.equal((await send('confirm',other)).status,'stale');
 a.equal(seq,writes);
 const state=await reboot.inspect();
 a.deepEqual(state.usedEvidence,['event1','event2','event3']);
 a.equal(state.raw['sisventas/ventas'].s,undefined);
 a.deepEqual(state.raw['sisventas/pagos'].otherPay,original.raw['sisventas/pagos'].otherPay);
 a.deepEqual(state.raw['sisventas/inventario_operativo'],original.raw['sisventas/inventario_operativo']);
 a.deepEqual((await reboot.rehearse(token,ack)).raw,original.raw);
 a.deepEqual(await reboot.inspect(),state);
 actor.canReversePayment=false;
 await a.rejects(reboot.recoverF8(token,'s'),{reason:'settlement-authority'});
 await a.rejects(send('backup',winner),{reason:'settlement-authority'});
 actor.canReversePayment=true;
 const vault=[...rows.keys()].find(k=>k.endsWith('/vault/'+winner.id+'.json'));
 rows.delete(vault);
 await a.rejects(send('backup',winner),{reason:'backup'});
 await a.rejects(send('confirm',winner),{reason:'backup'});
 a.deepEqual(await reboot.inspect(),state);
});
