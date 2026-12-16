'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{createRequire}=require('node:module');
const file=require.resolve('./cash-confirmation.test.cjs'),src=fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n');
const box={require:createRequire(file),structuredClone};
const end=src.indexOf("\ntest('closing cash waits");a.ok(end>0);
vm.runInNewContext(src.slice(0,end)+'\nthis.make=fixture;',box);
function setup(mode,role='admin'){
 const f=box.make({role}),c=f.c,log=[],run=c.fbRunTransaction;
 let ref,active=false,warm=false;
 c.setTimeout=setTimeout;c.clearTimeout=clearTimeout;
 c.fbOnValue=(r,next,fail)=>{
  a.equal(r.path,'sisventas/caja/2026-11-30');ref=r;log.push('listen');active=true;
  const emit=()=>{
   if(mode==='denied')return fail(Error('denied'));
   if(mode==='retire')f.retire();
   warm=true;log.push('snapshot');next({val:()=>mode==='absent'?null:structuredClone(f.state)});
  };
  if(mode==='sync')emit();else setImmediate(emit);
  return ()=>{a.ok(active);active=false;log.push('stop');};
 };
 c.fbRunTransaction=async(r,update,options)=>{
  log.push('transaction');
  if(!warm||!active){a.equal(update(null),undefined);return {committed:false};}
  a.equal(r,ref);a.equal(options.applyLocally,false);
  if(mode==='error')throw Error('lost');
  if(mode==='removed'){a.equal(update(null),undefined);return {committed:false};}
  if(mode==='changed'){
   a.ok(update(structuredClone(f.state)));
   f.state.Ficticio.ingresos+=1;
  }
  const result=await run(r,update);
  a.ok(active);log.push('ack');return result;
 };
 return {f,c,log,run};
}
for(const [mode,role] of [['async','admin'],['sync','vendedor']])test('cold '+mode+' '+role+' keeps day until ACK',async()=>{
 const {f,c,log}=setup(mode,role);
 a.equal(await c.cerrarCaja(),true);a.deepEqual(log,['listen','snapshot','transaction','ack','stop']);
 a.equal(f.writes.length,1);a.equal(f.writes[0].value.saldoCalculado,100.25);
});
for(const mode of ['changed','denied','absent','removed','retire','error'])test('cold '+mode+' never writes',async()=>{
 const {f,c,log}=setup(mode);
 a.equal(await c.cerrarCaja(),false);
 a.equal(log.at(-1),'stop');a.equal(log.filter(x=>x==='stop').length,1);
 a.equal(log.includes('transaction'),['changed','removed','error'].includes(mode));
 a.equal(f.writes.length,0);
 if(mode==='changed'){a.match(f.messages.at(-1),/saldo cambió/);a.equal(f.state.Ficticio.ingresos,1.2);}
});
test('no initial emission releases the listener without dispatch',async()=>{
 const {f,c}=setup('timeout');let stopped=0,cleared=0;
 c.setTimeout=fn=>{setImmediate(fn);return 5;};
 c.clearTimeout=id=>{a.equal(id,5);cleared++;};
 c.fbOnValue=()=>()=>{stopped++;};
 a.equal(await c.cerrarCaja(),false);a.equal(stopped,1);a.equal(cleared,1);
 a.equal(f.transactions.length,0);a.equal(f.writes.length,0);
});
test('a missing day is not initialized even when the balance was zero',async()=>{
 const f=box.make({real:'0'});f.state.Ficticio={apertura:0,ingresos:0,egresos:0};
 let callbacks=0;
 f.c.fbRunTransaction=async(ref,fn)=>{callbacks++;a.equal(fn(null),undefined);return{committed:false};};
 a.equal(await f.c.cerrarCaja(),false);a.equal(callbacks,1);a.equal(f.writes.length,0);
});
for(const mode of ['denied','absent','timeout'])test('preflight '+mode+' leaves no journal and permits recount',async()=>{
 const {c,f,run}=setup(mode);
 if(mode==='timeout'){
  c.setTimeout=fn=>{setImmediate(fn);return 1;};c.clearTimeout=()=>{};c.fbOnValue=()=>()=>{};
 }
 a.equal(await c.cerrarCaja(),false);a.equal(f.transactions.length,0);
 a.equal(c.sessionStorage.length,0);a.equal(c._cajaIntentos?.cierre,undefined);
 delete c.fbOnValue;
 c.fbRunTransaction=run;
 a.equal(await c.cerrarCaja(),true);a.equal(f.writes.length,1);a.equal(f.prompts.length,2);
});
function empty(){
 const f=box.make({real:'0'}),c=f.c;
 let n=0;
 c.fbGet=async ref=>{a.equal(ref.path,'sisventas/caja/2026-11-30');n++;return{val:()=>null};};
 c.fbOnValue=(ref,next)=>{a.equal(n,2);next({exists:()=>false});return ()=>{};};
 return f;
}
test('two absent full day reads and empty SDK day allow a zero closure',async()=>{
 const f=empty();let saved;
 f.c.fbRunTransaction=async(ref,fn)=>{
  a.equal(f.c.sessionStorage.length,1);saved=fn(null);return {committed:saved!==undefined};
 };
 a.equal(await f.c.cerrarCaja(),true);a.deepEqual(Object.keys(saved),['cierres']);
 const rows=Object.values(saved.cierres);a.equal(rows.length,1);a.equal(rows[0].saldoCalculado,0);
 a.equal(f.c.sessionStorage.length,0);
});
test('creation race rechecks actual SDK balance and cancels the empty proposal',async()=>{
 const f=empty();const changed={Otros:{ingresos:1.25}};
 f.c.fbRunTransaction=async(ref,fn)=>{
  a.ok(fn(null)?.cierres);a.equal(fn(changed),undefined);return {committed:false};
 };
 a.equal(await f.c.cerrarCaja(),false);a.equal(f.c.sessionStorage.length,0);
 a.deepEqual(changed,{Otros:{ingresos:1.25}});a.match(f.messages.at(-1),/saldo cambió/);
});
test('missing after movements is not an empty first day',async()=>{
 const f=empty();let reads=0;
 f.c.fbGet=async()=>({val:()=>++reads===1?{Ficticio:{ingresos:1,egresos:1}}:null});
 a.equal(await f.c.cerrarCaja(),false);a.equal(f.transactions.length,0);a.equal(f.c.sessionStorage.length,0);
});
test('prior uncertain journal survives a failed listen on retry',async()=>{
 const {c,f}=setup('error');
 a.equal(await c.cerrarCaja(),false);a.equal(c.sessionStorage.length,1);
 const prior=c._cajaIntentos.cierre;
 c.fbOnValue=(r,ok,fail)=>{fail(Error('unavailable'));return ()=>{};};
 a.equal(await c.cerrarCaja(),false);a.equal(c.sessionStorage.length,1);
 a.equal(c._cajaIntentos.cierre,prior);a.equal(f.prompts.length,1);
});
test('personal absent day requires full-day listener and never reads another balance',async()=>{
 const f=box.make({role:'vendedor',real:'0'});let calls=0;
 f.c.fbGet=async ref=>{a.equal(ref.path,'sisventas/caja/2026-11-30/Ficticio');calls++;return{val:()=>null};};
 f.c.fbOnValue=(ref,next)=>{a.equal(ref.path,'sisventas/caja/2026-11-30');next({exists:()=>false});return ()=>{};};
 let saved;
 f.c.fbRunTransaction=async(ref,fn)=>{saved=fn(null);return{committed:saved!==undefined};};
 a.equal(await f.c.cerrarCaja(),true);a.equal(calls,2);
 a.deepEqual(Object.keys(saved),['cierres']);a.equal(Object.values(saved.cierres)[0].usuarioKey,'Ficticio');
});
test('day present even once cannot be recreated after concurrent removal',async()=>{
 const f=empty();let tries=0;
 f.c.fbOnValue=(ref,next)=>{next({exists:()=>true});return ()=>{};};
 f.c.fbRunTransaction=async(ref,fn)=>{tries++;a.equal(fn(null),undefined);return{committed:false};};
 a.equal(await f.c.cerrarCaja(),false);a.equal(tries,1);a.equal(f.c.sessionStorage.length,0);
});
