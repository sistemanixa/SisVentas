'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const Controller=require('../js/core/v4/admin-delete-controller');
const src=fs.readFileSync(require.resolve('./v4-client-delete-provider.test.cjs'),'utf8');
const {setup,site}=new Function('require',src.slice(0,src.indexOf('for(const scope of'))+';return {setup,site}')(require);
const ctx={SVAdminDeleteControllerV4:Controller};
vm.runInNewContext(fs.readFileSync(require.resolve('../js/core/v4/client-group-review.js'),'utf8'),ctx);
async function lost(t){
 const f=setup(t),first=await f.start(true,true);
 const p=await first.api.preview(first.api.request(site('segunda')));
 a.equal((await first.api.confirm(p)).status,'unknown');
 first.host.close();return {f,p};
}
for(const mode of ['base','actor','late'])test('F4 '+mode,async t=>{
 const {f,p}=await lost(t),entries=[...f.map];
 f.user.sessionId='fresh';
 if(mode==='actor')f.user.uid=f.user.authUid=f.actor.uid='third';
 const next=await (mode==='base'?setup(t):f).start(mode==='base');
 const actions=[],messages=[],port={...next.host,storage:f.storage,send:async (action,ticket)=>{
  actions.push(action);if(action!=='resolve')throw Error('unexpected');
  const ack=await next.host.send(action,ticket);
  if(mode==='late')f.user.sessionId='changed';
  return ack;
 }};
 const api=Controller.create(port);
 if(mode!=='late'){
  a.equal(api.pending(),null);
  await a.rejects(api.resolve(Controller.ticket(p),{pendingOnly:true}),{code:'SV_DELETE_JOURNAL'});
  a.deepEqual(actions,[]);
 }else{
  await a.rejects(ctx.SVClientGroupReview.review({port,target:site('principal'),current:()=>true,ask:m=>{messages.push(m);return true;},report:m=>messages.push(m)}),{code:'SV_DELETE_SESSION'});
  a.deepEqual(actions,['resolve']);a.equal(messages.length,1);
  a.doesNotMatch(messages.join(''),/segunda|principal|confirmada|credenciales|respaldo/i);
 }
 a.deepEqual([...f.map],entries);next.host.close();
 if(mode==='actor')f.user.uid=f.user.authUid=f.actor.uid=JSON.parse(entries[0][0].split(':').slice(1).join(':'))[1];
 f.user.sessionId='resume';
 const own=await f.start(false);
 a.equal((await own.api.resolve(own.api.pending(),{pendingOnly:true})).status,'committed');
 a.deepEqual(own.calls,['resolve']);a.equal(f.map.size,0);
});
const {fixture}=require('./helpers/claim-sale-creation-demo.cjs');
const {openTrial}=require('../cotizador/claim-sale-creation-trial-v4');
for(const mode of ['base','actor','late','session'])test('F5 '+mode,async t=>{
 const f=await fixture(),ack=await f.open().create(f.command),actor={...f.actor},before=structuredClone(f.state);
 const reads=[];
 const api=openTrial({kind:'v4-fictional',current:()=>actor,prepareSale:a.fail,authorize:()=>f.b.gateway.authorize({method:'POST',url:'/laboral/escritura',headers:{authorization:'Bearer fixture-token'}}),
 store:{commitIfCurrent:a.fail,read:async p=>{
 const row=f.b.get(p);
 if(p.startsWith('sv_labor_receipts/')){reads.push(p);if(mode==='late')actor.session='changed';}
 return row;
 }}});
 if(mode==='base')actor.base='other';
 if(mode==='actor')actor.uid='other';
 if(mode==='session')actor.session='renewed';
 if(mode==='session')a.deepEqual(await api.recover(f.command),ack);
 else await a.rejects(api.recover(f.command),e=>e.code==='SV_CLAIM_SALE_CREATE_REVIEW'&&e.message==='Alta de reclamo no verificada.');
 a.equal(reads.length,{actor:0,base:1,late:2,session:3}[mode]); t.diagnostic('receipt reads '+reads.length);
 a.deepEqual(f.state,before);a.deepEqual(await f.open().recover(f.command),ack);
});
for(const mode of ['base','actor'])test('F4 consulta explícita en otra identidad '+mode,async t=>{
 const {f,p}=await lost(t),entries=[...f.map];
 if(mode==='actor')f.user.uid=f.user.authUid=f.actor.uid='third';
 const next=await (mode==='base'?setup(t):f).start(mode==='base');
 const api=Controller.create({...next.host,storage:f.storage});
 await a.rejects(api.resolve(Controller.ticket(p)),e=>{
  t.diagnostic(e.code+' '+e.message);
  return e.code==='SV_LOCAL_DELETE_REVIEW'&&!e.message.includes(p.id)&&!e.message.includes(p.reviewHash)&&!/segunda|principal|confirmada|credenciales|respaldo/i.test(e.message);
 });
 a.deepEqual([...f.map],entries);
});
