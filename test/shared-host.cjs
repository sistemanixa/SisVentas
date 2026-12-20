'use strict';
const {spawn}=require('node:child_process'),{once}=require('node:events'),net=require('node:net'),a=require('node:assert/strict');
const {prerequisites}=require('./helpers/ot-fields-native-rules-fixture.cjs');
const cases=new Map([
 ['', 'shared-rtdb'],
 ['--oc-preparation','oc-one-tree'],
 ['--f2','f2-native'],
 ['--f4','f4-shared-manifests'],
 ['--f8-restart','f8-authority-restart'],
 ['--f8','f8-clients-chain']
]);
function select(args){
 a.ok(args.length===1 || args.length===2);
 a.equal(args[0],'--exclusive');
 const mode=args.length===1?'':args[1];
 a.ok(cases.has(mode) && (args.length===1 || mode!==''));
 return 'test/'+cases.get(mode)+'.integration.cjs';
}
module.exports={select};
async function main(){
 const target=select(process.argv.slice(2));
 const {java,jar}=prerequisites();
 const loop='127.0.0.1',ns='demo-joint-'+require('node:crypto').randomUUID().slice(0,13);
 const server=net.createServer();server.listen(0,loop);await once(server,'listening');
 const port=server.address().port;await new Promise(r=>server.close(r));
 a.ok(port>=1024&&![4173,8765,8080,9046,24189,24204,24205,50861,54658,60226,8766,53490,64314].includes(port));
 const host=loop+':'+port;
 const em=spawn(java,['-jar',jar,'--host',loop,'--port',String(port),'--single_project_mode','Error'],{stdio:'ignore',windowsHide:true});
 const exit=once(em,'exit');
 try{
  const deadline=Date.now()+30000;
  for(;;){
   a.equal(em.exitCode,null);
   try{
    const response=await fetch('http://'+host+'/.json?ns='+ns,{redirect:'error',signal:AbortSignal.timeout(3000)});
    a.equal(response.status,200);a.equal(await response.json(),null);break;
   }catch(e){if(e.cause?.code!=='ECONNREFUSED'||Date.now()>deadline)throw e}
   await new Promise(r=>setTimeout(r,100))
  }
  const child=spawn(process.execPath,['--test','--test-reporter=tap',target],{stdio:'inherit',windowsHide:true,env:{...process.env,FIREBASE_DATABASE_EMULATOR_HOST:host,SV_JOINT_EXCLUSIVE:ns}});
  const [status]=await once(child,'exit');a.equal(status,0)
 }finally{if(em.exitCode===null)em.kill();await exit;console.log('CLOSED demo-joint')}
}
if(require.main===module)main().catch(e=>{console.error(e.code||e.name);process.exitCode=1});
