'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{createRequire}=require('node:module'),{create}=require('./helpers/cash-storage.cjs');
function factory(){const file=require.resolve('./cash-confirmation.test.cjs'),code=fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n'),end=code.indexOf("\ntest('closing cash waits");assert(end>0);const box={require:createRequire(file),structuredClone};vm.runInNewContext(code.slice(0,end)+'\nthis.cashFixture=fixture;',box);return box.cashFixture;}
async function pending({kind='movimiento',precommit=false}={}){
 const make=factory(),storage=create();let fail=true;
 const first=make(precommit?{transactionHook:()=>{if(fail){fail=false;throw Error('Antes del commit');}}}:kind==='cierre'?{afterSet:()=>{if(fail){fail=false;throw Error('ACK perdido');}}}:{afterTransaction:()=>{if(fail){fail=false;throw Error('ACK perdido');}}});
 first.c.sessionStorage=storage;assert.equal(await first.c[kind==='cierre'?'cerrarCaja':'registrarMovCaja'](),false);
 const saved=structuredClone(first.state),key=storage.key(0),record=JSON.parse(storage.getItem(key));
 function reload(options={}){const next=make(options);Object.assign(next.state,structuredClone(saved));next.c.sessionStorage=storage;return next;}
 return{first,storage,key,record,saved,reload};
}
test('cash memento stores only technical reference and SHA; confirmed reload works with empty input and no resend',async()=>{
 const f=await pending();assert.deepEqual(Object.keys(f.record).sort(),['schema','kind','uid','base','userKey','scope','day','id','path','hash'].sort());assert.match(f.record.hash,/^[a-f0-9]{64}$/);
 for(const key of ['monto','concepto','value','balance','signature'])assert(!Object.hasOwn(f.record,key));
 const next=f.reload();next.fields['cm-monto'].value='';next.fields['cm-concepto'].value='';
 assert.equal(await next.c.registrarMovCaja(),true);assert.equal(next.writes.length,0);assert.deepEqual(structuredClone(next.state),f.saved);assert.deepEqual(Array.from(next.reads),[f.record.path]);assert.equal(f.storage.length,0);
});
test('cash closure ACK reload confirms its original point without new count prompt or closure',async()=>{
 const f=await pending({kind:'cierre'}),next=f.reload();assert.equal(await next.c.cerrarCaja(),true);assert.equal(next.prompts.length,0);assert.equal(next.writes.length,0);assert.deepEqual(Array.from(next.reads),[f.record.path]);assert.deepEqual(structuredClone(next.state),f.saved);assert.equal(f.storage.length,0);
});
test('cash absent or denied point after reload retains intention and never resends',async()=>{
 const absent=await pending({precommit:true}),retry=absent.reload();assert.equal(absent.first.writes.length,0);assert.equal(await retry.c.registrarMovCaja(),false);assert.equal(retry.writes.length,0);assert.equal(absent.storage.length,1);assert.match(retry.messages.at(-1),/No se reenviará/);
 const denied=await pending(),next=denied.reload({readHook:()=>{throw Error('denied ficticio');}});assert.equal(await next.c.registrarMovCaja(),false);assert.equal(next.writes.length,0);assert.equal(denied.storage.length,1);
});
test('cash changed record or corrupt memento cannot be confirmed, cleared or resent',async()=>{
 for(const corrupt of [false,true]){const f=await pending(),next=f.reload();if(corrupt)f.storage.setItem(f.key,'{corrupt');else next.state.Ficticio_movs[f.record.id].monto=999;
  assert.equal(await next.c.registrarMovCaja(),false);assert.equal(next.writes.length,0);assert.equal(f.storage.length,1);assert.match(next.messages.at(-1),/referencia.*Caja/i);
 }
});
test('cash restored references remain isolated by UID and database; live permission revision vetoes late recovery',async()=>{
 const f=await pending();
 for(const change of ['uid','database']){const next=f.reload();if(change==='uid'){next.c.currentUserUid='other';next.c.fbAuth.currentUser={uid:'other'};}else next.c.fbDB.app.options.databaseURL='https://demo-other-cash.invalid';
  assert.equal(next.c._cajaIntentoPendiente('movimiento',next.c._cajaCapturarOperacion()),null);assert.equal(next.reads.length,0);assert.equal(next.writes.length,0);assert.equal(f.storage.length,1);
 }
 const changed=f.reload({readHook:(_path,c)=>{c.PERMISOS_ROLES.admin.indiceRevision++;}});assert.equal(await changed.c.registrarMovCaja(),false);assert.equal(changed.writes.length,0);assert.equal(f.storage.length,1);
 const origin=f.reload();assert.equal(await origin.c.registrarMovCaja(),true);assert.equal(origin.writes.length,0);assert.equal(f.storage.length,0);
});
test('cash missing storage, quota failure and corrupt storage fail before a new business write',async()=>{
 for(const mode of ['missing','quota','corrupt']){const f=factory()();if(mode==='missing')delete f.c.sessionStorage;else if(mode==='quota')f.c.sessionStorage.setItem=()=>{throw Error('Quota ficticia');};else{const context=f.c._cajaCapturarOperacion(),key=f.c._cajaClaveIntento('movimiento',context.uid,f.c._cajaBase(context.db));f.c.sessionStorage.setItem(key,'not-json');}
  assert.equal(await f.c.registrarMovCaja(),false);assert.equal(f.writes.length,0);assert.equal(Object.keys(f.state.Ficticio_movs||{}).length,0);
 }
});
test('cash cleanup failure does not reverse a confirmed receipt or resend it after reload',async()=>{
 const f=await pending(),remove=f.storage.removeItem;f.storage.removeItem=()=>{throw Error('Cleanup ficticio');};
 const next=f.reload();assert.equal(await next.c.registrarMovCaja(),true);assert.equal(next.writes.length,0);assert.equal(f.storage.length,1);assert.deepEqual(structuredClone(next.state),f.saved);
 f.storage.removeItem=remove;const again=f.reload();assert.equal(await again.c.registrarMovCaja(),true);assert.equal(again.writes.length,0);assert.equal(f.storage.length,0);
});
