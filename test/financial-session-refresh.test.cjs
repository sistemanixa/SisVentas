'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),crypto=require('node:crypto');
const {create}=require('../js/core/financial-commands'),{create:createRecovery}=require('../js/core/labor-write-recovery');
const reply=(status,data)=>({status,ok:status>=200&&status<300,json:async()=>data,body:{async cancel(){}}});
function fixture({mode='refresh',waitVisible=async()=>{}}={}){
 const calls=[],tokens=[],storage=new Map(),receipts=new Map();let commits=0,serial=0,valid=true;
 const user={uid:'admin',async getIdToken(force){tokens.push(force);if(force&&mode==='switch-user')root.fbAuth.currentUser={uid:'other'};return force?'fresh':'old';}};
 const root={fbAuth:{currentUser:user},currentUserUid:'admin',currentRole:'admin',PERMISOS_ROLES:{admin:{indiceRevision:1}},svCapturarContextoOperacion:()=>()=>valid,setTimeout,clearTimeout,crypto:{subtle:crypto.webcrypto.subtle,randomUUID:()=>`00000000-0000-4000-8000-${String(++serial).padStart(12,'0')}`},SISVENTAS_FUNCTIONS:{cotizadorProveedor:'https://fixture.invalid'},navigator:{onLine:true},sessionStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},SVForegroundSession:{waitVisible,holdDatabase:()=>()=>{}},async fetch(url,options){
  const item={url,body:options.body,authorization:options.headers.Authorization};calls.push(item);
  if(url.endsWith('/capacidades'))return reply(200,{ok:true,payments:{enabled:true,version:1},adminExpense:{enabled:true,version:1},otDelete:{enabled:true,version:1}});
  if(mode==='transport'&&!url.endsWith('/operacion'))throw TypeError('lost response');
  const denied=mode==='forbidden'?403:mode==='revoked'||options.headers.Authorization==='Bearer old'?401:0;
  if(denied)return reply(denied,{ok:false,code:'SV_AUTH_REJECTED',mensaje:'Acceso rechazado'});
  const body=JSON.parse(options.body);
  if(url.endsWith('/operacion'))return reply(200,{ok:true,status:receipts.has(body.id)?'confirmed':'rejected'});
  if(!receipts.has(body.id)){receipts.set(body.id,body);commits++;}
  return reply(200,{ok:true,committed:true,otKey:body.otKey});
 }};
 vm.runInNewContext(fs.readFileSync('js/core/service-auth.js','utf8'),{window:root});root.SVLaborWriteRecovery=createRecovery(root);root.SVFinancialCommands=create(root);
 return {root,calls,tokens,receipts,storage,get commits(){return commits;},invalidate(){valid=false;}};
}
const row=()=>({fbKey:'ot209',id:'OT-209',items:[]});
const writes=f=>f.calls.filter(c=>c.url.endsWith('/eliminar'));
test('active session refreshes one rejected token and deletes with identical command ID/body once',async()=>{const f=fixture();assert.deepEqual(await f.root.SVFinancialCommands.deleteOT(row()),{otKey:'ot209'});assert.equal(writes(f).length,2);assert.equal(writes(f)[0].body,writes(f)[1].body);assert.deepEqual(writes(f).map(c=>c.authorization),['Bearer old','Bearer fresh']);assert.equal(f.commits,1);assert.equal(f.storage.size,0);assert.equal(f.root.fbAuth.currentUser.uid,'admin');});
test('token acquisition happens after foreground waiting, not before hidden suspension',async()=>{let release;const f=fixture({waitVisible:()=>new Promise(r=>release=r)}),task=f.root.SVFinancialCommands.canDeleteOT();await new Promise(setImmediate);assert.equal(f.tokens.length,0);f.root.fetch=async()=>reply(200,{ok:true,version:1,enabled:true});release();assert.equal(await task,true);assert.deepEqual(f.tokens,[false]);});
test('second 401 stops without logout, recovery loop, commit or third request',async()=>{const f=fixture({mode:'revoked'});await assert.rejects(f.root.SVFinancialCommands.deleteOT(row()),e=>e.statusCode===401);assert.equal(writes(f).length,2);assert.equal(f.commits,0);assert.equal(f.storage.size,0);assert.equal(f.root.fbAuth.currentUser.uid,'admin');});
test('403 permission denial is never treated as an expired token',async()=>{const f=fixture({mode:'forbidden'});await assert.rejects(f.root.SVFinancialCommands.deleteOT(row()),e=>e.statusCode===403);assert.equal(writes(f).length,1);assert.equal(f.tokens.filter(Boolean).length,0);assert.equal(f.commits,0);});
test('user replacement during forced renewal prevents second business request',async()=>{const f=fixture({mode:'switch-user'});await assert.rejects(f.root.SVFinancialCommands.deleteOT(row()),/sesión cambió/i);assert.equal(writes(f).length,1);assert.equal(f.commits,0);});
test('lost response never triggers automatic command retry or token renewal',async()=>{const f=fixture({mode:'transport'}),task=f.root.SVFinancialCommands.deleteOT(row());const until=Date.now()+2000;while(!f.root.SVLaborWriteRecovery.state()&&Date.now()<until)await new Promise(r=>setTimeout(r,2));assert.ok(f.root.SVLaborWriteRecovery.state());assert.equal(writes(f).length,1);assert.equal(f.tokens.filter(Boolean).length,0);const rejected=assert.rejects(task);f.root.SVLaborWriteRecovery.clear();await rejected;});
test('receipt consultation renews authentication without sending the business command',async()=>{const f=fixture(),id='known-operation',digest='a'.repeat(64);f.receipts.set(id,{});f.storage.set(f.root.SVLaborWriteRecovery.STORAGE_KEY,JSON.stringify([{uid:'admin',id,digest}]));f.root.SVLaborWriteRecovery.restore();assert.deepEqual(await f.root.SVLaborWriteRecovery.check(),{status:'confirmed'});assert.equal(f.calls.length,2);assert.ok(f.calls.every(c=>c.url.endsWith('/laboral/operacion')));assert.equal(f.calls[0].body,f.calls[1].body);assert.equal(f.commits,0);assert.equal(f.storage.size,0);});
test('rejected receipt auth preserves unknown attempt; does not invent rejection or clear it',async()=>{const f=fixture({mode:'revoked'}),id='known-operation',digest='b'.repeat(64);f.storage.set(f.root.SVLaborWriteRecovery.STORAGE_KEY,JSON.stringify([{uid:'admin',id,digest}]));f.root.SVLaborWriteRecovery.restore();await assert.rejects(f.root.SVLaborWriteRecovery.check(),/Acceso rechazado/);assert.equal(f.calls.length,2);assert.equal(f.root.SVLaborWriteRecovery.state().id,id);assert.equal(f.storage.size,1);assert.equal(f.commits,0);});
