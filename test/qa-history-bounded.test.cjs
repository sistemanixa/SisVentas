'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {createCoordinatedBackend}=require('./helpers/coordinated-backend.cjs');
const {apply}=require('./helpers/labor-ui-flow.cjs');
const Access=require('../cotizador/client-history-access'),Query=require('../cotizador/client-history-query'),Account=require('../cotizador/client-account-projection');
async function fixture({hook=()=>{},size=12}={}){
 const records={own:{id:'OT-OWN',clienteFbKey:'c',tecnicoFbKey:'e',responsableUid:'u',fecha:'2026-11-01'}};
 for(let i=1;i<size;i++)records['ot'+i]={...records.own,id:'OT-'+i,tecnicoFbKey:i%2?'other':'e'};
 const m={calls:0,bytes:0,byPath:{}};
 async function read(path,fn){
  m.calls++;m.byPath[path]=(m.byPath[path]||0)+1;
  hook(path,m.byPath[path],backend);
  if(process.env.QA_DELAY==='1')await new Promise(r=>setTimeout(r,3));
  const v=fn();m.bytes+=Buffer.byteLength(JSON.stringify(v??null));return v;
 }
 const backend=await createCoordinatedBackend({ordenes_trabajo:records}),userReads=[];
 apply(backend.state,{'sv_empleado_uid/u':{perfilFbKey:'profile'}});
 apply(backend.state,{'sv_chat_roles/u':{rol:'vendedor',activo:true},'sv_permisos/vendedor':{indiceVersion:2,indiceRevision:1,indiceModulos:{clientes:true,ordentrabajo:true},acciones:{ot:{verTodas:false}}},'sv_usuarios/profile':{uid:'u',rol:'vendedor',activo:true,empleadoFbKey:'e'},'sisventas/empleados/e':{uid:'u',activo:true}});
 const db={ref:path=>({get:async()=>{const value=await read(path,()=>backend.get(path));return {val:()=>value};},orderByChild:field=>({equalTo:value=>({get:async()=>{const data=await read(path,()=>Object.fromEntries(Object.entries(backend.get(path)||{}).filter(([,row])=>row[field]===value)));return {val:()=>data};}})})})};
 const access=Access.create({auth:{verifyIdToken:async(_,revoked)=>{assert.equal(revoked,true);return {uid:'u'};}},db,readAsUser:async path=>{userReads.push(path);assert.equal(backend.get(path).tecnicoFbKey,'e');return read(path,()=>backend.get(path));}});
 const request={headers:{authorization:'Bearer fixture'}};
 const reader=Query.create({trustedAuthorize:()=>access.authorize(request),readOriginal:access.readOriginal,readHistoryOriginal:access.readHistoryOriginal,verifyHistoryOriginal:access.verifyHistoryOriginal,verifyHistoryBatch:access.verifyHistoryBatch,read:async path=>backend.get(path),query:async(path,{after,limit})=>Object.fromEntries(Object.entries(backend.get(path)||{}).filter(([key])=>!after||key>after).sort(([left],[right])=>left.localeCompare(right)).slice(0,limit))});
 return {m,backend,userReads,reader,input:{accountId:Account.hash('client:c'),domain:'ordenes_trabajo'}};
}

for(const size of [1,12,51])test('historial personal '+size,async t=>{
 const f=await fixture({size}),start=performance.now(),out=await f.reader.page(f.input);
 const {calls,bytes,byPath}=f.m;
 t.diagnostic(JSON.stringify({size,accessCalls:calls,accessBytes:bytes,ms:Math.round(performance.now()-start),profiles:byPath['sv_chat_roles/u']}));
 assert.equal(out.totalRows,Math.ceil(size/2));assert.equal(f.userReads.length,out.totalRows);
 assert.equal(f.backend.commits.length,0);
 assert.equal(Object.entries(byPath).filter(([k,n])=>k.endsWith('/tecnicoFbKey')&&n===2).length,size);
 if(size>1)assert.ok(byPath['sv_chat_roles/u']<2+2*size);
});
for(const mode of ['role','assignment','reset','network'])test('cambio al verificar '+mode,async()=>{
 let fired=false;
 const f=await fixture({hook:(path,n,b)=>{
  if(fired||!path.endsWith('/tecnicoFbKey')||n!==2)return;
  fired=true;
  if(mode==='network')throw Error('corte ficticio');
  if(mode==='assignment')apply(b.state,{[path]:'cambio'});
  if(mode==='role')apply(b.state,{'sv_chat_roles/u/activo':false});
  if(mode==='reset')apply(b.state,{'sv_access_resets/u':{required:true}});
 }});
 await assert.rejects(f.reader.page(f.input));assert.ok(fired);assert.equal(f.backend.commits.length,0);
 if(mode==='network')assert.equal((await f.reader.page(f.input)).totalRows,6);
});
