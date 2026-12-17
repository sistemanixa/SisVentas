const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync(require.resolve('../js/modules/commercial-drafts.js'),'utf8');
function storage(){return Object.create({getItem(k){return this[k]??null},setItem(k,v){this[k]=v},removeItem(k){delete this[k]}})}
function boot(localStorage=storage(),online=true,initial=10000,dbName='a'){
 const listeners={},timers=new Map(),calls=[],watches=[],warnings=[];
 let clock=initial,count=0;
 const field={id:'cli-inp',value:'',type:'text',dataset:{},closest:()=>null};
 const scope={querySelectorAll:()=>[field],getClientRects:()=>[{}],closest:()=>({classList:{contains:()=>true}})};
 function addEventListener(k,f){(listeners[k]??=[]).push(f)}
 function emit(k){for(const f of listeners[k]||[])f({})}
 const c={currentUserUid:'A',currentRole:'admin',localStorage,navigator:{onLine:online},Date:{now:()=>clock},addEventListener,
 document:{getElementById:id=>id==='page-venta'?scope:null,querySelectorAll:()=>[],addEventListener},
 fbDB:{},fbRef:(_,p)=>p,fbOnValue:(path,f)=>{watches.push({path,f});return ()=>{}},
 fbUpdate:a.fail,
 fbRunTransaction:(path,transform,options)=>new Promise((resolve,reject)=>{
   a.equal(options.applyLocally,false);
   calls.push({path,transform,reject,finish(actual,committed=false){resolve({committed,snapshot:{val:()=>actual}})}});
 }),
 setInterval(){},setTimeout:f=>{timers.set(++count,f);return count},clearTimeout:k=>timers.delete(k),notify:m=>warnings.push(m),
 _ventaConIva:false,_ventaImpConDetalle:false,_ventaMonedaActual:'ARS'};
 function changeBase(name){c.fbApp={options:{databaseURL:'https://'+name+'.example.test'}};c.fbDB={app:c.fbApp};}
 changeBase(dbName);
 c.window=c;vm.runInNewContext(src.replace('window.svDrafts =','window.restoreTest=restore; window.svDrafts ='),c);emit('sisventas:session-ready');
 return {changeBase,c,calls,emit,warnings,localStorage,edit(value){field.value=value;c.svDrafts.flush()},time(t){clock=t},
 snapshot(rows,i=watches.length-1){watches[i].f({val:()=>structuredClone(rows)})},tick(){for(const [k,f] of [...timers]){timers.delete(k);f()}},
 local(){return JSON.parse(localStorage[Object.keys(localStorage).find(k=>k.startsWith('sv:commercial-draft:'))])}};
}
function start(online=true,initial=10000){const x=boot(storage(),online);x.snapshot({});x.edit('local');x.tick();return x}
test('al completar, un rechazo real de la baja avisa de la baja pendiente y conserva la marca al reabrir',async()=>{
 const x=start(),d=x.local();x.calls[0].finish(d,true);await wait();
 x.c.svDrafts.complete('venta');x.tick();const removed=x.local();
 a.equal(removed.deleted,true);x.calls[1].reject(Error('offline'));await wait();
 a.equal(x.warnings.length,1);a.match(x.warnings[0],/baja del borrador/i);
 a.doesNotMatch(x.warnings[0],/borrador guardado/i);
 const y=boot(x.localStorage);y.snapshot({[d.id]:d});y.tick();a.equal(y.calls.length,1);
 const tx=y.calls[0];a.deepEqual(structuredClone(tx.transform(d)),removed);tx.finish(removed,true);await wait();
 const z=boot(y.localStorage);z.snapshot({[d.id]:removed});z.tick();
 a.equal(z.warnings.length,0);a.equal(z.calls.length,0);a.equal(z.local().deleted,true);
});
test('si se completa durante un rechazo tardío avisa por la baja y no por contenido ya descartado',async()=>{
 const x=start();x.c.svDrafts.complete('venta');x.calls[0].reject(Error('offline'));await wait();
 a.equal(x.local().deleted,true);a.equal(x.warnings.length,1);a.match(x.warnings[0],/baja del borrador/i);
});
test('el aviso del borrador editable sigue visible si su guardado falla',async()=>{
 const x=start();x.calls[0].reject(Error('offline'));await wait();
 a.match(x.warnings[0],/Borrador guardado en este navegador/);a.equal(x.local().data.fields[0].value,'local');
});
function remote(d){const r=structuredClone(d);r.updated+=100;r.data.fields[0].value='posterior';return {[r.id]:r}}
const wait=()=>new Promise(r=>setImmediate(r));
function reopen(y,d){
 const c=y.c,scope=c.document.getElementById('page-venta'),field=scope.querySelectorAll()[0];let finish;
 scope.contains=el=>el===field;
 c.document.getElementById=id=>id==='page-venta'?scope:id==='cli-inp'?field:id==='det-body'?{replaceChildren(){}}:null;
 Object.assign(c,{permisoModulo:k=>k==='venta',svNavegarDirecto:(k,fn)=>{finish=fn},iniciarNuevaVenta(){},aplicarEstadoIvaVenta(){},actualizarVisualMonedaVenta(){},calcTotals(){}});
 c.restoreTest(d);return ()=>finish();
}
function records(x){return Object.keys(x.localStorage).filter(k=>k.startsWith('sv:commercial-draft:')).map(k=>JSON.parse(x.localStorage[k]))}
function both(x,value='local'){
 const rows=records(x);a.equal(rows.length,2);
 a.equal(rows.find(r=>r.id.startsWith('conflict-')).data.fields[0].value,value);
 a.equal(rows.find(r=>!r.id.startsWith('conflict-')).data.fields[0].value,'posterior');
}
test('reload offline + edición + remoto más nuevo: conserva ambos sin reenvío',()=>{
 const x=start(false),d=x.local(),y=boot(x.localStorage,false);y.snapshot({});reopen(y,d)();y.time(10050);y.edit('sin red');y.tick();
 y.time(11000);y.snapshot(remote(d));y.c.navigator.onLine=true;y.emit('online');y.tick();both(y,'sin red');a.equal(y.calls.length,0);
 y.edit('continuación');y.tick();both(y,'continuación');a.equal(y.calls.length,0);
 const z=boot(y.localStorage,true,11000);z.time(11000);z.snapshot(remote(d));z.tick();both(z,'continuación');a.equal(z.calls.length,0);
});
test('ACK perdido + posterior + foco no reenvía anterior',async()=>{
 const x=start(),d=x.local();x.calls[0].reject(Error('lost'));await wait();x.time(11000);x.snapshot(remote(d));x.emit('focus');x.tick();both(x);a.equal(x.calls.length,1);
});
test('ACK perdido y contenido ya guardado sin contenedores vacíos',async()=>{
 const x=start(),d=x.local();x.calls[0].reject(Error('lost'));await wait();delete d.data.rows;delete d.original;
 const y=boot(x.localStorage);y.snapshot({[d.id]:d});y.tick();a.equal(y.calls.length,0);a.equal(records(y).length,1);
});
test('reintento SDK ante cambio concurrente con fecha idéntica aborta y conserva ambos',async()=>{
 const x=start(),d=x.local(),tx=x.calls[0];a.equal(tx.path,'sv_borradores/A/'+d.id);a.deepEqual(structuredClone(tx.transform(null)),d);
 const latest=remote(d)[d.id];latest.updated=d.updated;a.equal(tx.transform(latest),undefined);
 tx.finish(latest);await wait();both(x);x.emit('focus');x.tick();a.equal(x.calls.length,1);
});
test('cambio de cuenta invalida transacción y callbacks anteriores',async()=>{
 const x=start(),d=x.local();x.emit('sisventas:session-ended');x.c.currentUserUid='B';x.emit('sisventas:session-ready');x.snapshot({});x.snapshot(remote(d),0);
 a.equal(x.calls[0].transform(null),undefined);x.calls[0].reject(Error('late'));await wait();x.tick();a.equal(x.calls.length,1);a.equal(x.warnings.length,0);a.ok(!Object.keys(x.localStorage).some(k=>k.includes(':B:')));
});
test('edición con base confirmada recarga y sólo acepta esa base',async()=>{
 const x=start(),d=x.local();x.calls[0].finish(d,true);await wait();x.c.navigator.onLine=false;x.time(10050);x.edit('edición');x.tick();
 const y=boot(x.localStorage,true,11000);y.time(11000);y.snapshot({[d.id]:d});y.tick();a.equal(y.calls.length,1);
 const tx=y.calls[0];a.equal(tx.transform(d).data.fields[0].value,'edición');a.equal(tx.transform(remote(d)[d.id]),undefined);tx.finish(remote(d)[d.id]);await wait();both(y,'edición');
});
test('descarte no borra versión ajena posterior',async()=>{
 const x=start(),d=x.local();x.calls[0].finish(d,true);await wait();x.time(11000);x.c.svDrafts.complete('venta');x.tick();
 const tx=x.calls[1],latest=remote(d)[d.id];a.equal(tx.transform(d).deleted,true);a.equal(tx.transform(latest),undefined);tx.finish(latest);await wait();a.deepEqual(x.local(),latest);
});

test('ACK tardío no revierte una versión recibida después de confirmar',async()=>{
 const x=start(),d=x.local();x.time(11000);x.snapshot({[d.id]:d});x.snapshot(remote(d));x.calls[0].finish(d,true);await wait();x.tick();
 both(x);a.equal(x.calls.length,1);
});
test('sesión diferente durante navegación diferida descarta la restauración',()=>{
 const x=start(false),d=x.local(),y=boot(x.localStorage);y.snapshot({[d.id]:d});const finish=reopen(y,d);
 y.emit('sisventas:session-ended');y.c.currentUserUid='B';y.emit('sisventas:session-ready');y.snapshot({});finish();
 a.equal(y.c.document.getElementById('page-venta').querySelectorAll()[0].value,'');a.equal(y.calls.length,0);
});
test('misma cuenta, otra base al recargar no consulta ni publica el borrador local anterior',()=>{
 const x=start(false),y=boot(x.localStorage,true,10000,'b');y.snapshot({});y.tick();
 let state;y.c.svDrafts.subscribe(s=>state=s);a.equal(y.calls.length,0);a.equal(state.records.length,0);
});
test('cambio de base durante guardado invalida transform, escucha y ACK',async()=>{
 const x=start(),d=x.local(),before=JSON.stringify(x.localStorage);x.changeBase('b');
 a.equal(x.calls[0].transform(null),undefined);x.time(11000);x.snapshot(remote(d),0);x.calls[0].finish(d,true);await wait();
 a.equal(JSON.stringify(x.localStorage),before);x.emit('focus');x.snapshot({});x.tick();a.equal(x.calls.length,1);
});
test('sin procedencia: lectura explícita, sin adopción, baja ni reenvío en A o B',()=>{
 const d=start(false).local(),store=storage();
 store['sv:commercial-draft:v1:A:'+d.id]=JSON.stringify(d);
 store['sv:draft-base:v1:A:'+d.id]='null';
 store['sv:commercial-draft:v1:otro:'+d.id]=JSON.stringify(d);
 const before=JSON.stringify(store);
 for(const name of ['a','b']){
  const x=boot(store,true,10000,name);x.snapshot({});x.tick();
  let state;x.c.svDrafts.subscribe(s=>state=s);a.equal(state.records.length,0);
  a.deepEqual(structuredClone(x.c.svDrafts.unassigned()),[d]);a.equal(x.calls.length,0);
  a.equal(JSON.stringify(store),before);
 }
});
test('mismo id y UID, dos bases independientes, vuelta a A permite retomar pendiente',()=>{
 const x=start(false),d=x.local(),y=boot(x.localStorage,true,11000,'b');
 y.snapshot(remote(d));y.tick();let state;y.c.svDrafts.subscribe(s=>state=s);
 a.equal(state.records[0].data.fields[0].value,'posterior');a.equal(y.calls.length,0);
 const z=boot(x.localStorage,true,11000,'a');z.snapshot({});z.tick();
 a.equal(z.calls.length,1);a.deepEqual(structuredClone(z.calls[0].transform(null)),d);
});
test('otro objeto de base con URL igual invalida la transacción anterior',()=>{
 const x=start();x.changeBase('a');a.equal(x.calls[0].transform(null),undefined);
});
test('cambio in situ de URL no publica cola previa ni conserva al observador anterior',()=>{
 const x=start(false);let state;x.c.svDrafts.subscribe(s=>state=s);a.equal(state.records.length,1);
 x.c.fbApp.options.databaseURL='https://b.example.test';x.c.navigator.onLine=true;x.emit('online');x.snapshot({});x.tick();
 a.equal(x.calls.length,0);a.equal(state.ready,false);a.equal(state.records.length,0);
});
test('el formulario visible de otra base requiere iniciar o recuperar una edición propia',()=>{
 const x=start(false);x.changeBase('b');x.emit('focus');x.snapshot({});x.edit('todavía en el formulario anterior');
 a.equal(records(x).length,1);
 x.c.svDrafts.begin('venta');x.edit('nueva edición B');a.equal(records(x).length,2);
});
