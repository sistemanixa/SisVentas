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

test('actual note button sends an open OT text note via the direct Firebase adapter',async()=>{
 const f=fixture(),calls=[];
 f.c.SVLaborWrites={writeOTNote:async()=>{throw Error('La nota no debe pasar por el cotizador')}};
 f.c.SVOTFields={ready:()=>true,allowed:(_ot,group)=>group==='notaTrabajo',addWorkNote:async(ot,note)=>{calls.push([ot.fbKey,note.texto]);return {...note,autorUid:'fixture',_svDirectNote:1};}};
 assert.equal(await f.c.otAgregarNota(f.save),true);
 assert.equal(calls.length,1);assert.equal(calls[0][1],'Nota ficticia');assert.equal(f.writes.length,0);
});

test('actual evidence saver uses direct Firebase for the uploaded photo metadata',async()=>{
 const calls=[],c={otActualId:'ot-fic',otPersistirActualizar:async()=>{throw Error('Vía antigua inesperada');}};
 c.window=c;c.SVOTFields={ready:()=>true,allowed:(_ot,group)=>group==='notaTrabajo',addWorkNote:async(ot,note)=>{calls.push([ot.fbKey,note.fotoStoragePath]);return {...note,autorUid:'u'};}};
 vm.createContext(c);vm.runInContext(functionSource('otGuardarEvidenciaTrabajo'),c);
 const note={_firebaseKey:'photo-test',fotoStoragePath:'sisventas/ots/ot-fic/fotos/test.jpg'};
 await c.otGuardarEvidenciaTrabajo({fbKey:'ot-fic'},note);
 assert.deepEqual(calls,[['ot-fic',note.fotoStoragePath]]);assert.equal(note.autorUid,'u');
});

test('native photo caption uses only the note adapter and confirms before Storage removal',async()=>{
 const photo={texto:'Anterior',autor:'Nombre histórico',autorUid:'u',ts:1,_svDirectNote:1,fotoUrl:'https://example.invalid/photo',fotoStoragePath:'sisventas/ots/fic/fotos/test.jpg'};
 const f=fixture({photo}),steps=[];
 f.c.SVLaborWrites={writeOTNote:async()=>{throw Error('Ruta HTTP inesperada');}};
 f.c.SVOTFields={ready:()=>true,allowed:()=>true,changeWorkNote:async(_ot,key,before,after)=>{assert.equal(key,'photo');assert.equal(before.fotoUrl,photo.fotoUrl);steps.push(after===null?'confirmar eliminación':'confirmar edición');}};
 f.c.svPrompt=async()=> 'Descripción nueva';
 f.c.fbStorage={};f.c.fbStorageRef=(_db,path)=>path;
 f.c.fbDeleteObject=async path=>{assert.equal(path,photo.fotoStoragePath);steps.push('eliminar archivo');};
 assert.equal(await f.c.otEditarNota(0,f.save),true);
 assert.equal(f.ot.notasTecnico.photo.texto,'Descripción nueva');
 assert.equal(f.ot.notasTecnico.photo.fotoUrl,photo.fotoUrl);
 assert.equal(await f.c.otEliminarNota(0,f.del),true);
 assert.deepEqual(steps,['confirmar edición','confirmar eliminación','eliminar archivo']);
 assert.equal(f.ot.notasTecnico.photo,undefined);
});

test('administration edits a historical photo caption via Firebase without invoking the old writer',async()=>{
 const photo={texto:'Texto original',autor:'Operador anterior',ts:10,fotoUrl:'https://example.invalid/photo',fotoStoragePath:'sisventas/ots/fic/fotos/legacy.jpg'};
 const f=fixture({photo}),calls=[];
 f.c.SVLaborWrites={writeOTNote:async()=>{throw Error('Ruta anterior inesperada');}};
 f.c.SVOTFields={ready:()=>true,allowed:()=>true,changeWorkNote:async(ot,key,before,after)=>{calls.push(ot.fbKey,key,before.fotoStoragePath,after.texto);}};
 f.c.svPrompt=async()=> 'Descripción histórica corregida';
 assert.equal(await f.c.otEditarNota(0,f.save),true);
 assert.deepEqual(calls,['fic','photo',photo.fotoStoragePath,'Descripción histórica corregida']);
 assert.equal(f.ot.notasTecnico.photo.fotoUrl,photo.fotoUrl);
});


test('a reloaded historical photo retirement is hidden and its stable identity stays protected',()=>{
 const f=fixture(),List=require('../js/core/record-list-model');
 const photo={texto:'Histórica',autor:'Anterior',ts:5,fotoUrl:'https://example.invalid/photo'};
 f.c.SVRecordListModel=List;
 f.ot.notasTecnico={old:photo};
 f.ot._svOTLegacyNoteText={old:{texto:'Histórica',autor:'Anterior',ts:5,retired:true}};
 assert.equal(f.c.otNotasNormalizadas(f.ot).length,0);
 f.ot.notasTecnico.old={...photo,ts:6};
 assert.equal(f.c.otNotasNormalizadas(f.ot).length,1);
});
