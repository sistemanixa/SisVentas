'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path'),{createRequire}=require('node:module');
const {memoryDB}=require('./helpers/private-finance-fixtures.cjs'),{Readable}=require('node:stream');
function fixture(){
 const db=memoryDB({sisventas:{ventas:{sale:{id:'V-FICTICIA',empleadoFbKey:'e',comisionHabilitada:true,estadoPago:'pago_total',items:[{qty:1,punit:100,sub:100,costoUnitarioPresupuestado:40}],subtotal:100,total:100,iva:0,conIva:false}},pagos:{p:{ventaFbKey:'sale',ventaId:'V-FICTICIA',monto:100,ts:2000}},empleados:{e:{nombre:'Persona ficticia',activo:true}},config:{maxComisionPct:10,comisionesEmpleados:{e:{pct:10}}},gastos:{},ctaemp:{},comisiones_generacion:{}}});
 const {apply}=require('./helpers/labor-ui-flow.cjs');apply(db.root,{sv_labor_config:{schema:1,ready:true}});apply(db.root,require('../cotizador/payment-membership-index').buildIndex(db.root.sisventas.pagos,{generation:'event-http-fixture',ready:true}).patch);
 const original=db.ref.bind(db);
 const memoryFetch=async(input,options)=>{const url=new URL(input),target=decodeURIComponent(url.pathname).replace(/^\//,'').replace(/\.json$/,'');let value;if(options.method==='GET'){value=(await original(target).get()).val();}else if(options.method==='PUT'){value=JSON.parse(options.body);apply(db.root,{[target]:value});}else if(options.method==='PATCH'){apply(db.root,JSON.parse(options.body));value={ok:true};}else assert.fail('Unsupported fixture transport');return new Response(JSON.stringify(value),{status:200,headers:{'Content-Type':'application/json'}});};db.ref=p=>{const r=original(p);return {...r,toString:()=> 'https://fixture.invalid/'+p,orderByChild:field=>({equalTo:value=>({get:async()=>{const data=(await r.get()).val()||{};return {val:()=>Object.fromEntries(Object.entries(data).filter(([,x])=>x[field]===value))};}})})};};
 const caller='worker@example.invalid',audience='https://service.example.invalid';let handler,verified=0;
 const ownRequire=createRequire(path.resolve('cotizador/index.js'));
 function requireForTest(name){if(name==='./labor-runtime')return {createLaborRuntime:options=>ownRequire(name).createLaborRuntime({...options,enabled:true,accessToken:async()=>'FICTIONAL-IN-MEMORY-ONLY',fetchImpl:memoryFetch})};if(name==='firebase-admin')return {apps:[{}],database:()=>db,app:()=>({options:{credential:{getAccessToken:async()=>{throw Error('Credenciales bloqueadas en prueba');}}}})};if(name==='http')return {createServer:fn=>{handler=fn;return {listen:()=>assert.fail('No abrir un servidor real')};}};if(name==='google-auth-library')return {OAuth2Client:class {async verifyIdToken({idToken,audience:aud}){verified++;if(idToken!=='SIGNED-FIXTURE'||aud!==audience)throw Error('Invalid fixture token');return {getPayload:()=>({email:caller,email_verified:true,iss:'https://accounts.google.com',aud:audience})};}}};return ownRequire(name);}
 const context={require:requireForTest,module:{exports:{}},process:{env:{COMMISSION_EVENT_ENABLED:'true',COMMISSION_EVENT_AUDIENCE:audience,COMMISSION_EVENT_CALLER:caller,COMMISSION_EVENT_INSTANCE:'demo',COMMISSION_GENERATION_ENABLED:'true',COMMISSION_GENERATION_FROM:'1970-01-01T00:00:01Z'}},console:{log(){},warn(){},error(){}},Buffer,URL,URLSearchParams,AbortSignal,AbortController,setTimeout,clearTimeout,setInterval,clearInterval,fetch:()=>assert.fail('No acceder a Internet')};vm.runInNewContext(fs.readFileSync('cotizador/index.js','utf8'),context);
 async function request(token='SIGNED-FIXTURE',event={}){let status,body,resumed=0;const req=Object.assign(Readable.from([JSON.stringify(event.payload||{data:0,delta:999999})]),{method:'POST',url:'/internal/commission-event',headers:{authorization:token?'Bearer '+token:'','ce-specversion':'1.0','ce-type':'google.firebase.database.ref.v1.written','ce-instance':'demo','ce-id':event.id||'http-event-1','ce-source':event.source||'//firebasedatabase.googleapis.com/projects/demo/locations/us-central1/instances/demo','ce-ref':event.ref||'sisventas/pagos/p/monto'}});const resume=req.resume.bind(req);req.resume=function(){resumed++;return resume();};const res={setHeader(){},writeHead(code){status=code;},end(value){body=value;}};await handler(req,res);return {status,data:JSON.parse(body),resumed};}
 return {db,request,get verified(){return verified;}};
}
test('ruta HTTP real rechaza anónimo y token incorrecto sin escribir trabajo ni finanzas',async()=>{const f=fixture(),before=JSON.stringify(f.db.root);assert.equal((await f.request('')).status,401);assert.equal((await f.request('invalid')).status,401);assert.equal(JSON.stringify(f.db.root),before);});
test('ruta HTTP con entrega autenticada genera una sola comisión canónica y conserva el segundo envío',async()=>{const f=fixture();const first=await f.request();assert.equal(first.status,200);assert.equal(first.data.result,'generada');assert.equal(first.resumed,1);const expenses=Object.values(f.db.root.sisventas.gastos);assert.equal(expenses.length,1);assert.equal(expenses[0].monto,6);assert.equal(expenses[0].estado,'pendiente_aprobacion');const before=JSON.stringify(f.db.root.sisventas);assert.equal((await f.request()).status,200);assert.equal(JSON.stringify(f.db.root.sisventas),before);assert.equal(f.verified,2);});
test('real HTTP native assignment event is ignored without financial jobs; later actual payment still generates',async()=>{const f=fixture(),before=JSON.stringify(f.db.root),payload={data:structuredClone(f.db.root.sisventas.ventas.sale),delta:{comisionadoPrincipalFbKey:'e',comisionadoPrincipal:'Persona ficticia',audit:{0:{tipo:'comisionado_principal_asignado',actorUid:'admin-fixture',usuario:'Admin ficticio',fecha:'2026-11-13T12:00:00.000Z',accion:'Comisionado principal asignado',empleadoFbKey:'e',empleadoNombre:'Persona ficticia'}}}};const r=await f.request('SIGNED-FIXTURE',{id:'assignment-http-event',ref:'sisventas/ventas/sale',payload});assert.equal(r.status,200);assert.equal(r.data.reason,'assignment_only');assert.equal(JSON.stringify(f.db.root),before);const next=await f.request('SIGNED-FIXTURE',{id:'actual-payment-after-assignment'});assert.equal(next.status,200);assert.equal(next.data.result,'generada');assert.equal(Object.keys(f.db.root.sisventas.gastos).length,1);});

test('entrega de metadatos del emisor real y reintento generan una sola comisión',async()=>{
 const f=fixture(),instance='nixa-sisventas-default-rtdb',target='https://cotizador-is54pr4fha-rj.a.run.app';
 const forward=require('../cloud-functions/commission-events/forwarder').createForwarder({instance,target,client:async()=>({request:async req=>{
  assert.deepEqual(req.data,{});
  return f.request('SIGNED-FIXTURE',{payload:req.data,source:req.headers['ce-source'].replace(instance,'demo'),id:req.headers['ce-id'],ref:req.headers['ce-ref']});
 }})});
 const context={eventType:'google.firebase.database.ref.write',eventId:'metadata-only-1',timestamp:new Date().toISOString(),resource:'projects/_/instances/'+instance+'/refs/sisventas/pagos/p/monto'};
 await forward({},context);
 const before=structuredClone(f.db.root.sisventas);
 await forward({},context);
 assert.deepEqual(f.db.root.sisventas,before);
 assert.equal(Object.keys(before.gastos).length,1);
});
test('metadatos sin firma, ruta completa o cuerpo parcial no autorizan escrituras',async()=>{
 const f=fixture(),before=structuredClone(f.db.root);
 assert.equal((await f.request('',{payload:{}})).status,401);
 assert.equal((await f.request('SIGNED-FIXTURE',{payload:{}})).status,400);
 for(const [ref,payload] of [['sisventas/ventas/sale',{}],['sisventas/pagos/p',{}],['sisventas/pagos/p/monto',{delta:42}],['sisventas/pagos/p/monto',{data:1}],['sisventas/pagos/p/monto',{fake:true}]]){
  assert.equal((await f.request('SIGNED-FIXTURE',{ref,payload,source:'//firebasedatabase.googleapis.com/projects/_/locations/us-central1/instances/demo'})).status,400);
 }
 assert.deepEqual(f.db.root,before);
});
