'use strict';
const {isMainThread,parentPort,workerData}=require('node:worker_threads');
const crypto=require('node:crypto');

const oauth=value=>typeof value==='string'&&/^[A-Za-z0-9._~+/-]+=*$/.test(value);

function defaultSDK(data){
 const App=require('firebase-admin/app'),DB=require('firebase-admin/database');
 if(data.loopback?data.credentialAccessToken!==null:!oauth(data.credentialAccessToken)){
  throw Error('Falta la credencial del transporte limitado.');
 }
 return {
  initializeApp:App.initializeApp,getDatabase:DB.getDatabase,deleteApp:App.deleteApp,
  credential:{getAccessToken:async()=>{
   // The Admin SDK selects its own emulator-only token for insecure
   // loopback. Never ask Google for credentials in this test lane.
   if(data.loopback)throw Error('El transporte local no usa credenciales de Google.');
   return {access_token:data.credentialAccessToken,expires_in:30};
  }}
 };
}

function boundedCleanup(task){
 let timer;
 return Promise.race([
  Promise.resolve().then(task),
  new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Cierre SDK pendiente.')),1500);})
 ]).finally(()=>clearTimeout(timer));
}

async function run({data,sdk,send,now=Date.now}){
 let app,db,info,listener,started=false,finishing=false,connectedOnce=false,settle;
 const finished=new Promise(resolve=>{settle=resolve;});

 async function finish(status){
  if(finishing)return;
  finishing=true;
  let offline=false,deleted=false;
  // .info/connected is a local SDK event. This interrupt is synchronous on
  // the first disconnect, before the SDK's queued reconnect can run.
  try{if(db){db.goOffline();offline=true;}}catch(_){}
  try{if(info&&listener)info.off('value',listener);}catch(_){}
  try{if(app){await boundedCleanup(()=>sdk.deleteApp(app));deleted=true;}}catch(_){}
  settle({status,started,cleanup:{offline,deleted}});
 }

 try{
  const {databaseURL,patch,override,deadline,loopback}=data;
  const url=new URL(databaseURL);
  if(process.env.FIREBASE_DATABASE_EMULATOR_HOST||typeof loopback!=='boolean'||!(loopback?
     url.protocol==='ws:'&&['127.0.0.1','localhost','[::1]'].includes(url.hostname):
     url.protocol==='wss:'&&!url.search)||!override?.uid||override.token?.mode!=='commit'||
     override.token?.svOTDeleteStockVersion!==1||!patch||!Number.isSafeInteger(deadline)||deadline<=now()){
   throw Error('Destino o autorización SDK inválidos.');
  }
  const name='ot-delete-stock-'+crypto.randomUUID();
  app=sdk.initializeApp({databaseURL,databaseAuthVariableOverride:override,credential:sdk.credential},name);
  if(app?.name!==name||app.options?.databaseURL!==databaseURL||
     JSON.stringify(app.options.databaseAuthVariableOverride)!==JSON.stringify(override)){
   throw Error('El SDK no conservó el override exacto.');
  }
  db=sdk.getDatabase(app,databaseURL);
  if(db?.app!==app||typeof db.goOffline!=='function'||typeof db.goOnline!=='function'||typeof db.ref!=='function'){
   throw Error('El SDK no pertenece a la app limitada.');
  }
  const reference=db.ref('/');
  info=db.ref('.info/connected');
  if(typeof reference?.update!=='function'||typeof info?.on!=='function'||typeof info.off!=='function'){
   throw Error('Falta el transporte público de escritura.');
  }

  listener=snapshot=>{
   if(finishing)return;
   if(snapshot.val()!==true){
    if(connectedOnce)void finish(started?'unknown':'no-send');
    return;
   }
   if(connectedOnce)return;
   connectedOnce=true;
   if(deadline<=now()){void finish('no-send');return;}
   // No pending local write is created before the first live connection.
   started=true;
   try{
    Promise.resolve(reference.update(patch)).then(()=>finish('ack'),()=>finish('unknown'));
   }catch(_){void finish('unknown');}
  };
  info.on('value',listener,()=>{void finish(started?'unknown':'no-send');});
  if(!finishing&&!connectedOnce)db.goOnline();
 }catch(_){void finish(started?'unknown':'no-send');}
 send(await finished);
}

if(!isMainThread&&require.main===module){
 Promise.resolve().then(()=>run({data:workerData,sdk:defaultSDK(workerData),send:reply=>parentPort.postMessage(reply)}))
  .catch(()=>parentPort.postMessage({status:'unknown',started:true}));
}

module.exports={run};
