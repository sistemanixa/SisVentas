'use strict';
const test=require('node:test'),a=require('node:assert/strict'),P=require('../cotizador/client-account-projection'),L=require('../cotizador/client-account-projections');
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function fixture(){
 const sales={},payments={};
 for(let i=0;i<24;i++)sales['s'+i]={id:'V'+i,total:10.25,clienteFbKey:'c',fecha:'2026-09-01'};
 for(let i=0;i<8;i++)payments['p'+i]={ventaFbKey:'s'+i,monto:3.25,fecha:'2026-10-01'};
 const {patch:base}=await P.build({sales,payments,customers:{clients:{c:{}},index:{},structures:{}},owner:()=> 'u',generation:'ledger-fake'});
 const db={},records={};
 for(const [p,v]of Object.entries(base)){
  if(p.includes('/records/'))records[p]=v;
  if(p.includes('/sources/'))db[p]=v;
  if(p.includes('/members/')){const j=p.lastIndexOf('/');(db[p.slice(0,j)]??={})[p.slice(j+1)]=v;}
 }
 return {db,records};
}
async function run({db,records},delay=0,deny=false){
 const patch=structuredClone(records),memo=new Map(),paths=[],metrics={active:0,max:0,bytes:0};
 async function raw(path){
  if(!memo.has(path))memo.set(path,(async()=>{
   paths.push(path);metrics.max=Math.max(metrics.max,++metrics.active);
   try{await wait(delay);if(deny&&path.includes('/sources/'))throw Error('denied');
    a(Object.hasOwn(db,path));metrics.bytes+=Buffer.byteLength(JSON.stringify(db[path]));return db[path];
   }finally{metrics.active--;}
  })());
  return structuredClone(await memo.get(path));
 }
 const start=performance.now();
 try{await L.rebuildLedgers({patch,raw});}finally{a.equal(metrics.active,0);if(deny)a.deepEqual(patch,records);}
 return {patch,metrics:{...metrics,calls:paths.length,ms:Math.round(performance.now()-start)},paths};
}
test('Extractos general y personal, mismos centavos y orden con lecturas acotadas',async()=>{
 const input=await fixture(),before=structuredClone(input),r=await run(input);
 a.deepEqual(input,before);a.equal(r.metrics.calls,36);
 const ledgers=Object.entries(r.patch).filter(([p])=>p.includes('/ledgers/'));a.equal(ledgers.length,2);
 for(const [,v]of ledgers){a.equal(v.meta.balanceCents,22000);a.equal(Object.keys(v.rows).length,32);}
 a.equal(r.metrics.max,4);
});
test('Rechazo drena la tanda y un reintento relee',async()=>{
 const f=await fixture();await a.rejects(run(f,3,true),/denied/);a.equal((await run(f)).metrics.calls,36);
});
test('Titular fuera de ámbito no produce extracto válido',async()=>{
 const f=await fixture();f.db[P.ROOT+'/sources/sales/s0'].ownerUid='other';
 await a.rejects(run(f),/ámbito/);
});
test('Una sesión retirada detiene la tanda antes de comenzar otra',async()=>{
 const {db,records}=await fixture(),patch=structuredClone(records);
 let active=0,started=0,retired=false;
 const raw=async path=>{
  if(!path.includes('/sources/'))return db[path];
  const n=++started;active++;
  try{
   await wait(n===2?1:12);
   if(n===2)retired=true;
   if(retired)throw Object.assign(Error('Sesión retirada'),{code:'RETIRED'});
   return db[path];
  }finally{active--;}
 };
 await a.rejects(L.rebuildLedgers({patch,raw}),{code:'RETIRED'});
 a.equal(active,0);a.equal(started,4);a.deepEqual(patch,records);
});
test('Dos reconstrucciones simultáneas no comparten pendientes ni errores',async()=>{
 const f=await fixture(),g=structuredClone(f);g.db[P.ROOT+'/sources/sales/s1']=null;
 const [good,bad]=await Promise.allSettled([run(f),run(g)]);
 a.equal(good.status,'fulfilled');a.equal(bad.status,'rejected');a.match(bad.reason.message,/ámbito/);
});
