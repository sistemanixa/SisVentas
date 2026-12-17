'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {load}=require('./helpers/app-functions.cjs');
const read=name=>fs.readFileSync(require.resolve('../js/modules/'+name),'utf8');
const products=[{fbKey:'a',nombre:'Exento',iva:0,precio:100,stock:900},{fbKey:'b',nombre:'Reducido',iva:10.5,precio:100,stock:999}];
function actor(){
 const user={uid:'a'},db={},inventory={a:{general:0,stockFlowRevision:1}},role='distribuidora';
 return {currentUser:'A',currentUserUid:'a',currentUserEmail:'',currentRole:role,fbDB:db,fbAuth:{currentUser:user},PERMISOS_ROLES:{[role]:{indiceRevision:1}},
  SVInventoryBalanceConsumers:require('../js/core/inventory-balance-consumers.v1'),svPuedeLeerDominio:d=>d==='ordenes',
  SisVentasCompras:{state:{inventory,started:true,loaded:{inventario_operativo:true},readContext:{user,db,role,uid:'a',revision:1,sessionEpoch:0}}}};
}
function cart(){
 const document=require('./helpers/exterior-tabs-dom.cjs').createDocument(),create=document.createElement.bind(document),writes=[];
 const box=create('div');box.id='catalogo-carrito';document.body.appendChild(box);
 document.createElement=tag=>{const node=create(tag);node.replaceChildren=(...children)=>{for(const child of [...node.children])child.remove();node.textContent='';node.append(...children)};node.showModal=()=>node.open=true;node.close=()=>node.open=false;return node;};
 const c={...actor(),document,catalogoCarrito:new Map([['a',2],['b',1]]),catalogoProductoActualFbKey:'a',prodData:structuredClone(products),
  actualizarContadorProductoCatalogo(){},precioVentaCanonicoProducto:p=>({precioARS:p.precio}),escapeHTML:String,importeComprobanteVenta:String,
  tienePermiso:k=>k==='catalogo.solicitarPresupuesto',notify(){},reservarSiguientePptoId:async()=>'PP-FICT',fbGuardarPresupuesto:async r=>writes.push(r),fbSet:assert.fail,fbUpdate:assert.fail};
 c.window=c;
 load(c,['svCapturarContextoOperacion','categoriaProductoCatalogo','productosVisiblesCatalogo','alicuotaIvaProducto','stockOperativoProducto','_redondearPrecioActual','resumenCarritoCatalogo','renderCarritoCatalogo','restarCarritoCatalogo','cambiarCantidadCarritoCatalogo']);
 vm.runInContext(read('catalog-cart-review'),c);
 return {c,writes,box};
}
test('48 · carrito interno y revisión usan la misma base e IVA por producto',async()=>{
 const {c,box,writes}=cart();c.renderCarritoCatalogo();assert.match(box.innerHTML,/310.5/);
 await c.enviarSeleccionCatalogoRevision('Prueba','');assert.equal(writes.length,1);
 assert.deepEqual([writes[0].subtotal,writes[0].iva,writes[0].total],[300,10.5,310.5]);
 assert.deepEqual(Array.from(writes[0].items,i=>i.iva),[0,10.5]);assert.equal(c.catalogoCarrito.size,0);
});
test('48 · saldo operativo 0 y desconocido, cancelar deja catálogo y stock intactos',()=>{
 const {c}=cart(),before=structuredClone(c.SisVentasCompras.state.inventory);
 assert.deepEqual(c.prodData.map(p=>c.stockOperativoProducto(p).general),[0,null]);
 c.abrirSeleccionCatalogo();const d=c.document.getElementById('catalogo-seleccion-dialog');
 const labels=d.querySelectorAll('span').map(e=>e.textContent).join(' ');
 assert.match(labels,/Exento.*Disponible: 0/);assert.match(labels,/Reducido.*Disponible: —/);assert.doesNotMatch(labels,/900|999/);
 d.querySelectorAll('button').find(e=>e.textContent==='Cerrar').onclick();
 assert.deepEqual(c.SisVentasCompras.state.inventory,before);assert.deepEqual(c.prodData,products);assert.equal(c.catalogoCarrito.size,2);
});
for(const change of ['cuenta','base','selección','permiso','precio'])test('48 · cambio de '+change+' al numerar no envía el borrador',async()=>{
 const {c,writes}=cart(),wait=Promise.withResolvers();c.reservarSiguientePptoId=()=>wait.promise;
 const task=c.enviarSeleccionCatalogoRevision('A','');
 if(change==='cuenta')c.currentUserUid='b';if(change==='base')c.fbDB={};if(change==='selección')c.catalogoCarrito.set('a',3);
 if(change==='permiso')c.tienePermiso=()=>false;if(change==='precio')c.prodData[1].precio=500;
 wait.resolve('PP-FICT');await assert.rejects(task);assert.equal(writes.length,0);assert.equal(c.catalogoCarrito.size,2);
});
test('48 · acuse tardío no vacía lo agregado durante el envío',async()=>{
 const {c}=cart(),started=Promise.withResolvers(),ack=Promise.withResolvers();
 c.fbGuardarPresupuesto=()=>{started.resolve();return ack.promise};
 const task=c.enviarSeleccionCatalogoRevision('A','');await started.promise;c.catalogoCarrito.set('a',4);ack.resolve();await task;
 assert.equal(c.catalogoCarrito.get('a'),4);
});
test('49 · retirar una oferta no permite usarla y no modifica el precio acordado',()=>{
 const {quote}=require('../js/catalog-promotions'),{purchaseList}=require('../js/modules/public-catalog-requests'),{project}=require('../js/modules/public-catalog-share');
 const p=project({...products[0],categoria:'COMPRAS PARAGUAY',compra:70000,ventaARS:100000},1000);
 assert.equal(p.precioUSD,100);assert.equal('compra' in p||'stock' in p,false);
 const rows=[{...p,id:'a',cantidad:2}],offers={a:{activa:true,porcentaje:10,codigo:'OFERTA',inicio:Date.now()-1,fin:Date.now()+86400000,alcance:'pedido'}};
 const contenido=JSON.stringify(quote(rows,offers,'OFERTA'));offers.a.activa=false;assert.throws(()=>quote(rows,offers,'OFERTA'));
 const list=purchaseList({lista:'Demo',contenido},null,Date.now());assert.equal(list.comprasFinales.a.precioVentaUnitarioUSD,90);assert.equal(list.productos.a,2);
});
test('49 · solicitud excedida no se convierte en lista recortada',()=>{
 const {purchaseList}=require('../js/modules/public-catalog-requests');
 const contenido=JSON.stringify(Array.from({length:41},(_,i)=>({id:'p'+i,cantidad:1,precioUSD:5})));
 assert.throws(()=>purchaseList({lista:'Demo',contenido},null,Date.now()));
});
function portal(){
 const {createDocument,Element}=require('./helpers/exterior-tabs-dom.cjs'),document=createDocument(),paths=[],writes=[],feeds=new Map();
 class Dom extends Element{
  querySelector(selector){
   if(selector.includes(' > ')){const [parent,child]=selector.split(' > ');return super.querySelector(parent)?.children.find(n=>n.matches(child))||null}
   if(selector.includes(' ')){const [parent,child]=selector.split(' ');return super.querySelector(parent)?.querySelector(child)||null}
   return super.querySelector(selector);
  }
  replaceChildren(...args){this.textContent='';this.append(...args)}
  before(node){this.parentElement.insertBefore(node,this)}
  replaceWith(node){this.before(node);this.remove()}
 }
 document.createElement=tag=>new Dom(tag,document);document.createComment=()=>new Dom('mark',document);
 const root={...actor(),document,console,structuredClone,URL,CustomEvent,AbortSignal,Intl,SVDistribuidoraMoney:require('../js/core/distribuidora-money'),
  fbRef:(db,path)=>path,fbGet:async path=>{paths.push(path);return {val:()=>({rol:'distribuidora',activo:true}),exists:()=>false}},
  fbOnValue:(path,fn)=>{paths.push(path);feeds.set(path,fn);return ()=>feeds.delete(path)},
  fbServerTimestamp:()=>({'.sv':'timestamp'}),fbQuery:p=>p,fbOrderByChild:String,fbEqualTo:String,fbPush:()=>({key:'generated'}),
  fbUpdate:async(_,patch)=>writes.push(patch),fbSet:async(p,v)=>writes.push({[p]:v}),notify(){},confirm:()=>true,permisoModulo:()=>false,SVDistribuidora:{allowed:()=>true}};
 root.window=root;vm.createContext(root);
 return {root,document,paths,writes,feeds,feed:(p,v)=>feeds.get(p)({val:()=>structuredClone(v)}),run:name=>vm.runInContext(read(name),root)};
}
test('50 · portal virtual separa dos titulares y no reutiliza el acceso de la base anterior',async()=>{
 const f=portal(),{root,paths}=f;f.run('paraguay-shopping-access');
 const open=()=>root.SVParaguayPortal.open('Operador',{ownerUid:'ajeno'});
 await open();assert.deepEqual(paths.filter(p=>p.startsWith('sv_listas_paraguay/')),['sv_listas_paraguay/a']);
 const first=f.feeds.get('sv_listas_paraguay/a');
 root.fbAuth.currentUser={uid:'b'};root.currentUserUid='b';await open();
 assert.deepEqual(paths.filter(p=>p.startsWith('sv_listas_paraguay/')),['sv_listas_paraguay/a','sv_listas_paraguay/b']);
 first({val:()=>assert.fail('Llegó una lista de A a B')});
 root.fbDB={};f.feeds.get('sv_listas_paraguay/b')({val:()=>assert.fail('Respuesta de la base anterior')});
 assert.deepEqual(f.writes,[]);
});
for(const why of ['base','rol','sesión','cancelar','vigente'])test('50 · baja de lista propia · '+why,async()=>{
 const f=portal(),{root}=f;f.run('paraguay-shopping-access');
 root.confirm=()=>{if(why==='base')root.fbDB={};if(why==='rol')root.PERMISOS_ROLES.distribuidora.indiceRevision++;if(why==='sesión')root.fbAuth.currentUser={uid:'b'};return why!=='cancelar'};
 const result=root.SVParaguayPortal.removeList('a','lista','Local');
 if(why==='vigente'||why==='cancelar')assert.equal(await result,why==='vigente');else await assert.rejects(result);
 assert.deepEqual(f.writes,why==='vigente'?[{'sv_listas_paraguay/a/lista':null}]:[]);
});
for(const change of ['doble','retirada','atendida','editada','base'])test('49 · atender con lectura pendiente · '+change,async()=>{
 const f=portal(),{root,document}=f;f.run('public-catalog-requests');
 root.SVCatalogRequests.mount(document.body);
 const req={lista:'Local',nombre:'Prueba',creadaEn:Date.now(),contenido:JSON.stringify([{nombre:'Producto',id:'p',precioUSD:15,cantidad:2}])};
 const host=document.getElementById('public-catalog-requests'),call=()=>host.onclick({target:host.querySelector('[data-status]')});
 const gate=Promise.withResolvers();
 root.fbGet=async path=>path.startsWith('sv_listas_paraguay/')?gate.promise:{val:()=>null};
 f.feed('sv_catalogo_solicitudes',{q:req});const a=call();
 f.feed('sv_catalogo_solicitudes',{q:req});const b=change==='doble'?call():null;
 if(change==='retirada')f.feed('sv_catalogo_solicitudes_eliminacion',{q:{uid:'b'}});
 if(change==='atendida')f.feed('sv_catalogo_solicitudes_estado',{q:'atendida'});
 if(change==='editada')f.feed('sv_catalogo_solicitudes_edicion',{q:{0:{cantidad:5}}});
 if(change==='base')root.fbDB={};
 gate.resolve({exists:()=>false});await Promise.all([a,b]);assert.equal(f.writes.length,change==='doble'?1:0);
 if(change==='doble'){
  const patch=f.writes[0];assert.equal(patch['sv_listas_paraguay/a/solicitud_q'].productos.p,2);
  assert.equal(patch.sv_catalogo_solicitudes_estado,undefined);assert.equal(patch['sv_catalogo_solicitudes_estado/q'],'atendida');
  assert.equal(patch['sv_catalogo_solicitudes_atencion/q'].uid,'a');assert.equal(Object.keys(patch).length,3);
 }
});
async function editor(){
 const f=portal(),{root,document}=f;
 f.run('distribuidora-access');const boot=root.SVDistribuidora.start();f.feed('sv_distribuidora_permisos',{editar:true,detalle:true});await boot;
 const form=document.createElement('section');form.id='prod-form-view';
 form.innerHTML='<select id="pf-categoria"></select><input id="pf-es-mano-obra"><input id="pf-nombre">';document.body.appendChild(form);
 root.abrirFormProducto=()=>{};root.prodData=[{fbKey:'other'}];
 const product={fbKey:'p',nombre:'Original',categoria:'COMPRAS PARAGUAY',activo:true};
 root.SVDistribuidora.edit('p',product);assert.equal(root.SVDistribuidora.isEditing(),true);
 return {...f,product};
}
for(const why of ['vigente','base','usuario','permiso'])test('50 · editor aislado · '+why,async()=>{
 const {root,writes,product,feed}=await editor();
 if(why==='base')root.fbDB={};if(why==='usuario'){root.currentUserUid='b';root.fbAuth.currentUser={uid:'b'}}
 if(why==='permiso')feed('sv_distribuidora_permisos',{editar:false});
 const result=root.SVDistribuidora.saveProduct({...product,nombre:'Cambio'});
 if(why==='vigente'){
  await result;assert.equal(writes.length,1);assert.equal(writes[0]['sisventas/productos/p/nombre'],'Cambio');
  assert.equal(writes[0]['sv_distribuidora_auditoria/generated'].uid,'a');
 }else{await assert.rejects(result);assert.equal(writes.length,0)}
 root.SVDistribuidora.returnFromProduct();assert.deepEqual(root.prodData,[{fbKey:'other'}]);assert.equal(product.nombre,'Original');
});
test('50 · dos operadores guardan la lista homónima propia sin tocar el catálogo, conflicto conserva la edición ajena',async()=>{
 const catalog={p:{nombre:'Producto',codigo:'QA',categoria:'COMPRAS PARAGUAY',ventaARS:9000,iva:0,proveedores:[]}};
 const paths=['sv_listas_paraguay/a/l','sv_listas_paraguay/b/l'];
 const store=Object.fromEntries(paths.map((p,i)=>[p,{nombre:'Compra',productos:{p:i+1},creadoEn:Date.now()}]));
 const original=structuredClone(catalog),committed=[];
 for(const uid of ['a','b','a']){
  const f=portal(),{root,document}=f;
  load(root,['imagenCatalogoHTML']);root.fbAuth.currentUser={uid,getIdToken:async()=>'fixture'};root.currentUserUid=uid;
  const rechecks=[];
  root.fbRef=(_,path)=>path.startsWith('sv_listas_paraguay/'+uid+'/')?{path,toString:()=> 'https://fixture.invalid/'+path}:path;
  root.fetch=async(url,opts)=>{
   const u=new URL(url);assert.equal(u.host,'fixture.invalid');assert.equal(opts.method,undefined);
   const path=u.pathname.slice(1,-5);rechecks.push(path);
   return {ok:true,headers:{get:()=>'"v2"'},json:async()=>structuredClone(store[path])};
  };root.obtenerDolarReferenciaProducto=()=>({valor:1000});
  root.fbGet=async path=>({val:()=>path.startsWith('sv_chat_roles/')?{rol:'distribuidora',activo:true}:structuredClone(store[path.path||path]??null)});
  root.fbRunTransaction=async({path},fn)=>{
   const next=fn(structuredClone(store[path]));
   if(!next)return {committed:false};
   store[path]=structuredClone(next);committed.push(path);return {committed:true,snapshot:{val:()=>structuredClone(next)}};
  };
  vm.runInContext(fs.readFileSync(require.resolve('../js/core/guarded-writes'),'utf8'),root);
  f.run('paraguay-shopping-access');
  await root.SVParaguayPortal.open(uid,{ownerUid:'extra',listKey:'l'});
  f.feed('sisventas/productos',catalog);
  const path='sv_listas_paraguay/'+uid+'/l';
  f.feed('sv_listas_paraguay/'+uid,{l:store[path]});
  const panel=document.getElementById('screen-paraguay');
  panel.querySelector('[data-name]').value='Compra '+uid;
  panel.querySelectorAll('[data-requested],[data-purchase]').forEach(n=>n.reportValidity=()=>true);
  const conflict=committed.length===2;
  if(conflict)store[path].nombre='Nueva';
  await panel.querySelector('[data-save]').onclick();
  assert.deepEqual(rechecks,conflict?[path]:[]);
  if(conflict)assert.match(panel.querySelector('[data-status]').textContent,/versión guardada/);
  assert.equal(store[path].nombre,conflict?'Nueva':'Compra '+uid,panel.querySelector('[data-status]').textContent);
  assert.equal(store[path].productos.p,uid==='a'?1:2);
  assert.deepEqual(f.writes,[]);root.SVParaguayPortal.close();
 }
 assert.deepEqual(committed,paths);assert.deepEqual(catalog,original);
});
async function shop(){
 const {root,document}=portal(),actions=[],offer={codigo:'OFERTA',activa:true,alcance:'pedido',porcentaje:10,inicio:Date.now()-1,fin:Date.now()+86400000};
 document.body.appendChild(document.createElement('header'));
 const create=document.createElement.bind(document);
 document.createElement=tag=>{
  const el=create(tag);
  if(tag==='dialog'){
   el.showModal=()=>el.open=true;el.close=()=>el.open=false;
   const query=el.querySelector.bind(el);
   el.querySelector=q=>{
    const n=query(q);
    if(n&&!n.before)n.before=child=>n.parentElement.insertBefore(child,n);
    return n;
   };
  }
  return el;
 };
 const storage=()=>{const data=new Map();return {getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)}};
 const promo=require('../js/catalog-promotions');
 Object.assign(root,{SVCatalogPromotions:promo,crypto:globalThis.crypto,sessionStorage:storage(),localStorage:storage(),
  dispatchEvent(){},addEventListener(){},setInterval:fn=>{root.tick=fn},SVPublicCurrency:{money:v=>'USD '+v},
  fetch:async(url,options)=>{
   assert.equal(options.credentials,'omit');
   if(url.endsWith('/sv_catalogo_periodos.json'))return {ok:true,json:async()=>({periodos:[{nombre:'Disponible',inicio:1,fin:31}]})};
   const body=JSON.parse(options.body);actions.push(body);assert.ok(url.endsWith('/cotizar'));
   const items=promo.quote(body.items,{offer},body.codigo);
   return {ok:true,json:async()=>({ok:true,items})};
  }});
 vm.runInContext(fs.readFileSync(require.resolve('../js/public-catalog-cart'),'utf8'),root);
 await new Promise(setImmediate);
 root.SVPublicCart.add('p',{nombre:'Prueba',precioUSD:100});
 const toggle=document.querySelector('.cart-toggle');toggle.onclick();
 const d=document.querySelector('dialog');
 d.querySelector('[data-offer-code]').value='OFERTA';
 await d.querySelector('[data-apply-offer]').onclick();
 return {d,root,toggle,actions,offer};
}
test('49 · carrito público aplica precio promocional también en el total visible al cerrar',async()=>{
 const {d,root,toggle,actions}=await shop();
 assert.equal(d.querySelector('.cart-total strong').textContent,'USD 90');
 d.querySelector('[data-close]').onclick();assert.equal(root.SVPublicCart.count('p'),1);
 assert.deepEqual(actions.map(a=>a.codigo),['OFERTA']);
 assert.match(toggle.innerHTML,/USD 90/);
 root.SVPublicCart.add('p',{nombre:'Prueba',precioUSD:100});assert.match(toggle.innerHTML,/USD 200/);
});
function requestBackend(porcentaje=10){
 const {createCatalogRequest}=require('../cotizador/catalog-request'),periodsAPI=require('../cotizador/catalog-promotions');
 const offer={codigo:'TEST',activa:true,porcentaje,alcance:'pedido',inicio:Date.now()-1,fin:Date.now()+86400000};
 const records=new Map([['sv_catalogo_periodos',{periodos:[{nombre:'Abierto',inicio:1,fin:31}]}],['sv_catalogo_ofertas/TEST',offer],
  ['sisventas/productos/p',{categoria:'COMPRAS PARAGUAY',stock:99,compra:78}],['sv_catalogo_publico/p',{nombre:'Producto',precioUSD:100}]]);
 const commits=[],snapshot=v=>({val:()=>structuredClone(v),exists:()=>v!=null});
 const db={ref:path=>({get:async()=>snapshot(records.get(path)),transaction:async fn=>{
  const next=fn(structuredClone(records.get(path)??null));
  if(next!==undefined){records.set(path,structuredClone(next));commits.push(path)}
  return {committed:next!==undefined,snapshot:snapshot(records.get(path))};
 }})};
 const api=createCatalogRequest({db,periodsAPI});
 const body={codigo:'TEST',id:crypto.randomUUID(),nombre:'Demo',lista:'Prueba',email:'cliente@example.invalid',telefono:'',items:[{id:'p',cantidad:2,precioUSD:100-porcentaje}]};
 return {api,body,commits,records,offer};
}
test('49 · dos envíos y respuesta perdida: una sola solicitud confirmada y cero reescrituras',async()=>{
 const {api,body,commits,records,offer}=requestBackend();
 const path='sv_catalogo_solicitudes/'+body.id;
 const [a,b]=await Promise.all([api.submit(body),api.submit(structuredClone(body))]);
 assert.deepEqual(a,b);offer.activa=false;
 const original=structuredClone(records);
 const recovered=await api.submit(body);assert.deepEqual(recovered,a);
 await assert.rejects(api.submit({...body,id:crypto.randomUUID()}),/vigente/);
 await assert.rejects(api.submit({...body,nombre:'Otro'}),/utilizado/);
 assert.deepEqual(records,original);
 assert.equal(JSON.parse(records.get(path).contenido)[0].precioUSD,90);
 assert.equal(commits.filter(p=>p===path).length,1);
});
test('49 · descuento total canónico conserva cero, precio ausente o cero sin oferta sigue rechazado',async()=>{
 const {api,body}=requestBackend(100),{purchaseList}=require('../js/modules/public-catalog-requests');
 const request=await api.submit(body);
 const [item]=JSON.parse(request.contenido);assert.equal(item.precioOriginalUSD,100);assert.equal(item.precioUSD,0);
 assert.equal(purchaseList(request,{},Date.now()).comprasFinales.p.precioVentaUnitarioUSD,0);
 for(const bad of [{oferta:''},{precioUSD:null},{descuentoPorcentaje:50},{precioOriginalUSD:0}]){
  assert.throws(()=>purchaseList({...request,contenido:JSON.stringify([{...item,...bad}])},{},Date.now()));
 }
});
test('50 · el cierre de un editor viejo no reemplaza el catálogo de la cuenta siguiente',async()=>{
 const {root,document}=await editor();const other=[{fbKey:'b',nombre:'Otro'}];
 root.currentUserUid='b';root.fbAuth.currentUser={uid:'b'};root.prodData=other;
 document.dispatchEvent({type:'sisventas:session-changed'});
 assert.equal(root.SVDistribuidora.isEditing(),false);assert.equal(root.prodData,other);
});
test('50 · revocar y volver a conceder edición no repone proveedores del listener anterior',async()=>{
 const {root,feeds,feed}=await editor();
 const old=feeds.get('sv_catalogo_proveedores');
 feed('sv_catalogo_proveedores',{p:{nombre:'Previo'}});
 feed('sv_distribuidora_permisos',{editar:false,crear:false});assert.equal(root.proveedoresData.length,0);
 feed('sv_distribuidora_permisos',{editar:true});
 feed('sv_catalogo_proveedores',{q:{nombre:'Nuevo'}});
 old({val:()=>({p:{nombre:'Retirado'}})});
 assert.equal(root.proveedoresData[0].nombre,'Nuevo');
});
test('49 · publicar y retirar desde el formulario de promociones se refleja en el cotizador vigente',async()=>{
 const src=fs.readFileSync(require.resolve('./catalog-promotions-context.test.cjs'),'utf8').replaceAll('\r\n','\n');
 const fixture=Function('require',src.slice(0,src.indexOf("\ntest('"))+';return setup;')(require);
 const f=fixture({holdIndex:true}),{api,body,records}=requestBackend();
 const form=f.host.form,fields=form.elements;
 const local=date=>new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16);
 fields.codigo.value='TEST';fields.inicio.value=local(new Date(Date.now()-86400000));fields.fin.value=local(new Date(Date.now()+86400000));
 f.c.fbSet=async(path,value)=>{assert.equal(path,'sv_catalogo_ofertas/TEST');records.set(path,structuredClone(value))};
 fields.activa.checked=true;await form.onsubmit({preventDefault(){}});assert.equal((await api.quote(body))[0].precioUSD,90);
 fields.activa.checked=false;await form.onsubmit({preventDefault(){}});await assert.rejects(api.quote(body),/vigente/);
 f.c.SVCatalogPromotionsConfig.reset();f.index.resolve({val:()=>({})});
});
test('49 · no reaplicar un descuento retirado ni conservar el total anterior al fallar',async()=>{
 const {d,toggle,offer}=await shop();offer.activa=false;
 d.querySelector('[data-offer-code]').value='OFERTA';
 await d.querySelector('[data-apply-offer]').onclick();
 assert.match(d.querySelector('[data-offer-message]').textContent,/vigente/);
 assert.match(toggle.innerHTML,/USD 100/);assert.equal(d.querySelector('.cart-total strong').textContent,'USD 100');
});
test('48 · salir de la cuenta con la revisión en curso retira el diálogo, ignora el acuse y conserva la selección nueva',async()=>{
 const {c}=cart(),ready=Promise.withResolvers(),ack=Promise.withResolvers();
 c.abrirSeleccionCatalogo();c.fbGuardarPresupuesto=()=>{ready.resolve();return ack.promise;};
 const pending=c.enviarSeleccionCatalogoRevision('Otro','');await ready.promise;
 c.document.dispatchEvent({type:'sisventas:session-ended'});
 assert.equal(c.document.getElementById('catalogo-seleccion-dialog'),null);assert.equal(c.catalogoCarrito.size,0);
 c.currentUserUid='b';c.fbAuth.currentUser={uid:'b'};c.catalogoCarrito.set('b',7);
 ack.resolve();await pending;assert.deepEqual([...c.catalogoCarrito],[['b',7]]);
});
test('49 · cancelar la verificación de otra promoción impide que una respuesta tardía sustituya la acordada',async()=>{
 const {d,root,toggle}=await shop(),response=Promise.withResolvers();
 root.fetch=()=>response.promise;
 d.querySelector('[data-offer-code]').value='OTRA';
 const pending=d.querySelector('[data-apply-offer]').onclick();
 d.querySelector('[data-close]').onclick();
 response.resolve({ok:true,json:async()=>({ok:true,items:[{id:'p',nombre:'Prueba',cantidad:1,precioUSD:30,precioOriginalUSD:100}]})});
 await pending;assert.match(toggle.innerHTML,/USD 90/);assert.equal(root.SVPublicCart.count('p'),1);
});
test('50 · cancelar no altera productos ni genera auditoría',async()=>{
 const f=await editor();assert.equal(f.root.SVDistribuidora.returnFromProduct(),true);
 await assert.rejects(f.root.SVDistribuidora.saveProduct(f.product));assert.equal(f.writes.length,0);
 assert.deepEqual(f.root.prodData,[{fbKey:'other'}]);
});
for(const change of ['cancelar','base','selección','permiso','vigente'])test('48 · preparar desde carrito · '+change,async()=>{
 const {c,writes}=cart(),rows=[],calls=[];
 load(c,['prepararPresupuestoCatalogo']);
 const body=c.document.createElement('div');body.id='pp-body';c.document.body.appendChild(body);
 c.tienePermiso=()=>true;c.getPpItems=()=>[{cod:'anterior'}];
 c.svConfirm=async()=>{
  if(change==='base')c.fbDB={};
  if(change==='selección')c.catalogoCarrito.set('a',3);
  if(change==='permiso')c.tienePermiso=()=>false;
  return change!=='cancelar';
 };
 Object.assign(c,{crearFilaProducto:(code,name,price,qty)=>{rows.push({name,price,qty});return c.document.createElement('tr')},
  cerrarProductoCatalogo(){},salirPresentacionCatalogo(){},showPage:p=>calls.push(p),abrirNuevoPresupuesto(){},_pptoAsegurarFilaVacia(){},calcPpTotales(){}});
 await c.prepararPresupuestoCatalogo();
 assert.deepEqual(calls,change==='vigente'?['presupuesto']:[]);
 assert.deepEqual(rows,change==='vigente'?[{name:'Exento',price:100,qty:2},{name:'Reducido',price:100,qty:1}]:[]);
 assert.equal(c.catalogoCarrito.size,change==='vigente'?0:2);assert.equal(writes.length,0);
});
test('49 · solicitud interrumpida antes del alta conserva la reserva y el precio al reintentar',async()=>{
 const {api,body,records,offer,commits}=requestBackend();
 const path='sv_catalogo_solicitudes/'+body.id;
 const save=records.set.bind(records);
 let first=true;
 records.set=(key,value)=>{if(key===path&&first){first=false;throw Error('Corte antes del alta')}return save(key,value)};
 await assert.rejects(api.submit(body),/Corte/);
 assert.equal(records.has(path),false);offer.activa=false;
 const stored=records.get('sv_server_catalog_receipts/'+body.id).payload;
 assert.deepEqual(await api.submit(body),stored);assert.equal(commits.filter(p=>p===path).length,1);
});
