'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),{fork}=require('node:child_process');
const {randomBytes}=require('node:crypto');
const {endpoint}=require('./helpers/shared-rtdb-lab.cjs');
test('F8 reinicio de autoridad, un único emulador y sólo lectura al resolver',async t=>{
 endpoint();
 const key=randomBytes(32),sessionId='demo-pagos123';
 t.after(()=>key.fill(0));
 async function child(name,code,input){
  return new Promise((resolve,reject)=>{
   const p=fork(require.resolve('./helpers/'+name+'.cjs'),['--native-restart'],{
    serialization:'advanced',windowsHide:true,execArgv:[],silent:true,timeout:120000,
    env:{FIREBASE_DATABASE_EMULATOR_HOST:process.env.FIREBASE_DATABASE_EMULATOR_HOST,SV_JOINT_EXCLUSIVE:process.env.SV_JOINT_EXCLUSIVE}});
   for(const stream of [p.stdout,p.stderr])stream.on('data',chunk=>{for(const line of String(chunk).split('\n'))if(/^\s*at .*\.cjs:\d+:\d+/.test(line))t.diagnostic(line.match(/[\w-]+\.cjs:\d+:\d+/)?.[0]||'stack');});
   let out;
   p.on('error',reject);
   p.once('message',message=>{out=message;});
   p.once('exit',status=>status===code&&out?resolve(out):reject(Error(name+' salida '+status)));
   p.send({key,sessionId,...input});
  });
 }
 const result=await child('f4-restart-writer',76,{});
 a.deepEqual(Object.keys(result).sort(),['expected','pins','review','stats']);
 const {stats,...input}=result;
 a.equal(stats.seeds,1);a.equal(stats.writes,9);a.equal(stats.conflicts,1);
 t.diagnostic(JSON.stringify({writer:stats,exit:76}));
 const recovered=await child('f8-restart-reader',0,input);
 a.deepEqual(recovered,{reads:3,checks:2,revision:9,committed:true});
 t.diagnostic(JSON.stringify({recovered}));
});
