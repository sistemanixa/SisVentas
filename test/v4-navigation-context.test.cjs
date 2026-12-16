const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),src=require('./helpers/active-app').readActiveApp().source;
const start=src.indexOf('var _svHistorialPaginas = []'),end=src.indexOf('_svRestaurarHistorialPaginas();',start);
a.ok(start>0&&end>start);
const code=src.slice(start,end)+'_svRestaurarHistorialPaginas();';
function host(){
 const db={options:{databaseURL:'https://demo-a.invalid'}},storage=new Map();
 const w={document:Object.assign(new EventTarget(),{referrer:'',getElementById:id=>['page-clientes','page-venta'].includes(id)}),location:{hash:'#/venta',origin:'https://demo.invalid'},URL,sessionStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},fbApp:db,fbDB:{app:db},fbAuth:{app:db,currentUser:{uid:'A'}},currentUserUid:'A',currentRole:'admin',PERMISOS_ROLES:{admin:{indiceRevision:1},administrativo:{indiceRevision:1}},isAuthenticated:true,permisoModulo:()=>true,svCapturarContextoOperacion:()=>()=>true};
 w.window=w;vm.createContext(w);vm.runInContext(code,w);w._svHistorialPaginas.push('clientes');w._svGuardarHistorialPaginas();return w;
}
test('mismo contexto restaura',()=>{const w=host();w._svRestaurarHistorialPaginas();a.deepEqual(Array.from(w._svHistorialPaginas),['clientes'])});
for(const [key,event,change] of [
 ['UID','session-changed',w=>{w.currentUserUid='B';w.fbAuth.currentUser={uid:'B'}}],
 ['base','database-changed',w=>{const b={options:{databaseURL:'https://demo-b.invalid'}};w.fbApp=b;w.fbDB={app:b};w.fbAuth.app=b}],
 ['rol','role-changed',w=>w.currentRole='administrativo']
]){
 test(key+' invalida actor',()=>{const w=host(),s=require('../js/core/v4/session').bind(w),actor=s.capture();change(w);w.document.dispatchEvent(new Event('sisventas:'+event));a.equal(s.current(actor),false);a.equal(actor.signal.aborted,true)});
 test(key+' descarta historial anterior aunque el destino siga permitido',()=>{const w=host();require('../js/core/v4/session').bind(w).capture();change(w);w.document.dispatchEvent(new Event('sisventas:'+event));w._svRestaurarHistorialPaginas();a.deepEqual(Array.from(w._svHistorialPaginas),[])});
}

test('la secuencia A B A se conserva en la misma cuenta',()=>{
 const w=host(); w._svHistorialPaginas.push('venta','clientes');w._svGuardarHistorialPaginas();
 w._svRestaurarHistorialPaginas();a.deepEqual([...w._svHistorialPaginas],['clientes','venta','clientes']);
});
test('cambiar revisión sin evento descarta el historial',()=>{
 const w=host();w.PERMISOS_ROLES.admin.indiceRevision++;w._svRestaurarHistorialPaginas();
 a.equal(w._svHistorialPaginas.length,0);
});
test('cerrar sesión retira la pila y no adopta el referrer al volver',()=>{
 const w=host();w.document.referrer='https://demo.invalid/#/clientes';
 w.document.dispatchEvent(new Event('sisventas:session-ended'));
 a.equal(w._svHistorialPaginas.length,0);
 w.document.dispatchEvent(new Event('sisventas:session-ready'));a.equal(w._svHistorialPaginas.length,0);
});

test('el historial arranca antes de inicializar las variables de sesión de la aplicación',()=>{
 const w={document:new EventTarget()};w.window=w;
 vm.runInNewContext(code+';let currentUserUid, currentRole, isAuthenticated;',w);
 a.equal(w._svHistorialPaginas.length,0);
});

test('el arranque comercial servido enlaza Auth y DB a la misma aplicación del historial',async t=>{
 const local=await require('./fixtures/commercial-full-app.cjs').start({count:4});
 t.after(()=>{local.server.closeAllConnections();local.server.close()});
 const response=await fetch(local.url+'/fixture-bootstrap.js');
 a.equal(response.status,200);
 const bootstrap=await response.text();
 const begin=bootstrap.indexOf('window.fbApp={options:');
 const end=bootstrap.indexOf('window.SVServiceAuth=',begin);
 a.ok(begin>=0&&end>begin);
 const w=host();
 vm.runInContext(bootstrap.slice(begin,end),w);
 a.ok(w._svContextoHistorial());
 w.fbAuth.app={};
 a.equal(w._svContextoHistorial(),null);
});
