'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto');
const recoverySource=fs.readFileSync('js/core/labor-write-recovery.js','utf8'),writesSource=fs.readFileSync('js/core/labor-writes.js','utf8');
const clone=value=>value==null?null:structuredClone(value),response=(data,status=200)=>({ok:status>=200&&status<300,status,json:async()=>clone(data)});
class Element{constructor(tag){this.tag=tag;this.children=[];this.attributes={};this.style={};this.listeners=new Map();this.isConnected=true;}setAttribute(k,v){this.attributes[k]=v;}append(...nodes){for(const node of nodes){if(node.parent)node.parent.children=node.parent.children.filter(child=>child!==node);node.parent=node.parentNode=this;node.isConnected=true;this.children.push(node);}}remove(){if(this.parent)this.parent.children=this.parent.children.filter(node=>node!==this);this.parent=this.parentNode=null;this.isConnected=false;}addEventListener(k,fn){this.listeners.set(k,fn);}contains(node){return node===this||this.children.some(child=>child.contains(node));}matches(selector){return selector===':modal'&&this.tag==='dialog'&&this.open===true&&this.isConnected;}focus(options){this.focusOptions=options;this.focusCalls=(this.focusCalls||0)+1;}}
function fixture({storage=new Map(),mode='loss',status='confirmed',rejectionCode='SV_BONUS_BATCH_CONFLICT',rejectionStatus=409}={}){
 const state={sisventas:{gastos:{g:{monto:100,montoPagado:0}},ctaemp:{emp:{m:{monto:100}}}}},commands=[],queries=[],receipts=new Map(),listeners=new Map(),nodes=[];
 const waiters=new Set();
 const wake=()=>{for(const waiter of waiters){try{if(waiter.condition()){waiters.delete(waiter);waiter.resolve();}}catch(error){waiters.delete(waiter);waiter.reject(error);}}};
 const when=condition=>condition()?Promise.resolve():new Promise((resolve,reject)=>{waiters.add({condition,resolve,reject});});
 let sequence=0,holds=0,transportGate=null;
 const get=path=>path.split('/').reduce((node,key)=>node?.[key]??null,state),put=(path,value)=>{const parts=path.split('/'),key=parts.pop();let node=state;for(const part of parts)node=node[part]||={};if(value===null)delete node[key];else node[key]=clone(value);};
 const ref=(_,path='')=>({key:path.split('/').at(-1),toString:()=> 'https://fixture.invalid/'+path});
 const sdk={ref,async get(r){return {val:()=>clone(get(new URL(r.toString()).pathname.slice(1)))};},set(){throw Error('No SDK write');},update(){throw Error('No SDK write');},remove(){throw Error('No SDK write');},runTransaction(){throw Error('No SDK transaction');},push(r){return ref(null,new URL(r.toString()).pathname.slice(1)+'/key-'+(++sequence));}};
 const document={body:new Element('body'),documentElement:new Element('html'),createElement(tag){const el=new Element(tag);nodes.push(el);return el;},querySelectorAll(selector){return selector==='dialog[open]'?nodes.filter(node=>node.matches(':modal')):[];},addEventListener(name,fn){listeners.set(name,fn);},removeEventListener(name,fn){if(listeners.get(name)===fn)listeners.delete(name);},dispatchEvent(event){listeners.get(event.type)?.(event);wake();return true;}};
 const root={document,currentUserUid:'u',currentRole:'admin',fbDB:{},fbAuth:{currentUser:{uid:'u'}},PERMISOS_ROLES:{admin:{indiceRevision:1}},crypto:{subtle:crypto.webcrypto.subtle,randomUUID:()=> '00000000-0000-4000-8000-'+String(++sequence).padStart(12,'0')},SISVENTAS_FUNCTIONS:{cotizadorProveedor:'https://gateway.invalid'},
  CustomEvent:class{constructor(type,{detail}){this.type=type;this.detail=detail;}},
  sessionStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)},SVServiceAuth:{headers:async base=>({...base,Authorization:'Bearer ficticio'})},SVForegroundSession:{holdDatabase(){holds++;return ()=>holds--;},waitVisible:async()=>{}},
  async fetch(url,options){const body=JSON.parse(options.body);if(url.endsWith('/operacion')){queries.push(body);wake();return response({ok:true,status});}
   commands.push(body);wake();const stored=JSON.parse(storage.get(root.SVLaborWriteRecovery.STORAGE_KEY));assert.ok(stored.some(item=>item.id===body.id));if(transportGate)await transportGate;
   if(mode==='forbidden')return response({ok:false,code:'DENIED'},403);
   if(mode==='bonus-rejected')return response({ok:false,code:rejectionCode},rejectionStatus);
   if(mode==='cancelled')return response({ok:false,committed:false,code:'SV_LABOR_CANCELLED'});
   if(mode!=='unapplied'){if(body.kind==='set'||body.kind==='compare')put(body.path,body.value);else for(const [path,value]of Object.entries(body.value))put(path,value);receipts.set(body.id,true);}
   if(mode==='ok')return response({ok:true,committed:true});if(mode==='uncertain409')return response({ok:false,code:'SV_LABOR_COMMIT_UNCONFIRMED'},409);throw Error('Failed to fetch');
  }
 };
 const context={window:root,URL,TextEncoder,Uint8Array,AbortSignal,Promise};vm.createContext(context);vm.runInContext(recoverySource,context);vm.runInContext(writesSource,context);root.SVLaborWrites.install({sdk});
 return {root,state,commands,queries,receipts,storage,listeners,nodes,get,when,ref:path=>ref(null,path),get holds(){return holds;},setStatus(value){status=value;},setTransportGate(gate){transportGate=gate;}};
}

test('respuesta perdida conserva Promise, ID/body y sólo metadata hasta consulta explícita; no duplica pago parcial',async()=>{
 const f=fixture();let finished=false;
 const pending=f.root.fbRunTransaction(f.ref('sisventas/gastos/g'),g=>({...g,montoPagado:20})).then(result=>{finished=true;return result;});
 await f.when(()=>f.root.SVLaborWriteRecovery.state());assert.equal(finished,false);assert.equal(f.holds,0);assert.equal(f.get('sisventas/gastos/g').montoPagado,20);
 const command=clone(f.commands[0]),metadata=JSON.parse(f.storage.get(f.root.SVLaborWriteRecovery.STORAGE_KEY));assert.deepEqual(Object.keys(metadata[0]).sort(),['digest','id','uid']);
 assert.equal(metadata[0].digest,crypto.createHash('sha256').update(f.root.SVLaborWrites.canonical(command)).digest('hex'));
 await assert.rejects(f.root.fbRunTransaction(f.ref('sisventas/gastos/g'),g=>({...g,montoPagado:40})),{code:'SV_LABOR_PENDING_OPERATION'});assert.equal(f.commands.length,1);
 await f.root.SVLaborWriteRecovery.check();const result=await pending;assert.equal(result.snapshot.val().montoPagado,20);assert.equal(f.commands.length,1);assert.deepEqual(f.commands[0],command);assert.equal(f.storage.size,0);assert.equal(f.root.document.body.children.length,0);
});

test('la confirmación explícita permite continuar la cadena original sin volver a enviar el primer paso',async()=>{
 const f=fixture(),first=f.root.fbSet(f.ref('sisventas/gastos/g/montoPagado'),20),pending=first.then(()=>f.root.fbUpdate(f.ref('sisventas/ctaemp/emp/m'),{montoPagado:20}));
 await f.when(()=>f.root.SVLaborWriteRecovery.state());const firstCommand=clone(f.commands[0]);await f.root.SVLaborWriteRecovery.check();await first;
 await f.when(()=>f.commands.length===2&&f.root.SVLaborWriteRecovery.state());
 await f.root.SVLaborWriteRecovery.check();await pending;assert.equal(f.commands.length,2);assert.deepEqual(f.commands[0],firstCommand);assert.equal(f.commands[1].kind,'patch');assert.deepEqual(f.commands[1].value,{'sisventas/ctaemp/emp/m/montoPagado':20});assert.equal(f.get('sisventas/ctaemp/emp/m').montoPagado,20);
});

test('pending nunca libera el intento y rejected definitivo permite volver a guardar',async()=>{
 const f=fixture({mode:'unapplied',status:'pending'}),pending=f.root.fbSet(f.ref('sisventas/gastos/g/montoPagado'),20),rejected=assert.rejects(pending,{code:'SV_LABOR_REJECTED'});
 await f.when(()=>f.root.SVLaborWriteRecovery.state());await f.root.SVLaborWriteRecovery.check();assert.equal(f.commands.length,1);assert.ok(f.root.SVLaborWriteRecovery.state());
 f.setStatus('rejected');await f.root.SVLaborWriteRecovery.check();await rejected;assert.equal(f.root.SVLaborWriteRecovery.state(),null);assert.equal(f.get('sisventas/gastos/g').montoPagado,0);assert.equal(f.storage.size,0);
});

test('recarga restaura sólo UID/id/digest, bloquea nuevo UUID y confirma sin reenviar datos perdidos',async()=>{
 const f=fixture(),pending=f.root.fbSet(f.ref('sisventas/gastos/g/montoPagado'),20);await f.when(()=>f.root.SVLaborWriteRecovery.state());
 const storage=new Map(f.storage),reload=fixture({storage});reload.root.SVLaborWriteRecovery.restore();await assert.rejects(reload.root.fbSet(reload.ref('sisventas/gastos/g'),{monto:200}),{code:'SV_LABOR_PENDING_OPERATION'});
 assert.equal(reload.commands.length,0);await reload.root.SVLaborWriteRecovery.check();assert.equal(reload.queries.length,1);assert.equal(reload.storage.size,0);assert.equal(reload.commands.length,0);
 const stopped=assert.rejects(pending,{code:'SV_LABOR_SESSION'});f.root.SVLaborWriteRecovery.clear();await stopped;
});

test('409 de commit incierto no se confunde con rechazo y controles muestran consulta manual sin reloj',async()=>{
 const f=fixture({mode:'uncertain409'}),pending=f.root.fbSet(f.ref('sisventas/gastos/g/montoPagado'),20);await f.when(()=>f.root.SVLaborWriteRecovery.state());
 assert.equal(f.root.document.body.children.length,1);const layer=f.root.document.body.children[0],card=layer.children[0],message=card.children[0],button=card.children[1];
 assert.match(message.textContent,/No se pudo confirmar/);assert.equal(button.textContent,'Consultar operación');assert.equal(button.disabled,false);assert.equal(f.queries.length,0);
 await button.onclick();await pending;assert.equal(f.commands.length,1);assert.equal(f.queries.length,1);assert.equal(f.root.document.body.children.length,0);
});

test('logout limpia memoria/UI y conserva sólo metadata para consultar al reingresar',async()=>{
 const f=fixture(),pending=f.root.fbSet(f.ref('sisventas/gastos/g/montoPagado'),20);await f.when(()=>f.root.SVLaborWriteRecovery.state());
 const stopped=assert.rejects(pending,{code:'SV_LABOR_SESSION'});f.root.fbAuth.currentUser=null;f.listeners.get('sisventas:session-ended')();await stopped;
 assert.equal(f.storage.size,1);assert.equal(f.root.SVLaborWriteRecovery.state(),null);assert.equal(f.root.document.body.children.length,0);
 const saved=JSON.parse(f.storage.get(f.root.SVLaborWriteRecovery.STORAGE_KEY));assert.deepEqual(Object.keys(saved[0]).sort(),['digest','id','uid']);
 f.root.currentUserUid='other';f.root.fbAuth.currentUser={uid:'other'};f.root.SVLaborWriteRecovery.restore();assert.equal(f.root.SVLaborWriteRecovery.state(),null);assert.deepEqual(JSON.parse(f.storage.get(f.root.SVLaborWriteRecovery.STORAGE_KEY)),saved);assert.equal(f.queries.length,0);
 f.root.SVLaborWriteRecovery.clear();f.root.currentUserUid='u';f.root.fbAuth.currentUser={uid:'u'};f.root.SVLaborWriteRecovery.restore();assert.ok(f.root.SVLaborWriteRecovery.state());
 await assert.rejects(f.root.fbSet(f.ref('sisventas/gastos/g'),{monto:200}),{code:'SV_LABOR_PENDING_OPERATION'});assert.equal(f.commands.length,1);assert.equal(f.queries.length,0);
 await f.root.SVLaborWriteRecovery.check();assert.equal(f.queries.length,1);assert.equal(f.storage.size,0);assert.equal(f.commands.length,1);
});

test('rechazo HTTP403 y fallo local previo a POST no quedan como intento incierto',async()=>{
 const f=fixture({mode:'forbidden'});await assert.rejects(f.root.fbSet(f.ref('sisventas/gastos/g'),{monto:20}),{statusCode:403});assert.equal(f.root.SVLaborWriteRecovery.state(),null);assert.equal(f.storage.size,0);
 await assert.rejects(f.root.fbSet(f.ref('sisventas/gastos/g'),{foto:'x'.repeat(17*1024*1024)}),{code:'SV_LABOR_SIZE'});assert.equal(f.commands.length,1);assert.equal(f.storage.size,0);
});

for(const code of ['SV_BONUS_BATCH_CONFLICT','SV_BONUS_EMPLOYEE_UNAVAILABLE'])test('rechazo previo al commit del grupo '+code+' no pide otra consulta ni duplica el envío',async()=>{
 const f=fixture({mode:'bonus-rejected',rejectionCode:code}),before=clone(f.state);
 await assert.rejects(f.root.SVLaborWrites.atomic({purpose:'employee-bonus-batch',paths:['sisventas/gastos/g','sisventas/ctaemp/emp/m'],build:values=>Object.fromEntries(Object.entries(values).map(([path,value])=>[path,{...value,bonificacionCantidad:5}]))}),{code,statusCode:409});
 assert.deepEqual(f.state,before);assert.equal(f.commands.length,1);assert.equal(f.commands[0].purpose,'employee-bonus-batch');assert.equal(f.queries.length,0);assert.equal(f.root.SVLaborWriteRecovery.state(),null);assert.equal(f.storage.size,0);assert.equal(f.root.document.body.children.length,0);
});
test('un código de bonificación en HTTP500 sigue siendo ambiguo hasta consultar expresamente',async()=>{
 const f=fixture({mode:'bonus-rejected',rejectionStatus:500,status:'rejected'}),pending=f.root.fbSet(f.ref('sisventas/gastos/g'),{monto:20}),rejected=assert.rejects(pending,{code:'SV_LABOR_REJECTED'});
 await f.when(()=>f.root.SVLaborWriteRecovery.state());assert.equal(f.commands.length,1);assert.equal(f.queries.length,0);assert.ok(f.storage.size);await f.root.SVLaborWriteRecovery.check();await rejected;assert.equal(f.queries.length,1);assert.equal(f.storage.size,0);assert.equal(f.get('sisventas/gastos/g').monto,100);
});

test('atomic confirmado tras pérdida de respuesta vuelve con el mismo conjunto sin duplicarlo',async()=>{
 const f=fixture(),a='sisventas/gastos/g',b='sisventas/ctaemp/emp/m';let builds=0;
 const pending=f.root.SVLaborWrites.atomic({paths:[a,b],build(values){builds++;return {[a]:{...values[a],montoPagado:20},[b]:{...values[b],montoPagado:20}};}});
 await f.when(()=>f.root.SVLaborWriteRecovery.state());assert.equal(f.get(a).montoPagado,20);assert.equal(f.get(b).montoPagado,20);await f.root.SVLaborWriteRecovery.check();
 const result=await pending;assert.equal(result.value[a].montoPagado,20);assert.equal(builds,1);assert.equal(f.commands.length,1);assert.equal(f.commands[0].kind,'atomic');
});

test('varios intentos iniciados conservan metadata separada y requieren consultar cada confirmación',async()=>{
 const f=fixture();let release;f.setTransportGate(new Promise(resolve=>{release=resolve;}));
 const first=f.root.fbSet(f.ref('sisventas/gastos/g/montoPagado'),20),second=f.root.fbSet(f.ref('sisventas/ctaemp/emp/m/montoPagado'),20);
 await f.when(()=>f.commands.length===2);assert.equal(JSON.parse(f.storage.get(f.root.SVLaborWriteRecovery.STORAGE_KEY)).length,2);release();
 await f.when(()=>f.root.SVLaborWriteRecovery.state()?.count===2);await f.root.SVLaborWriteRecovery.check();assert.equal(f.root.SVLaborWriteRecovery.state().count,1);
 await f.root.SVLaborWriteRecovery.check();await Promise.all([first,second]);assert.equal(f.queries.length,2);assert.equal(f.commands.length,2);assert.equal(f.storage.size,0);assert.equal(f.holds,0);
});

test('recuperación confirmada con rol cambiado no continúa la UI de la operación anterior',async()=>{
 const f=fixture(),pending=f.root.fbSet(f.ref('sisventas/gastos/g/montoPagado'),20);await f.when(()=>f.root.SVLaborWriteRecovery.state());
 const rejected=assert.rejects(pending,{code:'SV_LABOR_SESSION'});f.root.currentRole='vendedor';await f.root.SVLaborWriteRecovery.check();await rejected;
 assert.equal(f.storage.size,0);assert.equal(f.commands.length,1);
});

test('un tombstone recibido como respuesta del POST es rechazo definitivo sin consulta ni cobro',async()=>{
 const f=fixture({mode:'cancelled'});await assert.rejects(f.root.fbSet(f.ref('sisventas/gastos/g/montoPagado'),20),{code:'SV_LABOR_CANCELLED'});
 assert.equal(f.root.SVLaborWriteRecovery.state(),null);assert.equal(f.get('sisventas/gastos/g').montoPagado,0);assert.equal(f.storage.size,0);assert.equal(f.queries.length,0);
});

test('modal de recuperación bloquea fondo, scroll y Escape, atrapa Tab y restaura foco/overflow al confirmar',async()=>{
 const f=fixture(),previous=new Element('button');f.root.document.activeElement=previous;f.root.document.body.style.overflow='auto';f.root.document.documentElement.style.overflow='scroll';
 let stacks=0;f.root.svSincronizarPilaModales=()=>{stacks++;};const pending=f.root.fbSet(f.ref('sisventas/gastos/g/montoPagado'),20);await f.when(()=>f.root.SVLaborWriteRecovery.state());
 const layer=f.root.document.body.children[0],button=layer.children[0].children[1];assert.equal(layer.attributes.role,'alertdialog');assert.equal(layer.attributes['aria-modal'],'true');
 assert.match(layer.className,/modal-overlay/);assert.equal(f.root.document.body.style.overflow,'hidden');assert.equal(f.root.document.documentElement.style.overflow,'hidden');assert.ok(button.focusCalls>0);assert.match(button.style.cssText,/background:#f0f2f5/);
 for(const key of ['Tab','Escape']){let prevented=false,stopped=false;f.listeners.get('keydown')({key,preventDefault(){prevented=true;},stopImmediatePropagation(){stopped=true;}});assert.equal(prevented,true);assert.equal(stopped,true);assert.ok(f.root.SVLaborWriteRecovery.state());}
 let clicked=false;layer.listeners.get('click')({target:layer,preventDefault(){clicked=true;},stopPropagation(){}});assert.equal(clicked,true);
 await f.root.SVLaborWriteRecovery.check();await pending;assert.equal(f.root.document.body.style.overflow,'auto');assert.equal(f.root.document.documentElement.style.overflow,'scroll');assert.equal(f.listeners.has('keydown'),false);assert.equal(f.listeners.has('focusin'),false);assert.equal(previous.focusCalls,1);assert.equal(previous.focusOptions.preventScroll,true);assert.ok(stacks>=2);
});

test('startup restore presents stored metadata and same-UID restore is idempotent without any transport',()=>{
 const row={uid:'u',id:'fiction-operation-startup',digest:'a'.repeat(64)},storage=new Map([['sisventas:labor-write-attempts:v1',JSON.stringify([row])]]),f=fixture({storage});
 const first=f.root.SVLaborWriteRecovery.restore(),layer=f.root.document.body.children[0];assert.equal(first.id,row.id);assert.equal(layer._button.textContent,'Consultar operación');
 for(let i=0;i<10;i++)f.root.SVLaborWriteRecovery.restore();
 assert.equal(f.root.document.body.children.length,1);assert.equal(f.root.document.body.children[0],layer);assert.equal(f.commands.length+f.queries.length,0);assert.deepEqual(JSON.parse(storage.get(f.root.SVLaborWriteRecovery.STORAGE_KEY)),[row]);
});

test('same-UID restore reattaches a removed recovery layer while preserving its original pending Promise',async()=>{
 const f=fixture(),pending=f.root.fbSet(f.ref('sisventas/gastos/g/montoPagado'),20);await f.when(()=>f.root.SVLaborWriteRecovery.state());
 const layer=f.root.document.body.children[0],stored=f.storage.get(f.root.SVLaborWriteRecovery.STORAGE_KEY);layer.remove();f.root.document.body.style.overflow='auto';
 f.root.SVLaborWriteRecovery.restore();
 assert.equal(f.root.document.body.children[0],layer);assert.equal(layer.isConnected,true);assert.equal(layer._button.disabled,false);assert.equal(f.root.document.body.style.overflow,'hidden');assert.equal(f.storage.get(f.root.SVLaborWriteRecovery.STORAGE_KEY),stored);assert.equal(f.commands.length,1);assert.equal(f.queries.length,0);
 await layer._button.onclick();await pending;assert.equal(f.commands.length,1);assert.equal(f.queries.length,1);assert.equal(f.root.SVLaborWriteRecovery.state(),null);assert.equal(f.root.document.body.children.length,0);
});

for(const retired of ['closed','removed'])test('restore moves the existing recovery out of a '+retired+' native parent without querying or resending',async()=>{
 const f=fixture({mode:'unapplied',status:'rejected'}),dialog=f.root.document.createElement('dialog');dialog.open=true;f.root.document.body.style.overflow='auto';f.root.document.documentElement.style.overflow='scroll';f.root.document.body.append(dialog);
 const pending=f.root.fbSet(f.ref('sisventas/gastos/g/montoPagado'),20),rejected=assert.rejects(pending,{code:'SV_LABOR_REJECTED'});await f.when(()=>f.root.SVLaborWriteRecovery.state());
 const layer=dialog.children[0];assert.equal(layer.parentNode,dialog);if(retired==='closed')dialog.open=false;else dialog.remove();
 f.root.SVLaborWriteRecovery.restore();assert.equal(layer.parentNode,f.root.document.body);assert.equal(layer._button.disabled,false);assert.equal(f.commands.length,1);assert.equal(f.queries.length,0);
 await layer._button.onclick();await rejected;assert.equal(f.root.SVLaborWriteRecovery.state(),null);assert.equal(f.storage.size,0);assert.equal(f.get('sisventas/gastos/g').montoPagado,0);assert.equal(f.root.document.body.style.overflow,'auto');assert.equal(f.root.document.documentElement.style.overflow,'scroll');assert.equal(f.listeners.has('keydown'),false);assert.equal(f.commands.length,1);
});

test('same-UID restore after Auth revocation hides recovery while retaining metadata for explicit recovery after login',async()=>{
 const f=fixture(),pending=f.root.fbSet(f.ref('sisventas/gastos/g/montoPagado'),20);await f.when(()=>f.root.SVLaborWriteRecovery.state());const stored=f.storage.get(f.root.SVLaborWriteRecovery.STORAGE_KEY);
 f.root.fbAuth.currentUser=null;f.root.SVLaborWriteRecovery.restore();assert.equal(f.root.SVLaborWriteRecovery.state(),null);assert.equal(f.root.document.body.children.length,0);assert.equal(f.storage.get(f.root.SVLaborWriteRecovery.STORAGE_KEY),stored);assert.equal(f.commands.length,1);assert.equal(f.queries.length,0);
 const stopped=assert.rejects(pending,{code:'SV_LABOR_SESSION'});f.root.SVLaborWriteRecovery.clear();await stopped;
 f.root.fbAuth.currentUser={uid:'u'};f.root.SVLaborWriteRecovery.restore();assert.ok(f.root.SVLaborWriteRecovery.state());assert.equal(f.root.document.body.children.length,1);assert.equal(f.queries.length,0);await f.root.SVLaborWriteRecovery.check();assert.equal(f.commands.length,1);assert.equal(f.storage.size,0);
});

for(const status of ['rejected','confirmed'])test('OT business409 conserva incertidumbre y sólo devuelve causa tras rechazo autoritativo: '+status,async()=>{
 const f=fixture({status}),api=f.root.SVLaborWriteRecovery;
 const cause=Object.assign(Error('El material ficticio requiere revisar el stock.'),{statusCode:409,code:'SV_OT_STOCK_CONFIRMATION'});
 let sends=0,settled=false;
 const pending=api.execute({uid:'u',id:'fiction-ot-business-conflict',digest:'a'.repeat(64)},async()=>{sends++;throw cause;},()=>{});
 const outcome=pending.then(result=>{settled=true;return {result};},error=>{settled=true;return {error};});
 await f.when(()=>api.state());assert.equal(settled,false);assert.equal(sends,1);assert.equal(f.queries.length,0);
 const metadata=JSON.parse(f.storage.get(api.STORAGE_KEY));assert.deepEqual(Object.keys(metadata[0]).sort(),['digest','id','uid']);assert.doesNotMatch(JSON.stringify(metadata),/material|stock|STOCK_CONFIRMATION/);
 assert.throws(()=>api.assertAvailable(),{code:'SV_LABOR_PENDING_OPERATION'});
 await api.check();const result=await outcome;
 if(status==='rejected')assert.equal(result.error,cause);else{assert.equal(result.error,undefined);assert.equal(result.result.recovered,true);}
 assert.equal(sends,1);assert.equal(f.queries.length,1);assert.equal(api.state(),null);assert.equal(f.storage.size,0);
});

test('OT business409 no se persiste y tras recargar conserva rechazo genérico seguro',async()=>{
 const f=fixture({status:'rejected'}),api=f.root.SVLaborWriteRecovery;
 const pending=api.execute({uid:'u',id:'fiction-ot-conflict-reload',digest:'a'.repeat(64)},async()=>{throw Object.assign(Error('Detalle sólo de memoria'),{statusCode:409,code:'SV_OT_MATERIAL_REVIEW'});},()=>{});
 const ended=assert.rejects(pending,{code:'SV_LABOR_SESSION'});await f.when(()=>api.state());api.clear();await ended;
 const fresh=fixture({storage:f.storage,status:'rejected'});fresh.root.SVLaborWriteRecovery.restore();await fresh.root.SVLaborWriteRecovery.check();assert.equal(fresh.storage.size,0);assert.equal(fresh.root.SVLaborWriteRecovery.state(),null);assert.equal(fresh.commands.length,0);
});

test('V4-58 una operación incierta queda ligada a su base al cambiar de sesión o recargar',async()=>{
 const storage=new Map(),f=fixture({storage}),url='https://demo-a.firebaseio.com',db={app:{options:{databaseURL:url}}};
 f.root.fbDB=db;
 const service=f.root.SVLaborWriteRecovery;
 const pending=f.root.fbRunTransaction(f.ref('sisventas/gastos/g'),g=>({...g,montoPagado:20}));
 const rejected=assert.rejects(pending,{code:'SV_LABOR_SESSION'});
 await f.when(()=>service.state());
 const slot=service.STORAGE_KEY,meta=storage.get(slot);
 f.root.fbDB={app:{options:{databaseURL:'https://demo-b.firebaseio.com'}}};
 assert.equal((await service.check()).status,'none');await rejected;
 assert.equal(f.queries.length,0);assert.equal(storage.get(slot),meta);
 const next=fixture({storage});next.root.fbDB=f.root.fbDB;
 assert.equal(next.root.SVLaborWriteRecovery.restore(),null);
 next.root.fbDB=db;
 assert.equal(next.root.SVLaborWriteRecovery.restore().id,f.commands[0].id);
 assert.equal((await next.root.SVLaborWriteRecovery.check()).status,'confirmed');
 assert.equal(next.queries.length,1);assert.equal(storage.size,0);assert.equal(next.commands.length,0);
});
test('V4-58 no consume una respuesta tardía después de cambiar de base',async()=>{
 const f=fixture(),api=f.root.SVLaborWriteRecovery;
 f.root.fbDB={app:{options:{databaseURL:'https://demo-a.firebaseio.com'}}};
 const pending=f.root.fbRunTransaction(f.ref('sisventas/gastos/g'),g=>({...g,montoPagado:20}));
 const rejected=assert.rejects(pending,{code:'SV_LABOR_SESSION'});
 await f.when(()=>api.state());
 const fetch=f.root.fetch;
 f.root.fetch=async(...args)=>{const result=await fetch(...args);f.root.fbDB={app:{options:{databaseURL:'https://demo-b.firebaseio.com'}}};return result;};
 await assert.rejects(api.check(),{code:'SV_LABOR_SESSION'});
 assert.equal(api.restore(),null);await rejected;assert.equal(f.storage.size,1);assert.equal(f.commands.length,1);
});

test('V4-58 cambio de base antes del envío conserva la clave histórica únicamente en producción',async()=>{
 const {root,storage}=fixture(),api=root.SVLaborWriteRecovery;
 const original=api.STORAGE_KEY;
 root.fbDB={app:{options:{databaseURL:'https://nixa-sisventas-default-rtdb.firebaseio.com/'}}};
 assert.equal(api.STORAGE_KEY,original);
 let sends=0;
 const pending=api.execute({uid:root.currentUserUid,id:'attempt_101',digest:'a'.repeat(64)},()=>{sends++},()=>{});
 root.fbDB={app:{options:{databaseURL:'http://localhost:9000'}}};
 assert.notEqual(api.STORAGE_KEY,original);
 await assert.rejects(pending,{code:'SV_LABOR_SESSION'});
 assert.equal(sends,0);assert.equal(storage.size,0);
});
const v58Changes={
 rol:r=>{r.currentRole='vendedor';},revision:r=>{r.PERMISOS_ROLES.admin.indiceRevision++;},
 sesion:r=>{r._svOperacionesSesionEpoch=8;},usuario:r=>{r.currentUserUid='other';r.fbAuth.currentUser={uid:'other'};},
 auth:r=>{r.fbAuth.currentUser={uid:'u'};},vista:r=>{r._impersonacionOriginal={};},
 base:r=>{r.fbDB={app:{options:{databaseURL:'https://demo-b.invalid'}}};}
};
const v58Meta={uid:'u',id:'attempt_58',digest:'8'.repeat(64)};
for(const [name,change] of Object.entries(v58Changes)){
 test('V4-58 cambio durante JSON de consulta '+name,async()=>{
  const {root:r,storage,commands}=fixture(),api=r.SVLaborWriteRecovery,key=api.STORAGE_KEY;
  storage.set(key,JSON.stringify([v58Meta]));api.restore();
  let count=0;r.fetch=async(url,opts)=>{
   count++;assert.match(url,/\/laboral\/operacion$/);
   assert.deepEqual(JSON.parse(opts.body),{id:v58Meta.id,digest:v58Meta.digest});
   return {ok:true,status:200,json:async()=>{change(r);return {ok:true,status:'confirmed'}}};
  };
  await assert.rejects(api.check(),{code:'SV_LABOR_SESSION'});
  assert.equal(count,1);assert.equal(commands.length,0);
  assert.deepEqual(JSON.parse(storage.get(key)),[v58Meta]);assert.equal(api.state(),null);
 });
 test('V4-58 invalida antes de enviar '+name,async()=>{
  const {root:r,storage}=fixture(),api=r.SVLaborWriteRecovery;let writes=0;
  const p=api.execute(v58Meta,async()=>{writes++;return{ok:true}},()=>{});
  change(r);await assert.rejects(p,{code:'SV_LABOR_SESSION'});assert.equal(writes,0);assert.equal(storage.size,0);
 });
}
test('V4-58 consulta sin red conserva referencia y sólo admite consulta explícita',async()=>{
 const {root:r,storage,commands}=fixture(),api=r.SVLaborWriteRecovery;
 storage.set(api.STORAGE_KEY,JSON.stringify([v58Meta]));api.restore();
 let count=0;r.fetch=async url=>{assert.match(url,/\/laboral\/operacion$/);count++;throw Error('Offline')};
 await assert.rejects(api.check(),/Offline/);api.restore();api.restore();
 assert.equal(count,1);assert.equal(commands.length,0);assert.equal(api.state().status,'unknown');
});
test('V4-58 impide que un botón retirado consulte la operación de la nueva cuenta',async()=>{
 const {root:r,storage,queries}=fixture(),api=r.SVLaborWriteRecovery;
 storage.set(api.STORAGE_KEY,JSON.stringify([v58Meta,{...v58Meta,uid:'other',id:'attempt_59'}]));
 api.restore();const old=r.document.body.children[0]._button;
 v58Changes.usuario(r);api.restore();await old.onclick();
 assert.equal(queries.length,0);assert.equal(api.state().id,'attempt_59');
});
test('V4-58 impide consultar o duplicar un envío todavía activo',async()=>{
 const {root:r,queries}=fixture(),api=r.SVLaborWriteRecovery,gate=Promise.withResolvers();let writes=0;
 const p=api.execute(v58Meta,()=>{writes++;return gate.promise},()=>{});
 await Promise.resolve();
 const result=await api.check(v58Meta.id);gate.resolve({ok:true});await p;
 assert.equal(result.status,'pending');assert.equal(writes,1);assert.equal(queries.length,0);
});
test('V4-58 doble envío del mismo id se corta antes de reemplazar la referencia',async()=>{
 const {root:r,storage}=fixture(),api=r.SVLaborWriteRecovery,gate=Promise.withResolvers();let writes=0;
 const p=api.execute(v58Meta,()=>{writes++;return gate.promise},()=>{});await Promise.resolve();
 await assert.rejects(api.execute(v58Meta,async()=>{writes++;return{}},()=>{}),{code:'SV_LABOR_PENDING_OPERATION'});
 gate.resolve({ok:true});await p;assert.equal(writes,1);assert.equal(storage.size,0);
});
test('V4-58 un acuse tardío no devuelve contenido de otro rol',async()=>{
 const {root:r,storage}=fixture(),api=r.SVLaborWriteRecovery,gate=Promise.withResolvers();
 const task=api.execute(v58Meta,()=>gate.promise,()=>{});await Promise.resolve();
 v58Changes.rol(r);gate.resolve({ok:true,privado:'sólo origen'});
 await assert.rejects(task,{code:'SV_LABOR_SESSION'});assert.equal(storage.size,0);
});
test('V4-58 red interrumpida al cambiar actor permite consultar sólo al volver',{timeout:3000},async t=>{
 const {root:r,commands,storage,queries,ref,when}=fixture(),api=r.SVLaborWriteRecovery; t.after(()=>api.clear());
 const pending=r.fbSet(ref('sisventas/gastos/g/montoPagado'),20);
 await when(()=>api.state());
 const key=api.STORAGE_KEY,old=storage.get(key);assert.ok(api.state());
 const stopped=assert.rejects(pending,{code:'SV_LABOR_SESSION'});
 v58Changes.usuario(r);assert.equal(api.restore(),null);await stopped;
 assert.equal(r.document.body.children.length,0);assert.equal((await api.check()).status,'none');
 assert.equal(queries.length,0);assert.equal(storage.get(key),old);
 r.currentUserUid='u';r.fbAuth.currentUser={uid:'u'};api.restore();
 assert.equal((await api.check()).status,'confirmed');assert.equal(queries.length,1);
 assert.equal(commands.length,1);assert.equal(storage.size,0);
});
test('V4-58 al cambiar de rol durante renovación no sale la segunda consulta',async()=>{
 const {root:r,storage,commands}=fixture(),api=r.SVLaborWriteRecovery;
 storage.set(api.STORAGE_KEY,JSON.stringify([v58Meta]));api.restore();
 const renew=Promise.withResolvers(),ready=Promise.withResolvers();let sent=0;
 r.SVServiceAuth.headers=async(h,refresh)=>{if(refresh){ready.resolve();await renew.promise;}return h;};
 r.fetch=async url=>{assert.match(url,/\/laboral\/operacion$/);sent++;return {status:401}};
 const check=api.check();await ready.promise;
 v58Changes.rol(r);renew.resolve();await assert.rejects(check,{code:'SV_LABOR_SESSION'});
 assert.equal(sent,1);assert.equal(commands.length,0);
 assert.deepEqual(JSON.parse(storage.get(api.STORAGE_KEY)),[v58Meta]);
});
test('V4-58 cierre anterior al primer envío no deja referencia fantasma',async()=>{
 const {root:r,storage}=fixture(),api=r.SVLaborWriteRecovery;let calls=0;
 const result=api.execute(v58Meta,async()=>{calls++},()=>{});
 api.clear();await assert.rejects(result,{code:'SV_LABOR_SESSION'});
 assert.equal(calls,0);assert.equal(storage.size,0);assert.equal(api.restore(),null);
});
test('V4-58 base inválida retira el diagnóstico sin exponer el origen en el error',()=>{
 const {root:r,storage}=fixture(),api=r.SVLaborWriteRecovery,key=api.STORAGE_KEY;
 storage.set(key,JSON.stringify([v58Meta]));api.restore();
 r.fbDB={app:{options:{databaseURL:'datos-ficticios-privados'}}};
 assert.throws(()=>api.restore(),e=>e.code==='SV_LABOR_SESSION'&&!JSON.stringify(e).includes('datos-ficticios-privados'));
 assert.equal(api.state(),null);assert.equal(r.document.body.children.length,0);
 assert.deepEqual(JSON.parse(storage.get(key)),[v58Meta]);
});
