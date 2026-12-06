'use strict';
const {Worker}=require('node:worker_threads');
const path=require('node:path');

const MAX_AUTH_BYTES=60000;
const MAX_PATCH_BYTES=8*1024*1024;
const UNKNOWN=Object.freeze({status:'unknown',started:true});
const plain=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const id=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(value);
const oauth=value=>typeof value==='string'&&/^[A-Za-z0-9._~+/-]+=*$/.test(value);
function fail(started){
 return Object.assign(Error(started?'No se confirmó la eliminación. Consultá el mismo intento antes de volver a actuar.':'No se pudo iniciar el transporte limitado.'),{
  code:'SV_LABOR_COMMIT_UNCONFIRMED',statusCode:503,started
 });
}

function destination(databaseURL){
 const url=new URL(databaseURL);
 const loopback=url.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(url.hostname);
 if(url.username||url.password||url.hash||url.pathname!=='/'||!loopback&&url.protocol!=='https:'||
    !loopback&&url.search||loopback&&(!url.port||[...url.searchParams.keys()].join(',')!=='ns'||
    !/^demo-[A-Za-z0-9_-]{1,120}$/.test(url.searchParams.get('ns')||'')))throw TypeError('Destino SDK inválido.');
 const configuredEmulator=process.env.FIREBASE_DATABASE_EMULATOR_HOST;
 if(configuredEmulator&&(!loopback||configuredEmulator!==url.host))throw TypeError('El destino del emulador SDK no coincide.');
 url.protocol=loopback?'ws:':'wss:';
 return {databaseURL:url.href,loopback,configuredEmulator};
}

function encode(value,limit){
 const serialized=JSON.stringify(value);
 if(typeof serialized!=='string'||Buffer.byteLength(serialized)>limit)throw fail(false);
 return JSON.parse(serialized);
}

function matchesReceipt(value,lease){
 return plain(value)&&value.actorUid===lease.actorUid&&value.digest===lease.digest&&value.fence===lease.fence&&
  Number.isSafeInteger(value.confirmedAt)&&value.confirmedAt>0;
}

function bounded(task,ms,started){
 let timer;
 return Promise.race([
  Promise.resolve().then(task),
  new Promise((_,reject)=>{timer=setTimeout(()=>reject(fail(started)),ms);})
 ]).finally(()=>clearTimeout(timer));
}

function classifyReply(message){
 if(!plain(message))return UNKNOWN;
 if(message.status==='ack'&&message.started===true)return {status:'ack',started:true};
 if(message.status==='no-send'&&message.started===false)return {status:'no-send',started:false};
 return UNKNOWN;
}

function watchWorker(worker,ms){
 let timer;
 return new Promise(resolve=>{
  const settle=value=>resolve(value);
  worker.once('message',message=>settle(classifyReply(message)));
  worker.once('error',()=>settle(UNKNOWN));
  worker.once('exit',()=>settle(UNKNOWN));
  timer=setTimeout(()=>settle(UNKNOWN),ms);
 }).finally(()=>clearTimeout(timer));
}

function create({databaseURL,accessToken,WorkerClass=Worker,workerPath=path.join(__dirname,'ot-delete-stock-sdk-worker.js'),now=Date.now,requestMs=20000,receiptMs=2000}){
 const target=destination(databaseURL);
 if(typeof accessToken!=='function'||!Number.isInteger(requestMs)||requestMs<1||requestMs>20000||
    !Number.isInteger(receiptMs)||receiptMs<1||receiptMs>20000)throw TypeError('Plazo o credencial SDK inválida.');

 async function commit({patch,override,lease,readReceipt}){
  const token=override?.token;
  if(!plain(patch)||!plain(override)||Object.keys(override).sort().join('|')!=='token|uid'||!plain(token)||
     !id(lease?.opId)||!id(lease.actorUid)||override.uid!==lease.actorUid||
     token.svOTDeleteStockVersion!==1||token.mode!=='commit'||token.opId!==lease.opId||
     token.fence==null||token.fence!==lease.fence||!(/^[a-f0-9]{64}$/.test(lease.digest||''))||token.digest!==lease.digest||
     !Number.isSafeInteger(lease.expiresAt)||lease.expiresAt<=now()||typeof readReceipt!=='function')throw fail(false);

  const identity={opId:lease.opId,actorUid:lease.actorUid,digest:lease.digest,fence:lease.fence};
  const deadline=Math.min(lease.expiresAt,now()+requestMs);
  let worker,reply=null,workerTerminated=false,expected;
  try{
   const auth=encode(override,MAX_AUTH_BYTES),wire=encode(patch,MAX_PATCH_BYTES);
   expected=wire['sv_labor_receipts/'+identity.opId];
   if(!matchesReceipt(expected,identity)||wire.sv_labor_guard!==null)throw fail(false);
   const tokenRemaining=deadline-now();
   if(tokenRemaining<=0)throw fail(false);
   const credentialAccessToken=target.loopback?null:await bounded(accessToken,tokenRemaining,false);
   if(!target.loopback&&!oauth(credentialAccessToken))throw fail(false);
   const remaining=deadline-now();
   if(remaining<=0)throw fail(false);
   const options={
    workerData:{databaseURL:target.databaseURL,loopback:target.loopback,patch:wire,override:auth,deadline,credentialAccessToken},
    stdout:true,stderr:true
   };
   if(target.configuredEmulator){
    // The SDK would otherwise replace the fixed ws:// URL with an implicit
    // HTTP target. Keep the configured loopback address in the explicit URL.
    const env={...process.env};
    delete env.FIREBASE_DATABASE_EMULATOR_HOST;
    options.env=env;
   }
   worker=new WorkerClass(workerPath,options);
   worker.stdout?.resume();
   worker.stderr?.resume();
   reply=await watchWorker(worker,remaining);
  }catch(_){
   reply=worker?UNKNOWN:{status:'no-send',started:false};
  }finally{
   if(worker){try{await worker.terminate();workerTerminated=true;}catch(_){}}
  }

  if(reply?.status==='ack')return {confirmed:true,recovered:false,cleanup:{workerTerminated}};
  if(reply?.status==='unknown'&&workerTerminated){
   try{
    const receipt=await bounded(()=>readReceipt(identity.opId),receiptMs,true);
    if(matchesReceipt(receipt,identity)&&receipt.confirmedAt===expected.confirmedAt){
     return {confirmed:true,recovered:true,cleanup:{workerTerminated:true}};
    }
   }catch(_){}
  }
  // A failed termination never makes a launched update safe to retry.
  throw fail(reply?.started===true||!!worker&&!workerTerminated);
 }
 return {commit};
}

module.exports={create};
