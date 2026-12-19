'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),a=require('node:assert/strict');
const {create,prerequisites}=require('./helpers/ot-fields-native-rules-fixture.cjs');
const {integrated}=require('./helpers/payment-history-rules-lab.cjs');
const {state,run}=require('./helpers/client-delete-native-lab.cjs');
async function main(){
 a.equal(process.argv[2],'--exclusive');
 const dep=require('node:module').createRequire(path.resolve(process.env.SV_SECURITY_TOOLS,'package.json'));
 dep.resolve('firebase/database');dep.resolve('@firebase/rules-unit-testing');
 const runtime=prerequisites(),rules=JSON.stringify(integrated(fs.readFileSync(runtime.rulesBase)));
 const hash=require('node:crypto').createHash('sha256').update(rules).digest('hex');
 a.equal(hash,'14968e98c394536c710d19e405d07a6fbcbc55003ef6567aaa1cca52e3aa095c');
 console.log('rules',hash,'bytes',Buffer.byteLength(rules));
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'demo-client-rules-'));
 runtime.rulesSetupTimeoutMs=120000;runtime.rulesBase=path.join(dir,'rules.json');
 fs.writeFileSync(runtime.rulesBase,rules);
 let em;
 try{
  em=await create({runtime,exactRules:true,state:state()});
  console.log('loaded',em.ns);
  const archive=fs.mkdtempSync(path.resolve('demo-client-archive-'));
  console.log('archive',path.basename(archive));
  console.log(JSON.stringify(await run({em,dep,dir:archive})));
 }finally{
  if(em)await em.close();
  fs.unlinkSync(runtime.rulesBase);fs.rmdirSync(dir);console.log('CLOSED');
 }
}
main().catch(e=>{console.error(e.name,e.code,e.message.slice(0,180));process.exitCode=1;});
