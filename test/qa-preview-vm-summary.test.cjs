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
 const results=[],forbidden=[];const c={eliminarCliente:()=>forbidden.push('delete'),svConfirm:()=>forbidden.push('confirm'),clientesData:[principal],clientesUnificadosIndice:{},clientesUnificadosData:{},_clientesGruposCache:[{raiz:principal,miembros:[principal]}],
  _clientesGruposAbiertos:new Set(),_clientesLimiteVista:80,_clientesCacheVersion:1,reconstruirCacheClientes(){},
  document:{getElementById:id=>id==='cli-tbody'?tbody:null,querySelector:()=>null},_clienteCategoriaSede:()=>"",escapeHTML:String,clienteTelefono:()=>'',_svBusquedaListaTerminar(){},
  currentUserUid:actor.uid,fbAuth:{currentUser:{uid:actor.uid}},currentRole:'admin',esAdmin:()=>c.currentRole==='admin',
  fbDB:{app:{options:{databaseURL:'https://example.invalid'}}},tienePermiso:k=>k==='clientes.eliminar',navigator:{onLine:true},
  svAlert:m=>messages.push(String(m)),SVClientDeletePreviewV4:{preview:async data=>{
    const input=JSON.parse(JSON.stringify(data));calls.push(input);const result=await port.preview(input);results.push(result);return result;
  }}};
 c.window=c;
 load(c,['obtenerEstructuraClientePorLegacy','renderTablaClientes','svCapturarContextoOperacion','revisarImpactoCliente']);
 const render=()=>{c.renderTablaClientes('');return tbody.innerHTML;};
 const el={dataset:{cid:'old'},isConnected:true};
 t.after(()=>db.close());
 return {results,forbidden,c,render,el,calls,messages,db,state,click:()=>c.revisarImpactoCliente(el)};
}

async function check(t,extra){
 const f=await fixture(t);
 const put=(key,val)=>f.db.prepare('INSERT OR REPLACE INTO originals VALUES(?,?)').run('sisventas/'+key,JSON.stringify(val));
 put('clientes/old',{nombre:'Demo',activo:true,activoRevision:2});
 put('ventas/v2',{clienteKey:'old',monedaOperativa:'ARS',total:100.09});
 put('pagos/p2',{ventaKey:'v2',moneda:'ARS',monto:0.09});
 put('pagos/p3',{ventaKey:'v2',moneda:'ARS',monto:10.03});
 put('pagos/p4',{ventaKey:'v2',moneda:'ARS',monto:8.05,estado:'anulado'});
 put('presupuestos/b2',{clienteKey:'old',total:44});
 put('ventas/secretSale',{clienteKey:'other',total:98765});
 put('pagos/secretPay',{ventaKey:'secretSale',monto:98765});
 if(extra)extra(put);
 const before=f.state(),html=f.render();
 assert.equal((html.match(/revisarImpactoCliente\(this\)/g)||[]).length,1);
 const deleteButtons=x=>x.split('<button').filter(b=>b.split('</button>')[0].includes('eliminarCliente(this)')).map(b=>b.split('</button>')[0]);
 const previous=deleteButtons(html);
 await f.click();
 assert.deepEqual(f.calls,[{clientKey:'old'}]);assert.deepEqual(f.forbidden,[]);
 assert.deepEqual(f.state(),before);assert.deepEqual(deleteButtons(f.render()),previous);
 assert.equal(f.messages.length,1);assert.equal(f.results.length,1);
 const r=f.results[0],text=f.messages[0];
 assert.equal(r.readOnly,true);assert.doesNotMatch(text,/secret|98765|other/i);
 for(const k of ['operationId','patch','canDelete','preconditions'])assert.equal(Object.hasOwn(r,k),false);
 return {r,text};
}
test('Importes en centavos y cantidades exactas hasta la alerta de Clientes',async t=>{
 const {r,text}=await check(t);
 assert.deepEqual(r.blocks,[]);
 assert.deepEqual(r.summary,{ventas:{count:2,arsCents:12509},pagos:{count:3,arsCents:3512},anulados:{count:1,arsCents:805}});
 assert.equal(text,['Solo consulta. No se eliminará ningún registro.','Ventas: 2 · ARS 125,09','Pagos: 3 · ARS 35,12','Pagos anulados: 1 · ARS 8,05','Presupuestos: 2','Órdenes de trabajo: 1','Remitos: 0','Órdenes de compra: 0','Grupos de cobro: 0'].join('\n'));
});
test('Remito de cabecera compartida excluido y sin cifras en la alerta',async t=>{
 const {r,text}=await check(t,put=>{
  put('ordenes_trabajo/ot',{ventaKey:'v',remitosEntrega:{doc:{id:'doc',items:[{ventaKey:'v'}]}}});
  put('remitos/doc',{operationId:'doc',ventaKey:'v',ventaFbKey:'secretSale'});
 });
 assert.equal(r.docs.remitos,0);assert.equal(r.shared.remitos,1);assert.match(text,/compartidos/);assert.doesNotMatch(text,/ARS|125,09|35,12/);
});
test('Nuevo pago inverso fuera de cabecera impide exponer totales',async t=>{
 const {r,text}=await check(t,put=>{
  put('pagos/p',{ventaKey:'v',monto:25,grupoPago:'batch'});
  put('cobros_grupos/batch',{pagoKeys:{p:true},cantidadImputaciones:1,monto:25});
  put('pagos/secretPay',{ventaKey:'secretSale',monto:98765,grupoPago:'batch'});
 });
 assert.equal(r.amountsVerified,false);assert.ok(r.shared.grupos||r.ambiguous.grupos);
 assert.match(text,/compartidos|revisión/);assert.doesNotMatch(text,/ARS|125,09|35,12/);
});
