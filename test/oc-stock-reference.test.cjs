'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const source = file => require('node:fs').readFileSync(require.resolve('../js/' + file), 'utf8');
function setup(){
  const modal={style:{display:'flex'}}, feeds=[], draft={items:[{cantidadComprar:3,usarExistente:0}]};
  let text='Operativo: 2 general · 0 reservado', writes=0;
  const node={getAttribute:()=> 'p', get textContent(){return text},set textContent(v){text=v;writes++}};
  const body={querySelectorAll:s=>s==='[data-oc-stock-key]'?[node]:[]};
  const document=Object.assign(new EventTarget(),{getElementById:id=>({'oc-material-list-modal':modal,'oc-material-list-modal-body':body})[id]||null,querySelector:()=>null,querySelectorAll:()=>[]});
  const w={document,currentUserUid:'u',currentRole:'admin',fbAuth:{currentUser:{uid:'u'}},fbDB:{},PERMISOS_ROLES:{admin:{indiceRevision:1}},
    permisoModulo:()=>true,svPuedeLeerDominio:()=>true,SVOperationalReadModel:{index:'demo',parseIndex:(_,v)=>v},svProgramarTrabajoFondo(){},addEventListener(){},
    fbRef:(_,p)=>p,fbOnValue(path,next,error){feeds.push({path,next,error});return ()=>{}}};
  w.window=w;
  vm.createContext(w);
  for(const file of ['core/purchase-action-policy.v1.js','modules/purchase-orders.js'])vm.runInContext(source(file),w);
  const api=w.SisVentasCompras;
  api.start();api.state.activeList=draft;
  const f=feeds.find(x=>x.path.endsWith('/inventario_operativo'));
  return {api,modal,draft,feeds,onRefresh:fn=>{w.refrescarStockOperativoCatalogo=fn;},text:()=>text,writes:()=>writes,fail:()=>f.error(Error('offline')),push:data=>f.next({val:()=>data})};
}
test('Lista abierta actualiza sólo la referencia, sin cambiar la decisión ni sumar lecturas',()=>{
  const s=setup(),n=s.feeds.length;
  s.push({p:{general:5,reservado:0}});
  assert.equal(s.text(),'Operativo: 5 general · 0 reservado');
  s.push({p:{general:5,reservado:0},q:{general:77}});
  assert.equal(s.writes(),1);
  s.push({p:{general:5,reservado:3}});
  assert.equal(s.text(),'Operativo: 5 general · 3 reservado');
  assert.deepEqual(s.draft.items,[{cantidadComprar:3,usarExistente:0}]);
  assert.equal(s.feeds.length,n);
  let status;
  s.onRefresh(()=>{status=s.api.state.loaded.inventario_operativo;});
  s.fail();assert.equal(s.text(),'Operativo: sin datos');
  assert.equal(status,false);
  s.push({p:{general:0,reservado:0}});
  assert.equal(status,true);
  assert.equal(s.text(),'Operativo: 0 general · 0 reservado');
});
test('Lista oculta o de una sesión retirada ignora el resumen',()=>{
  const s=setup();s.modal.style.display='none';s.push({p:{general:5}});
  assert.equal(s.writes(),0);
  s.api.reset();s.modal.style.display='flex';s.push({p:{general:8}});
  assert.equal(s.writes(),0);
});
