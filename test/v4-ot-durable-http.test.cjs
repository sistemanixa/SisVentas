'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {fork}=require('node:child_process'),{once}=require('node:events');
const H=require('./helpers/ot-durable-http.cjs');
const {get,set}=require('./helpers/purchase-order-receipt-persistence.fixture.cjs');
const Session=require('../js/core/stock-clean-ot-session.v1');
const Client=require('../js/core/v4/ot-joint-session');
const Transport=require('../js/core/v4/receipt-transport');
const Graph=require('../cotizador/sale-delete-target-index');
const Op=require('../cotizador/operational-read-model');
const {isService}=require('../js/core/ot-firebase-read.v1');
async function fixture(t,general,shared,uid='actor',metrics){
 const dir=shared||fs.mkdtempSync(path.join(os.tmpdir(),'ot-durable-'));
 let child,exit,port;
 const posts=[],storage=new Map(),state=()=>H.inspect(dir),readFresh=async p=>{
  if(!metrics)return get(state().data,p);
  const response=await post(undefined,{Authorization:auth},undefined,'/'+p+'.json');
  a.equal(response.status,200);return response.json();
 };
 async function stop(){
  if(child?.connected)child.disconnect();
  if(exit)await exit;
 }
 t.after(async()=>{await stop();if(!shared)fs.rmSync(dir,{recursive:true,force:true});});
 if(!shared)await H.seed(dir,general,false,!!metrics);
 async function start(mode='normal'){
  await stop();
  child=fork(require.resolve('./helpers/ot-durable-http.cjs'),[mode,metrics?'measure':'local'],{cwd:dir,execArgv:[],timeout:12000});
  exit=once(child,'exit');
  [port]=await Promise.race([once(child,'message'),exit.then(()=>[null])]);
  a.ok(Number.isInteger(port)&&port>0);
 }
 function post(body,headers,signal,resource=H.route){
  return new Promise((resolve,reject)=>{
   const method=body===undefined?'GET':'POST';
   let socket;
   function record(status,bytes){
    if(metrics)metrics.push({resource,method,status,tx:socket.bytesWritten,rx:socket.bytesRead,body:bytes});
   }
   const request=require('node:http').request({host:'127.0.0.1',port,method,path:resource,
    headers,signal,agent:false},res=>{
    const chunks=[];
    res.on('data',x=>chunks.push(x));res.on('error',reject);
    res.on('end',()=>{
     const data=Buffer.concat(chunks);
     record(res.statusCode,data.length);
     resolve(new Response(data,{status:res.statusCode}));
    });
   });
   request.on('socket',s=>{socket=s;});
   request.on('error',e=>{if(socket)record(0,0);reject(e);});request.end(body);
  });
 }
 const auth=uid==='actor'?'Bearer synthetic':'Bearer synthetic-peer';
 const actor={uid,name:uid==='actor'?'Admin':'Otro admin',role:'admin',permissionRevision:1,accessVersion:null};
 const root={fbDB:{},fbApp:{options:{databaseURL:H.databaseURL}},fbAuth:{currentUser:{uid}},
  SVServiceAuth:{headers:async()=>({Authorization:auth,'Content-Type':'application/json'})},
  fetch:(url,request)=>{
   a.equal(url,'https://service.invalid'+H.route);a.equal(request.method,'POST');
   posts.push(request.body);
   return post(request.body,request.headers,request.signal);
  }};
 const transport=Transport.create({databaseURL:H.databaseURL,serviceOrigin:'https://service.invalid'});
 const session=id=>Session.create({databaseURL:H.databaseURL,isService,readFresh,readConfirmed:()=>readFresh(H.path),
  capture:()=>actor,current:v=>v===actor,update:a.fail,operationId:()=>id,
  sessionStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
  joint:Client.create(transport.otMaterials({root,actor,database:root.fbDB,cutId:'cut',current:()=>root.fbAuth.currentUser.uid===actor.uid}))});
 const ot=()=>({...get(state().data,H.path),fbKey:'ot'});
 async function wait(stage){
  const [msg]=await Promise.race([once(child,'message'),exit.then(()=>[null])]);
  a.equal(msg?.stage,stage);
  return msg;
 }
 return {start,state,posts,storage,session,ot,exit:()=>exit,stop,wait,release:stage=>child.send(stage),
  save:(id,draft)=>session(id).save(ot(),draft,{kind:'delivery'}),
  duplicate:body=>post(body,{Authorization:auth,'Content-Type':'application/json'})};
}
const delivery={entregas:[{index:0,qty:3}]},undo={undoDelivery:'deliver'};
const uncertain={code:'SV_STOCK_WRITE_UNCONFIRMED'};
async function lost(f,id,draft){
 const before=f.ot(),count=f.posts.length;
 await f.start('after');
 await a.rejects(f.save(id,draft),uncertain);
 a.equal((await f.exit())[0],72);a.equal(f.storage.size,1);
 await f.start();
 const result=await f.session('unused').resolve(before);
 a.equal(result.confirmed,true);a.equal(result.ot.stockTransition.operationId,id);
 a.equal(f.storage.size,0);a.equal(f.posts.length,count+1);
 a.equal((await f.session('unused').resolve(before)).status,'none');
}
for(const general of [null,2,5])test('HTTP durable delivery and undo after lost responses / '+general,async t=>{
 const f=await fixture(t,general),before=f.state();
 await lost(f,'deliver',delivery);
 const delivered=f.state(),receipt=f.ot().remitosEntrega.deliver,net=Math.min(general??0,3);
 a.deepEqual(delivered.ids,['deliver']);a.equal(receipt.items[0].cantidad,3);
 a.equal(get(delivered.data,H.sku).general,(general??0)-net);
 a.equal(f.ot().materiales[0].custodiaActiva,true);
 a.equal(receipt.ajustesStock?.[0].regularizado??0,3-net);
 await a.rejects(f.save('wrong',{undoDelivery:'other'}));
 a.equal(f.posts.length,1);a.deepEqual(f.state(),delivered);
 await lost(f,'undo',undo);
 const after=f.state(),ot=f.ot(),stock=get(after.data,H.sku);
 a.deepEqual(JSON.parse(f.posts[1]).intent.lines,[undo]);
 a.deepEqual(after.ids,['deliver','undo']);a.equal(ot.stockFlowRevision,4);
 a.equal(stock.general,general??0);a.equal(stock.stockFlowRevision,general===null?2:4);
 a.equal(stock.enCompra,general===null?undefined:1);
 a.deepEqual(get(after.data,H.mirror),Op.summary('inventario_operativo',stock));
 a.equal(ot.materiales[0].entregada,0);a.equal(ot.materiales[0].custodiaActiva,false);
 a.equal(ot.materiales[0].costoUnitarioCompra,14);a.equal(ot.materiales[0].punit,37);
 a.equal(ot.remitosEntrega?.deliver,undefined);a.equal(ot.audit.length,2);
 a.deepEqual(ot.audit[1].remito,receipt);a.equal(ot.audit[1].reintegro,net);a.equal(ot.audit[1].ajusteAnulado,3-net);
 a.deepEqual(get(after.data,'sisventas/ventas/sale'),get(before.data,'sisventas/ventas/sale'));
 Graph.validateRecord(H.path,get(after.data,H.path),get(after.data,Graph.recordPath(H.path)));
 a.equal(get(after.data,Graph.ROOT+'/coverage').sourceAccumulator,(await H.graph(after.data)).coverage.sourceAccumulator);
 for(const raw of f.posts)a.equal((await f.duplicate(raw)).status,409);
 a.deepEqual(f.state(),after);
});
for(const kind of ['delivery','undo'])test('HTTP rollback on process exit before commit / '+kind,async t=>{
 const f=await fixture(t,2);
 if(kind==='undo'){await f.start();a.equal((await f.save('deliver',delivery)).confirmed,true);}
 const before=f.state(),old=f.ot();
 await f.start('before');
 await a.rejects(f.save(kind==='undo'?'undo':'deliver',kind==='undo'?undo:delivery),uncertain);
 a.equal((await f.exit())[0],71);
 await f.start();
 const n=f.posts.length;
 a.deepEqual(f.state(),before);
 a.deepEqual(await f.session('unused').resolve(old),{status:'unknown',operationId:kind==='undo'?'undo':'deliver'});
 await a.rejects(f.save('retry',kind==='undo'?undo:delivery),uncertain);
 a.equal(f.storage.size,1);a.equal(f.posts.length,n);a.deepEqual(f.state(),before);
});

async function contend(first,second,draft,id,uid){
 const before=first.state(),old=first.ot(),loserId=id+'Other';
 await Promise.all([first.start('winner'),second.start('contender')]);
 const plans=Promise.all([first.wait('planned'),second.wait('planned')]);
 const results=Promise.allSettled([first.save(id,draft),second.save(loserId,draft)]);
 const [winner,loser]=await plans;
 a.equal(winner.uid,uid);a.notEqual(loser.uid,uid);
 a.equal(winner.operationId,id);a.equal(loser.operationId,loserId);
 // Every OLD value is from the same snapshot; identity paths are actor-specific.
 const common=({uid,preconditions})=>{
  const copy={...preconditions};
  for(const [key,v] of Object.entries(copy))a.deepEqual(get(before.data,key),v,key);
  for(const root of ['sv_access_resets','sv_chat_directorio','sv_chat_roles']){
   const key=root+'/'+uid;
   a.ok(Object.hasOwn(copy,key),key);
   delete copy[key];
  }
  for(const key of [H.path,H.sku,H.mirror,'sv_permisos/admin'])a.ok(Object.hasOwn(copy,key),key);
  return copy;
 };
 a.deepEqual(common(winner),common(loser));
 const staged=first.wait('staged');
 first.release('planned');await staged;
 const busy=second.wait('busy');
 second.release('planned');await busy;
 a.deepEqual(second.state(),before);
 first.release('staged');
 a.equal((await first.exit())[0],72);
 const expected=structuredClone(before);
 for(const [key,value] of Object.entries(winner.patch))set(expected.data,key,value);
 expected.ids.push(id);
 a.deepEqual(second.state(),expected);
 second.release('busy');
 const [lost,rejected]=await results;
 a.equal(lost.reason?.code,'SV_STOCK_WRITE_UNCONFIRMED');
 a.equal(rejected.reason?.code,'SV_STOCK_WRITE_REJECTED');
 a.deepEqual(second.state(),expected);
 a.equal(first.storage.size,1);a.equal(second.storage.size,0);
 const calls=[first.posts.length,second.posts.length];
 await Promise.all([first.start(),second.start()]);
 const recovered=await first.session('fresh').resolve(old);
 a.equal(recovered.confirmed,true);
 a.equal(recovered.ot.stockTransition.operationId,id);
 a.equal(recovered.ot.stockTransition.authority.uid,uid);
 for(const f of [first,second]){
  a.equal((await f.session('unused').resolve(old)).status,'none');
  a.equal(f.storage.size,0);
  a.deepEqual(f.state(),expected);
 }
 a.deepEqual([first.posts.length,second.posts.length],calls);
 return expected;
}
for(const general of [null,2,5])test('two SQLite processes and operators / deliver then undo / '+general,async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ot-durable-'));
 const one=await fixture(t,general,dir),two=await fixture(t,general,dir,'peer');
 try{
  await H.seed(dir,general,true);
  const original=one.state();
  const delivered=await contend(one,two,delivery,'deliver','actor');
  const receipt=get(delivered.data,H.path).remitosEntrega.deliver;
  const net=Math.min(general??0,3);
  a.equal(receipt.entregadoPorUid,'actor');
  a.equal(get(delivered.data,H.sku).general,(general??0)-net);
  a.equal(get(delivered.data,H.path).materiales[0].entregada,3);
  const done=await contend(two,one,undo,'undo','peer');
  const ot=get(done.data,H.path),stock=get(done.data,H.sku);
  a.deepEqual(done.ids,['deliver','undo']);
  a.equal(stock.general,general??0);
  a.equal(stock.stockFlowRevision,general===null?2:4);
  a.deepEqual(get(done.data,H.mirror),Op.summary('inventario_operativo',stock));
  a.equal(ot.stockFlowRevision,4);a.equal(ot.audit.length,2);
  a.equal(ot.audit[1].actorUid,'peer');a.deepEqual(ot.audit[1].remito,receipt);
  a.equal(ot.audit[1].reintegro,net);a.equal(ot.audit[1].ajusteAnulado,3-net);
  a.equal(ot.materiales[0].entregada,0);a.equal(ot.materiales[0].custodiaActiva,false);
  a.deepEqual(get(done.data,'sisventas/ventas'),get(original.data,'sisventas/ventas'));
  a.equal(get(done.data,Graph.ROOT+'/coverage').sourceAccumulator,(await H.graph(done.data)).coverage.sourceAccumulator);
  a.deepEqual([one.posts.length,two.posts.length],[2,2]);
 }finally{
  await Promise.all([one.stop(),two.stop()]);
  fs.rmSync(dir,{recursive:true,force:true});
 }
});

for(const mode of ['normal','document','certificate'])test('large OT durable HTTP / '+mode,async t=>{
 const metrics=[],f=await fixture(t,2,undefined,'actor',metrics);
 const report=phase=>{
  const reads=metrics.splice(0);
  const sum=k=>reads.reduce((n,x)=>n+x[k],0);
  t.diagnostic(JSON.stringify({mode,phase,tx:sum('tx'),rx:sum('rx'),bytes:sum('tx')+sum('rx'),reads}));
  return reads;
 };
 await f.start(mode==='normal'?'normal':'after');
 const before=f.ot(),port=f.session('deliver');
 const prepared=await port.prepare(before,{kind:'delivery'});
 const prepare=report('prepare');
 a.equal(prepare.find(x=>x.resource==='/'+H.path+'.json').body,1403315);
 const result=port.save(before,delivery,{kind:'delivery',prepared});
 if(mode==='normal')a.equal((await result).confirmed,true);
 else{
  await a.rejects(result,uncertain);a.equal((await f.exit())[0],72);
  a.equal(f.storage.size,1);
 }
 const postIndex=metrics.findIndex(x=>x.method==='POST');
 a.ok(postIndex>=0);
 const tail=metrics.splice(postIndex);
 report('checks');
 metrics.push(tail.shift());
 const [post]=report('commit');
 a.equal(post.status,mode==='normal'?200:0);
 a.ok(post.tx>0&&post.tx<5000);
 if(mode==='normal'){
  metrics.push(...tail);
  a.equal(report('refresh')[0].body>1400000,true);
 }else{
  a.deepEqual(tail,[]);
  await f.start();
  const after=f.state(),fresh=f.session('unused');
  const compact=mode==='certificate';
  const ack=compact?await fresh.resolveReceipt('ot'):await fresh.resolve(before);
  const evidence=report('resolve');
  a.deepEqual(evidence.map(x=>x.resource),['/'+H.path+(compact?'/stockTransition':'')+'.json','/'+H.sku+'/stockTransition.json']);
  if(compact){
   a.deepEqual(ack,{status:'committed',operationId:'deliver',requiresRefresh:true});
   a.ok(evidence.reduce((n,x)=>n+x.tx+x.rx,0)<10000);
   a.equal((await fresh.resolveReceipt('ot')).status,'none');
  }else{
   a.equal(ack.confirmed,true);a.equal(ack.ot.stockTransition.operationId,'deliver');
   a.ok(evidence[0].body>1400000);
   a.equal((await fresh.resolve(before)).status,'none');
  }
  a.deepEqual(metrics,[]);a.deepEqual(f.state(),after);
 }
 a.equal(f.posts.length,1);a.equal(f.storage.size,0);
 a.deepEqual(f.state().ids,['deliver']);
 a.equal(f.ot().materiales[0].entregada,3);
 a.equal(f.ot().remitosEntrega.deliver.ajustesStock[0].regularizado,1);
 a.equal(get(f.state().data,H.sku).general,0);
});
