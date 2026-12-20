'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const source = file => require('node:fs').readFileSync(require.resolve('../js/' + file), 'utf8');
const policy = source('core/purchase-action-policy.v1.js');
const orders = source('modules/purchase-orders.js');

function fixture() {
  const subscriptions = [];
  const target = {innerHTML:'', style:{display:'block'}};
  const filter = {value:'enviada'};
  const elements = {
    'page-ordenes': {dataset:{purchaseV2:'1'}, classList:{contains:k=>k==='active'}, querySelectorAll:()=>[]},
    'oc2-orders': target, 'oc2-filter': filter
  };
  const document = Object.assign(new EventTarget(), {
    getElementById:id=>elements[id] || null, querySelector:()=>null, querySelectorAll:()=>[]
  });
  const user = {uid:'u'};
  const role = {indiceRevision:1};
  const w = {
    document, currentUserUid:user.uid, currentRole:'administrativo',
    fbAuth:{currentUser:user}, fbDB:{}, PERMISOS_ROLES:{administrativo:role},
    allowed:true, permisoModulo:()=>w.allowed, svPuedeLeerDominio:()=>w.allowed,
    SVOperationalReadModel:{index:'demo',parseIndex:(_,v)=>v},
    svProgramarTrabajoFondo(){}, addEventListener(){},
    fbRef:(_,p)=>p,
    fbOnValue(path,next,error) {
      const s = {path,next,error,stops:0,atOpen:target.innerHTML};
      subscriptions.push(s);
      return ()=>s.stops++;
    }
  };
  w.window = w;
  vm.createContext(w);
  vm.runInContext(policy,w);
  vm.runInContext(orders,w);
  w.SisVentasCompras.start();
  const listeners = ()=>subscriptions.filter(s=>s.path.endsWith('/ordenes'));
  function feed(s,label) {
    s.next({val:()=>Object.fromEntries([1,2,3].map(i=>['key'+i,{
      numero:'OC-'+label+i, proveedor:'Proveedor'+label, estado:'enviada',
      items:[{cantidad:7,costo:456}], total:3192
    }]))});
  }
  const old = listeners()[0];
  feed(old,'OLD');
  assert.match(target.innerHTML,/ProveedorOLD/);
  assert.match(target.innerHTML,/3[.,]192/);
  assert.equal(target.innerHTML.match(/ocAbrirOrden/g).length,3);
  const emit = name=>document.dispatchEvent(new Event('sisventas:'+name));
  return {w,target,filter,old,role,listeners,feed,emit,subscriptions};
}

for (const change of ['permission','revision','uid','database','logout','role']) {
  test('Compras retira el listado antes de otra respuesta y restituye sólo la vigente / '+change,()=>{
    const {w,target,filter,old,role,listeners,feed,emit} = fixture();
    let event = 'session-changed';
    if (change==='permission'||change==='revision') {
      if (change==='revision') role.indiceRevision++;
      w.allowed=false;
      event='permissions-changed';
    } else if (change==='uid') {
      w.fbAuth.currentUser={uid:'b'};
      w.currentUserUid='b';
    } else if (change==='database') w.fbDB={};
    else if (change==='logout') {
      w.fbAuth.currentUser=null;
      event='session-ended';
    } else {
      w.currentRole='tecnico';
      w.allowed=false;
      event='role-changed';
    }
    emit(event);
    assert.equal(old.stops,1);
    assert.equal(w.ordenesData.length,0);
    assert.ok(target.innerHTML==='', 'quedó contenido de la orden anterior');
    assert.equal(filter.value,'enviada');
    assert.equal(target.style.display,'block');
    feed(old,'LATE');
    old.error(new Error('retirada'));
    assert.equal(target.innerHTML,'');
    if (!w.allowed || !w.fbAuth.currentUser) {
      assert.equal(listeners().length,1);
      w.allowed=true;
      w.currentRole='administrativo';
      w.fbAuth.currentUser={uid:'u'};
      emit('session-changed');
    }
    assert.equal(listeners().length,2);
    const current=listeners()[1];
    assert.equal(current.atOpen,'');
    feed(current,'NEW');
    const restored=target.innerHTML;
    assert.match(restored,/ProveedorNEW/);
    assert.doesNotMatch(restored,/OLD|LATE/);
    feed(old,'LATE');
    old.error(new Error('retirada'));
    assert.equal(target.innerHTML,restored);
  });
}

test('Compras conserva la vista y las suscripciones si el contexto es idéntico',()=>{
  const {target,subscriptions,old,emit}=fixture();
  const count=subscriptions.length, html=target.innerHTML;
  emit('permissions-changed');
  emit('session-changed');
  assert.equal(subscriptions.length,count);
  assert.equal(old.stops,0);
  assert.equal(target.innerHTML,html);
});
