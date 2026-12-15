'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{createRequire}=require('node:module');
function setup(){
 const file=require.resolve('./cash-confirmation.test.cjs'),source=fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n'),end=source.indexOf("\ntest('closing cash waits");assert(end>0);
 const box={require:createRequire(file),structuredClone};vm.runInNewContext(source.slice(0,end)+'\nthis.makeCash=fixture;',box);
 const a=box.makeCash(),b=box.makeCash(),writes=[],reads=[],day='2026-11-30';let state={A:{apertura:100.1,ingresos:.2,egresos:.05},B:{apertura:0,ingresos:0,egresos:0}},beforeSet,version=0;
 const root='sisventas/caja/'+day;
 function get(path){assert(path===root||path.startsWith(root+'/'));return path.slice(root.length).split('/').filter(Boolean).reduce((row,key)=>row?.[key],state)??null;}
 function set(path,value){assert(path.startsWith(root+'/'));const parts=path.slice(root.length+1).split('/');let row=state;for(const key of parts.slice(0,-1))row=row[key]??={};row[parts.at(-1)]=structuredClone(value);}
 for(const [f,name,uid]of [[a,'A','actor_a'],[b,'B','actor_b']]){
  f.c.currentUser=name;f.c.currentUserUid=uid;f.c.fbAuth.currentUser={uid};
  f.c.fbDB.app={options:{databaseURL:'https://demo-shared-cash.invalid'}};
  f.c.fbGet=async ref=>{reads.push({uid,path:ref.path});const value=structuredClone(get(ref.path));return{val:()=>value};};
  f.c.fbSet=async(ref,value)=>{if(beforeSet)await beforeSet({uid,path:ref.path,value});set(ref.path,value);version++;writes.push({uid,kind:'set',path:ref.path,value:structuredClone(value)});};
  // The RAM SDK boundary applies each callback against the current shared value
  // atomically. Product cash math and intent policy are never replaced.
  f.c.fbRunTransaction=async(ref,update)=>{assert.equal(ref.path,root);const beforeVersion=version;let next=update(structuredClone(state));if(next===undefined)return{committed:false};const freshClosures=Object.entries(next.cierres||{}).filter(([key])=>!state.cierres?.[key]);if(beforeSet&&freshClosures.length){const [id,value]=freshClosures[0];await beforeSet({uid,path:root+'/cierres/'+id,value});}if(version!==beforeVersion){next=update(structuredClone(state));if(next===undefined)return{committed:false};}state=structuredClone(next);version++;writes.push({uid,kind:'transaction',path:ref.path});return{committed:true,snapshot:{val:()=>structuredClone(state)}};};
 }
 return{a,b,writes,reads,get:()=>structuredClone(state),setBefore:fn=>{beforeSet=fn;}};
}
test('V4-24 two genuine cash operators commit distinct movements without losing cents or other operator rows',async()=>{
 const f=setup();f.b.fields['cm-tipo'].value='Egreso';f.b.fields['cm-monto'].value=1.05;
 assert.deepEqual(await Promise.all([f.a.c.registrarMovCaja(),f.b.c.registrarMovCaja()]),[true,true]);
 const state=f.get();assert.equal(state.A.ingresos,10.35);assert.equal(state.B.egresos,1.05);assert.equal(Object.keys(state.A_movs).length,1);assert.equal(Object.keys(state.B_movs).length,1);assert.equal(f.writes.length,2);
 const balance=await f.a.c._cajaLeerSaldo(f.a.c._cajaCapturarOperacion());assert.equal(balance.amount,109.35);
});
test('V4-24 other operator movement while cash is being counted vetoes the first operator closure',async()=>{
 const f=setup();f.a.c.svPrompt=async()=>{assert.equal(await f.b.c.registrarMovCaja(),true);return'100,25';};
 assert.equal(await f.a.c.cerrarCaja(),false);assert.equal(f.writes.filter(w=>w.kind==='set').length,0);assert.equal(f.writes.filter(w=>w.kind==='transaction').length,1);assert.equal(f.get().B.ingresos,10.15);assert.match(f.a.messages.at(-1),/saldo cambió/);
});
test('V4-24 other operator wins after final cash read: stale closure must not be certified',async()=>{
 const f=setup();f.a.c.svPrompt=async()=> '100,25';let interleaved=false;
 f.setBefore(async({uid,path})=>{if(uid==='actor_a'&&path.includes('/cierres/')&&!interleaved){interleaved=true;assert.equal(await f.b.c.registrarMovCaja(),true);}});
 const result=await f.a.c.cerrarCaja();assert.equal(interleaved,true);assert.equal(f.get().B.ingresos,10.15);
 assert.equal((await f.a.c._cajaLeerSaldo(f.a.c._cajaCapturarOperacion())).amount,110.40);
 assert.equal(result,false,'El movimiento de otro operador se confirmó antes del write del cierre: debe invalidar el saldo contado anterior');
 assert.equal(f.writes.filter(w=>w.kind==='set').length,0);assert.equal(Object.keys(f.get().cierres||{}).length,0);
});
