'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto');
const source=fs.readFileSync('js/core/labor-writes.js','utf8');
const clone=value=>value==null?null:structuredClone(value);
const response=(data,status=200)=>({ok:status>=200&&status<300,status,json:async()=>clone(data)});
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};

function fixture(){
 const state={sisventas:{gastos:{g:{monto:10,estado:'pendiente'}},ctaemp:{emp:{m:{monto:10}}},ventas:{v:{total:100}},pagos:{},config:{cargos:{c:{valorHora:100}}}}};
 const commands=[],direct=[],reads=[],headers=[];let sequence=0,handler=null,beforeGet=null,headerTask=null,holds=0,releases=0;
 const get=path=>path.split('/').filter(Boolean).reduce((node,key)=>node&&Object.hasOwn(node,key)?node[key]:null,state)??null;
 function put(path,value){const parts=path.split('/').filter(Boolean),last=parts.pop();let target=state;for(const key of parts)target=target[key]||={};if(value===null)delete target[last];else target[last]=clone(value);}
 const ref=(_,path='')=>({key:path.split('/').filter(Boolean).at(-1)||null,toString:()=> 'https://fixture.invalid/'+path});
 const sdk={ref,
  set(r,value){direct.push(['set',r.toString(),value]);return Promise.resolve();},update(r,value){direct.push(['update',r.toString(),value]);return Promise.resolve();},remove(r){direct.push(['remove',r.toString()]);return Promise.resolve();},
  push(r,value){const child=ref(null,new URL(r.toString()).pathname.replace(/^\//,'')+'/push-'+(++sequence)),plain=ref(null,new URL(child.toString()).pathname.replace(/^\//,''));if(value!=null)direct.push(['push',child.toString(),value]);const pending=Promise.resolve(plain);child.then=pending.then.bind(pending);child.catch=pending.catch.bind(pending);return child;},
  async get(r){const path=new URL(r.toString()).pathname.replace(/^\//,'');reads.push(path);if(beforeGet)await beforeGet(path);return {key:r.key,ref:r,val:()=>clone(get(path)),exists:()=>get(path)!==null};},
  runTransaction(r,fn,options){direct.push(['transaction',r.toString(),fn,options]);return Promise.resolve({committed:false});}
 };
 const user={uid:'u'},root={fbDB:{},fbAuth:{currentUser:user},currentUserUid:'u',currentRole:'admin',PERMISOS_ROLES:{admin:{indiceRevision:1}},crypto:{subtle:crypto.webcrypto.subtle,randomUUID:()=> '00000000-0000-4000-8000-'+String(++sequence).padStart(12,'0')},
  SVForegroundSession:{holdDatabase(){holds++;return ()=>{holds--;releases++;};}},SISVENTAS_FUNCTIONS:{cotizadorProveedor:'https://gateway.invalid'},
  SVServiceAuth:{async headers(base){headers.push(base);if(headerTask)await headerTask();return {...base,Authorization:'Bearer fixture-token'};}},
  async fetch(url,options){assert.equal(url,'https://gateway.invalid/laboral/escritura');assert.equal(options.method,'POST');assert.equal(options.headers.Authorization,'Bearer fixture-token');const command=JSON.parse(options.body);commands.push(command);if(handler)return handler(command,options);return commit(command);}
 };
 function commit(command){if(command.kind==='patch')for(const [path,value]of Object.entries(command.value))put(path,value);else put(command.path,command.value);return response({ok:true,committed:true,...(command.kind==='compare'?{value:get(command.path)}:{})});}
 const context={window:root,URL,TextEncoder,Uint8Array,AbortSignal,Promise};vm.createContext(context);vm.runInContext(source,context);root.SVLaborWrites.install({sdk});
 return {root,sdk,state,commands,direct,reads,headers,ref:path=>ref(null,path),get,put,commit,setHandler(fn){handler=fn;},setBeforeGet(fn){beforeGet=fn;},setHeaders(fn){headerTask=fn;},get holds(){return holds;},get releases(){return releases;}};
}

for(const domain of ['reclamos','equipos','tickets','agenda','remitos','ordenesTrabajo','ordenes','listas_materiales'])test('target relation writer '+domain+' is coordinated without History or extra capability reads',async()=>{
 const f=fixture();let starts=0;f.root.SVClientAccountHost={start:async()=>{starts++;},coordinated:()=>true};
 await f.root.fbSet(f.ref('sisventas/'+domain+'/r'),{descripcion:'Ficticio'});
 assert.equal(f.commands.length,1);assert.equal(f.direct.length,0);assert.equal(starts,0);assert.equal(f.reads.length,0);assert.deepEqual(f.get('sisventas/'+domain+'/r'),{descripcion:'Ficticio'});
});

for(const domain of ['reclamos','equipos','tickets','agenda','remitos','ordenesTrabajo','ordenes','listas_materiales'])test('target relation '+domain+' preserves set/update/compare/push/remove payloads and point CAS',async()=>{
 const f=fixture(),path='sisventas/'+domain+'/r',original={descripcion:'Ficticio',ventaFbKey:'sale-a',importe:12.345,detalle:{conservar:true}};
 f.put('sisventas/'+domain+'/ajeno',{intacto:true});await f.root.fbSet(f.ref(path),original);await f.root.fbUpdate(f.ref(path),{ventaFbKey:'sale-b'});
 const before=f.get(path),expectedHash=crypto.createHash('sha256').update(f.root.SVLaborWrites.canonical(before)).digest('hex');
 const changed=await f.root.fbRunTransaction(f.ref(path),row=>({...row,ventaFbKey:'sale-c'}));assert.equal(changed.committed,true);assert.equal(f.commands[2].expectedHash,expectedHash);
 const child=await f.root.fbPush(f.ref('sisventas/'+domain),{ventaFbKey:'sale-c',descripcion:'Nuevo ficticio'});assert.equal(f.get('sisventas/'+domain+'/'+child.key).ventaFbKey,'sale-c');await f.root.fbRemove(f.ref(path));
 assert.deepEqual(f.commands.map(c=>c.kind),['set','patch','compare','set','set']);assert.deepEqual(f.commands[0].value,original);assert.equal(f.commands[4].value,null);assert.deepEqual(f.get('sisventas/'+domain+'/ajeno'),{intacto:true});assert.deepEqual(f.reads,[path]);assert.equal(f.direct.length,0);assert.equal(f.holds,0);
});

test('target relation server denial or revoked session never falls back to SDK',async()=>{
 for(const domain of ['reclamos','equipos','tickets','agenda','remitos','ordenesTrabajo','ordenes','listas_materiales']){
  const denied=fixture();denied.setHandler(()=>response({ok:false,code:'SV_LABOR_FORBIDDEN',mensaje:'Sin permiso'},403));await assert.rejects(denied.root.fbSet(denied.ref('sisventas/'+domain+'/r'),{ventaFbKey:'sale'}),{code:'SV_LABOR_FORBIDDEN'});assert.equal(denied.direct.length,0);assert.equal(denied.commands.length,1);assert.equal(denied.get('sisventas/'+domain+'/r'),null);
  const revoked=fixture();revoked.setHeaders(async()=>{revoked.root.PERMISOS_ROLES.admin.indiceRevision++;});await assert.rejects(revoked.root.fbSet(revoked.ref('sisventas/'+domain+'/r'),{ventaFbKey:'sale'}),{code:'SV_LABOR_SESSION'});assert.equal(revoked.commands.length,0);assert.equal(revoked.direct.length,0);
 }
});

test('target relation metadata is server-only for every SDK mutation shape',async()=>{
 const f=fixture(),ref=f.ref('sv_sale_delete_relations/v1/coverage');
 await assert.rejects(f.root.fbSet(ref,{ready:true}),{code:'SV_LABOR_SERVICE_ONLY'});await assert.rejects(f.root.fbUpdate(ref,{ready:true}),{code:'SV_LABOR_SERVICE_ONLY'});await assert.rejects(f.root.fbRemove(ref),{code:'SV_LABOR_SERVICE_ONLY'});await assert.rejects(f.root.fbRunTransaction(ref,()=>({ready:true})),{code:'SV_LABOR_SERVICE_ONLY'});assert.throws(()=>f.root.fbPush(ref,{ready:true}),{code:'SV_LABOR_SERVICE_ONLY'});
 assert.equal(f.direct.length,0);assert.equal(f.commands.length,0);assert.equal(f.reads.length,0);
});

test('first customer set, update, remove, transaction and push wait for coordinated readiness before choosing the writer',async()=>{
 const f=fixture(),ready=deferred();let enabled=false;f.root.SVClientAccountHost={start:async()=>{await ready.promise;enabled=true;},coordinated:()=>enabled};f.put('sisventas/clientes/compare',{nombre:'Antes'});
 const set=f.root.fbSet(f.ref('sisventas/clientes/set'),{nombre:'Alta'}),update=f.root.fbUpdate(f.ref('sisventas'),{'clientes/update/nombre':'Actualizado'}),remove=f.root.fbRemove(f.ref('sisventas/clientes/remove')),transaction=f.root.fbRunTransaction(f.ref('sisventas/clientes/compare'),v=>({...v,nombre:'Después'})),push=f.root.fbPush(f.ref('sisventas/clientes'),{nombre:'Nueva clave'});
 assert.ok(push.key);assert.equal(f.direct.length,0);assert.equal(f.commands.length,0);assert.equal(f.reads.length,0);ready.resolve();await Promise.all([set,update,remove,transaction,push]);assert.equal(f.commands.length,5);assert.equal(f.direct.length,0);assert.equal(f.get('sisventas/clientes/set').nombre,'Alta');assert.equal(f.get('sisventas/clientes/update/nombre'),'Actualizado');assert.equal(f.get('sisventas/clientes/compare').nombre,'Después');assert.equal(f.get('sisventas/clientes/'+push.key).nombre,'Nueva clave');
});
test('disabled customer candidate preserves original SDK writes and unrelated routes do not consult its configuration',async()=>{
 const f=fixture();let starts=0;f.root.SVClientAccountHost={start:async()=>{starts++;return false;},coordinated:()=>false};await f.root.fbSet(f.ref('sv_chat/a'),{texto:'Ajeno'});assert.equal(starts,0);await f.root.fbSet(f.ref('sisventas/clientes/c'),{nombre:'Cliente'});await f.root.fbRemove(f.ref('sisventas/clientes/c'));await f.root.fbUpdate(f.ref('sisventas/clientes/c'),{nombre:'Otro'});assert.deepEqual(f.direct.map(v=>v[0]),['set','set','remove','update']);assert.equal(starts,3);assert.equal(f.commands.length,0);
});
test('customer configuration failure or session change never falls back to a direct SDK save',async()=>{
 for(const mode of ['failure','session']){const f=fixture(),ready=deferred();f.root.SVClientAccountHost={start:()=>ready.promise,coordinated:()=>false};const pending=f.root.fbSet(f.ref('sisventas/clientes/c'),{nombre:'Conservar'});if(mode==='failure'){ready.reject(Error('No se pudo verificar'));await assert.rejects(pending,/verificar/);}else{f.root.currentRole='otro';ready.resolve(false);await assert.rejects(pending,{code:'SV_LABOR_SESSION'});}assert.equal(f.direct.length,0);assert.equal(f.commands.length,0);}
});
test('customer atomic transform waits for readiness before reading original records',async()=>{
 const f=fixture(),ready=deferred();let enabled=false;f.root.SVClientAccountHost={start:async()=>{await ready.promise;enabled=true;},coordinated:()=>enabled};f.put('sisventas/clientes/c',{nombre:'Antes'});f.setHandler(()=>response({ok:true,committed:true}));const result=f.root.SVLaborWrites.atomic({paths:['sisventas/clientes/c'],build:values=>({'sisventas/clientes/c':{...values['sisventas/clientes/c'],nombre:'Después'}})});assert.equal(f.reads.length,0);ready.resolve();await result;assert.deepEqual(f.reads,['sisventas/clientes/c']);assert.equal(f.commands[0].kind,'atomic');assert.equal(f.direct.length,0);
});

test('instalar es idempotente y las rutas ajenas conservan el SDK sin llamadas al gateway',async()=>{
 const f=fixture(),wrapped=f.root.fbSet;f.root.SVLaborWrites.install({sdk:f.sdk});assert.equal(f.root.fbSet,wrapped);
 await f.root.fbSet(f.ref('sisventas/clientes/c'),{nombre:'Ficticio'});await f.root.fbUpdate(f.ref('sisventas/config'),{tipoCambio:{usd:100}});
 await f.root.fbRemove(f.ref('sv_chat/c/m'));await f.root.fbRunTransaction(f.ref('sv_chat/c/m'),()=>undefined,{applyLocally:false});
 assert.deepEqual(f.direct.map(x=>x[0]),['set','update','remove','transaction']);assert.equal(f.commands.length,0);assert.equal(f.holds,0);
 for(const path of ['sisventas/gastos/g','sisventas/ventas/v','sisventas/pagos/p','sisventas/config/cargos/c','sisventas',''])assert.equal(f.root.SVLaborWrites.intersects(f.ref(path)),true);
 assert.equal(f.root.SVLaborWrites.intersects(f.ref('sisventas/gastos_extra/g')),false);
});

test('set y remove vigilados sólo usan gateway y admiten valores de servidor',async()=>{
 const f=fixture();await f.root.fbSet(f.ref('sisventas/gastos/g'),{monto:20,ts:{'.sv':'timestamp'}});await f.root.fbRemove(f.ref('sisventas/ctaemp/emp/m'));
 assert.deepEqual(f.commands.map(c=>[c.kind,c.path]),[['set','sisventas/gastos/g'],['set','sisventas/ctaemp/emp/m']]);assert.equal(f.commands[1].value,null);
 assert.equal(f.direct.length,0);assert.equal(f.get('sisventas/gastos/g').monto,20);assert.equal(f.get('sisventas/ctaemp/emp/m'),null);assert.equal(f.releases,2);
});

test('push reserva una clave local y mantiene ThenableReference sin escritura SDK ni ciclo de promesa',async()=>{
 const f=fixture(),reserved=f.root.fbPush(f.ref('sisventas/gastos'));assert.ok(reserved.key);assert.equal((await reserved).key,reserved.key);assert.equal(f.commands.length,0);
 const started=deferred(),finish=deferred();f.setHandler(async command=>{started.resolve();await finish.promise;return f.commit(command);});
 const pending=f.root.fbPush(f.ref('sisventas/gastos'),{monto:30});assert.ok(pending.key);assert.equal(typeof pending.then,'function');assert.equal(typeof pending.catch,'function');await started.promise;
 assert.equal(f.holds,1);assert.equal(f.get('sisventas/gastos/'+pending.key),null);finish.resolve();const saved=await pending;
 assert.equal(saved.key,pending.key);assert.equal(saved.then,undefined);assert.equal(f.get('sisventas/gastos/'+pending.key).monto,30);assert.equal(f.direct.length,0);assert.equal(f.holds,0);
});

test('patch de raíz expande rutas relativas y conserva una sola escritura con todos sus acompañantes',async()=>{
 const f=fixture();await f.root.fbUpdate(f.ref(''),{'sisventas/gastos/g/monto':25,'sisventas/ctaemp/emp/m/monto':25,'sisventas/ventas/v/comisionesGeneradas':true,'sisventas/clientes/c/nota':'Conservar junto'});
 assert.equal(f.commands.length,1);assert.equal(f.commands[0].kind,'patch');assert.equal(f.commands[0].path,'');assert.equal(f.commands[0].value['sisventas/clientes/c/nota'],'Conservar junto');
 await f.root.fbUpdate(f.ref('sisventas/config'),{'cargos/c/valorHora':150,tipoCambio:{usd:100}});
 assert.deepEqual(f.commands[1].value,{'sisventas/config/cargos/c/valorHora':150,'sisventas/config/tipoCambio':{usd:100}});assert.equal(f.direct.length,0);
});

test('root replace y transacción de ancestro fallan antes de GET y sin fallback directo',async()=>{
 const f=fixture();for(const path of ['','sisventas','sisventas/config']){
  await assert.rejects(f.root.fbSet(f.ref(path),{}),{code:'SV_LABOR_SCOPED_REQUIRED'});await assert.rejects(f.root.fbRunTransaction(f.ref(path),()=>({})),{code:'SV_LABOR_SCOPED_REQUIRED'});
 }
 await assert.rejects(f.root.fbUpdate(f.ref(''),{sisventas:{gastos:{}}}),{code:'SV_LABOR_SCOPED_REQUIRED'});
 assert.deepEqual(f.reads,[]);assert.deepEqual(f.commands,[]);assert.deepEqual(f.direct,[]);assert.equal(f.holds,0);
});

test('compare hashea el snapshot previo canónico antes de un callback que muta y devuelve el valor confirmado',async()=>{
 const f=fixture();f.put('sisventas/gastos/g',{z:2,a:1});f.setHandler(command=>{assert.equal(command.expectedHash,crypto.createHash('sha256').update('{"a":1,"z":2}').digest('hex'));return response({ok:true,committed:true,value:{...command.value,ts:500}});});
 const result=await f.root.fbRunTransaction(f.ref('sisventas/gastos/g'),current=>{current.a++;return current;});
 assert.equal(result.committed,true);assert.deepEqual(clone(result.snapshot.val()),{z:2,a:2,ts:500});assert.equal(result.snapshot.child('a').val(),2);
 assert.equal(result.snapshot.key,'g');assert.equal(result.snapshot.size,3);const children=[];result.snapshot.forEach(child=>{children.push(child.key);});assert.deepEqual(children.sort(),['a','ts','z']);
 result.snapshot.val().a=99;assert.equal(result.snapshot.val().a,2);assert.equal(f.commands.length,1);assert.equal(f.direct.length,0);
});

test('compare permite snapshot null y callback undefined aborta sin POST',async()=>{
 const f=fixture(),aborted=await f.root.fbRunTransaction(f.ref('sisventas/gastos/missing'),current=>{assert.equal(current,null);return undefined;});
 assert.equal(aborted.committed,false);assert.equal(aborted.snapshot.val(),null);assert.equal(f.commands.length,0);
 const created=await f.root.fbRunTransaction(f.ref('sisventas/gastos/new'),current=>current||{monto:5});assert.equal(created.snapshot.val().monto,5);
 assert.equal(f.commands[0].expectedHash,crypto.createHash('sha256').update('null').digest('hex'));
});

test('sólo un conflicto CAS explícito relee y vuelve a ejecutar el callback con ID nuevo',async()=>{
 const f=fixture();let callbacks=0;f.setHandler(command=>{if(f.commands.length===1){f.put(command.path,{monto:50,ajeno:true});return response({ok:false,code:'SV_CAS_CONFLICT'},409);}return f.commit(command);});
 const result=await f.root.fbRunTransaction(f.ref('sisventas/gastos/g'),current=>{callbacks++;return {...current,monto:current.monto+1};});
 assert.equal(result.snapshot.val().monto,51);assert.equal(result.snapshot.val().ajeno,true);assert.equal(callbacks,2);assert.equal(f.reads.length,2);
 assert.notEqual(f.commands[0].id,f.commands[1].id);assert.equal(f.holds,0);
});

test('CAS se limita a tres intentos y red, permisos u otros409 no se reintentan ni caen al SDK',async()=>{
 for(const mode of ['cas','red','permiso','otro409']){
  const f=fixture();f.setHandler(()=>{if(mode==='red')throw Error('Failed to fetch');return response({ok:false,code:mode==='cas'?'SV_CAS_CONFLICT':'OTRO',mensaje:'Fallo ficticio'},mode==='permiso'?403:409);});
  await assert.rejects(f.root.fbRunTransaction(f.ref('sisventas/gastos/g'),current=>({...current,monto:20})));
  assert.equal(f.commands.length,mode==='cas'?3:1);assert.equal(f.reads.length,mode==='cas'?3:1);assert.equal(f.direct.length,0);assert.equal(f.holds,0);
 }
});

test('callbacks con error o asincrónicos no envían cambios ni modifican el snapshot original',async()=>{
 for(const callback of [()=>{throw Error('Validación ficticia');},async()=>({monto:20}),async()=>{throw Error('Asíncrono inválido');}]){
  const f=fixture();await assert.rejects(f.root.fbRunTransaction(f.ref('sisventas/gastos/g'),callback));assert.equal(f.commands.length,0);assert.equal(f.get('sisventas/gastos/g').monto,10);assert.equal(f.holds,0);
 }
});

test('sesión ajena, ausente o Ver como no leen ni escriben',async()=>{
 for(const change of [r=>{r.currentUserUid='otro';},r=>{r.fbAuth.currentUser=null;},r=>{r._impersonacionOriginal={uid:'u'};}]){
  const f=fixture();change(f.root);await assert.rejects(f.root.fbSet(f.ref('sisventas/gastos/g'),{monto:20}));await assert.rejects(f.root.fbRunTransaction(f.ref('sisventas/gastos/g'),()=>({monto:20})));
  assert.equal(f.reads.length,0);assert.equal(f.commands.length,0);assert.equal(f.direct.length,0);
 }
});

test('cambiar sesión, rol o permisos durante headers impide iniciar el POST',async()=>{
 for(const change of [r=>{r.currentUserUid='otro';},r=>{r.currentRole='vendedor';},r=>{r.PERMISOS_ROLES.admin.indiceRevision++;},r=>{r._impersonacionOriginal={uid:'u'};}]){
  const f=fixture(),started=deferred(),finish=deferred();f.setHeaders(async()=>{started.resolve();await finish.promise;});const pending=f.root.fbSet(f.ref('sisventas/gastos/g'),{monto:20});await started.promise;change(f.root);finish.resolve();
  await assert.rejects(pending);assert.equal(f.commands.length,0);assert.equal(f.holds,0);
 }
});

test('respuesta tardía de otra sesión no confirma UI ni reintenta un guardado ya enviado',async()=>{
 for(const change of [r=>{r.fbAuth.currentUser=null;},r=>{r.currentRole='vendedor';},r=>{r._svOperacionesSesionEpoch=1;}]){
  const f=fixture(),started=deferred(),finish=deferred();f.setHandler(async command=>{started.resolve();await finish.promise;return f.commit(command);});
  const pending=f.root.fbRunTransaction(f.ref('sisventas/gastos/g'),current=>({...current,monto:20}));await started.promise;change(f.root);finish.resolve();
  await assert.rejects(pending,{code:'SV_LABOR_SESSION'});assert.equal(f.commands.length,1);assert.equal(f.get('sisventas/gastos/g').monto,20);assert.equal(f.holds,0);
 }
});

test('ocultar la pantalla no cancela una escritura iniciada y mantiene el hold hasta su confirmación',async()=>{
 const f=fixture(),started=deferred(),finish=deferred();f.setHandler(async(command,options)=>{started.resolve();await finish.promise;assert.equal(options.signal.aborted,false);return f.commit(command);});
 const pending=f.root.fbSet(f.ref('sisventas/pagos/p'),{monto:100});await started.promise;f.root.document={hidden:true};assert.equal(f.holds,1);finish.resolve();await pending;assert.equal(f.holds,0);assert.equal(f.commands.length,1);
});

test('restTransaction comercial delegable conserva resultado y no necesita descargar sisventas',async()=>{
 const f=fixture(),result=await f.root.SVLaborWrites.restTransaction(f.ref('sisventas/ventas/v'),sale=>({...sale,costoTotal:40}));
 assert.equal(result.committed,true);assert.equal(result.value.costoTotal,40);assert.deepEqual(f.reads,['sisventas/ventas/v']);assert.equal(f.commands[0].kind,'compare');
 const all=await f.root.fbRunTransaction(f.ref('sisventas/ventas'),sales=>({...sales,other:{total:50}}));assert.equal(all.snapshot.val().other.total,50);assert.ok(!f.reads.includes('sisventas'));
});

test('datos inválidos, rutas superpuestas y tamaño excesivo no llegan al gateway',async()=>{
 const f=fixture();for(const value of [undefined,{monto:NaN},{monto:undefined},{'clave/inválida':1},{foto:'x'.repeat(17*1024*1024)}])await assert.rejects(f.root.fbSet(f.ref('sisventas/gastos/g'),value));
 assert.throws(()=>f.root.fbUpdate(f.ref(''),{'sisventas/gastos/g':{},'sisventas/gastos/g/monto':1}),{code:'SV_LABOR_PATH'});
 assert.equal(f.commands.length,0);assert.equal(f.direct.length,0);assert.equal(f.holds,0);
});

test('compare sin snapshot confirmado rechaza y el fallo al liberar hold no cambia un éxito',async()=>{
 const f=fixture();f.setHandler(()=>response({ok:true,committed:true}));await assert.rejects(f.root.fbRunTransaction(f.ref('sisventas/gastos/g'),g=>g),{code:'SV_LABOR_UNCONFIRMED'});
 f.root.SVForegroundSession.holdDatabase=()=>()=>{throw Error('UI retirada');};await f.root.fbSet(f.ref('sisventas/gastos/g'),{monto:20});assert.equal(f.commands.length,2);
});

test('metadatos laborales y trabajos de comisión exclusivos de servidor nunca pasan al SDK ni al gateway',async()=>{
 const f=fixture();for(const path of ['sv_labor_guard','sv_labor_config','sv_labor_indexes/gastos','sv_labor_receipts/id','sv_commission_generation/v','sv_commission_events/id']){
  assert.equal(f.root.SVLaborWrites.intersects(f.ref(path)),true);
  await assert.rejects(f.root.fbSet(f.ref(path),{}),{code:'SV_LABOR_SERVICE_ONLY'});await assert.rejects(f.root.fbRemove(f.ref(path)),{code:'SV_LABOR_SERVICE_ONLY'});
  await assert.rejects(f.root.fbRunTransaction(f.ref(path),()=>({})),{code:'SV_LABOR_SERVICE_ONLY'});
  assert.throws(()=>f.root.fbPush(f.ref(path),{}),{code:'SV_LABOR_SERVICE_ONLY'});assert.throws(()=>f.root.fbPush(f.ref(path)),{code:'SV_LABOR_SERVICE_ONLY'});
 }
 await assert.rejects(f.root.fbUpdate(f.ref(''),{'sisventas/gastos/g/monto':20,'sv_labor_config/ready':true}),{code:'SV_LABOR_SERVICE_ONLY'});
 assert.equal(f.get('sisventas/gastos/g').monto,10);assert.equal(f.commands.length,0);assert.equal(f.direct.length,0);assert.equal(f.reads.length,0);assert.equal(f.holds,0);
});

test('atomic verifica todos los snapshots antes de build mutable y envía un PATCH único',async()=>{
 const f=fixture(),a='sisventas/gastos/g',b='sisventas/ctaemp/emp/m';let buildCalls=0;
 const result=await f.root.SVLaborWrites.atomic({paths:[a,b],build(values){buildCalls++;values[a].monto=20;values[b].monto=20;return {[a]:values[a],[b]:values[b]};}});
 assert.equal(result.committed,true);assert.equal(result.value[a].monto,20);assert.equal(buildCalls,1);assert.equal(f.commands.length,1);assert.equal(f.commands[0].kind,'atomic');
 for(const [path,value]of [[a,{monto:10,estado:'pendiente'}],[b,{monto:10}]])assert.equal(f.commands[0].expectedHashes[path],crypto.createHash('sha256').update(f.root.SVLaborWrites.canonical(value)).digest('hex'));
 assert.equal(f.direct.length,0);assert.ok(!f.reads.includes('sisventas'));
});

test('atomic reejecuta lecturas y build sólo ante CAS y conserva un cambio concurrente',async()=>{
 const f=fixture(),path='sisventas/gastos/g';let builds=0;f.setHandler(command=>{if(f.commands.length===1){f.put(path,{monto:50,externo:true});return response({ok:false,code:'SV_CAS_CONFLICT'},409);}return f.commit({...command,kind:'patch'});});
 const result=await f.root.SVLaborWrites.atomic({paths:[path],build(values){builds++;return {[path]:{...values[path],monto:values[path].monto+1}};}});
 assert.equal(result.value[path].monto,51);assert.equal(result.value[path].externo,true);assert.equal(builds,2);assert.equal(f.reads.length,2);assert.notEqual(f.commands[0].id,f.commands[1].id);
});

test('atomic rechaza cambios vigilados sin precondición, ancestros, duplicados y más de128 fuentes',async()=>{
 for(const options of [
  {paths:['sisventas/ventas/v'],build:()=>({'sisventas/gastos/g':{monto:20}})},
  {paths:['sisventas'],build:()=>({})},
  {paths:['sisventas/gastos/g','sisventas/gastos/g'],build:()=>({})},
  {paths:Array.from({length:129},(_,i)=>'sisventas/gastos/g'+i),build:()=>({})},
  {paths:['sisventas/gastos/g'],build:async()=>({'sisventas/gastos/g':{monto:20}})}
 ]){const f=fixture();await assert.rejects(f.root.SVLaborWrites.atomic(options));assert.equal(f.commands.length,0);assert.equal(f.direct.length,0);}
 const f=fixture(),result=await f.root.SVLaborWrites.atomic({paths:['sisventas/gastos/g'],build:()=>undefined});assert.equal(result.committed,false);assert.equal(f.commands.length,0);
});

test('atomic pool seis frena fuentes nuevas ante error y espera las ya iniciadas',async()=>{
 const f=fixture(),paths=Array.from({length:20},(_,i)=>'sisventas/gastos/g'+i),gates=[];let settled=false;
 f.setBeforeGet(()=>new Promise((resolve,reject)=>gates.push({resolve,reject})));
 const pending=f.root.SVLaborWrites.atomic({paths,build:()=>({})}).then(value=>({value}),error=>({error})).finally(()=>{settled=true;});
 await new Promise(resolve=>setImmediate(resolve));assert.equal(f.reads.length,6);const failure=Error('Fuente ficticia falló');gates.shift().reject(failure);
 await new Promise(resolve=>setImmediate(resolve));assert.equal(settled,false);assert.equal(f.reads.length,6);for(const gate of gates)gate.resolve();
 const result=await pending;assert.equal(result.error,failure);assert.equal(f.reads.length,6);assert.equal(f.commands.length,0);assert.equal(f.holds,0);
});

test('compare espera primer plano antes del primer GET y no retiene DB mientras espera',async()=>{
 const f=fixture(),visible=deferred();f.root.SVForegroundSession.waitVisible=()=>visible.promise;
 const pending=f.root.fbRunTransaction(f.ref('sisventas/gastos/g'),value=>value);
 await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(f.reads,[]);assert.equal(f.holds,0);visible.resolve();await pending;assert.equal(f.reads.length,1);
});

test('budget mutations join account coordination only when its verified configuration is enabled',async()=>{
 const f=fixture(),ready=deferred();let enabled=false;f.root.SVClientAccountHost={start:async()=>{await ready.promise;enabled=true;},coordinated:()=>enabled};f.put('sisventas/presupuestos/b',{id:'PP-FICTICIO',total:100});
 const pending=f.root.fbUpdate(f.ref('sisventas/presupuestos/b'),{observaciones:'Cambio ficticio'});assert.equal(f.direct.length,0);assert.equal(f.commands.length,0);ready.resolve();await pending;assert.equal(f.commands.length,1);assert.equal(f.direct.length,0);
 const disabled=fixture();disabled.root.SVClientAccountHost={start:async()=>false,coordinated:()=>false};await disabled.root.fbSet(disabled.ref('sisventas/presupuestos/b'),{id:'PP-FICTICIO',total:100});assert.equal(disabled.commands.length,0);assert.equal(disabled.direct.length,1);
});

test('actual account host switches an already open disabled browser to the coordinated writer without reloading its form',async()=>{const f=fixture();f.root.document={hidden:false,getElementById:()=>null,addEventListener(){}};f.root.fbRef=f.sdk.ref;f.root.fbGet=f.sdk.get;f.root.permisoModulo=()=>true;f.root._svPaginaDesdeRuta=()=> 'clientes';f.root.SV_CLIENT_ACCOUNTS_ROLLOUT={schema:1,enabled:true};f.root.SVClientAccountHost=require('../js/modules/client-account-host.v1').install(f.root);f.put('sv_commercial_pages_config',{ready:true,schema:1,generation:'pages-fixture'});await f.root.SVClientAccountHost.start();await f.root.fbSet(f.ref('sisventas/clientes/c'),{nombre:'Antes'});assert.equal(f.direct.length,1);f.put('sv_client_accounts_config',{ready:true,schema:1,generation:'fixture',writerMode:'coordinated-v1',scopeBootstrapVersion:1});f.put('sv_commercial_pages_config',{ready:true,schema:1,generation:'pages-fixture',accountWriter:{schema:1,generation:'fixture',writerMode:'coordinated-v1',scopeBootstrapVersion:1}});await f.root.fbSet(f.ref('sisventas/clientes/c'),{nombre:'Después'});assert.equal(f.direct.length,1);assert.equal(f.commands.length,1);assert.equal(f.commands[0].path,'sisventas/clientes/c');f.put('sv_client_accounts_config',{ready:false,schema:1,generation:'fixture',writerMode:'coordinated-v1',scopeBootstrapVersion:1});await assert.rejects(f.root.fbSet(f.ref('sisventas/clientes/c'),{nombre:'No guardar'}),/temporalmente/);assert.equal(f.direct.length,1);assert.equal(f.commands.length,1);assert.equal(f.get('sisventas/clientes/c/nombre'),'Después');});

test('a cut between the mode check and a rejected SDK write preserves the form and requires one explicit retry',async()=>{const f=fixture(),input={nombre:'Edición conservada'},before={nombre:'Original'};f.put('sisventas/clientes/c',before);f.root.document={hidden:false,getElementById:()=>null,addEventListener(){}};f.root.fbRef=f.sdk.ref;f.root.fbGet=f.sdk.get;f.root.permisoModulo=()=>true;f.root._svPaginaDesdeRuta=()=> 'clientes';f.root.SV_CLIENT_ACCOUNTS_ROLLOUT={schema:1,enabled:true};f.root.SVClientAccountHost=require('../js/modules/client-account-host.v1').install(f.root);f.put('sv_commercial_pages_config',{ready:true,schema:1,generation:'pages-fixture'});let attempts=0;f.sdk.set=async()=>{attempts++;f.put('sv_client_accounts_config',{ready:true,schema:1,generation:'fixture',writerMode:'coordinated-v1',scopeBootstrapVersion:1});f.put('sv_commercial_pages_config',{ready:true,schema:1,generation:'pages-fixture',accountWriter:{schema:1,generation:'fixture',writerMode:'coordinated-v1',scopeBootstrapVersion:1}});throw Object.assign(Error('Denied'),{code:'PERMISSION_DENIED'});};await assert.rejects(f.root.fbSet(f.ref('sisventas/clientes/c'),input),{code:'SV_CLIENT_ACCOUNTS_MODE_CHANGED'});assert.equal(attempts,1);assert.equal(f.commands.length,0);assert.deepEqual(f.get('sisventas/clientes/c'),before);assert.deepEqual(input,{nombre:'Edición conservada'});assert.deepEqual(f.reads,['sv_commercial_pages_config','sv_commercial_pages_config','sv_client_accounts_config']);await f.root.fbSet(f.ref('sisventas/clientes/c'),input);assert.equal(attempts,1);assert.equal(f.commands.length,1);assert.deepEqual(f.get('sisventas/clientes/c'),input);});

test('return-to-budget uses the mandatory guarded command without reading private account configuration',async()=>{
 const f=fixture();let privateReads=0;
 f.root.SVClientAccountHost={start:async()=>{privateReads++;throw Error('Permission denied');},prepareWrite:async()=>{privateReads++;throw Error('Permission denied');}};
 f.setHandler(()=>response({ok:true,committed:true}));
 const sale='sisventas/ventas/v',budget='sisventas/presupuestos/desde_venta_v';
 const result=await f.root.SVLaborWrites.atomic({paths:[sale,budget],purpose:'sale-return-to-budget',build:records=>({[sale]:null,[budget]:{...records[sale],ventaOrigenFbKey:'v'}})});
 assert.equal(result.committed,true);assert.equal(privateReads,0);assert.deepEqual(f.reads,[sale]);assert.equal(f.direct.length,0);assert.equal(f.commands.length,1);assert.equal(f.commands[0].purpose,'sale-return-to-budget');
});

test('return-to-budget server denial never falls back to direct writes',async()=>{
 const f=fixture();f.setHandler(()=>response({ok:false,mensaje:'Operación rechazada'},403));const before=structuredClone(f.state);
 await assert.rejects(f.root.SVLaborWrites.atomic({paths:['sisventas/ventas/v','sisventas/presupuestos/desde_venta_v'],purpose:'sale-return-to-budget',build:()=>({'sisventas/ventas/v':null,'sisventas/presupuestos/desde_venta_v':{total:100}})}));
 assert.deepEqual(f.state,before);assert.equal(f.direct.length,0);assert.equal(f.commands.length,1);
});

test('OT note uses one preparation, zero client record reads and a narrow atomic body',async()=>{
 const f=fixture();let preparations=0;f.root.SVClientAccountHost={prepareWrite:async()=>{preparations++},start:async()=>{},coordinated:()=>true};f.setHandler(()=>response({ok:true,committed:true}));
 const after={texto:'Ficticia',autor:'Autor',rol:'admin',ts:1,_firebaseKey:'n'};
 const r=await f.root.SVLaborWrites.writeOTNote({otKey:'o',otId:'OT-FIC',noteKey:'n',before:null,after,id:'note-fixture-1'});
 assert.equal(r.installed,true);assert.equal(preparations,1);assert.equal(f.reads.length,0);assert.equal(f.direct.length,0);assert.equal(f.commands.length,1);
 const c=f.commands[0];assert.deepEqual(Object.keys(c.value),['sisventas/ordenes_trabajo/o/notasTecnico/n']);assert.deepEqual(Object.keys(c.expectedHashes),['sisventas/ordenes_trabajo/o/id','sisventas/ordenes_trabajo/o/notasTecnico/n']);assert.equal(c.expectedHashes['sisventas/ordenes_trabajo/o/notasTecnico/n'],await f.root.SVLaborWrites.hash(null));
 assert.ok(JSON.stringify(c).length<700);
});
test('OT note cannot overwrite, escape path or silently fallback after a failed request',async()=>{
 const f=fixture();f.root.SVClientAccountHost={start:async()=>{},coordinated:()=>true};const note={texto:'Ficticia',_firebaseKey:'n'};
 for(const change of[{otKey:'../x'},{noteKey:'n/x'},{before:note},{after:{...note,materiales:[]}}])await assert.rejects(f.root.SVLaborWrites.writeOTNote({otKey:'o',otId:1,noteKey:'n',before:null,after:note,id:'note-invalid-1',...change}));
 assert.equal(f.commands.length,0);f.setHandler(()=>response({ok:false,mensaje:'denied'},403));await assert.rejects(f.root.SVLaborWrites.writeOTNote({otKey:'o',otId:1,noteKey:'n',before:null,after:note,id:'note-denied-1'}));assert.equal(f.direct.length,0);
});
test('OT note returns uninstalled only after explicit mode check and preserves session binding',async()=>{
 const f=fixture();f.root.SVClientAccountHost={start:async()=>{},coordinated:()=>false};const args={otKey:'o',otId:1,noteKey:'n',before:null,after:{texto:'Ficticia',_firebaseKey:'n'},id:'note-mode-1'};
 assert.equal((await f.root.SVLaborWrites.writeOTNote(args)).installed,false);assert.equal(f.commands.length,0);
 f.root.SVClientAccountHost={start:async()=>{f.root.currentRole='tecnico'},coordinated:()=>true};await assert.rejects(f.root.SVLaborWrites.writeOTNote(args),{code:'SV_LABOR_SESSION'});assert.equal(f.commands.length,0);
});

test('atomic authorized reader preserves expected hashes and never falls back after denial',async()=>{const f=fixture(),p='sisventas/ventas/v';let called=0;f.setHandler(()=>response({ok:false,mensaje:'Permiso rechazado'},403));await assert.rejects(f.root.SVLaborWrites.atomic({paths:[p],readOriginal:async path=>{assert.equal(path,p);called++;return {total:100};},build:values=>({[p+'/total']:values[p].total+1})}),/Permiso rechazado/);assert.equal(called,1);assert.equal(f.commands.length,1);assert.equal(f.commands[0].expectedHashes[p],await f.root.SVLaborWrites.hash({total:100}));assert.equal(f.reads.length,0);assert.equal(f.direct.length,0);});
test('actor change during an authorized original read prevents all writes',async()=>{const f=fixture(),gate=deferred(),task=f.root.SVLaborWrites.atomic({paths:['sisventas/ventas/v'],readOriginal:()=>gate.promise,build:()=>({'sisventas/ventas/v/total':200})});await new Promise(r=>setImmediate(r));f.root.currentUserUid='another';gate.resolve({total:100});await assert.rejects(task);assert.equal(f.commands.length,0);assert.equal(f.direct.length,0);});

test('venta con historial reutiliza solo el original exacto y conserva el compare del servicio',async()=>{
 for(const reuse of [false,true]){
  const f=fixture(),path='sisventas/ventas/v';
  Object.assign(f.root,{fbGet:f.sdk.get,fbRef:f.sdk.ref});
  vm.runInNewContext(fs.readFileSync('js/core/guarded-writes.js','utf8'),{window:f.root});
  f.put(path,{responsableUid:'u',id:'V-demo',total:100});
  const saleOriginal=(await f.sdk.get(f.ref(path))).val();
  const edit={total:125,audit:[{accion:'Venta editada',saleDelta:{from:100,to:125}}]};
  const saved=await f.root.SVGuardedWrites.save(path,clone(saleOriginal),edit,true,reuse?{saleOriginal}:{});
  assert.equal(f.reads.length,reuse?1:3);
  assert.equal(f.commands.length,1);assert.equal(f.commands[0].kind,'compare');
  assert.equal(f.commands[0].expectedHash,await f.root.SVLaborWrites.hash(saleOriginal));
  assert.equal(saved.total,125);assert.equal(f.get(path).audit[0].saleDelta.from,100);
 }
});
test('la edición no pisa un cambio de otra sesión tras leer Firebase',async()=>{
 const f=fixture(),path='sisventas/ventas/v',saleOriginal={responsableUid:'u',id:'V-demo',total:100};
 Object.assign(f.root,{fbGet:f.sdk.get,fbRef:f.sdk.ref});
 vm.runInNewContext(fs.readFileSync('js/core/guarded-writes.js','utf8'),{window:f.root});
 f.put(path,{...saleOriginal,total:110});
 f.setHandler(()=>response({ok:false,code:'SV_CAS_CONFLICT'},409));
 await assert.rejects(f.root.SVGuardedWrites.save(path,saleOriginal,{total:125},true,{saleOriginal}));
 assert.equal(f.commands.length,1);assert.equal(f.get(path).total,110);assert.ok(f.reads.length>0);
});
