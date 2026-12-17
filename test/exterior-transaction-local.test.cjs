'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const {open}=require('./helpers/exterior-local-transaction.cjs');
const {put}=require('../cotizador/labor-guard');
const Binding=require('../js/core/product-picker-bindings');
function sample(file){
 const text=fs.readFileSync(require.resolve('./'+file+'.test.cjs'),'utf8');
 return vm.compileFunction(text.slice(0,text.indexOf("\ntest("))+"\nreturn fixture();",["require"])(require);
}
async function setup(t,cancel=false){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'oc-local-')),file=path.join(dir,'trial.db');
 const who={uid:cancel?'actor':'admin',claims:{uid:cancel?'actor':'admin',svAccessVersion:8}};
 let tree={},req;
 if(cancel){
  const f=await sample('v4-exterior-cancel-consumer');
  tree=f.tree;req={...f.input,kind:'cancel'};
 }else{
  const f=await sample('purchase-exterior-direct-wire');
  for(const [p,v] of f.values)if(!p.startsWith('sv_purchase_exterior_drafts/'))tree=put(tree,p.split('/'),v);
  const offer={active:true,expiresAt:Date.now()+3600000,item:{selection:{productKey:'P',offerKey:'choice'},code:'P',name:'Producto',quote:{amount:0.3,currency:'USD'}},
   detail:{providerKey:'pv',providerName:'Proveedor',method:'exterior',priceDate:'2026-12-17',converted:false,localReference:null,offerLink:null,offerCode:'PACK6'}};
  tree.fixtureOffers={P:{choice:offer}};
  const ref=Binding.exterior(offer.item,offer.detail),snapshot=structuredClone(f.args.input.snapshot);
  for(const k of ['offerKey','offerLink','offerCode','reference'])snapshot.rows[0][k]=ref[k];
  tree.sv_chat_roles={admin:{activo:true,rol:'admin'}};tree.sv_access_resets={admin:{version:8}};
  tree.sv_permisos={admin:{indiceVersion:2,indiceRevision:3,indiceModulos:{ordenes:true,balancecompra:true,detalle:true},acciones:{ventas:{corregirCosto:true}}}};
  req={operationId:'save_initial_001',kind:'draft',listKey:'L',revision:0,sourceRevision:2,snapshot};
 }
 const first=open(file,tree),second=open(file);
 t.after(()=>{first.close();second.close();fs.rmSync(dir,{recursive:true,force:true});});
 return {first,second,file,req,who,c:first.client(who,()=>true),d:second.client(who,()=>true)};
}
async function closeFixture(t){
 const x=await setup(t);
 (await x.c.prepare(x.req))();
 x.req={...x.req,kind:'close',operationId:'exterior_operation_001',revision:1};
 return x;
}
test('alta, revisión concurrente, cantidad decimal al reabrir y ACK desde otra conexión',async t=>{
 const {req,c,d,first,second}=await setup(t);
 const edit=structuredClone(req);edit.operationId='other';edit.snapshot.rows[0].qty=1.25;
 const a1=await c.prepare(req),a2=await d.prepare(edit);a2();const saved=second.load();
 a.throws(a1);a.deepEqual(first.load(),saved);a.equal(saved.sv_purchase_exterior_drafts.L.simulator.rows[0].qty,1.25);
 a.equal(await c.resolve(edit),'committed');a.equal(await c.resolve(req),'unknown');
 await a.rejects(c.resolve({...edit,revision:9}));
});
test('Finalizar una vez, comprobante durable y stock sin duplicar existentes',async t=>{
 const {req,c,d,first,file,who}=await closeFixture(t);
 const run=await c.prepare(req),rival=await d.prepare({...req,operationId:'exterior_operation_002'});
 run();const saved=first.load();
 a.equal(saved.sisventas.inventario_operativo.P.general,10);
 a.equal(saved.sisventas.compras_resumen.inventario_operativo.P.general,10);
 a.equal(Object.keys(saved.sisventas.ordenes).length,1);
 a.equal(saved.sv_purchase_pending[req.operationId],true);
 a.equal(saved.sv_client_accounts_config.ready,false);
 a.equal(saved.sisventas.ventas.S.pagos.old,123);
 a.throws(rival);a.throws(run);
 const restart=open(file);try{a.equal(await restart.client(who,()=>true).resolve(req),'committed');}finally{restart.close();}
 a.deepEqual(first.load(),saved);
});
for(const [p,v]of Object.entries({
 'fixtureOffers/P/choice/detail/offerCode':'PACK12','fixtureOffers/P/choice/detail/providerKey':'foreign',
 'fixtureOffers/P/choice/item/quote/amount':2,'fixtureOffers/P/choice/active':false,
 'sisventas/proveedores/pv/activo':false,'sisventas/inventario_operativo/P/general':13,
 'sv_purchase_exterior_drafts/L/revision':2,'sv_access_resets/admin/required':true,
 'sisventas/ordenes/other':{listaMaterialesId:'L'}
}))test('cambio antes del compromiso conserva concurrente '+p,async t=>{
 const {first,second,c,req}=await closeFixture(t),run=await c.prepare(req);
 second.edit(p,v);const before=second.load();a.throws(run);a.deepEqual(first.load(),before);
});
for(const path of ['active','detail/offerCode','item/quote/currency','detail/providerKey','expiresAt'])test('verificación previa '+path,async t=>{
 const {first,c,req}=await closeFixture(t);
 first.edit('fixtureOffers/P/choice/'+path,path==='active'?false:path==='expiresAt'?1:'foreign');
 const before=first.load();await a.rejects(async()=>{(await c.prepare(req))();});a.deepEqual(first.load(),before);
});
for(const linked of [true,false])test('cancelar con orden intercalada de misma lista '+linked,async t=>{
 const {c,d,req,first,second}=await setup(t,true),run=await c.prepare(req);
 second.edit('sisventas/ordenes/new',{listaMaterialesId:linked?'list':'other'});
 const before=second.load();
 if(linked){a.throws(run);a.equal(await d.resolve(req),'unknown');a.deepEqual(first.load(),before);}
 else{run();a.equal(await d.resolve(req),'committed');a.deepEqual(first.load().sisventas.ordenes,before.sisventas.ordenes);a.throws(run);}
});test('reabrir dos revisiones, cantidad cero explícita y rechazo de edición sobre base anterior',async t=>{
 const {c,d,req,first}=await setup(t);
 (await c.prepare(req))();
 const edit=structuredClone(req);edit.operationId='save_edit_02';edit.revision=1;edit.snapshot.rows[0].qty=0;
 (await d.prepare(edit))();
 const state=first.load(),draft=state.sv_purchase_exterior_drafts.L;
 a.equal(draft.revision,2);a.equal(draft.simulator.rows[0].qty,0);
 await a.rejects(c.prepare({...edit,operationId:'stale_edit'}));
 a.deepEqual(first.load(),state);
});
test('si falla el registro terminal tras escribir negocio, SQLite revierte ambas partes',async t=>{
 const {req,c,first,file}=await closeFixture(t),run=await c.prepare(req),before=first.load();
 const db=new (require('node:sqlite').DatabaseSync)(file);
 try{db.exec("CREATE TRIGGER stop BEFORE INSERT ON terminal BEGIN SELECT RAISE(ABORT,'terminal unavailable'); END;");}finally{db.close();}
 a.throws(run,/terminal unavailable/);a.deepEqual(first.load(),before);a.equal(await c.resolve(req),'unknown');
});
test('retiro de sesión entre lectura y aplicación bloquea el cierre y el acuse',async t=>{
 const {req,first,who}=await closeFixture(t);
 let active=true;const owner=first.client(who,()=>active),run=await owner.prepare(req),before=first.load();
 active=false;a.throws(run);await a.rejects(owner.resolve(req));a.deepEqual(first.load(),before);
});
for(const cancelFirst of [true,false])test('Finalizar y cancelar el mismo borrador con dos conexiones, cancelar primero '+cancelFirst,async t=>{
 const {req,c,d,first,second}=await closeFixture(t),list=first.load().sisventas.listas_materiales.L;
 const Graph=require('../cotizador/sale-delete-target-index'),before=first.load();
 const graph=await Graph.prepare(Object.fromEntries(Graph.roots.map(p=>[p,p.split('/').reduce((o,k)=>o?.[k],before)??null])),{generation:'race-finalize'});
 for(const [p,v] of Object.entries(graph.patch))first.edit(p,v);
 const cancel={kind:'cancel',operationId:'cancel_same_001',listKey:'L',expectedHashes:{L:require('../js/core/stock-model-digest').sourceDigest(list)},expectedRevision:1,expectedSourceRevision:2};
 const save=await c.prepare(req),discard=await d.prepare(cancel);
 const [win,lose]=cancelFirst?[discard,save]:[save,discard];
 win();const after=first.load();a.throws(lose);a.deepEqual(second.load(),after);
 a.equal(await c.resolve(req),cancelFirst?'unknown':'committed');
 a.equal(await d.resolve(cancel),cancelFirst?'committed':'unknown');
 a.equal(Object.keys(after.sisventas.ordenes||{}).length,cancelFirst?0:1);
 a.equal(after.sisventas.listas_materiales.L.estado==='cancelada',cancelFirst);
});
