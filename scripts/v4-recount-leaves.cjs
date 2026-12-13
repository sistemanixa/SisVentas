'use strict';
const assert=require('node:assert/strict');
const R=require('./v4-recount-native.cjs'),C=require('./v4-recount-canonical.cjs');
const {common,history,build}=require('./lib/recount-leaves.cjs');
const fs=require('node:fs'),path=require('node:path');
const get=(db,p)=>p.split('/').reduce((v,k)=>v?.[k],db);
async function prepare(db,n){
 const {cmd,patch}=await R.prepare(db,n,Date.now());
 const a=patch[R.source],h=a.ajustesConteo[cmd.id],out={};
 for(const k of common){
  assert.equal(get(db,R.source)[k],get(db,R.summary)[k]);
  assert.equal(a[k],patch[R.summary][k]);
  for(const prefix of [R.source,R.summary])out[prefix+'/'+k]=k==='_svReadOperation'?cmd.id:a[k];
 }
 assert.deepEqual(Object.keys(h).sort(),[...history].sort());
 out[R.source+'/actualizadoEn']=cmd.ts;
 out[R.source+'/ajustesConteo/'+cmd.id]=h;
 assert.equal(Object.keys(out).length,10);
 return out;
}
async function run(emu,report){
 const {canonical:db,negative}=await C.fixtures();
 const a=await prepare(db,1),b=await prepare(db,2);
 const send=async patch=>{
  const r=await emu.request('','PATCH',patch,'uid');
  await r.body?.cancel();return r.status;
 };
 await emu.seed(negative);
 report.negative=await send(a);
 assert.equal(report.negative,401);
 assert.deepEqual(await emu.get('sisventas'),negative.sisventas);
 await emu.seed(db);
 let writes=0;
 const cmd=R.command(1,a[R.source+'/actualizadoEn']);
 const submit=R.client(db,1,async path=>{
  const r=await emu.request(path,'GET',undefined,'uid');
  assert.equal(r.status,200);return r.json();
 },async patch=>{
  writes++;assert.deepEqual(patch,a);
  report.positive=await send(patch);
  assert.equal(report.positive,200);
  throw Error('Acuse perdido después de confirmar en emulador');
 },true);
 const savedResult=await submit(cmd);
 assert.equal(savedResult.value.general,7);
 assert.equal((await submit(cmd)).committed,true);
 assert.equal(writes,1);
 report.clientWrites=writes;
 if(report.positive!==200)assert.deepEqual(await emu.get('sisventas'),db.sisventas);
 assert.equal(report.positive,200);
 const after=await emu.get('sisventas');
 const expected=structuredClone(db);
 for(const [p,v] of Object.entries(a)){
  const keys=p.split('/'),k=keys.pop();
  keys.reduce((o,i)=>o[i]??={},expected)[k]=v;
 }
 assert.deepEqual(after,expected.sisventas);
 report.repeat=await send(a);
 report.stale=await send(b);
 assert.deepEqual([report.repeat,report.stale],[401,401]);
 assert.deepEqual(await emu.get('sisventas'),after);
 await emu.seed(db);
 report.race=await Promise.all([send(a),send(b)]);
 assert.deepEqual([...report.race].sort(),[200,401]);
 const winner=report.race[0]===200?a:b;
 const saved=await emu.get('sisventas');
 for(const [p,v] of Object.entries(winner))assert.deepEqual(get({sisventas:saved},p),v);
 assert.equal(Object.keys(saved.inventario_operativo.p.ajustesConteo).length,1);
 const {race}=require('./stock-clean-delivery-race.cjs');
 for(const two of [false,true])await race(emu,two);
 report.ot='PASS';
 await require('./recount-mixed.cjs')(emu,db,a,report);
}
async function main(){
 const [mode,base,file,flag]=process.argv.slice(2);
 assert.ok(flag===undefined||flag==='--initial');
 const initial=flag==='--initial'?require('./recount-initial-native.cjs'):null;
 const {tree,bytes}=initial?require('./lib/recount-leaves.cjs').initialCandidate(base):build(base);
 if(initial)assert.equal(require('node:crypto').createHash('sha256').update(fs.readFileSync(file)).digest('hex'),'a29201e1dec1b007be00a4e25807ef462831d71869de13c8ffbe47a087656f78');
 assert.ok(fs.readFileSync(file).equals(Buffer.from(JSON.stringify(tree))));
 const {canonical}=await C.fixtures();
 const patch=await prepare(canonical,1);
 const alta=initial?await Promise.all([1,2].map(n=>initial.prepareInitial(canonical,n))):undefined;
 if(mode==='--prepare'){console.log(JSON.stringify({bytes,patch,alta},null,2));return;}
 assert.equal(mode,'--native');
 process.env.SV_OT_FIELDS_RULES_BASE=path.resolve(file);
 const native=require('../test/helpers/ot-fields-native-rules-fixture.cjs');
 const runtime={...native.prerequisites(),rulesSetupTimeoutMs:120000};
 assert.equal(runtime.missing.length,0);
 const emu=await native.create({runtime,exactRules:true});
 const report={bytes,compileMs:Math.round(emu.rulesCompileMs)};
 try{
  await run(emu,report);
  if(initial)await initial.runInitial(emu,canonical,report.initial={});
 }finally{await emu.close();console.log(JSON.stringify(report));}
}
if(require.main===module)main().catch(e=>{console.error(e.message.slice(0,280));process.exitCode=1;});
module.exports={prepare,run};
