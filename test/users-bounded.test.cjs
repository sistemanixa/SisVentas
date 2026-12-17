'use strict';
const a=require('node:assert/strict'),test=require('node:test');
const req={headers:{authorization:'Bearer fictional'}};
async function run(root,kind,delay=0){
 const load=name=>require(root+'/cotizador/'+name);
 const auth={verifyIdToken:async(_,rev)=>{a.equal(rev,true);return {uid:'u0'}}};
 const rows=fn=>Object.fromEntries(Array.from({length:100},(_,i)=>['u'+i,fn('u'+i)]));
 const data={sv_chat_roles:rows(()=>({rol:'admin',activo:true})),sv_permisos:{admin:{acciones:{dashboard:{chat:true}},bloqueados:{a:'otros'}}},sv_chat_directorio:rows(uid=>({nombre:uid,activo:true})),sv_usuarios:rows(uid=>({nombre:uid,uid,rol:'admin',activo:true})),sv_chat:{general:{m:{texto:'x'.repeat(500),autorUid:'u0'}}}};
 const paths=[];let bytes=0,tx=0;
 const db={ref:p=>({async get(){paths.push(p);if(delay)await new Promise(r=>setTimeout(r,delay));const v=p.split('/').reduce((o,k)=>o?.[k],data)??null;bytes+=Buffer.byteLength(JSON.stringify(v));return {val:()=>structuredClone(v)}},async transaction(fn){tx++;a.equal(fn(null),null);const v=fn(data.sv_chat.general.m);a.equal(v.reacciones.u0.nombre,'u0');return {committed:true,snapshot:{val:()=>v}}}})};
 const opts={auth,db,enabled:true},start=performance.now();
 if(kind==='admin'){
 const d=load('user-directory').createUserDirectory(opts);
 const res=await d.directory(await d.authorize(req),true);a.equal(res.users.length,100);
 }else{
 const c=load('chat-operations').createChatOperations(opts);
 const actor=await c.authorize(req,'general','reaccion');
 await c.modify(actor,{action:'reaccion',key:'m',emoji:'👍',remove:false});a.equal(tx,1);
 }
 return {paths,bytes,ms:Math.round(performance.now()-start),opts,data};
}
for(const kind of ['admin','chat'])test(kind+' bounded reads',async()=>{
 const {paths,opts,data}=await run('..',kind);
 if(kind==='admin'){
 a.deepEqual(paths,['sv_chat_roles/u0','sv_permisos/admin/bloqueados','sv_usuarios']);
 const d=require('../cotizador/user-directory').createUserDirectory(opts);
 data.sv_permisos.admin.bloqueados.a='usuarios';
 await a.rejects(d.directory({role:'admin'},true),{statusCode:403});
 await a.rejects(d.directory({role:'tecnico'},true),{statusCode:403});
 a.equal(paths.length,4);
 }else{
 a.equal(paths.length,3);a.ok(paths.includes('sv_chat_directorio/u0'));
 const c=require('../cotizador/chat-operations').createChatOperations(opts);
 const actor=await c.authorize(req,'general','reaccion');
 await a.rejects(c.modify(actor,{action:'eliminar',key:'m'}),{statusCode:403});
 await a.rejects(c.authorize(req,'directo_u0_unknown','reaccion'),{statusCode:403});
 data.sv_permisos.admin.acciones.dashboard.chat=false;
 await a.rejects(c.authorize(req,'general','reaccion'),{statusCode:403});
 }
});
test('enabled account skips target reset state, disabled still checks recovery',async()=>{
 for(const disabled of [false,true]){
 const f=require('./helpers/user-access-fixture.cjs').fixture(),paths=[],ref=f.db.ref.bind(f.db);
 f.users.worker.disabled=disabled;
 f.db.ref=p=>{const obj=ref(p),get=obj.get.bind(obj);obj.get=()=>{paths.push(p);return get()};return obj};
 const result=f.service.email(f.request('admin'),{profileKey:'p'});
 if(disabled)await a.rejects(result,{statusCode:400});else await result;
 a.equal(paths.includes('sv_access_resets/worker'),disabled);a.ok(paths.includes('sv_access_resets/admin'));
 }
});
if(process.env.SV_USERS_BENCH==='1')test('synthetic explicit GET only',async()=>{
 for(const kind of ['admin','chat'])for(const root of ['../before','..']){
 await run(root,kind);const {paths,bytes,ms}=await run(root,kind,40);console.log(kind,root,paths.length,bytes,ms);
 }
});
