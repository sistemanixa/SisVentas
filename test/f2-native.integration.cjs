'use strict';
const http=require('node:http'),a=require('node:assert/strict'),test=require('node:test');
const {endpoint}=require('./helpers/shared-rtdb-lab.cjs');
test('F2 two isolated HTTP connection pools, one demo tree',async t=>{
 const target=new URL(endpoint());
 a.equal(target.origin,'http://127.0.0.1:'+target.port);
 a.match(target.search,/^\?ns=demo-joint-[a-f0-9]{8}-[a-f0-9]{4}$/);
 const owners=new Map(),counts={};
 function client(id){
  const agent=new http.Agent({keepAlive:true,maxSockets:1});
  t.after(()=>agent.destroy());
  const c=counts[id]={GET:0,PUT:0,conflicts:0,sockets:0};
  return async(url,init)=>{
   a.equal(new URL(url).href,target.href);
   a.ok(['GET','PUT'].includes(init.method||'GET'));
   a.equal(init.redirect,'error');
   c[init.method||'GET']++;
   const res=await new Promise((resolve,reject)=>{
    const req=http.request(target,{agent,method:init.method||'GET',headers:Object.fromEntries(new Headers(init.headers)),signal:init.signal},resolve);
    req.on('error',reject);
    req.end(init.body);
   });
   const socket=res.socket;
   if(!owners.has(socket)){owners.set(socket,id);c.sockets++}
   a.equal(owners.get(socket),id);
   const chunks=[];for await(const chunk of res)chunks.push(chunk);
   if(res.statusCode===412)c.conflicts++;
   return new Response(Buffer.concat(chunks),{status:res.statusCode,headers:res.headers});
  };
 }
 try{
  const {revision,trace}=await require('./helpers/f2-chain.cjs').run(t,client('A'),client('B'));
  a.equal(revision,8);a.equal(counts.A.conflicts,1);a.equal(counts.B.conflicts,0);
  a.ok(counts.B.PUT>0&&counts.A.PUT>0);
  a.equal(counts.A.GET+counts.B.GET,trace.reads);
 }finally{t.diagnostic(JSON.stringify(counts))}
});
