'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {load}=require('./helpers/app-functions.cjs');
const {DatabaseSync}=require('node:sqlite');
const {actor,scope,seed}=require('./helpers/client-delete-sqlite.cjs');
const {bridge}=require('./helpers/client-delete-bridge.cjs');

async function fixture(t){
 const db=new DatabaseSync(':memory:');
 await seed(db);
 const port=bridge({db,current:()=>({actor,databaseId:scope.databaseId,cutId:scope.cutId,epoch:1})});
 const state=()=>['originals','derived','requests','receipts'].map(table=>db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all());
 const principal={fbKey:'old',nombre:'Demo'},tbody={},messages=[],calls=[];
 const c={clientesData:[principal],clientesUnificadosIndice:{},clientesUnificadosData:{},_clientesGruposCache:[{raiz:principal,miembros:[principal]}],
  _clientesGruposAbiertos:new Set(),_clientesLimiteVista:80,_clientesCacheVersion:1,reconstruirCacheClientes(){},
  document:{getElementById:id=>id==='cli-tbody'?tbody:null,querySelector:()=>null},_clienteCategoriaSede:()=>"",escapeHTML:String,clienteTelefono:()=>'',_svBusquedaListaTerminar(){},
  currentUserUid:'u',fbAuth:{currentUser:{uid:'u'}},currentRole:'admin',esAdmin:()=>c.currentRole==='admin',
  fbDB:{app:{options:{databaseURL:'https://example.invalid'}}},tienePermiso:k=>k==='clientes.eliminar',navigator:{onLine:true},
  svAlert:m=>messages.push(String(m)),SVClientDeletePreviewV4:{preview:async data=>{
    const input=JSON.parse(JSON.stringify(data));calls.push(input);return port.preview(input);
  }}};
 c.window=c;
 load(c,['obtenerEstructuraClientePorLegacy','renderTablaClientes','svCapturarContextoOperacion','revisarImpactoCliente']);
 const render=()=>{c.renderTablaClientes('');return tbody.innerHTML;};
 const el={dataset:{cid:'old'},isConnected:true};
 t.after(()=>db.close());
 return {c,render,el,calls,messages,db,state,click:()=>c.revisarImpactoCliente(el)};
}

test('Vista de administrador y consulta SQLite sin preparar ni modificar registros',async t=>{
 const f=await fixture(t),before=f.state();
 assert.match(f.render(),/revisarImpactoCliente\(this\)/);
 await Promise.all([f.click(),f.click()]);
 assert.deepEqual(f.calls,[{clientKey:'old'}]);
 assert.match(f.messages[0],/Ventas: 1 · ARS 25,00\nPagos: 1 · ARS 25,00/);
 assert.match(f.messages[0],/Órdenes de trabajo: 1/);
 assert.deepEqual(f.state(),before);
 f.c.currentRole='administrativo';assert.doesNotMatch(f.render(),/revisarImpactoCliente/);await f.click();
 f.c.currentRole='admin';delete f.c.SVClientDeletePreviewV4;
 assert.doesNotMatch(f.render(),/revisarImpactoCliente/);await f.click();assert.equal(f.calls.length,1);
});
test('Grupo compartido real exige revisión sin exponer cifras ni claves',async t=>{
 const f=await fixture(t);
 const put=(key,val)=>f.db.prepare('INSERT OR REPLACE INTO originals VALUES(?,?)').run('sisventas/'+key,JSON.stringify(val));
 put('ventas/secretSale',{clienteKey:'other',total:999});
 put('pagos/p',{ventaKey:'v',monto:25,grupoPago:'privateGroup'});
 put('pagos/third',{ventaKey:'secretSale',monto:999,grupoPago:'privateGroup'});
 put('cobros_grupos/privateGroup',{pagoKeys:{p:true,third:true},cantidadImputaciones:2,monto:1024});
 const before=f.state();await f.click();
 assert.match(f.messages[0],/compartidos/);assert.doesNotMatch(f.messages[0],/ARS|999|privateGroup|secretSale/);
 assert.deepEqual(f.state(),before);
});
test('Desconexión, bloqueo y resumen incompleto no ofrecen totales',async t=>{
 const f=await fixture(t);f.c.navigator.onLine=false;await f.click();
 assert.equal(f.calls.length,0);assert.match(f.messages[0],/Sin conexión/);
 f.c.navigator.onLine=true;
 const p=f.c.SVClientDeletePreviewV4,read=p.preview;
 for(const delta of [{blocks:['private']},{amountsVerified:false},{summary:{ventas:{count:1,arsCents:null}}},{ambiguous:{ventas:1}}]){
  p.preview=async x=>({...await read(x),...delta});await f.click();assert.match(f.messages.at(-1),/revisión/);
 }
 p.preview=async()=>{throw Error('private');};await f.click();assert.match(f.messages.at(-1),/conexión/);
 assert.doesNotMatch(f.messages.join(''),/ARS|private/);
});
for(const change of [c=>c.currentRole='otro',c=>c.fbDB={},c=>c.fbAuth.currentUser=null,c=>c.tienePermiso=()=>false,
 c=>c.SVClientDeletePreviewV4.preview=()=>{throw Error('reemplazado');}]){
 test('Retira respuesta tardía '+change,async t=>{
  const f=await fixture(t);const wait=f.click();change(f.c);await wait;
  assert.equal(f.calls.length,1);assert.deepEqual(f.messages,[]);assert.equal(f.el.disabled,false);
 });
}

function realDialog(c){
 const events=new EventTarget(),frames=new Map();
 let id=0;
 function element(){
  return {children:[],appendChild(node){this.children.push(node);},remove(){this.removed=true;},
   setAttribute(){},focus(){},textContent:''};
 }
 Object.assign(c.document,{body:element(),querySelectorAll:()=>[],addEventListener:events.addEventListener.bind(events),
  removeEventListener:events.removeEventListener.bind(events),createElement:element});
 Object.assign(c,{_svDialogoCola:Promise.resolve(),svSincronizarPilaModales(){},setTimeout,
  requestAnimationFrame(fn){frames.set(++id,fn);return id;},cancelAnimationFrame(key){frames.delete(key);}});
 load(c,['svAlert','svDialogoSistema','_svCrearDialogoSistema']);
 return {events,frames,tick(){for(const [k,fn] of [...frames]){frames.delete(k);fn();}}};
}
for(const [event,change] of [
 ['sisventas:permissions-changed',c=>c.tienePermiso=()=>false],
 ['sisventas:role-changed',c=>c.currentRole='otro'],
 ['sisventas:session-ended',c=>c.fbAuth.currentUser=null],
 ['frame',c=>c.fbDB={}],
 ['offline',c=>c.navigator.onLine=false]
]){
 test('Importes retirados del aviso abierto · '+event,async t=>{
  const f=await fixture(t),c=f.c,ui=realDialog(c),before=f.state();
  const wait=f.click();
  await new Promise(resolve=>setImmediate(resolve));
  const panel=c.document.body.children[0].children[0],message=panel.children[1];
  assert.match(message.textContent,/ARS 25,00/);
  change(c);
  if(event==='frame')ui.tick();else ui.events.dispatchEvent(new Event(event));
  assert.doesNotMatch(message.textContent,/ARS|25,00/);
  assert.match(message.textContent,/vigente|Sin conexión/);
  c.navigator.onLine=true;ui.tick();assert.doesNotMatch(message.textContent,/ARS/);
  panel.children[2].children[0].onclick();await wait;
  assert.equal(ui.frames.size,0);assert.equal(f.calls.length,1);assert.deepEqual(f.state(),before);
  await Promise.resolve();
  const other=c.svAlert('Otro aviso');await new Promise(resolve=>setImmediate(resolve));
  const unrelated=c.document.body.children[1].children[0];
  ui.events.dispatchEvent(new Event('sisventas:session-ended'));
  assert.equal(unrelated.children[1].textContent,'Otro aviso');
  unrelated.children[2].children[0].onclick();await other;
 });
}
