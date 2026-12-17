'use strict';
const a=require('node:assert/strict'),fs=require('fs'),N=require('../../../test/helpers/ot-fields-native-rules-fixture.cjs'),frame=require('./frame.cjs');
const dep=require('module').createRequire(require('path').resolve(process.env.SV_OT_SDK_DIR,'package.json')),{initializeTestEnvironment}=dep('@firebase/rules-unit-testing'),{ref,update,set}=dep('firebase/database');
const file=require('path').resolve(process.env.SV_ADDR_BASE),sha=require('crypto').createHash('sha256').update(fs.readFileSync(file)).digest('hex');
a.equal(sha,'a5af4d9ceb8508af9a6869671c7538df428fc08e5975903c81724ea81d2f8d87');
const result={sha,closed:false},save=()=>fs.writeFileSync(process.env.SV_ADDR_REPORT,JSON.stringify(result,null,2));
async function main(){
 a.equal(process.argv[2],'--exclusive');
 const em=await N.create({runtime:{...N.prerequisites(),rulesBase:file,rulesSetupTimeoutMs:120000},exactRules:true});
 try{
 const u=new URL(em.base);a.equal(u.hostname,'127.0.0.1');a.match(em.ns,/^demo-/);
 const env=await initializeTestEnvironment({projectId:em.ns,database:{host:u.hostname,port:+u.port}});
 try{
 const {before,events:[ac,co,ab]}=await frame();
 const db=({identity:i})=>{const {uid,...claims}=i.token;if(uid!=null)a.equal(uid,i.uid);return env.authenticatedContext(i.uid,claims).database()};
 const lock=e=>set(ref(db(e),'sv_labor_guard'),e.body);
 await em.seed(before);const old=await em.get();result.count=Object.keys(co.body).length;
 a.equal(result.count,34);a.equal(co.identity.uid,'u');a.equal(co.identity.token.svLaborService,true);
 await lock(ac);result.acquired=true;
 const pre=await em.get();a.deepEqual(pre.sv_labor_guard,ac.body);
 try{
 result.live=ac.body.expiresAt>Date.now();a.ok(result.live);
 await a.rejects(update(ref(db(co)),co.body),e=>/permission[_-]denied/i.test(e.code));
 result.denied=true;a.deepEqual(await em.get(),pre);result.intact=true
 }finally{await lock(ab);result.released=true}
 a.deepEqual(await em.get(),old);result.restored=true
 }finally{await env.cleanup()}
 }finally{await em.close();result.closed=true;save()}
}
main().catch(e=>{result.error=e.code||e.name;result.line=e.stack.split('\n').find(l=>l.includes('base.cjs:'))?.split('base.cjs:').pop();save();process.exitCode=1})
