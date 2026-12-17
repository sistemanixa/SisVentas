'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync(require.resolve('../cotizador/index.js'),'utf8');
function code(name){const start=src.indexOf('async function '+name+'(');a.ok(start>0);return src.slice(start,src.indexOf('\n}',start)+2)}
function oauth(){
 const log=[],ctx={URL,ML_CLIENT_ID:'demo',ML_CLIENT_SECRET:'demo',ML_REDIRECT_URI:'https://fixture.invalid',ML_TOKEN_KEY:'demo',
 asegurarConfiguracionMercadoLibre(){},firmarEstadoOAuthMercadoLibre:()=>'state',validarEstadoOAuthMercadoLibre:v=>v==='state',
 oauthAuthorization:{authorize:async()=>{log.push('auth');return 'demo'},register:async()=>log.push('register'),consume:async()=>{if(log.includes('consume'))throw Error('replay');log.push('consume')}},
 solicitarTokenMercadoLibre:async()=>{log.push('exchange');return {}},guardarTokenMercadoLibre:async()=>log.push('store'),sendHtml:()=>log.push('done'),
 cargarTokenMercadoLibre:async()=>{log.push('read');return {access_token:'fake',expires_at:Date.now()+300000}}};
 return {log,run:name=>vm.runInNewContext('('+code(name+'OAuthMercadoLibre')+')',ctx)};
}
test('44 callback once',async()=>{const {run,log}=oauth(),cb=run('completar'),u=new URL('https://fixture.invalid/?state=state&code=fake');await cb(u,{});await a.rejects(cb(u,{}),/replay/);a.deepEqual(log,['consume','exchange','store','done']);});
test('45 start',async()=>{const {run,log}=oauth();await run('iniciar')({},{writeHead:(status,h)=>{a.equal(status,302);a.equal(new URL(h.Location).searchParams.get('state'),'state');},end(){}});a.deepEqual(log,['auth','register']);});
test('46 status',async()=>{const {run,log}=oauth();const r=await run('estado')();a.equal(r.vigente,true);a.equal(JSON.stringify(r).includes('fake'),false);a.deepEqual(log,['read']);});
function extract(file,cut,edit=s=>s){
 const s=fs.readFileSync(require.resolve('./'+file+'.test.cjs'),'utf8');a.ok(s.indexOf(cut)>0);
 return new Function('require',edit(s.slice(0,s.indexOf(cut)))+';return fixture;')(require);
}
test('50 disponible sin evidencia de despliegue',async()=>{const f=await extract('ot-delete-http-adapter',"test('adaptador")();const r=await f.adapter.preflight({...f.req,url:'/operaciones/ot/disponible'});a.equal(r.ok,true);a.equal(r.enabled,false,'sin evidencia de despliegue no se habilita');a.equal(f.backend.commits.length,0);});
for(const id of [40,43])test(id+' simulación',async t=>{
 const m={calls:0,bytes:0,active:0,peak:0},delay=async value=>{m.calls++;m.active++;m.peak=Math.max(m.active,m.peak);m.bytes+=Buffer.byteLength(JSON.stringify(value??null));await new Promise(done=>setTimeout(done,Number(process.env.QA_RTT||10)));m.active--;};
 let action;
 if(id===40){
 const f=extract('personal-hours-reader','async function denied',s=>s.replace('saved=copy(saved);','saved=copy(saved);await f.delay(saved);'))();f.delay=delay;
 action=async()=>a.equal((await f.reader.read({method:'GET',url:'/laboral/horas-propias',headers:{authorization:'Bearer fixture-token'}})).records.length,3);
 }else{
 const f=extract('employee-directory-binding',"test('GET")(),ref=f.db.ref.bind(f.db);
 f.db.root.sv_empleado_uid={u:{perfilFbKey:'p'}};
 f.db.ref=p=>{const r=ref(p),get=r.get;r.get=async()=>{const v=await get();await delay(v.val());return v};return r};
 action=async()=>{a.equal((await f.api.prepare(await f.actor())).created,false);a.equal(f.calls.tx,0)};
 }
 const start=performance.now();await action();if(id===40&&process.env.QA_OVERLAP)a.equal(m.peak,2);t.diagnostic(JSON.stringify({id,...m,ms:Math.round(performance.now()-start)}));
});
test('49 dos lecturas independientes, un solo alta',async t=>{
 const setup=extract('ot-sale-create-command',"test('Guard y proyectores",s=>s.replace('async function fixture','async function inner')+'\nasync function fixture(){const f=await inner();return {...f,run:()=>f.command.execute(actor,body)}}');
 const f=await setup(),store=f.backend.store,read=store.read.bind(store),seen=new Set(),m={calls:0,bytes:0,peak:0,active:0};
 store.read=async path=>{
  const measure=(path.startsWith('sisventas/ordenes_trabajo/ot_')||path==='sv_chat_directorio/u')&&!seen.has(path);
  if(measure){seen.add(path);m.start??=performance.now();m.active++;m.peak=Math.max(m.peak,m.active);await new Promise(done=>setTimeout(done,Number(process.env.QA_RTT||25)));}
  const value=await read(path);
  if(measure){m.span=Math.round(performance.now()-m.start);m.active--;m.calls++;m.bytes+=Buffer.byteLength(JSON.stringify(value??null));}
  return value;
 };
 const start=performance.now(),result=await f.run();
 delete m.start;if(process.env.QA_OVERLAP)a.equal(m.peak,2);t.diagnostic(JSON.stringify({id:49,...m,ms:Math.round(performance.now()-start)}));
 a.equal(result.created,true);a.equal(f.backend.commits.length,1);a.equal(m.calls,2);
});
