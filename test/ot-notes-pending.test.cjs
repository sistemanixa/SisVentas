const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const {functionSource}=require('./helpers/app-functions.cjs');
const tick=()=>new Promise(r=>setImmediate(r));
function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return{promise,resolve,reject};}
function fixture(notes={}){
 const save={disabled:false,isConnected:true,textContent:'Guardar nota'},del={disabled:false,isConnected:true,textContent:'Eliminar'},input={value:'Nota ficticia'};
 const ot={id:'OT-FIC',fbKey:'fic',notasTecnico:notes},writes=[],messages=[];let pushes=0,render=0;
 const c={console,Date,Promise,Object,Array,String,JSON,document:{hidden:false,getElementById:id=>id==='ot-nota-nueva'?input:save,querySelectorAll:()=>[save,del]},currentRole:'admin',currentUser:'Autor ficticio',currentUserUid:'u',fbDB:{},fbAuth:{currentUser:{}},location:{hash:'#/ot'},otActualId:'fic',otData:[ot],FB_PATHS:{ordenesTrabajo:'ots'},notify:m=>messages.push(m),otHuellaDetalle:()=>'',otRenderNotas:()=>render++,svConfirm:async()=>true,fbRef:(_,p)=>p,fbPush:()=>({key:'k'+(++pushes)}),otPersistirActualizar:async(k,p)=>{writes.push({k,p});},svCrearProgresoBoton:(b,t)=>{const old=b.textContent;b.disabled=true;b.textContent=t;b.busy=true;return{finalizar(){b.disabled=false;b.textContent=old;b.busy=false;}};}};
 c.fbRunTransaction=async(ref,transform)=>{const key=String(ref).split('/').at(-1),next=transform(ot.notasTecnico[key]??null);await c.otPersistirActualizar(ot.fbKey,{['notasTecnico/'+key]:next});return{committed:true};};
 c.window=c;vm.createContext(c);vm.runInContext('var _otNotasEnCurso=Object.create(null),_otNotasReintentos=Object.create(null),_otNotasEdiciones=Object.create(null);'+['otNotasRegistroActual','otPersistirNota','otFotoUrlDeNota','otNotasNormalizadas','otIncorporarNotaConfirmada','otContextoOperacionNota','otProgresoOperacionNota','otEditarNota','otEliminarNota','otAgregarNota'].map(functionSource).join('\n'),c);
 return{c,ot,writes,messages,save,del,input,get pushes(){return pushes},get renders(){return render}};
}
test('save blocks repeated clicks immediately and confirms one child write',async()=>{const f=fixture(),d=deferred();f.c.otPersistirActualizar=async(k,p)=>{f.writes.push({k,p});await d.promise};const p=f.c.otAgregarNota(f.save);for(let i=0;i<12;i++)f.c.otAgregarNota(f.save);assert.equal(f.save.disabled,true);assert.match(f.save.textContent,/Guardando/);await tick();assert.equal(f.writes.length,1);assert.equal(f.pushes,1);d.resolve();assert.equal(await p,true);assert.equal(Object.keys(f.ot.notasTecnico).length,1);assert.equal(f.input.value,'');assert.equal(f.save.disabled,false);});
test('failed or lost ACK preserves draft and retry uses identical child key and payload',async()=>{const f=fixture();let first=true;f.c.otPersistirActualizar=async(k,p)=>{f.writes.push({k,p});if(first){first=false;throw Error('ACK perdido')}};assert.equal(await f.c.otAgregarNota(f.save),false);assert.equal(f.input.value,'Nota ficticia');assert.equal(f.save.disabled,false);assert.equal(await f.c.otAgregarNota(f.save),true);assert.equal(f.pushes,1);assert.equal(JSON.stringify(f.writes[0]),JSON.stringify(f.writes[1]));});
test('late success preserves a newer draft and listener-stamped record',async()=>{const f=fixture(),d=deferred();f.c.otPersistirActualizar=()=>d.promise;const p=f.c.otAgregarNota(f.save);await tick();f.input.value='Otro borrador';f.ot.notasTecnico.k1={texto:'Nota ficticia',serverStamp:42};d.resolve();await p;assert.equal(f.input.value,'Otro borrador');assert.equal(f.ot.notasTecnico.k1.serverStamp,42);});
test('session change prevents late cache updates, draft clear and render',async()=>{const f=fixture(),d=deferred();f.c.otPersistirActualizar=()=>d.promise;const p=f.c.otAgregarNota(f.save);await tick();f.c.currentUserUid='another';d.resolve();await p;assert.equal(f.input.value,'Nota ficticia');assert.equal(Object.keys(f.ot.notasTecnico).length,0);assert.equal(f.renders,0);});
test('navigation prevents stale draft clear and render',async()=>{const f=fixture(),d=deferred();f.c.otPersistirActualizar=()=>d.promise;const p=f.c.otAgregarNota(f.save);await tick();f.c.location.hash='#/ventas';d.resolve();await p;assert.equal(f.input.value,'Nota ficticia');assert.equal(f.renders,0);});
test('delete duplicate removes only actual key, blocks clicks and waits for acknowledgement',async()=>{const n={texto:'Duplicada ficticia',autor:'Autor ficticio',ts:1};const f=fixture({a:{...n,_firebaseKey:'wrong'},b:{...n}}),d=deferred();let confirms=0;f.c.svConfirm=async()=>{confirms++;return true};f.c.otPersistirActualizar=async(k,p)=>{f.writes.push({k,p});await d.promise};const p=f.c.otEliminarNota(0,f.del);f.c.otEliminarNota(0,f.del);await tick();assert.equal(confirms,1);assert.match(f.del.textContent,/Eliminando/);assert.equal(Object.keys(f.ot.notasTecnico).length,2);assert.deepEqual(Object.keys(f.writes[0].p),['notasTecnico/a']);d.resolve();await p;assert.deepEqual(Object.keys(f.ot.notasTecnico),['b']);assert.equal(f.del.disabled,false);});
test('failed delete leaves the note and restores controls',async()=>{const f=fixture({a:{texto:'Conservar',autor:'Autor ficticio'}});f.c.otPersistirActualizar=async()=>{throw Error('sin conexión')};await f.c.otEliminarNota(0,f.del);assert.ok(f.ot.notasTecnico.a);assert.equal(f.del.disabled,false);assert.equal(f.save.disabled,false);});
test('cancel does not write or rebuild notes',async()=>{const f=fixture({a:{texto:'Conservar',autor:'Autor ficticio'}});f.c.svConfirm=async()=>false;await f.c.otEliminarNota(0,f.del);assert.equal(f.writes.length,0);assert.equal(f.renders,0);});
test('changed target while confirmation open aborts without deleting replacement',async()=>{const f=fixture({a:{texto:'Anterior',autor:'Autor ficticio'}}),d=deferred();f.c.svConfirm=()=>d.promise;const p=f.c.otEliminarNota(0,f.del);await tick();f.ot.notasTecnico.a.texto='Nueva';d.resolve(true);await p;assert.equal(f.writes.length,0);assert.equal(f.ot.notasTecnico.a.texto,'Nueva');});
test('legacy array deletion preserves remaining numeric identities and addition preserves keys',async()=>{const f=fixture([{texto:'Uno',autor:'Autor ficticio',_arrayIndex:8},{texto:'Dos',autor:'Autor ficticio'}]);await f.c.otEliminarNota(0,f.del);assert.equal(f.ot.notasTecnico[1].texto,'Dos');assert.deepEqual(Object.keys(f.writes[0].p),['notasTecnico/0']);await f.c.otAgregarNota(f.save);assert.equal(f.ot.notasTecnico[1].texto,'Dos');assert.ok(f.ot.notasTecnico.k1);assert.equal(f.ot.notasTecnico[0],undefined);});

test('actual note UI uses narrow writer and retry retains operation identity without general OT save',async()=>{const f=fixture();let first=true;const narrow=[];f.c.crypto={randomUUID:()=> 'operation-note-fixture'};f.c.SVLaborWrites={writeOTNote:async args=>{narrow.push(JSON.parse(JSON.stringify(args)));if(first){first=false;throw Error('ACK perdido')}return{installed:true,committed:true}}};assert.equal(await f.c.otAgregarNota(f.save),false);assert.equal(await f.c.otAgregarNota(f.save),true);assert.equal(f.writes.length,0);assert.equal(narrow.length,2);assert.deepEqual(narrow[0],narrow[1]);assert.equal(f.pushes,1);});
test('narrow writer denial never falls back to general OT save',async()=>{const f=fixture();f.c.crypto={randomUUID:()=> 'operation-note-denied'};f.c.SVLaborWrites={writeOTNote:async()=>{throw Error('denied')}};assert.equal(await f.c.otAgregarNota(f.save),false);assert.equal(f.writes.length,0);assert.equal(f.input.value,'Nota ficticia');});

test('pencil edit changes only text, preserving author/date/identity and blocking repeated prompts',async()=>{const before={texto:'Original',autor:'Autor ficticio',ts:23,rol:'tecnico',_firebaseKey:'a'},f=fixture({a:{...before}}),d=deferred();let prompts=0;f.c.svPrompt=async()=>{prompts++;return 'Corregida'};f.c.otPersistirActualizar=async(k,p)=>{f.writes.push({k,p});await d.promise};const p=f.c.otEditarNota(0,f.del);f.c.otEditarNota(0,f.del);await tick();assert.equal(prompts,1);assert.match(f.del.textContent,/Guardando/);assert.equal(f.ot.notasTecnico.a.texto,'Original');d.resolve();assert.equal(await p,true);assert.deepEqual(JSON.parse(JSON.stringify(f.ot.notasTecnico.a)),{...before,texto:'Corregida'});assert.equal(f.writes.length,1);});
test('edit cancellation and unmodified text make no writes',async()=>{for(const result of[null,'Original']){const f=fixture({a:{texto:'Original',autor:'Autor ficticio'}});f.c.svPrompt=async()=>result;await f.c.otEditarNota(0,f.del);assert.equal(f.writes.length,0);assert.equal(f.renders,0);}});
test('failed pencil edit retains draft on reopen',async()=>{const f=fixture({a:{texto:'Original',autor:'Autor ficticio'}}),defaults=[];let count=0;f.c.svPrompt=async(_,value)=>{defaults.push(value);return 'Corrección conservada'};f.c.otPersistirActualizar=async()=>{if(count++===0)throw Error('sin respuesta')};assert.equal(await f.c.otEditarNota(0,f.del),false);assert.equal(f.ot.notasTecnico.a.texto,'Original');assert.equal(await f.c.otEditarNota(0,f.del),true);assert.deepEqual(defaults,['Original','Corrección conservada']);});
test('photo notes and another authors note for technician cannot be edited',async()=>{for(const mode of['photo','author']){const f=fixture({a:{texto:'Original',autor:'Otro',...(mode==='photo'?{fotoUrl:'https://fixture.invalid/a.png'}:{})}});f.c.currentRole='tecnico';let prompts=0;f.c.svPrompt=async()=>{prompts++;return 'No'};await f.c.otEditarNota(0,f.del);assert.equal(prompts,0);assert.equal(f.writes.length,0);}});
test('note changed while edit prompt is open is preserved without submitting old edit',async()=>{const f=fixture({a:{texto:'Original',autor:'Autor ficticio'}}),d=deferred();f.c.svPrompt=()=>d.promise;const p=f.c.otEditarNota(0,f.del);await tick();f.ot.notasTecnico.a.texto='Concurrente';d.resolve('Mi edición');await p;assert.equal(f.writes.length,0);assert.equal(f.ot.notasTecnico.a.texto,'Concurrente');});

test('late save merges into the current OT snapshot instead of hiding concurrent notes',async()=>{const f=fixture(),d=deferred();f.c.otPersistirActualizar=()=>d.promise;const p=f.c.otAgregarNota(f.save);await tick();const latest={...f.ot,notasTecnico:{concurrent:{texto:'Desde otro equipo',autor:'Otro'}}};f.c.otData=[latest];d.resolve();await p;assert.equal(latest.notasTecnico.concurrent.texto,'Desde otro equipo');assert.equal(latest.notasTecnico.k1.texto,'Nota ficticia');assert.equal(f.c.otNotasRegistroActual(f.ot),latest);});
test('late delete preserves notes delivered in a newer OT snapshot',async()=>{const f=fixture({a:{texto:'Borrar',autor:'Autor ficticio'}}),d=deferred();f.c.otPersistirActualizar=()=>d.promise;const p=f.c.otEliminarNota(0,f.del);await tick();const latest={...f.ot,notasTecnico:{a:{texto:'Borrar',autor:'Autor ficticio'},newer:{texto:'Conservar'}}};f.c.otData=[latest];d.resolve();await p;assert.equal(latest.notasTecnico.a,undefined);assert.equal(latest.notasTecnico.newer.texto,'Conservar');});
test('late edit does not replace a newer correction already delivered by the server',async()=>{const f=fixture({a:{texto:'Original',autor:'Autor ficticio'}}),d=deferred();f.c.svPrompt=async()=> 'Mi corrección';f.c.otPersistirActualizar=()=>d.promise;const p=f.c.otEditarNota(0,f.del);await tick();const latest={...f.ot,notasTecnico:{a:{texto:'Corrección posterior',autor:'Autor ficticio'},newer:{texto:'Conservar'}}};f.c.otData=[latest];d.resolve();await p;assert.equal(latest.notasTecnico.a.texto,'Corrección posterior');assert.equal(latest.notasTecnico.newer.texto,'Conservar');});
test('V4-07 archivo no permite agregar, editar ni eliminar una nota',async()=>{
 const f=fixture({n:{texto:'Anterior',autor:'Autor ficticio',ts:5}});f.ot.eliminado=true;
 f.c.svPrompt=async()=> 'Cambiada';
 await f.c.otAgregarNota(f.save);await f.c.otEditarNota(0,f.save);await f.c.otEliminarNota(0,f.del);
 assert.equal(f.writes.length,0);assert.equal(f.pushes,0);assert.equal(f.input.value,'Nota ficticia');
});
test('V4-07 archivo concurrente durante confirmación de baja preserva nota y adjunto',async()=>{
 const f=fixture({n:{texto:'Anterior',autor:'Autor ficticio',ts:5,fotoUrl:'local'}}),row=structuredClone(f.ot);row.eliminado=true;
 f.c.svConfirm=async()=>{f.c.otData=[row];return true};
 await f.c.otEliminarNota(0,f.del);assert.equal(f.writes.length,0);assert.equal(row.notasTecnico.n.fotoUrl,'local');
});
test('V4-07 la nota pertenece a la clave técnica y no al número de otra OT',async()=>{
 const f=fixture();f.c.otData.unshift({fbKey:'otra',id:'fic',notasTecnico:{}});
 await f.c.otAgregarNota(f.save);assert.equal(f.writes[0].k,'fic');assert.deepEqual(f.c.otData[0].notasTecnico,{});
});
for(const task of [true,false])for(const mode of ['ok','ack','archive','missing','edit']){
 test('V4-07 foto '+(task?'tarea ':'directa ')+mode,async()=>{
  const f=fixture(),c=f.c,removed=[],file={name:'a.png',size:7,type:'image/png'};
  c.otData.unshift({id:'fic',fbKey:'otra',notasTecnico:{}});
  Object.assign(c,{setTimeout(){ /* visual dismissal only */ },fbStorage:{},fbStorageRef:(_,p)=>p,fbUploadBytes(){},fbGetDownloadURL:async()=>{
    if(mode==='archive')f.ot.eliminado=true;
    if(mode==='edit')f.input.value='Otra nota';
    return 'foto';
   },fbDeleteObject:async p=>removed.push(p),otMostrarFotoPendiente:()=>({cerrar(){},error(){},progreso(){}}),
   otPrepararFotoParaSubir:async()=>({blob:file}),otSubirFotoConProgreso:async()=>{},otConTimeout:p=>p,
   otComprobarFotoVisible:async()=>{},otV3Invocar:(_,args)=>task?{start:async()=>{
    const adapter=args[0].adapter,uploaded=await adapter.upload({});
    return {metadata:await adapter.saveMetadata({uploaded})};
   }}:null});
  if(mode==='missing')c.fbPush=()=>({});
  const persist=c.otPersistirActualizar;
  c.otPersistirActualizar=async(k,p)=>{await persist(k,p);if(mode==='ack')throw Error('Lost ACK')};
  vm.runInContext(functionSource('otAgregarFoto'),c);
  const control={files:[file],dataset:{}};
  c.otAgregarFoto(control);await tick();
  assert.equal(control.dataset.subiendo,'0');
  assert.equal(f.writes.length,['archive','missing'].includes(mode)?0:1);
  if(f.writes.length){
   assert.equal(removed.length,0);
   assert.equal(f.writes[0].k,'fic');
   assert.deepEqual(Object.keys(f.writes[0].p),['notasTecnico/k1']);
  }
  if(mode==='edit')assert.equal(f.input.value,'Otra nota');
 });
}
test('V4-07 baja aborta si cambia sólo el adjunto o desaparece la ficha',async()=>{
 for(const missing of [true,false]){
  const f=fixture({n:{texto:'Anterior',autor:'Autor ficticio',ts:5}});
  f.c.svConfirm=async()=>{if(missing)f.c.otData=[];else f.ot.notasTecnico.n.adjunto='otro';return true};
  await f.c.otEliminarNota(0,f.del);assert.equal(f.writes.length,0);
 }
});
for(const scenario of ['única','compartida','ajena','reemplazada','base retirada'])test('V4-07 limpieza de foto '+scenario,async()=>{
 const path='sisventas/ots/'+(scenario==='ajena'?'otra':'fic')+'/fotos/123_a.png';
 const note={texto:'Foto',ts:123,autor:'Autor ficticio',fotoUrl:'https://fixture.invalid/a',fotoStoragePath:path};
 const f=fixture({a:note}),files=[];
 if(scenario==='compartida')f.ot.notasTecnico.b={...note,ts:124};
 Object.assign(f.c,{fbStorage:{},fbStorageRef:(_,p)=>p,fbDeleteObject:async p=>files.push(p)});
 const save=f.c.otPersistirActualizar;
 f.c.otPersistirActualizar=async(k,p)=>{
  await save(k,p);
  if(scenario==='reemplazada')f.ot.notasTecnico.a={texto:'Nueva'};
  if(scenario==='base retirada')f.c.fbAuth=null;
 };
 await f.c.otEliminarNota(0,f.del);
 assert.equal(f.writes.length,1);
 assert.deepEqual(files,scenario==='única'?[path]:[]);
 if(scenario==='compartida')assert.equal(Object.values(f.ot.notasTecnico).length,1);
 if(scenario==='reemplazada')assert.equal(f.ot.notasTecnico.a.texto,'Nueva');
});

for(const lost of [false,true])test('OT distinta durante guardado mantiene su nota y no reenvía al volver, acuse perdido '+lost,async()=>{
 const f=fixture(),d=deferred(),other={fbKey:'b',id:'OT-B'};
 vm.runInContext(functionSource('svCambiarBorradorNotaOT'),f.c);
 f.c.otData.push(other);
 function open(row){f.c.otActualId=row.fbKey;f.c.svCambiarBorradorNotaOT(row);}
 open(f.ot);f.input.value='Mi nota';
 f.c.otPersistirActualizar=async(k,p)=>{f.writes.push({k,p});await d.promise;};
 const pending=f.c.otAgregarNota(f.save);
 await tick();assert.equal(f.writes.length,1);
 open(other);assert.equal(f.input.value,'');f.input.value='Mi nota';
 if(lost)d.reject(Error('sin acuse'));else d.resolve();
 assert.equal(await pending,!lost);
 assert.equal(f.input.value,'Mi nota');
 open(f.ot);assert.equal(f.input.value,lost?'Mi nota':'');
 open(other);assert.equal(f.input.value,'Mi nota');
 assert.equal(f.writes.length,1);assert.equal(f.pushes,1);
});