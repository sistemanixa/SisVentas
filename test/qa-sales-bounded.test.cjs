'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {fixture}=require('./helpers/commercial-ownership-fixtures.cjs');
function sample(){
 const f=fixture(),r=f.db.root.sisventas;
 r.ventas={};const ids=[];
 for(let i=0;i<50;i++){
  const id='s'+i;ids.push(id);
  r.ventas[id]={id:'V-'+i,total:123,presupuestoFbKey:'b'+i,responsableUid:'a'};
  r.presupuestos['b'+i]={...r.presupuestos.budget,creadorOriginalNombre:'Original '+i};
 }
 const ref=f.db.ref.bind(f.db),m={calls:0,bytes:0,origins:0,fail:false};
 f.db.ref=p=>{
  const x=ref(p),get=x.get;
  x.get=async()=>{
   m.calls++;
   if(p.startsWith('sisventas/presupuestos/')){
    m.origins++;
    if(m.fail)throw Error('corte');
   }
   if(process.env.QA_DELAY==='1')await new Promise(done=>setTimeout(done,10));
   const s=await get();m.bytes+=Buffer.byteLength(JSON.stringify(s.val()??null));return s;
  };return x;
 };
 const queryReader=async(path,field,value)=>{
  const data=path.split('/').reduce((o,k)=>o[k],f.db.root);
  const result=Object.fromEntries(Object.entries(data).filter(([,row])=>(row[field]??null)===value));
  m.calls++;m.bytes+=Buffer.byteLength(JSON.stringify(result));
  if(process.env.QA_DELAY==='1')await new Promise(done=>setTimeout(done,10));
  return structuredClone(result);
 };
 const api=require('../cotizador/commercial-ownership').createCommercialOwnership({db:f.db,enabled:true,auth:{verifyIdToken:async uid=>({uid})},scopedReads:true,queryReader,listReadConcurrency:16});
 return {...f,api,auth:uid=>api.authorize({headers:{authorization:'Bearer '+uid}},'ventas'),m,r,ids};
}
for(const kind of ['visibility','detail','batch','list'])test(kind,async t=>{
 const {api,auth,m,r,ids}=sample();
 if(kind==='batch')for(const row of Object.values(r.ventas)){delete row.responsableUid;row.presupuestoFbKey='budget';}
 const start=performance.now(),actor=await auth('a');
 const out=kind==='visibility'?await api.visibleRecords(actor,'ventas'):kind==='list'?(await api.list(actor)).records:await api.visibleRecordsByIds(actor,'ventas',kind==='detail'?['s0']:ids);
 t.diagnostic(JSON.stringify({kind,...m,ms:Math.round(performance.now()-start)}));
 a.equal(Object.keys(out).length,kind==='detail'?1:50);
 if(kind==='list'){a.equal(out.s0._svOriginalAuthor.name,'Original 0');a.equal(m.origins,50);}
 if(kind==='visibility')a.equal(m.origins,0);
 if(kind==='batch')a.equal(m.origins,1);
});
test('origen histórico, rechazo, reintento, propietario cambiado y baja de perfil',async()=>{
 const {api,auth,m,r,db}=sample(),actor=await auth('a');
 delete r.ventas.s0.responsableUid;
 r.ventas.s1.responsableUid='b';
 m.fail=true;await a.rejects(api.visibleRecordsByIds(actor,'ventas',['s0']),/corte/);
 m.fail=false;
 a.deepEqual(Object.keys(await api.visibleRecordsByIds(actor,'ventas',['s0','s1'])),['s0']);
 r.presupuestos.b0.responsableUid='b';
 a.deepEqual(Object.keys(await api.visibleRecordsByIds(actor,'ventas',['s0'])),[]);
 a.equal((await api.visibleRecords(actor,'ventas')).s0,undefined);
 db.root.sv_chat_roles.a.activo=false;
 await a.rejects(api.visibleRecordsByIds(actor,'ventas',['s2']));
});
test('detalle solapa ficha y perfil pero una baja durante la espera impide devolver la ficha',async()=>{
 const {api,auth,db}=sample(),actor=await auth('a'),ref=db.ref.bind(db);
 let resume,point=false;
 const wait=new Promise(done=>{resume=done;});
 db.ref=p=>{
  const r=ref(p),get=r.get;
  r.get=async()=>{if(p==='sv_chat_roles/a')await wait;if(p==='sisventas/ventas/s0')point=true;return get();};
  return r;
 };
 const result=api.visibleRecordsByIds(actor,'ventas',['s0']);
 await new Promise(done=>setImmediate(done));
 const overlapped=point;db.root.sv_chat_roles.a.activo=false;resume();
 await a.rejects(result,e=>e.statusCode===403);a.equal(overlapped,true);
});
