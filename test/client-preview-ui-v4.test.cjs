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
for(const change of [c=>c.currentRole='otro',c=>c.fbDB={},c=>c.fbAuth.currentUser=null,c=>c.tienePermiso=()=>false]){
 test('Retira respuesta tardía '+change,async t=>{
  const f=await fixture(t);const wait=f.click();change(f.c);await wait;
  assert.equal(f.calls.length,1);assert.deepEqual(f.messages,[]);assert.equal(f.el.disabled,false);
 });
}
