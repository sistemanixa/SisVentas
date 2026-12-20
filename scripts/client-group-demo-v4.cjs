'use strict';
const fs=require('node:fs'),{spawn}=require('node:child_process'),assert=require('node:assert/strict');
const origin='http://127.0.0.1:9187/',databaseURL='https://demo-clients.invalid';
const java=process.env.JAVA_EXE||'C:/SisVentas/tmp/sales-indexed31719/java/jdk-21.0.13+9-jre/bin/java.exe',jar=process.env.FIREBASE_JAR||process.env.USERPROFILE+'/.cache/firebase/emulators/firebase-database-emulator-v4.11.2.jar';
const url=p=>origin+p+'.json?ns=demo-clients';
const headers={Authorization:'Bearer owner','Content-Type':'application/json'};
async function io(p,body){
 const r=await fetch(url(p),{headers,method:body===undefined?'GET':'PUT',body:body===undefined?undefined:JSON.stringify(body)});
 if(!r.ok)throw Error(p+' '+r.status+' '+(await r.text()).slice(0,320));return r.json();
}
const child=spawn(java,['-Xmx2050m','-jar',jar,'--host','127.0.0.1','--port','9187'],{windowsHide:true});
let output='';for(const stream of [child.stdout,child.stderr])stream.on('data',b=>{output+=b;});
(async()=>{
 let ok=false;
 for(let i=0;i<60;i++){
  if(child.exitCode!==null)throw Error('No arrancó');
  if(output.includes('listening')||output.includes('Listening')){ok=true;break}
  await new Promise(r=>setTimeout(r,200));
 }
 assert(ok);
 await io('.settings/rules',JSON.parse(fs.readFileSync('final.json')));
  console.log('Reglas cargadas');
 const denial=new URL(url("sv_client_group_fence"));
 denial.searchParams.set("auth_variable_override",JSON.stringify({uid:'sv-client-group-v4',token:{svGroupStage:'acquire'}}));
 const denied=await fetch(denial,{headers,method:"PUT",body:'{"id":"x"}'});
 assert([401,403].includes(denied.status),'Falta restricción en identidad de servicio '+denied.status);
 const fetchImpl=async(u,opt)=>{
  const local=new URL(origin);local.pathname=u.pathname;local.search=u.search;local.searchParams.set('ns','demo-clients');const res=await fetch(local,opt);
  if(!res.ok) console.log(opt.method,new URL(u).pathname,res.status,(await res.clone().text()).slice(0,90));
  return res;
 };
 const input=fs.readFileSync('test/client-group-commercial.test.cjs','utf8').replaceAll('\r\n','\n');
 const pre=input.slice(0,input.indexOf(' const source=')).replaceAll("require('../","require('./").replace("databaseURL='https://demo-clients.invalid'","databaseURL=localURL").replace("function setup()","async function setup(anchor)");
 const build=new Function('require','localURL','io','fetchImpl',pre+
 "const source=require('./cotizador/client-group-source-v4').create({databaseURL,databaseId,cutId,store:{read:p=>io(p)},accessToken:async()=>'owner',fetchImpl});if(anchor){state.sisventas.clientes.p.activo=true;delete state.sisventas.clientes.p.dir;delete state.sisventas.clientes_unificados.g1.sedes.siteP;state.sisventas.clientes_unificados.g1.cantidadSedes=1;state.sisventas.clientes_unificados_indice.p={clienteKey:'g1',sinDomicilio:true};}await io('',state);\n"+
 input.slice(input.indexOf(' const service='),input.indexOf(' const entries='))+
 'return {service,read,state};} return setup;')(require('node:module').createRequire(process.cwd()+'/package.json'),databaseURL,io,fetchImpl);
 for(const k of ['s','p',null]){
  const f=await build(k===null),target={scope:k?'domicilio':'grupo',groupKey:'g1',...(k?{clientKey:k}:{})};
  const call=(action,payload,props={})=>f.service.handle({url:'/clientes/grupo/'+action,method:'POST'},{permanent:true,databaseId:'demo-clients',payload,...props});
  const members=(k?[k]:['p','s']).map(key=>{const c=f.state.sisventas.clientes[key];return [key,f.state.sisventas.clientes_unificados_indice[key].sedeKey||null,c.id,c.nombre,c.dir||'',c.activo,null]});
  const t=performance.now(),preview=await call('preview',{target,reverseSales:[]},{members}),t2=performance.now();
  const receipt=await call('confirm',{id:preview.id,reviewHash:preview.reviewHash}),t3=performance.now();
  assert.equal(receipt.status,'committed');const state=await io('sisventas');
  assert.equal(preview.counts.credenciales,k?1:2);
  assert.deepEqual(state.credencialesPorCliente.z,{demo:{owner:'z'}});
  assert.equal(!!state.clientes.s,k==='p');assert.equal(!!state.clientes.p,!!k);
  assert.equal(!!state.credenciales?.C102,k==='p');assert.equal(!!state.credencialesPorCliente?.p,k==='s');
  assert.equal(!!state.clientes_unificados.g1,!!k);
  if(k==='p')assert.equal(state.clientes_unificados_indice.p.sinDomicilio,true);
  assert.equal(await io('sv_client_group_fence'),null);
  const log=await io('sv_client_group_operations/v1/'+receipt.id);
  assert.deepEqual(Object.keys(log).sort(),['actorUid','cutId','databaseId','id','permanent','receiptHash','reviewHash','sourceHash','status']);
  console.log(k||'grupo','OK',Math.round(t2-t),Math.round(t3-t2));
 }
})().catch(e=>{console.error(e.stack,e.reason);process.exitCode=1}).finally(()=>{child.kill();if(process.exitCode)console.log(output.slice(-280))});
