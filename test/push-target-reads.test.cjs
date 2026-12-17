'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const source=require('node:fs').readFileSync(require.resolve('../cloud-functions/emitir-factura/index.js'),'utf8');
const names=['normalizeRole','normalizeIdentity','assignedTechnician','uidsForTarget','devicesForUids'];
const code=names.map(name=>{
 const start=source.search(new RegExp('^(async )?function '+name+'[(]','m'));
 assert(start>=0);
 return source.slice(start,source.indexOf('\n}',start)+2);
}).join('\n');
const base='sisventas/push/dispositivos';
function fixture(size=4,delay=0){
 const devices=Object.fromEntries(Array.from({length:size},(_,i)=>['u'+i,{d:{active:true,email:'u'+i+'@example.invalid',token:'fake'+i}}]));
 devices.u0.old={active:false,token:'disabled'};
 const users={a:{uid:'u0',empleadoId:'e',mail:'u0@example.invalid',rol:'administrativo'}};
 const calls=[],stats={bytes:0};
 const db={ref:path=>({async once(type){
  assert.equal(type,'value');calls.push(path);
  if(stats.fail===path)throw Error('offline');
  if(delay)await new Promise(r=>setTimeout(r,delay));
  const data=path===base?devices:path==='directory'?users:devices[path.slice(base.length+1)]??null;
  stats.bytes+=Buffer.byteLength(JSON.stringify(data));
  return {val:()=>structuredClone(data)};
 }})};
 const api=vm.runInNewContext(code+'\n;({assignedTechnician,uidsForTarget,devicesForUids})',{db,require:k=>{assert.equal(k,'./security-storage.cjs');return {usersPath:()=>'directory'}}});
 const run=async target=>JSON.parse(JSON.stringify(await api.devicesForUids(await api.uidsForTarget(target))));
 return {calls,devices,users,api,stats,run};
}
if(require.main===module&&process.argv.includes('--measure')){
 (async()=>{for(const target of [{type:'technician',uid:'u0'},{type:'technician',employeeKey:'e'},{type:'roles',roles:['administrativo']}]){
  const f=fixture(1000,10),start=performance.now(),out=await f.run(target);
  assert.deepEqual(out,[{uid:'u0',key:'d',token:'fake0'}]);
  console.log(target.type,target.uid||'-',f.calls.length,f.stats.bytes,Math.round(performance.now()-start));
 }})();
}else{
 test('Agenda: técnico del registro con UID sólo consulta sus dispositivos activos',async()=>{
  const f=fixture(),target={type:'technician',...f.api.assignedTechnician({tecnicoUid:'u0'})};
  assert.deepEqual(await f.run(target),[{uid:'u0',key:'d',token:'fake0'}]);
  assert.deepEqual(f.calls,[base+'/u0']);
  f.devices.u0.d.active=false;
  assert.deepEqual(await f.run(target),[]);
 });
 test('identidad indirecta se resuelve de nuevo por intento',async()=>{
  const f=fixture(),target={type:'technician',employeeKey:'e'};
  assert.equal((await f.run(target))[0].uid,'u0');
  f.users.a.uid='u1';assert.equal((await f.run(target))[0].uid,'u1');
  delete f.users.a;assert.deepEqual(await f.run(target),[]);
  assert.deepEqual(f.calls,['directory',base+'/u0','directory',base+'/u1','directory']);
 });
 test('roles vuelven a verificar el directorio y los dispositivos',async()=>{
  const f=fixture(),target={type:'roles',roles:['administrativo']};
  assert.deepEqual(await f.run(target),[{uid:'u0',key:'d',token:'fake0'}]);
  f.users.a.rol='otro';assert.deepEqual(await f.run(target),[]);
  assert.deepEqual(f.calls,[base,'directory',base+'/u0',base,'directory']);
 });
 test('fallo de lectura puntual no dispara barrido ni reutiliza resultados',async()=>{
  const f=fixture(),target={type:'technician',uid:'u0'};
  f.stats.fail=base+'/u0';await assert.rejects(f.run(target),/offline/);
  f.stats.fail=null;assert.equal((await f.run(target)).length,1);
  assert.deepEqual(f.calls,[base+'/u0',base+'/u0']);
 });
 test('destino desconocido y UID repetido',async()=>{
  const f=fixture();assert.deepEqual(await f.run({}),[]);
  assert.equal((await f.api.devicesForUids(['u0','u0'])).length,1);
  assert.deepEqual(f.calls,[base+'/u0']);
 });
}
