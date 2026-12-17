const test=require('node:test'),a=require('node:assert/strict'),Access=require('../cotizador/user-access');
function fixture(file,ms=0){
 const stats={gets:0,bytes:0,auth:0,live:0,peak:0},state={};
 const db={ref:path=>({async get(){
 stats.gets++;stats.peak=Math.max(stats.peak,++stats.live);
 try{
 if(ms)await new Promise(r=>setTimeout(r,ms));
 const [kind,id]=path.split('/'),v=kind==='sv_chat_roles'?{activo:!state[id],rol:'admin'}:state.reset?{required:true}:null;
 if(state.fail&&kind==='sv_chat_roles')throw Error('profile');
 stats.bytes+=Buffer.byteLength(JSON.stringify(v));return {val:()=>v};
 }finally{stats.live--}
 }})};
 const auth=Access.createBusinessAuth({async verifyIdToken(uid,revoke){stats.auth++;a.equal(revoke,true);if(state.revoked)throw Error('revoked');return {uid}}},db);
 const gate=require('../cotizador/'+file).createLaborWriteGateway({auth,db,enabled:true,parallelProfile:true});
 return {stats,state,run:uid=>gate.authorize({method:'POST',url:'/fixture',headers:{authorization:'Bearer '+uid}})};
}
test('fresh identity, profile, reset and retry',async()=>{
 const {run,state,stats}=fixture('labor-write-gateway',2);
 a.equal((await run('u')).uid,'u');a.equal(stats.peak,2);
 state.u=true;await a.rejects(run('u'),{statusCode:403});state.u=false;
 state.fail=true;await a.rejects(run('u'),/profile/);
 state.reset=true;await a.rejects(run('u'),{statusCode:401});a.equal(stats.live,0);
 state.reset=state.fail=false;state.revoked=true;const n=stats.gets;await a.rejects(run('u'),{statusCode:401});a.equal(stats.gets,n);
 state.revoked=false;a.equal((await run('u')).uid,'u');a.equal(stats.auth,6);
});
test('independent simultaneous requests',async()=>{
 const {run,state,stats}=fixture('labor-write-gateway',2);state.v=true;
 await Promise.all([run('u').then(x=>a.equal(x.uid,'u')),a.rejects(run('v'),{statusCode:403})]);a.equal(stats.gets,4);
});
if(process.env.SV_AUTH_BENCH==='1')test('synthetic latency',async()=>{
 for(const ms of [0,80])for(const file of ['before','labor-write-gateway']){
 const {run,stats}=fixture(file,ms);const start=performance.now();
 for(let i=0;i<6;i++)await run('u');
 console.log(file,ms,JSON.stringify(stats),Math.round(performance.now()-start));
 }
});
test('real metadata adapter opts in',async()=>{
 let active=0,peak=0;
 const authorize=require('../cotizador/sale-delete-authorization').create({enabled:true,auth:{verifyIdToken:async(t,r)=>{a.equal(r,true);return {uid:'u'}}},db:{ref:p=>({async get(){peak=Math.max(peak,++active);await new Promise(r=>setTimeout(r,3));active--;return {val:()=>p==='sv_chat_roles/u'?{activo:true,rol:'admin'}:null}}})}});
 a.equal((await authorize({method:'POST',url:'/fixture',headers:{authorization:'Bearer synthetic'}})).uid,'u');a.equal(peak,2);
});
