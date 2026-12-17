'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{createRequire}=require('node:module');
const {audit}=require('../scripts/qa/v4-secondary-domain-audit.cjs');
const Policy=require('../js/core/domain-read-policy'),{load}=require('./helpers/app-functions.cjs');
const Requests=require('../js/modules/public-catalog-requests');
test('V4-46 procesos es progreso embebido del cotizador; V4-47 tareas no tiene pantalla ni lector acreditados',()=>{
 const result=audit();assert.equal(result[0].processReader,true);
 for(const row of result){assert.equal(row.pagePresent,false);assert.equal(row.accepted,false);assert.ok(row.policy.modules.includes('ordentrabajo'));
  assert.equal(Policy.allows(row.domain,'tecnico',()=>false),false);assert.equal(Policy.allows(row.domain,'tecnico',m=>m==='ordentrabajo'),true);assert.equal(Policy.allows(row.domain,'distribuidora',()=>true),false);
 }
 assert.equal(result[1].status,'NO_IMPLEMENTED_READER_IDENTIFIED');
});
test('V4-37 cancelación y denegación SDK real del borrado anterior no informan éxito ni tocan otros dominios',async()=>{
 const attempts=[],notices=[];let confirm=false;
 const c={svConfirm:async()=>confirm,notify:m=>notices.push(m),_hide(){},fbDB:{},fbRef:(_db,p)=>p,AG_DATA:[{fbKey:'event',tipo:'interno'}],fbAuth:{currentUser:{uid:'u'}},currentUserUid:'u',currentRole:'admin',
 fbGet:async()=>({}),fbRunTransaction:async(p,fn)=>{assert.equal(fn({tipo:'interno'}),null);attempts.push(p);throw Object.assign(Error('PERMISSION_DENIED'),{code:'PERMISSION_DENIED'});}};c.window=c;vm.runInNewContext(fs.readFileSync('js/core/guarded-writes.js','utf8'),c);load(c,['agEliminarEvento']);
 await c.agEliminarEvento('event');assert.equal(attempts.length,0);confirm=true;await c.agEliminarEvento('event');await new Promise(setImmediate);
 assert.deepEqual(attempts,['sisventas/agenda/event']);assert.equal(notices.includes('Evento eliminado'),false);assert.match(notices.at(-1),/PERMISSION_DENIED/);
});
test('V4-49 proyección pública y solicitud conservan precio acordado y excluyen costo/proveedor/stock',async()=>{
 const writes=[],root={document:{},obtenerDolarReferenciaProducto:()=>({valor:1000}),fbRef:()=> 'root',fbUpdate:async(_r,p)=>writes.push(p)};
 vm.runInNewContext(fs.readFileSync(require.resolve('../js/modules/public-catalog-share'),'utf8'),{window:root,URL});
 const product={fbKey:'p',categoria:'COMPRAS PARAGUAY',catalogoVisible:true,ventaARS:100000,iva:0,nombre:'Ficticio',compra:60000,proveedores:[{nombre:'PRIVADO',password:'FICTICIO'}],stock:999};
 const before=structuredClone(product);await root.SVPublicCatalog.syncProduct(product);const published=JSON.parse(JSON.stringify(writes[0]['sv_catalogo_publico/p']));
 assert.equal(published.precioUSD,100);for(const key of ['compra','proveedores','stock'])assert.equal(Object.hasOwn(published,key),false);
 const request={lista:'Ficticia',contenido:JSON.stringify([{id:'p',nombre:'Ficticio',precioUSD:published.precioUSD,cantidad:2}])};
 const list=Requests.purchaseList(request,{0:{cantidad:3,precioUSD:999}},42);
 assert.equal(list.productos.p,3);assert.equal(list.comprasFinales.p.precioVentaUnitarioUSD,100);assert.deepEqual(product,before);
 assert.throws(()=>Requests.purchaseList({...request,contenido:JSON.stringify([{id:'p',precioUSD:100,cantidad:1},{id:'p',precioUSD:100,cantidad:2}])},{},42));
 await root.SVPublicCatalog.syncProduct({...product,catalogoVisible:false},product);assert.equal(writes[1]['sv_catalogo_publico/p'],null);assert.equal(writes[1]['sv_catalogo_publico_index/p'],null);
});
test('V4-50 dos usuarios sólo eliminan su lista y retiro de actor durante confirmación conserva origen',async()=>{
 const modulePath=require.resolve('../js/modules/paraguay-shopping-access'),writes=[],root={currentUserUid:'a',currentRole:'distribuidora',fbAuth:{currentUser:{uid:'a'}},fbDB:{},confirm:()=>true,fbRef:(_db,p)=>p,fbSet:async(p,v)=>writes.push([p,v])};
 const module={exports:{}};vm.runInNewContext(fs.readFileSync(modulePath,'utf8'),{window:root,module,require:createRequire(modulePath),URL});const remove=module.exports.removeShoppingList;
 await assert.rejects(remove('b','list','Ajena'),/permiso/);assert.equal(writes.length,0);
 assert.equal(await remove('a','list','Propia'),true);assert.deepEqual(writes,[['sv_listas_paraguay/a/list',null]]);
 root.currentUserUid='b';root.fbAuth.currentUser={uid:'b'};await assert.rejects(remove('a','list','Ajena'),/permiso/);await remove('b','list','Propia');assert.equal(writes[1][0],'sv_listas_paraguay/b/list');
 root.confirm=()=>{root.currentUserUid='c';return true;};await assert.rejects(remove('b','list','Propia'),/sesión/);assert.equal(writes.length,2);
});
