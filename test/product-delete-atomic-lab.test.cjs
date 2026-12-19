'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {load}=require('./helpers/app-functions.cjs'),{open}=require('./helpers/product-atomic-lab.cjs');
const {webcrypto,randomUUID}=require('node:crypto');
function fixture(t){
 const auth={uid:'u',authUid:'u',active:true,sessionId:'one',database:'example',role:'administrativo',revision:3,
  modules:{productos:true},actions:{productos:{eliminar:true}}};
 const products={p:{codigo:'P',precio:10,foto:'foto-ficticia'},q:{codigo:'Q',precio:20},otro:{codigo:'R',foto:'foto-ajena'}};
 const store=open({kind:'v4-fictional',products,authority:()=>auth});t.after(()=>store.close());
 function operator(hooks={}){
  const messages=[],confirmed=[],sync=[],legacy=[];
  const c={crypto:webcrypto,fbDB:{},fbAuth:{currentUser:{uid:'u'}},currentUserUid:'u',currentRole:'administrativo',
   PERMISOS_ROLES:{administrativo:{indiceRevision:3}},tienePermiso:k=>k==='productos.eliminar',svPuedeLeerDominio:()=>false,
   fbRemove:()=>legacy.push('remove'),fbUpdate:()=>legacy.push('update'),fbRef:(_,path)=>path,
   FB_PATHS:{productos:'sisventas/productos'},svConfirm:async m=>{confirmed.push(m);return true;},notify:m=>messages.push(m),
   document:{getElementById:()=>null,querySelectorAll:()=>[{value:'p'},{value:'q'}]},
   _actualizadorSesionPrecios:{candidatos:[],fallos:[],procesados:{}},sincronizarActualizadorTrasEliminarProductos:ids=>sync.push([...ids])};
  c.window=c;
  const connection=store.connect(c,hooks);
  c.prodData={p:connection.load('p'),q:connection.load('q')};
  c.SVProductDeleteAtomic=connection.port;
  load(c,['capturarContextoEliminarProducto','contextoEliminarProductoVigente','ventasCargadasParaAdvertenciaProducto','eliminarProductoPorId','eliminarProductosNoDisponiblesActualizador']);
  t.after(()=>a.deepEqual(legacy,[]));
  return {c,messages,confirmed,sync,one:()=>c.eliminarProductoPorId('p',false),batch:()=>c.eliminarProductosNoDisponiblesActualizador()};
 }
 return {store,products,auth,operator};
}
test('lote SQL de la pantalla sólo transmite claves, revisiones y huellas',async t=>{
 const {store,operator,products}=fixture(t);
 const op=operator({beforeCommit:cmd=>{a.doesNotMatch(JSON.stringify(cmd),/foto|precio|otro/);a.equal(cmd.expected.length,2);}});
 await op.batch();a.equal(op.confirmed.length,2);a.deepEqual(op.sync,[['p','q']]);
 a.equal(store.count(),1);a.equal(store.get('p'),undefined);a.equal(store.get('q'),undefined);a.deepEqual(store.get('otro'),products.otro);
});
for(const race of ['edicion','ABA','permiso','revision','sesion','referencia','retiro','base']){
 test('rollback integral ante '+race,async t=>{
  const {store,operator,products,auth}=fixture(t);
  const op=operator({beforeCommit(){
   if(race==='edicion')store.put('q',{precio:50});
   if(race==='ABA'){store.put('q',{precio:50});store.put('q',products.q);}
   if(race==='permiso')auth.actions.productos.eliminar=false;
   if(race==='revision')auth.revision++;
   if(race==='sesion')auth.sessionId='nueva';
   if(race==='referencia')store.protect('q');
   if(race==='retiro')delete op.c.SVProductDeleteAtomic;
   if(race==='base')op.c.fbDB={};
  }});
  await op.batch();a.equal(op.sync.length,0);a.equal(store.count(),0);
  a.deepEqual(store.get('p'),products.p);a.deepEqual(store.get('q'),race==='edicion'?{precio:50}:products.q);
 });
}
test('dos operadores superpuestos tienen un solo ganador',async t=>{
 const {store,operator,products}=fixture(t),other=operator();
 const op=operator({beforeCommit:async()=>a.equal(await other.one(),true)});
 await op.batch();a.equal(store.count(),1);a.equal(store.get('p'),undefined);a.deepEqual(store.get('q'),products.q);a.equal(op.sync.length,0);
});
test('consulta de acuse perdido sin volver a borrar',async t=>{
 const {store,operator,products}=fixture(t);let id;
 const op=operator({afterCommit:k=>{id=k;throw Error('acuse perdido');}});
 a.equal(await op.one(),false);a.ok(op.c.prodData.p);a.equal(store.count(),1);
 store.put('p',products.p);
 a.equal(op.c.SVProductDeleteAtomic.resolve(id).committed,true);
 a.deepEqual(store.get('p'),products.p);a.equal(store.count(),1);
});
test('misma operación no borra un reemplazo ni admite otra intención',async t=>{
 const {store,operator,products}=fixture(t),{c}=operator();
 const cmd={operationId:randomUUID(),current:()=>true,products:[c.prodData.p],batch:false};
 const send=c.SVProductDeleteAtomic.transactProducts;
 a.ok((await send(cmd)).committed);store.put('p',products.p);
 a.ok((await send(cmd)).committed);a.equal(store.count(),1);a.deepEqual(store.get('p'),products.p);
 await a.rejects(send({...cmd,products:[c.prodData.q]}));a.deepEqual(store.get('q'),products.q);
});
for(const changed of [false,true])test('contrato SDK individual puntual con revalidación '+changed,async t=>{
 const {operator,products}=fixture(t),op=operator({direct:true});let calls=0;
 op.c.fbRunTransaction=async(path,apply,opts)=>{
  calls++;a.equal(path,'sisventas/productos/p');a.equal(opts.applyLocally,false);
  a.equal(apply(products.p),null);
  const decision=apply(changed?{...products.p,precio:40}:products.p);
  a.equal(decision,changed?undefined:null);return {committed:decision===null};
 };
 a.equal(await op.one(),!changed);a.equal(calls,1);a.equal(!!op.c.prodData.p,changed);
});
