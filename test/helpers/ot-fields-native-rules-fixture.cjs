'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),net=require('node:net'),cp=require('node:child_process'),assert=require('node:assert/strict');
function exists(file){try{fs.statSync(file);return true;}catch(error){if(['ENOENT','ENOTDIR'].includes(error.code))return false;throw error;}}
function executableExists(command){if(path.isAbsolute(command)||/[\\/]/.test(command))return exists(command);const suffixes=process.platform==='win32'?['',...(process.env.PATHEXT||'.EXE;.CMD;.BAT').split(';')]:[''];return(process.env.PATH||'').split(path.delimiter).some(folder=>suffixes.some(suffix=>exists(path.join(folder,command+suffix))));}
function prerequisites({chrome}={}){const runtime={java:process.env.SV_TEST_JAVA||(process.platform==='win32'?'C:/SisVentas/tmp/sales-indexed31719/java/jdk-21.0.13+9-jre/bin/java.exe':'java'),jar:process.env.SV_RTDB_EMULATOR_JAR||path.join(os.homedir(),'.cache/firebase/emulators/firebase-database-emulator-v4.11.2.jar'),rulesBase:process.env.SV_OT_FIELDS_RULES_BASE||'C:/SisVentas/tmp/ot207-addition-diagnosis-20261203/installed-product-candidate-rules.private.json',chrome};runtime.missing=[];for(const[field,available,env]of [['rulesBase',exists,'SV_OT_FIELDS_RULES_BASE'],['java',executableExists,'SV_TEST_JAVA'],['jar',exists,'SV_RTDB_EMULATOR_JAR'],...(chrome?[['chrome',executableExists,'SV_TEST_CHROME']]:[])])if(!available(runtime[field]))runtime.missing.push(env+'='+runtime[field]);return runtime;}
async function create({sourceRoot,state,runtime=prerequisites(),exactRules=false}){
 const rulesSetupTimeoutMs=runtime.rulesSetupTimeoutMs??60000;
 assert(Number.isInteger(rulesSetupTimeoutMs)&&rulesSetupTimeoutMs>=60000&&(rulesSetupTimeoutMs<=120000||exactRules&&runtime.historyDemo===true&&rulesSetupTimeoutMs===240000),'bounded offline Rules compilation budget');
 const ns='demo-ot-fields-ui',dir=fs.mkdtempSync(path.join(os.tmpdir(),'sv-fields-ui-')),socket=net.createServer();await new Promise(r=>socket.listen(0,'127.0.0.1',r));const port=socket.address().port;await new Promise(r=>socket.close(r));const base='http://127.0.0.1:'+port,fd=fs.openSync(path.join(dir,'java.private.log'),'w');
 const child=cp.spawn(runtime.java,['-jar',runtime.jar,'--host','127.0.0.1','--port',String(port),'--single_project_mode','Error'],{windowsHide:true,stdio:['ignore',fd,fd]}),exited=new Promise(r=>child.once('exit',r));
 // Compiling the full current Rules is emulator setup; business I/O keeps its 15s bound.
 async function request(p='',method='GET',value,uid=null,query={}){const u=new URL(base+'/'+p+'.json?ns='+ns),headers={'Content-Type':'application/json'};for(const[k,v]of Object.entries(query))u.searchParams.set(k,String(v));if(uid){const enc=v=>Buffer.from(JSON.stringify(v)).toString('base64url'),now=Math.floor(Date.now()/1000);u.searchParams.set('auth',enc({alg:'none',typ:'JWT'})+'.'+enc({iss:'https://securetoken.google.com/'+ns,aud:ns,sub:uid,user_id:uid,iat:now,exp:now+300,firebase:{sign_in_provider:'custom'}})+'.');}else headers.Authorization='Bearer owner';return fetch(u,{method,headers,...(value===undefined?{}:{body:JSON.stringify(value)}),signal:AbortSignal.timeout(p==='.settings/rules'?rulesSetupTimeoutMs:15000)});}
 async function close(){if(child.exitCode===null){child.kill();await exited;}fs.closeSync(fd);}
 async function seed(state){const response=await request('','PUT',state);assert.equal(response.status,200,await response.text());}
 try{
  let ready=false;
  for(let i=0;i<100&&!ready;i++){try{const r=await request();ready=r.ok;await r.body?.cancel();}catch{}if(!ready)await new Promise(r=>setTimeout(r,100));}
  assert(ready,'own local RTDB emulator ready');
  const baseline=JSON.parse(fs.readFileSync(runtime.rulesBase,'utf8'));
  const candidate=exactRules?baseline:require(path.join(sourceRoot,'scripts/lib/ot-fields-direct-rules.cjs')).build(baseline);
  const rulesCompileStarted=performance.now();
  const response=await request('.settings/rules','PUT',candidate);
  const rulesCompileMs=performance.now()-rulesCompileStarted;
  assert.equal(response.status,200,await response.text());
  if(state!==undefined)await seed(state);
  return{request,close,dir,base,ns,seed,rulesCompileMs,rulesSetupTimeoutMs,async get(p=''){const r=await request(p);assert.equal(r.status,200);return r.json();}};
 }catch(error){await close();throw error;}
}
module.exports={create,prerequisites};
