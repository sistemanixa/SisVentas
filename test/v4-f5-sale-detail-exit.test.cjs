'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {load}=require('./helpers/app-functions.cjs');
const {index}=require('./helpers/active-app').readActiveApp();
function fixture(){
 const trace=[],nav=[],draws=[],backs=[];
 let page='detalle',hold,config;
 function node(id){
  const el={id,style:{},children:[],classList:{contains:k=>k==='active'&&id==='page-'+page},
   append(...children){for(const n of children){n.parentNode=this;this.children.push(n);}},
   replaceChildren(...children){for(const c of this.children)c.parentNode=null;this.children=[];this.append(...children);},
   setAttribute(k,v){this[k]=v;},hasAttribute(k){return Object.hasOwn(this,k);},removeAttribute(k){delete this[k];},
   get textContent(){return this.children.map(n=>n.textContent).join(' ');},
   set textContent(text){this.replaceChildren({textContent:text});}};
  return el;
 }
 const panel=node('venta-detalle-view'),list=node('ventas-list-view');panel.style.display='none';
 const nodes=Object.fromEntries([panel,list,...['dashboard','detalle','productos'].map(n=>node('page-'+n))].map(n=>[n.id,n]));
 const doc=Object.assign(new EventTarget(),{hidden:false,readyState:'loading',getElementById:id=>nodes[id]||null,
  createElement:node,createTextNode:textContent=>({textContent}),querySelector:()=>null,querySelectorAll:()=>[]});
 const c={document:doc,queueMicrotask,clearTimeout,location:{hash:'#/detalle'},currentUserUid:'a',currentRole:'vendedor',isAuthenticated:true,
  fbDB:{},fbAuth:{currentUser:{uid:'a'}},PERMISOS_ROLES:{vendedor:{indiceRevision:1},admin:{indiceRevision:2},tecnico:{indiceRevision:1,bloqueados:['detalle','venta']}},
  crypto:require('node:crypto').webcrypto,TextEncoder,structuredClone,ventasList:[],
  permisoModulo:k=>c.SisVentas.Access.canAccess(k),svPuedeLeerDominio:()=>c.permisoModulo('detalle'),
  ventasPuedeVerTodas:()=>c.currentRole==='admin',ventaPerteneceUsuarioActual:v=>v.responsableUid===c.currentUserUid,
  SVBackNavigation:{registerLevel({back}){backs.push(back);return ()=>{};}},
  fbRef:(db,path)=>path,fbGet:async path=>{
   trace.push(path);
   const cfg={ready:true,schema:1,searchReady:true,searchSchema:1,generation:'g',revision:1};
   if(path==='sv_commercial_pages_config'&&config)await config.promise;
   if(['sv_commercial_pages_config','sv_commercial_pages/v1/coverage'].includes(path))return {val:()=>cfg};
   if(path.startsWith('sv_commercial_pages/v1/lookup/'))return {val:()=>({s:true})};
   if(path==='sv_commercial_pages/v1/records/sales/s')return {val:()=>({key:'s',ownerUid:c.currentUserUid})};
   a.fail(path);
  },
  SVCommercialOwnership:{async request(resource,url){
   a.equal(resource,'ventas');a.equal(url,'registro/s?para=pagos');trace.push(url);
   const uid=c.currentUserUid,paid=uid==='a'?20:65;
   if(hold){hold.enter.resolve();await hold.done.promise;}
   return {ok:true,fbKey:'s',record:{id:'V-1',responsableUid:uid,total:100,totalPagado:paid},
    paymentHistory:{schema:1,source:'global',payments:[{fbKey:'p',monto:paid,hasReceipt:false}],paidAmount:paid,complete:true}};
  }},
  notify(text){a.fail(text);},toggleImagenComprobante(){},fbCargarProductos(){},ventaDetalleRepararVinculoOT(){},
  renderDetalleVenta(v){c._ventaDetalleActual=v;draws.push(v.responsableUid);panel.textContent='Saldo '+(100-c._svVentaPaymentHistoryReader.state(v).paidAmount);},
  showPage(id){a.ok(c.permisoModulo(id));nav.push(id);move(id);},
  volverListaVentas(){a.fail('No debe recuperar filtros o fichas del contexto anterior');}
 };
 function move(id){page=id;c.location.hash='#/'+id;}
 c.window=c;vm.createContext(c);
 function include(file){vm.runInContext(fs.readFileSync(require.resolve('../js/'+file+'.js'),'utf8'),c);}
 a.ok(index.indexOf('js/app.v4.0.0.js')<index.indexOf('js/modules/sales-indexed-host.v1.js'));
 const backend=c.SVCommercialOwnership.request;
 include('core/commercial-ownership');
 c.SVCommercialOwnership.request=backend;
 for(const file of ['core/access-control','core/sale-payment-history.v1','core/commercial-pages-reader.v1'])include(file);
 c.svFilaTieneTextoSeleccionado=()=>false;
 load(c,['verVenta','_svEsPaginaActiva','svCapturarContextoOperacion','_svCrearRetornoVenta','_svTxtClave','_svVentaClaves','_svRegistroPerteneceVenta',
  '_svResolverVentaRegistro','verDetalleVenta','_svAplicarHistorialPagosVenta','reintentarHistorialPagosVenta']);
 c.SVSaleReturnV4=c._svCrearRetornoVenta();
 include('modules/sales-indexed-host.v1');
 include('modules/collections-indexed-host.v1');
 function event(name){doc.dispatchEvent(new Event('sisventas:'+name));}
 return {c,panel,list,trace,nav,draws,backs,move,event,open:()=>c.verDetalleVenta('s'),
  waitConfig(){return config=Promise.withResolvers();},
  waitPayment(){return hold={enter:Promise.withResolvers(),done:Promise.withResolvers()};},
  change(){c.currentUserUid='b';c.fbAuth.currentUser={uid:'b'};c.currentRole='admin';event('session-changed');event('role-changed');}};
}
function retired(f){
 const {c,panel}=f;
 a.equal(c._ventaDetalleActual,null);a.equal(c._ventaDetActualId,null);a.equal(c._svPagedSaleDetail,null);
 a.equal(panel.style.display,'block');a.match(panel.textContent,/volvé|cerró/i);a.doesNotMatch(panel.textContent,/Saldo|V-1|80|35/);
 const buttons=panel.children.filter(x=>x.type==='button');a.equal(buttons.length,1);
 a.equal(buttons[0].textContent,'Volver al inicio');return buttons[0];
}
test('F5 · vendedor a técnico, ficha retirada con salida permitida sin consultar ni cambiar de pantalla automáticamente',async()=>{
 const f=fixture();await f.open();a.equal(f.panel.textContent,'Saldo 80');
 const prior=f.trace.slice();f.c.currentRole='tecnico';f.event('role-changed');
 const exit=retired(f);a.deepEqual(f.nav,[]);a.equal(f.backs[0](),false);exit.onclick();exit.onclick();
 a.deepEqual(f.nav,['dashboard']);a.deepEqual(f.trace,prior);
});
test('F5 · misma pestaña, usuario y perfil nuevos con la misma clave, saldo nuevo sólo tras apertura expresa',async()=>{
 const f=fixture();await f.open();a.equal(f.panel.textContent,'Saldo 80');
 const old=f.c._ventaDetalleActual,prior=f.trace.slice();f.change();
 const exit=retired(f);f.c.reintentarHistorialPagosVenta();a.deepEqual(f.trace,prior);
 a.equal(f.c._svVentaPaymentHistoryReader.state(old).status,'idle');
 await f.open();a.equal(f.panel.textContent,'Saldo 35');exit.onclick();
 a.deepEqual(f.draws,['a','b']);a.deepEqual(f.nav,[]);a.equal(f.trace.filter(p=>p.includes('?para=')).length,2);
});
test('F5 · respuesta de A no reemplaza el saldo distinto de B aunque coincidan clave e identificador',async()=>{
 const f=fixture(),gate=f.waitPayment(),old=f.open();await gate.enter.promise;
 f.change();const exit=retired(f);const next=f.open();gate.done.resolve();await Promise.all([old,next]);
 exit.onclick();a.deepEqual(f.draws,['b']);a.deepEqual(f.nav,[]);a.equal(f.panel.textContent,'Saldo 35');
});
test('F5 · cambio transitorio durante espera de configuración retira ambas aperturas antiguas',async()=>{
 const f=fixture(),gate=f.waitConfig(),one=f.open(),two=f.open();
 f.c.currentRole='tecnico';f.event('role-changed');f.c.currentRole='vendedor';gate.resolve();
 await Promise.all([one,two]);a.deepEqual(f.trace,['sv_commercial_pages_config']);a.deepEqual(f.draws,[]);
});
test('F5 · con otro módulo activo o sin ficha no se navega ni se muestra el aviso',async()=>{
 const f=fixture();f.event('permissions-changed');a.deepEqual(f.trace,[]);a.equal(f.panel.style.display,'none');
 await f.open();f.move('productos');f.change();a.equal(f.panel.style.display,'none');a.equal(f.panel.textContent,'');
 a.equal(f.c.location.hash,'#/productos');a.deepEqual(f.nav,[]);
});
test('F5 · sesión terminada sin reapertura ni botón residual',async()=>{
 const f=fixture();await f.open();f.c.currentUserUid='';f.c.fbAuth.currentUser=null;f.event('session-ended');
 a.equal(f.panel.textContent,'');a.deepEqual(f.nav,[]);
});

test('F5 · referencia al callback anterior y fila desconectada no reinstalan A sobre la misma venta de B',async()=>{
 const f=fixture(),{c}=f;await f.open();
 const old=c._ventaDetalleActual,callback=c._svAplicarHistorialPagosVenta;
 f.change();await f.open();const seen=f.trace.slice();
 callback(old);a.equal(f.panel.textContent,'Saldo 35');a.equal(c.ventasList[0].responsableUid,'b');
 await c.verVenta('V-1',{currentTarget:{dataset:{svSaleRow:'s'},isConnected:false}});
 a.deepEqual(f.trace,seen);a.deepEqual(f.draws,['a','b']);
});
test('F5 · fila desconectada no provoca una apertura para el usuario que llegó después',async()=>{
 const f=fixture();await f.open();const seen=f.trace.slice();f.change();
 await f.c.verVenta('V-1',{currentTarget:{dataset:{svSaleRow:'s'},isConnected:false}});
 a.deepEqual(f.trace,seen);retired(f);
});
test('F5 · sin acceso a Inicio, el retorno abre el menú sin pedir datos',async()=>{
 const f=fixture(),{c}=f;await f.open();
 const seen=f.trace.slice();let opened=0,focused=0;
 c.PERMISOS_ROLES.vendedor.bloqueados=['dashboard','detalle'];
 const menu={classList:{contains:()=>false},focus:()=>focused++};
 c.document.querySelector=k=>k==='.sidebar'?menu:null;
 c.toggleSidebar=()=>opened++;
 f.event('permissions-changed');
 const button=f.panel.children.find(n=>n.type==='button');a.equal(button.textContent,'Volver al menú');
 button.onclick();a.equal(opened,1);a.equal(focused,1);a.deepEqual(f.trace,seen);a.deepEqual(f.nav,[]);
});
test('F5 · un botón anterior al retiro no cancela la ficha nueva',async()=>{
 const f=fixture(),gate=f.waitPayment(),first=f.open();await gate.enter.promise;
 const button=f.panel.children.find(n=>n.type==='button');
 f.change();const second=f.open();gate.done.resolve();await Promise.all([first,second]);
 button.onclick();a.deepEqual(f.nav,[]);a.deepEqual(f.draws,['b']);a.equal(f.panel.textContent,'Saldo 35');
});

test('F5 · la lista ya visible y el arranque sin selección no reciben aviso ni lecturas nuevas',async()=>{
 const f=fixture(),c=f.c;
 f.event('role-changed');a.deepEqual(f.trace,[]);a.equal(f.panel.textContent,'');
 await f.open();
 f.panel.style.display='none';f.list.style.display='';const seen=f.trace.slice();
 f.event('permissions-changed');a.deepEqual(f.trace,seen);
 a.equal(f.panel.textContent,'');a.equal(f.list.style.display,'');a.deepEqual(f.nav,[]);
});
test('F5 · un aviso de permisos sustituido no actúa en la sesión nueva ni al navegar a otro módulo',async()=>{
 const f=fixture();await f.open();const seen=f.trace.slice();
 f.event('permissions-changed');const button=retired(f);f.change();
 const current=retired(f);button.onclick();a.deepEqual(f.nav,[]);
 f.move('productos');current.onclick();a.deepEqual(f.nav,[]);a.deepEqual(f.trace,seen);
});
test('F5 · un callback ordinario anterior no reemplaza saldo al cambiar de base y regresar al objeto inicial',async()=>{
 const f=fixture();await f.open();
 const {c}=f,gate=f.waitPayment(),reader=c._svVentaPaymentHistoryReader;
 reader.reset();const old=reader.ensure(c._ventaDetalleActual,c._svAplicarHistorialPagosVenta);await gate.enter.promise;
 const db=c.fbDB;c.fbDB={};f.event('database-changed');c.fbDB=db;
 retired(f);gate.done.resolve();a.equal((await old).status,'idle');retired(f);
 a.deepEqual(f.draws,['a']);a.equal(f.trace.filter(p=>p.includes('?para=')).length,2);
});
