'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const source=require('./helpers/active-app').readActiveApp().source;
function setup(){
 const events={},notes=[],traffic=[],messages=[];
 const input={value:'pregunta',style:{},dispatchEvent(){}},button={setAttribute(){}},nodes={'ia-input':input,'ia-dictar':button,'ia-ensenar':{textContent:'Enseñar'},'ia-messages':{innerHTML:'previo'}};
 const headers=Promise.withResolvers(),result=Promise.withResolvers(),entered=Promise.withResolvers();
 const c={AbortController,Event,clearTimeout,document:{body:{style:{}},getElementById:id=>nodes[id],addEventListener(k,f){(events[k]??=[]).push(f)}},
 currentRole:'admin',currentUserUid:'a',currentUser:'demo',fbAuth:{currentUser:{uid:'a'}},fbDB:{},prodData:{},
 SISVENTAS_FUNCTIONS:{frontendKey:'demo'},tienePermiso:()=>false,SVServiceAuth:{headers(){entered.resolve();return headers.promise}},
 notify:s=>notes.push(s),addEventListener(){},fetch:async(_,options)=>{traffic.push(options);return result.promise}};
 c.window=c;
 vm.runInNewContext(source.slice(source.indexOf('var _iaHistorial'),source.indexOf('// Mostrar FAB de IA después del login')),c);
 c.iaInputCambio=()=>{};c.iaMostrarMensaje=(who,text)=>{const item={who,textContent:text,classList:{add(){},remove(){}},remove(){this.removed=true}};messages.push(item);return item};
 const load=file=>vm.runInNewContext(fs.readFileSync('js/modules/'+file+'.js','utf8'),c);
 return {c,input,button,nodes,notes,traffic,messages,headers,entered,result,load,fire(name){for(const cb of events['sisventas:'+name]||[])cb({})}};
}
const settle=()=>new Promise(setImmediate);
for(const event of ['database-changed','session-ended','role-changed','permissions-changed','session-changed','page-changed','cerrar']){
 test('V4-61 cabeceras pendientes al salir por '+event,async()=>{
  const f=setup(),p=f.c.iaEnviar();await f.entered.promise;
  if(event==='cerrar')f.c.iaCerrar();else f.fire(event);
  f.headers.resolve({});await settle();assert.equal(f.traffic.length,0);await p;
  assert.equal(f.c._iaThinking,false);assert.equal(f.c._iaHistorial.length,0);
 });
}
for(const mode of ['base','actor','permiso','cierre','vigente']){
 test('V4-61 respuesta pendiente '+mode,async()=>{
  const f=setup();f.headers.resolve({});const p=f.c.iaEnviar();await settle();
  assert.equal(f.traffic.length,1);
  if(mode==='base')f.c.fbDB={};
  if(mode==='actor')f.c.fbAuth.currentUser={uid:'b'};
  if(mode==='permiso')f.c.PERMISOS_ROLES={admin:{indiceRevision:2}};
  if(mode==='cierre')f.c.iaCerrar();
  f.input.value='otro';f.result.resolve({json:async()=>({content:[{text:'respuesta'}]})});await p;
  assert.equal(f.messages.some(x=>x.textContent==='respuesta'),mode==='vigente');
  assert.equal(f.input.value,'otro');assert.equal(f.c._iaThinking,false);
 });
}
test('V4-61 al salir se retira la consulta previa y no se desbloquea la nueva',async()=>{
 const f=setup();f.headers.resolve({});const first=f.c.iaEnviar();await settle();
 f.fire('session-ended');assert.equal(f.traffic[0].signal.aborted,true);
 assert.equal(f.nodes['ia-messages'].innerHTML,'');
 const gate=Promise.withResolvers();f.c.fetch=()=>gate.promise;f.input.value='nueva';
 const next=f.c.iaEnviar();await settle();f.result.resolve({json:async()=>({content:[{text:'vieja'}]})});
 await first;assert.equal(f.c._iaThinking,true);
 gate.resolve({json:async()=>({content:[{text:'nueva respuesta'}]})});await next;
 assert.deepEqual(Array.from(f.c._iaHistorial,x=>x.content),['nueva','nueva respuesta']);
});
test('V4-61 enseñanza pendiente se cancela al cerrar sin dejar botón bloqueado',async()=>{
 const f=setup();f.load('ai-learning');const p=f.c.svIaLearning.teach();await f.entered.promise;
 f.c.iaCerrar();f.headers.resolve({});await settle();assert.equal(f.traffic.length,0);
 await p;assert.equal(f.nodes['ia-ensenar'].disabled,false);
});
test('V4-61 una lectura vieja de reglas no reemplaza la nueva',async()=>{
 const f=setup();f.load('ai-learning');const gate=Promise.withResolvers();f.c.fbRef=()=>null;f.c.fbGet=()=>gate.promise;
 const p=f.c.svIaLearning.load();f.fire('database-changed');
 const snap=codigo=>({val:()=>({r:{activa:true,categoria:'x',codigo,cantidad:1}})});
 f.c.fbGet=async()=>snap('nuevo');await f.c.svIaLearning.load();gate.resolve(snap('viejo'));await p;
 assert.equal(f.c.svIaLearning.apply([{p:{categoria:'x'},qty:1}],[])[0].codigo,'nuevo');
});
test('V4-61 recurso tardío se retira sin empezar grabación',async()=>{
 const f=setup(),gate=Promise.withResolvers();let stopped=0,started=0;
 f.c.MediaRecorder=function(){started++};f.c.navigator={mediaDevices:{getUserMedia:()=>gate.promise}};f.load('ai-dictation');
 const p=f.c.svIaDictation.toggle();f.fire('session-ended');gate.resolve({getTracks:()=>[{stop(){stopped++}}]});await p;
 assert.equal(started,0);assert.equal(stopped,1);assert.equal(f.notes.length,0);
});
test('V4-61 reconocimiento retirado ignora resultado tardío',()=>{
 const f=setup();let rec;f.c.SpeechRecognition=function(){rec=this;this.start=()=>{};this.abort=()=>{}};
 f.load('ai-learning');f.c.svIaLearning.dictate();const late=rec.onresult;f.fire('role-changed');
 f.input.value='otro';late({results:[[{transcript:'viejo'}]]});assert.equal(f.input.value,'otro');
});
test('V4-61 cerrar conserva la conversación concluida para el mismo usuario',async()=>{
 const f=setup();f.headers.resolve({});f.result.resolve({json:async()=>({content:[{text:'correcto'}]})});
 await f.c.iaEnviar();f.c.iaCerrar();f.input.value='siguiente';await f.c.iaEnviar();
 assert.equal(f.traffic.length,2);
 assert.deepEqual(JSON.parse(f.traffic[1].body).messages.map(m=>m.content),['pregunta','correcto','siguiente']);
});
test('V4-61 salir durante el paso guiado no abre un diálogo ni interpreta el error anterior',async()=>{
 const f=setup(),gate=Promise.withResolvers();f.c.tienePermiso=()=>true;
 f.c.svIaLearning={load:()=>gate.promise,syncComposer(){},stop(){}};
 f.input.value='crear presupuesto para demo';const p=f.c.iaEnviar();
 f.fire('session-ended');gate.reject(Error('privado'));await p;
 assert.equal(f.messages.length,1);assert.deepEqual(f.traffic,[]);
});
test('V4-61 doble envío durante preparación no inicia una segunda tarea',async()=>{
 const f=setup();f.headers.resolve({});f.result.resolve({json:async()=>({content:[{text:'respuesta'}]})});
 const p=f.c.iaEnviar();f.input.value='segunda';await Promise.all([p,f.c.iaEnviar()]);
 assert.equal(f.traffic.length,1);assert.equal(f.input.value,'segunda');
});
test('V4-61 cancelar y volver a abrir no revive la lectura de reglas del contexto anterior',async()=>{
 const f=setup();f.load('ai-learning');const pending=Promise.withResolvers();
 f.c.fbGet=()=>pending.promise;f.c.fbRef=()=>null;
 const p=f.c.svIaLearning.load();f.c.iaCerrar();
 pending.resolve({val:()=>({r:{activa:true,categoria:'x',codigo:'anterior',cantidad:1}})});await p;
 assert.equal(f.c.svIaLearning.apply([{p:{categoria:'x'},qty:1}],[]).length,0);
});
for(const phase of ['antes de autorizar','en vuelo','vigente']){
 test('V4-61 transcripción sin audio '+phase,async()=>{
  const f=setup(),gate=Promise.withResolvers();
  // Sustituye el codificador y el inicio del dispositivo. Se ejercita finish sin capturar ni generar audio.
  const file=fs.readFileSync('js/modules/ai-dictation.js','utf8');
  const src=file.slice(0,file.indexOf('  async function wav('))+
    '  async function wav(){return null;}\n'+file.slice(file.indexOf('  async function finish('));
  f.c.Blob=class{};
  f.c.fbAuth.currentUser.getIdToken=()=>gate.promise;
  vm.runInNewContext(src.replace('window.svIaDictation={','window.begin=()=>finish(state={recorder:{state:"inactive"},current:capture(),chunks:[]});window.svIaDictation={'),f.c);
  const p=f.c.begin();await settle();
  if(phase==='antes de autorizar')f.fire('role-changed');
  gate.resolve('fixture');await settle();
  assert.equal(f.traffic.length,phase==='antes de autorizar'?0:1);
  if(phase==='en vuelo'){f.fire('database-changed');assert.equal(f.traffic[0].signal.aborted,true);}
  f.input.value='actual';f.result.resolve({ok:true,json:async()=>({text:'texto'})});await p;
  assert.equal(f.input.value,phase==='vigente'?'actual texto':'actual');
  assert.equal(f.notes.length,phase==='vigente'?1:0);
 });
}
test('V4-61 al cambiar de página no quedan suscripciones duplicadas de retiro',()=>{
 const f=setup();f.load('ai-learning');f.load('ai-dictation');let stopped=0,cancelled=0;
 f.c.svIaLearning.stop=()=>{stopped++};f.c.svIaDictation.cancel=()=>{cancelled++};
 f.fire('page-changed');assert.equal(stopped,1);assert.equal(cancelled,1);
});
