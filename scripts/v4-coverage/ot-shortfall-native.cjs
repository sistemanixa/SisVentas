'use strict';
const a=require('node:assert/strict'),fs=require('fs'),N=require('../../test/helpers/ot-fields-native-rules-fixture.cjs'),ot=require('../../test/helpers/ot-shortfall-fixture.cjs');
const dep=require('module').createRequire(require('path').resolve(process.env.SV_OT_SDK_DIR,'package.json')),{initializeTestEnvironment}=dep('@firebase/rules-unit-testing'),{ref,update}=dep('firebase/database');
const file=require('path').resolve(process.env.SV_OT_FIELDS_RULES_BASE),bytes=fs.readFileSync(file),sha=require('crypto').createHash('sha256').update(bytes).digest('hex');
a.equal(sha,'a5af4d9ceb8508af9a6869671c7538df428fc08e5975903c81724ea81d2f8d87');a.equal(bytes.length,10445197);
const out={sha,closed:false,rows:[]},persist=()=>fs.writeFileSync(process.env.SV_OT_REPORT,JSON.stringify(out,null,2));
const copy=x=>JSON.parse(JSON.stringify(x)),get=(t,p)=>p.split('/').reduce((v,k)=>v?.[k],t);
function flat(v,p='',o={}){
 if(v==null)return o;
 if(typeof v!=='object'){o[p]=v;return o}
 for(const k of Object.keys(v))flat(v[k],p+'/'+k,o);return o
}
function check(before,patch,after){
 const t=copy(before);
 for(const [p,v]of Object.entries(patch)){
 const ks=p.split('/'),last=ks.pop(),parent=ks.reduce((b,k)=>b[k]??={},t);
 parent[last]=v;
 }
 function stamp(v,x){if(v?.['.sv']==='timestamp'){a.ok(Number.isSafeInteger(x));return x}
 if(v&&typeof v==='object')for(const k in v)v[k]=stamp(v[k],x?.[k]);return v}
 a.deepEqual(flat(after),flat(stamp(t,after)));
}
const Adapter=require('../../js/core/stock-clean-ot-adapter.v1'),{get:read}=dep('firebase/database');
async function main(){
 a.equal(process.argv[2],'--exclusive');
 const em=await N.create({runtime:{...N.prerequisites(),rulesBase:file,rulesSetupTimeoutMs:120000},exactRules:true});
 try{
 const u=new URL(em.base);a.equal(u.hostname,'127.0.0.1');a.match(em.ns,/^demo-/);
 for(const mode of ['undo'])for(const g of [5,0,null,2]){
 const env=await initializeTestEnvironment({projectId:em.ns,database:{host:u.hostname,port:+u.port}});
 const log={mode,g,writes:0,steps:[]};out.rows.push(log);
 try{
 const uid='uid',db=env.authenticatedContext(uid).database(),q=g===2?3:1;
 const [{state}]=await ot(g,q);await em.seed(state);
 const store=new Map(),actor={uid,role:'admin',name:'Ficticio',permissionRevision:1,accessVersion:null};
 const fresh=async p=>{log.last=p;return (await read(ref(db,p))).val()};
 const create=id=>Adapter.create({databaseId:'demo',operationId:()=>id,capture:()=>actor,current:()=>true,isService:()=>false,readFresh:fresh,
 pendingStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},
 conditionalUpdate:async patch=>{
 log.last='update';const before=await em.get();log.writes++;
 try{
 const proof=require('../../test/helpers/ot-shortfall-lab.cjs').authorize({sha,ns:em.ns,before,actor,patch,id,initial:g,qty:q,undo:log.steps.length===1});
 const target=env.authenticatedContext('disabled').database();
 await a.rejects(update(ref(target),patch),e=>/permission[_-]denied/i.test(e.code));
 a.deepEqual(await em.get(),before);

 if(!log.steps.length){
 const changed=structuredClone(before);changed.sv_client_history_config={ready:true};
 await em.seed(changed);
 await a.rejects(update(ref(db),patch),e=>/permission[_-]denied/i.test(e.code));
 a.deepEqual(await em.get(),changed);log.historyDenied=true;
 await em.seed(before);a.deepEqual(await em.get(),before);
 }
 await update(ref(db),patch);
 const after=await em.get();check(before,patch,after);
 await a.rejects(update(ref(db),patch),e=>/permission[_-]denied/i.test(e.code));
 a.deepEqual(await em.get(),after);
 (log.proofs??=[]).push(proof);
 }catch(e){log.failure=e.stack.slice(0,400);throw e}throw Error('ACK lost after persisted SDK write')
 }});
 const line={productKey:'p',rowKey:'0',quantity:q};
 async function step(kind,lines,expected){
 log.stage=kind;const id='op-'+log.steps.length;
 const api=create(id),handle=await api.prepare({otKey:'ot',kind,expectedRevision:log.steps.length+1});
 const res=await Promise.allSettled([api.save(handle,lines),api.save(handle,lines)]);
 log.codes=res.map(x=>x.reason?.code);a.deepEqual(log.codes,['SV_STOCK_WRITE_UNCONFIRMED','SV_STOCK_OT_REVIEW']);
 const again=create('next');
 await a.rejects(again.prepare({otKey:'ot',kind,expectedRevision:log.steps.length+2}),{code:'SV_STOCK_WRITE_UNCONFIRMED'});
 const verified=await again.resolve({otKey:'ot'},()=>fresh('sisventas/ordenes_trabajo/ot'));
 a.equal(verified.status,'committed');a.equal(store.size,0);a.equal(log.writes,log.steps.length+1);
 const tree=await em.get('sisventas');for(const stock of [tree.inventario_operativo.p,tree.compras_resumen.inventario_operativo.p])a.equal(stock.general,expected);
 const row=tree.ordenes_trabajo.ot.materiales[0];
 log.steps.push([kind,expected,row.entregada,row.devueltaPendiente,row.devuelta]);persist()
 }
 const end=Math.max(0,(g??0)-q);
 await step('delivery',[line],end);
 await step('delivery',[{undoDelivery:'op-0'}],g??0);
 a.equal(log.failure,undefined);a.equal(log.proofs.length,2);
 log.pass=true;
 }catch(e){log.error=e.code||e.name;log.frame=e.stack.split('\n').find(x=>x.includes('ot-shortfall-native.cjs'));log.message=e.message.slice(0,95)}
 finally{await env.cleanup();persist()}
 }
 }finally{await em.close();out.closed=true;persist()}
 if(out.rows.some(r=>!r.pass))process.exitCode=1
}
main().catch(e=>{console.log(e.code);process.exitCode=1})
