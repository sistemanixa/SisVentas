'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const source = file => require('node:fs').readFileSync(require.resolve('../js/' + file), 'utf8');
const policy = source('core/purchase-action-policy.v1.js');
const orders = source('modules/purchase-orders.js');

function fixture() {
  const subscriptions = [];
  let writes=0, html='',buttons=[];
  const target = {
    style:{}, get innerHTML(){return html;},
    set innerHTML(value){
      html=value;writes++;
      if(buttons.includes(document.activeElement))document.activeElement=null;
      buttons=Array.from(html.matchAll(/(?:data-inventory-key="([^"]+)" )?data-purchase-product="([^"]+)"/g),m=>({
        dataset:{inventoryKey:m[1],purchaseProduct:m[2]},focus(){document.activeElement=this;}
      }));
    },
    querySelectorAll:sel=>sel==='[data-purchase-product]'?buttons:[],
    contains:node=>buttons.includes(node)
  };
  const input={value:''};
  const filter = {value:'enviada'};
  const elements = {'oc2-product-search':input,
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

  const sourceFor=name=>subscriptions.find(s=>s.path.endsWith('/'+name));
  const inv=sourceFor('inventario_operativo'), orderSource=sourceFor('ordenes');
  const feed=(general,enCompra=3,n=1,reservado=0)=>inv.next({val:()=>Object.fromEntries(
    Array.from({length:n},(_,i)=>['p'+i,{codigo:'ABC'+i,descripcion:'Sensor '+String(i).padStart(3,'0'),
      general,enCompra,reservado,unidad:'Unidad'}]))});
  return {document,w,feed,input,orders:orderSource,target,subscriptions,writes:()=>writes,button:()=>buttons[0]};
}

for(const field of ['general','enCompra']) {
  test('Inventario visible tras órdenes primero y transición a cero / '+field,()=>{
    const f=fixture();
    f.orders.next({val:()=>({})});
    f.w.ocVerTarjetaCompra(field);
    const count=f.subscriptions.length;
    f.feed(2);
    assert.ok(f.target.innerHTML.includes((field==='general'?2:3)+' Unidad'));
    const writes=f.writes();
    f.feed(2);
    assert.equal(f.writes(),writes);
    f.feed(2,0);
    if(field==='general')assert.equal(f.writes(),writes);
    else assert.match(f.target.innerHTML,/No hay productos/);
    f.feed(5,0);
    assert.equal(f.target.innerHTML.includes('5 Unidad'),field==='general');
    assert.equal(f.subscriptions.length,count);
  });
}

test('Conserva búsqueda, página y foco, sin pintar pestaña oculta',()=>{
  const f=fixture();
  f.feed(2,3,52);
  f.orders.next({val:()=>({})});
  f.w.ocVerTarjetaCompra('general');
  f.input.value='sensor';
  f.w.renderOrdenesFiltradas();
  f.w.ocPaginaCompras('inventario',1);
  assert.equal(f.button().dataset.purchaseProduct,'ABC50');
  f.button().focus();
  const n=f.writes();
  f.document.hidden=true;
  f.feed(5,0,52);
  f.orders.next({val:()=>({})});
  assert.equal(f.writes(),n);
  f.document.hidden=false;
  f.document.dispatchEvent(new Event('visibilitychange'));
  assert.ok(f.target.innerHTML.includes('5 Unidad'));
  assert.equal(f.document.activeElement,f.button());
  assert.equal(f.button().dataset.purchaseProduct,'ABC50');
  assert.equal(f.input.value,'sensor');
  f.document.activeElement=f.input;
  f.feed(6,0,52);
  assert.equal(f.document.activeElement,f.input);
  assert.ok(f.target.innerHTML.includes('6 Unidad'));
});

test('Revocación durante ocultación y callback tardío no restituyen la métrica',()=>{
  const f=fixture();
  f.feed(2);
  f.orders.next({val:()=>({})});
  f.w.ocVerTarjetaCompra('general');
  assert.ok(f.target.innerHTML.includes('2 Unidad'));
  f.document.hidden=true;
  f.feed(5);
  f.w.allowed=false;
  f.document.hidden=false;
  f.document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(f.target.innerHTML,'');
  f.feed(9);
  assert.equal(f.target.innerHTML,'');
});

test('Inventario no repinta el listado ordinario',()=>{
  const f=fixture();
  f.orders.next({val:()=>({})});
  const n=f.writes();
  f.feed(2);
  f.feed(5,0);
  assert.equal(f.writes(),n);
});

test('Reservado conserva general y no se repinta por una variación ajena a la vista',()=>{
  const f=fixture();
  f.orders.next({val:()=>({})});
  f.feed(2,3,1,0);
  f.w.ocVerTarjetaCompra('general');
  const n=f.writes();
  f.feed(2,0,1,3);
  assert.equal(f.writes(),n);
  assert.ok(f.target.innerHTML.includes('2 Unidad'));
  f.feed(5,0,1,0);
  assert.ok(f.target.innerHTML.includes('5 Unidad'));
});

test('La página inactiva no pinta el inventario hasta su reapertura',()=>{
  const f=fixture();
  f.orders.next({val:()=>({})});
  f.feed(2);
  f.w.ocVerTarjetaCompra('general');
  const page=f.document.getElementById('page-ordenes');
  const n=f.writes();
  page.classList.contains=()=>false;
  f.feed(5);
  assert.equal(f.writes(),n);
  page.classList.contains=()=>true;
  f.w.renderOrdenesFiltradas();
  assert.ok(f.target.innerHTML.includes('5 Unidad'));
});
