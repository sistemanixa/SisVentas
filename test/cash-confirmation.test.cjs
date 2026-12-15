'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),{webcrypto}=require('node:crypto'),{readActiveApp}=require('./helpers/active-app');
const source=readActiveApp().source;
const deferred=()=>{let resolve;const promise=new Promise(done=>{resolve=done;});return{promise,resolve};};
function fn(name){const start=source.search(new RegExp('^(?:async )?function '+name+'\\(','m')),end=source.indexOf('\n}',start);assert.ok(start>=0&&end>start,name);return source.slice(start,end+2);}
function fixture({role='admin',real='100,25',setHook,promptHook,transactionHook,afterTransaction,afterSet,readHook}={}){
 const state={Ficticio:{apertura:100.10,ingresos:.20,egresos:.05}},fields={'caja-saldo':{textContent:'$100'},'cm-tipo':{value:'Ingreso'},'cm-monto':{value:10.15},'cm-concepto':{value:'Concepto ficticio'},'cm-medio':{value:'Efectivo'}},writes=[],transactions=[],reads=[],messages=[],prompts=[];let sequence=0,valid=true;
 const child=path=>path.split('/').slice(3).reduce((row,key)=>row?.[key],state)??null;
 const set=(path,value)=>{const keys=path.split('/').slice(3),last=keys.pop();let row=state;for(const key of keys)row=row[key]??={};row[last]=structuredClone(value);};
 const c={window:null,Date,Promise,crypto:webcrypto,currentUser:'Ficticio',currentUserUid:'u',currentRole:role,isAuthenticated:true,fbDB:{},fbAuth:{currentUser:{uid:'u'}},PERMISOS_ROLES:{[role]:{indiceRevision:1}},location:{hash:'#/caja'},navigator:{onLine:true},document:{querySelector:selector=>selector==='.page.active'?{id:'page-caja'}:null,getElementById:id=>fields[id]||null},FB_PATHS:{caja:'sisventas/caja'},svPuedeLeerDominio:()=>true,permisoModulo:()=>true,tienePermiso:()=>true,ventasPuedeVerTodas:()=>role==='admin',svCapturarContextoOperacion:()=>()=>valid,svFechaLocalISO:()=> '2026-11-30',normalizarNumeroExcel:v=>v.replace('$',''),getMontoRaw:field=>Number(field.value),_claveOperacionConcurrente:(prefix,values)=>prefix+'_'+values.join('_'),notify:message=>messages.push(message),_hide(){},_setMontoInput(field,value){field.value=value;},fbCargarCaja(){},svPrompt:async message=>{prompts.push(message);await promptHook?.(c);return real;},fbRef:(_,path)=>({path}),fbGet:async ref=>{reads.push(ref.path);await readHook?.(ref.path,c);return{val:()=>structuredClone(child(ref.path))};},fbSet:async(ref,value)=>{writes.push({path:ref.path,value:structuredClone(value)});await setHook?.(c);set(ref.path,value);await afterSet?.(c);},fbPush:(ref,value)=>{const key='push-'+(++sequence);if(value===undefined)return{key};writes.push({path:ref.path+'/'+key,value:structuredClone(value)});return Promise.resolve(setHook?.(c)).then(()=>{set(ref.path+'/'+key,value);return{key};});},fbRunTransaction:async(ref,transform)=>{
 assert.equal(ref.path,'sisventas/caja/2026-11-30','SDK transaction stays in the affected day, never database root');
 transactions.push({path:ref.path});await transactionHook?.(c);
 const old=child(ref.path),next=transform(structuredClone(old));if(next===undefined)return{committed:false};
 const newClosures=Object.entries(next.cierres||{}).filter(([key])=>!old?.cierres?.[key]);
 if(newClosures.length)await setHook?.(c);
 for(const key of Object.keys(state))delete state[key];Object.assign(state,structuredClone(next));
 // Capture the actual derived business leaf, plus its physical transaction path.
 // Existing assertions inspect closure content; transactions tracks SDK scope.
 if(newClosures.length){assert.equal(newClosures.length,1);const [id,value]=newClosures[0];writes.push({path:ref.path+'/cierres/'+id,value:structuredClone(value),transactionPath:ref.path});}
 else writes.push({path:ref.path,value:structuredClone(next),transactionPath:ref.path});
 if(newClosures.length)await afterSet?.(c);await afterTransaction?.(c);
 return{committed:true,snapshot:{val:()=>structuredClone(next)}};}};
 c.window=c;c.URL=require('node:url').URL;c.TextEncoder=require('node:util').TextEncoder;c.fbDB.app={options:{databaseURL:'https://demo-cash-fixture.invalid'}};c.sessionStorage=require('./helpers/cash-storage.cjs').create();vm.createContext(c);c.SVCommercialMoney=require('../js/core/commercial-money.v1');
 const helpers=[...source.matchAll(/^(?:async )?function (_caja\w+)\(/gm)].map(match=>match[1]);for(const name of ['svCapturarContextoOperacion',...helpers,'_registrarMovimientoCajaAtomico','cerrarCaja','registrarMovCaja'])vm.runInContext(fn(name),c);
 return{c,state,fields,writes,transactions,reads,messages,prompts,retire:()=>{valid=false;c.currentUserUid='other';c.fbAuth.currentUser={uid:'other'};},refill:()=>{fields['cm-monto'].value=10.15;fields['cm-concepto'].value='Concepto ficticio';}};
}
test('closing cash waits for the acknowledged write before reporting success',async()=>{const hold=deferred(),f=fixture({setHook:()=>hold.promise}),task=f.c.cerrarCaja();await new Promise(setImmediate);assert.equal(f.messages.some(m=>/Caja cerrada|Caja registrada|Arqueo registrado|sin diferencias/.test(m)),false);hold.resolve();await task;assert.equal(f.writes.length,1);});
test('closing cash uses the fresh authorized balance with cents, never the rounded DOM label',async()=>{const f=fixture();await f.c.cerrarCaja();assert.equal(f.writes.length,1);assert.equal(f.writes[0].value.saldoCalculado,100.25);assert.equal(f.writes[0].value.saldoReal,100.25);assert.equal(f.writes[0].value.diferencia,0);assert.ok(f.reads.includes('sisventas/caja/2026-11-30'));assert.match(f.prompts[0],/100,25/);});
test('two deliberate identical movements get separate IDs instead of silently losing one',async()=>{const f=fixture();await f.c.registrarMovCaja();f.refill();await f.c.registrarMovCaja();const rows=Object.values(f.state.Ficticio_movs||{});assert.equal(rows.length,2);assert.equal(f.state.Ficticio.ingresos,20.50);assert.notEqual(rows[0].fbKey,rows[1].fbKey);});
test('concurrent movement clicks join the same attempt and commit once',async()=>{const hold=deferred(),f=fixture({transactionHook:()=>hold.promise}),first=f.c.registrarMovCaja(),second=f.c.registrarMovCaja();assert.equal(first,second);hold.resolve();await first;assert.equal(Object.keys(f.state.Ficticio_movs).length,1);});
test('a route change while counting cash cannot write or claim a closure',async()=>{const f=fixture({promptHook:c=>{c.location.hash='#/dashboard';}});await f.c.cerrarCaja();assert.equal(f.writes.length,0);assert.equal(f.messages.some(m=>/Caja cerrada|Arqueo registrado/.test(m)),false);});
test('invalid counted money is not silently stored as zero',async()=>{const f=fixture({real:'no es un importe'});await f.c.cerrarCaja();assert.equal(f.writes.length,0);});
test('double closure clicks share the pending prompt and the acknowledged write',async()=>{const hold=deferred(),f=fixture({promptHook:()=>hold.promise}),first=f.c.cerrarCaja(),second=f.c.cerrarCaja();assert.equal(first,second);hold.resolve();await first;assert.equal(f.prompts.length,1);assert.equal(f.writes.length,1);});
for(const role of ['administrativo','vendedor','tecnico_vendedor'])test('personal cash preserves the permitted user scope for '+role,async()=>{const f=fixture({role});f.state.other={apertura:999,ingresos:50,egresos:0};await f.c.cerrarCaja();assert.deepEqual(f.reads,['sisventas/caja/2026-11-30/Ficticio','sisventas/caja/2026-11-30/Ficticio']);assert.equal(f.writes[0].value.saldoCalculado,100.25);assert.match(f.writes[0].path,/^sisventas\/caja\/2026-11-30\/cierres\//);});
test('changed authorized balance while counting vetoes the write instead of certifying the old amount',async()=>{let f;f=fixture({promptHook:()=>{f.state.Ficticio.ingresos=1.20;}});await f.c.cerrarCaja();assert.equal(f.writes.length,0);assert.match(f.messages.at(-1),/saldo cambió/);});
test('a denied source read is not replaced with DOM data or an invented zero',async()=>{const f=fixture({readHook:()=>{throw Object.assign(Error('denied'),{code:'permission-denied'});}});await f.c.cerrarCaja();assert.equal(f.writes.length,0);assert.equal(f.prompts.length,0);});
test('closure ACK loss recovers by its exact point reference without a second closure or prompt',async()=>{let lost=true;const f=fixture({afterSet:()=>{if(lost){lost=false;throw Error('ACK perdido ficticio');}}});assert.equal(await f.c.cerrarCaja(),false);assert.equal(f.writes.length,1);const path=f.writes[0].path;assert.equal(await f.c.cerrarCaja(),true);assert.equal(f.writes.length,1);assert.equal(f.prompts.length,1);assert.equal(f.reads.at(-1),path);assert.equal(f.c._cajaIntentos.cierre,undefined);});
test('movement ACK loss confirms the committed point without increasing money again',async()=>{let lost=true;const f=fixture({afterTransaction:()=>{if(lost){lost=false;throw Error('ACK perdido ficticio');}}});assert.equal(await f.c.registrarMovCaja(),false);const id=f.c._cajaIntentos.movimiento.id;assert.equal(f.state.Ficticio.ingresos,10.35);assert.equal(await f.c.registrarMovCaja(),true);assert.equal(f.writes.length,1);assert.equal(f.state.Ficticio.ingresos,10.35);assert.equal(f.reads.at(-1),'sisventas/caja/2026-11-30/Ficticio_movs/'+id);});
test('an explicit retry after a precommit error queries first and reuses the same movement ID',async()=>{let failed=true;const f=fixture({transactionHook:()=>{if(failed){failed=false;throw Error('Red ficticia antes de confirmar');}}});assert.equal(await f.c.registrarMovCaja(),false);const id=f.c._cajaIntentos.movimiento.id;assert.equal(f.writes.length,0);assert.equal(await f.c.registrarMovCaja(),true);assert.equal(f.writes.length,1);assert.equal(Object.keys(f.state.Ficticio_movs)[0],id);assert.equal(f.reads[0],'sisventas/caja/2026-11-30/Ficticio_movs/'+id);});
test('session and permission revision changes retire the result of an already acknowledged movement',async()=>{for(const mutate of [c=>{c.fbAuth.currentUser={uid:'u'};},c=>{c.PERMISOS_ROLES.admin.indiceRevision++;},c=>{c.location.hash='#/dashboard';}]){const f=fixture({afterTransaction:mutate});await f.c.registrarMovCaja();assert.equal(f.writes.length,1);assert.equal(f.messages.some(m=>/registrado/.test(m)),false);assert.equal(f.fields['cm-monto'].value,10.15);assert.equal(f.fields['cm-concepto'].value,'Concepto ficticio');}});
test('an unconfirmed earlier attempt cannot be retried with altered money or concept',async()=>{const f=fixture({transactionHook:()=>{throw Error('Red ficticia');}});await f.c.registrarMovCaja();const id=f.c._cajaIntentos.movimiento.id;f.fields['cm-monto'].value=20;await f.c.registrarMovCaja();assert.equal(f.c._cajaIntentos.movimiento.id,id);assert.equal(f.writes.length,0);assert.match(f.messages.at(-1),/datos originales/);});
test('another identity cannot confirm or resend an unresolved cash attempt',async()=>{const f=fixture({transactionHook:()=>{throw Error('Red ficticia');}});await f.c.registrarMovCaja();f.c.currentUserUid='other';f.c.fbAuth.currentUser={uid:'other'};await f.c.registrarMovCaja();assert.equal(f.writes.length,0);assert.match(f.messages.at(-1),/cuenta de origen/);});
test('cash operations and a completed retry initiate no polling in idle turns',async()=>{const f=fixture();await f.c.registrarMovCaja();const reads=f.reads.length,writes=f.writes.length;await new Promise(setImmediate);await new Promise(setImmediate);assert.equal(f.reads.length,reads);assert.equal(f.writes.length,writes);});

test('the immutable active source declares each changed entry point exactly once',()=>{for(const name of ['cerrarCaja','registrarMovCaja','asegurarOTVentaConPago','_svMensajeConfirmacionOT'])assert.equal([...source.matchAll(new RegExp('^(?:async )?function '+name+'\\(','gm'))].length,1,name);});

test('the existing Retiro option remains an expense with its original type',async()=>{const f=fixture();f.fields['cm-tipo'].value='Retiro';await f.c.registrarMovCaja();assert.equal(f.writes.length,1);assert.equal(f.state.Ficticio.egresos,10.20);assert.equal(Object.values(f.state.Ficticio_movs)[0].tipo,'Retiro');});

test('V4-24 dos movimientos del mismo día conservan centavos al recalcular la transacción y reabrir Caja',async()=>{
 const f=fixture(),day='sisventas/caja/2026-11-30';
 let attempts=0;
 f.c.fbRunTransaction=async(ref,update)=>{
  assert.equal(ref.path,day);
  const first=update(structuredClone(f.state));
  const key=Object.keys(first.Ficticio_movs)[0];
  assert.equal(first.Ficticio.ingresos,10.35);
  const changed=structuredClone(f.state);
  changed.Ficticio.egresos=1.06;
  changed.Ficticio_movs={other:{tipo:'Egreso',monto:1.01}};
  const accepted=update(changed);
  assert.deepEqual(Object.keys(accepted.Ficticio_movs).sort(),[key,'other'].sort());
  assert.equal(accepted.Ficticio_movs.other.monto,1.01);
  assert.equal(accepted.Ficticio_movs[key].monto,10.15);
  assert.equal(accepted.Ficticio.egresos,1.06);
  Object.assign(f.state,structuredClone(accepted));attempts++;
  return {committed:true};
 };
 assert.equal(await f.c.registrarMovCaja(),true);assert.equal(attempts,1);
 const reopened=fixture();Object.assign(reopened.state,structuredClone(f.state));
 const result=await reopened.c._cajaLeerSaldo(reopened.c._cajaCapturarOperacion());
 assert.deepEqual(reopened.reads,[day]);assert.equal(result.amount,109.39);
 assert.equal(Object.keys(reopened.state.Ficticio_movs).length,2);
});
