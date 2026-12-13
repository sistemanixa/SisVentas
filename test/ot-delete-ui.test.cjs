'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),{functionSource}=require('./helpers/app-functions.cjs');
function fixture({enabled=true,stale=false,missing=false,denied=false,held=false,preview=null}={}){let writes=0,commands=0,returned=0,confirmations=0;const messages=[],window={AbortController,setTimeout,clearTimeout,fbDB:{},fbRef:(_,path)=>path,fbGet:async()=>({val:()=>missing?null:{id:'OT-1',materiales:held?[{entregada:2,devueltaPendiente:2}]:[]}}),fbRemove:async()=>{writes++;},SVFinancialCommands:{...(preview?{prepareOTDelete:async()=>preview,deletePreparedOT:async()=>assert.fail('No debe enviar la reversión antigua')}:{ }),canDeleteOT:async()=>enabled,deleteOT:async record=>{commands++;assert.equal(record.fbKey,'OT1');if(denied)throw Error('Permiso denegado');return enabled?{otKey:'OT1'}:null;}}};const context={window,Set,tienePermiso:()=>true,svCapturarContextoOperacion:()=>()=>!stale,FB_PATHS:{ordenesTrabajo:'sisventas/ordenes_trabajo'},notify:message=>messages.push(message),svConfirm:async()=>{confirmations++;return true;},otData:[{fbKey:'OT1'},{fbKey:'OT2'}],volverListaOT:()=>{returned++;}};vm.createContext(context);vm.runInContext(functionSource('svCrearLecturaPreparacionOT')+'\n'+functionSource('eliminarOT')+'\n'+require('./helpers/app-functions.cjs').functionSource('spLeerReclamoParaDesvincular'),context);return {context,messages,run:()=>context.eliminarOT('OT1'),counts:()=>({writes,commands,returned,confirmations})};}
for(const kind of ['off','denied','missing','stale'])test('OT '+kind+' no vuelve al borrado SDK ni retira filas',async()=>{const f=fixture({enabled:kind!=='off',denied:kind==='denied',missing:kind==='missing',stale:kind==='stale'});await f.run();assert.equal(f.counts().writes,0);assert.equal(f.counts().returned,0);assert.equal(f.context.otData.length,2);assert.equal(f.context.window._svOTDeletePending.size,0);});
test('OT confirmada retira sólo su fila después del comando',async()=>{const f=fixture();await f.run();assert.deepEqual(f.counts(),{writes:0,commands:1,returned:1,confirmations:1});assert.equal(f.context.otData.length,1);assert.equal(f.context.otData[0].fbKey,'OT2');assert.match(f.messages.at(-1),/OT eliminada/);});
test('la confirmación no espera ni depende de otra consulta de disponibilidad',async()=>{const f=fixture();f.context.window.SVFinancialCommands.canDeleteOT=()=>{throw Error('No debe consultar disponibilidad');};await f.run();assert.equal(f.counts().confirmations,1);assert.equal(f.counts().commands,1);assert.equal(f.counts().returned,1);assert(!f.messages.some(message=>/disponibilidad/i.test(message)));});
for(const denied of [false,true])test('el tachito queda ocupado desde la primera lectura y se restaura al '+(denied?'fallar':'cancelar'),async()=>{
 const f=fixture({denied}),root=f.context.window,attributes=new Map([['aria-label','Eliminar orden de trabajo']]);
 const button={tagName:'BUTTON',isConnected:true,innerHTML:'<i class="ti ti-trash"></i>',disabled:false,
  getAttribute:key=>attributes.get(key)??null,setAttribute:(key,value)=>attributes.set(key,value),removeAttribute:key=>attributes.delete(key)};
 let release,reads=0,startedRead;const readStarted=new Promise(resolve=>startedRead=resolve);
 root.fbGet=()=>{reads++;startedRead();assert.equal(button.disabled,true);assert.equal(attributes.get('aria-busy'),'true');assert.match(button.innerHTML,/sv-operation-spinner/);return new Promise(resolve=>release=resolve);};
 f.context.svConfirm=async()=>denied;
 const task=f.context.eliminarOT('OT1',button);
 assert.equal(button.disabled,true);assert.equal(attributes.get('aria-busy'),'true');await readStarted;assert.equal(reads,1);
 await f.context.eliminarOT('OT1',button);assert.equal(reads,1);
 release({val:()=>({id:'OT-1',materiales:[]})});await task;
 assert.equal(button.disabled,false);assert.equal(attributes.has('aria-busy'),false);
 assert.equal(attributes.get('aria-label'),'Eliminar orden de trabajo');
 assert.match(button.innerHTML,/ti-trash/);assert.equal(root._svOTDeletePending.size,0);
 assert.equal(f.counts().commands,denied?1:0);assert.equal(f.counts().returned,0);
 if(denied)assert.match(f.messages.at(-1),/No se eliminó la OT/);
});
for(const outcome of ['éxito','rechazo de lectura','fila sustituida','permiso revocado'])test('el tachito respeta la vigencia al terminar con '+outcome,async()=>{
 const f=fixture(),root=f.context.window,attributes=new Map();
 const button={tagName:'BUTTON',isConnected:true,innerHTML:'tachito',disabled:false,
  getAttribute:key=>attributes.get(key)??null,setAttribute:(key,value)=>attributes.set(key,value),removeAttribute:key=>attributes.delete(key)};
 let resolve,reject,frames=0,startedRead;const readStarted=new Promise(yes=>startedRead=yes);
 root.requestAnimationFrame=()=>frames++;
 root.fbGet=()=>new Promise((yes,no)=>{resolve=yes;reject=no;startedRead();});
 const task=f.context.eliminarOT('OT1',button);
 assert.equal(button.disabled,true);
 await readStarted;
 if(outcome==='fila sustituida')button.isConnected=false;
 if(outcome==='permiso revocado'){f.context.tienePermiso=()=>false;f.context.svConfirm=async()=>false;}
 if(outcome==='fila sustituida')f.context.svConfirm=async()=>false;
 if(outcome==='rechazo de lectura')reject(Error('Lectura ficticia rechazada'));
 else resolve({val:()=>({id:'OT-1',materiales:[]})});
 await task;
 const obsolete=['fila sustituida','permiso revocado'].includes(outcome);
 assert.equal(button.disabled,obsolete);
 assert.equal(attributes.has('aria-busy'),obsolete);
 assert.equal(root._svOTDeletePending.size,0);
 assert.equal(frames,outcome==='rechazo de lectura'?1:0);
 assert.equal(f.counts().commands,outcome==='éxito'?1:0);
 assert.equal(f.counts().returned,outcome==='éxito'?1:0);
 if(outcome==='rechazo de lectura'){assert.match(f.messages.at(-1),/No se pudo verificar la OT seleccionada/);assert.match(f.messages.at(-1),/No se envió la eliminación/);assert(!f.messages.some(message=>/Lectura ficticia rechazada/.test(message)));}
});

test('custodia en lectura original o preparación v2 bloquea comando y conserva el registro',async()=>{
 for(const options of [{held:true},{preview:{version:2,mode:'linked',returnsStock:true}},{preview:{version:2,mode:'linked',preservesInstalled:true}},{preview:{version:2,mode:'linked',preservesReturned:true}}]){
  const f=fixture(options);
  await f.run();
  assert.deepEqual(f.counts(),{writes:0,commands:0,returned:0,confirmations:0});
  assert.equal(f.context.otData.length,2);
  assert.match(f.messages.at(-1),/conserva custodia/);
 }
});
